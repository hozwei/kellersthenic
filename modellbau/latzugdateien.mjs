// Latzug für die App (Fassung 2): je Figur ein Latzugkörper (BTK1, Körper des
// mittleren Griffs mit Muskelflächen), je Griff die Bewegung mit dem Griffteil
// (BTU1, Unterschied zum mittleren Griff, Änderungen an Station und Bank) und
// die Formen (BTUF). Quelle sind die Latzugszenen von ChatGPT (latzug.mjs);
// Vorschau und Prüfung behalten die GLB mit allen Körperschichten.
// Format: Uebungsformat.md, „Latzug in der App“.
// Jede Datei wird beim Bau wiederhergestellt und gegen die Szene geprüft.
// Anlass: Handy mit mäßigem Empfang.
import crypto from 'node:crypto'
import {Worker} from 'node:worker_threads'
import {nahePunkte} from './latzugnah.mjs'
import {AnimationMixer,Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js'
import {datei,formenKodieren,bewegungKodieren} from './uebungsexport.mjs'
import {uebungAufbauen,latzugKoerperLesen,normalenBerechnen,UEBUNG_VERSION} from './uebungsdatei.mjs'

globalThis.self??=globalThis
const RASTER=2e-5,NORMALEN=255,MUSKEL=65535,STRUKTUR=1024
// Die Faserstruktur zählt nur, wo eine Muskelfläche hinreicht. Der Shader
// (ansicht.js, muskelanzeige) deckt ab _muskel > 0,045 (d > −aa − 0,115,
// aa ≤ 0,34). Alle anderen Werte sind beliebig.
const MASKE=.04
// Exakte Punkte: Dünne Dreiecke (meist Splitter an den Muskelkonturen)
// kippen schon bei Rundungsfehlern unter dem Raster, und in Hautfalten liegen
// Flächen bis auf 0,25 µm beieinander (latzugnah.mjs). Diese Punkte bekommen
// einen Rest gegen das Raster in Einheiten von FEIN (Raster/16384, 1,2 nm),
// für Lage und Formen. Gemessen 19.12.2026: je Szene rund 1.200 Dreiecke unter
// 30 µm Höhe, 60 unter 1 µm, dazu rund 3.100 Punkte an Nahstellen.
const DUENN=35e-6,FEIN=RASTER/16384
const zig=v=>(v<<1)^(v>>31)
export const sha=b=>crypto.createHash('sha256').update(b).digest('hex')
const ab=b=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)
// Liest auch die kompakten Geräte der App (geraetkompakt.mjs, meshopt).
export const glbLaden=b=>new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(ab(b),'')
function ebenen(werte,e){
  const n=werte.length,o=new Uint8Array(e*n)
  for(let i=0;i<n;i++){
    const v=werte[i]
    if(!(v>=0&&v<2**(8*e)))throw Error('Wert passt nicht in '+e+' Byte')
    for(let k=0;k<e;k++)o[k*n+i]=(v>>>(8*k))&255
  }
  return o
}
const lageVon=o=>[...o.position.toArray(),...o.quaternion.toArray(),...o.scale.toArray()]
const ohneName=u=>{const {name,...rest}=u||{};return rest}
const netze=o=>{const m=[];o.traverse(x=>{if(x.isMesh)m.push(x)});return m}

