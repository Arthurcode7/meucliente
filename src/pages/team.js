import {bindForm,button,closePopup,formError,input,popup,skeleton,toast} from '../components/ui.js'
import {escape as e} from '../utils/data.js'
import {rpc} from '../services/supabase.js'

const command=(action,payload)=>rpc('team_command',{action,payload})
const submit=(label,style='primary')=>button(label,'button '+style,'','type="submit"')

export function joinForm(){
 return `<details id="team-join"><summary class="text-link">Recebi um convite para uma equipe</summary>
 <form class="stack" autocomplete="off">
 <p>Use a conta do e-mail convidado. Ao entrar, você trabalhará na empresa que enviou o código.</p>
 ${input('Código do convite','token','',{required:true,autocomplete:'off'})}
 ${formError}${submit('Entrar na equipe')}</form></details>`
}

function activity(events){
 if(!events?.length)return ''
 const actions={invite:'Convite criado',join:'Entrada na equipe',revoke:'Convite revogado',remove:'Membro removido',edit:'Permissões atualizadas',plan:'Plano atualizado'}
 const resources={customers:'Cliente',interactions:'Atendimento',tags:'Marcador'}
 const verbs={insert:'criado',update:'editado',delete:'excluído'}
 return `<details><summary>Atividade recente</summary><ul class="settings-list">${events.map(event=>{
  const [kind,op]=event.operation.split('.')
  const label=actions[kind]||(resources[kind]&&verbs[op]?resources[kind]+' '+verbs[op]:'Atualização')
  return `<li><div><strong>${e(label)}</strong><small>${e(event.name||'Sistema')} · ${e(new Date(event.happened).toLocaleString('pt-BR'))}</small></div></li>`
 }).join('')}</ul></details>`
}

export function bindJoin(ctx){
 const form=document.querySelector('#team-join form')
 if(!form||ctx.org)return
 bindForm(form,async data=>{
  const token=data.get('token').trim()
  if(!token)throw Error('Cole o código do convite.')
  const result=await command('join',{token})
  if(!result?.org)throw Error('Não foi possível confirmar sua entrada. Atualize a página.')
  form.reset()
  location.replace('/app')
 })
}

function showCode(token,email){
 const dialog=popup('Convite criado',`<div class="stack">
 <p>Envie este código somente para <strong>${e(email)}</strong>. Ele vale por 48 horas e só aparece agora.</p>
 <p>A pessoa deve acessar o MeuCliente com esse e-mail e escolher “Recebi um convite para uma equipe” na configuração inicial.</p>
 <label>Código do convite<input readonly autocomplete="off" spellcheck="false"></label>
 ${button('Copiar código','button primary','','type="button"')}
 <p role="status"></p></div>`)
 const box=dialog.querySelector('.stack')
 const field=box.querySelector('input')
 field.value=token
 box.querySelector('button').onclick=async()=>{
  const status=box.querySelector('[role=status]')
  try{await navigator.clipboard.writeText(field.value);status.textContent='Código copiado.'}
  catch{field.select();status.textContent='Use a opção Copiar do dispositivo.'}
 }
 dialog.addEventListener('close',()=>box.remove(),{once:true})
}

const check=(key,label,checked)=>`<label class="check"><input type="checkbox" name="${key}" ${checked?'checked':''}>${label}</label>`
function permissions(current,plan,save){
 const editing=Boolean(current.id)
 const dialog=popup(editing?'Editar permissões':'Convidar funcionário',`<form class="stack">
 ${editing?`<p>${e(current.name)}</p>`:input('E-mail do funcionário','email','',{required:true,type:'email',max:254,autocomplete:'off'})}
 <p>Todos os membros podem consultar clientes e atendimentos.</p>
 ${check('crm','Cadastrar e editar clientes e atendimentos',current.crm)}
 ${check('quotes','Trabalhar com orçamentos',current.quotes)}
 ${plan==='business'?check('links','Gerenciar links de aprovação',current.links):'<p class="muted">A gestão de links por funcionários está disponível no Empresarial.</p>'}
 ${editing?'':'<p>O convite reserva uma vaga por 48 horas. Você enviará o código ao funcionário.</p>'}
 ${formError}${submit(editing?'Salvar permissões':'Gerar convite')}</form>`,async data=>{
  const rights={crm:data.has('crm'),quotes:data.has('quotes'),links:data.has('quotes')&&data.has('links')}
  if(editing)await save('edit',{id:current.id,...rights})
  else await save('invite',{email:data.get('email').trim(),...rights})
 })
 const {quotes,links}=dialog.querySelector('form').elements
 if(links){
  const toggle=()=>{links.disabled=!quotes.checked;if(links.disabled)links.checked=false}
  quotes.onchange=toggle
  toggle()
 }
}

