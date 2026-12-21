import react from '@vitejs/plugin-react'
import basicSsl from '@vitejs/plugin-basic-ssl'
import { defineConfig, type Plugin } from 'vite'

// The app never talks to a server, so the built page may only load its own files.
// blob: is needed for the audio worklet (listener.ts) and Tone.js's timer worker.
const CSP = [
  "default-src 'none'",
  "script-src 'self' blob:",
  'worker-src blob:',
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "manifest-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ')

const csp = (): Plugin => ({
  name: 'csp',
  apply: 'build', // the dev server needs inline scripts for hot reload
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' },
  ],
})

// https://vite.dev/config/
// `npm run dev:phone` (mode "phone") serves over HTTPS on the LAN so a phone can use the mic.
export default defineConfig(({ mode }) => ({
  base: './', // works at any path, including GitHub Pages' /gitar/
  plugins: [react(), csp(), ...(mode === 'phone' ? [basicSsl()] : [])],
}))
