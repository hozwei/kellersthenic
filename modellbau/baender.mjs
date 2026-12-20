import {Vector3,Box3,Ray,MathUtils,Matrix4,Quaternion} from 'three'
import {bahnen,lauf} from './bahnen.mjs'
const v=(...a)=>new Vector3(...a),weich=MathUtils.smoothstep
const ort=(o,a,x=0,b=a,y=0,c=b,z=0)=>o.clone().addScaledVector(a,x*.001).addScaledVector(b,y*.001).addScaledVector(c,z*.001)
const faser=0xe6d7b7,ring=0xc6c5a6,knorpel=0x9dc9ce
const punkte=m=>Array.from({length:m.geometry.attributes.position.count},
  (_,i)=>v().fromBufferAttribute(m.geometry.attributes.position,i))
const mittel=(liste,ordnung,n)=>{
  const p=v()
  const a=[...liste].sort((a,b)=>ordnung(a)-ordnung(b)).slice(0,n)
  for(const x of a)p.add(x)
  return p.divideScalar(a.length)
}

// C2/3 bis zum Kreuzbein. Die Endplatten werden am registrierten
// Knochen abgetastet. Die äußeren Fasern überbrücken den jeweiligen
// Zwischenraum, auf der gebeugten Seite weichen sie seitlich aus.
function scheiben(b,knochen){
  const liste=Object.keys(knochen).filter(n=>n.startsWith('VERTEBRA_')&&n!=='VERTEBRA_C1')
    .map(n=>{
      const o=knochen[n],p=punkte(o),box=new Box3().setFromPoints(p)
      const mitte=box.getCenter(v())
      const hals=n.startsWith('VERTEBRA_C'),lende=n.startsWith('VERTEBRA_L')
      const a=hals?.009:lende?.015:.0117,r=hals?.0052:lende?.0095:.007
      const vorne=mittel(p,u=>-u.z,8)
      const z=vorne.z-r-.0019
      const x=MathUtils.lerp(mitte.x,vorne.x,.58)
      return {o,n,p,mitte,a,r,x,z}
    }).sort((a,b)=>b.mitte.y-a.mitte.y)
  const sacrum=knochen.SACRUM
  liste.push({o:sacrum,n:'SACRUM',p:punkte(sacrum)})
  const y=v(0,1),treffer=v()
  function rand({o,p,mitte,x,z,r,a},oben,winkel){
    const u=x+a*Math.cos(winkel),w=z+r*Math.sin(winkel)
    const strahl=new Ray(v(u,oben?3:0,w),v(0,oben?-1:1,0))
    let max=oben?-Infinity:Infinity
    const ix=o.geometry.index.array
    for(let i=0;i<ix.length;i+=3){
      const a=p[ix[i]],b=p[ix[i+1]],c=p[ix[i+2]]
      if(u<Math.min(a.x,b.x,c.x)||u>Math.max(a.x,b.x,c.x)||
        w<Math.min(a.z,b.z,c.z)||w>Math.max(a.z,b.z,c.z))continue
      if(strahl.intersectTriangle(a,b,c,false,treffer))max=oben?Math.max(max,treffer.y):Math.min(max,treffer.y)
    }
    if(!Number.isFinite(max))max=mittel(p,t=>(t.x-u)**2+(t.z-w)**2+(oben?-1:1)*.00057*t.y,5).y
    return v(u,max+(oben?-.00087:.00087),w)
  }
  for(let i=0;i<liste.length-1;i++){
    const a=liste[i],b2=liste[i+1]
    if(!b2.mitte){
      const f=mittel(b2.p,t=>-t.y+Math.abs(t.x)*.34,25)
      Object.assign(b2,{x:a.x,z:f.z-.002,a:.015,r:.0095})
    }
    const n=20,paare=[]
    for(let j=0;j<n;j++){
      const w=j*Math.PI*2/n
      const p=rand(a,false,w),q=rand(b2,true,w)
      paare.push({p,q,abstand:p.distanceTo(q),seite:v(Math.cos(w),0,Math.sin(w))})
    }
    // Kleine Unebenheiten der Segmentierung würden den Faserring
    // wellig zeichnen. Der Ansatz liegt knapp innerhalb der Platte.
    for(const feld of ['p','q']){
      const ys=paare.map(e=>e[feld].y)
      paare.forEach((e,j)=>{
        e[feld].y=.44*ys[j]+.20*(ys[(j+n-1)%n]+ys[(j+1)%n])+.08*(ys[(j+n-2)%n]+ys[(j+2)%n])
      })
    }
    const l=v(),r=v(),d=v(),g=v()
    b.mantel('Bandscheibe_'+a.n.slice(9),4,n,knorpel,(ar,start)=>{
      for(let j=0;j<n;j++){
        const {p,q,seite,abstand}=paare[j]
        l.copy(p).applyMatrix4(a.o.matrix)
        r.copy(q).applyMatrix4(b2.o.matrix)
        d.copy(seite).transformDirection(a.o.matrix)
        const ausweichen=.00072+MathUtils.clamp((abstand-l.distanceTo(r))*.21,-.00066,.0014)
        for(let i=0;i<=4;i++)g.copy(l).lerp(r,i/4).addScaledVector(d,Math.sin(i*Math.PI/4)*ausweichen)
          .toArray(ar,3*(start+i*n+j))
      }
    })
  }
}

