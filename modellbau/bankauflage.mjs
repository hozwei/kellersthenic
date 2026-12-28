// Stand: 23.12.2026
// Die Trainingsbank als Auflage in der Prüfung freier Haltungen.
//
// Der Poseneintrag in posen.mjs beschreibt den Aufbau, zum Beispiel
//   "bank":{"stufe":0,"traegt":["rumpf","becken","kopf"],"last":{"hand":"beide"}}
//   stufe   Bankstufe wie im Gerätekatalog
//   dreh    Drehung um die Hochachse in Grad, ohne Angabe 0
//   ort     [x,z] der Bank in m, ohne Angabe die Lage der Bankfilme
//   pult    true mit eingestecktem Curlpult (Modell bank_aufsatz), das Armpolster zählt als Fläche mit
//   traegt  Körperteile, die auf den Polstern liegen müssen. hand, unterarm,
//           oberarm, knie, unterschenkel, oberschenkel und schuh gelten für
//           beide Seiten, mit ":akt" oder ":gegen" nur für die Arbeits- oder
//           die Gegenseite. rumpf und becken müssen links und rechts aufliegen
//   darf    Körperteile, die zusätzlich aufliegen dürfen
//   fuesse  Schuhe am Boden: beide (ohne Angabe), akt, gegen oder keine
//   boden   true, wenn außer den Schuhen noch etwas am Boden trägt
//   last    false ohne Gewicht, sonst {"hand":"beide|akt|gegen","anteil":0.5}.
//           anteil ist das Gewicht im Verhältnis zur Körpermasse. Ohne anteil
//           muss die Last allein über der Stützfläche liegen. An einer steilen
//           Lehne ab Stufe 3 ist anteil Pflicht
// Gemessen wird an den Polsterflächen aus Ansichten/Modelle/bank.glb.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import {AnimationMixer,MathUtils,Matrix4,Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {posen} from './posen.mjs'

// Gleiche Kontaktschwelle und gleiche Haftannahme wie an Boden und Wand.
const NAH=.001,HAFTUNG=.5
// In den fertigen Bankfilmen steht die flache Bank an dieser Stelle.
const ORT=[0,.00197]
const PAARE=['hand','unterarm','oberarm','knie','unterschenkel','oberschenkel','schuh']
const TEILE=['kopf','rumpf','becken',...PAARE]
const FELDER=['stufe','dreh','ort','pult','traegt','darf','fuesse','boden','last']