// Körper einer Latzugszene, quantisiert wie gespeichert.
function koerperDaten(haut,id){
  const g=haut.geometry,a=g.attributes,n=a.position.count
  for(const name of ['position','normal','color','_muskel','_grundfarbe','_struktur','skinIndex','skinWeight'])
    if(!a[name]||a[name].isInterleavedBufferAttribute)throw Error(id+' · Körper ohne '+name)
  if(n>65535)throw Error(id+' · mehr als 65.535 Punkte')
  const index=g.index.array,m=a._muskel.array
  const muskelQ=Uint16Array.from(m,x=>{if(!(x>=0&&x<=1))throw Error(id+' · Muskelwert außerhalb');return Math.round(x*MUSKEL)})
  const behalten=new Uint8Array(3*n)
  for(let t=0;t<index.length;t+=3)for(let k=0;k<3;k++){
    if(Math.max(m[3*index[t]+k],m[3*index[t+1]+k],m[3*index[t+2]+k])>MASKE)for(let j=0;j<3;j++)behalten[3*index[t+j]+k]=1
  }
  const si=a.skinIndex.array,sw=a.skinWeight.array,gelenke=new Uint8Array(4*n),gewichte=new Uint16Array(4*n)
  for(let i=0;i<n;i++){
    const roh=[0,1,2,3].map(c=>sw[4*i+c]),s=roh.reduce((x,y)=>x+y,0)
    if(Math.abs(s-1)>1e-3)throw Error(id+' · Gewichte nicht normiert bei Punkt '+i)
    const q=roh.map(x=>Math.round(x/s*65535)),k=q.indexOf(Math.max(...q));q[k]+=65535-q.reduce((x,y)=>x+y,0)
    for(let c=0;c<4;c++){if(si[4*i+c]>255)throw Error(id+' · mehr als 256 Knochen');gelenke[4*i+c]=si[4*i+c];gewichte[4*i+c]=q[c]}
  }
  return {n,index,muskelQ,behalten,gelenke,gewichte,
    lageQ:Int32Array.from(a.position.array,x=>Math.round(x/RASTER)),normal:a.normal.array,farbe:a.color.array,grund:a._grundfarbe.array,
    strukturQ:Int32Array.from(a._struktur.array,x=>Math.round(x*STRUKTUR)),daten:haut.userData}
}
// Punkte an Dreiecken, die in Ruhe oder in einer Form dünner als DUENN sind.
function duennePunkte(g){
  const p=g.attributes.position.array,ix=g.index.array,formen=(g.morphAttributes.position||[]).map(a=>a.array)
  const P=new Float64Array(9),liste=new Set()
  const hoehe=()=>{
    const ux=P[3]-P[0],uy=P[4]-P[1],uz=P[5]-P[2],vx=P[6]-P[0],vy=P[7]-P[1],vz=P[8]-P[2]
    const f=Math.hypot(uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx)
    return f/Math.max(Math.hypot(ux,uy,uz),Math.hypot(vx,vy,vz),Math.hypot(P[6]-P[3],P[7]-P[4],P[8]-P[5]))
  }
  for(let t=0;t<ix.length;t+=3){
    let h=Infinity
    for(let f=-1;f<formen.length&&h>=DUENN;f++){
      for(let k=0;k<3;k++)for(let c=0;c<3;c++){const i=3*ix[t+k]+c;P[3*k+c]=p[i]+(f<0?0:formen[f][i])}
      h=Math.min(h,hoehe())
    }
    if(h<DUENN)for(let k=0;k<3;k++)liste.add(ix[t+k])
  }
  return liste
}
// Punkte gleicher Lage (Naht der Konturfarben) gehören mit dazu, sonst
// öffnet die Rundung die Naht und Nachbardreiecke schneiden sich.
function mitNaht(g,liste){
  const p=g.attributes.position.array,ort=new Map()
  for(let i=0;i<p.length/3;i++){const k=p[3*i]+'/'+p[3*i+1]+'/'+p[3*i+2];if(!ort.has(k))ort.set(k,[]);ort.get(k).push(i)}
  for(const i of [...liste])for(const j of ort.get(p[3*i]+'/'+p[3*i+1]+'/'+p[3*i+2]))liste.add(j)
  return Uint32Array.from([...liste].sort((x,y)=>x-y))
}
const punktliste=P=>{const pk=new Uint32Array(P.length);P.forEach((v,j)=>pk[j]=v-(j?P[j-1]:0));return ebenen(pk,3)}

