import { rpc } from '../services/supabase.js'
import { escape as e } from '../utils/data.js'
import { button,confirmAction,toast } from '../components/ui.js'

export async function bindDevices(ctx){
 const box=document.querySelector('#device-settings')
 if(!box||!ctx.session)return
 const show=devices=>{
  box.innerHTML=`<section class="panel settings-panel"><h2>Dispositivos · ${devices.length}/2</h2>
   <p>Ao entrar em um terceiro dispositivo, o acesso mais antigo ao MeuCliente é revogado.</p>
   <ul class="settings-list">${devices.map(d=>`<li><div><strong>${d.current?'Este dispositivo':e(d.label)}</strong>
   <small>Entrada em ${e(new Date(d.started).toLocaleString('pt-BR'))}</small></div>
   ${d.current?'':button('Revogar acesso','button danger-outline','',`type="button" data-revoke="${e(d.id)}"`)}</li>`).join('')}</ul></section>`
 }
 box.textContent='Consultando dispositivos…'
 try{show(await rpc('account_devices',{}))}
 catch{box.textContent='Não foi possível consultar os dispositivos. Reabra as configurações.'}
 box.onclick=ev=>{
  const target=ev.target.closest('[data-revoke]')
  if(!target)return
  confirmAction('Revogar acesso?','Será preciso entrar novamente para acessar o MeuCliente nesse dispositivo.',async()=>{
   show(await rpc('account_devices',{revoke_id:target.dataset.revoke}))
   toast('Acesso revogado.')
  })
 }
}