function pruefeEintrag(pose,b){
  const wo=pose+' · Bank · '
  for(const n of Object.keys(b))assert(FELDER.includes(n),wo+'unbekannte Angabe '+n)
  assert(Number.isInteger(b.stufe)&&b.stufe>=0&&b.stufe<=6,wo+'Stufe fehlt')
  assert(Number.isFinite(b.dreh??0),wo+'Drehung')
  assert(!b.ort||b.ort.length===2&&b.ort.every(Number.isFinite),wo+'Ort')
  assert(b.pult===undefined||b.pult===true,wo+'Curlpult')
  assert(b.traegt?.length,wo+'tragende Körperteile fehlen')
  for(const t of [...b.traegt,...b.darf??[]]){
    const [teil,seite]=t.split(':')
    assert(TEILE.includes(teil)&&(!seite||PAARE.includes(teil)&&['akt','gegen'].includes(seite)),wo+'unbekannter Körperteil '+t)
  }
  assert(['beide','akt','gegen','keine'].includes(b.fuesse??'beide'),wo+'Füße')
  assert('last' in b,wo+'Last angeben, ohne Gewicht last:false')
  if(b.last){
    assert(['beide','akt','gegen'].includes(b.last.hand),wo+'Lasthand')
    assert(b.last.anteil===undefined||b.last.anteil>0,wo+'Lastanteil')
  }
}
// Die ebene Oberseite eines Polsters in Weltkoordinaten.
function oberseite(teil){
  const punkte=[],dreiecke=[],innen=new Matrix4().copy(teil.matrixWorld).invert()
  teil.traverse(m=>{
    if(!m.isMesh)return
    const rel=innen.clone().multiply(m.matrixWorld),{position}=m.geometry.attributes,ix=m.geometry.index
    const p=Array.from({length:position.count},(_,i)=>new Vector3().fromBufferAttribute(position,i).applyMatrix4(rel))
    for(let i=0;i<(ix?.count??p.length);i+=3)punkte.push([0,1,2].map(j=>p[ix?ix.getX(i+j):i+j]))
  })
  for(const d of punkte){
    const [a,b,c]=d,det=(b.x-a.x)*(c.z-a.z)-(c.x-a.x)*(b.z-a.z)
    if(Math.max(a.y,b.y,c.y)-Math.min(a.y,b.y,c.y)<1e-6&&Math.abs(det)>1e-11)dreiecke.push({a,b,c,det,y:a.y})
  }
  const y=Math.max(...dreiecke.map(d=>d.y)),oben=dreiecke.filter(d=>y-d.y<1e-6)
  assert(oben.length,'Bank · keine ebene Oberseite '+teil.name)
  const ecken=oben.flatMap(d=>[d.a,d.b,d.c]),rand=f=>[Math.min(...ecken.map(f)),Math.max(...ecken.map(f))]
  const [x0,x1]=rand(p=>p.x),[z0,z1]=rand(p=>p.z)
  const normale=new Vector3(0,1,0).transformDirection(teil.matrixWorld)
  // Naht und Schriftzug stehen bis 3 mm vor. Wer darauf liegt, liegt auf dem Polster.
  const relief=new Map(),raster=.004,M=new Matrix4()
  teil.traverse(m=>{
    if(!m.isMesh)return
    const {position}=m.geometry.attributes,ix=m.geometry.index
    for(let k=0;k<(m.isInstancedMesh?m.count:1);k++){
      const rel=innen.clone().multiply(m.matrixWorld)
      if(m.isInstancedMesh){m.getMatrixAt(k,M);rel.multiply(M)}
      const p=Array.from({length:position.count},(_,i)=>new Vector3().fromBufferAttribute(position,i).applyMatrix4(rel))
      for(let i=0;i<(ix?.count??p.length);i+=3){
        const [a,b,c]=[0,1,2].map(j=>p[ix?ix.getX(i+j):i+j]),hoch=Math.max(a.y,b.y,c.y)
        if(hoch<y+1e-4||hoch>y+.006)continue
        const det=(b.x-a.x)*(c.z-a.z)-(c.x-a.x)*(b.z-a.z)
        if(Math.abs(det)<1e-12)continue
        const f={a,b,c,det}
        for(let u=Math.floor(Math.min(a.x,b.x,c.x)/raster);u<=Math.floor(Math.max(a.x,b.x,c.x)/raster);u++)
          for(let w=Math.floor(Math.min(a.z,b.z,c.z)/raster);w<=Math.floor(Math.max(a.z,b.z,c.z)/raster);w++){
            const key=u+'/'+w
            if(!relief.has(key))relief.set(key,[])
            relief.get(key).push(f)
          }
      }
    }
  })
  const hoehe=({x,z})=>{
    let h=y
    for(const {a,b,c,det} of relief.get(Math.floor(x/raster)+'/'+Math.floor(z/raster))??[]){
      const u=((x-a.x)*(c.z-a.z)-(c.x-a.x)*(z-a.z))/det,w=((b.x-a.x)*(z-a.z)-(x-a.x)*(b.z-a.z))/det
      if(u>=0&&w>=0&&u+w<=1)h=Math.max(h,a.y+u*(b.y-a.y)+w*(c.y-a.y))
    }
    return h
  }
  return {name:teil.name,innen,y,normale,hoehe,
    // Steiler als die Haftung erlaubt trägt das Polster kein Gewicht allein.
    traegt:Math.hypot(normale.x,normale.z)<=HAFTUNG*normale.y,
    ueber:({x,z})=>x>=x0&&x<=x1&&z>=z0&&z<=z1&&oben.some(({a,b,c,det})=>{
      const u=((x-a.x)*(c.z-a.z)-(c.x-a.x)*(z-a.z))/det,w=((b.x-a.x)*(z-a.z)-(x-a.x)*(b.z-a.z))/det
      return u>=0&&w>=0&&u+w<=1
    })}
}
// Das schräge Armpolster ist das letzte Teil des Curlpults.
const armpolster=o=>o.getObjectByName('Curlpult').children.at(-1)
// Einträge prüfen und die Polster je Pose in Stufe, Ort und Drehung ausmessen.
export async function bankaufbau(eintraege){
  const baenke=new Map()
  for(const [pose,b] of eintraege)pruefeEintrag(pose,b)
  if(!eintraege.length)return baenke
  globalThis.self??=globalThis
  // Mit eingestecktem Curlpult (pult) gilt das Modell bank_aufsatz, das Armpolster zählt als dritte Fläche.
  for(const name of ['bank','bank_aufsatz']){
  const liste=eintraege.filter(([,b])=>!!b.pult===(name==='bank_aufsatz'))
  if(!liste.length)continue
  const datei=await fs.readFile(new URL('../Ansichten/Modelle/'+name+'.glb',import.meta.url))
  const {scene,animations}=await new GLTFLoader().parseAsync(Uint8Array.from(datei).buffer,'')
  const bank=scene.getObjectByName(name),hoehe=bank.position.y,mixer=new AnimationMixer(scene)
  const aktion=mixer.clipAction(animations.find(a=>a.name==='Bankstufen')).play()
  aktion.paused=true
  for(const [pose,b] of liste){
    aktion.time=b.stufe
    mixer.update(0)
    const [x,z]=b.ort??ORT
    bank.position.set(x,hoehe,z)
    bank.rotation.y=MathUtils.degToRad(b.dreh??0)
    scene.updateMatrixWorld(true)
    baenke.set(pose,{b,polster:[...['Sitzpolster','Rueckenpolster'].map(n=>oberseite(bank.getObjectByName(n))),...b.pult?[{...oberseite(armpolster(bank)),name:'Curlpult'}]:[]]})
  }
  }
  return baenke
}
const baenke=await bankaufbau(Object.entries(posen).filter(([,p])=>p.bank).map(([pose,p])=>[pose,p.bank]))
export const bankeintrag=pose=>baenke.get(pose)

