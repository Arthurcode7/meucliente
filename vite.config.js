import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import { defineConfig, loadEnv } from 'vite'
import {handle} from './api/quotes.js'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [tailwindcss(),{
    name:'public-worker',apply:'build',enforce:'post',
    generateBundle(_,bundle){
      const template=readFileSync('server/worker.js','utf8')
      const files=Object.keys(bundle).filter(k=>/^assets\/.+\.(css|js|woff2)$/.test(k)).map(k=>'/'+k).sort()
      const hash=createHash('sha256').update(template).update(JSON.stringify(files))
      for(const icon of ['meucliente.svg','icon-180.png','icon-192.png','icon-512.png','maskable-512.png']){
        files.push('/'+icon)
        hash.update(readFileSync('public/'+icon))
      }
      this.emitFile({type:'asset',fileName:'sw.js',source:template.replace("'__FILES__'",JSON.stringify(files)).replace('__BUILD__',hash.digest('hex').slice(0,16))})
    }
  },{name:'quotes-local', configureServer(server){
    const env=loadEnv(server.config.mode,process.cwd(),['VITE_SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY'])
    server.middlewares.use('/api/quotes',(req,res)=>handle(req,res,env))
  }}],
  // A CSP permite fontes da própria origem. Mantenha os subconjuntos fora do CSS.
  build: { assetsInlineLimit: 0 }
})
