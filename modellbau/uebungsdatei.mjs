import {wandBauen} from './wand.mjs'
import {vorfussStellen} from './vorfuss.mjs'
import {blicksignal} from './blicksignal.mjs'
import {ballensohlen} from './sohlenbogen.mjs'
// Übungsdatei (Fassung 1): kompakte Übungsszene aus Grundfigur, Bindung,
// Geräten, Bewegung und Korrekturformen wiederherstellen. Läuft im Browser
// (über technik.js) und in Node. Format: Uebungsformat.md
//. Erwartet bereits entpackte Daten.
import {Mesh,BufferAttribute,BufferGeometry,AnimationClip,Group,Object3D,NumberKeyframeTrack,QuaternionKeyframeTrack,VectorKeyframeTrack} from 'three'

const KENNUNG={uebung:'BTU1',bindung:'BTB1',formen:'BTUF',haut:'BTH1',latzugkoerper:'BTK1',flaechen:'BTM1'}
const DATEIART={uebung:'Übungsdatei',bindung:'Bindungsdatei',formen:'Formdatei',haut:'Hautdatei',latzugkoerper:'Latzugkörper',flaechen:'Muskelflächen'}
export const UEBUNG_VERSION=1

// Kopf und Abschnitte einer Übungs- oder Bindungsdatei lesen.
export function dateiLesen(buffer,art='uebung'){
  const bytes=buffer instanceof Uint8Array?buffer:new Uint8Array(buffer)
  if(new TextDecoder().decode(bytes.subarray(0,4))!==KENNUNG[art])throw Error('Keine '+DATEIART[art])
  const daten=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  const laenge=daten.getUint32(4,true)
  if(laenge>1<<20||8+laenge>bytes.length)throw Error('Kopf der Datei beschädigt')
  const kopf=JSON.parse(new TextDecoder().decode(bytes.subarray(8,8+laenge)))
  if(kopf.version!==UEBUNG_VERSION)throw Error('Fassung '+kopf.version+' wird nicht unterstützt')
  let p=(8+laenge+3)&~3
  const teile={}
  for(const [name,n] of kopf.abschnitte){
    if(!Number.isSafeInteger(n)||n<0||p+n>bytes.length)throw Error('Abschnitt '+name+' beschädigt')
    teile[name]=bytes.subarray(p,p+n)
    p=(p+n+3)&~3
  }
  if(p<bytes.length-3)throw Error('Unerwartete Daten am Ende')
  return {kopf,teile}
}

const unzig=u=>(u>>>1)^-(u&1)
// n Werte uint16 aus zwei Byteebenen (erst niedrig, dann hoch).
function ebenen16(b,n){
  if(b.length!==2*n)throw Error('Falsche Länge')
  const o=new Uint16Array(n)
  for(let i=0;i<n;i++)o[i]=b[i]|(b[n+i]<<8)
  return o
}
const f32=b=>new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength))

// Hautbindung: skinIndex (4 Ebenen uint8) und skinWeight (4 × 2 Ebenen uint16).
export function bindungLesen(buffer){
  const {kopf,teile}=dateiLesen(buffer,'bindung')
  // App (Fassung 2): ebenen=3, das vierte Gewicht ist der Rest zu 65.535.
  const n=kopf.punkte,idx=teile.index,gew=teile.gewichte,E=kopf.ebenen||4
  if(idx.length!==4*n||gew.length!==2*E*n||E<3||E>4)throw Error('Bindung beschädigt')
  const skinIndex=new Uint16Array(4*n),skinWeight=new Float32Array(4*n),rest=new Int32Array(n).fill(65535)
  for(let c=0;c<4;c++){
    const w=c<E?ebenen16(gew.subarray(2*n*c,2*n*(c+1)),n):rest
    for(let i=0;i<n;i++){
      skinIndex[4*i+c]=idx[n*c+i]
      skinWeight[4*i+c]=w[i]/65535
      rest[i]-=w[i]
    }
  }
  if(E===3&&rest.some(r=>r<0))throw Error('Bindung beschädigt')
  return {kopf,skinIndex,skinWeight}
}

