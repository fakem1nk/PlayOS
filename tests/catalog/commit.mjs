import { rolldown } from 'rolldown'
import path from 'node:path'
import fs from 'node:fs/promises'
import os from 'node:os'
import { pathToFileURL } from 'node:url'
const root = path.resolve(import.meta.dirname,'../..')
const temp = await fs.mkdtemp(path.join(os.tmpdir(),'playos-catalog-commit-'))
try {
  globalThis.catalogTestRoot = path.join(temp,'data')
  const mocks = {
    '../store': 'export const dataDir = () => globalThis.catalogTestRoot',
    '../http': 'export const httpFetch = () => { throw Error("Real networking forbidden") }',
    '../log': 'export const log = () => {}',
    './catalog': 'export const ITEM_V=1, searchTitles=()=>[], storeItems=()=>[]',
    './gog': 'export const gogFind=()=>null',
    './srconly': 'export const srcItem=()=>null, withArt=()=>null',
    './catalog-http': 'export { publicUrl } from '+JSON.stringify(path.join(root,'src/main/shop/catalog-http.ts'))+'; export const catalogFetch = (...args) => globalThis.catalogTestFetch(...args)'
  }
  const bundle = await rolldown({
    input:path.join(import.meta.dirname,'commit.ts'), platform:'node',
    resolve:{alias:{'@shared':path.join(root,'src/shared')}},
    plugins:[{name:'commit-fixture',resolveId(source, importer){
      if(importer?.endsWith('shop/sources.ts') || importer?.endsWith('shop\\sources.ts')) { if(Object.hasOwn(mocks,source)) return '\0mock'+source }
    },load(id){if(id.startsWith('\0mock')) return mocks[id.slice(5)]}}]
  })
  const file=path.join(temp,'test.mjs')
  await bundle.write({file,format:'esm'})
  await import(pathToFileURL(file).href)
} finally { await fs.rm(temp,{recursive:true,force:true}) }
