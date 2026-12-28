import {wandBauen} from './wand.mjs'
import {vorfussStellen} from './vorfuss.mjs'
import {ballensohlen} from './sohlenbogen.mjs'
// Übungsdateien (Fassung 1) aus den geprüften Szenen-GLBs schreiben und
// gegen das Original prüfen. Format: Uebungsformat.md
// Aufruf: node uebungsexport.mjs [szene,…]   ohne Angabe alle Szenen aus
// uebungen.js, deren Körper die Grundfigur ist. Schreibt danach szenen.js.
//
import fs from 'node:fs/promises'
import {existsSync} from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import crypto from 'node:crypto'
import {fileURLToPath} from 'node:url'
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {dateiLesen,uebungAufbauen,UEBUNG_VERSION} from './uebungsdatei.mjs'

globalThis.self??=globalThis
const ordner=path.dirname(fileURLToPath(import.meta.url))
const basis=path.join(ordner,'../Ansichten/')
let RATE=60
export const abtastung=r=>{RATE=r}
const RASTER=+(process.env.RASTER||2e-5),NORMALEN=+(process.env.NORMALEN||127),SKALA_ORT=1e4,SKALA_DREH=32767,FEIN_SKALA=1e6

const sha=b=>crypto.createHash('sha256').update(b).digest('hex')
export const roh=async p=>{const b=await fs.readFile(basis+p);return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)}
export const einlesen=async p=>new GLTFLoader().parseAsync(await roh(p),'')
export async function entpackt(p){
  const b=await fs.readFile(basis+p)
  return p.endsWith('.gz')?zlib.gunzipSync(b):b
}
const zig16=v=>((v<<1)^(v>>31))&0xffff
const zig8=v=>((v<<1)^(v>>31))&0xff
export function ebenen16(werte){
  const n=werte.length,o=new Uint8Array(2*n)
  for(let i=0;i<n;i++){o[i]=werte[i]&255;o[n+i]=werte[i]>>8}
  return o
}
export function datei(kennung,kopf,teile){
  kopf.abschnitte=teile.map(([name,b])=>[name,b.length])
  const k=Buffer.from(JSON.stringify(kopf))
  const stuecke=[Buffer.from(kennung),Buffer.alloc(4),k]
  stuecke[1].writeUInt32LE(k.length)
  let laenge=8+k.length
  const auffuellen=()=>{const r=(4-laenge%4)%4;if(r)stuecke.push(Buffer.alloc(r));laenge+=r}
  auffuellen()
  for(const [,b] of teile){stuecke.push(Buffer.from(b.buffer,b.byteOffset,b.byteLength));laenge+=b.length;auffuellen()}
  return Buffer.concat(stuecke)
}
const gleich=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i])
const meshes=o=>{const m=[];o.traverse(x=>{if(x.isMesh)m.push(x)});return m}

// Bindungsdatei: inhaltsadressiert, für alle Szenen einer Figur gleich.
async function bindungSchreiben(haut,figur,basisDatei){
  const g=haut.geometry,n=g.attributes.position.count
  const si=g.attributes.skinIndex.array,sw=g.attributes.skinWeight.array
  const idx=new Uint8Array(4*n),gew=[]
  for(let i=0;i<4*n;i++){if(si[i]>255)throw Error('Mehr als 256 Knochen');idx[(i%4)*n+(i>>2)]=si[i]}
  const w=Array.from({length:4},()=>new Uint16Array(n))
  for(let i=0;i<n;i++){
    const roh=[0,1,2,3].map(c=>sw[4*i+c]),s=roh.reduce((a,b)=>a+b,0)
    if(Math.abs(s-1)>1e-3)throw Error('Hautgewichte nicht normiert bei Punkt '+i)
    const q=roh.map(x=>Math.round(x/s*65535))
    const k=q.indexOf(Math.max(...q));q[k]+=65535-q.reduce((a,b)=>a+b,0)
    q.forEach((x,c)=>w[c][i]=x)
  }
  for(const c of w)gew.push(ebenen16(c))
  const inhalt=datei('BTB1',{format:'boulder-bindung',version:UEBUNG_VERSION,figur,punkte:n,knochen:haut.skeleton.bones.length,basis:basisDatei},
    [['index',idx],['gewichte',Buffer.concat(gew)]])
  const name='Uebungen/bindung_'+figur+'_'+sha(inhalt).slice(0,8)+'.bin.gz'
  if(existsSync(basis+name)){
    if(sha(zlib.gunzipSync(await fs.readFile(basis+name)))!==sha(inhalt))throw Error('Bindung mit gleichem Namen, anderem Inhalt · '+name)
  }else await fs.writeFile(basis+name,zlib.gzipSync(inhalt,{level:9}))
  return {datei:name,sha256:sha(inhalt)}
}