// figur: frisch eingelesene Grundfigur ({scene}), bindung: entpackte
// Bindungsdatei, geraete: Map Dateiname → frisch eingelesene Geräteszene.
export function uebungAufbauen(buffer,{figur,bindung,geraete,latzugkoerper}){
  const {kopf,teile}=dateiLesen(buffer)
  const szene=figur.scene
  if(kopf.blicksignal===1)szene.add(blicksignal(kopf.figur==='weiblich'))
  const haut=szene.getObjectByName(kopf.formen.netz)
  if(!haut?.isSkinnedMesh)throw Error('Grundfigur ohne Haut')
  if(kopf.abrollsohle===1)ballensohlen(haut)
  if(kopf.vorfuss)vorfussStellen(haut,kopf.figur==='weiblich',kopf.vorfuss)
  if(kopf.wand)szene.add(wandBauen(kopf.wand))
  const knochen=haut.skeleton.bones
  if(knochen.length!==kopf.knochen)throw Error('Skelett passt nicht zur Übung')
  if(kopf.koerper){
    // Latzug (Fassung 2): eigener Körper aus Latzugkörper und Griffteil.
    if(!latzugkoerper)throw Error('Latzugkörper fehlt')
    koerperSetzen(haut,latzugkoerper,kopf,teile)
  }else{
    // Bindung
    const g=haut.geometry,n=g.attributes.position.count
    const b=bindungLesen(bindung)
    if(b.kopf.punkte!==n||b.kopf.knochen!==knochen.length)throw Error('Bindung passt nicht zur Figur')
    g.setAttribute('skinIndex',new BufferAttribute(b.skinIndex,4))
    g.setAttribute('skinWeight',new BufferAttribute(b.skinWeight,4))
  }
  // Ruhelage aller Knochen
  const ruhe=f32(teile.ruhe)
  if(ruhe.length!==10*knochen.length)throw Error('Ruhelage beschädigt')
  knochen.forEach((k,i)=>{
    k.position.fromArray(ruhe,10*i)
    k.quaternion.fromArray(ruhe,10*i+3)
    k.scale.fromArray(ruhe,10*i+7)
  })
  for(const {knoten,mesh,name} of kopf.namen||[]){
    const ziel=szene.getObjectByName(knoten)?.children.filter(o=>o.isMesh)[mesh]
    if(!ziel)throw Error('Netz für '+name+' fehlt')
    ziel.name=name
  }
  // Korrekturformen: in der Übungsdatei oder getrennt (App, Fassung 2:
  // Bewegung zuerst, Formen laufen nach, siehe formenEinsetzen).
  const getrennt=!teile.punkte.length&&kopf.formen.anzahl>0
  if(!getrennt)formenSetzen(haut,kopf,teile)
  // Zusätzliche Knoten an der Figur (Latzug: Handkontakt an den Handgelenken)
  for(const k of kopf.figurknoten||[])knotenAnlegen(szene,k)
  // Geräte: unveränderte Teile unter einer Hülle mit dem Gerätenamen
  for(const g of kopf.geraete||[]){
    const {datei,huelle,teile:liste}=g
    const quelle=geraete.get(datei)?.scene
    if(!quelle)throw Error('Gerät fehlt · '+datei)
    if(g.wurzel){geraetAnpassen(szene,quelle,g);continue}
    const gruppe=new Group()
    gruppe.name=huelle
    for(const [vorlage,name] of liste){
      const teil=quelle.getObjectByName(vorlage)
      if(!teil)throw Error('Geräteteil fehlt · '+vorlage)
      teil.removeFromParent()
      teil.name=name
      gruppe.add(teil)
    }
    szene.add(gruppe)
  }
  // Weiche Geräteteile (Band, Ringgurt): eigenes Netz mit Formen über die Zeit, Material vom Netz des Geräts
  const einordnen=geraetMitGurt.has(kopf.id)
  const weichspuren=(kopf.weich||[]).map((w,i)=>weichSetzen(szene,geraete.get(w.datei)?.scene,w,k=>teile['w'+i+'_'+k],einordnen?kopf.geraete.find(g=>g.datei===w.datei):null))
  // Bewegung: 60 Hz, int16, Differenzen über die Zeit
  const {name,dauer,rate,proben:N,spuren,gewichte}=kopf.clip
  const zeiten=Float32Array.from({length:N},(_,i)=>i===N-1?dauer:i/rate)
  const gesamt=spuren.reduce((s,[,gr])=>s+gr*N,0)
  // fein=2 (Latzug, Fassung 2): zweite Differenz, 3 Byteebenen, ohne Überlauf.
  const fein=kopf.clip.fein===2
  const werte=fein?ebenen(teile.bewegung,gesamt,3):ebenen16(teile.bewegung,gesamt)
  const tracks=[]
  let k=0
  for(const [spur,gr,skala] of spuren){
    const v=new Float32Array(gr*N)
    for(let c=0;c<gr;c++){
      let q=0,d=0
      for(let i=0;i<N;i++,k++){
        if(fein){d+=unzig(werte[k]);q+=d}
        else q=(q+unzig(werte[k]))<<16>>16
        v[i*gr+c]=q/skala
      }
    }
    if(spur.endsWith('.quaternion')){
      for(let i=0;i<N;i++){
        const l=Math.hypot(v[4*i],v[4*i+1],v[4*i+2],v[4*i+3])
        for(let c=0;c<4;c++)v[4*i+c]/=l
      }
      tracks.push(new QuaternionKeyframeTrack(spur,zeiten,v))
    }else tracks.push(new VectorKeyframeTrack(spur,zeiten,v))
  }
  // Formgewichte mit eigenen Zeitpunkten
  const gewichtsspur=formgewichte(kopf,teile)
  if(!getrennt)tracks.push(gewichtsspur)
  tracks.push(...weichspuren)
  const clip=new AnimationClip(name,dauer,tracks)
  ruhezustand(szene,tracks)
  // Getrennte Formen: Haut und Gewichtsspur nachträglich einsetzen. Danach
  // muss der Viewer die Aktion neu anlegen (neue Spur im Clip).
  const formenEinsetzen=getrennt?buffer=>{
    const f=dateiLesen(buffer,'formen')
    if(f.kopf.id!==kopf.id||f.kopf.figur!==kopf.figur)throw Error('Formdatei passt nicht zur Übung')
    formenSetzen(haut,kopf,f.teile)
    clip.tracks.push(gewichtsspur)
    ruhezustand(szene,[gewichtsspur])
  }:null
  return {scene:szene,animations:[clip],kopf,formenEinsetzen}
}

