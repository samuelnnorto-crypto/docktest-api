import { createService, cases, example, sampleKey, routes, stages } from './service.mjs'
const $ = (selector) => document.querySelector(selector)
const zh = new URL(location.href).searchParams.get('lang') === 'zh'
const t = (en, cn) => (zh ? cn : en)
if (zh) {
  document.documentElement.lang = 'zh-CN'
  document.querySelectorAll('[data-cn]').forEach((el) => (el.textContent = el.dataset.cn))
  $('#lang').href = '?lang=en'
  $('#lang').textContent = 'English'
}
const live = location.origin === 'http://127.0.0.1:8787'
const endpoints = [
  [
    'POST',
    'Create a parcel',
    '创建包裹',
    'Register a shipment. Retry with the same key to recover the original receipt.',
    '登记货件。使用同一幂等键重试，可找回首次创建的回执。',
    'New example',
    '新建示例',
    'Send twice. The first request creates one parcel. A matching retry returns 200 and the original ID.',
    '发送两次。第一次创建一个包裹，相同请求再次发送会返回 200 和原编号。',
  ],
  [
    'GET',
    'List parcels',
    '包裹列表',
    'Filter the manifest by delivery state. Results show newest arrivals first.',
    '按配送状态筛选，最新登记的包裹排在最前。',
    'Clear filters',
    '清空筛选',
    'The total counts every match before the limit is applied.',
    '总数是限制条数前的全部匹配数量。',
  ],
  [
    'GET',
    'Get a parcel',
    '查询包裹',
    'Read the current state using a parcel ID from the manifest.',
    '使用清单中的包裹编号查询当前状态。',
    'Try missing ID',
    '测试未知编号',
    'A saved POST receipt describes the original state. Use GET to check delivery progress.',
    'POST 回执保留最初状态。用 GET 查询最新配送进度。',
  ],
  [
    'PATCH',
    'Update state',
    '更新状态',
    'Move a queued parcel into transit, confirm delivery or cancel before dispatch.',
    '寄出排队中的包裹，确认送达，或在寄出前取消。',
    'Try delivery',
    '测试送达',
    'A repeated state is safe. Skipping dispatch or reversing a delivery returns 409.',
    '重复提交相同状态可成功。跳过配送或撤销送达会返回 409。',
  ],
]
const pretty = (x) => JSON.stringify(x, null, 2),
  encode = (x) =>
    String(x)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