// Netz-Signatur eines Knotens: Punktzahlen und Orte aller Netze darunter.
function signatur(o){return meshes(o).map(m=>m.geometry.attributes.position.count).join(',')}
function vorlageSuchen(teil,quelle,belegt){
  const s=signatur(teil),kandidaten=[]
  quelle.traverse(o=>{if(o.name&&!belegt.has(o.name)&&signatur(o)===s)kandidaten.push(o)})
  for(const k of kandidaten){
    const a=meshes(teil),b=meshes(k)
    if(!a.every((m,i)=>gleich(m.geometry.attributes.position.array,b[i].geometry.attributes.position.array)))continue
    // Lage der Netze relativ zum Teil muss gleich sein.
    teil.updateMatrixWorld(true);k.updateMatrixWorld(true)
    const ia=teil.matrixWorld.clone().invert(),ib=k.matrixWorld.clone().invert()
    const ok=a.every((m,i)=>{const x=ia.clone().multiply(m.matrixWorld).elements,y=ib.clone().multiply(b[i].matrixWorld).elements;return x.every((e,j)=>Math.abs(e-y[j])<1e-6)})
    if(!ok)continue
    let zahl=0;quelle.traverse(o=>{if(o.name===k.name)zahl++})
    if(zahl!==1)throw Error('Geräteteil nicht eindeutig benannt · '+k.name)
    return k.name
  }
  throw Error('Kein passendes Geräteteil für '+teil.name)
}