// Erste bis siebte Rippe zum Brustbein. Die folgenden drei schließen
// an den Rippenbogen an, die beiden freien bleiben ohne Verbindung.
function rippen(b,knochen,s,k,fuehren){
  const brust=knochen.STERNUM,stern=punkte(brust)
  const box=new Box3().setFromPoints(stern)
  const punkteDerReihe=[],rippenbogen=[]
  const bogen=new Quaternion()
  for(let i=0;i<10;i++){
    const seite=s===1?'LEFT':'RIGHT',id='RIB_'+(i+1)+'_'+seite
    const knochenTeil=knochen[id],p=punkte(knochenTeil)
    const spitze=mittel(p,u=>u.y-1.42*u.z+.28*s*u.x,10)
    const anfang=()=>spitze.clone().applyMatrix4(knochenTeil.matrix)
    const a=[.055,.186,.333,.468,.604,.712,.792][i]
    let ziel
    if(i<7){
      const h=MathUtils.lerp(box.max.y,box.min.y,a)
      const ende=mittel(stern,u=>Math.abs(u.y-h)*2.6-s*u.x,7)
      ziel=d=>d?ende.clone().applyMatrix4(brust.matrix):ende.clone()
    }else{
      const vorgaenger=punkteDerReihe[i-1]
      ziel=d=>lauf(vorgaenger(d),.53)
    }
    // Das Rippenköpfchen bleibt am Brustwirbel. Beim Verdrehen
    // schwenkt das freie Ende am Knorpel mit. Der nächste Punkt des
    // Kreises aus beiden Bindungslängen bestimmt die kleine Rotation.
    const kopf=mittel(p,u=>s*u.x+.35*u.z-.19*u.y,7)
    rippenbogen.push({o:knochenTeil,kopf,q:new Quaternion()})
    const laenge=spitze.distanceTo(ziel(null))
    const radius=kopf.distanceTo(spitze)
    const x=v(),y=v(),z=v(),q=new Quaternion(),m=new Matrix4()
    fuehren.push(d=>{
      const o=kopf.clone().applyMatrix4(knochenTeil.matrix)
      const ende=ziel(d),a=anfang()
      x.subVectors(ende,o)
      const l=x.length()
      if(!l)return
      x.divideScalar(l)
      y.subVectors(a,o).normalize()
      z.copy(y).addScaledVector(x,-x.dot(y)).normalize()
      if(z.lengthSq()<.8)return
      const winkel=Math.acos(MathUtils.clamp((radius*radius+l*l-laenge*laenge)/(2*radius*l),-1,1))
      z.multiplyScalar(Math.sin(winkel)).addScaledVector(x,Math.cos(winkel))
      const max=.046+.116*weich(i,1,7)
      q.setFromUnitVectors(y,z)
      const w=y.angleTo(z)
      if(w>1e-8)q.slerp(new Quaternion(),1-max*Math.tanh(.94*w/max)/w)
      if(i===9)bogen.copy(q)
      const vektor=o.clone().sub(o.clone().applyQuaternion(q))
      knochenTeil.matrix.premultiply(m.makeRotationFromQuaternion(q).setPosition(vektor))
    })
    const bahn=d=>{
      const x=d?anfang():spitze.clone(),y=ziel(d),m=x.clone().lerp(y,.45)
      const vor=v(0,0,1).transformDirection(knochenTeil.matrix)
      const tief=v(0,-1).transformDirection(knochenTeil.matrix)
      m.addScaledVector(vor,.0085*k*weich(i,0,4))
      m.addScaledVector(tief,k*Math.min(.0095,x.distanceTo(y)*.13)*weich(i,1,7))
      return [x,m,y]
    }
    punkteDerReihe.push(bahn)
    b.strang('Rippenknorpel_'+id,knorpel,bahn,k*(i===0?.0048:.0042),k*.0031,
      ()=>v(0,1).transformDirection(knochenTeil.matrix))
  }
  // Die freien Spitzen folgen der unteren Thoraxwand mit kleinerem Hub.
  for(const i of [11,12]){
    const o=knochen['RIB_'+i+(s===1?'_LEFT':'_RIGHT')]
    const kopf=mittel(punkte(o),u=>s*u.x+.35*u.z-.19*u.y,7)
    rippenbogen.push({o,kopf,q:new Quaternion()})
    fuehren.push(()=>{
      const x=kopf.clone().applyMatrix4(o.matrix),q=new Quaternion().slerp(bogen,i===11?.72:.42)
      const move=x.clone().sub(x.clone().applyQuaternion(q))
      o.matrix.premultiply(new Matrix4().makeRotationFromQuaternion(q).setPosition(move))
    })
  }
  // Die Zwischenrippenmuskeln und der gemeinsame Knorpelbogen
  // koppeln die Einzeldrehungen. Gleichzeitige Auswertung verhindert,
  // dass eine Drehrichtung von der Reihenfolge der Rippen abhängt.
  // Jedes Köpfchen bleibt am eigenen Wirbel. Kein Knochen wird skaliert.
  const pol=v(),mitte=new Quaternion(),m=new Matrix4()
  fuehren.push(()=>{
    for(const a of rippenbogen)a.q.setFromRotationMatrix(a.o.matrix)
    for(let i=1;i<rippenbogen.length-1;i++){
      const a=rippenbogen[i]
      pol.copy(a.kopf).applyMatrix4(a.o.matrix)
      mitte.slerpQuaternions(rippenbogen[i-1].q,rippenbogen[i+1].q,.5)
      mitte.slerp(a.q,1-.49*weich(i,0,6))
      m.makeRotationFromQuaternion(mitte)
      a.o.matrix.copy(m.setPosition(pol.sub(a.kopf.clone().applyQuaternion(mitte))))
    }
  })
}

