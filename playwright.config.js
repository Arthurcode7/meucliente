import { defineConfig } from '@playwright/test'
export default defineConfig({
 testDir:'./tests',
 testMatch:'**/*.spec.js',
 fullyParallel:true,
 use:{baseURL:'http://127.0.0.1:4173',launchOptions:{executablePath:process.env.MEUCLIENTE_CHROMIUM||undefined}},
 webServer:{env:process.env.MEUCLIENTE_TEST_SUPABASE==='1'?{VITE_SUPABASE_URL:'http://127.0.0.1:54321'}:undefined,command:process.env.MEUCLIENTE_TEST_WORKERS==='1'?'wrangler dev --ip 127.0.0.1 --port 4173':'npm run dev -- --host 127.0.0.1 --port 4173 --strictPort',url:'http://127.0.0.1:4173',reuseExistingServer:false}
})
