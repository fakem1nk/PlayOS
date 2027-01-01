import type { StoreSource } from '@shared/types'
import { getLang } from '@shared/i18n'
import { catalogFetch, CatalogError, publicUrl } from './catalog-http'
import { addCatalogSource, listSources } from './sources'

type Item = { name: string; url: string }
type Scan = { id: string; controller: AbortController; items: Item[]; deadline: number; adding: boolean }
let active: Scan | undefined
const TTL = 10 * 60_000
const MAX_RESULTS = 300

const errors = {
  url: ['Нужна публичная HTTPS-ссылка без учётных данных.', 'A public HTTPS URL without credentials is required.'],
  network: ['Каталог недоступен или не ответил вовремя.', 'Catalog unavailable or timed out.'],
  size: ['Файл каталога слишком большой.', 'Catalog file is too large.'],
  cancel: ['Поиск отменён или устарел.', 'Search cancelled or expired.'],
  format: ['Не удалось распознать формат каталога.', 'Catalog format is not recognized.'],
  empty: ['Новых подходящих источников в каталоге нет.', 'No new eligible sources in the catalog.'],
  add: ['Не удалось проверить и добавить выбранный источник.', 'Could not validate and add the selected source.']
}
const msg = (e: unknown, fallback: 'network' | 'add' = 'network') =>
  errors[e instanceof CatalogError ? e.code : fallback][getLang() === 'en' ? 1 : 0]
const tokenValid = (id: unknown): id is string => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(id)

const label = (name: string) => name.replace(/[\p{Cc}\p{Cf}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 100)

export function parseCatalog(json: unknown, base: string): Item[] {
  let records: unknown[]
  if (Array.isArray(json)) records = json
  else if (json && typeof json === 'object' && 'sources' in json && Array.isArray(json.sources)) records = json.sources
  else if (json && typeof json === 'object' && 'downloads' in json && Array.isArray(json.downloads)) {
    // No entry inspection or source import on preview.
    records = [{name: 'name' in json ? json.name : new URL(base).hostname, url: base}]
  } else throw new CatalogError('format')
  const seen = new Set<string>()
  const items: Item[] = []
  for (const raw of records.slice(0, 1000)) {
    if (!raw || typeof raw !== 'object' ||
      !('url' in raw) || typeof raw.url !== 'string' || raw.url.length > 2000) continue
    try {
      const url = publicUrl(raw.url.trim()).href
      const name = label('name' in raw && typeof raw.name === 'string' ? raw.name : 'title' in raw && typeof raw.title === 'string' ? raw.title : '')
      if (!name || seen.has(url)) continue
      seen.add(url)
      items.push({ name, url })
      if (items.length >= MAX_RESULTS) break
    } catch { /* skip invalid/untrusted records */ }
  }
  return items
}

export function cancelCatalog(id: unknown) {
  if (active && active.id === id) { active.controller.abort(); active = undefined }
}
export async function previewCatalog(raw: unknown, id: unknown, fetcher = catalogFetch): Promise<{ items?: Item[]; error?: string }> {
  if (!tokenValid(id)) return { error: msg(new CatalogError('url')) }
  if (active) cancelCatalog(active.id)
  const scan: Scan = { id, controller: new AbortController(), items: [], deadline: Date.now() + TTL, adding: false }
  active = scan
  try {
    const url = publicUrl(typeof raw === 'string' ? raw.trim() : raw)
    const deadline = AbortSignal.timeout(15_000)
    const signal = AbortSignal.any([scan.controller.signal, deadline])
    // The catalog website is a client-rendered SPA; use its public read-only
    // directory API only when the user has explicitly entered that website.
    const site = url.hostname === 'library.hydra.wiki' && /^\/(?:sources\/?|)$/.test(url.pathname)
    const combined: Item[] = []
    const seen = new Set<string>()
    for (let page = 1; page <= (site ? 4 : 1); page++) {
      const endpoint = site ? 'https://api.hydralibrary.com/sources' + (page === 1 ? '' : '?page=' + page + '&limit=30') : url.href
      const response = await fetcher(endpoint, 4 * 1024 * 1024, signal)
      if (active !== scan || signal.aborted) throw new CatalogError('cancel')
      let json: unknown
      try { json = JSON.parse(response.bytes.toString('utf8').replace(/^\uFEFF/, '')) }
      catch { throw new CatalogError('format') }
      for (const item of parseCatalog(json, response.url)) {
        if (seen.has(item.url)) continue
        seen.add(item.url)
        combined.push(item)
        if (combined.length >= MAX_RESULTS) break
      }
      if (!site || !json || typeof json !== 'object' || !('totalPages' in json) ||
          typeof json.totalPages !== 'number' || !Number.isInteger(json.totalPages) || page >= json.totalPages ||
          combined.length >= MAX_RESULTS) break
    }
    const existing = new Set(listSources(false).flatMap(s => {
      try { return [publicUrl(s.url).href] } catch { return [s.url] }
    }))
    scan.items = combined.filter(i => !existing.has(i.url))
    if (!scan.items.length) throw new CatalogError('empty')
    return { items: scan.items }
  } catch (e) {
    const timedOut = !scan.controller.signal.aborted && e instanceof CatalogError && e.code === 'cancel'
    if (active === scan) cancelCatalog(scan.id)
    return { error: msg(timedOut ? new CatalogError('network') : e) }
  }
}

export async function importCatalog(id: unknown, url: unknown, adder = addCatalogSource): Promise<{ source?: StoreSource; error?: string }> {
  const scan = active
  if (!scan || scan.id !== id || scan.adding || Date.now() > scan.deadline || !scan.items.some(i => i.url === url))
    return { error: msg(new CatalogError('cancel')) }
  scan.adding = true
  const signal = AbortSignal.any([scan.controller.signal, AbortSignal.timeout(60_000)])
  try {
    const result = await adder(url as string, signal)
    if (!result.source) return { error: msg(new CatalogError('add')) }
    scan.items = scan.items.filter(i => i.url !== url)
    return result
  } catch (e) { return { error: msg(e, 'add') } }
  finally { scan.adding = false }
}