// Zu welchem Körperteil ein Hautpunkt gehört.
function koerperteil(name,p,teil){
  if(/^(wrist|metacarpal|finger)/.test(name))return 'hand'
  if(name.startsWith('lowerarm'))return 'unterarm'
  if(name.startsWith('upperarm'))return 'oberarm'
  if(/^(upperleg|lowerleg)/.test(name)&&teil&&p.distanceTo(teil.K)<.119)return 'knie'
  if(name.startsWith('lowerleg'))return 'unterschenkel'
  if(name.startsWith('upperleg'))return teil&&p.distanceTo(teil.H)<.185?'becken':'oberschenkel'
  if(/^(root|pelvis)/.test(name))return 'becken'
  if(/^(head|jaw|eye)/.test(name))return 'kopf'
  return 'rumpf'
}
// Alle Kontakte von Haut, Kopf und Schuhen mit den Polstern.
export function bankkontakte(haut,d,{polster}){
  const kontakte=[],tief=new Map(),p=new Vector3(),q=new Vector3()
  const welt=v=>v.clone().applyMatrix4(haut.matrixWorld)
  const seiten=Object.fromEntries(d.seiten.map(t=>[t.seite,{H:welt(t.bein.H),K:welt(t.bein.K)}]))
  const links=new Vector3(1,0,0).applyQuaternion(d.dreh('root')).transformDirection(haut.matrixWorld)
  const mitte=welt(d.ort('root')).dot(links)
  function messen(m,art){
    const {position,skinIndex}=m.geometry.attributes
    for(let i=0;i<position.count;i++){
      m.getVertexPosition(i,p).applyMatrix4(m.matrixWorld)
      for(const o of polster){
        q.copy(p).applyMatrix4(o.innen)
        const h=q.y-(o.hoehe?.(q)??o.y)
        // Unter dem Polster (5 cm stark) hängende Teile berühren es nicht.
        if(h>NAH||h<-.045||!o.ueber(q))continue
        let teil=art?.teil,seite=art?.seite
        if(!art){
          const name=haut.skeleton.bones[skinIndex.getX(i)].name
          seite=name.match(/_([LR])$/)?.[1]
          teil=koerperteil(name,p,seiten[seite])
        }
        if(!PAARE.includes(teil))seite=p.dot(links)>mitte?'L':'R'
        tief.set(teil,Math.min(tief.get(teil)??Infinity,h))
        kontakte.push({teil,seite,x:p.x,y:p.y,z:p.z,polster:o})
      }
    }
  }
  messen(haut)
  for(const b of haut.skeleton.bones){
    if(b.name==='head')b.getObjectByName('Kopfdetails').traverse(o=>{if(o.isMesh)messen(o,{teil:'kopf'})})
    if(b.name.startsWith('foot_'))b.getObjectByName('Schuh'+b.name.at(-1)).traverse(o=>{if(o.isMesh)messen(o,{teil:'schuh',seite:b.name.at(-1)})})
  }
  return {kontakte,tief}
}