function ueberbruecken(b,id,k,ansatz){
  // Membran mit schrägen Fasern zwischen zwei langen Knochen.
  const l=20
  b.mantel(id,l,4,(t,s)=>s===.5||t<.12||t>.94?0xe4d6b9:0xccbfaa,
    (ar,start,d)=>{
      const x=v(),y=v(),o=v()
      for(let i=0;i<=l;i++){
        const [links,rechts]=ansatz(i/l,d)
        x.copy(links);y.copy(rechts)
        for(let j=0;j<=4;j++)o.copy(x).lerp(y,j/4).toArray(ar,3*(start+i*5+j))
      }
    },true)
}

function knie(b,k,seite,lesen){
  const achse=d=>lesen(d).bein.aussen
  const band=(n,weg,x,y,t=faser)=>b.strang(n+'_'+seite,t,d=>weg(lesen(d).bein),x*k*.001,y*k*.001,achse)
  band('Patellarsehne',a=>[a.spitzenpunkt,a.ansatz],9,2.4)
  // Ansätze an den Innenflächen der Femurkondylen und auf dem
  // Tibiaplateau. Die beiden Bündel kreuzen sich in der Seitenansicht.
  for(const s of [-1,1]){
    band(s===1?'Vorderes_Kreuzband':'Hinteres_Kreuzband',a=>{
      const oben=ort(a.K,a.femurX,s*9*k,a.ob,-3*k,a.obVorn,(s===1?-3:8)*k)
      const unten=ort(a.K,a.aussen,-s*k,a.un,(s===1?26:30)*k,a.unVorn,(s===1?9:-14)*k)
      const mitte=ort(oben.clone().lerp(unten,.55),a.aussen,s*1.6*k)
      return [oben,mitte,unten]
    },3.5,2.7)
    band(s===1?'Aussenband_Knie':'Innenband_Knie',a=>{
      const oben=ort(a.K,a.femurX,s*31*k,a.ob,-4*k,a.obVorn,-3*k)
      const mitte=ort(a.K,a.aussen,s*36*k,a.un,10*k,a.unVorn,-5*k)
      const unten=ort(a.K,a.aussen,(s===1?33:-28)*k,a.un,(s===1?42:66)*k,a.unVorn,(s===1?-12:0)*k)
      return [oben,mitte,unten]
    },s===1?2.9:4.7,1.9)
    // Auf dem Plateau gleiten die Hinterhörner bei Beugung nach hinten.
    const n=19,r=8
    b.mantel((s===1?'Aussenmeniskus_':'Innenmeniskus_')+seite,n,r,ring,(ar,start,d)=>{
      const a=lesen(d).bein
      const rueck=(s===1?6.6:3.3)*weich(a.winkel,.125,2.05)
      const p=v()
      for(let j=0;j<=n;j++){
        const w=(j/n-.5)*(s===1?4.21:3.67)
        for(let l=0;l<r;l++){
          const t=2*Math.PI*l/r
          const u=Math.cos(t),h=.5+.5*u
          const x=s*(16+(12+u*3.5)*Math.cos(w))
          const z=(17+u*3.7)*Math.sin(w)-1-rueck
          const y=(d.klein?24.75:25.48)-h+(1.54+1.11*h)*Math.sin(t)
          p.copy(a.K).addScaledVector(a.aussen,x*.001*k).addScaledVector(a.unVorn,z*.001*k)
            .addScaledVector(a.un,y*.001*k).toArray(ar,3*(start+j*r+l))
        }
      }
    })
  }
}

