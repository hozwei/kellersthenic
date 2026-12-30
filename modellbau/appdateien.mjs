// Dateien der App (Fassung 2, Webfassung): Figur als GLB-Hülle plus kompakte
// Hautdatei und Gewichte, Übungsdatei geteilt in Bewegung und Formen.
// Format: Uebungsformat.md, „Fassung 2 für die App“.
// Wird von webfassung.mjs benutzt; prüft jede Datei sofort gegen die Quelle.
// Anlass: Handy mit mäßigem Empfang.
import {datei,ebenen16} from './uebungsexport.mjs'
import {dateiLesen,hautLesen,bindungLesen,normalenBerechnen,UEBUNG_VERSION} from './uebungsdatei.mjs'

const RASTER=2e-5,NORMALEN=255
const zig=v=>(v<<1)^(v>>31)
const TYP={5126:Float32Array,5123:Uint16Array,5125:Uint32Array,5121:Uint8Array}
const ANZ={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}

function glbLesen(buf){
  const b=Buffer.from(buf)
  if(b.toString('latin1',0,4)!=='glTF')throw Error('Keine GLB')
  const jl=b.readUInt32LE(12),json=JSON.parse(b.toString('utf8',20,20+jl))
  const bl=b.readUInt32LE(20+jl),bin=Buffer.from(b.subarray(28+jl,28+jl+bl))
  return {json,bin}
}
function glbSchreiben(json,bin){
  let j=Buffer.from(JSON.stringify(json));const pj=(4-j.length%4)%4;j=Buffer.concat([j,Buffer.alloc(pj,0x20)])
  const pb=(4-bin.length%4)%4,bb=Buffer.concat([bin,Buffer.alloc(pb)])
  const kopf=Buffer.alloc(12);kopf.write('glTF',0,'latin1');kopf.writeUInt32LE(2,4);kopf.writeUInt32LE(12+8+j.length+8+bb.length,8)
  const c=(typ,d)=>{const h=Buffer.alloc(8);h.writeUInt32LE(d.length,0);h.write(typ,4,'latin1');return Buffer.concat([h,d])}
  return Buffer.concat([kopf,c('JSON',j),c('BIN\0',bb)])
}
function zugriff(json,bin,a){
  const A=json.accessors[a],v=json.bufferViews[A.bufferView]
  if(v.byteStride&&v.byteStride!==ANZ[A.type]*TYP[A.componentType].BYTES_PER_ELEMENT)throw Error('Verschachtelte Puffer werden nicht unterstützt')
  const T=TYP[A.componentType],o=(v.byteOffset||0)+(A.byteOffset||0)
  return {werte:new T(bin.buffer.slice(bin.byteOffset+o,bin.byteOffset+o+A.count*ANZ[A.type]*T.BYTES_PER_ELEMENT)),ansicht:A.bufferView,anzahl:A.count}
}

