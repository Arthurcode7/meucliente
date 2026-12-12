import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [tailwindcss()],
  // A CSP permite fontes da própria origem. Mantenha os subconjuntos fora do CSS.
  build: { assetsInlineLimit: 0 }
})