export async function exportieren(szeneId,zusatz=null){
  const figur=szeneId.endsWith('_weiblich')?'weiblich':szeneId.endsWith('_maennlich')?'maennlich':null
  if(!figur)throw Error('Szene ohne Figur · '+szeneId)
  const id=szeneId.slice(0,-figur.length-1)
  const quelleDatei='Modelle/'+szeneId+'.glb',basisDatei='Modelle/'+figur+'.glb'
  const [qb,bb]=[await fs.readFile(basis+quelleDatei),await fs.readFile(basis+basisDatei)]
  const {scene,animations}=await einlesen(quelleDatei)
  const grund=(await einlesen(basisDatei)).scene
  scene.updateMatrixWorld(true);grund.updateMatrixWorld(true)
  const haut=scene.getObjectByName('Koerper'),ghaut=grund.getObjectByName('Koerper')
  // Alte Szenen behalten ihre ursprüngliche Sohle. Für neue Clips die
  // Grundfigur vor dem Punktvergleich mit demselben Bogen ausstatten.
  const abrollsohle=!!scene.getObjectByName('SchuhL')?.children[0]?.userData.abrollsohle
  if(abrollsohle)ballensohlen(ghaut)
  const vorfuss={}
  for(const seite of ['L','R']){
    const w=scene.getObjectByName('Schuh'+seite)?.userData.vorfuss
    if(!w)continue
    if(![w.y,w.z,w.winkel].every(Number.isFinite))throw Error(szeneId+' · Vorfußdaten fehlen')
    vorfuss[seite]=w
  }
  if(Object.keys(vorfuss).length)vorfussStellen(ghaut,figur==='weiblich',vorfuss)
  const wandnetz=scene.getObjectByName('Wand')
  const wand=wandnetz?.userData.wand
  if(wandnetz){
    if(!wand||!['x','z'].includes(wand.achse)||![1,-1].includes(wand.richtung)||!Number.isFinite(wand.ort))throw Error(szeneId+' · Wanddaten fehlen')
    const soll=meshes(wandBauen(wand)),ist=meshes(wandnetz)
    if(ist.length!==soll.length)throw Error(szeneId+' · Wandteile fehlen')
    for(const [j,m] of ist.entries()){
      const n=soll[j]
      if(m.name!==n.name||!gleich(m.geometry.attributes.position.array,n.geometry.attributes.position.array)
        ||!gleich(m.geometry.index.array,n.geometry.index.array)||m.matrixWorld.elements.some((x,i)=>Math.abs(x-n.matrixWorld.elements[i])>1e-6))
        throw Error(szeneId+' · Wandgeometrie weicht ab')
    }
  }
  for(const a of ['position','normal','color'])
    if(!gleich(haut.geometry.attributes[a].array,ghaut.geometry.attributes[a].array))throw Error(szeneId+' · Körper ist nicht die Grundfigur ('+a+')')
  if(!gleich(haut.geometry.index.array,ghaut.geometry.index.array))throw Error(szeneId+' · Dreiecke weichen ab')
  const knochen=haut.skeleton.bones
  if(!gleich(knochen.map(k=>k.name),ghaut.skeleton.bones.map(k=>k.name)))throw Error(szeneId+' · Skelett weicht ab')
  // Figurteil: alle Wurzelkinder der Grundfigur. Rest sind Gerätehüllen.
  const figurNamen=new Set(grund.children.map(o=>o.name))
  const blick=scene.getObjectByName('Blicksignal')
  const huellen=scene.children.filter(o=>!figurNamen.has(o.name)&&o!==blick&&o!==wandnetz)
  const figurTeil=scene.children.filter(o=>figurNamen.has(o.name))
  const fm=figurTeil.flatMap(meshes),gm=grund.children.flatMap(meshes)
  if(fm.length!==gm.length)throw Error(szeneId+' · Netze der Figur weichen ab')
  const namen=[]
  fm.forEach((m,i)=>{
    const v=gm[i]
    if(!gleich(m.geometry.attributes.position.array,v.geometry.attributes.position.array))throw Error(szeneId+' · Netz weicht ab · '+m.name)
    if(m!==haut&&m.morphTargetInfluences?.length)throw Error(szeneId+' · Formen an '+m.name)
    if(m.name!==v.name){
      const eltern=v.parent
      namen.push({knoten:eltern.name,mesh:eltern.children.filter(o=>o.isMesh).indexOf(v),name:m.name})
    }
  })
  // Feste Knoten (keine Knochen) müssen lokal gleich liegen wie in der Figur.
  const gs=[];grund.traverse(o=>{if(o!==grund)gs.push(o)})
  const ss=[];for(const t of figurTeil)t.traverse(o=>ss.push(o))
  if(ss.length!==gs.length)throw Error(szeneId+' · Knotenzahl der Figur weicht ab')
  ss.forEach((o,i)=>{
    if(o.isBone)return
    const a=o.matrix.elements,b=gs[i].matrix.elements
    if(a.some((e,j)=>Math.abs(e-b[j])>1e-6))throw Error(szeneId+' · Lage weicht ab · '+o.name)
  })
  // Geräte
  const geraete=zusatz?.geraete??[]
  if(zusatz&&huellen.length)throw Error(szeneId+' · Gerät doppelt')
  if(!zusatz)for(const h of huellen){
    if(h.matrix.elements.some((e,j)=>Math.abs(e-new T.Matrix4().elements[j])>1e-9))throw Error(szeneId+' · Hülle nicht im Ursprung · '+h.name)
    const gdatei='Modelle/'+h.name+'.glb'
    if(!existsSync(basis+gdatei))throw Error(szeneId+' · Gerätedatei fehlt · '+gdatei)
    const quelle=(await einlesen(gdatei)).scene
    const belegt=new Set(),teile=[]
    for(const t of h.children){const v=vorlageSuchen(t,quelle,belegt);belegt.add(v);teile.push([v,t.name])}
    geraete.push({datei:gdatei,sha256:sha(await fs.readFile(basis+gdatei)),huelle:h.name,teile})
  }
  await fs.mkdir(basis+'Uebungen',{recursive:true})
  const bindung=await bindungSchreiben(haut,figur,{datei:basisDatei,sha256:sha(bb)})
  // Ruhelage
  const ruhe=new Float32Array(10*knochen.length)
  knochen.forEach((k,i)=>{k.position.toArray(ruhe,10*i);k.quaternion.toArray(ruhe,10*i+3);k.scale.toArray(ruhe,10*i+7)})
  // Korrekturformen
  const fo=formenKodieren(haut.geometry,szeneId),{F,m}=fo
  // Bewegung
  const clip=animations[0]
  if(zusatz)clip.tracks.push(...zusatz.spuren)
  const bw=bewegungKodieren(clip,F,knoten=>knochen.some(k=>k.name===knoten)||Boolean(blick?.getObjectByName(knoten))||geraete.some(gr=>gr.teile.some(([,n])=>n===knoten)),szeneId)
  const kopf={format:'boulder-uebung',version:UEBUNG_VERSION,id,figur,...(blick?{blicksignal:1}:{}),...(wand?{wand}:{}),...(Object.keys(vorfuss).length?{vorfuss}:{}),...(abrollsohle?{abrollsohle:1}:{}),
    quelle:{datei:quelleDatei,sha256:sha(qb)},basis:{datei:basisDatei,sha256:sha(bb)},bindung,namen,
    knochen:knochen.length,formen:{netz:'Koerper',anzahl:F,punkte:m,raster:RASTER,normalen:NORMALEN},geraete,...(zusatz?.weich?.length?{weich:zusatz.weich.map(w=>w.kopf)}:{}),
    clip:bw.clip}
  const inhalt=datei('BTU1',kopf,[['ruhe',new Uint8Array(ruhe.buffer)],['punkte',fo.punkte],['formen',fo.formen],['normalen',fo.normalen],
    ['bewegung',bw.bewegung],['gewichtszeiten',bw.gewichtszeiten],['gewichte',bw.gewichte],
    ...(zusatz?.weich??[]).flatMap((w,i)=>w.teile.map(([n,b])=>['w'+i+'_'+n,b]))])
  const ziel='Uebungen/'+szeneId+'.ueb.gz'
  const gepackt=zlib.gzipSync(inhalt,{level:9})
  await fs.writeFile(basis+ziel,gepackt)
  return {szeneId,datei:ziel,bytes:gepackt.length,roh:qb.length,punkte:m,formen:F,abweichung:await vergleichen(szeneId,inhalt,{scene,animations:zusatz?[Object.assign(clip.clone(),{tracks:clip.tracks.slice(0,-zusatz.spuren.length||undefined)})]:animations,nurHaut:!!zusatz})}
}