// Figur-GLB → {huelle, haut, gewichte} (alles unkomprimiert; gzip macht webfassung.mjs).
export function figurTeilen(glb,figur,basis){
  const {json,bin}=glbLesen(glb)
  const knoten=json.nodes.find(k=>k.name==='Koerper')
  if(!knoten||knoten.mesh==null||knoten.skin==null)throw Error('Figur ohne Koerper')
  const prim=json.meshes[knoten.mesh].primitives
  if(prim.length!==1)throw Error('Koerper mit mehreren Teilen')
  const p=prim[0],at=p.attributes
  const teil={lage:zugriff(json,bin,at.POSITION),normalen:zugriff(json,bin,at.NORMAL),farben:zugriff(json,bin,at.COLOR_0),
    gelenke:zugriff(json,bin,at.JOINTS_0),gewichte:zugriff(json,bin,at.WEIGHTS_0),dreiecke:zugriff(json,bin,p.indices)}
  if(teil.dreiecke.werte instanceof Uint32Array||teil.lage.werte.constructor!==Float32Array||teil.farben.werte.constructor!==Float32Array)throw Error('Unerwartete Datentypen in Koerper')
  const n=teil.lage.anzahl,d=teil.dreiecke.anzahl
  // Andere Netze dürfen diese Puffer nicht mitbenutzen.
  const eigene=new Set(Object.values(teil).map(t=>t.ansicht))
  json.meshes.forEach((m,i)=>{if(i!==knoten.mesh)for(const q of m.primitives)for(const a of [...Object.values(q.attributes),q.indices])if(a!=null&&eigene.has(json.accessors[a].bufferView))throw Error('Puffer von Koerper geteilt')})
  // Haut
  // Lage im Raster, Differenz zum vorigen Punkt. Normalen als Rest gegen die
  // aus gerundeter Lage und Dreiecken berechneten Normalen (wie im Browser).
  const L=new Uint8Array(9*n),N=new Uint16Array(3*n),gerundet=new Float32Array(3*n)
  for(let c=0;c<3;c++){
    let q=0
    for(let i=0;i<n;i++){
      const x=Math.round(teil.lage.werte[3*i+c]/RASTER),u=zig(x-q)>>>0;q=x
      if(u>=1<<24)throw Error('Lage außerhalb des Rasters')
      const k=c*n+i;L[k]=u&255;L[3*n+k]=(u>>8)&255;L[6*n+k]=u>>16
      gerundet[3*i+c]=x*RASTER
    }
  }
  const berechnet=normalenBerechnen(gerundet,new Uint16Array(teil.dreiecke.werte))
  for(let c=0;c<3;c++)for(let i=0;i<n;i++){
    const y=Math.round((teil.normalen.werte[3*i+c]-berechnet[3*i+c])*NORMALEN)
    if(Math.abs(y)>32767)throw Error('Normalenrest zu groß')
    N[c*n+i]=zig(y)&0xffff
  }
  const palette=[],farbIndex=new Uint8Array(n),schluessel=new Map()
  for(let i=0;i<n;i++){
    const f=Array.from(teil.farben.werte.subarray(3*i,3*i+3)),s=f.join()
    if(!schluessel.has(s)){schluessel.set(s,palette.length);palette.push(f)}
    if(palette.length>256)throw Error('Mehr als 256 Hautfarben')
    farbIndex[i]=schluessel.get(s)
  }
  const D=new Uint16Array(d)
  for(let i=0,q=0;i<d;i++){const x=teil.dreiecke.werte[i];D[i]=zig(x-q)&0xffff;q=x}
  const haut=datei('BTH1',{format:'boulder-haut',version:UEBUNG_VERSION,figur,netz:'Koerper',punkte:n,indizes:d,raster:RASTER,normalen:NORMALEN,normalen_basis:'computeVertexNormals',palette,basis},
    [['lage',L],['normalen',ebenen16(N)],['farben',farbIndex],['dreiecke',ebenen16(D)]])
  // Gewichte der Grundfigur (für „Körper“ und die Vergleichsfigur), Format der Bindung.
  const si=teil.gelenke.werte,sw=teil.gewichte.werte
  if(si.constructor===Float32Array||sw.constructor!==Float32Array)throw Error('Unerwartete Gewichte')
  const idx=new Uint8Array(4*n),w=Array.from({length:4},()=>new Uint16Array(n))
  for(let i=0;i<4*n;i++){if(si[i]>255)throw Error('Mehr als 256 Knochen');idx[(i%4)*n+(i>>2)]=si[i]}
  for(let i=0;i<n;i++){
    const roh=[0,1,2,3].map(c=>sw[4*i+c]),s=roh.reduce((a,b)=>a+b,0)
    if(Math.abs(s-1)>1e-3)throw Error('Gewichte nicht normiert bei Punkt '+i)
    const q=roh.map(x=>Math.round(x/s*65535)),k=q.indexOf(Math.max(...q));q[k]+=65535-q.reduce((a,b)=>a+b,0)
    q.forEach((x,c)=>w[c][i]=x)
  }
  const knochen=json.skins[knoten.skin].joints.length
  const gewichte=datei('BTB1',{format:'boulder-bindung',version:UEBUNG_VERSION,figur,punkte:n,knochen,basis,ebenen:3},
    [['index',idx],['gewichte',Buffer.concat(w.slice(0,3).map(ebenen16))]])
  // Die Hülle trägt die unveränderten Positionen. Farbe, Normalen und Bindung
  // der Haut werden beim Laden ergänzt. Das bisherige Hautformat bleibt lesbar.
  const leer=Buffer.from(bin)
  for(const a of eigene){
    if(a===teil.lage.ansicht)continue
    const v=json.bufferViews[a];leer.fill(0,v.byteOffset||0,(v.byteOffset||0)+v.byteLength)
  }
  const kontrollpunkte=zugriff(json,leer,at.POSITION).werte
  if(kontrollpunkte.some((x,i)=>!Object.is(x,teil.lage.werte[i])))throw Error('Punktlage der Grundfigur verändert')
  let rf=0
  json.meshes.forEach((m,i)=>{if(i===knoten.mesh)return;for(const q of m.primitives)for(const [name,raster] of [['POSITION',RASTER],['NORMAL',1/NORMALEN]]){
    const a=q.attributes[name];if(a==null)continue
    const A=json.accessors[a],v=json.bufferViews[A.bufferView]
    if(A.componentType!==5126||v.byteStride&&v.byteStride!==4*ANZ[A.type])throw Error('Unerwartetes Netz')
    const f=new Float32Array(leer.buffer,leer.byteOffset+(v.byteOffset||0)+(A.byteOffset||0),A.count*ANZ[A.type])
    for(let k=0;k<f.length;k++){const r=name==='POSITION'?f[k]:Math.fround(Math.round(f[k]/raster)*raster);rf=Math.max(rf,name==='POSITION'?Math.abs(r-f[k]):0);f[k]=r}
    if(name==='POSITION'){
      for(let c=0;c<3;c++){let lo=Infinity,hi=-Infinity;for(let k=c;k<f.length;k+=3){lo=Math.min(lo,f[k]);hi=Math.max(hi,f[k])};A.min[c]=lo;A.max[c]=hi}
    }
  }})
  json.asset.extras={...(json.asset.extras||{}),app:'Originalpositionen, weitere Daten in der Hautdatei',lageImModell:true}
  const huelle=glbSchreiben(json,leer)
  // Gegenprobe
  const h=hautLesen(haut)
  let lf=0,nf=0
  for(let i=0;i<3*n;i++){lf=Math.max(lf,Math.abs(h.lage[i]-teil.lage.werte[i]));nf=Math.max(nf,Math.abs(h.normalen[i]-teil.normalen.werte[i]))}
  for(let i=0;i<3*n;i++)if(h.farben[i]!==teil.farben.werte[i])throw Error('Farbe weicht ab')
  for(let i=0;i<d;i++)if(h.index[i]!==teil.dreiecke.werte[i])throw Error('Dreieck weicht ab')
  const b=bindungLesen(gewichte);let wf=0
  for(let i=0;i<4*n;i++){if(b.skinIndex[i]!==si[i])throw Error('Gelenk weicht ab');wf=Math.max(wf,Math.abs(b.skinWeight[i]-sw[i]))}
  if(lf>.51*RASTER||nf>.51/NORMALEN||wf>5e-5)throw Error('Haut weicht zu stark ab')
  return {huelle,haut,gewichte,abweichung:{lage_mm:+(lf*1e3).toFixed(4),netze_mm:+(rf*1e3).toFixed(4),normale:+nf.toFixed(5),gewicht:+wf.toExponential(1)}}
}

