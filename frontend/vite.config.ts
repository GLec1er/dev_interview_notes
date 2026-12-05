import { createReadStream, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { compression } from 'vite-plugin-compression2'

// Pyodide (Python в браузере для задач с запуском кода) раздаём со своего домена, а не с CDN:
// CSP разрешает только 'self', а CDN бывает недоступен. Файлы лежат в assets/pyodide-<версия>/:
// версия в пути, поэтому для них работает годовой immutable-кэш Caddy на /assets/*.
const pyodideDir = dirname(createRequire(import.meta.url).resolve('pyodide/package.json'))
const pyodideVersion: string = JSON.parse(readFileSync(join(pyodideDir, 'package.json'), 'utf8')).version
const PYODIDE_FILES = ['pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json']
const PYODIDE_TYPES: Record<string, string> = { mjs: 'text/javascript', wasm: 'application/wasm', zip: 'application/zip', json: 'application/json' }

function pyodideAssets(): Plugin {
  const base = `/assets/pyodide-${pyodideVersion}/`
  return {
    name: 'pyodide-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const file = req.url?.startsWith(base) ? req.url.slice(base.length).split('?')[0] : null
        if (!file || !PYODIDE_FILES.includes(file)) return next()
        res.setHeader('Content-Type', PYODIDE_TYPES[file.split('.').pop()!])
        createReadStream(join(pyodideDir, file)).pipe(res)
      })
    },
    generateBundle() {
      for (const file of PYODIDE_FILES) {
        this.emitFile({ type: 'asset', fileName: `assets/pyodide-${pyodideVersion}/${file}`, source: readFileSync(join(pyodideDir, file)) })
      }
    },
  }
}

export default defineConfig({
  plugins: [
    react(),
    pyodideAssets(),
    // .br и .gz рядом с ассетами: Caddy отдаёт их через file_server { precompressed }.
    // wasm и mjs — Pyodide (9,6 МБ → 2,8 МБ br); python_stdlib.zip уже сжат.
    // wasm и data — PGlite (PostgreSQL для SQL-задач): Vite кладёт их в assets/ с хешем в имени.
    compression({ algorithms: ['brotliCompress', 'gzip'], include: /\.(js|mjs|wasm|data|css|html|svg|json|txt)$/, threshold: 1024, deleteOriginalAssets: false }),
  ],
  define: { __PYODIDE_VERSION__: JSON.stringify(pyodideVersion) },
  // pyodide сам подгружает свои файлы по indexURL, PGlite — через new URL(…, import.meta.url):
  // пребандлинг Vite ломает оба
  optimizeDeps: { exclude: ['pyodide', '@electric-sql/pglite'] },
  // Worker с Pyodide — ES-модуль: внутри динамический import(pyodide.asm.mjs)
  worker: { format: 'es' },
  build: {
    manifest: process.env.MANIFEST === '1',
    rollupOptions: {
      output: {
        // Явное имя entry: size-limit считает именно его (общие чанки тоже бывают index-*.js).
        entryFileNames: 'assets/entry-[hash].js',
        // Стабильные вендорные чанки кэшируются между деплоями; код приложения режется маршрутами.
        // В 'mui' только ядро стилей (emotion, system, utils): компоненты @mui/material остаются там,
        // где их используют, — иначе Table/Drawer/Accordion из админки грузились бы на каждой странице.
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          if (/node_modules\/(react|react-dom|react-router|react-router-dom|scheduler)\//.test(id)) return 'react'
          if (/node_modules\/(@emotion|@mui\/(system|utils|styled-engine|private-theming))\//.test(id)) return 'mui'
          return undefined
        },
      },
    },
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: [
      'interviewbox.ru',
      'www.interviewbox.ru',
      'localhost',
      'frontend'
    ]
  }
})
