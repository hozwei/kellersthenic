import * as T from 'three'
import {v} from './bauen.mjs'

// Die Kontur hat den Wert 0.5. Abstände beidseits bleiben als Verlauf
// erhalten, damit die Webansicht die Grenze auch beim Zoomen sauber zeichnet.
const pack=d=>T.MathUtils.clamp(.5+d,0,1)
const schnitt=(a,b,r)=>Math.min(a,b)-Math.max(0,r-Math.abs(a-b))**2/(4*r)
export function muskelzonen(haut,klein,uebung){
  const g=haut.geometry,{position,color}=g.attributes
  const bind=name=>{
    const i=haut.skeleton.bones.findIndex(b=>b.name===name)
    return v().setFromMatrixPosition(haut.skeleton.boneInverses[i].clone().invert())
  }
  const mitte=bind('root'), schulter=bind('upperarm01_L')
  const s=schulter.clone().sub(mitte)
  const arm=bind('lowerarm01_L').clone().sub(schulter)
  const laenge=arm.length()
  arm.normalize()
  const achse=v(-arm.y,arm.x,0).normalize()
  const maske=[],grund=[],struktur=[]
  for(let i=0;i<position.count;i++){
    const p=v().fromBufferAttribute(position,i).sub(mitte)
    p.x=Math.abs(p.x)
    const x=p.x/s.x,y=p.y/s.y
    const lokal=p.clone().sub(s)
    const t=lokal.dot(arm)/laenge,h=lokal.dot(achse)/laenge
    const vorn=(lokal.z-t*laenge*arm.z)/laenge
    // Der Rückenmuskel wird zum Ansatz an der Achsel schmaler.
    const u=x/(klein?.92:1)
    const seitlich=(p.z-(klein?.031:-.016))/s.x
    const innen=.060+.118*((y-.493)/.323)**2
    const unten=.284+.259*u**1.94+.29*Math.max(0,seitlich-.12)
    const oben=.657+.195*u**1.4-.036*Math.max(0,seitlich)
    const mitteLat=schnitt((u-innen)*.96,(y-unten)*2.1,.135)
    const seiteLat=schnitt(.48-seitlich,(oben-y)*2.1,.168)
    const lat=pack(2.1*schnitt(schnitt(mitteLat,seiteLat,.104),Math.min(.94-u,2*(.797-y)),.09))
    // Schulter und Bizeps verjüngen sich an den Sehnenansätzen.
    const bauch=(t-.488)/.235
    const quer=(Math.atan2(h+.004,vorn)-.045+.15*bauch)/1.07
    const profil=schnitt(1-bauch*bauch-quer*quer*(1+.21*bauch*bauch),8*(vorn-.012),.28)
    const bizeps=pack(.69*schnitt(profil,2.4*(x-1.026),.12))
    const kappe=(t-.046)/.351
    const hintenBreite=(h-.021+.238*t)/Math.max(.09,.226-.074*kappe)
    const hinten=pack(.69*schnitt(1-kappe*kappe-hintenBreite*hintenBreite,
                       Math.min(7*(-vorn-.097),3.7*(x-.67)),.23))
    maske.push(lat,hinten,bizeps)
    const faecher=(y-.727)/Math.max(.26,1.21-u)+.16*u
    struktur.push(faecher*29,(h+.24*t)/Math.max(.48,1.12-1.42*t)*32,quer*(8.4+1.6*bauch*bauch)+.14*bauch)
    const farbe=new T.Color().fromBufferAttribute(color,i)
    grund.push(farbe.r,farbe.g,farbe.b)
  }
  g.setAttribute('_muskel',new T.Float32BufferAttribute(maske,3))
  g.setAttribute('_grundfarbe',new T.Float32BufferAttribute(grund,3))
  g.setAttribute('_struktur',new T.Float32BufferAttribute(struktur,3))
  const ids=['latissimus','schulter_hinten','bizeps']
  const rollen=ids.map(id=>uebung.belastung[id].rolle)
  haut.userData.muskelgruppen=ids
  haut.userData.muskelrollen=rollen
  konturen(g,rollen.map(r=>new T.Color(uebung.farben[r][1]).toArray()))
}

