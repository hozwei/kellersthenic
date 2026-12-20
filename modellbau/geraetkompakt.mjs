// Geräte kompakt (Uebungsformat.md, „Geräte in der App“): macht aus einer
// Geräte-GLB eine kleinere GLB für die App, ohne die Geometrie zu runden.
// - Doppelte Datenblöcke einmal (gleiche Bytes → eine bufferView).
// - UV nur, wo das Material eine Textur hat (sonst nutzt sie nichts).
// - EXT_meshopt_compression ohne Quantisierung: Punkte, Normalen und
//   Indizes kommen Bit für Bit gleich zurück (Lader: three.js
//   GLTFLoader.setMeshoptDecoder). Kontakte bleiben exakt.
// Knoten, Namen, userData (extras), Materialien und Animationen bleiben.
// kompaktPruefen liest beide Dateien mit dem GLTFLoader und vergleicht jedes
// Netz Wert für Wert (Lage, Normalen, Dreiecke, Material, Matrix, Name).
//
import crypto from 'node:crypto'
import {MeshoptEncoder} from 'meshoptimizer'

const GLB=0x46546c67,JSON_=0x4e4f534a,BIN=0x004e4942
const KOMPONENTE={5120:1,5121:1,5122:2,5123:2,5125:4,5126:4},ANZAHL={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT2:4,MAT3:9,MAT4:16}

export function glbLesen(buf){
  buf=Buffer.from(buf.buffer?buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength):buf)
  if(buf.readUInt32LE(0)!==GLB)throw Error('keine GLB')
  const jl=buf.readUInt32LE(12)
  if(buf.readUInt32LE(16)!==JSON_)throw Error('GLB ohne JSON')
  const json=JSON.parse(buf.subarray(20,20+jl).toString('utf8'))
  let bin=Buffer.alloc(0)
  if(buf.length>20+jl){if(buf.readUInt32LE(24+jl)!==BIN)throw Error('GLB ohne BIN');bin=buf.subarray(28+jl,28+jl+buf.readUInt32LE(20+jl))}
  return {json,bin}
}
export function glbSchreiben(json,bin){
  const pad=(b,f)=>{const r=(4-b.length%4)%4;return r?Buffer.concat([b,Buffer.alloc(r,f)]):b}
  const j=pad(Buffer.from(JSON.stringify(json)),0x20),b=pad(bin,0)
  const kopf=Buffer.alloc(12),jk=Buffer.alloc(8),bk=Buffer.alloc(8)
  kopf.writeUInt32LE(GLB,0);kopf.writeUInt32LE(2,4);kopf.writeUInt32LE(12+8+j.length+(b.length?8+b.length:0),8)
  jk.writeUInt32LE(j.length,0);jk.writeUInt32LE(JSON_,4);bk.writeUInt32LE(b.length,0);bk.writeUInt32LE(BIN,4)
  return Buffer.concat([kopf,jk,j,...(b.length?[bk,b]:[])])
}

function hatTextur(m){
  if(!m)return false
  const p=m.pbrMetallicRoughness||{}
  return Boolean(p.baseColorTexture||p.metallicRoughnessTexture||m.normalTexture||m.occlusionTexture||m.emissiveTexture||
    Object.values(m.extensions||{}).some(e=>JSON.stringify(e).includes('"index"')))
}

// Bytes eines Accessors, dicht gepackt (ohne Stride, ohne fremde Bytes).
function accessorBytes(json,bin,a){
  const acc=json.accessors[a]
  if(acc.sparse)throw Error('Sparse-Accessor wird nicht unterstützt · '+a)
  const el=KOMPONENTE[acc.componentType]*ANZAHL[acc.type],n=acc.count
  if(acc.bufferView==null)return Buffer.alloc(el*n)
  const v=json.bufferViews[acc.bufferView]
  if(v.buffer!==0||json.buffers[0].uri)throw Error('nur GLB mit eingebettetem Puffer')
  const start=(v.byteOffset||0)+(acc.byteOffset||0),stride=v.byteStride||el
  if(stride===el)return Buffer.from(bin.subarray(start,start+el*n))
  const aus=Buffer.alloc(el*n)
  for(let i=0;i<n;i++)bin.copy(aus,i*el,start+i*stride,start+i*stride+el)
  return aus
}

