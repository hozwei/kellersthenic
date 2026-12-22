// Externe Stützmessung. Nur der waagerechte Abschnitt der unveränderten Line zählt.
// Die dreidimensionalen Sohlenflächen werden an beiden Bandkanten begrenzt.
import {Vector3} from 'three'
import {schwerpunkt} from './koerpertest.mjs'
const band=.13
function schneiden(poly,k,s,max){
 const neu=[]
 for(let i=0;i<poly.length;i++){
   const a=poly[i],b=poly[(i+1)%poly.length],u=s*a[k]-max,v=s*b[k]-max
   if(u<=0)neu.push(a)
   if(u*v<0)neu.push(a.clone().lerp(b,u/(u-v)))
 }
 return neu
}
function reserve(punkte,mitte){
 const kreuz=(a,b,c)=>(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x)
 function kette(liste){
  const teil=[]
  for(const t of liste){
   while(teil.length>1&&kreuz(teil.at(-2),teil.at(-1),t)<=1e-14)teil.pop()
   teil.push(t)
  }
  teil.pop();return teil
 }
 punkte.sort((a,b)=>a.x-b.x||a.z-b.z)
 const rand=[...kette(punkte),...kette(punkte.reverse())]
 if(rand.length<3)return -Infinity
 return Math.min(...rand.map((a,i)=>{const b=rand[(i+1)%rand.length];return kreuz(a,b,mitte)/Math.hypot(b.x-a.x,b.z-a.z)}))
}
function deckhoehe(z){
      const gebogen=[[-0.48663155,0.09845955,-0.13302319],[-0.48279825,0.09601508,-0.13420467],[-0.47877879,0.09350963,-0.135113],[-0.47457478,0.09095139,-0.13571922],[-0.47018781,0.08834863,-0.13598946],[-0.46561955,0.08570963,-0.13600001],[-0.46087181,0.0830427,-0.13600001],[-0.45594638,0.08035608,-0.13600001],[-0.45084519,0.07765795,-0.13600001],[-0.44557017,0.07495635,-0.13600001],[-0.44012339,0.0722592,-0.13600001],[-0.43450693,0.06957419,-0.13600001],[-0.42872295,0.06690883,-0.13600001],[-0.42277371,0.06427037,-0.13600001],[-0.41666147,0.06166577,-0.13600001],[-0.4103886,0.05910166,-0.13600001],[-0.40395751,0.05658439,-0.13600001],[-0.3973707,0.05411989,-0.13600001],[-0.3906307,0.05171375,-0.13600001],[-0.38374008,0.04937113,-0.13600001],[-0.37670154,0.04709678,-0.13600001],[-0.36951777,0.04489502,-0.13600001],[-0.36219155,0.0427697,-0.13600001],[-0.35472567,0.04072424,-0.13600001],[-0.34712308,0.03876157,-0.13600001],[-0.33938663,0.03688418,-0.13600001],[-0.33151937,0.03509404,-0.13600001],[-0.3235243,0.0333927,-0.13600001],[-0.31540449,0.0317812,-0.13600001],[-0.30716309,0.03026014,-0.13600001],[-0.29880327,0.02882966,-0.13600001],[-0.29032824,0.02748947,-0.13600001],[-0.28174132,0.02623882,-0.13600001],[-0.27304575,0.02507657,-0.13600001],[-0.26424493,0.02400118,-0.13600001],[-0.25534226,0.02301073,-0.13600001],[-0.24634111,0.02210296,-0.13600001],[-0.23724501,0.02127527,-0.13600001],[-0.22805745,0.02052475,-0.13600001],[-0.21878197,0.01984824,-0.13600001],[-0.20942214,0.01924231,-0.13600001],[-0.19998158,0.01870332,-0.13600001],[-0.19046391,0.01822747,-0.13600001],[-0.18087283,0.01781077,-0.13600001],[-0.171212,0.01744915,-0.13600001],[-0.16148519,0.01713842,-0.13600001],[-0.1516961,0.01687437,-0.13600001],[-0.14184855,0.01665276,-0.13600001]]
      if(z<gebogen[0][0]||z>gebogen.at(-1)[0])return -Infinity
      let lo=0,hi=gebogen.length-1
      while(hi-lo>1){const j=(lo+hi)>>1;if(gebogen[j][0]<z)lo=j;else hi=j}
      const [a,y]=gebogen[lo],[b,h]=gebogen[hi]
      return y+(h-y)*(z-a)/(b-a)
    }
export function lineKontakt(haut,d,sohlen,holz=false,quer=false){
 const unten=[],oben=[]
 let tief=Infinity,boden=Infinity
 for(const seite of ['L','R']){
  const schuh=haut.skeleton.bones.find(o=>o.name==='foot_'+seite).getObjectByName('Schuh'+seite)
  const anfang=oben.length,deck=[]
  schuh.traverse(o=>{
   if(!o.isMesh)return
   const g=o.geometry,idx=g.index?.array||Array.from({length:g.attributes.position.count},(_,i)=>i)
   const punkte=Array.from({length:g.attributes.position.count},(_,i)=>o.getVertexPosition(i,new Vector3()).applyMatrix4(o.matrixWorld))
   for(const p of punkte){boden=Math.min(boden,p.y);if(p.y<=.001)unten.push(p)
    if(holz&&Math.abs(p.x)<.134&&Math.abs(p.x)>.03&&p.z>-.47&&p.z<-.21){
     const dist=p.y-deckhoehe(p.z)
     if(Math.abs(dist)<.001)deck.push({ort:p,dist})
    }}
   for(let j=0;j<idx.length;j+=3){
    let poly=[punkte[idx[j]],punkte[idx[j+1]],punkte[idx[j+2]]]
    if(poly.every(p=>p.y>band+.001)||poly.every(p=>(quer?p.z:p.x)>.025)||poly.every(p=>(quer?p.z:p.x)<-.025))continue
    for(const s of [-1,1]){poly=schneiden(poly,quer?'z':'x',s,.025);poly=schneiden(poly,quer?'x':'z',s,.5186)}
    for(const p of poly){tief=Math.min(tief,p.y-band);if(Math.abs(p.y-band)<=.001)oben.push(p)}
   }
  })
  if(deck.length){
   const b=haut.skeleton.bones.find(o=>o.name==='foot_'+seite)
   const {ort,dist}=deck.reduce((a,p)=>a.dist<p.dist?a:p)
   if(sohlen&&Math.abs(dist)<.0002)sohlen.set(b.name+'_Deck',{ort:ort.clone(),matrix:b.matrixWorld.clone()})
   unten.push(...deck.map(p=>p.ort))
  }
  if(sohlen&&oben.length>anfang){
   const b=haut.skeleton.bones.find(o=>o.name==='foot_'+seite)
   const ort=oben.slice(anfang).reduce((a,p)=>a.y<p.y?a:p)
   if(ort.y<band+.0002)sohlen.set(b.name+'_Line',{ort:ort.clone(),matrix:b.matrixWorld.clone()})
  }
 }
 const c=schwerpunkt(d).applyMatrix4(haut.matrixWorld)
 return {tief,boden,n:oben.length,m:unten.length,x:c.x,z:c.z,rand:reserve([...unten,...oben],c),nurBoden:reserve(unten,c)}
}
