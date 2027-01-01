async function bloques(nombre,total,tamano){
 const bytes=new Uint8Array(tamano)
 let pos=0
 function agregar(texto){
  for(let k=0;k<texto.length;k+=65536){
   const datos=atob(texto.slice(k,k+65536))
   for(let j=0;j<datos.length;j++)bytes[pos++]=datos.charCodeAt(j)
  }
 }
 for(let i=0;i<total;i++){
  const archivo=nombre+(total>1?i:'')+'.js'
  const inicio=pos
  estado.textContent='Cargando '+archivo+' ('+(i+1)+' de '+total+')…'
  try{
   if(location.protocol==='file:'){
    window.cargar=agregar
    await new Promise((ok,error)=>{
     const tag=document.createElement('script')
     tag.src=archivo
     tag.onload=()=>{tag.remove();ok()}
     tag.onerror=()=>{tag.remove();error(Error('No se pudo abrir el archivo local'))}
     document.head.append(tag)
    })
   }else{
    const res=await fetch(archivo,{cache:'no-cache'})
    if(!res.ok)throw Error('HTTP '+res.status+' · Revisa la ruta y el nombre en GitHub Pages')
    const texto=await res.text()
    if(texto.trimStart().startsWith('<'))throw Error('El servidor devolvió una página HTML')
    for(const parte of texto.matchAll(/cargar\("([^"]+)"\)/g))agregar(parte[1])
   }
   const esperado=nombre==='motor'?tamano:Math.min(12000000,tamano-inicio)
   if(pos-inicio!==esperado)throw Error('Contenido incompleto o de otra versión. Vuelve a subir este archivo')
  }catch(e){throw Error(archivo+' · '+e.message)}
 }
 return bytes
}
const q=s=>document.querySelector(s),video=q('video'),img=q('img'),estado=q('#estado'),out=q('strong'),startBtn=q('#start'),flip=q('#flip'),halt=q('#stopcam'),selector=q('select')
const canvas=document.createElement('canvas')
canvas.width=canvas.height=224
const ctx=canvas.getContext('2d',{willReadFrequently:true})
let version=0,worker,ready=false,pending=false,loading=false,side='environment',source=null
function stop(){
 version++
 const stream=video.srcObject
 video.srcObject=null
 stream?.getTracks().forEach(t=>t.stop())
 source=null
 startBtn.disabled=false
 halt.disabled=flip.disabled=true
 selector.hidden=true
 out.textContent='—'
 estado.textContent='Pulsa Activar cámara y permite el acceso.'
}
stop()
function errorModelo(msg){
 worker?.terminate();worker=null;ready=loading=pending=false
 out.textContent='Modelo sin cargar'
 estado.textContent='Error de carga · '+msg
}
async function cargarModelo(){
 if(ready){analizar(version);return}
 estado.textContent='Cargando modelo…'
 if(loading)return
 loading=true
 try{
 if(typeof codigo==='undefined')throw Error('No se cargó runtime.js')
 if(typeof pesos==='undefined')throw Error('No se cargó clases.js')
 const motor=await bloques('motor',1,10551547)
 const red=await bloques('red',8,89117001)
 estado.textContent='Iniciando el reconocimiento…'
 const url=URL.createObjectURL(new Blob([codigo],{type:'text/javascript'}))
 worker=new Worker(url)
 worker.onerror=e=>errorModelo(e.message||'Revisa los permisos del navegador.')
 worker.onmessage=({data:d})=>{
 if(d.error)return errorModelo(d.error)
 if(d.listo){URL.revokeObjectURL(url);ready=true;loading=false;analizar(version);return}
 pending=false
 if(d.id===version){
 out.textContent=d.label
 estado.textContent=d.label==='No se reconoce este objeto'?'Acerca un solo objeto al centro.':source===video?'Reconocimiento en vivo':'Foto analizada'
 }
 if(source===video||d.id!==version)setTimeout(()=>analizar(version),80)
 }
 worker.postMessage({motor,red,clases:pesos},[motor.buffer,red.buffer])
 }catch(e){errorModelo(e.message)}
}
function analizar(id){
 if(!source||pending||!ready||id!==version)return
 const w=source.videoWidth||source.naturalWidth,h=source.videoHeight||source.naturalHeight,l=Math.min(w,h)
 if(!l||(source===video&&video.readyState<2))return setTimeout(()=>analizar(id),100)
 ctx.drawImage(source,(w-l)/2,(h-l)/2,l,l,0,0,224,224)
 const pixels=ctx.getImageData(0,0,224,224).data
 pending=true
 worker.postMessage({pixels,id},[pixels.buffer])
}
async function abrir(device){
 stop()
 const id=version
 img.hidden=true;video.hidden=false
 startBtn.disabled=true;halt.disabled=false
 estado.textContent='Permite el acceso a la cámara en el navegador.'
 if(!navigator.mediaDevices?.getUserMedia){stop();estado.textContent='Abre el sitio por HTTPS en Chrome o Safari. En Windows usa INICIAR.cmd.';return}
 try{
 let stream
 try{
 stream=await navigator.mediaDevices.getUserMedia({video:device?{deviceId:{exact:device}}:{facingMode:{ideal:side},width:{ideal:640}},audio:false})
 }catch(e){
 if(!['OverconstrainedError','NotFoundError','TypeError'].includes(e.name))throw e
 stream=await navigator.mediaDevices.getUserMedia({video:true})
 }
 if(id!==version){stream.getTracks().forEach(t=>t.stop());return}
 video.srcObject=stream
 video.muted=true
 const track=stream.getVideoTracks()[0]
 track.onended=()=>{if(id===version){stop();estado.textContent='Cámara desconectada. Vuelve a activarla.'}}
 await video.play()
 if(id!==version)return
 source=video;out.textContent='Analizando…'
 flip.disabled=false
 cargarModelo()
 navigator.mediaDevices.enumerateDevices().then(list=>{
 if(id!==version)return
 const cams=list.filter(d=>d.kind==='videoinput'&&d.deviceId)
 selector.replaceChildren(...cams.map((d,i)=>new Option(d.label||'Cámara '+(i+1),d.deviceId)))
 selector.value=track.getSettings().deviceId||''
 selector.hidden=cams.length<2
 }).catch(()=>{})
 }catch(e){
 if(id!==version)return
 stop()
 estado.textContent=({NotAllowedError:'Permiso denegado. Habilita la cámara para esta página y para el navegador en los ajustes del dispositivo. Luego vuelve a pulsar Activar cámara.',NotReadableError:'Cierra otras aplicaciones que usen la cámara y vuelve a intentar.',NotFoundError:'No hay una cámara disponible. Comprueba la conexión.',SecurityError:'Abre el sitio por HTTPS o usa INICIAR.cmd.'})[e.name]||e.name+' '+e.message
 }
}
startBtn.onclick=()=>abrir()
halt.onclick=stop
selector.onchange=()=>abrir(selector.value)
flip.onclick=()=>{side=side==='environment'?'user':'environment';abrir(selector.hidden?null:selector.options[(selector.selectedIndex+1)%selector.length].value)}
window.addEventListener('pagehide',stop)
q('input').onchange=async e=>{
 const f=e.target.files[0];if(!f)return
 e.target.value='';stop();const id=version
 const url=URL.createObjectURL(f)
 try{
 img.src=url;await img.decode()
 if(id!==version)return
 video.hidden=true;img.hidden=false;source=img;out.textContent='Analizando…';cargarModelo()
 }catch{estado.textContent='Selecciona una foto JPG o PNG.'}finally{URL.revokeObjectURL(url)}
}
