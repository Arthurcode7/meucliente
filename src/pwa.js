let promptEvent,knownInstall=false
const standalone=matchMedia('(display-mode: standalone)')
const installed=()=>knownInstall||standalone.matches||navigator.standalone===true
const hide=()=>{document.querySelector('#install-app')?.remove()}
window.addEventListener('beforeinstallprompt',event=>{
 event.preventDefault()
 promptEvent=event
})
window.addEventListener('appinstalled',()=>{knownInstall=true;promptEvent=null;hide()})
standalone.addEventListener?.('change',()=>{if(installed())hide()})
export function installOption(){
 if(installed())return ''
 return '<button class="button secondary" type="button" id="install-app">Instalar MeuCliente</button>'
}
export async function bindInstall(){
 const option=document.querySelector('#install-app')
 if(!option)return
 option.addEventListener('click',install)
 if(!navigator.getInstalledRelatedApps)return
 try{
  const apps=await navigator.getInstalledRelatedApps()
  if(apps.some(app=>app.platform==='webapp'&&app.url===location.origin+'/manifest.webmanifest')){
   knownInstall=true
   hide()
  }
 }catch{ /* A detecção depende do navegador. */ }
}
async function install(){
 if(installed())return hide()
 if(promptEvent){
  const event=promptEvent
  promptEvent=null
  try{
   await event.prompt()
   if((await event.userChoice).outcome==='accepted')hide()
   return
  }catch{ /* Mostra o caminho manual. */ }
 }
 const apple=/iPhone|iPad|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1
 const tip=apple?'No Safari, toque em Compartilhar e depois em Adicionar à Tela de Início.':
 /Android/.test(navigator.userAgent)?'No Chrome, abra o menu ⋮ e escolha Instalar aplicativo ou Adicionar à tela inicial.':
 'No Chrome ou Edge, procure Instalar na barra de endereço ou no menu do navegador. No Safari do Mac, abra Arquivo e escolha Adicionar ao Dock.'
 const {popup}=await import('./components/ui.js')
 popup('Instalar MeuCliente','<p>'+tip+'</p><p>Se a opção não aparecer, confira se o app já está instalado ou use um navegador compatível.</p>')
}
const notice=document.querySelector('#network')
function network(){notice.hidden=navigator.onLine}
network()
window.addEventListener('online',network)
window.addEventListener('offline',network)
if(import.meta.env.PROD&&'serviceWorker' in navigator){
 window.addEventListener('load',()=>navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).catch(()=>{}),{once:true})
}