// Weiches Netz: Punkte der ersten Form ganz (float32), jede weitere als Differenz zur vorigen (int16 im Raster).
// Normalen werden hier gerechnet. Die Gewichte blenden linear zwischen zwei Formen, Zeitpunkte in kopf.weich[].zeiten.
// Die flexiblen Teile teilen die unveränderte Gerätebasis mit ihren Anschlüssen.
const geraetMitGurt=new Set(["g3p1_327","g3p1_328","g3p1_330","g3p1_335","g3p1_336","g3p1_337","g3p1_339","g3p1_341","g3p1_342","g3p1_346","g3p1_347","g3p1_353","g3p1_354","g3p1_361","g3p1_364","g3p1_431","g3p1_432","p2_mac_862","p2_mac_864","p2_mac_866","p2_mac_867","p2_mac_869","p2_mac_872","p2_mac_875","p2_mac_877","p2_mac_882","p2_mac_884","p2_mac_885","p2_mac_886","p2_mac_887","p2_mac_888","p2_mac_889","p2_mac_890","p2_mac_891","p2_mac_895","p2_mac_897","p2_mac_905","p2_mac_907","p2_mac_908","p2_mac_909","p2_mac_911","p2_mac_934","p2_mac_950","p2_mac_953","p2_mac_954","p2_mac_974","p2_mac_976","p2_mac_985"])
function weichSetzen(szene,quelle,w,teil,geraet){
  const netz=quelle?.getObjectByName(w.netz)
  if(!netz?.isMesh)throw Error('Netz für weiches Teil fehlt · '+w.netz)
  const n=w.punkte,F=w.formen,lage=f32(teil('lage')),d=ebenen16(teil('formen'),3*n*(F-1))
  if(lage.length!==3*n)throw Error('Weiches Teil beschädigt')
  const ix=teil('index'),index=w.index===4?new Uint32Array(ix.buffer.slice(ix.byteOffset,ix.byteOffset+ix.byteLength)):ebenen16(ix,ix.length/2)
  const g=new BufferGeometry();g.setAttribute('position',new BufferAttribute(lage,3));g.setIndex(new BufferAttribute(index,1));g.computeVertexNormals()
  for(const [name,gr] of w.felder||[])g.setAttribute(name,new BufferAttribute(f32(teil(name)),gr))
  const nb=g.attributes.normal.array,P=[new BufferAttribute(new Float32Array(3*n),3)],N=[new BufferAttribute(new Float32Array(3*n),3)],q=new Int32Array(3*n)
  for(let f=1;f<F;f++){
    const p=new Float32Array(3*n),h=new BufferGeometry(),z=new Float32Array(3*n)
    for(let i=0;i<3*n;i++){q[i]+=unzig(d[(f-1)*3*n+i]);p[i]=q[i]*w.raster;z[i]=lage[i]+p[i]}
    h.setAttribute('position',new BufferAttribute(z,3));h.setIndex(g.index);h.computeVertexNormals()
    const m=h.attributes.normal.array;for(let i=0;i<3*n;i++)m[i]-=nb[i]
    P.push(new BufferAttribute(p,3));N.push(new BufferAttribute(m,3))
  }
  g.morphAttributes.position=P;g.morphAttributes.normal=N;g.morphTargetsRelative=true
  const mesh=new Mesh(g,netz.material);mesh.name=w.name;mesh.frustumCulled=false;mesh.castShadow=netz.castShadow;mesh.receiveShadow=netz.receiveShadow;mesh.updateMorphTargets()
  const huelle=new Group();huelle.name=w.name+'_huelle';huelle.add(mesh)
  if(geraet){
    const gruppe=szene.getObjectByName(geraet.huelle),kennung=netz.userData.bauteil
    if(!gruppe||gruppe.parent!==szene||!kennung?.startsWith(geraet.huelle+'/'))throw Error('Anschluss fehlt · '+w.netz)
    gruppe.updateMatrix()
    if(!gruppe.matrix.equals(huelle.matrix))throw Error('Versetzte Gerätebasis · '+w.netz)
    mesh.userData.bauteil=kennung
    gruppe.add(huelle)
  }else szene.add(huelle)
  const zeiten=Float32Array.from(w.zeiten.map(z=>z[0])),werte=new Float32Array(zeiten.length*F);w.zeiten.forEach(([,f],i)=>{werte[i*F+f]=1})
  return new NumberKeyframeTrack(w.name+'.morphTargetInfluences',zeiten,werte)
}