// Ansatzpaare im lokalen Raum der starren Knochen. Die Membranen
// folgen den getrennten Schäften beim Drehen und Beugen mit.
function schaefte(b,k,seite,lesen,knochen){
  const arm=d=>lesen(d).arm,bein=d=>lesen(d).bein
  const pol=d=>arm(d).lateral
  function mittellinie(id,n){
    const o=knochen[id+'_'+seite],p=punkte(o)
    const anker=Array.from({length:13},(_,i)=>{
      const y=n(i/12)
      const a=mittel(p,u=>Math.abs(u.y-y),14)
      a.y=y
      return a
    })
    return t=>lauf(anker,t).applyMatrix4(o.matrix)
  }
  const ulna=mittellinie('ULNA',t=>k*(.037+t*.181))
  const radius=mittellinie('RADIUS',t=>k*(.019+t*.18))
  const tibia=mittellinie('TIBIA',t=>k*(.068+t*.321))
  const fibula=mittellinie('FIBULA',t=>k*(.065+t*.319))
  ueberbruecken(b,'Membran_Unterarm_'+seite,k,t=>[ulna(t),radius(t)])
  ueberbruecken(b,'Membran_Unterschenkel_'+seite,k,t=>[tibia(t),fibula(t)])
  b.strang('Zentralband_'+seite,faser,()=>[radius(.35),ulna(.67)],k*.0044,k*.0011,pol)
  b.strang('Schraege_Schnur_'+seite,faser,()=>[ulna(0),radius(.1)],k*.0023,k*.001,pol)
  // Ringband um das Radiusköpfchen. Das Band bleibt an der Elle.
  b.strang('Ringband_'+seite,faser,d=>{
    const a=arm(d)
    return Array.from({length:11},(_,i)=>{
      const w=(i/10-.5)*Math.PI*1.74
      return ort(a.kopf,a.ua,5*k,a.lateral,11.4*Math.cos(w)*k,a.bauch,10.6*Math.sin(w)*k)
    })
  },.0041*k,.0014*k,d=>arm(d).ua,20,7)
  for(const s of [-1,1]){
    b.strang((s>0?'Radiales_':'Ulnares_')+'Seitenband_'+seite,faser,d=>{
      const a=arm(d)
      return [ort(a.E,a.lateral,s*22*k,a.oa,-1.4*k),ort(a.E,a.lateral,s*23*k,a.ua,8*k),
        ort(a.E,a.lateral,(s>0?16:-16)*k,a.ua,23*k,a.bauch,-6*k)]
    },k*.0035,k*.0016,d=>arm(d).bauch)
    b.strang((s>0?'Aussenband_':'Deltaband_')+'Knoechel_'+seite,faser,d=>{
      const a=bein(d),x=v(lesen(d).s,0,0).applyQuaternion(a.fuss)
      return [ort(a.F,a.aussen,s*24*k,a.un,-3*k),ort(a.F,x,s*23*k,a.un,6*k),
        ort(a.F,x,s*18*k,a.fussVorn,23*k,v(0,1).applyQuaternion(a.fuss),-17*k)]
    },.0035*k,.0015*k,d=>bein(d).fussVorn)
  }
}

export function bandapparat(knochen,{k,seiten}){
  const netz=bahnen('Bandapparat'),fuehren=[]
  scheiben(netz,knochen)
  for(const [j,{seite,s}] of seiten.entries()){
    const lesen=d=>d.seiten[j]
    rippen(netz,knochen,s,k,fuehren)
    schaefte(netz,k,seite,lesen,knochen)
    knie(netz,k,seite,lesen)
  }
  const netze=netz.aufbauen()
  return {...netze,stellen(d){
    for(const f of fuehren)f(d)
    netze.stellen(d)
  }}
}
