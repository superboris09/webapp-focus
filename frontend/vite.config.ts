import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { DOCUMENT_CSP_META, DOCUMENT_SECURITY_HEADERS } from './src/securityHeaders.ts'

function documentSecurity(): Plugin {
  return {
    name: 'document-security',
    transformIndexHtml(html) {
      const meta = [
        `<meta http-equiv="Content-Security-Policy" content="${DOCUMENT_CSP_META}">`,
        `<meta name="referrer" content="strict-origin-when-cross-origin">`,
      ].join('\n    ')
      return html.replace('</head>', `    ${meta}\n  </head>`)
    },
  }
}

export default defineConfig({
  plugins: [react(), documentSecurity()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    headers: DOCUMENT_SECURITY_HEADERS,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true,
      },
    },
  },
  preview: {
    headers: DOCUMENT_SECURITY_HEADERS,
  },
})