// Struktur je Kanal entlang der Liste, Differenz zum vorigen Wert. Wo keine
// Muskelfläche hinreicht, bleibt der vorige Wert (Differenz 0).
function strukturStrom(K,liste){
  const m=liste.length,o=new Uint32Array(3*m)
  for(let c=0;c<3;c++){let q=0;for(let j=0;j<m;j++){const i=3*liste[j]+c,x=K.behalten[i]?K.strukturQ[i]:q;o[c*m+j]=zig(x-q)>>>0;q=x}}
  return ebenen(o,3)
}
function gewichteStrom(K,liste){
  // Wie die Bindung (BTB1, 3 Ebenen): je Gewicht zwei Byteebenen nacheinander.
  const m=liste.length,ge=new Uint32Array(4*m),gw=[0,1,2].map(()=>new Uint32Array(m))
  liste.forEach((i,j)=>{for(let c=0;c<4;c++)ge[c*m+j]=K.gelenke[4*i+c];for(let c=0;c<3;c++)gw[c][j]=K.gewichte[4*i+c]})
  return [ebenen(ge,1),Buffer.concat(gw.map(w=>ebenen(w,2)))]
}
const lageF=K=>Float32Array.from(K.lageQ,x=>x*RASTER)

// Latzugkörper (BTK1) aus der Szene des mittleren Griffs.
export async function latzugKoerper(glb,figur,quelle){
  const {scene}=await glbLaden(glb)
  const K=koerperDaten(scene.getObjectByName('Koerper'),'latzug_'+figur)
  const n=K.n,d=K.index.length,index=Uint16Array.from(K.index),alle=Array.from({length:n},(_,i)=>i)
  const L=new Uint32Array(3*n)
  for(let c=0;c<3;c++){let q=0;for(let i=0;i<n;i++){const x=K.lageQ[3*i+c];L[c*n+i]=zig(x-q)>>>0;q=x}}
  const basis=normalenBerechnen(lageF(K),index),N=new Uint32Array(3*n)
  for(let c=0;c<3;c++)for(let i=0;i<n;i++){
    const y=Math.round((K.normal[3*i+c]-basis[3*i+c])*NORMALEN)
    if(Math.abs(y)>32767)throw Error('Normalenrest zu groß')
    N[c*n+i]=zig(y)&0xffff
  }
  const palette=werte=>{const m=new Map(),p=[],o=new Uint32Array(n);for(let i=0;i<n;i++){const f=Array.from(werte.subarray(3*i,3*i+3)),s=f.join();if(!m.has(s)){m.set(s,p.length);p.push(f)}o[i]=m.get(s)}return [p,o]}
  const [farbpalette,farben]=palette(K.farbe),[grundpalette,grund]=palette(K.grund)
  if(farbpalette.length>65536||grundpalette.length>256)throw Error('Zu viele Farben im Latzugkörper')
  const M=new Uint32Array(3*n)
  for(let c=0;c<3;c++){let q=0;for(let i=0;i<n;i++){const x=K.muskelQ[3*i+c];M[c*n+i]=zig(((x-q)<<16)>>16)&0xffff;q=x}}
  const D=new Uint32Array(d)
  for(let i=0,q=0;i<d;i++){const x=index[i];D[i]=zig(((x-q)<<16)>>16)&0xffff;q=x}
  const [gelenke,gewichte]=gewichteStrom(K,alle)
  const inhalt=datei('BTK1',{format:'boulder-latzugkoerper',version:UEBUNG_VERSION,figur,netz:'Koerper',griff:'mittel',punkte:n,indizes:d,
    raster:RASTER,normalen:NORMALEN,normalen_basis:'computeVertexNormals',muskel:MUSKEL,struktur:STRUKTUR,palette:farbpalette,grundpalette,quelle},
    [['lage',ebenen(L,3)],['normalen',ebenen(N,2)],['farben',ebenen(farben,farbpalette.length>256?2:1)],['grundfarben',ebenen(grund,1)],
     ['muskel',ebenen(M,2)],['struktur',strukturStrom(K,alle)],['dreiecke',ebenen(D,2)],['gelenke',gelenke],['gewichte',gewichte]])
  return {inhalt,K}
}

