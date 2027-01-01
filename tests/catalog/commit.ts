import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { addCatalogSource, listSources, setSourcesListener } from '../../src/main/shop/sources'

const root = (globalThis as any).catalogTestRoot as string
const shop = path.join(root,'shop')
const listPath = path.join(shop,'sources.json')
const controller = new AbortController()
const fixture = {name:'Open samples\u202e', downloads:[
  {title:'Open Source Sample',uris:['https://example.org/license.txt','file:///C:/bad'],fileSize:'1 MB',uploadDate:'2025-01-01'},
  {title:' ',uris:['https://example.org/invalid']},
  {title:'Invalid links',uris:['javascript:alert(1)']},
  null
]}
let calls = 0, changes = 0
setSourcesListener(()=>changes++)
;(globalThis as any).catalogTestFetch = async () => ({ bytes:Buffer.from(JSON.stringify(fixture)), type:'application/json', url:'https://example.org/catalog.json' })
const source = (await addCatalogSource('https://example.org/catalog.json', controller.signal)).source
assert.ok(source)
assert.equal(source.name,'Open samples')
assert.equal(source.count,1)
assert.equal(source.catalog,true)
assert.equal(changes,1)
const persisted = JSON.parse(await fs.readFile(listPath,'utf8'))
assert.deepEqual(persisted,listSources(false))
const cachePath = path.join(shop,'sources',source.id+'.json')
const entries = JSON.parse(await fs.readFile(cachePath,'utf8'))
assert.deepEqual(entries.list[0].u,['https://example.org/license.txt'])
assert.ok(entries.list[0].k.length)
const baseline = await fs.readFile(listPath,'utf8')
;(globalThis as any).catalogTestFetch = async () => { calls++; return {bytes:Buffer.from('{"name":"bad"}')} }
assert.ok((await addCatalogSource('https://example.org/invalid.json',controller.signal)).error)
assert.equal(calls,1)
;(globalThis as any).catalogTestFetch = async () => { calls++; controller.abort(); return {bytes:Buffer.from(JSON.stringify(fixture))} }
assert.ok((await addCatalogSource('https://example.org/cancel.json',controller.signal)).error)
assert.equal(calls,2)
assert.equal(await fs.readFile(listPath,'utf8'),baseline)
assert.equal(listSources(false).length,1)
assert.equal(changes,1)
assert.deepEqual(await fs.readdir(path.join(shop,'sources')),[source.id+'.json'])

// Simulate an atomic list write that cannot replace the destination file.
await fs.rename(listPath,listPath+'.bak')
await fs.mkdir(listPath)
;(globalThis as any).catalogTestFetch = async () => ({bytes:Buffer.from(JSON.stringify(fixture))})
assert.ok((await addCatalogSource('https://example.org/failed-write.json',new AbortController().signal)).error)
assert.equal(listSources(false).length,1)
assert.equal(changes,1)
assert.deepEqual(await fs.readdir(path.join(shop,'sources')),[source.id+'.json'])
assert.equal(await fs.readFile(listPath+'.bak','utf8'),baseline)
console.log('PASS actual addCatalogSource: normalized source + atomic disk index + invalid schema/cancel/failed list write preserve original index and cache')