// Griffmitte in der Hand, gleiche Lage wie beim Anbau der Handgeräte.
function griffmitte(haut,d,{seite,s,arm:{W}}){
  const ort=n=>d.ort(n+'_'+seite).clone(),lang=ort('finger3-1').sub(W).normalize()
  const quer=ort('finger2-1').sub(ort('finger5-1'));quer.addScaledVector(lang,-quer.dot(lang)).normalize()
  const innen=quer.clone().cross(lang).multiplyScalar(-s)
  return W.clone().addScaledVector(lang,.105).addScaledVector(innen,.036).applyMatrix4(haut.matrixWorld)
}

// Steile Lehne: Kräfte- und Momentengleichgewicht statt Stützfläche.
// Boden und Sitz tragen mit Haftung, die steile Lehne drückt nur senkrecht zu
// ihrer Fläche, ohne Haftung. Das ist die vorsichtige Seite, wie an der Wand.
// Ohne steile Lehne liefert dieselbe Rechnung den Abstand zum Stützrand.
function randpunkte(liste,n){
  // Von jeder ebenen Kontaktfläche genügen die äußersten Punkte.
  const a=new Vector3(1,0,0).addScaledVector(n,-n.x).normalize(),b=n.clone().cross(a),wahl=new Set()
  for(let i=0;i<16;i++){
    const r=a.clone().multiplyScalar(Math.cos(i*Math.PI/8)).addScaledVector(b,Math.sin(i*Math.PI/8))
    let best=null,max=-Infinity
    for(const p of liste){const w=p.dot(r);if(w>max){max=w;best=p}}
    if(best)wahl.add(best)
  }
  return [...wahl]
}
// Kleinste Abweichung |A·x-b| mit x>=0 (Lawson und Hanson), A als Liste von Spalten.
function restkraft(A,b){
  const n=b.length,x=A.map(()=>0),P=[],skalar=(u,v)=>{let s=0;for(let i=0;i<n;i++)s+=u[i]*v[i];return s}
  const rest=()=>b.map((w,i)=>w-P.reduce((s,j)=>s+A[j][i]*x[j],0))
  function loesen(){
    const m=P.length,M=P.map((j,a)=>[...P.map((k,c)=>skalar(A[j],A[k])+(a===c?1e-12:0)),skalar(A[j],b)])
    for(let i=0;i<m;i++){
      let p=i
      for(let k=i+1;k<m;k++)if(Math.abs(M[k][i])>Math.abs(M[p][i]))p=k
      ;[M[i],M[p]]=[M[p],M[i]]
      for(let k=0;k<m;k++)if(k!==i){const f=M[k][i]/M[i][i];for(let c=i;c<=m;c++)M[k][c]-=f*M[i][c]}
    }
    return M.map((z,i)=>z[m]/z[i])
  }
  let r=rest()
  for(let lauf=0;lauf<120;lauf++){
    let j=-1,max=1e-9
    for(let i=0;i<A.length;i++)if(!P.includes(i)){const w=skalar(A[i],r);if(w>max){max=w;j=i}}
    if(j<0)break
    P.push(j)
    for(;;){
      const z=loesen()
      if(z.every(w=>w>1e-12)){P.forEach((k,i)=>x[k]=z[i]);break}
      let f=1
      P.forEach((k,i)=>{if(z[i]<=1e-12)f=Math.min(f,x[k]/(x[k]-z[i]||1e-15))})
      P.forEach((k,i)=>x[k]+=f*(z[i]-x[k]))
      for(let i=P.length-1;i>=0;i--)if(x[P[i]]<=1e-12){x[P[i]]=0;P.splice(i,1)}
      if(!P.length)break
    }
    r=rest()
    if(skalar(r,r)<1e-14)break
  }
  return Math.sqrt(skalar(r,r))
}
// Wie weit der Schwerpunkt waagerecht in jede Richtung wandern darf, höchstens 20 cm. Negativ ohne Gleichgewicht.
export function kraeftereserve(boden,kontakte,mitte){
  const flaechen=new Map(),oben=new Vector3(0,1,0)
  const dazu=(name,normale,haftung,p)=>{if(!flaechen.has(name))flaechen.set(name,{normale,haftung,liste:[]});flaechen.get(name).liste.push(p)}
  for(const p of boden)dazu('boden',oben,HAFTUNG,new Vector3(p.x,p.y??0,p.z))
  for(const k of kontakte)dazu(k.polster.name,k.polster.normale,k.polster.traegt?HAFTUNG:0,new Vector3(k.x,k.y,k.z))
  const kraefte=[]
  for(const {normale:n,haftung,liste} of flaechen.values()){
    const a=new Vector3(1,0,0).addScaledVector(n,-n.x).normalize(),b=n.clone().cross(a)
    for(const p of randpunkte(liste,n)){
      if(!haftung){kraefte.push([n,p]);continue}
      // Achtseitige Pyramide innerhalb des Haftkegels
      for(let i=0;i<8;i++)kraefte.push([n.clone().addScaledVector(a,haftung*Math.cos(i*Math.PI/4)).addScaledVector(b,haftung*Math.sin(i*Math.PI/4)),p])
    }
  }
  // Momente in Vielfachen von 0,3 m, damit alle sechs Gleichungen gleich viel zählen
  const A=kraefte.map(([f,p])=>{const m=p.clone().sub(mitte).cross(f).multiplyScalar(1/.3);return [f.x,f.y,f.z,m.x,m.y,m.z]})
  const steht=(dx,dz)=>restkraft(A,[0,1,0,-dz/.3,0,dx/.3])<1e-5
  if(!A.length||!steht(0,0))return -Infinity
  let reserve=.2
  for(let i=0;i<8;i++){
    const x=Math.cos(i*Math.PI/4),z=Math.sin(i*Math.PI/4)
    if(steht(reserve*x,reserve*z))continue
    let a=0,b=reserve
    for(let k=0;k<9;k++){const m=(a+b)/2;if(steht(m*x,m*z))a=m;else b=m}
    reserve=a
  }
  // Acht Richtungen treffen den Rand nicht genau. Der Faktor hält die Angabe unter dem Randabstand
  return reserve*Math.cos(Math.PI/8)
}