// Griffteil: Unterschied eines Griffs zum mittleren (meist die Hände).
function griffteil(K,B,id,exakt,exaktLage){
  if(K.n!==B.n||K.index.length!==B.index.length)throw Error(id+' · Netz weicht in der Größe vom mittleren Griff ab (Format erweitern)')
  const n=K.n
  for(const [a,b,name] of [[K.farbe,B.farbe,'Farben'],[K.grund,B.grund,'Grundfarben'],[K.muskelQ,B.muskelQ,'Muskelflächen']])
    for(let i=0;i<a.length;i++)if(a[i]!==b[i])throw Error(id+' · '+name+' weichen vom mittleren Griff ab (Format erweitern)')
  const P=[]
  for(let i=0;i<n;i++){
    let anders=false
    for(let c=0;c<3&&!anders;c++)anders=K.lageQ[3*i+c]!==B.lageQ[3*i+c]||K.normal[3*i+c]!==B.normal[3*i+c]||
      K.behalten[3*i+c]&&(!B.behalten[3*i+c]||K.strukturQ[3*i+c]!==B.strukturQ[3*i+c])
    for(let c=0;c<4&&!anders;c++)anders=K.gelenke[4*i+c]!==B.gelenke[4*i+c]||K.gewichte[4*i+c]!==B.gewichte[4*i+c]
    if(anders)P.push(i)
  }
  const m=P.length,pk=new Uint32Array(m),L=new Uint32Array(3*m)
  P.forEach((v,j)=>pk[j]=v-(j?P[j-1]:0))
  for(let c=0;c<3;c++){let q=0;for(let j=0;j<m;j++){const e=K.lageQ[3*P[j]+c]-B.lageQ[3*P[j]+c];L[c*m+j]=zig(e-q)>>>0;q=e}}
  // Geänderte Dreiecksindizes: Stelle als Abstand zur vorigen Stelle, neuer Wert.
  const stellen=[],werte=[]
  for(let p=0,letzte=0;p<K.index.length;p++)if(K.index[p]!==B.index[p]){stellen.push(p-letzte);letzte=p;werte.push(K.index[p])}
  const st=Uint32Array.from(stellen)
  // Normalen wie im Lader: aus der Rasterlage mit den exakten Punkten.
  const lage=lageF(K)
  exakt.forEach((i,j)=>{for(let c=0;c<3;c++)lage[3*i+c]=exaktLage[3*j+c]})
  const basis=normalenBerechnen(lage,Uint16Array.from(K.index)),N=new Uint32Array(3*m)
  for(let c=0;c<3;c++)for(let j=0;j<m;j++){
    const i=3*P[j]+c,y=Math.round((K.normal[i]-basis[i])*NORMALEN)
    if(Math.abs(y)>32767)throw Error(id+' · Normalenrest zu groß')
    N[c*m+j]=zig(y)&0xffff
  }
  const [gelenke,gewichte]=gewichteStrom(K,P)
  return {punkte:m,dreiecke:werte.length,teile:[['k_punkte',ebenen(pk,3)],['k_lage',ebenen(L,3)],['k_normalen',ebenen(N,2)],
    ['k_struktur',strukturStrom(K,P)],['k_gelenke',gelenke],['k_gewichte',gewichte],
    ['k_dreieckstellen',ebenen(st,3)],['k_dreieckwerte',ebenen(Uint32Array.from(werte),2)]]}
}

