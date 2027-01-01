import { rolldown } from 'rolldown'
import path from 'node:path'
import fs from 'node:fs/promises'
import os from 'node:os'
import { pathToFileURL } from 'node:url'
const root = path.resolve(import.meta.dirname, '../..')
const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'playos-catalog-tests-'))
try {
  const bundle = await rolldown({
    input: path.join(import.meta.dirname, 'suite.ts'),
    platform: 'node',
    resolve: { alias: { '@shared': path.join(root, 'src/shared') } },
    plugins: [{
      name: 'catalog-test-storage',
      resolveId(source, importer) { if (source === './sources' && importer?.endsWith('source-directory.ts')) return '\0catalog-test-storage' },
      load(id) { if (id === '\0catalog-test-storage') return 'export const listSources = () => []; export const addCatalogSource = () => { throw Error("Real source access forbidden in unit tests") }' }
    }]
  })
  const file = path.join(temp, 'test.mjs')
  await bundle.write({ file, format: 'esm' })
  await import(pathToFileURL(file).href)
} finally { await fs.rm(temp, { recursive: true, force: true }) }