// Korrekturformen einer Haut (Fassung 1): nur bewegte Punkte, 0,02-mm-Raster,
// Differenz zur vorigen Form. Auch für den Latzug (latzugdateien.mjs).
export function formenKodieren(g,szeneId){
  const mp=g.morphAttributes.position,mn=g.morphAttributes.normal,n=g.attributes.position.count,F=mp.length
  const qP=mp.map(a=>Int32Array.from(a.array,x=>Math.round(x/RASTER)))
  const qN=mn.map(a=>Int32Array.from(a.array,x=>Math.max(-127,Math.min(127,Math.round(x*NORMALEN)))))
  const idx=[]
  for(let i=0;i<n;i++){let ja=false;for(let f=0;f<F&&!ja;f++)for(let c=0;c<3;c++)if(qP[f][3*i+c]||qN[f][3*i+c]){ja=true;break}if(ja)idx.push(i)}
  const m=idx.length,L=3*m
  for(const a of qP)for(const x of a)if(Math.abs(x)>32767)throw Error(szeneId+' · Formverschiebung über 655 mm')
  const punkte=new Uint8Array(3*m)
  idx.forEach((v,j)=>{const d=v-(j?idx[j-1]:0);punkte[j]=d&255;punkte[m+j]=(d>>8)&255;punkte[2*m+j]=d>>16})
  const dp=new Uint16Array(F*L),dn=new Uint8Array(F*L)
  for(let f=0;f<F;f++)for(let c=0;c<3;c++)for(let j=0;j<m;j++){
    const x=c*m+j,i=3*idx[j]+c
    dp[f*L+x]=zig16(((qP[f][i]-(f?qP[f-1][i]:0))<<16)>>16)
    dn[f*L+x]=zig8(((qN[f][i]-(f?qN[f-1][i]:0))<<24)>>24)
  }
  return {F,m,raster:RASTER,normalenTeiler:NORMALEN,punkte,formen:ebenen16(dp),normalen:dn}
}