function formgewichte(kopf,teile){
  const {gewichte}=kopf.clip,F=kopf.formen.anzahl
  const K=gewichte.zeiten,gz=f32(teile.gewichtszeiten)
  if(gz.length!==K)throw Error('Gewichtszeiten beschädigt')
  const gw=ebenen16(teile.gewichte,F*K),w=new Float32Array(F*K)
  for(let f=0;f<F;f++){
    let q=0
    for(let i=0;i<K;i++){
      q=(q+unzig(gw[f*K+i]))&0xffff
      w[i*F+f]=q/65535
    }
  }
  return new NumberKeyframeTrack(gewichte.spur,gz,w)
}

// Ruhezustand wie in der Szenen-GLB: jede bewegte Größe auf ihren ersten Wert.
function ruhezustand(szene,tracks){
  for(const t of tracks){
    const punkt=t.name.lastIndexOf('.'),ziel=szene.getObjectByName(t.name.slice(0,punkt)),art=t.name.slice(punkt+1)
    if(!ziel)throw Error('Spur ohne Ziel · '+t.name)
    if(art==='morphTargetInfluences')ziel.morphTargetInfluences.forEach((_,i,a)=>a[i]=t.values[i])
    else ziel[art].fromArray(t.values,0)
  }
  szene.updateMatrixWorld(true)
}

