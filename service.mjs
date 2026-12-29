// The documentation playground and the local HTTP service share these rules.
export const routes = ['SIN', 'HKG', 'TYO', 'SYD', 'LHR']
export const stages = ['queued', 'in_transit', 'delivered', 'cancelled']
const transitions = {
  queued: ['in_transit', 'cancelled'],
  in_transit: ['delivered'],
  delivered: [],
  cancelled: [],
}
const problem = (status, code, message, field) => ({
  status,
  body: { error: { code, message, ...(field ? { field } : {}) } },
})
const result = (status, body, replay = false) => ({
  status,
  body: structuredClone(body),
  ...(replay ? { replay: true } : {}),
})
const exactKeys = (body, names) => Object.keys(body).every((k) => names.includes(k))
const manifest = (seq, reference, destination, weight_g, state = 'queued') => ({
  id: 'PK-' + seq,
  reference,
  destination,
  weight_g,
  state,
})
export function createService() {
  let next = 1044
  const parcels = new Map(
    [
      manifest(1043, 'LIME-26', 'TYO', 1200),
      manifest(1042, 'INK-07', 'SYD', 580, 'in_transit'),
      manifest(1041, 'AZURE-8', 'SIN', 900, 'delivered'),
    ].map((p) => [p.id, p]),
  )
  const attempts = new Map()
  return function request({ method = 'GET', path = '/', key = '', raw = '' } = {}) {
    let url
    try {
      url = new URL(path, 'http://localhost')
    } catch {
      return problem(400, 'invalid_url', 'Check the URL.')
    }
    const match = url.pathname.match(/^\/v1\/parcels(?:\/(PK-\d+))?$/)
    if (!match) return problem(404, 'unknown_path', 'Use /v1/parcels or /v1/parcels/PK-1043.')
    const id = match[1],
      target = parcels.get(id)
    if (id && !target) return problem(404, 'not_found', 'No parcel has that ID.', 'id')
    if (method === 'GET') {
      if (id) return result(200, target)
      const state = url.searchParams.get('state') ?? '',
        limit = url.searchParams.get('limit') ?? '10'
      if (state && !stages.includes(state))
        return problem(422, 'invalid_filter', 'Use a listed state.', 'state')
      if (!/^(?:[1-9]|1\d|20)$/.test(limit))
        return problem(422, 'invalid_limit', 'Use 1 to 20.', 'limit')
      const selection = [...parcels.values()].reverse().filter((p) => !state || p.state === state)
      return result(200, { total: selection.length, items: selection.slice(0, Number(limit)) })
    }
    if ((id && method !== 'PATCH') || (!id && method !== 'POST'))
      return problem(405, 'method_not_allowed', 'Check the HTTP method.')
    if (typeof raw !== 'string' || new TextEncoder().encode(raw).length > 8192)
      return problem(413, 'body_too_large', 'Maximum JSON size is 8192 bytes.')
    let body
    try {
      body = JSON.parse(raw)
    } catch {
      return problem(400, 'invalid_json', 'Request body must be valid JSON.')
    }
    if (!body || typeof body !== 'object' || Array.isArray(body))
      return problem(422, 'object_required', 'Send a JSON object.')
    if (id) {
      if (!exactKeys(body, ['state']) || !stages.includes(body.state))
        return problem(422, 'invalid_state', 'Specify only a valid state.', 'state')
      if (body.state === target.state) return result(200, target)
      if (!transitions[target.state].includes(body.state))
        return problem(
          409,
          'invalid_transition',
          'Cannot move from ' + target.state + ' to ' + body.state + '.',
          'state',
        )
      target.state = body.state
      return result(200, target)
    }
    if (!/^[A-Za-z0-9_-]{4,64}$/.test(key))
      return problem(
        400,
        'invalid_key',
        'Idempotency-Key must contain 4 to 64 letters, digits, underscores or hyphens.',
        'Idempotency-Key',
      )
    const { reference, destination, weight_g } = body
    if (!exactKeys(body, ['reference', 'destination', 'weight_g']))
      return problem(
        422,
        'unexpected_field',
        'Only reference, destination and weight_g are accepted.',
      )
    if (typeof reference !== 'string' || !/^[A-Z0-9-]{3,32}$/.test(reference))
      return problem(
        422,
        'invalid_reference',
        'Use 3 to 32 uppercase letters, digits or hyphens.',
        'reference',
      )
    if (!routes.includes(destination))
      return problem(422, 'invalid_depot', 'Choose SIN, HKG, TYO, SYD or LHR.', 'destination')
    if (!Number.isInteger(weight_g) || weight_g < 1 || weight_g > 30000)
      return problem(
        422,
        'invalid_weight',
        'Use a whole number of grams from 1 to 30000.',
        'weight_g',
      )
    const fingerprint = JSON.stringify([reference, destination, weight_g])
    if (attempts.has(key)) {
      const old = attempts.get(key)
      return old.fingerprint === fingerprint
        ? result(200, old.receipt, true)
        : problem(409, 'key_reused', 'Use a new key for a different parcel.', 'Idempotency-Key')
    }
    if ([...parcels.values()].some((p) => p.reference === reference))
      return problem(409, 'duplicate_reference', 'Reference is already registered.', 'reference')
    if (parcels.size >= 500)
      return problem(409, 'sandbox_full', 'Reset this demo to clear its 500 parcels.')
    const item = manifest(next++, reference, destination, weight_g)
    parcels.set(item.id, item)
    attempts.set(key, { fingerprint, receipt: { ...item } })
    return result(201, item)
  }
}
export const example = { reference: 'ROSE-82', destination: 'HKG', weight_g: 740 }
export const sampleKey = 'dispatch-82'
export const checklist = [
  ['Create a parcel', 'POST', '', example, sampleKey, 201, 'PK-1044', '创建包裹'],
  [
    'Retry with reordered fields',
    'POST',
    '',
    { weight_g: 740, destination: 'HKG', reference: 'ROSE-82' },
    sampleKey,
    200,
    'replay',
    '调换字段后重试',
  ],
  [
    'Change the payload',
    'POST',
    '',
    { ...example, weight_g: 800 },
    sampleKey,
    409,
    'key_reused',
    '同键变更载荷',
  ],
  [
    'Catch a duplicate reference',
    'POST',
    '',
    example,
    'fresh-key',
    409,
    'duplicate_reference',
    '新键重复订单号',
  ],
  ['Reject malformed JSON', 'POST', '', '{', sampleKey, 400, 'invalid_json', '拒绝损坏的 JSON'],
  ['Require a retry key', 'POST', '', example, '', 400, 'invalid_key', '缺少幂等键'],
  [
    'Reject negative mass',
    'POST',
    '',
    { ...example, weight_g: -1 },
    'next',
    422,
    'invalid_weight',
    '拒绝负重量',
  ],
  [
    'Reject an unknown depot',
    'POST',
    '',
    { ...example, destination: 'ABC' },
    'next',
    422,
    'invalid_depot',
    '拒绝未知仓库',
  ],
  ['Read by ID', 'GET', '/PK-1044', null, '', 200, 'PK-1044', '按编号查询'],
  [
    'Start dispatch',
    'PATCH',
    '/PK-1044',
    { state: 'in_transit' },
    '',
    200,
    'in_transit',
    '开始配送',
  ],
  ['Replay original receipt', 'POST', '', example, sampleKey, 200, 'queued', '返回原始回执'],
  [
    'Filter active parcels',
    'GET',
    '?state=in_transit&limit=1',
    null,
    '',
    200,
    'total:2',
    '筛选并限制数量',
  ],
  ['Refuse an invalid limit', 'GET', '?limit=0', null, '', 422, 'invalid_limit', '拒绝无效数量'],
  [
    'Confirm delivery',
    'PATCH',
    '/PK-1044',
    { state: 'delivered' },
    '',
    200,
    'delivered',
    '确认送达',
  ],
  [
    'Block a reverse transition',
    'PATCH',
    '/PK-1044',
    { state: 'queued' },
    '',
    409,
    'invalid_transition',
    '阻止状态回退',
  ],
  ['Look up a missing ID', 'GET', '/PK-9999', null, '', 404, 'not_found', '查询不存在的编号'],
]
export function cases() {
  const isolated = createService()
  return checklist.map(([name, method, part, body, key, status, expect, zh]) => {
    const input = {
      method,
      path: '/v1/parcels' + part,
      key,
      raw: body === null ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    }
    const actual = isolated(input),
      b = actual.body
    const pass =
      status === actual.status &&
      [
        b.id,
        b.state,
        b.error?.code,
        actual.replay ? 'replay' : '',
        b.total === 2 && b.items.length === 1 ? 'total:2' : '',
      ].includes(expect)
    return { name, zh, input, status, expect, actual, pass }
  })
}