// Bewegung (Fassung 1): Knochen- und Gerätespuren mit 60 Hz, int16,
// Differenz zur vorigen Probe; Formgewichte mit eigenen Zeitpunkten.
// hatZiel(knoten) prüft, ob eine Spur ein bekanntes Ziel hat.
// fein=true (Latzug, Fassung 2): Werte × 10^6 (1 µm bzw. 10^-6), zweite
// Differenz über die Zeit, 3 Byteebenen. Die Latzugprüfung verlangt Seile
// und Handkontakt auf 0,1 mm genau. Ohne fein bleibt alles wie Fassung 1.
export function bewegungKodieren(clip,F,hatZiel,szeneId,{fein=false}={}){
  const formspur=clip.tracks.filter(t=>t.name.endsWith('.morphTargetInfluences'))
  if(formspur.length!==1||formspur[0].name!=='Koerper.morphTargetInfluences')throw Error(szeneId+' · Formgewichte erwartet nur am Körper')
  const dauer=clip.duration,stufen=Math.round(dauer*RATE),N=Math.abs(stufen/RATE-dauer)<1e-6?stufen+1:Math.floor(dauer*RATE)+2
  const zeiten=Array.from({length:N},(_,i)=>i===N-1?dauer:i/RATE)
  const spuren=[],werte=[]
  for(const t of clip.tracks){
    if(t===formspur[0])continue
    const [knoten,eigenschaft]=[t.name.slice(0,t.name.lastIndexOf('.')),t.name.slice(t.name.lastIndexOf('.')+1)]
    if(!['position','quaternion','scale'].includes(eigenschaft))throw Error(szeneId+' · Spur nicht unterstützt · '+t.name)
    if(!hatZiel(knoten))throw Error(szeneId+' · Spur ohne Ziel · '+t.name)
    const gr=t.getValueSize(),q=eigenschaft==='quaternion',skala=fein?FEIN_SKALA:q?SKALA_DREH:SKALA_ORT,it=t.createInterpolant()
    const v=zeiten.map(z=>{const w=it.evaluate(z).slice();if(q){const l=Math.hypot(...w);for(let c=0;c<4;c++)w[c]/=l}return w})
    for(let i=1;i<N;i++)if(q&&v[i].reduce((s,x,c)=>s+x*v[i-1][c],0)<0)for(let c=0;c<4;c++)v[i][c]=-v[i][c]
    for(let c=0;c<gr;c++){
      let vor=0,vorvor=0
      for(let i=0;i<N;i++){
        const z=Math.round(v[i][c]*skala)
        if(fein){
          const r=z-2*vor+vorvor
          if(Math.abs(r)>=1<<23)throw Error(szeneId+' · Bewegung fein außerhalb 24 Bit · '+t.name)
          werte.push(((r<<1)^(r>>31))>>>0);vorvor=vor;vor=z
          continue
        }
        if(Math.abs(z)>32767)throw Error(szeneId+' · Wert außerhalb int16 · '+t.name)
        werte.push(zig16(((z-vor)<<16)>>16));vor=z
      }
    }
    spuren.push([t.name,gr,skala])
  }
  const fs0=formspur[0],K=fs0.times.length
  if(fs0.getValueSize()!==F)throw Error(szeneId+' · Formgewichte passen nicht')
  const gw=new Uint16Array(F*K)
  for(let f=0;f<F;f++){let vor=0;for(let i=0;i<K;i++){const z=Math.round(Math.min(1,Math.max(0,fs0.values[i*F+f]))*65535);gw[f*K+i]=zig16(((z-vor)<<16)>>16);vor=z}}
  const ebenen24=w=>{const n=w.length,o=new Uint8Array(3*n);for(let i=0;i<n;i++){o[i]=w[i]&255;o[n+i]=(w[i]>>8)&255;o[2*n+i]=w[i]>>>16}return o}
  return {clip:{name:clip.name,dauer,rate:RATE,proben:N,spuren,gewichte:{spur:fs0.name,zeiten:K},...(fein?{fein:2}:{})},
    bewegung:fein?ebenen24(werte):ebenen16(Uint16Array.from(werte)),gewichtszeiten:new Uint8Array(Float32Array.from(fs0.times).buffer),gewichte:ebenen16(gw)}
}