function formenSetzen(haut,kopf,teile){
  const g=haut.geometry,n=g.attributes.position.count
  const {anzahl:F,punkte:m,raster,normalen:nr}=kopf.formen
  const pk=teile.punkte
  if(pk.length!==3*m)throw Error('Punktliste beschädigt')
  const idx=new Uint32Array(m)
  for(let j=0,v=0;j<m;j++){
    v+=pk[j]|(pk[m+j]<<8)|(pk[2*m+j]<<16)
    if(v>=n)throw Error('Punktnummer außerhalb')
    idx[j]=v
  }
  const L=3*m,pos=ebenen16(teile.formen,F*L),nor=teile.normalen
  if(nor.length!==F*L)throw Error('Normalen beschädigt')
  const qp=new Int16Array(L),qn=new Int8Array(L)
  const formenP=[],formenN=[]
  for(let f=0;f<F;f++){
    const ap=new Float32Array(3*n),an=new Float32Array(3*n)
    for(let c=0;c<3;c++)for(let j=0;j<m;j++){
      const x=c*m+j,k=f*L+x
      qp[x]=qp[x]+unzig(pos[k])
      qn[x]=qn[x]+unzig(nor[k])
      ap[3*idx[j]+c]=qp[x]*raster
      an[3*idx[j]+c]=qn[x]/nr
    }
    formenP.push(new BufferAttribute(ap,3))
    formenN.push(new BufferAttribute(an,3))
  }
  // Latzug: Feinkorrektur an den Punkten dünner Dreiecke (kopf.formen.fein).
  const X=kopf.formen.exakt||0
  if(X){
    const xp=punkteLesen(teile.x_punkte,X,n),r=ebenen16(teile.x_formen,3*F*X)
    for(let f=0;f<F;f++){
      const ap=formenP[f].array
      for(let c=0;c<3;c++)for(let j=0;j<X;j++){
        const i=3*xp[j]+c
        ap[i]=Math.round(ap[i]/raster)*raster+unzig(r[(f*3+c)*X+j])*kopf.formen.fein
      }
    }
  }
  g.morphAttributes.position=formenP
  g.morphAttributes.normal=formenN
  g.morphTargetsRelative=true
  haut.updateMorphTargets()
  haut.userData.targetNames=Array.from({length:F},(_,i)=>String(i))
}


// Hautdatei der App (BTH1): Lage, Normalen, Farben und Dreiecke des Netzes
// Koerper in kompakter Form. Die Figur-GLB der App trägt an diesen Stellen
// nur Nullen (gzip packt sie fast ganz weg). Format: Uebungsformat.md,
// „Fassung 2 für die App“.
export function hautLesen(buffer){
  const {kopf,teile}=dateiLesen(buffer,'haut')
  const n=kopf.punkte,d=kopf.indizes
  if(teile.lage.length!==9*n||teile.normalen.length!==6*n||teile.farben.length!==n||teile.dreiecke.length!==2*d)throw Error('Hautdatei beschädigt')
  const lage=new Float32Array(3*n),normalen=new Float32Array(3*n),farben=new Float32Array(3*n)
  const L=teile.lage,N=ebenen16(teile.normalen,3*n)
  for(let c=0;c<3;c++){
    let q=0
    for(let i=0;i<n;i++){
      const k=c*n+i,u=L[k]|(L[3*n+k]<<8)|(L[6*n+k]<<16)
      q+=unzig(u)
      lage[3*i+c]=q*kopf.raster
    }
  }
  const pal=kopf.palette
  for(let i=0;i<n;i++){
    const p=pal[teile.farben[i]]
    if(!p)throw Error('Farbe außerhalb der Palette')
    farben[3*i]=p[0];farben[3*i+1]=p[1];farben[3*i+2]=p[2]
  }
  const D=ebenen16(teile.dreiecke,d),index=new Uint16Array(d)
  for(let i=0,q=0;i<d;i++){q=(q+unzig(D[i]))&0xffff;if(q>=n)throw Error('Dreieck außerhalb');index[i]=q}
  // Normalen: berechnete Flächennormalen plus gespeicherter Rest (normalen = Teiler).
  const basis=normalenBerechnen(lage,index)
  for(let c=0;c<3;c++)for(let i=0;i<n;i++)normalen[3*i+c]=basis[3*i+c]+unzig(N[c*n+i])/kopf.normalen
  return {kopf,lage,normalen,farben,index}
}
// Dieselbe Rechnung im Exporter und im Browser (three.js computeVertexNormals).
export function normalenBerechnen(lage,index){
  const g=new BufferGeometry()
  g.setAttribute('position',new BufferAttribute(lage,3))
  g.setIndex(new BufferAttribute(index,1))
  g.computeVertexNormals()
  return g.attributes.normal.array
}

