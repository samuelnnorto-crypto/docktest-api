import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { serviceServer } from '../server.mjs'
import { cases, example, createService } from '../service.mjs'
const spec = JSON.parse(await readFile(new URL('../openapi.json', import.meta.url)))
test('the browser fixtures, HTTP wire responses and documented statuses agree', async (t) => {
  const server = serviceServer()
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  t.after(() => {
    server.close()
    server.closeAllConnections()
  })
  const api = 'http://127.0.0.1:' + server.address().port
  const run = async ({ method, path, raw, key }, extra = {}) => {
    const r = await fetch(api + path, {
      method,
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key || '', ...extra },
      body: method === 'GET' ? undefined : raw,
    })
    return {
      status: r.status,
      body: await r.json(),
      ...(r.headers.get('Idempotency-Replayed') === 'true' ? { replay: true } : {}),
    }
  }
  for (const c of cases()) {
    await t.test(c.name, async () => {
      const { path, method } = c.input
      assert.ok(c.pass)
      const r = await run(c.input)
      assert.deepEqual(r, c.actual)
      const op = spec.paths[path.split('?')[0].replace(/PK-\d+$/, '{id}')][method.toLowerCase()]
      assert.ok(op.responses[r.status])
    })
  }
  const post = {
    method: 'POST',
    path: '/v1/parcels',
    raw: JSON.stringify({ ...example, reference: 'RACE-33' }),
    key: 'race-100',
  }
  const pair = await Promise.all([run(post), run(post)])
  assert.deepEqual(pair.map((r) => r.status).sort(), [200, 201])
  assert.equal(pair[0].body.id, pair[1].body.id)
  assert.equal((await run(post, { 'X-Demo-Session': 'other' })).status, 201)
  assert.equal((await run(post, { 'Content-Type': 'text/plain' })).status, 415)
  assert.equal((await run({ ...post, raw: '文'.repeat(2800) })).status, 413)
  assert.equal((await run(post, { origin: 'https://example.invalid' })).status, 403)
  assert.equal((await fetch(api + '/server.mjs')).status, 404)
  assert.equal(
    (await fetch(api + '/reset', { method: 'POST', headers: { 'X-Reset-Demo': 'yes' } })).status,
    200,
  )
  assert.equal((await run({ path: '/v1/parcels', method: 'GET' })).body.total, 3)
})
test('validation, cancellation, and copy isolation', () => {
  const request = createService()
  const post = (d, key = 'valid') =>
    request({ method: 'POST', key, path: '/v1/parcels', raw: JSON.stringify(d) })
  for (const d of [
    {},
    [],
    null,
    { ...example, x: 1 },
    { ...example, weight_g: 30001 },
    { ...example, weight_g: 1.01 },
    { ...example, reference: 'a' },
  ])
    assert.equal(post(d).status, 422)
  const first = post(example)
  first.body.reference = 'tampered'
  assert.equal(post(example).body.reference, example.reference)
  const patch = (state) =>
    request({ method: 'PATCH', path: '/v1/parcels/PK-1044', raw: JSON.stringify({ state }) })
  assert.equal(patch('cancelled').status, 200)
  assert.equal(patch('cancelled').status, 200)
  assert.equal(patch('in_transit').status, 409)
  assert.equal(post(example).body.state, 'queued')
  assert.equal(request({ path: '/v1/parcels?state=cancelled' }).body.total, 1)
})
