import assert from 'node:assert/strict'
import { publicUrl, publicIPv4, resolvePublic, catalogFetch } from '../../src/main/shop/catalog-http'
import { parseCatalog, previewCatalog, importCatalog, cancelCatalog } from '../../src/main/shop/source-directory'

const signal = new AbortController().signal
const fixture = { sources: [
  { title: 'Open assets <script>alert(1)</script>\u202E', url: 'https://example.org/a.json#entry' },
  { name: 'duplicate', url: 'https://example.org/a.json' },
  { name: 'bad', url: 'https://127.0.0.1/x' },
  { name: 'wrong', url: 'javascript:alert(1)' },
  { name: 'missing' }
] }
const items = parseCatalog(fixture, 'https://example.org')
assert.deepEqual(items, [{name:'Open assets <script>alert(1)</script>', url:'https://example.org/a.json'}])
assert.throws(() => parseCatalog({unexpected: []}, 'https://example.org'))
assert.equal(parseCatalog(Array.from({length: 500}, (_, i) => ({name:'Test', url:'https://example.org/'+i})), 'https://example.org').length, 300)

for (const ip of ['0.0.0.0','10.1.2.3','100.64.0.1','127.2.3.4','169.254.1.1','172.16.0.1','192.168.1.1','192.0.2.1','198.18.0.1','198.51.100.1','203.0.113.1','224.0.0.1','::ffff:127.0.0.1','::1']) assert.equal(publicIPv4(ip), false, ip)
assert.equal(publicIPv4('8.8.8.8'), true)
for (const u of ['http://example.org','https://user:pw@example.org','https://@example.org','https://127.1','https://0x7f000001','https://[::ffff:7f00:1]','https://abc.local','https://localhost','https://example.org:8080','https://example.org\\\\@localhost']) assert.throws(() => publicUrl(u), undefined, u)
const goodDns = async () => [{address:'8.8.8.8',family:4}]
const badDns = async () => [{address:'8.8.8.8',family:4},{address:'10.0.0.1',family:4}]
await assert.rejects(resolvePublic('example.org', signal, badDns))
let hops = 0
await assert.rejects(catalogFetch('https://example.org/start', 32, signal, {
  resolve: goodDns, hop: async (_u, ip) => { assert.equal(ip,'8.8.8.8'); hops++; return {redirect:'https://127.0.0.1/secret'} }
}))
assert.equal(hops, 1)
await assert.rejects(catalogFetch('https://example.org/start', 32, signal, {
  resolve: async (host) => host==='example.org' ? goodDns() : badDns(),
  hop: async () => ({redirect:'https://example.net/rebound'})
}))
await assert.rejects(catalogFetch('https://example.org/start', 32, signal, {
  resolve: goodDns, hop: async () => ({data:Buffer.alloc(33),type:'application/json'})
}))
let redirected = 0
await assert.rejects(catalogFetch('https://example.org/start', 32, signal, {
  resolve: goodDns, hop: async () => ({redirect:'/page'+ ++redirected})
}))
assert.equal(redirected, 4)
const slow = new AbortController()
const slowDns = resolvePublic('example.org', slow.signal, () => new Promise(()=>{}))
slow.abort()
await assert.rejects(slowDns)
const timeout = AbortSignal.timeout(20)
const keepAlive = setTimeout(()=>{},250)
try { await assert.rejects(catalogFetch('https://example.org/start',32,timeout,{ resolve: goodDns, hop: () => new Promise(()=>{}) })) } finally { clearTimeout(keepAlive) }

const fake = async (url: string) => ({bytes:Buffer.from(JSON.stringify(fixture)),type:'application/json',url})
let pageCount = 0
const result = await previewCatalog('https://library.hydra.wiki/', 'test1', async (url) => {
  pageCount++
  assert.equal(new URL(url).searchParams.get('page') ?? '1',String(pageCount))
  return {bytes:Buffer.from(JSON.stringify({...fixture,totalPages:999})),type:'application/json',url}
})
assert.equal(pageCount,4)
assert.deepEqual(result.items,items)
let addCount = 0
const add = async (url: string, abort: AbortSignal) => {
  abort.throwIfAborted()
  addCount++
  return {source:{id:'id',name:'Open assets',url,count:1,addedAt:0, catalog:true}}
}
assert.ok((await importCatalog('test1','https://example.org/not-selected', add)).error)
assert.equal(addCount,0)
assert.ok((await importCatalog('test1',items[0].url,add)).source)
assert.equal(addCount,1)
assert.ok((await importCatalog('test1',items[0].url,add)).error)

await previewCatalog('https://example.org', 'test2', fake)
const inFlight = importCatalog('test2', items[0].url, async (url, abort) => {
  await new Promise(resolve => setImmediate(resolve))
  return add(url,abort)
})
cancelCatalog('test2')
assert.ok((await inFlight).error)
assert.equal(addCount,1)

const preview = previewCatalog('https://example.org', 'test3', async (url) => {
  await new Promise(resolve=>setImmediate(resolve))
  return fake(url)
})
cancelCatalog('test3')
assert.ok((await preview).error)
assert.ok((await importCatalog('test3',items[0].url,add)).error)
assert.equal(addCount,1)
const invalid = await previewCatalog('https://example.org','bad-json',async url=>({bytes:Buffer.from('not JSON'),type:'text/html',url}))
assert.ok(invalid.error)
console.log('PASS catalog: metadata, malformed, duplicate, result cap, dangerous labels/URLs, DNS pin/rebind, private redirects, size, redirect cap, abort, pagination, membership, confirmation, duplicate add, cancel preview/add')