// Gerät: Änderungen der Szene gegenüber der Geräte-GLB (Uebungsformat.md).
const passt=(sn,dn)=>sn===dn||sn.startsWith(dn+'_')&&/^\d+$/.test(sn.slice(dn.length+1))
const gleicheMatrix=(a,b)=>a.elements.every((e,j)=>Math.abs(e-b.elements[j])<1e-9)
const materialwerte=m=>JSON.stringify([m.type,m.name,m.color?.getHex(),m.emissive?.getHex(),m.roughness,m.metalness,m.opacity,m.transparent,m.side,m.vertexColors,m.flatShading,!!m.map,!!m.normalMap,!!m.roughnessMap])
function netzGleich(s,d,id){
  const ga=s.geometry,gb=d.geometry
  const namen=Object.keys(ga.attributes).sort().join()
  if(namen!==Object.keys(gb.attributes).sort().join())throw Error(id+' · Attribute weichen ab · '+d.name)
  for(const a of Object.keys(ga.attributes)){const x=ga.attributes[a].array,y=gb.attributes[a].array;if(x.length!==y.length||x.some((v,i)=>v!==y[i]))throw Error(id+' · Netz weicht ab · '+d.name+' · '+a)}
  if(!!ga.index!==!!gb.index||ga.index&&ga.index.array.some((v,i)=>v!==gb.index.array[i]))throw Error(id+' · Dreiecke weichen ab · '+d.name)
  if(Object.keys(ga.morphAttributes).length)throw Error(id+' · Formen an '+d.name)
  const ma=[s.material].flat().map(materialwerte).join(),mb=[d.material].flat().map(materialwerte).join()
  if(ma!==mb)throw Error(id+' · Material weicht ab · '+d.name+' · '+ma+' ≠ '+mb)
}
function abgleichen(s,d,id,{figur=false}={}){
  const a={entfernen:[],lage:{},daten:{},namen:{},neu:[],netznamen:[]}
  function vergleichen(s,d){
    if(s.isMesh!==d.isMesh||s.isBone!==d.isBone||s.type!==d.type)throw Error(id+' · Knoten anders · '+d.name)
    const istHaut=figur&&s.name==='Koerper'
    if(!s.isBone&&!istHaut&&!gleicheMatrix(s.matrix,d.matrix)){
      if(figur)throw Error(id+' · Lage weicht ab · '+d.name)
      a.lage[d.name]=lageVon(s)
    }
    if(!istHaut&&JSON.stringify(ohneName(s.userData))!==JSON.stringify(ohneName(d.userData))){
      if(figur)throw Error(id+' · Daten weichen ab · '+d.name)
      a.daten[d.name]=ohneName(s.userData)
    }
    if(s.name!==d.name){
      if(figur&&s.isMesh){const e=d.parent;a.netznamen.push({knoten:e.name,mesh:e.children.filter(o=>o.isMesh).indexOf(d),name:s.name})}
      else if(figur)throw Error(id+' · Name weicht ab · '+d.name)
      else a.namen[d.name]=s.name
    }
    if(s.isMesh&&!istHaut)netzGleich(s,d,id)
    let j=0
    for(const sk of s.children){
      // Namen sind in der Geräte-GLB eindeutig. Der GLTFLoader hängt bei
      // Namensgleichheit mit der Figur _1, _2 … an (mesh_0 → mesh_0_1).
      let k=d.children.findIndex((o,x)=>x>=j&&o.name===sk.name)
      if(k<0)k=d.children.findIndex((o,x)=>x>=j&&passt(sk.name,o.name))
      if(k<0)k=d.children.length
      if(k===d.children.length){
        if(sk.children.length||sk.isMesh)throw Error(id+' · neuer Knoten mit Inhalt · '+sk.name)
        const daten=ohneName(sk.userData)
        a.neu.push({name:sk.name,eltern:d.name,lage:lageVon(sk),...(Object.keys(daten).length?{daten}:{})})
        continue
      }
      for(;j<k;j++)a.entfernen.push(d.children[j].name)
      vergleichen(sk,d.children[k])
      j=k+1
    }
    for(;j<d.children.length;j++)a.entfernen.push(d.children[j].name)
  }
  vergleichen(s,d)
  if(figur&&a.entfernen.length)throw Error(id+' · Knoten der Figur fehlen · '+a.entfernen.join())
  return a
}
const ohneLeere=a=>Object.fromEntries(Object.entries(a).filter(([,v])=>Array.isArray(v)?v.length:Object.keys(v).length))