const colored = (s) =>
  s.replace(/"(?:\\.|[^"\\])*"(?=\s*:)|"(?:\\.|[^"\\])*"|\b-?\d+\b|[\s\S]/g, (m, offset, str) => {
    const kind = m.startsWith('"')
      ? /^\s*:/.test(str.slice(offset + m.length))
        ? 'key'
        : 'value'
      : /^\d/.test(m)
        ? 'number'
        : ''
    return kind ? `<span class="${kind}">${encode(m)}</span>` : encode(m)
  })
let service = createService(),
  index = 0,
  snippet = 0,
  latest = 'PK-1043',
  serial = 82,
  rawMode = false,
  busy = false
const log = []
$('#mode').textContent = live ? t('Local HTTP', '本地 HTTP') : t('Browser sandbox', '浏览器沙盒')
const buttons = endpoints.map((ep, i) => {
  const b = document.createElement('button')
  b.innerHTML = `<b class="${ep[0]}">${ep[0]}</b>${ep[zh ? 2 : 1]}`
  b.onclick = () => {
    if (!busy) show(i)
  }
  $('#routes').append(b)
  return b
})
const field = (id, label, value, desc = '', wide = false, opts = null) =>
  `<label class="${wide ? 'wide' : ''}">${label}${opts ? `<select id="${id}">${opts.map((o) => `<option value="${o}" ${value === o ? 'selected' : ''}>${o || t('All states', '全部状态')}</option>`).join('')}</select>` : `<input id="${id}" autocomplete="off" spellcheck=false maxlength=90 value="${encode(value)}">`}${desc ? `<small>${desc}</small>` : ''}</label>`
function show(n, values = {}) {
  index = n
  rawMode = Object.hasOwn(values, 'raw')
  const e = endpoints[n]
  buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(n === i)))
  $('#title').textContent = e[zh ? 2 : 1]
  $('#desc').textContent = e[zh ? 4 : 3]
  $('#change').textContent = e[zh ? 6 : 5]
  $('#tip').textContent = e[zh ? 8 : 7]
  $('#verb').className = $('#verb').textContent = e[0]
  let f =
    n === 0
      ? field(
          'key',
          'Idempotency-Key',
          values.key ?? sampleKey,
          t('Use a unique key for each new shipment.', '每个新货件使用一个新键。'),
          true,
        )
      : n === 1
        ? field('state', t('State', '状态'), values.state ?? '', '', false, ['', ...stages]) +
          field('limit', t('Limit', '条数'), values.limit ?? 10, '1 – 20')
        : field('id', t('Parcel ID', '包裹编号'), values.id ?? latest, '', true)
  if (n === 0 || n === 3) {
    f += `<div class="subhead">${t('Request body', '请求体')}<button type=button id=toggle>${rawMode ? t('Use fields', '切换到表单') : t('Edit JSON', '编辑 JSON')}</button></div>`
    if (rawMode)
      f += `<label class="wide">JSON<textarea id=raw maxlength=12000 spellcheck=false>${encode(values.raw)}</textarea></label>`
    else if (n === 0)
      f +=
        field(
          'reference',
          t('Reference', '订单号'),
          values.reference ?? example.reference,
          'A–Z, 0–9, -  ·  3–32',
          true,
        ) +
        field(
          'destination',
          t('Destination', '目的地'),
          values.destination ?? example.destination,
          '',
          false,
          routes,
        ) +
        field(
          'weight_g',
          t('Weight (g)', '重量（克）'),
          values.weight_g ?? example.weight_g,
          '1 – 30,000',
        )
    else
      f += field(
        'nextState',
        t('New state', '目标状态'),
        values.state ?? 'in_transit',
        '',
        true,
        stages,
      )
  }
  $('#fields').innerHTML = f
  if ($('#toggle'))
    $('#toggle').onclick = () => {
      const obj = read()
      let v = { raw: obj.raw }
      if (rawMode) {
        try {
          const d = JSON.parse(obj.raw)
          if (!d || Array.isArray(d) || typeof d !== 'object') throw Error()
          const fields = n === 0 ? ['reference', 'destination', 'weight_g'] : ['state']
          if (
            Object.keys(d).length !== fields.length ||
            !fields.every((k) => Object.hasOwn(d, k)) ||
            (n === 0
              ? !routes.includes(d.destination) ||
                typeof d.reference !== 'string' ||
                d.reference.length > 90 ||
                !Number.isFinite(d.weight_g)
              : !stages.includes(d.state))
          )
            throw Error()
          v = d
        } catch {
          $('#message').textContent = t(
            'The form needs the documented fields. Fix JSON or choose a new example.',
            '表单需要文档列出的合法字段，请修正 JSON 或选择新示例。',
          )
          return
        }
      }
      show(n, { ...v, key: obj.key, id: $('#id')?.value })
    }
  refresh()
  const input = [
    { method: 'POST', path: '/v1/parcels', raw: JSON.stringify(example), key: sampleKey },
    { method: 'GET', path: '/v1/parcels?limit=10' },
    { method: 'GET', path: '/v1/parcels/PK-1043' },
    { method: 'PATCH', path: '/v1/parcels/PK-1043', raw: '{"state":"in_transit"}' },
  ][n]
  display(createService()(input), true)
  $('#message').textContent = t(
    'Example from a fresh sandbox. Send to see your result.',
    '示例取自初始沙盒，发送请求即可查看实际结果。',
  )
}
function read() {
  const method = endpoints[index][0]
  const id = $('#id')?.value.trim() || 'missing'
  const path =
    '/v1/parcels' +
    (index > 1
      ? '/' + encodeURIComponent(id)
      : index === 1
        ? '?' +
          new URLSearchParams({
            ...($('#state').value ? { state: $('#state').value } : {}),
            limit: $('#limit').value,
          })
        : '')
  const raw = rawMode
    ? $('#raw').value
    : index === 0
      ? pretty({
          reference: $('#reference').value,
          destination: $('#destination').value,
          weight_g: Number($('#weight_g').value),
        })
      : index === 3
        ? pretty({ state: $('#nextState').value })
        : undefined
  return { method, path, raw, key: $('#key')?.value.trim() || '' }
}
const sh = (s) => "'" + s.replaceAll("'", "'\\''") + "'"
function refresh() {
  const { method, path, raw, key } = read(),
    url = 'http://127.0.0.1:8787' + path
  $('#address').textContent = path
  const headers =
    raw === undefined
      ? {}
      : { 'Content-Type': 'application/json', ...(index === 0 ? { 'Idempotency-Key': key } : {}) }
  const opts = raw === undefined ? { method } : { method, headers, body: raw }
  const lines = [
    'curl -i -X ' + method + ' ' + sh(url),
    ...Object.entries(headers).map(([k, v]) => '-H ' + sh(k + ': ' + v)),
  ]
  if (raw !== undefined) lines.push('--data-binary ' + sh(raw))
  const py = `from urllib import request, error\n\nreq = request.Request(\n    ${JSON.stringify(url)},\n    method="${method}",${raw === undefined ? '' : `\n    headers=${pretty(headers).replaceAll('\n', '\n    ')},\n    data=${JSON.stringify(raw)}.encode(),`}\n)\ntry:\n    res = request.urlopen(req, timeout=5)\nexcept error.HTTPError as exc:\n    res = exc\nprint(res.status, res.read().decode())`
  const js = `const res = await fetch(\n  "${url}",\n  ${pretty(opts).replaceAll('\n', '\n  ')}\n)\nconsole.log(res.status, await res.json())`
  $('#source').innerHTML = colored([lines.join(' \\\n  '), js, py][snippet])
}
$('#form').oninput = refresh
$('#snippets')
  .querySelectorAll('button')
  .forEach(
    (b, i) =>
      (b.onclick = () => {
        snippet = i
        $('#snippets')
          .querySelectorAll('button')
          .forEach((x, j) => x.setAttribute('aria-pressed', String(j === i)))
        refresh()
      }),
  )