// optionen: meshopt (Standard true), indizes: 'TRIANGLES' | 'INDICES'
export async function kompaktieren(eingabe,optionen={}){
  const {meshopt=true,indizes='INDICES'}=optionen
  const {json:alt,bin}=glbLesen(eingabe)
  const json=structuredClone(alt)
  if(json.extensionsRequired?.length)throw Error('Erweiterungen in der Quelle · '+json.extensionsRequired)
  // 1. UV ohne Textur entfernen.
  let uvWeg=0
  for(const m of json.meshes||[])for(const p of m.primitives){
    if(hatTextur(json.materials?.[p.material]))continue
    for(const k of Object.keys(p.attributes))if(/^TEXCOORD_\d+$/.test(k)){delete p.attributes[k];uvWeg++}
  }
  // 2. Benutzte Accessoren sammeln (Netze, Morph-Ziele, Animationen, Skins).
  const benutzt=new Map(),rolle=new Map()
  const merk=(a,r)=>{if(a==null)return;if(!benutzt.has(a))benutzt.set(a,benutzt.size);if(!rolle.has(a))rolle.set(a,r)}
  for(const m of json.meshes||[])for(const p of m.primitives){
    for(const a of Object.values(p.attributes))merk(a,'vertex')
    merk(p.indices,p.mode==null||p.mode===4?'dreiecke':'indizes')
    for(const t of p.targets||[])for(const a of Object.values(t))merk(a,'vertex')
  }
  for(const an of json.animations||[])for(const s of an.samplers){merk(s.input,'anim');merk(s.output,'anim')}
  for(const s of json.skins||[])merk(s.inverseBindMatrices,'anim')
  if((json.images||[]).some(i=>i.bufferView!=null)&&meshopt){/* Bilder bleiben unkomprimiert, unten */}
  // 3. Neue Puffer: je eindeutigem Inhalt eine bufferView.
  const neueViews=[],neueAcc=[],teile=[],inhalt=new Map()
  let roh=0,doppelt=0
  const altNachNeu=new Map()
  for(const [a,neu] of [...benutzt].sort((x,y)=>x[1]-y[1])){
    const acc=json.accessors[a],bytes=accessorBytes(alt,bin,a)
    const el=KOMPONENTE[acc.componentType]*ANZAHL[acc.type]
    const schluessel=rolle.get(a)+'|'+acc.componentType+'|'+acc.type+'|'+crypto.createHash('sha256').update(bytes).digest('hex')
    roh+=bytes.length
    let v=inhalt.get(schluessel)
    if(v==null){
      v=neueViews.length
      neueViews.push({bytes,el,count:acc.count,rolle:rolle.get(a),komponente:acc.componentType})
      inhalt.set(schluessel,v)
    }else doppelt+=bytes.length
    const na={...acc,bufferView:v};delete na.byteOffset
    neueAcc.push(na);altNachNeu.set(a,neu)
  }
  const um=a=>a==null?a:altNachNeu.get(a)
  for(const m of json.meshes||[])for(const p of m.primitives){
    for(const k of Object.keys(p.attributes))p.attributes[k]=um(p.attributes[k])
    if(p.indices!=null)p.indices=um(p.indices)
    for(const t of p.targets||[])for(const k of Object.keys(t))t[k]=um(t[k])
  }
  for(const an of json.animations||[])for(const s of an.samplers){s.input=um(s.input);s.output=um(s.output)}
  for(const s of json.skins||[])if(s.inverseBindMatrices!=null)s.inverseBindMatrices=um(s.inverseBindMatrices)
  // Bilder: eigene bufferViews unverändert übernehmen.
  const bilder=[]
  for(const img of json.images||[])if(img.bufferView!=null){
    const v=alt.bufferViews[img.bufferView]
    bilder.push({img,bytes:Buffer.from(bin.subarray(v.byteOffset||0,(v.byteOffset||0)+v.byteLength))})
  }
  // 4. Schreiben: Index 0 = BIN der GLB (komprimiert bzw. roh), mit meshopt
  // Index 1 = Rückfallpuffer ohne Daten (nur Länge, fallback:true).
  const ausBin=[],views=[]
  let off=0,offRoh=0
  const anhaengen=b=>{const r=(4-off%4)%4;if(r){ausBin.push(Buffer.alloc(r));off+=r};const o=off;ausBin.push(b);off+=b.length;return o}
  if(meshopt)await MeshoptEncoder.ready
  for(const v of neueViews){
    const kodierbar=meshopt&&(v.rolle==='vertex'||v.rolle==='anim'?v.el%4===0&&v.el<=256:
      (v.komponente===5123||v.komponente===5125)&&(v.rolle==='indizes'||indizes==='INDICES'||v.count%3===0))
    if(!kodierbar){
      views.push({buffer:0,byteOffset:anhaengen(v.bytes),byteLength:v.bytes.length,...(v.rolle==='vertex'?{target:34962}:v.rolle!=='anim'?{target:34963}:{})})
      continue
    }
    const modus=v.rolle==='vertex'||v.rolle==='anim'?'ATTRIBUTES':v.rolle==='dreiecke'&&indizes==='TRIANGLES'?'TRIANGLES':'INDICES'
    const stride=modus==='ATTRIBUTES'?v.el:KOMPONENTE[v.komponente]
    const quelle=new Uint8Array(v.bytes.buffer,v.bytes.byteOffset,v.bytes.length)
    const kodiert=Buffer.from(MeshoptEncoder.encodeGltfBuffer(quelle,v.count,stride,modus))
    const r=(4-offRoh%4)%4;offRoh+=r
    views.push({buffer:1,byteOffset:offRoh,byteLength:v.bytes.length,...(modus==='ATTRIBUTES'&&v.rolle==='vertex'?{byteStride:stride,target:34962}:modus!=='ATTRIBUTES'?{target:34963}:{}),
      extensions:{EXT_meshopt_compression:{buffer:0,byteOffset:anhaengen(kodiert),byteLength:kodiert.length,byteStride:stride,mode:modus,count:v.count}}})
    offRoh+=v.bytes.length
  }
  for(const {img,bytes} of bilder){img.bufferView=views.length;views.push({buffer:0,byteOffset:anhaengen(bytes),byteLength:bytes.length})}
  json.accessors=neueAcc
  json.bufferViews=views
  const neuBin=Buffer.concat(ausBin)
  json.buffers=[{byteLength:neuBin.length}]
  if(offRoh){
    json.buffers.push({byteLength:offRoh,extensions:{EXT_meshopt_compression:{fallback:true}}})
    json.extensionsUsed=[...new Set([...(json.extensionsUsed||[]),'EXT_meshopt_compression'])]
    json.extensionsRequired=[...new Set([...(json.extensionsRequired||[]),'EXT_meshopt_compression'])]
  }
  const glb=glbSchreiben(json,neuBin)
  return {glb,bericht:{vorher:eingabe.length,nachher:glb.length,uv_entfernt:uvWeg,roh,doppelt,views:views.length,accessoren:neueAcc.length}}
}