// Je Griff: Bewegung mit Griffteil (BTU1) und Formen (BTUF).
// geraete: Map Dateiname → Inhalt der Geräte-GLB.
// Nahstellen in einem eigenen Thread (rund 45 s je Szene), damit die sechs
// Szenen parallel laufen.
export function naheImHintergrund(glb){
  return new Promise((ok,fehler)=>{
    const w=new Worker(new URL('./latzugnah.mjs',import.meta.url),{workerData:{latzugnah:true,glb}})
    w.once('message',ok);w.once('error',fehler)
    w.once('exit',c=>{if(c)fehler(Error('Nahstellen: Worker beendet mit '+c))})
  })
}

export async function latzugTeilen({szeneId,glb,quelle,koerper,koerperDatei,figurGlb,figurQuelle,geraete,nahe}){
  const figur=szeneId.endsWith('_weiblich')?'weiblich':'maennlich'
  const id=szeneId.slice(0,-figur.length-1)
  const original=await glbLaden(glb),{scene,animations}=original
  scene.updateMatrixWorld(true)
  const haut=scene.getObjectByName('Koerper')
  const K=koerperDaten(haut,szeneId)
  const nah=nahe?await nahe:await nahePunkte(glb)
  const exakt=mitNaht(haut.geometry,new Set([...duennePunkte(haut.geometry),...nah]))
  // Rest der Lage gegen das Raster in Einheiten von FEIN. exaktLage ist,
  // was der Lader daraus rechnet (für Normalen und Vergleich).
  const X=exakt.length,lageRest=new Uint32Array(3*X),exaktLage=new Float32Array(3*X)
  exakt.forEach((i,j)=>{for(let c=0;c<3;c++){
    const x=haut.geometry.attributes.position.array[3*i+c],q=K.lageQ[3*i+c],r=Math.round((x-q*RASTER)/FEIN)
    if(Math.abs(r)>32767)throw Error(szeneId+' · Rest der Lage zu groß')
    lageRest[c*X+j]=zig(r)&0xffff;exaktLage[3*j+c]=q*RASTER+r*FEIN
  }})
  const teil=griffteil(K,koerper.K,szeneId,exakt,exaktLage)
  const knochen=haut.skeleton.bones
  const ruhe=new Float32Array(10*knochen.length)
  knochen.forEach((k,i)=>{k.position.toArray(ruhe,10*i);k.quaternion.toArray(ruhe,10*i+3);k.scale.toArray(ruhe,10*i+7)})
  // Figur: gleiche Knoten wie die Grundfigur, dazu Handkontakte.
  const grund=(await glbLaden(figurGlb)).scene
  const figurNamen=new Set(grund.children.map(o=>o.name))
  const wurzeln=scene.children.filter(o=>!figurNamen.has(o.name))
  const figurknoten=[],namen=[]
  for(const o of scene.children.filter(o=>figurNamen.has(o.name))){
    const f=abgleichen(o,grund.getObjectByName(o.name),szeneId,{figur:true})
    figurknoten.push(...f.neu);namen.push(...f.netznamen)
  }
  // Geräte: ganze Geräte-GLB mit Änderungen.
  const geraeteKopf=[]
  for(const w of wurzeln){
    const d='Modelle/'+w.name+'.glb'
    if(!geraete.has(d))throw Error(szeneId+' · Gerätedatei fehlt · '+d)
    const q=(await glbLaden(geraete.get(d))).scene.getObjectByName(w.name)
    if(!q)throw Error(szeneId+' · '+d+' ohne '+w.name)
    geraeteKopf.push({datei:d,sha256:sha(geraete.get(d)),wurzel:w.name,...ohneLeere(abgleichen(w,q,szeneId))})
  }
  for(const g of geraeteKopf)delete g.netznamen
  const fo=formenKodieren(haut.geometry,szeneId)
  const ziel=n=>{const o=scene.getObjectByName(n);return o&&(o.isBone||wurzeln.some(w=>w.getObjectByName(n)===o))}
  const bw=bewegungKodieren(animations[0],fo.F,ziel,szeneId,{fein:true})
  const kopf={format:'boulder-uebung',version:UEBUNG_VERSION,id,figur,quelle,basis:figurQuelle,namen,knochen:knochen.length,
    koerper:{datei:koerperDatei,sha256:sha(koerper.inhalt),punkte:teil.punkte,dreiecke:teil.dreiecke,exakt:exakt.length,fein:FEIN,daten:K.daten},
    formen:{netz:'Koerper',anzahl:fo.F,punkte:fo.m,raster:fo.raster,normalen:fo.normalenTeiler,exakt:exakt.length,fein:FEIN},
    geraete:geraeteKopf,figurknoten,clip:bw.clip}
  const leer=new Uint8Array(0)
  const bewegung=datei('BTU1',kopf,[['ruhe',new Uint8Array(ruhe.buffer)],['punkte',leer],['formen',leer],['normalen',leer],
    ['bewegung',bw.bewegung],['gewichtszeiten',bw.gewichtszeiten],['gewichte',bw.gewichte],...teil.teile,
    ['x_punkte',punktliste(exakt)],['x_lage',ebenen(lageRest,2)]])
  // Feinkorrektur der Formen an den dünnen Punkten: Rest gegen das Raster in
  // Einheiten von FEIN, je [Form][Achse][Punkt], ZigZag, 2 Byteebenen.
  const mp=haut.geometry.morphAttributes.position,rest=new Uint32Array(fo.F*3*X)
  for(let f=0;f<fo.F;f++)for(let c=0;c<3;c++)for(let j=0;j<X;j++){
    const x=mp[f].array[3*exakt[j]+c],r=Math.round((x-Math.round(x/RASTER)*RASTER)/FEIN)
    if(Math.abs(r)>32767)throw Error(szeneId+' · Feinkorrektur zu groß')
    rest[(f*3+c)*X+j]=zig(r)&0xffff
  }
  const formen=datei('BTUF',{format:'boulder-formen',version:UEBUNG_VERSION,id,figur},[['punkte',fo.punkte],['formen',fo.formen],['normalen',fo.normalen],
    ['x_punkte',punktliste(exakt)],['x_formen',ebenen(rest,2)]])
  // Sofortprüfung: wiederherstellen wie der Browser und vergleichen.
  const geraeteSzenen=new Map()
  for(const [d,b] of geraete)geraeteSzenen.set(d,await glbLaden(b))
  const neu=uebungAufbauen(bewegung,{figur:await glbLaden(figurGlb),latzugkoerper:latzugKoerperLesen(koerper.inhalt),geraete:geraeteSzenen})
  neu.formenEinsetzen(formen)
  const abweichung=vergleichen(szeneId,original,neu,K)
  return {bewegung,formen,abweichung,punkte:teil.punkte,dreiecke:teil.dreiecke,formpunkte:fo.m,exakt:exakt.length,nahe:nah.length}
}