// Wiederhergestellte Szene laden wie im Browser.
export async function wiederherstellen(inhalt){
  const {kopf}=dateiLesen(inhalt)
  const figur=await einlesen(kopf.basis.datei)
  const bindung=await entpackt(kopf.bindung.datei)
  const geraete=new Map()
  for(const g of kopf.geraete)geraete.set(g.datei,await einlesen(g.datei))
  return uebungAufbauen(inhalt,{figur,bindung,geraete})
}

// Punktvergleich in Weltkoordinaten: Haut (mit Formen und Skelett) und
// alle Geräteteile, an den Formzeitpunkten und den Mitten dazwischen.
export async function vergleichen(szeneId,inhalt,original){
  const neu=await wiederherstellen(inhalt)
  const paare=[[original,neu]].map(([a,b])=>({a,b,ma:new T.AnimationMixer(a.scene),mb:new T.AnimationMixer(b.scene)}))[0]
  paare.ma.clipAction(original.animations[0]).play();paare.mb.clipAction(neu.animations[0]).play()
  const ha=original.scene.getObjectByName('Koerper'),hb=neu.scene.getObjectByName('Koerper')
  const geraetA=[],geraetB=[]
  for(const name of [...(neu.kopf.wand?['Wand']:[]),...Object.keys(neu.kopf.vorfuss||{}).map(k=>'Schuh'+k)]){
    geraetA.push(...meshes(original.scene.getObjectByName(name)))
    geraetB.push(...meshes(neu.scene.getObjectByName(name)))
  }
  if(!original.nurHaut)for(const g of neu.kopf.geraete){geraetA.push(...meshes(original.scene.getObjectByName(g.huelle)));geraetB.push(...meshes(neu.scene.getObjectByName(g.huelle)))}
  if(geraetA.length!==geraetB.length)throw Error(szeneId+' · Geräteteile fehlen')
  const zt=original.animations[0].tracks.find(t=>t.name.endsWith('.morphTargetInfluences')).times
  const proben=[]
  for(let i=0;i<zt.length;i+=3){proben.push(zt[i]);if(i+1<zt.length)proben.push(.5*(zt[i]+zt[i+1]))}
  const a=new T.Vector3(),b=new T.Vector3()
  let haut=0,geraet=0
  for(const t of proben){
    paare.ma.setTime(t);paare.mb.setTime(t)
    original.scene.updateMatrixWorld(true);neu.scene.updateMatrixWorld(true)
    for(let i=0;i<ha.geometry.attributes.position.count;i+=2){
      ha.getVertexPosition(i,a).applyMatrix4(ha.matrixWorld)
      hb.getVertexPosition(i,b).applyMatrix4(hb.matrixWorld)
      haut=Math.max(haut,a.distanceTo(b))
    }
    geraetA.forEach((m,j)=>{
      const p=m.geometry.attributes.position
      for(let i=0;i<p.count;i+=7){
        a.fromBufferAttribute(p,i).applyMatrix4(m.matrixWorld)
        b.fromBufferAttribute(geraetB[j].geometry.attributes.position,i).applyMatrix4(geraetB[j].matrixWorld)
        geraet=Math.max(geraet,a.distanceTo(b))
      }
    })
  }
  return {haut_mm:+(haut*1000).toFixed(3),geraet_mm:+(geraet*1000).toFixed(3),proben:proben.length}
}

