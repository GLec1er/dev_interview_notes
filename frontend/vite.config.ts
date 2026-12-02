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
        // Стабильные вендорные чанки кэшируются между деплоями; код приложения режется маршрутами
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          if (/node_modules\/(react|react-dom|react-router|react-router-dom|scheduler)\//.test(id)) return 'react'
          if (/node_modules\/(@mui|@emotion|@popperjs)\//.test(id)) return 'mui'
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