// Attribute in der Bindepose und Punkte in Weltkoordinaten über die Zeit.
export function vergleichen(szeneId,original,neu,K){
  const ha=original.scene.getObjectByName('Koerper'),hb=neu.scene.getObjectByName('Koerper')
  const a=ha.geometry.attributes,b=hb.geometry.attributes,n=a.position.count
  if(b.position.count!==n)throw Error(szeneId+' · Punktzahl weicht ab')
  const max=(x,y,auswahl=()=>true)=>{let m=0;for(let i=0;i<x.length;i++)if(auswahl(i))m=Math.max(m,Math.abs(x[i]-y[i]));return m}
  const ab={lage_mm:max(a.position.array,b.position.array)*1e3,normale:max(a.normal.array,b.normal.array),
    muskel:max(a._muskel.array,b._muskel.array),struktur:max(a._struktur.array,b._struktur.array,i=>K.behalten[i]),
    gewicht:max(a.skinWeight.array,b.skinWeight.array)}
  for(const name of ['color','_grundfarbe'])if(max(a[name].array,b[name].array)!==0)throw Error(szeneId+' · '+name+' weicht ab')
  for(let i=0;i<4*n;i++)if(a.skinWeight.array[i]>0&&a.skinIndex.array[i]!==b.skinIndex.array[i])throw Error(szeneId+' · Gelenk weicht ab bei Punkt '+(i>>2))
  const ia=ha.geometry.index.array,ib=hb.geometry.index.array
  if(ia.length!==ib.length||ia.some((v,i)=>v!==ib[i]))throw Error(szeneId+' · Dreiecke weichen ab')
  if(JSON.stringify(ha.userData)!==JSON.stringify(hb.userData))throw Error(szeneId+' · Daten des Körpers weichen ab')
  if(ab.lage_mm>.0101||ab.normale>.5/NORMALEN+1e-6||ab.muskel>.5/MUSKEL+1e-7||ab.struktur>.5/STRUKTUR+1e-6||ab.gewicht>5e-5)
    throw Error(szeneId+' · Körper weicht ab '+JSON.stringify(ab))
  // Knoten: gleiche Namen, gleiche Netze in gleicher Reihenfolge.
  const knotenA=[],knotenB=[]
  original.scene.traverse(o=>knotenA.push(o.name));neu.scene.traverse(o=>knotenB.push(o.name))
  const fehlt=[...new Set(knotenA)].filter(x=>!knotenB.includes(x)),zuviel=[...new Set(knotenB)].filter(x=>!knotenA.includes(x))
  if(fehlt.length||zuviel.length)throw Error(szeneId+' · Knoten weichen ab · fehlt '+fehlt.slice(0,9).join()+' · zu viel '+zuviel.slice(0,9).join())
  const ma=netze(original.scene).filter(m=>m!==ha),mb=netze(neu.scene).filter(m=>m!==hb)
  if(ma.length!==mb.length)throw Error(szeneId+' · Zahl der Netze weicht ab')
  ma.forEach((m,i)=>{if(m.name!==mb[i].name||m.geometry.attributes.position.count!==mb[i].geometry.attributes.position.count)throw Error(szeneId+' · Netz '+m.name+' weicht ab')})
  // Über die Zeit: an jedem dritten Formzeitpunkt und den Mitten dazwischen.
  const xa=new AnimationMixer(original.scene),xb=new AnimationMixer(neu.scene)
  xa.clipAction(original.animations[0]).play();xb.clipAction(neu.animations[0]).play()
  const zt=original.animations[0].tracks.find(t=>t.name.endsWith('.morphTargetInfluences')).times
  const proben=[]
  for(let i=0;i<zt.length;i+=3){proben.push(zt[i]);if(i+1<zt.length)proben.push(.5*(zt[i]+zt[i+1]))}
  const p=new Vector3(),q=new Vector3()
  let haut=0,geraet=0
  for(const t of proben){
    xa.setTime(t);xb.setTime(t)
    original.scene.updateMatrixWorld(true);neu.scene.updateMatrixWorld(true)
    for(let i=0;i<n;i+=2){ha.getVertexPosition(i,p).applyMatrix4(ha.matrixWorld);hb.getVertexPosition(i,q).applyMatrix4(hb.matrixWorld);haut=Math.max(haut,p.distanceTo(q))}
    ma.forEach((m,j)=>{
      const x=m.geometry.attributes.position,y=mb[j].geometry.attributes.position
      for(let i=0;i<x.count;i+=7){p.fromBufferAttribute(x,i).applyMatrix4(m.matrixWorld);q.fromBufferAttribute(y,i).applyMatrix4(mb[j].matrixWorld);geraet=Math.max(geraet,p.distanceTo(q))}
    })
  }
  ab.haut_mm=haut*1e3;ab.netze_mm=geraet*1e3;ab.proben=proben.length
  if(ab.haut_mm>.5||ab.netze_mm>.5)throw Error(szeneId+' · Abweichung zu groß '+JSON.stringify(ab))
  for(const k of Object.keys(ab))ab[k]=+ab[k].toPrecision(3)
  return ab
}
