import {Vector3,Triangle} from 'three'
import {treffen} from './kollision.mjs'
import {drehung} from './verband.mjs'
import {einpassen} from './gleitflaechen.mjs'

const v=()=>new Vector3()
const gruppe=n=>Array.from({length:n},v)
const alle=[0,1,2,3,4,5]

// Ein Muskel kann sich beim Umlenken selbst berühren. Für eine Falte
// mit Seitenwechsel zuerst die lokale Drehung der beiden betroffenen
// Flächen schätzen. Aus der Ruhelage übernehmen wir, auf welcher Seite
// der Kontakt gelöst werden muss. Die Normale darf sich dabei mitdrehen.
export function eigenkontakt({anzahl,teile,index},daten){
  const ruhe=new Float32Array(3*anzahl)
  for(const {von,id} of teile)daten[id].punkte.forEach((p,i)=>p.toArray(ruhe,3*(von+i)))
  const rotation=drehung()
  const z=gruppe(6),p=gruppe(6),vs=gruppe(6),kanten=gruppe(6),ids=new Int32Array(6)
  const t={a:p[0],b:p[1],c:p[2],n:v()},u={a:p[3],b:p[4],c:p[5],n:v()}
  const g=v(),h=v(),a=v(),e=v(),normal=v()
  const aktiv=new Uint8Array(anzahl*3),neu=new Uint8Array(anzahl*3)
  let bewegt,schritt,links,x,b,ix,nr,sammeln
  function paar(erstes,zweites){
    let gemeinsam=-1
    for(let i=0;i<3;i++)for(let j=3;j<6;j++){
      if(ids[i]===ids[j]){
        if(gemeinsam>=0)return
        gemeinsam=ids[i]
      }
    }
    for(let i=0;i<6;i++)p[i].fromArray(x,ids[i])
    Triangle.getNormal(t.a,t.b,t.c,t.n)
    Triangle.getNormal(u.a,u.b,u.c,u.n)
    if(!treffen(t,u))return
    if(sammeln)sammeln.add(nr[erstes/3]*1048576+nr[zweites/3])
    g.set(0,0,0);h.set(0,0,0)
    for(const i of alle){
      z[i].fromArray(ruhe,ids[i])
      z[i].x*=links
      g.add(z[i]);h.add(p[i])
    }
    g.multiplyScalar(1/6);h.multiplyScalar(1/6)
    let A=0,B=0,C=0,D=0,E=0,F=0,G=0,H=0,I=0
    for(const i of alle){
      const o=z[i].sub(g),r=p[i].sub(h)
      A+=r.x*o.x;B+=r.x*o.y;C+=r.x*o.z
      D+=r.y*o.x;E+=r.y*o.y;F+=r.y*o.z
      G+=r.z*o.x;H+=r.z*o.y;I+=r.z*o.z
    }
    const m=rotation(A,B,C,D,E,F,G,H,I)
    for(const i of alle){
      const {x,y,z:w}=z[i]
      vs[i].set(m[0]*x+m[1]*y+m[2]*w,m[3]*x+m[4]*y+m[5]*w,m[6]*x+m[7]*y+m[8]*w)
    }
    // Im engen Winkel zwischen zwei Knochen kann die Trennachse
    // beider Flächen immer wieder in dieselbe Wand zeigen. Für
    // verbleibende Falten die sechs Punkte gemeinsam in Richtung
    // ihrer gedrehten Ruheform bewegen und erneut Kontakt lösen.
    if(schritt>=9&&schritt%3===0){
      const staerke=Math.min(.29,.048+.007*(schritt-9))
      for(const i of alle){
        const l=ids[i]
        e.subVectors(vs[i],p[i]).multiplyScalar(staerke*(gemeinsam===l?.5:1)).clampLength(0,.00036)
        x[l]+=e.x;x[l+1]+=e.y;x[l+2]+=e.z
        neu[l]=1
      }
      bewegt++
      return
    }
    // Beide Flächennormalen und die neun Kantenpaare. Eine geteilte
    // Ecke bleibt am gemeinsamen Drehpunkt der beiden Dreiecke.
    let beste=-Infinity,spiel=0
    function testen(l){
      if(l.lengthSq()<1e-22)return
      l.normalize()
      const a0=l.dot(vs[0]),a1=l.dot(vs[1]),a2=l.dot(vs[2])
      const b0=l.dot(vs[3]),b1=l.dot(vs[4]),b2=l.dot(vs[5])
      const f=Math.min(b0,b1,b2)-Math.max(a0,a1,a2)
      const r=Math.min(a0,a1,a2)-Math.max(b0,b1,b2)
      const frei=Math.max(f,r)
      if(frei<-.001)return
      if(r>f)l.negate()
      const mass=Math.min(l.dot(p[3]),l.dot(p[4]),l.dot(p[5]))-
        Math.max(l.dot(p[0]),l.dot(p[1]),l.dot(p[2]))
      const guete=mass+.00009*Math.min(2,1000*frei)
      if(guete>beste){
        beste=guete;normal.copy(l)
        spiel=gemeinsam<0?Math.min(.00024,.15*frei):.000085
      }
    }
    for(const w of [vs,p]){
      for(let j=0;j<6;j++)kanten[j].subVectors(w[j%3===2?j-2:j+1],w[j])
      testen(a.crossVectors(kanten[0],kanten[1]))
      testen(a.crossVectors(kanten[3],kanten[4]))
      for(let i=0;i<3;i++)for(let j=3;j<6;j++)testen(a.crossVectors(kanten[i],kanten[j]))
    }
    if(!Number.isFinite(beste))return
    // Lokaler Ausgleich auf die nächsten beiden Stützpunkte, keine
    // Änderung der Knochen oder globale Verkleinerung des Muskelvolumens.
    for(let l=0;l<3;l++){
      let i=0,j=3
      for(let q=1;q<3;q++){
        if(normal.dot(p[q])>normal.dot(p[i]))i=q
        if(normal.dot(p[q+3])<normal.dot(p[j]))j=q+3
      }
      if(ids[i]===ids[j])break
      const d=Math.min(.00058,.51*(spiel+normal.dot(p[i])-normal.dot(p[j])))
      if(d<1e-7)break
      e.copy(normal).multiplyScalar(d)
      p[i].sub(e);p[j].add(e)
      const l0=ids[i],l1=ids[j]
      x[l0]-=e.x;x[l0+1]-=e.y;x[l0+2]-=e.z
      x[l1]+=e.x;x[l1+1]+=e.y;x[l1+2]+=e.z
      if(gemeinsam===l0||gemeinsam===l1)for(let k=0;k<6;k++){
        if(ids[k]===gemeinsam)p[k].copy(p[gemeinsam===l0?i:j])
      }
      neu[l0]=neu[l1]=1;bewegt++
    }
  }
  let feld
  function pruefen(i,j){
    if(schritt&&!feld[i>>3]&&!feld[j>>3])return
    if(i!==j&&(b[i]>b[j+3]||b[i+1]>b[j+4]||b[i+2]>b[j+5]||
      b[j]>b[i+3]||b[j+1]>b[i+4]||b[j+2]>b[i+5]))return
    const l=b[i+6],r=b[j+6]
    if(i===j&&l>=0){
      pruefen(i+8,i+8);pruefen(i+8,l);pruefen(l,l)
    }else if(l>=0&&(r<0||b[i+7]-i>b[j+7]-j)){
      pruefen(i+8,j);pruefen(l,j)
    }else if(r>=0){
      pruefen(i,j+8);pruefen(i,r)
    }else{
      for(let m=-l-1;m<b[i+7];m+=3){
        const A=ids[0]=ix[m],B=ids[1]=ix[m+1],C=ids[2]=ix[m+2]
        const xmin=Math.min(x[A],x[B],x[C]),xmax=Math.max(x[A],x[B],x[C])
        const ymin=Math.min(x[A+1],x[B+1],x[C+1]),ymax=Math.max(x[A+1],x[B+1],x[C+1])
        const zmin=Math.min(x[A+2],x[B+2],x[C+2]),zmax=Math.max(x[A+2],x[B+2],x[C+2])
        for(let n=i===j?m+3:-r-1;n<b[j+7];n+=3){
          const a=ix[n],b=ix[n+1],c=ix[n+2]
          if(schritt&&!(aktiv[A]|aktiv[B]|aktiv[C]|aktiv[a]|aktiv[b]|aktiv[c]))continue
          if(xmin>Math.max(x[a],x[b],x[c])||xmax<Math.min(x[a],x[b],x[c])||
             ymin>Math.max(x[a+1],x[b+1],x[c+1])||ymax<Math.min(x[a+1],x[b+1],x[c+1])||
             zmin>Math.max(x[a+2],x[b+2],x[c+2])||zmax<Math.min(x[a+2],x[b+2],x[c+2]))continue
          ids[3]=a;ids[4]=b;ids[5]=c
          paar(m,n)
        }
      }
    }
  }
  const basis=new Float32Array(anzahl*3)
  function glaetten(werte,s,netz,fest,n=52,merker=null){
    nr=netz.nummer;sammeln=merker
    basis.set(werte)
    x=werte;links=s;b=netz.baum;ix=netz.ix
    feld??=new Uint8Array(b.length>>3)
    for(schritt=0;schritt<n;schritt++){
      einpassen(b,ix,x)
      if(schritt)for(let i=b.length-8;i>=0;i-=8){
        const l=b[i+6]
        if(l>=0)feld[i>>3]=feld[(i+8)>>3]|feld[l>>3]
        else{
          let f=0
          for(let j=-l-1;j<b[i+7];j++)f|=aktiv[ix[j]]
          feld[i>>3]=f
        }
      }
      bewegt=0;neu.fill(0)
      for(const {k} of netz.felder)pruefen(k,k)
      if(!bewegt)break
      // Kleine Korrekturen dürfen sich bei vielen beteiligten Dreiecken
      // nicht zu einem freien Weg quer durch das Muskelgewebe addieren.
      // Das Bezugsgitter vor dem Entfalten übt einen Rückstellzug aus.
      const schwelle=.00145
      if(schritt>=2)for(let i=0;i<x.length;i+=3)if(neu[i]){
        const dx=x[i]-basis[i],dy=x[i+1]-basis[i+1],dz=x[i+2]-basis[i+2]
        const d=dx*dx+dy*dy+dz*dz
        if(d>schwelle*schwelle){
          const l=Math.sqrt(d),f=.44*(l-schwelle)/l
          x[i]-=dx*f;x[i+1]-=dy*f;x[i+2]-=dz*f
        }
      }
      if(fest)for(let i=0;i<x.length;i+=3)if(neu[i]){
        if(fest.loesen(x[i],x[i+1],x[i+2],.00013,e))e.toArray(x,i)
      }
      aktiv.set(neu)
    }
    sammeln=null
  }

  // Nach Zeitinterpolation und Rundung nur die beim Aufzeichnen
  // ermittelten Kandidaten nachprüfen. Die sechs Eckpunkte werden
  // ausschließlich bei einem wirklichen Seitenwechsel bewegt.
  glaetten.ausschnitt=(werte,s,flaechen)=>{
    x=werte;links=s;schritt=0
    for(schritt=0;schritt<24;schritt++){
      bewegt=0;neu.fill(0)
      for(let j=0;j<flaechen.length;j+=2){
        const m=flaechen[j],n=flaechen[j+1]
        ids[0]=index[m]*3;ids[1]=index[m+1]*3;ids[2]=index[m+2]*3
        ids[3]=index[n]*3;ids[4]=index[n+1]*3;ids[5]=index[n+2]*3
        if(schritt&&!(aktiv[ids[0]]|aktiv[ids[1]]|aktiv[ids[2]]|aktiv[ids[3]]|aktiv[ids[4]]|aktiv[ids[5]]))continue
        paar()
      }
      if(!bewegt)break
      aktiv.set(neu)
    }
  }
  return glaetten
}