function confirmRemoval(action,row,save){
 const revoke=action==='revoke'
 const title=revoke?'Revogar convite':'Remover funcionário'
 const subject=e(revoke?row.email:row.name)
 popup(title,`<form class="stack"><p>${revoke?`Cancelar o convite de ${subject} e liberar a vaga?`:`Remover o acesso de ${subject} à empresa? Os registros serão preservados.`}</p>
 ${formError}${submit(title,'danger')}</form>`,()=>save(action,{id:row.id}))
}

const actionButton=(action,label,id='',style='secondary')=>button(label,'button '+style,'',`type="button" data-team="${action}" data-id="${e(id)}"`)
function memberRow(m){
 const owner=m.role==='owner'
 const rights=['Consulta',m.crm&&'Clientes e atendimentos',m.quotes&&'Orçamentos',m.links&&'Links'].filter(Boolean)
 return `<li><div><strong>${e(m.name||'Membro')}</strong><small>${owner?'Proprietário':rights.join(' · ')}</small></div>
 ${owner?'':`<div class="actions">${actionButton('edit','Permissões',m.id)}${actionButton('remove','Remover',m.id,'danger-outline')}</div>`}</li>`
}

export async function bindTeam(ctx){
 const box=document.querySelector('#team-settings')
 if(!box||ctx.org.owner_id!==ctx.session.user.id)return
 const org=ctx.org.id
 box.innerHTML=skeleton()
 let team
 try{team=await command('list',{org})}
 catch(error){
  box.innerHTML=`<h2>Equipe</h2><p role="alert">${e(error.message)}</p>${actionButton('retry','Tentar novamente')}`
  box.querySelector('button').onclick=()=>bindTeam(ctx)
  return
 }
 if(!box.isConnected)return
 const {members,invites,seats,used,plan,customers,limit}=team
 const upgrade=plan==='individual'?'Profissional':plan==='professional'?'Empresarial':''
 box.innerHTML=`<div class="inline-heading"><h2>Equipe</h2><span class="pill">${e(used)} de ${e(seats)} vagas</span></div>
 <p>O proprietário e os convites pendentes ocupam vagas.</p>
 <ul class="settings-list">${members.map(memberRow).join('')}</ul>
 ${invites.length?`<h3>Convites pendentes</h3><ul class="settings-list">${invites.map(inv=>`<li><div><strong>${e(inv.email)}</strong><small>Expira em ${new Date(inv.expires).toLocaleString('pt-BR')}</small></div>${actionButton('revoke','Revogar',inv.id)}</li>`).join('')}</ul>`:''}
 ${used<seats?actionButton('invite','Convidar funcionário','','primary'):`<p>Não há vagas disponíveis. ${upgrade?'Para ampliar a equipe, escolha o plano '+upgrade+'.':'Libere uma vaga antes de convidar outra pessoa.'}</p>`}
 <p>Clientes ativos · ${e(customers)} de ${e(limit)}${customers>=limit?(upgrade?' · Amplie o limite com o '+upgrade+'.':' · Arquive um cliente para abrir uma vaga.'):''}</p>${activity(team.events)}`
 async function save(action,values){
  const source=document.querySelector('#dialog form')
  const result=await command(action,{org,...values})
  if(!box.isConnected)return
  if(source?.isConnected&&source.closest('dialog').open){
   if(action==='invite')showCode(result.token,values.email)
   else{closePopup();toast({edit:'Permissões salvas.',remove:'Funcionário removido.',revoke:'Convite revogado.'}[action])}
  }else if(action==='invite')toast('Convite criado. Revogue e gere outro se precisar do código.')
  await bindTeam(ctx)
 }
 box.onclick=ev=>{
  const control=ev.target.closest('[data-team]')
  if(!control)return
  const {team:action,id}=control.dataset
  if(action==='invite')return permissions({},plan,save)
  const row=(action==='revoke'?invites:members).find(item=>item.id===id)
  if(!row)return
  if(action==='edit')permissions(row,plan,save)
  else confirmRemoval(action,row,save)
 }
}