// Übungsdatei → {bewegung, formen}. Die Bewegung ist dieselbe Datei mit leeren
// Formabschnitten, die Formdatei (BTUF) trägt nur punkte, formen, normalen und,
// wenn vorhanden, die Feinkorrektur dünner Dreiecke (x_punkte, x_formen).
const FORMFELDER=['punkte','formen','normalen','x_punkte','x_formen']
export function uebungTeilen(inhalt){
  const {kopf,teile}=dateiLesen(inhalt)
  const k={...kopf},FORMTEILE=FORMFELDER.filter(n=>teile[n]);delete k.abschnitte
  const bewegung=datei('BTU1',k,kopf.abschnitte.map(([name])=>[name,FORMTEILE.includes(name)?new Uint8Array(0):teile[name]]))
  const formen=datei('BTUF',{format:'boulder-formen',version:UEBUNG_VERSION,id:kopf.id,figur:kopf.figur},FORMTEILE.map(n=>[n,teile[n]]))
  // Gegenprobe: beide Teile ergeben wieder genau die Abschnitte der Übungsdatei.
  const a=dateiLesen(bewegung),f=dateiLesen(formen,'formen')
  for(const [name] of kopf.abschnitte){
    const t=FORMTEILE.includes(name)?f.teile[name]:a.teile[name]
    if(Buffer.compare(Buffer.from(t),Buffer.from(teile[name])))throw Error('Teilung weicht ab · '+name)
  }
  return {bewegung,formen,kopf}
}

// Bindung der Übungen für die App: dasselbe ohne die vierte Gewichtsebene
// (sie ist der Rest zu 65.535). Prüft, dass genau dieselben Werte herauskommen.
export function bindungKuerzen(inhalt){
  const {kopf,teile}=dateiLesen(inhalt,'bindung')
  if(kopf.ebenen)return Buffer.from(inhalt)
  const n=kopf.punkte,k={...kopf,ebenen:3};delete k.abschnitte
  const neu=datei('BTB1',k,[['index',teile.index],['gewichte',teile.gewichte.subarray(0,6*n)]])
  const a=bindungLesen(inhalt),b=bindungLesen(neu)
  for(let i=0;i<4*n;i++)if(a.skinIndex[i]!==b.skinIndex[i]||a.skinWeight[i]!==b.skinWeight[i])throw Error('Gekürzte Bindung weicht ab')
  return neu
}
