import { defineConfig, loadEnv } from 'vite'
import {handle} from './api/quotes.js'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [tailwindcss(),{name:'quotes-local', configureServer(server){
    const env=loadEnv(server.config.mode,process.cwd(),['VITE_SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY'])
    server.middlewares.use('/api/quotes',(req,res)=>handle(req,res,env))
  }}],
  // A CSP permite fontes da própria origem. Mantenha os subconjuntos fora do CSS.
  build: { assetsInlineLimit: 0 }
})
