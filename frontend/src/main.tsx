import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import '@fontsource/rubik/400.css'
import '@fontsource/rubik/500.css'
import '@fontsource/rubik/600.css'
import '@fontsource/rubik/700.css'
import { hydrateLanguage, LanguageProvider } from './i18n'
import { applySkin, readSkin } from './public/useSkin'
import { applyTheme, readTheme } from './public/useTheme'
import { ensureGuestSessionReady } from './identity/guestSession'
import App from './shell/App'
import FeatureBoundary from './shell/FeatureBoundary'
import './shell/styles.css'
import './shell/chrome.css'
import './public/public.css'
import './identity/account.css'
import './dashboard/dashboard.css'

applyTheme(readTheme())
applySkin(readSkin())
hydrateLanguage()

void ensureGuestSessionReady().finally(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <FeatureBoundary fallback={<p>Focus could not start. Reload the page.</p>}>
        <BrowserRouter>
          <LanguageProvider>
            <App />
          </LanguageProvider>
        </BrowserRouter>
      </FeatureBoundary>
    </StrictMode>,
  )
})