// Haut (aus hautLesen) und Bindung in die frisch eingelesene Figur-GLB der
// App einsetzen. bindung: entpackte Bindungsdatei (Übung) oder die Gewichte
// der Grundfigur (Körper, Vergleichsfigur), beides im Format BTB1.
export function hautEinsetzen(figur,haut,bindung){
  const netz=figur.scene.getObjectByName(haut.kopf.netz)
  if(!netz?.isSkinnedMesh)throw Error('Figur ohne Haut')
  const g=netz.geometry,n=haut.kopf.punkte
  if(g.attributes.position.count!==n||g.index.count!==haut.index.length)throw Error('Hautdatei passt nicht zur Figur')
  const b=bindungLesen(bindung)
  if(b.kopf.punkte!==n||b.kopf.knochen!==netz.skeleton.bones.length)throw Error('Bindung passt nicht zur Figur')
  // Kopien: dieselbe Hautdatei dient mehreren Szenen.
  g.setAttribute('position',new BufferAttribute(haut.lage.slice(),3))
  g.setAttribute('normal',new BufferAttribute(haut.normalen.slice(),3))
  g.setAttribute('color',new BufferAttribute(haut.farben.slice(),3))
  g.setIndex(new BufferAttribute(haut.index.slice(),1))
  g.setAttribute('skinIndex',new BufferAttribute(b.skinIndex,4))
  g.setAttribute('skinWeight',new BufferAttribute(b.skinWeight,4))
  g.computeBoundingBox()
  g.computeBoundingSphere()
  return figur
}

// Latzug (Fassung 2, App): ganzes Gerät aus der Geräte-GLB mit einer Liste von
// Änderungen (Uebungsformat.md, „Latzug in der App“). Schlüssel sind die Namen
// in der Geräte-GLB; umbenannt wird zuletzt.
function geraetAnpassen(szene,quelle,{wurzel,entfernen=[],lage={},daten={},neu=[],namen={}}){
  const w=quelle.getObjectByName(wurzel)
  if(!w)throw Error('Gerät ohne '+wurzel)
  w.removeFromParent()
  const teil=name=>{const o=name===wurzel?w:w.getObjectByName(name);if(!o)throw Error('Geräteteil fehlt · '+name);return o}
  const ziele=Object.keys({...lage,...daten,...namen}).map(n=>[n,teil(n)])
  const eltern=neu.map(k=>teil(k.eltern))
  for(const n of entfernen)teil(n).removeFromParent()
  const o=new Map(ziele)
  for(const [n,l] of Object.entries(lage)){const x=o.get(n);x.position.fromArray(l,0);x.quaternion.fromArray(l,3);x.scale.fromArray(l,7)}
  for(const [n,d] of Object.entries(daten))o.get(n).userData=JSON.parse(JSON.stringify(d))
  neu.forEach((k,i)=>knotenAnlegen(null,k,eltern[i]))
  for(const [n,name] of Object.entries(namen))o.get(n).name=name
  szene.add(w)
}
function knotenAnlegen(szene,{name,eltern,lage,daten},ziel=szene.getObjectByName(eltern)){
  if(!ziel)throw Error('Knoten '+name+' ohne '+eltern)
  const k=new Object3D()
  k.name=name
  k.position.fromArray(lage,0);k.quaternion.fromArray(lage,3);k.scale.fromArray(lage,7)
  if(daten)k.userData=JSON.parse(JSON.stringify(daten))
  ziel.add(k)
}

