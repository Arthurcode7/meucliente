import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'
export default defineConfig({
  plugins: [tailwindcss()],
  // A CSP permite apenas fontes servidas pelo próprio site.
  build: { assetsInlineLimit: 0 },
})