// Für externe GLB-Player die Umrisse auch als Dreiecksgrenzen exportieren.
// Jeder Schnitt erhält auf beiden Seiten exakt dieselbe Skelettbindung.
function konturen(g,farben){
  const daten=Object.fromEntries(Object.entries(g.attributes).map(([name,a])=>[name,Array.from(a.array)]))
  const ix=g.index.array, neu=[],kanten=new Map(),rand=new Map()
  const zone=(i,k)=>daten._muskel[i*3+k]-.5
  const anzahl=daten.position.length/3
  function einfuegen(a,b,k){
    if(a>b)return einfuegen(b,a,k)
    const key=a+'_'+b+'_'+k
    if(kanten.has(key))return kanten.get(key)
    const t=zone(a,k)/(zone(a,k)-zone(b,k)),j=daten.position.length/3
    for(const name of ['position','normal','color','_grundfarbe','_muskel','_struktur']){
      const d=daten[name]
      for(let m=0;m<3;m++)d.push(T.MathUtils.lerp(d[3*a+m],d[3*b+m],t))
    }
    v().fromArray(daten.normal,3*j).normalize().toArray(daten.normal,3*j)
    const w={}
    for(const [i,f] of [[a,1-t],[b,t]])for(let q=0;q<4;q++){
      const n=daten.skinIndex[i*4+q]
      w[n]=(w[n]||0)+f*daten.skinWeight[4*i+q]
    }
    const werte=Object.entries(w).sort((a,b)=>b[1]-a[1]).slice(0,4)
    const sum=werte.reduce((x,k)=>x+k[1],0)
    for(let i=0;i<4;i++){
      daten.skinIndex.push(Number(werte[i]?.[0]||0))
      daten.skinWeight.push((werte[i]?.[1]||0)/sum)
    }
    kanten.set(key,j)
    return j
  }
  function markiert(i,kanal){
    if(i>=anzahl){
      if(rand.has(i))return rand.get(i)
      const kopie=daten.position.length/3
      for(const [name,d] of Object.entries(daten)){
        const n=g.attributes[name].itemSize
        d.push(...d.slice(n*i,n*i+n))
      }
      rand.set(i,kopie)
      i=kopie
    }
    for(let j=0;j<3;j++)daten.color[3*i+j]=farben[kanal][j]
    return i
  }
  for(let i=0;i<ix.length;i+=3){
    const a=ix[i],b=ix[i+1],c=ix[i+2]
    let kanal=-1
    for(let k=0;k<3;k++)if(Math.max(zone(a,k),zone(b,k),zone(c,k))>0){kanal=k;break}
    if(kanal<0){neu.push(a,b,c);continue}
    const dreieck=[a,b,c],innen=[],aussen=[]
    for(let j=0;j<3;j++){
      const p=dreieck[j],q=dreieck[(j+1)%3]
      const aktiv=zone(p,kanal)>0
      ;(aktiv?innen:aussen).push(p)
      if(aktiv!==(zone(q,kanal)>0)){
        const n=einfuegen(p,q,kanal)
        innen.push(n)
        aussen.push(n)
      }
    }
    for(const poly of [innen.map(i=>markiert(i,kanal)),aussen]){
      for(let j=2;j<poly.length;j++)neu.push(poly[0],poly[j-1],poly[j])
    }
  }
  for(const [name,d] of Object.entries(daten)){
    const Attribut=name==='skinIndex'?T.Uint16BufferAttribute:T.Float32BufferAttribute
    g.setAttribute(name,new Attribut(d,g.attributes[name].itemSize))
  }
  g.setIndex(neu)
}
