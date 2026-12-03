import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { compression } from 'vite-plugin-compression2'

export default defineConfig({
  plugins: [
    react(),
    // .br и .gz рядом с ассетами: Caddy отдаёт их через file_server { precompressed }
    compression({ algorithms: ['brotliCompress', 'gzip'], include: /\.(js|css|html|svg|json|txt)$/, threshold: 1024, deleteOriginalAssets: false }),
  ],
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