$('#copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText($('#source').textContent)
    $('#copy').textContent = t('Copied', '已复制')
    setTimeout(() => ($('#copy').textContent = t('Copy', '复制')), 1500)
  } catch {
    const range = document.createRange()
    range.selectNodeContents($('#source'))
    getSelection().removeAllRanges()
    getSelection().addRange(range)
    $('#message').textContent = t('Press Ctrl/Cmd + C to copy.', '按 Ctrl/Cmd + C 复制。')
  }
}
$('#change').onclick = () => {
  if (index === 0) {
    serial++
    show(0, { key: 'dispatch-' + serial, reference: 'ROSE-' + serial })
  } else show(index, [{}, {}, { id: 'PK-9999' }, { id: $('#id').value, state: 'delivered' }][index])
}
function display(r, isSample = false) {
  $('#label').textContent = isSample ? t('Example response', '示例响应') : t('Response', '实际响应')
  $('#status').textContent =
    r.status +
    ' ' +
    ({
      200: 'OK',
      201: 'Created',
      400: 'Bad Request',
      404: 'Not Found',
      409: 'Conflict',
      413: 'Too Large',
      422: 'Invalid',
    }[r.status] || '')
  $('#status').classList.toggle('error', r.status >= 400)
  $('#meta').textContent = r.replay ? 'Idempotency-Replayed: true' : ''
  $('#result').innerHTML = colored(pretty(r.body))
  $('#result').scrollTop = 0
}
function history() {
  const target = $('#history')
  target.replaceChildren()
  if (!log.length) {
    const empty = document.createElement('li')
    empty.textContent = t('No requests yet.', '暂无记录。')
    target.append(empty)
  }
  log.forEach((item) => {
    const b = document.createElement('button'),
      li = document.createElement('li')
    b.innerHTML = `<b>${item.r.status}</b>${item.req.method} ${encode(item.req.path)}`
    b.onclick = () => {
      display(item.r)
      $('#label').textContent = t('Saved response', '历史响应')
      $('#message').textContent = t(
        'Viewing a saved response. Your form is unchanged.',
        '正在查看历史响应，表单未改变。',
      )
    }
    li.append(b)
    target.append(li)
  })
}
async function call(req) {
  if (!live) return service(req)
  const res = await fetch(req.path, {
    method: req.method,
    headers:
      req.method === 'GET'
        ? {}
        : {
            'Content-Type': 'application/json',
            ...(req.method === 'POST' ? { 'Idempotency-Key': req.key } : {}),
          },
    body: req.raw,
  })
  return {
    status: res.status,
    body: await res.json(),
    replay: res.headers.get('Idempotency-Replayed') === 'true',
  }
}
$('#form').onsubmit = async (e) => {
  e.preventDefault()
  if (busy) return
  busy = true
  try {
    const req = read()
    if (index > 1 && !/^PK-\d+$/.test($('#id').value.trim())) {
      $('#message').textContent = t('Use an ID like PK-1043.', '请使用 PK-1043 形式的编号。')
      return
    }
    const r = await call(req)
    if (r.body.id) latest = r.body.id
    display(r)
    log.unshift({ req, r })
    log.splice(5)
    history()
    $('#message').textContent = r.replay
      ? t('Safe retry. The parcel count stayed the same.', '安全重试，包裹数未增加。')
      : r.status === 201
        ? t(
            'Created. Send the same request again to test a retry.',
            '创建成功。再次发送相同请求即可测试重试。',
          )
        : r.body.error?.message || t('Request complete.', '请求已完成。')
    if (matchMedia('(max-width:740px)').matches)
      $('#label').closest('.panel').scrollIntoView({ block: 'center' })
  } catch {
    $('#message').textContent = t(
      'Check the local server and HTTP header characters.',
      '请检查本地服务及 HTTP 请求头字符。',
    )
  } finally {
    busy = false
  }
}
$('#reset').onclick = async () => {
  if (busy) return
  try {
    if (live) {
      const res = await fetch('/reset', { method: 'POST', headers: { 'X-Reset-Demo': 'yes' } })
      if (!res.ok) throw Error()
    }
    service = createService()
    latest = 'PK-1043'
    serial = 82
    log.length = 0
    history()
    show(0)
    $('#message').textContent = t('Restored the three original parcels.', '已恢复三个初始包裹。')
  } catch {
    $('#message').textContent = t('Could not reset. Check your server.', '无法重置，请检查服务。')
  }
}
$('#checks').onclick = () => {
  const results = cases()
  $('#summary').textContent =
    results.filter((r) => r.pass).length +
    '/16 ' +
    t(
      'passed in an independent sandbox. Expand any check.',
      '项通过，使用独立沙盒。展开可查看详情。',
    )
  $('#rows').innerHTML = results
    .map(
      (r) =>
        `<details><summary><b>${r.pass ? '✓' : '×'} ${r.actual.status}</b>${zh ? r.zh : r.name}</summary><pre>${colored(pretty({ request: r.input, expected: [r.status, r.expect], response: r.actual }))}</pre></details>`,
    )
    .join('')
  $('#report').showModal()
}
history()
show(0)