// Prüfung beim Bau: beide Dateien mit dem GLTFLoader lesen (wie die App)
// und Knoten für Knoten vergleichen. Lage, Normalen und Dreiecke müssen Bit
// für Bit gleich sein; UV fehlt nur, wo kein Material eine Textur hat.
export async function kompaktPruefen(original,kompakt,name=''){
  globalThis.self??=globalThis
  const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js')
  const {MeshoptDecoder}=await import('three/addons/libs/meshopt_decoder.module.js')
  const ab=b=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)
  const lader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  // Texturen lädt der GLTFLoader in Node nicht (kein Bild); die Bilder werden
  // unverändert übernommen, die Warnung dazu ist hier ohne Bedeutung.
  const warn=console.warn;console.warn=(...x)=>{if(!String(x[0]).includes("Couldn't load texture"))warn(...x)}
  let a,b
  try{[a,b]=await Promise.all([lader.parseAsync(ab(original),''),lader.parseAsync(ab(kompakt),'')])}finally{console.warn=warn}
  const fehler=[],liste=g=>{const l=[];g.scene.traverse(o=>l.push(o));return l}
  const la=liste(a),lb=liste(b)
  if(la.length!==lb.length)throw Error(name+': Knotenzahl '+la.length+' ≠ '+lb.length)
  const gleich=(x,y)=>x.length===y.length&&Buffer.from(x.buffer,x.byteOffset,x.byteLength).equals(Buffer.from(y.buffer,y.byteOffset,y.byteLength))
  let netze=0,punkte=0
  for(let i=0;i<la.length;i++){
    const x=la[i],y=lb[i],ort=name+' '+x.name
    if(x.name!==y.name||x.type!==y.type)fehler.push(ort+': Name/Typ')
    if(!x.matrix.equals(y.matrix))fehler.push(ort+': Matrix')
    if(JSON.stringify(x.userData)!==JSON.stringify(y.userData))fehler.push(ort+': userData')
    if(x.isMesh){
      netze++
      const ga=x.geometry,gb=y.geometry
      for(const k of Object.keys(ga.attributes)){
        if(!gb.attributes[k]){if(k.startsWith('uv')&&!(x.material.map||x.material.normalMap||x.material.roughnessMap||x.material.metalnessMap||x.material.aoMap||x.material.emissiveMap))continue;fehler.push(ort+': '+k+' fehlt');continue}
        if(!gleich(ga.attributes[k].array,gb.attributes[k].array)||ga.attributes[k].itemSize!==gb.attributes[k].itemSize||ga.attributes[k].normalized!==gb.attributes[k].normalized)fehler.push(ort+': '+k)
      }
      for(const k of Object.keys(gb.attributes))if(!ga.attributes[k])fehler.push(ort+': '+k+' neu')
      if(Boolean(ga.index)!==Boolean(gb.index)||ga.index&&!gleich(ga.index.array,gb.index.array))fehler.push(ort+': Dreiecke')
      if(JSON.stringify(Object.keys(ga.morphAttributes))!==JSON.stringify(Object.keys(gb.morphAttributes)))fehler.push(ort+': Formen')
      for(const [k,l] of Object.entries(ga.morphAttributes))l.forEach((m,j)=>{if(!gleich(m.array,gb.morphAttributes[k][j].array))fehler.push(ort+': Form '+k+j)})
      const ma=[x.material].flat(),mb=[y.material].flat()
      if(ma.length!==mb.length)fehler.push(ort+': Materialzahl')
      ma.forEach((m,j)=>{const n=mb[j];for(const k of ['name','type','transparent','opacity','side','metalness','roughness','vertexColors','flatShading'])if(m[k]!==n[k])fehler.push(ort+': Material '+k)
        for(const k of ['color','emissive'])if(m[k]&&!m[k].equals(n[k]))fehler.push(ort+': Material '+k)
        if(JSON.stringify(m.userData)!==JSON.stringify(n.userData))fehler.push(ort+': Material userData')})
      punkte+=ga.attributes.position.count
    }
  }
  if(a.animations.length!==b.animations.length)fehler.push(name+': Animationen')
  a.animations.forEach((c,i)=>{const d=b.animations[i];if(c.name!==d.name||c.tracks.length!==d.tracks.length)fehler.push(name+': Animation '+c.name)
    else c.tracks.forEach((t,j)=>{const u=d.tracks[j];if(t.name!==u.name||!gleich(t.times,u.times)||!gleich(t.values,u.values))fehler.push(name+': Spur '+t.name)})})
  if(fehler.length)throw Error('Geräte kompakt weicht ab · '+fehler.slice(0,10).join(' · ')+(fehler.length>10?' · …':''))
  return {knoten:la.length,netze,punkte}
}

// Für die Webfassung: die kleinere Fassung nach gzip (mit oder ohne meshopt),
// geprüft. Ist keine kleiner als das Original, bleibt das Original.
export async function geraetFuerApp(original,name){
  const {gzipSync}=await import('node:zlib')
  const gz=b=>gzipSync(b,{level:9}).length
  const mit=await kompaktieren(original),ohne=await kompaktieren(original,{meshopt:false})
  const [wahl,art]=gz(mit.glb)<=gz(ohne.glb)?[mit,'meshopt']:[ohne,'ohne meshopt']
  if(gz(wahl.glb)>=gz(original))return {glb:original,art:'original',vorher_kb:Math.round(gz(original)/1e3),nachher_kb:Math.round(gz(original)/1e3)}
  const p=await kompaktPruefen(original,wahl.glb,name)
  return {glb:wahl.glb,art,vorher_kb:Math.round(gz(original)/1e3),nachher_kb:Math.round(gz(wahl.glb)/1e3),...p,uv_entfernt:wahl.bericht.uv_entfernt,doppelt_kb:Math.round(wahl.bericht.doppelt/1e3)}
}
