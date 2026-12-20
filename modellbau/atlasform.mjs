import {BufferGeometry,BufferAttribute,Vector3,Mesh} from 'three'
import {MeshoptSimplifier as M} from 'three/addons/libs/meshopt_simplifier.module.js'
import {distanzfeld} from './hartgewebe.mjs'
import {Netz} from './kollision.mjs'
import {bereinigen,aufteilen,runden} from './neuaufteilung.mjs'

const {max,min,sqrt}=Math
function messung(x,ix){
  const a=new Vector3(),b=a.clone(),c=a.clone(),o=a.clone().fromArray(x,3*ix[0])
  let flaeche=0,vol=0
  for(let i=0;i<ix.length;i+=3){
    a.fromArray(x,3*ix[i]).sub(o)
    b.fromArray(x,3*ix[i+1]).sub(o)
    c.fromArray(x,3*ix[i+2]).sub(o)
    b.sub(a).cross(c.sub(a))
    flaeche+=b.length()*.5
    vol+=a.dot(b)/6
  }
  return {flaeche,vol}
}
// Die größten lokalen Fehler der digitalisierten Lamellen sitzen
// in den Grenzbereichen überlappender Segmente. Die Hülle der
// Vereinigung direkt aus dem räumlichen Vorzeichenfeld gewinnen.
function huelle(x,ix,id,faktor){
  const {flaeche,vol}=messung(x,ix)
  const g=new BufferGeometry()
  g.setAttribute('position',new BufferAttribute(x,3));g.setIndex(new BufferAttribute(ix,1))
  const schritt=max(.44,min(1.61,sqrt(flaeche/18300)))*faktor
  const {feld,nx,ny,nz,box}=distanzfeld(new Mesh(g),0,schritt)
  const n=nx*ny,d=[1,nx,n],werte=[],ind=[],nummer=new Map()
  for(let r=0;r<2;r++)for(const u of d){
    const alt=feld.slice()
    for(let i=n;i<feld.length-n;i++)feld[i]=Math.round((alt[i-u]+2*alt[i]+alt[i+u])*.25)
  }
  // Höhe der geschlossenen Fläche mit dem signierten Volumen
  // des Ausgangskörpers abgleichen. Volumenanteil in Randzellen
  // über die lokale Distanz abschätzen.
  const hist=new Float64Array(256)
  for(const z of feld)hist[128+z]++
  function menge(offset){
    let summe=0
    for(let i=0;i<256;i++)summe+=hist[i]*min(1,max(0,.5+(128+offset-i)/8))
    return summe*schritt**3
  }
  let unten=-1.99,oben=5.8
  const ziel=Math.abs(vol)
  for(let r=0;r<14;r++){
    const m=(unten+oben)*.5
    if(menge(m)<ziel)unten=m
    else oben=m
  }
  const niveau=unten+.08
  // Eine gemeinsame Raumdiagonale und sechs Tetraeder je Würfel.
  // Jedes benachbarte Würfelpaar benutzt dieselbe Flächendiagonale.
  const koord=i=>[i%nx,Math.floor(i/nx)%ny,Math.floor(i/n)]
  function schnitt(a,b){
    if(a>b){const h=a;a=b;b=h}
    const k=a*16777216+b-a
    let j=nummer.get(k)
    if(j!==undefined)return j
    j=werte.length/3;nummer.set(k,j)
    const wa=feld[a]-niveau,wb=feld[b]-niveau,t=max(.07,min(.93,wa/(wa-wb)))
    const p=koord(a),q=koord(b)
    for(let i=0;i<3;i++)werte.push((p[i]+(q[i]-p[i])*t)*schritt+box.min.getComponent(i))
    return j
  }
  const hilfe=[0,0,0,0]
  function tetra(i,j,k,l,s){
    hilfe[0]=i;hilfe[1]=j;hilfe[2]=k;hilfe[3]=l
    let n=0
    for(let a=0;a<4;a++){
      if(feld[hilfe[a]]>niveau)continue
      if(a!==n){
        s=-s
        const h=hilfe[n];hilfe[n]=hilfe[a];hilfe[a]=h
      }
      n++
    }
    if(n===0||n===4)return
    const a=hilfe[0],b=hilfe[1],c=hilfe[2],e=hilfe[3]
    if(n===1){
      ind.push(schnitt(a,b),schnitt(a,s>0?c:e),schnitt(a,s>0?e:c))
    }else if(n===3){
      ind.push(schnitt(e,a),schnitt(e,s>0?b:c),schnitt(e,s>0?c:b))
    }else{
      const p=schnitt(a,c),q=schnitt(a,e),r=schnitt(b,c),t=schnitt(b,e)
      if(s>0)ind.push(p,q,r,q,t,r)
      else ind.push(p,r,q,q,r,t)
    }
  }
  const z=1+nx+n
  for(let a=0;a<nz-1;a++)for(let b=0;b<ny-1;b++){
    for(let i=n*a+nx*b,end=i+nx-1;i<end;i++){
      if(Math.abs(feld[i])>25)continue
      if((feld[i]>niveau)===(feld[i+1]>niveau)&&(feld[i]>niveau)===(feld[i+nx]>niveau)&&(feld[i]>niveau)===(feld[i+nx+1]>niveau)&&
        (feld[i]>niveau)===(feld[i+n]>niveau)&&(feld[i]>niveau)===(feld[i+n+1]>niveau)&&(feld[i]>niveau)===(feld[i+n+nx]>niveau)&&
        (feld[i]>niveau)===(feld[i+z]>niveau))continue
      for(let j=0;j<3;j++){
        const w=i+d[j]
        tetra(i,w,w+d[(j+1)%3],i+z,1)
        tetra(i,w,w+d[(j+2)%3],i+z,-1)
      }
    }
  }
  const p=Float32Array.from(werte),ix1=bereinigen(p,Uint32Array.from(ind))
  const {vol:v2}=messung(p,ix1)
  if(!(Math.abs(v2/vol)>.71&&Math.abs(v2/vol)<1.31))return
  const fix=new Uint8Array(p.length/3)
  let kurz
  for(let r=0;r<5;r++){
    const [k]=M.simplifyWithAttributes(ix1,p,3,new Float32Array(0),0,[],fix,Math.max(1080,Math.round(flaeche/6)*3),.004,['Regularize'])
    const m=new Set()
    let duplikate=0
    for(let i=0;i<k.length;i+=3)for(let j=i;j<i+3;j++){
      const a=k[j],b=k[j===i+2?i:j+1]
      const x=a*1e7+b
      if(m.has(x)){duplikate++;fix[a]=fix[b]=1}
      m.add(x)
    }
    if(!duplikate){kurz=k;break}
    const sicher=fix.slice()
    for(let i=0;i<ix1.length;i+=3){
      const a=ix1[i],b=ix1[i+1],c=ix1[i+2]
      if(sicher[a]||sicher[b]||sicher[c])fix[a]=fix[b]=fix[c]=1
    }
    if(r===4)return
  }
  return [p,kurz]
}

