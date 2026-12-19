export function validInk(lines){
 let length=0,n=0
 for(const line of lines){
  n+=line.length
  for(let i=1;i<line.length;i++)length+=Math.hypot(line[i][0]-line[i-1][0],line[i][1]-line[i-1][1])
 }
 return n<=5000&&n>=4&&length>=80
}
export function draw(canvas,lines){
 const c=canvas.getContext('2d')
 c.clearRect(0,0,canvas.width,canvas.height)
 c.strokeStyle='#152240';c.lineWidth=canvas.width/260;c.lineJoin=c.lineCap='round'
 for(const line of lines){
  c.beginPath()
  const pts=line.map(([x,y])=>[x*canvas.width/1000,y*canvas.height/1000])
  c.moveTo(...pts[0])
  for(let i=1;i<pts.length-1;i++){
   const [x,y]=pts[i],next=pts[i+1]
   c.quadraticCurveTo(x,y,(x+next[0])/2,(y+next[1])/2)
  }
  c.lineTo(...pts.at(-1));c.stroke()
 }
}
export function inkImage(lines){
 const c=document.createElement('canvas')
 c.width=1500;c.height=600;draw(c,lines)
 return c.toDataURL()
}
export function pad(root,onChange){
 const c=root.querySelector('canvas'),lines=[]
 let current=null,id,n=0
 let frame
 function refresh(){
  if(!frame)frame=requestAnimationFrame(()=>{frame=0;draw(c,lines)})
  onChange(lines)
 }
 function resize(){
  c.width=Math.round(c.clientWidth*Math.min(3,devicePixelRatio))
  c.height=Math.round(c.width*.4);draw(c,lines)
 }
 resize()
 const observer=new ResizeObserver(()=>{if(!c.isConnected)observer.disconnect();else resize()})
 observer.observe(c)
 function point(ev){
  if(!current||ev.pointerId!==id||n>=5000)return
  const box=c.getBoundingClientRect(),unit=x=>Math.max(0,Math.min(1000,Math.round(1000*x)))
  current.push([unit((ev.clientX-box.left)/box.width),unit((ev.clientY-box.top)/box.height)])
  n++;refresh()
 }
 c.onpointerdown=ev=>{
  if(current||ev.button!==0||n>=5000||lines.length>=150)return
  id=ev.pointerId;c.setPointerCapture(id);current=[];lines.push(current);point(ev)
 }
 c.onpointermove=point
 c.onlostpointercapture=ev=>{if(ev.pointerId===id)current=null}
 root.querySelector('[data-clear]').onclick=()=>{lines.length=n=0;current=null;refresh()}
 root.querySelector('[data-undo]').onclick=()=>{n-=lines.pop()?.length||0;current=null;refresh()}
}
export const padHTML='<p>Assine utilizando seu dedo ou mouse</p><canvas class="q-ink" aria-label="Área para assinatura manuscrita"></canvas><div class="actions"><button type="button" class="button secondary" data-undo>Desfazer</button><button type="button" class="button secondary" data-clear>Limpar</button></div>'