// Latzugkörper (BTK1): Körper des mittleren Griffs mit Muskelflächen. Je
// Figur einmal geladen; die Griffe tragen nur ihren Unterschied (Griffteil
// in der Übungsdatei, Abschnitte k_*). Format: Uebungsformat.md.
function punkteLesen(b,m,n){
  const pk=ebenen(b,m,3),P=new Uint32Array(m)
  for(let j=0,v=0;j<m;j++){v+=pk[j];if(v>=n)throw Error('Punktnummer außerhalb');P[j]=v}
  return P
}
function ebenen(b,n,e){
  if(b.length!==e*n)throw Error('Falsche Länge')
  const o=new Uint32Array(n)
  for(let k=0;k<e;k++)for(let i=0;i<n;i++)o[i]|=b[k*n+i]<<(8*k)
  return o
}
export function latzugKoerperLesen(buffer){
  const {kopf,teile}=dateiLesen(buffer,'latzugkoerper')
  const n=kopf.punkte,d=kopf.indizes
  const lageQ=new Int32Array(3*n),lage=new Float32Array(3*n)
  const L=ebenen(teile.lage,3*n,3)
  for(let c=0;c<3;c++){let q=0;for(let i=0;i<n;i++){q+=unzig(L[c*n+i]);lageQ[3*i+c]=q;lage[3*i+c]=q*kopf.raster}}
  const D=ebenen(teile.dreiecke,d,2),index=new Uint16Array(d)
  for(let i=0,q=0;i<d;i++){q=(q+unzig(D[i]))&0xffff;if(q>=n)throw Error('Dreieck außerhalb');index[i]=q}
  const N=ebenen(teile.normalen,3*n,2),basis=normalenBerechnen(lage,index),normalen=new Float32Array(3*n)
  for(let c=0;c<3;c++)for(let i=0;i<n;i++)normalen[3*i+c]=basis[3*i+c]+unzig(N[c*n+i])/kopf.normalen
  const palette=(werte,pal)=>{const o=new Float32Array(3*n);for(let i=0;i<n;i++){const p=pal[werte[i]];if(!p)throw Error('Farbe außerhalb der Palette');o[3*i]=p[0];o[3*i+1]=p[1];o[3*i+2]=p[2]}return o}
  const farben=palette(ebenen(teile.farben,n,kopf.palette.length>256?2:1),kopf.palette)
  const grundfarben=palette(ebenen(teile.grundfarben,n,1),kopf.grundpalette)
  const M=ebenen(teile.muskel,3*n,2),muskel=new Float32Array(3*n)
  for(let c=0;c<3;c++){let q=0;for(let i=0;i<n;i++){q=(q+unzig(M[c*n+i]))&0xffff;muskel[3*i+c]=q/kopf.muskel}}
  const S=ebenen(teile.struktur,3*n,3),struktur=new Float32Array(3*n)
  for(let c=0;c<3;c++){let q=0;for(let i=0;i<n;i++){q+=unzig(S[c*n+i]);struktur[3*i+c]=q/kopf.struktur}}
  const {skinIndex,skinWeight}=gewichteLesen(teile.gelenke,teile.gewichte,n)
  return {kopf,lageQ,lage,normalen,farben,grundfarben,muskel,struktur,index,skinIndex,skinWeight}
}
// Gelenke (4 Ebenen uint8) und Gewichte (3 Ebenen uint16, das vierte ist der
// Rest zu 65.535) wie die Bindung der App.
function gewichteLesen(gelenke,gewichte,n){
  if(gelenke.length!==4*n||gewichte.length!==6*n)throw Error('Gewichte beschädigt')
  const skinIndex=new Uint16Array(4*n),skinWeight=new Float32Array(4*n)
  for(let i=0;i<n;i++){
    let rest=65535
    for(let c=0;c<3;c++){
      const w=gewichte[2*n*c+i]|(gewichte[2*n*c+n+i]<<8)
      skinIndex[4*i+c]=gelenke[n*c+i]
      skinWeight[4*i+c]=w/65535
      rest-=w
    }
    if(rest<0)throw Error('Gewichte beschädigt')
    skinIndex[4*i+3]=gelenke[3*n+i]
    skinWeight[4*i+3]=rest/65535
  }
  return {skinIndex,skinWeight}
}
// Körper des Griffs = Latzugkörper + Griffteil, als neue Geometrie an die Haut.
function koerperSetzen(haut,K,kopf,teile){
  const k=kopf.koerper,n=K.kopf.punkte,d=K.kopf.indizes
  if(K.kopf.figur!==kopf.figur)throw Error('Latzugkörper passt nicht zur Figur')
  const lageQ=K.lageQ.slice(),normalen=K.normalen.slice(),struktur=K.struktur.slice(),index=K.index.slice()
  const skinIndex=K.skinIndex.slice(),skinWeight=K.skinWeight.slice()
  const m=k.punkte
  const P=new Uint32Array(m)
  if(m){
    const pk=ebenen(teile.k_punkte,m,3)
    for(let j=0,v=0;j<m;j++){v+=pk[j];if(v>=n)throw Error('Punktnummer außerhalb');P[j]=v}
    const L=ebenen(teile.k_lage,3*m,3)
    for(let c=0;c<3;c++){let q=0;for(let j=0;j<m;j++){q+=unzig(L[c*m+j]);lageQ[3*P[j]+c]+=q}}
    const S=ebenen(teile.k_struktur,3*m,3)
    for(let c=0;c<3;c++){let q=0;for(let j=0;j<m;j++){q+=unzig(S[c*m+j]);struktur[3*P[j]+c]=q/K.kopf.struktur}}
    const g=gewichteLesen(teile.k_gelenke,teile.k_gewichte,m)
    for(let j=0;j<m;j++)for(let c=0;c<4;c++){skinIndex[4*P[j]+c]=g.skinIndex[4*j+c];skinWeight[4*P[j]+c]=g.skinWeight[4*j+c]}
  }
  const q=k.dreiecke
  if(q){
    const st=ebenen(teile.k_dreieckstellen,q,3),w=ebenen(teile.k_dreieckwerte,q,2)
    for(let j=0,p=0;j<q;j++){p+=st[j];if(p>=d||w[j]>=n)throw Error('Dreieck außerhalb');index[p]=w[j]}
  }
  const lage=new Float32Array(3*n)
  for(let i=0;i<3*n;i++)lage[i]=lageQ[i]*K.kopf.raster
  // Exakte Punkte (dünne Dreiecke, Nahstellen): Rest gegen das Raster in
  // Einheiten von k.fein (Raster/16384).
  const X=k.exakt||0
  if(X){
    const xp=punkteLesen(teile.x_punkte,X,n),r=ebenen16(teile.x_lage,3*X)
    for(let j=0;j<X;j++)for(let c=0;c<3;c++){const i=3*xp[j]+c;lage[i]=lageQ[i]*K.kopf.raster+unzig(r[c*X+j])*k.fein}
  }
  if(m){
    const basis=normalenBerechnen(lage,index),N=ebenen(teile.k_normalen,3*m,2)
    for(let c=0;c<3;c++)for(let j=0;j<m;j++){const i=3*P[j]+c;normalen[i]=basis[i]+unzig(N[c*m+j])/K.kopf.normalen}
  }
  const g=new BufferGeometry()
  g.setAttribute('position',new BufferAttribute(lage,3))
  g.setAttribute('normal',new BufferAttribute(normalen,3))
  g.setAttribute('color',new BufferAttribute(K.farben.slice(),3))
  g.setAttribute('_grundfarbe',new BufferAttribute(K.grundfarben.slice(),3))
  g.setAttribute('_muskel',new BufferAttribute(K.muskel.slice(),3))
  g.setAttribute('_struktur',new BufferAttribute(struktur,3))
  g.setAttribute('skinIndex',new BufferAttribute(skinIndex,4))
  g.setAttribute('skinWeight',new BufferAttribute(skinWeight,4))
  g.setIndex(new BufferAttribute(index,1))
  g.computeBoundingBox()
  g.computeBoundingSphere()
  haut.geometry.dispose()
  haut.geometry=g
  haut.userData=JSON.parse(JSON.stringify(k.daten||{}))
  haut.updateMorphTargets()
}

