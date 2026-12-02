// Считает gzip-вес JS/CSS, который браузер грузит на старте маршрута: entry + статические импорты + чанк самой страницы.
// Запуск: MANIFEST=1 yarn build && node scripts/entry-size.mjs
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const manifest = JSON.parse(readFileSync('dist/.vite/manifest.json', 'utf8'))
const entry = Object.values(manifest).find((c) => c.isEntry)
const gz = (file) => gzipSync(readFileSync(`dist/${file}`), { level: 9 }).length

const collect = (key, seen = new Set()) => {
  if (seen.has(key)) return seen
  seen.add(key)
  for (const dep of manifest[key].imports ?? []) collect(dep, seen)
  return seen
}

const entryKey = Object.keys(manifest).find((k) => manifest[k] === entry)
const report = (label, pageSrc) => {
  const keys = collect(entryKey)
  if (pageSrc) collect(Object.keys(manifest).find((k) => k.endsWith(pageSrc)), keys)
  const files = new Set()
  for (const k of keys) {
    files.add(manifest[k].file)
    for (const css of manifest[k].css ?? []) files.add(css)
  }
  const total = [...files].reduce((sum, f) => sum + gz(f), 0)
  console.log(`${label}: ${(total / 1024).toFixed(1)} KiB gzip (${files.size} files)`)
}

report('/ (HomePage)', 'src/pages/HomePage/index.tsx')
report('/login', 'src/pages/LoginPage.tsx')
