import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  // Zeitpunkt des Builds – steht in den Einstellungen unter „Über merkio“, damit sich
  // erkennen lässt, welche Version der Web-App gerade läuft
  define: { __BUILD__: JSON.stringify(new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC') },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // Neue Version erst auf „Neu laden“ (UpdateBanner), nie mitten im Schreiben
      registerType: 'prompt',
      includeAssets: ['favicon.ico', 'apple-touch-icon.png', 'icons/*.png'],
      manifest: {
        name: 'Merkio',
        short_name: 'Merkio',
        description: 'Einkaufslisten, To-dos, Notizen & Rezepte',
        theme_color: '#0050AA',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        // Web-Push: Anzeige und Klick auf Benachrichtigungen
        importScripts: ['push-sw.js'],
        // Rückkehrseite der Microsoft-Anmeldung nie durch die App ersetzen
        navigateFallbackDenylist: [/^\/ms-redirect\.html/],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/api\.merkio\.de\/.*/,
            handler: 'NetworkFirst',
            options: { cacheName: 'api-cache', networkTimeoutSeconds: 10 },
          },
        ],
      },
    }),
  ],
})
