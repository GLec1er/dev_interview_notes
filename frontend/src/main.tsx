import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ErrorBoundary } from 'react-error-boundary'
import './fonts.css'
import './index.css'
import App from './App.tsx'
import { ErrorFallback } from './components/ErrorFallback'

import { sessionStore } from './lib/storage'

// Новый деплой удаляет старые чанки: при ошибке подгрузки один раз перезагружаем страницу
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault()
  const key = 'preload-reload-at'
  const last = Number(sessionStore.get(key) ?? 0)
  if (Date.now() - last > 10_000) {
    sessionStore.set(key, String(Date.now()))
    window.location.reload()
  }
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary FallbackComponent={ErrorFallback}>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
