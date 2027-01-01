import { lookup } from 'node:dns/promises'
import { request } from 'node:https'
import { isIP } from 'node:net'

// Deliberately IPv4-only: no NAT64, mapped IPv6, transition tunnels or scoped IPs.
// Check every returned A record and pin the selected A address to the TLS request.
export const publicIPv4 = (ip: string): boolean => {
  if (isIP(ip) !== 4) return false
  const [a, b, c] = ip.split('.').map(Number)
  return !(a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) ||
    (a === 192 && b === 88 && c === 99) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113))
}

export type CatalogErrorCode = 'url' | 'network' | 'size' | 'cancel' | 'format' | 'empty' | 'add'
export class CatalogError extends Error {
  constructor(public readonly code: CatalogErrorCode) { super(code) }
}

export function publicUrl(raw: unknown): URL {
  if (typeof raw !== 'string' || raw.length > 2000 || /[\u0000-\u0020\\\u007f]/.test(raw)) throw new CatalogError('url')
  let u: URL
  try { u = new URL(raw) } catch { throw new CatalogError('url') }
  // Restrict URL authority as well as destination. Disallow numeric hosts,
  // credentials (including empty userinfo), non-default ports and local names.
  if (!/^https:\/\/[^/@?#]+(?:[/?#]|$)/i.test(raw) || u.protocol !== 'https:' ||
      u.username || u.password || u.port || !u.hostname.includes('.') ||
      isIP(u.hostname) || u.hostname.includes('[') || u.hostname.endsWith('.') ||
      /(?:^|\.)(localhost|local|internal|home|lan|test|invalid|onion|example)$/.test(u.hostname))
    throw new CatalogError('url')
  u.hash = ''
  return u
}

type Resolve = (host: string) => Promise<{address: string; family: number}[]>
const resolveIPv4: Resolve = (host) => lookup(host, { family: 4, all: true })
async function abortable<T>(job: Promise<T>, signal: AbortSignal): Promise<T> {
  signal.throwIfAborted()
  return new Promise((ok, fail) => {
    const abort = () => fail(new CatalogError('cancel'))
    signal.addEventListener('abort', abort, { once: true })
    job.then(ok, fail).finally(() => signal.removeEventListener('abort', abort))
  })
}
export async function resolvePublic(host: string, signal: AbortSignal, resolve: Resolve = resolveIPv4): Promise<string> {
  const addresses = await abortable(resolve(host), signal)
  if (!addresses.length || addresses.some(a => a.family !== 4 || !publicIPv4(a.address))) throw new CatalogError('url')
  return addresses[0].address
}
type Reply = { redirect: string } | { data: Buffer; type: string }
type FetchHop = (url: URL, ip: string, max: number, signal: AbortSignal) => Promise<Reply>

const fetchHop: FetchHop = (url, ip, max, signal) => new Promise((ok, fail) => {
  // Node's direct HTTPS transport performs ordinary certificate validation
  // for the original hostname but cannot make a second DNS lookup.
  const req = request(url, {
    agent: false, family: 4, signal,
    rejectUnauthorized: true,
    lookup: (_host, _opts, cb) => cb(null, ip, 4),
    headers: { Accept: 'application/json, text/html;q=0.8', 'Accept-Encoding': 'identity' }
  }, res => {
    if (res.socket.remoteAddress !== ip) { res.destroy(); fail(new CatalogError('url')); return }
    if ([301, 302, 303, 307, 308].includes(res.statusCode ?? 0)) {
      const redirect = res.headers.location
      res.destroy()
      return redirect ? ok({ redirect }) : fail(new CatalogError('network'))
    }
    if (res.statusCode !== 200 || (res.headers['content-encoding'] && res.headers['content-encoding'] !== 'identity')) {
      res.destroy(); fail(new CatalogError('network')); return
    }
    if (Number(res.headers['content-length'] ?? 0) > max) {
      res.destroy(); fail(new CatalogError('size')); return
    }
    let bytes = 0
    const chunks: Buffer[] = []
    res.on('data', (b: Buffer) => {
      bytes += b.length
      if (bytes > max) { res.destroy(); fail(new CatalogError('size')); return }
      chunks.push(b)
    })
    res.on('error', fail)
    res.on('aborted', () => fail(new CatalogError('network')))
    res.on('end', () => ok({ data: Buffer.concat(chunks, bytes), type: res.headers['content-type'] ?? '' }))
  })
  req.on('error', fail)
  req.end()
})

export async function catalogFetch(raw: string, max: number, signal: AbortSignal, deps = { resolve: resolveIPv4, hop: fetchHop }) {
  let url = publicUrl(raw)
  for (let i = 0; i <= 3; i++) {
    signal.throwIfAborted()
    const ip = await resolvePublic(url.hostname, signal, deps.resolve)
    const result = await abortable(deps.hop(url, ip, max, signal), signal)
    if ('data' in result) {
      if (result.data.length > max) throw new CatalogError('size')
      return { bytes: result.data, type: result.type, url: url.href }
    }
    // Never inherit a site's credentials, headers, or DNS on redirect.
    if (typeof result.redirect !== 'string' || /[\u0000-\u0020\\\u007f]/.test(result.redirect)) throw new CatalogError('url')
    url = publicUrl(new URL(result.redirect, url).href)
  }
  throw new CatalogError('network')
}