// Liefert die Reserve zum Stützrand wie standreserve.
export function bankreserve(haut,d,aufbau,s,sohlen,boden,schwerpunkt,stuetzabstand,wo,vorher){
  const {b}=aufbau
  const trifft=(seite,wahl)=>!wahl||wahl==='beide'||wahl===((seite==='L')===(s>0)?'akt':'gegen')
  const {kontakte,tief}=bankkontakte(haut,d,aufbau)
  for(const [teil,h] of tief)assert(h>=-.0001,wo+' · '+teil+' im Polster '+h)
  const liegt=new Set(kontakte.map(k=>k.teil+k.seite)),erlaubt=new Set()
  for(const [liste,pflicht] of [[b.traegt,true],[b.darf??[],false]])for(const e of liste){
    const [teil,wahl]=e.split(':')
    for(const seite of ['L','R'])if(trifft(seite,wahl)){
      erlaubt.add(teil+seite)
      if(pflicht&&teil!=='kopf')assert(liegt.has(teil+seite),wo+' · Auflage auf der Bank fehlt '+teil+' '+seite)
    }
    if(pflicht&&teil==='kopf')assert(liegt.has('kopfL')||liegt.has('kopfR'),wo+' · Auflage des Kopfs fehlt')
  }
  for(const n of liegt)assert(erlaubt.has(n),wo+' · unerwartete Auflage auf der Bank '+n)
  for(const {seite} of d.seiten){
    const am=sohlen.has('foot_'+seite),soll=b.fuesse!=='keine'&&trifft(seite,b.fuesse??'beide')
    assert.equal(am,soll,wo+' · Schuh '+seite+(soll?' ohne Bodenkontakt':' berührt den Boden'))
  }
  // Aufgestützte Hände und Schuhe dürfen auf dem Polster nicht wandern.
  const orte={}
  for(const teil of d.seiten)for(const [n,p] of [['hand',teil.arm.W],['schuh',teil.bein.F]])if(liegt.has(n+teil.seite)&&b.traegt.some(e=>e.split(':')[0]===n)){
    const key=n+teil.seite,ort=orte[key]=p.clone().applyMatrix4(haut.matrixWorld),alt=vorher?.[key]
    if(alt)assert(alt.distanceTo(ort)<.003,wo+' · wandert auf der Bank '+key)
  }
  // Der Kopf muss aufliegen, trägt aber nicht. Eine steile Lehne braucht die Kräftebilanz.
  const tragend=kontakte.filter(k=>k.teil!=='kopf'),steil=tragend.some(k=>!k.polster.traegt)
  const punkte=[...boden,...tragend.filter(k=>k.polster.traegt)]
  const abstand=ort=>steil?kraeftereserve(boden,tragend,ort):stuetzabstand([...punkte],ort)
  const mitte=schwerpunkt(d).applyMatrix4(haut.matrixWorld),koerper=abstand(mitte)
  let last=Infinity
  if(b.last){
    assert(!steil||b.last.anteil,wo+' · an einer steilen Lehne den Lastanteil angeben')
    const haende=d.seiten.filter(x=>trifft(x.seite,b.last.hand)).map(x=>griffmitte(haut,d,x))
    const ort=haende.reduce((a,p)=>a.add(p),new Vector3()).multiplyScalar(1/haende.length)
    if(b.last.anteil)ort.lerp(mitte,1/(1+b.last.anteil))
    last=abstand(ort)
  }
  return {reserve:Math.min(koerper,last),koerper,last,orte,kontakte}
}

