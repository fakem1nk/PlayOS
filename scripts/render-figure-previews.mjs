// Regenerate the two static shelf preview sheets from the interactive vector artwork:
// node scripts/render-figure-previews.mjs (Windows, project dependencies installed).
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const self = fileURLToPath(import.meta.url)
const root = path.dirname(path.dirname(self))
const dest = path.join(root, 'src/renderer/src/lib/figure-previews')

async function paint(ids, columns) {
  const cw = 320, ch = 400, sheets = {}
  for (const kind of ['open', 'locked']) {
    const canvas = document.createElement('canvas')
    canvas.width = columns * cw
    canvas.height = Math.ceil(ids.length / columns) * ch
    const ctx = canvas.getContext('2d')
    for (const [i, source] of [...document.querySelectorAll('svg.tfig')].entries()) {
      source.classList.toggle('is-locked', kind === 'locked')
      const svg = source.cloneNode(true)
      svg.setAttribute('width', cw)
      svg.setAttribute('height', ch)
      svg.setAttribute('font-family', 'Segoe UI, sans-serif')
      svg.removeAttribute('class')
      for (const sel of ['.tfig-body', '.tfig-haze', '.tfig-sparks']) {
        const node = svg.querySelector(sel)
        if (!node) continue
        const style = getComputedStyle(source.querySelector(sel))
        if (style.display === 'none') node.remove()
        else if (sel === '.tfig-body') {
          node.style.opacity = style.opacity
          if (style.filter !== 'none') node.style.filter = style.filter
        }
      }
      const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }))
      try {
        const image = new Image()
        image.src = url
        await image.decode()
        ctx.drawImage(image, (i % columns) * cw, Math.floor(i / columns) * ch, cw, ch)
      } finally { URL.revokeObjectURL(url) }
    }
    sheets[kind] = canvas.toDataURL('image/webp', 0.97).split(',')[1]
  }
  return { ids, columns, sheets }
}

async function main() {
  if (process.versions.electron) {
    const { app, BrowserWindow } = await import('electron')
    const tmp = process.argv.at(-1)
    app.setPath('userData', path.join(tmp, 'profile'))
    await app.whenReady()
    try {
      const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true } })
      win.webContents.session.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (_, done) => done({ cancel: true }))
      win.webContents.on('console-message', (event) => { if (event.level === 'error') console.error(event.message) })
      await win.loadFile(path.join(tmp, 'index.html'))
      const atlas = await win.webContents.executeJavaScript('window.makePreviews()')
      await fs.mkdir(dest, { recursive: true })
      for (const [kind, data] of Object.entries(atlas.sheets))
        await fs.writeFile(path.join(dest, 'figures-' + kind + '.webp'), Buffer.from(data, 'base64'))
      await fs.writeFile(path.join(dest, 'index.json'), JSON.stringify({ columns: atlas.columns, ids: atlas.ids }, null, 2) + '\n')
      app.exit(0)
    } catch (e) { console.error(e); app.exit(1) }
  } else {
    const { build } = await import('vite')
    const { default: react } = await import('@vitejs/plugin-react')
    const tmpParent = await fs.realpath(os.tmpdir())
    const tmp = await fs.mkdtemp(path.join(tmpParent, 'playos-figure-preview-'))
    const entry = 'playos-figure-preview-entry.js'
    const code = `import {createElement as h} from 'react'; import {createRoot} from 'react-dom/client'; import {flushSync} from 'react-dom';
      import {TiviFigure} from '/src/renderer/src/components/TiviFigure.tsx'; import {FIGURES, FIGURE_ROW} from '/src/renderer/src/lib/shelf.ts';
      import css from '/src/renderer/src/styles-shelf.css?inline';
      const style=document.createElement('style'); style.textContent=css; document.head.append(style);
      const el=document.body.appendChild(document.createElement('div')), root=createRoot(el);
      const ids=FIGURES.map(f=>f.id); flushSync(()=>root.render(ids.map(id=>h(TiviFigure,{key:id,id}))));
      window.makePreviews=()=> (${paint.toString()})(ids,FIGURE_ROW);`
    try {
      await build({ root, define: { 'process.env.NODE_ENV': JSON.stringify('production') }, configFile: false, envDir: false, publicDir: false, resolve: { alias: { '@shared': path.join(root, 'src/shared') } },
        plugins: [react(), { name: 'art-baker', resolveId: id => id.endsWith(entry) ? '\0' + entry : null, load: id => id === '\0' + entry ? code : null }],
        build: { outDir: tmp, emptyOutDir: false, lib: { entry, name: 'Art', formats: ['iife'], fileName: () => 'draw.js' } } })
      await fs.writeFile(path.join(tmp, 'index.html'), '<!doctype html><meta charset="utf-8"><body><script src="draw.js"></script>')
      const child = spawnSync(createRequire(import.meta.url)('electron'), [self, tmp], { stdio: 'inherit', windowsHide: true })
      if (child.status !== 0) throw child.error ?? new Error('Art renderer failed: ' + child.status)
    } finally {
      const actual = await fs.realpath(tmp)
      if (path.dirname(actual) === tmpParent && path.basename(actual).startsWith('playos-figure-preview-'))
        await fs.rm(actual, { recursive: true, force: true, maxRetries: 3 })
    }
  }

}
void main().catch(e => { console.error(e); process.exitCode = 1 })
