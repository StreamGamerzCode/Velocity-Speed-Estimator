importScripts('ort.wasm.min.js');
ort.env.wasm.numThreads=1;
ort.env.wasm.wasmPaths=new URL('./',location.href).href;
const size=448, area=size*size;
const canvas=new OffscreenCanvas(size,size), ctx=canvas.getContext('2d',{willReadFrequently:true});
const tensor=new ort.Tensor('float32',new Float32Array(3*area),[1,3,size,size]);
let net;
async function load(){
 let received=0;
 const parts=await Promise.all(['a','b'].map(async k=>{
  const res=await fetch('model-'+k+'.bin');
  if(!res.ok)throw Error('Model download failed');
  const reader=res.body.getReader(),chunks=[];
  while(true){
   const {done,value}=await reader.read();if(done)break;
   received+=value.length;chunks.push(value);
   postMessage({progress:'Downloading vehicle model · '+(received/1e6).toFixed(1)+' / 37.9 MB'});
  }
  return new Blob(chunks);
 }));
 postMessage({progress:'Starting the detector · loading 11 MB runtime…'});
 net=await ort.InferenceSession.create(await new Blob(parts).arrayBuffer(),{executionProviders:['wasm']});
}
function overlap(a,b){
 const w=Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x));
 const h=Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));
 return w*h/(a.w*a.h+b.w*b.h-w*h);
}
async function detect(frame){
 const scale=size/Math.max(frame.width,frame.height);
 const W=frame.width*scale,H=frame.height*scale,L=(size-W)/2,T=(size-H)/2;
 ctx.fillStyle='#727272';ctx.fillRect(0,0,size,size);
 ctx.drawImage(frame,L,T,W,H);frame.close();
 const rgba=ctx.getImageData(0,0,size,size).data;
 for(let i=0;i<area;i++)for(let c=0;c<3;c++)tensor.data[c*area+i]=rgba[4*i+c]/255;
 const out=(await net.run({images:tensor})).output0;
 const n=out.dims[2],data=out.data,boxes=[];
 for(let i=0;i<n;i++){
  let score=.24,k;
  for(const c of [2,3,5,7])if(data[(4+c)*n+i]>score){score=data[(4+c)*n+i];k=c}
  if(!k)continue;
  const w=data[2*n+i]/W,h=data[3*n+i]/H;
  boxes.push({x:(data[i]-L)/W-w/2,y:(data[n+i]-T)/H-h/2,w,h,k,score});
 }
 const kept=[];
 for(const box of boxes.sort((a,b)=>b.score-a.score)){
  if(!kept.some(other=>overlap(box,other)>.45))kept.push(box);
  if(kept.length===80)break;
 }
 return kept;
}
onmessage=async({data})=>{
 try{if(!net)await load();postMessage(data?await detect(data):'ready')}
 catch(e){postMessage({error:e.message})}
};
