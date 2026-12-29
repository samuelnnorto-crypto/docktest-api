import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { createService } from './service.mjs'
const files = {
  '/': 'text/html',
  '/index.html': 'text/html',
  '/ui.css': 'text/css',
  '/desk.mjs': 'text/javascript',
  '/service.mjs': 'text/javascript',
  '/mark.svg': 'image/svg+xml',
  '/openapi.json': 'application/json',
  '/fonts/ibm-plex-mono.woff2': 'font/woff2',
  '/fonts/ibm-plex-sans.woff2': 'font/woff2',
}
export function serviceServer() {
  const sessions = new Map([['default', createService()]])
  return createServer(async (req, res) => {
    const send = (status, body, type = 'application/json') => {
      res.writeHead(status, {
        'Content-Type': type + '; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      })
      res.end(Buffer.isBuffer(body) ? body : JSON.stringify(body))
    }
    const host = '127.0.0.1:' + res.socket.localPort
    if (
      req.headers.host !== host ||
      (req.headers.origin && req.headers.origin !== 'http://' + host)
    )
      return send(403, { error: { code: 'local_only', message: 'Open the loopback URL.' } })
    const path = req.url.split('?')[0]
    if (req.method === 'GET' && Object.hasOwn(files, path)) {
      try {
        return send(
          200,
          await readFile(new URL(path === '/' ? 'index.html' : path.slice(1), import.meta.url)),
          files[path],
        )
      } catch {
        return send(404, { error: { code: 'file_missing', message: 'File unavailable.' } })
      }
    }
    const id = req.headers['x-demo-session'] || 'default'
    if (!/^[a-zA-Z0-9-]{1,40}$/.test(id))
      return send(400, { error: { code: 'invalid_session', message: 'Invalid demo session.' } })
    if (!sessions.has(id)) {
      if (sessions.size >= 32)
        return send(429, { error: { code: 'sessions_full', message: 'Restart the local demo.' } })
      sessions.set(id, createService())
    }
    if (req.method === 'POST' && path === '/reset' && req.headers['x-reset-demo'] === 'yes') {
      sessions.set(id, createService())
      return send(200, { reset: true })
    }
    if (
      ['POST', 'PATCH'].includes(req.method) &&
      !/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')
    )
      return send(415, { error: { code: 'json_required', message: 'Use application/json.' } })
    const chunks = []
    let count = 0
    try {
      for await (const c of req) {
        if ((count += c.length) > 8192)
          return send(413, {
            error: { code: 'body_too_large', message: 'Maximum JSON size is 8192 bytes.' },
          })
        chunks.push(c)
      }
      const r = sessions.get(id)({
        method: req.method,
        path: req.url,
        raw: Buffer.concat(chunks).toString(),
        key: req.headers['idempotency-key'] || '',
      })
      if (r.replay) res.setHeader('Idempotency-Replayed', 'true')
      send(r.status, r.body)
    } catch {
      if (!res.headersSent)
        send(400, { error: { code: 'body_error', message: 'Could not read request.' } })
    }
  })
}
if (fileURLToPath(import.meta.url) === process.argv[1])
  serviceServer().listen(8787, '127.0.0.1', () =>
    console.log('Docktest running at http://127.0.0.1:8787/'),
  )