function glattschritt(p,ix,problem,nachbar){
  // Korrektur kleiner Falten nur in ihrem eigenen Dreiecksfächer.
  // Neue Lage erst nach erneuter Volumen- und Schnittprüfung übernehmen.
  const bewegung=new Float64Array(p.length),gewicht=new Float64Array(p.length/3)
  for(let i=0;i<ix.length;i+=3)for(let k=0;k<3;k++){
    const a=ix[i+k],b=ix[i+(k+1)%3]
    if(!problem.has(a))continue
    for(let j=0;j<3;j++)bewegung[3*a+j]+=p[3*b+j]-p[3*a+j]
    gewicht[a]++
    if(nachbar)nachbar.add(b)
  }
  for(const a of problem){
    const l=3*a
    const f=min(.285/(gewicht[a]||1),.375/(Math.hypot(bewegung[l],bewegung[l+1],bewegung[l+2])||1))
    for(let k=0;k<3;k++)p[l+k]+=bewegung[l+k]*f
  }
}
function pruefen(x,ix,gebiet,vol,grund){
  const [kurz,werte]=aufteilen(x,ix,gebiet)
  const [ordnung,anzahl]=M.compactMesh(kurz)
  if(!anzahl||anzahl>65535)throw Error('Ungültige Zahl von Muskelpunkten')
  const p=new Int16Array(anzahl*3)
  const xyz=new Float32Array(p.length)
  for(let i=0;i<ordnung.length;i++){
    const j=ordnung[i]
    if(j>=anzahl)continue
    for(let k=0;k<3;k++){
      const wert=werte[i*3+k]
      if(Math.abs(wert*20)>32767)throw Error('Maßstab in mm')
      xyz[j*3+k]=wert
    }
  }
  // Präzision und Volumen nach der Umwandlung in das Dateiformat prüfen.
  for(let n=0;n<3;n++){
    const neu=messung(xyz,kurz)
    if(Math.abs(Math.abs(neu.vol/vol)-1)<.003)break
    if(!grund&&!(Math.abs(neu.vol/vol)>.64&&Math.abs(neu.vol/vol)<1.28))return
    const versatz=max(-.17,min(.17,(Math.abs(vol)-Math.abs(neu.vol))/neu.flaeche))
    const gg=new BufferGeometry()
    gg.setAttribute('position',new BufferAttribute(xyz,3))
    gg.setIndex(new BufferAttribute(kurz,1))
    gg.computeVertexNormals()
    const n=gg.attributes.normal.array
    for(let i=0;i<xyz.length;i++)xyz[i]+=n[i]*Math.sign(neu.vol)*versatz
  }
  return kontrollieren(xyz,p,kurz,grund,vol)
}
function kontrollieren(xyz,p,kurz,grund,vol){
  for(let i=0;i<xyz.length;i++)p[i]=Math.round(xyz[i]*20)
  try{runden(p,kurz)}catch(e){if(grund)throw e;return}
  for(let i=0;i<p.length;i++)xyz[i]=p[i]/20
  const menge=messung(xyz,kurz)
  const abw=Math.abs(Math.abs(menge.vol/vol)-1)
  if(!grund&&abw>.038)return
  const g=new BufferGeometry()
  const koord=Float32Array.from(xyz,t=>t*.001)
  g.setAttribute('position',new BufferAttribute(koord,3));g.setIndex(new BufferAttribute(kurz,1))
  const netz=new Netz(new Mesh(g))
  let eigen=0
  const problem=new Set()
  netz.selbst((t,f)=>{
    eigen++
    for(const i of t.ids)problem.add(i)
    for(const i of f.ids)problem.add(i)
  })
  return {p,kurz,eigen,abw,problem,flaeche:menge.flaeche}
}
export function netzform(daten,ix,id,gebiet){
  const {vol}=messung(daten,ix)
  const original=pruefen(daten,ix,gebiet,vol,true)
  let a=original
  const abtastung={1423:.91,1538:1.47,1502:1.124}
  for(const f of [abtastung[id]||1,.75,.91,1.124]){
    if(a.eigen===0)break
    const roh=huelle(daten,ix,id,f)
    if(!roh)continue
    const b=pruefen(...roh,gebiet,vol,false)
    if(b&&b.eigen<a.eigen&&b.flaeche>original.flaeche*.75)a=b
  }
  if(a.eigen){
    let b=a,xyz=Float32Array.from(a.p,x=>x/20)
    const gruppe=new Set(b.problem)
    for(let i=0;i<15&&a.eigen;i++){
      glattschritt(xyz,a.kurz,i%3?b.problem:new Set(gruppe),gruppe)
      b=kontrollieren(xyz,new Int16Array(xyz.length),a.kurz,false,vol)
      if(!b)break
      if(b.eigen<a.eigen)a=b
    }
  }
  if(a.eigen||a.abw>=.01)throw Error('Ungültige Materialform '+id+' (Schnitte '+a.eigen+', relative Volumenabweichung '+a.abw+')')
  return a
}
