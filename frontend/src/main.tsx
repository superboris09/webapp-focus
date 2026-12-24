import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import '@fontsource/newsreader/500.css'
import '@fontsource/newsreader/600.css'
import '@fontsource/source-sans-3/400.css'
import '@fontsource/source-sans-3/600.css'
import { hydrateLanguage, LanguageProvider } from './i18n'
import { applyTheme, readTheme } from './public/useTheme'
import { ensureGuestSessionReady } from './identity/guestSession'
import App from './shell/App'
import './shell/styles.css'

applyTheme(readTheme())
hydrateLanguage()

void ensureGuestSessionReady().finally(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <BrowserRouter>
        <LanguageProvider>
          <App />
        </LanguageProvider>
      </BrowserRouter>
    </StrictMode>,
  )
})