// Muskelflächen einer Grundfigur (muskelflaechen.mjs, BTM1): je Hautpunkt
// bis zu drei Paare Gruppe (Index in kopf.gruppen, 255 = keine) und Anteil.
export function flaechenLesen(buffer){
  const {kopf,teile}=dateiLesen(buffer,'flaechen')
  const n=kopf.punkte,S=kopf.slots
  if(S!==3||teile.gruppen.length!==S*n||teile.anteil.length!==S*n)throw Error('Muskelflächen beschädigt')
  const gruppe=new Uint8Array(S*n),anteil=new Uint8Array(S*n)
  for(let s=0;s<S;s++)for(let i=0;i<n;i++){
    const g=teile.gruppen[s*n+i]
    if(g!==255&&g>=kopf.gruppen.length)throw Error('Muskelgruppe außerhalb der Liste')
    gruppe[S*i+s]=g;anteil[S*i+s]=teile.anteil[s*n+i]
  }
  return {kopf,gruppe,anteil}
}
// Auf das Körpernetz einer Szene setzen (gleiche Grundfigur, gleiche Punkte).
// Gibt false zurück, wenn das Netz nicht passt (z. B. Latzugkörper).
export function flaechenEinsetzen(haut,f){
  const g=haut?.geometry
  if(!g||g.attributes.position.count!==f.kopf.punkte||haut.name!==f.kopf.netz)return false
  g.setAttribute('_flaeche',new BufferAttribute(f.gruppe,3))
  g.setAttribute('_anteil',new BufferAttribute(f.anteil,3,true))
  haut.userData.flaechengruppen=f.kopf.gruppen
  return true
}