// Verzeichnis aller Übungsdateien für Viewer und Paket.
export async function verzeichnisSchreiben(){
  const liste=(await fs.readdir(basis+'Uebungen').catch(()=>[])).filter(n=>n.endsWith('.ueb.gz')).sort()
  const szenen={}
  for(const n of liste){
    const b=await fs.readFile(basis+'Uebungen/'+n)
    const {kopf}=dateiLesen(zlib.gunzipSync(b))
    szenen[kopf.id+'_'+kopf.figur]={datei:'Uebungen/'+n,basis:kopf.basis.datei,bindung:kopf.bindung.datei,
      geraete:kopf.geraete.map(g=>g.datei),bytes:b.length,quelle:kopf.quelle.sha256}
  }
  await fs.writeFile(basis+'szenen.js','const SZENEN = '+JSON.stringify(szenen,null,2)+';\n')
  return szenen
}

// Prüft, ob jede Übungsdatei zu ihrer Quelle, Figur, Bindung und ihren
// Geräten passt (Prüfsummen). Für Verpacken und Paketprüfung.
export async function aktuellPruefen(){
  const text=await fs.readFile(basis+'szenen.js','utf8')
  const szenen=JSON.parse(text.replace(/^\s*const\s+SZENEN\s*=\s*/,'').replace(/;\s*$/,''))
  for(const [s,e] of Object.entries(szenen)){
    const b=await fs.readFile(basis+e.datei)
    if(b.length!==e.bytes)throw Error('szenen.js veraltet · '+s)
    const {kopf}=dateiLesen(zlib.gunzipSync(b))
    const pruefe=async(d,h,gz)=>{if(!existsSync(basis+d))throw Error(s+' · fehlt '+d);if(sha(await entpackt(d))!==h&&!(gz===false&&sha(await fs.readFile(basis+d))===h))throw Error(s+' · veraltet gegenüber '+d+' (node uebungsexport.mjs '+s+')')}
    // ohne_szene (appuebungen.mjs): Die GLB-Szene ist nach dem Vergleich gelöscht worden (50 MB je Figur).
    if(e.ohne_szene){if(e.quelle!==kopf.quelle.sha256)throw Error(s+' · Quelle in szenen.js weicht ab')}
    else await pruefe(kopf.quelle.datei,kopf.quelle.sha256,false)
    await pruefe(kopf.basis.datei,kopf.basis.sha256,false)
    await pruefe(kopf.bindung.datei,kopf.bindung.sha256)
    for(const g of kopf.geraete)await pruefe(g.datei,g.sha256,false)
  }
  return szenen
}

if(import.meta.main){
  const katalog=JSON.parse((await fs.readFile(basis+'uebungen.js','utf8')).split('=').slice(1).join('=').trim().replace(/;$/,''))
  const auswahl=process.argv[2]?process.argv[2].split(','):
    Object.values(katalog).filter(u=>u.familie!=='latzug').flatMap(u=>['maennlich','weiblich'].map(f=>u.id+'_'+f))
  for(const s of auswahl){
    const t0=Date.now()
    const e=await exportieren(s)
    console.log(e.datei,(e.bytes/1e6).toFixed(3),'MB statt',(e.roh/1e6).toFixed(1),'MB ·',e.punkte,'Punkte,',e.formen,'Formen · Abweichung Haut',e.abweichung.haut_mm,'mm, Gerät',e.abweichung.geraet_mm,'mm ·',Math.round((Date.now()-t0)/1000),'s')
    if(e.abweichung.haut_mm>.5||e.abweichung.geraet_mm>.5)throw Error(s+' · Abweichung zu groß')
  }
  const sz=await verzeichnisSchreiben()
  console.log('szenen.js ·',Object.keys(sz).length,'Szenen')
}
