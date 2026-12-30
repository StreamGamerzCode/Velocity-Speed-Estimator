const $=id=>document.getElementById(id),v=$('video'),canvas=document.querySelector('canvas'),ctx=canvas.getContext('2d');
const temp=document.createElement('canvas'),buffer=temp.getContext('2d');
const names={2:'Car',3:'Motorcycle',5:'Bus',7:'Truck'};
let mode='',url,version=0,job=0,tracks=[],records=[],serial=0,running=false,worker,ready,resolve,reject,frameTime=-1,origin=0,refresh;
const msg=t=>$('message').textContent=t;
const state=t=>$('state').textContent=t;
const gate=k=>Number($(k).value)/100;
const axis=()=>$('axis').value;
function resetLog(){
 tracks=[];records=[];serial=0;frameTime=-1;
 $('last').textContent=$('avg').textContent='—';$('count').textContent=0;
 $('log').replaceChildren(emptyRow);$('save').disabled=true;
}
const emptyRow=$('empty');
function record(tr,time,dt,dir){
 tr.speed=Number($('distance').value)*3.6/dt;
 records.push([time.toFixed(2),tr.id,names[tr.k],dir,Number($('distance').value),dt.toFixed(3),tr.speed.toFixed(1)]);
 $('last').textContent=tr.speed.toFixed(1);
 $('avg').textContent=(records.reduce((sum,r)=>sum+Number(r[6]),0)/records.length).toFixed(1);
 $('count').textContent=records.length;$('save').disabled=false;
 emptyRow.remove();
 const row=document.createElement('div');row.className='row';
 for(const label of [time.toFixed(1)+' s','#'+tr.id+' '+names[tr.k],dir,tr.speed.toFixed(1)+' km/h']){
 const el=document.createElement(label.endsWith('km/h')?'b':'span');el.textContent=label;row.append(el)}
 $('log').prepend(row);
}
function cross(tr,b,t){
 if(tr.speed)return;
 const key=axis(),p=tr[key]+tr[key==='x'?'w':'h']*(key==='x'?.5:1),q=b[key]+b[key==='x'?'w':'h']*(key==='x'?.5:1);
 if(q===p)return;
 const forward=(q-p)*(gate('b')-gate('a'))>0;
 const [first,second]=forward?['a','b']:['b','a'];
 for(const line of [first,second]){
  const f=(gate(line)-p)/(q-p);
  if(f<=0||f>1)continue;
  const time=tr.t+(t-tr.t)*f;
  if(line===first)tr.entry={time,first};
  else if(tr.entry?.first===first&&time>tr.entry.time)record(tr,time,time-tr.entry.time,forward?'A to B':'B to A');
 }
}
function update(boxes,t){
 tracks=tracks.filter(tr=>t-tr.t<=.65&&tr.t<t);
 const pairs=[];
 for(const tr of tracks)for(const b of boxes){
  const dt=t-tr.t;
  const dx=(b.x+b.w/2-tr.x-tr.w/2-tr.vx*dt)/Math.max(b.w,tr.w);
  const dy=(b.y+b.h/2-tr.y-tr.h/2-tr.vy*dt)/Math.max(b.h,tr.h);
  const cost=Math.hypot(dx,dy)+.35*Math.abs(Math.log(b.w*b.h/(tr.w*tr.h)))+(b.k===tr.k?0:.12);
  if(cost<.93)pairs.push({tr,b,cost});
 }
 const used=new Set();
 for(const {tr,b} of pairs.sort((a,b)=>a.cost-b.cost)){
  if(used.has(b)||tr.t===t)continue;
  used.add(b);cross(tr,b,t);
  const dt=t-tr.t;
  tr.vx=.4*tr.vx+.6*(b.x+b.w/2-tr.x-tr.w/2)/dt;
  tr.vy=.4*tr.vy+.6*(b.y+b.h/2-tr.y-tr.h/2)/dt;
  Object.assign(tr,b,{t});
 }
 for(const b of boxes)if(!used.has(b))tracks.push({...b,id:++serial,t,vx:0,vy:0});
 frameTime=t;draw();
}
function draw(){
 if(!mode||!v.videoWidth)return;
 const w=canvas.width,h=canvas.height;
 ctx.drawImage(temp,0,0);ctx.font='bold '+Math.max(16,w/62)+'px system-ui';ctx.lineWidth=Math.max(2,w/500);
 for(const tr of tracks.filter(x=>x.t===frameTime)){
  const x=Math.max(0,tr.x*w),y=Math.max(0,tr.y*h);
  ctx.fillStyle=ctx.strokeStyle=tr.speed?'#ffd648':'#b6f35a';ctx.strokeRect(x,y,tr.w*w,tr.h*h);
  const label='#'+tr.id+' '+names[tr.k]+(tr.speed?' '+tr.speed.toFixed(1)+' km/h':'');
  const width=ctx.measureText(label).width+12,left=Math.min(x,w-width),top=Math.max(0,y-w/38);
  ctx.fillRect(left,top,width,Math.max(23,w/38));ctx.fillStyle='#091018';ctx.fillText(label,left+5,top+Math.max(17,w/51));
 }
 for(const k of ['a','b']){
  const horizontal=axis()==='y',x=horizontal?0:w*gate(k),y=horizontal?h*gate(k):0;
  ctx.strokeStyle=ctx.fillStyle=k==='a'?'#b6f35a':'#53deff';
  ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(horizontal?w:x,horizontal?y:h);ctx.stroke();
  const z=Math.max(26,w/32);ctx.fillRect(x,y,z,z);ctx.fillStyle='#091018';ctx.fillText(k.toUpperCase(),x+z*.28,y+z*.7);
 }
}
function request(data){
 return new Promise((yes,no)=>{
  let timer;
  refresh=()=>{clearTimeout(timer);timer=setTimeout(()=>no(Error('Detection timed out')),data?30000:240000)};
  refresh();
  resolve=r=>{clearTimeout(timer);yes(r)};reject=e=>{clearTimeout(timer);no(e)};
  worker.postMessage(data,data?[data]:[]);
 });
}
async function init(){
 if(!worker){
  worker=new Worker('detect.js');
  worker.onmessage=e=>{
   if(e.data.progress){refresh();return msg(e.data.progress)}
   e.data.error?reject(Error(e.data.error)):resolve(e.data);
  };
  worker.onerror=()=>reject(Error('Could not load detector'));
  ready=request(null);
 }
 return ready;
}
function pause(){
 running=false;job++;v.pause();$('run').textContent='Resume';state('Paused');
 reject?.(Error('Stopped'));worker?.terminate();worker=ready=null;
}
function clearSource(){
 pause();version++;mode='';resetLog();
 v.srcObject?.getTracks().forEach(t=>t.stop());v.srcObject=null;
 v.removeAttribute('src');v.load();if(url)URL.revokeObjectURL(url);url=null;
 $('controls').hidden=true;$('start').hidden=false;$('clock').textContent='';
 $('name').textContent='Road view';state('Standby');canvas.width=1280;canvas.height=720;
 msg('Your footage stays in this browser. No audio is captured.');
}
function snapshot(){
 buffer.drawImage(v,0,0,temp.width,temp.height);
}
async function openSource(file){
 clearSource();const id=version;
 try{
  state('Opening…');
  if(file){v.src=url=URL.createObjectURL(file)}
  else{
   if(!navigator.mediaDevices)throw Error('Use HTTPS to connect a camera.');
   const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1280}}});
   if(id!==version){stream.getTracks().forEach(t=>t.stop());return}
   v.srcObject=stream;
   stream.getVideoTracks()[0].onended=()=>{if(id===version){clearSource();msg('Camera disconnected. Reconnect to continue.')}};
  }
  await new Promise((ok,bad)=>{
   v.onloadeddata=ok;v.onerror=()=>bad(Error('Unsupported video. Try an H.264 MP4 or WebM.'));
   if(v.readyState>=2)ok();
  });
  if(id!==version)return;
  mode=file?'video':'camera';
  const scale=1280/Math.max(v.videoWidth,v.videoHeight);
  temp.width=canvas.width=Math.round(v.videoWidth*scale);temp.height=canvas.height=Math.round(v.videoHeight*scale);
  $('name').textContent=file?file.name:'Live camera';$('start').hidden=true;$('controls').hidden=false;
  $('run').textContent='Start detection';state('Calibrate');msg('Adjust gates to match the road. Changing calibration clears all readings.');
  snapshot();draw();
  if(!file){
   await v.play();
   const preview=()=>{if(id!==version)return;if(!running&&!records.length&&frameTime<0){snapshot();draw()}requestAnimationFrame(preview)};
   preview();
  }
 }catch(e){if(id===version){clearSource();msg(file?e.message:'Camera unavailable. Check camera permission and close other apps using it. '+e.message)}}
}
async function run(){
 if(running){pause();msg('Paused. Change source to disconnect the camera.');return}
 if(!$('distance').checkValidity()||!(Number($('distance').value)>0)||Math.abs(gate('a')-gate('b'))<.01){msg('Enter 0.1–10,000 metres and separate the gates by at least 1%.');return}
 const id=++job;running=true;state('Loading…');$('run').textContent='Pause';
 msg('Preparing YOLO11s on your device. First download is about 49 MB.');
 try{
  await init();if(id!==job)return;
  if(v.ended){v.currentTime=0;resetLog()}
  if(mode==='camera'){tracks=[];if(frameTime<0)origin=performance.now()/1000}
  v.playbackRate=mode==='video'?.25:1;
  await v.play();if(id!==job)return;state('Detecting');
  msg(mode==='video'?'Slowed playback for detection. Speed uses original video time.':'Camera active. Change source to disconnect.');
  while(id===job){
   const t=mode==='camera'?performance.now()/1000-origin:v.currentTime;
   if(v.readyState>=2&&t!==frameTime){
    snapshot();const frame=await createImageBitmap(temp);
    if(id!==job){frame.close();return}
    const boxes=await request(frame);if(id!==job)return;
    update(boxes,t);$('clock').textContent=t.toFixed(1)+' s';
   }
   if(v.ended){pause();state('Complete');$('run').textContent='Replay';msg('Analysis finished. Export the log before replaying.');return}
   await new Promise(requestAnimationFrame);
  }
 }catch(e){if(id===job){pause();state('Error');msg('Could not run detection. '+e.message+' Try again in Chrome or Edge.')}}
}
function calibrate(){
 if(running)pause();
 resetLog();$('av').value=$('a').value+'%';$('bv').value=$('b').value+'%';
 if(mode){draw();state('Calibrate');msg('Calibration changed. For a full video run, reselect the file.')}
}
let drag=null;
function position(e){
 const r=canvas.getBoundingClientRect(),s=Math.min(r.width/canvas.width,r.height/canvas.height);
 return .5+(axis()==='y'?(e.clientY-r.top-r.height/2)/(canvas.height*s):(e.clientX-r.left-r.width/2)/(canvas.width*s));
}
canvas.onpointerdown=e=>{
 const p=position(e),k=Math.abs(p-gate('a'))<Math.abs(p-gate('b'))?'a':'b';
 if(Math.abs(p-gate(k))<.06){drag=k;canvas.setPointerCapture(e.pointerId)}
};
canvas.onpointermove=e=>{if(drag){$(drag).value=100*position(e);calibrate()}};
canvas.onlostpointercapture=()=>drag=null;
for(const k of ['a','b','distance','axis'])$(k).oninput=calibrate;
$('reset').onclick=()=>{$('a').value=45;$('b').value=52.9;$('distance').value=8;$('axis').value='y';calibrate()};
$('upload').onclick=()=>$('file').click();
$('file').onchange=e=>{const file=e.target.files[0];if(file)openSource(file);e.target.value=''};
$('cam').onclick=()=>openSource();$('run').onclick=run;$('stop').onclick=clearSource;
$('save').onclick=()=>{
 const a=document.createElement('a');a.download='crossings.csv';
 a.href=URL.createObjectURL(new Blob(['seconds,id,vehicle,direction,metres,elapsed_seconds,km_h\n'+records.map(r=>r.join(',')).join('\n')],{type:'text/csv'}));
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
window.addEventListener('pagehide',clearSource);calibrate();