// Der fertige Film muss die Bank genau dort zeigen, wo die Haltung geprüft wurde.
export function pruefeBankszene(scene,clips,uebung,aufbau=bankeintrag(uebung.id)){
  if(!aufbau)return
  const wo=uebung.id+' · Bank · ',{b,polster}=aufbau
  assert(uebung.geraete.includes(b.pult?'bank_aufsatz':'bank')&&uebung.bank?.stufe===b.stufe,wo+'Stufe in Übung und Haltung verschieden')
  assert.equal(clips.length,1,wo+'genau eine Bewegung erwartet')
  const teile=polster.map(o=>o.name==='Curlpult'?armpolster(scene):scene.getObjectByName(o.name))
  assert(teile.every(Boolean),wo+'Polster fehlt im Film')
  const mixer=new AnimationMixer(scene),aktion=mixer.clipAction(clips[0]).play(),p=new Vector3(),q=new Vector3()
  aktion.paused=true
  for(let i=0;i<=8;i++){
    aktion.time=clips[0].duration*i/8
    mixer.update(0)
    scene.updateMatrixWorld(true)
    for(const [j,o] of polster.entries())for(const [x,z] of [[0,0],[.15,.3],[-.15,-.3]]){
      const soll=p.set(x,o.y,z).applyMatrix4(o.innen.clone().invert()),ist=q.set(x,o.y,z).applyMatrix4(teile[j].matrixWorld)
      assert(ist.distanceTo(soll)<.0005,wo+o.name+' im Film um '+(1000*ist.distanceTo(soll)).toFixed(1)+' mm versetzt')
    }
  }
  mixer.stopAllAction()
  mixer.uncacheRoot(scene)
  scene.updateMatrixWorld(true)
}
