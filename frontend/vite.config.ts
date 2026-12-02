import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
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
