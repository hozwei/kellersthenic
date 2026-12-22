// Weltkoordinaten in Metern. Ein reiner Kontakt ohne Seitenwechsel ist
// keine Durchdringung. Die Hüllquader dienen nur der Vorauswahl.
import {Vector3,Ray,Triangle} from 'three'
const v=()=>new Vector3()
const eps=1e-7
const achsen=['x','y','z']
function hülle(o,a,b,c){
  o.x=Math.min(a.x,b.x,c.x);o.X=Math.max(a.x,b.x,c.x)
  o.y=Math.min(a.y,b.y,c.y);o.Y=Math.max(a.y,b.y,c.y)
  o.z=Math.min(a.z,b.z,c.z);o.Z=Math.max(a.z,b.z,c.z)
}
function schnitt(a,b){
  return a.x<=b.X&&b.x<=a.X&&a.y<=b.Y&&b.y<=a.Y&&a.z<=b.Z&&b.z<=a.Z
}
function seite(n,a,b){
  return n.x*(a.x-b.x)+n.y*(a.y-b.y)+n.z*(a.z-b.z)
}
function abstand(d,e,f,tol){
  return Math.min(d,e,f)<-tol&&Math.max(d,e,f)>tol
}
// Schnitt beider Dreiecke mit der jeweiligen Gegenebene auf die stabilste
// Achse projizieren. Nur ein gemeinsames offenes Intervall zählt.
function intervall(t,k,d,e,f,out){
  let a=t.a[k],b=t.b[k],c=t.c[k]
  if(d*e>0){[a,c]=[c,a];[d,f]=[f,d]}
  else if(d*f>0||d===0){[a,b]=[b,a];[d,e]=[e,d]}
  const i=a+(b-a)*d/(d-e),j=a+(c-a)*d/(d-f)
  out[0]=Math.min(i,j);out[1]=Math.max(i,j)
}
const u=[0,0],w=[0,0],richtung=v()
export function treffen(a,b){
  const n=a.n,m=b.n
  const d=seite(n,b.a,a.a),e=seite(n,b.b,a.a),f=seite(n,b.c,a.a)
  if(!abstand(d,e,f,eps))return false
  const l=seite(m,a.a,b.a),p=seite(m,a.b,b.a),r=seite(m,a.c,b.a)
  if(!abstand(l,p,r,eps))return false
  richtung.crossVectors(n,m)
  const x=Math.abs(richtung.x),y=Math.abs(richtung.y),z=Math.abs(richtung.z)
  const k=x>=y&&x>=z?'x':y>=z?'y':'z'
  intervall(a,k,l,p,r,u);intervall(b,k,d,e,f,w)
  return Math.min(u[1],w[1])-Math.max(u[0],w[0])>eps
}
function auffrischen(t){
  if(t.a){
    hülle(t,t.a,t.b,t.c)
    t.n.subVectors(t.b,t.a).cross(richtung.subVectors(t.c,t.a)).normalize()
    return
  }
  t.x=t.y=t.z=Infinity;t.X=t.Y=t.Z=-Infinity
  for(const a of t.kinder){
    auffrischen(a)
    t.x=Math.min(t.x,a.x);t.X=Math.max(t.X,a.X)
    t.y=Math.min(t.y,a.y);t.Y=Math.max(t.Y,a.Y)
    t.z=Math.min(t.z,a.z);t.Z=Math.max(t.Z,a.Z)
  }
}
function baum(liste){
  if(liste.length<=5)return {kinder:liste}
  const min=v().setScalar(Infinity),max=v().setScalar(-Infinity)
  for(const t of liste){min.min(t.a).min(t.b).min(t.c);max.max(t.a).max(t.b).max(t.c)}
  const {x,y,z}=max.sub(min),k=x>=y&&x>=z?'x':y>=z?'y':'z'
  for(const t of liste)t.mitte=t.a[k]+t.b[k]+t.c[k]
  liste.sort((a,b)=>a.mitte-b.mitte)
  const h=liste.length>>1
  return {kinder:[baum(liste.slice(0,h)),baum(liste.slice(h))]}
}
function paare(a,b,melden){
  if(a===b){
    if(a.a)return false
    for(let i=0;i<a.kinder.length;i++)for(let j=i;j<a.kinder.length;j++){
      if(paare(a.kinder[i],a.kinder[j],melden))return true
    }
  }else if(schnitt(a,b)){
    if(a.a&&b.a)return treffen(a,b)&&melden(a,b)
    if(!a.a&&(b.a||a.X-a.x+a.Y-a.y+a.Z-a.z>b.X-b.x+b.Y-b.y+b.Z-b.z)){
      for(const teil of a.kinder)if(paare(teil,b,melden))return true
    }else{
      for(const teil of b.kinder)if(paare(a,teil,melden))return true
    }
  }
  return false
}
function innen(p,b,kappen){
  if(p.x<=b.x+eps||p.x>=b.X-eps||p.y<=b.y+eps||p.y>=b.Y-eps||p.z<=b.z+eps||p.z>=b.Z-eps)return false
  // Mehrere Richtungen vermeiden Scheintreffer an offenen Kanten.
  const ray=new Ray(p.clone()),hit=v()
  for(const k of achsen){
    const hits=[]
    ray.direction.set(.0361,.0113,.0217)[k]=1
    ray.direction.normalize()
    ray.origin.copy(p).addScaledVector(ray.direction,-2*eps)
    function besuche(t){
      let lo=-Infinity,hi=Infinity
      for(const a of achsen){
        lo=Math.max(lo,(t[a]-p[a])/ray.direction[a])
        hi=Math.min(hi,(t[a.toUpperCase()]-p[a])/ray.direction[a])
      }
      if(hi<lo||hi< -eps)return
      if(t.a){
        if(ray.intersectTriangle(t.a,t.b,t.c,false,hit))hits.push(hit.distanceTo(p))
      }else for(const c of t.kinder)besuche(c)
    }
    besuche(b)
    if(kappen)for(const [a,b,c] of kappen){
      if(ray.intersectTriangle(a,b,c,false,hit))hits.push(hit.distanceTo(p))
    }
    hits.sort((a,b)=>a-b)
    if(!hits.length||hits[0]<=2*eps||hits.filter((a,j)=>!j||a-hits[j-1]>eps).length%2===0)return false
  }
  return true
}
export class Netz {
  constructor(mesh){
    this.mesh=mesh
    this.punkte=Array.from({length:mesh.geometry.attributes.position.count},v)
    this.update()
    const {index}=mesh.geometry
    const liste=[]
    for(let i=0;i<(index?.count??this.punkte.length);i+=3){
      const ids=[i,i+1,i+2].map(j=>index?index.getX(j):j)
      const [a,b,c]=ids.map(j=>this.punkte[j])
      liste.push({a,b,c,n:v(),ids,i:i/3})
    }
    this.proben=Array.from({length:Math.min(12,liste.length)},(_,i)=>liste[Math.floor(i*liste.length/12)])
    this.box=baum(liste)
    auffrischen(this.box)
  }
  update(){
    const m=this.mesh
    for(let j=0;j<this.punkte.length;j++)m.getVertexPosition(j,this.punkte[j]).applyMatrix4(m.matrixWorld)
    if(this.box)auffrischen(this.box)
  }
  // Der Abstand hat das Vorzeichen der nach außen weisenden Fläche.
  // Nur im lokalen Kontaktbereich eines orientierten Netzes abfragen.
  naechste(p,radius=Infinity){
    const tri=new Triangle(),q=v(),hit=v(),delta=v()
    let treffer,r2=radius*radius
    function suche(t){
      const x=Math.max(0,t.x-p.x,p.x-t.X),y=Math.max(0,t.y-p.y,p.y-t.Y),z=Math.max(0,t.z-p.z,p.z-t.Z)
      if(x*x+y*y+z*z>=r2)return
      if(t.kinder){for(const k of t.kinder)suche(k);return}
      tri.a=t.a;tri.b=t.b;tri.c=t.c
      const d=tri.closestPointToPoint(p,q).distanceToSquared(p)
      if(d<r2){r2=d;hit.copy(q);treffer=t}
    }
    suche(this.box)
    if(!treffer)return
    delta.subVectors(p,hit)
    const s=delta.dot(treffer.n)<0?-1:1
    const n=r2>1e-18?delta.normalize().multiplyScalar(s):treffer.n.clone()
    return {flaeche:treffer,d:s*Math.sqrt(r2),punkt:hit,n}
  }
  enthaelt(p){return innen(p,this.box,this.kappen)}
  kontakte(b,melden){return paare(this.box,b.box,melden)}
  selbst(melden){
    return paare(this.box,this.box,melden)
  }
  ueberlappt(b){return schnitt(this.box,b.box)}
  schneidet(b){
    if(!schnitt(this.box,b.box))return false
    if(paare(this.box,b.box,()=>true))return 'Schnitt'
    // Auch ganz eingebettete Körper ohne Durchtritt finden.
    const a=this.box,c=b.box
    if(Math.min(a.X,c.X)-Math.max(a.x,c.x)<=eps||Math.min(a.Y,c.Y)-Math.max(a.y,c.y)<=eps||
       Math.min(a.Z,c.Z)-Math.max(a.z,c.z)<=eps)return false
    const p=v()
    // Für offene Körpernetze dieselben beweglichen Abschlussflächen
    // wie bei der Innenprüfung an Hals und Schuhschäften einsetzen.
    for(const [netz,ziel] of [[this,b],[b,this]]){
      if(ziel.enthaelt(netz.punkte[0]))return 'Innen'
      for(const t of netz.proben){
        p.copy(t.a).add(t.b).add(t.c).divideScalar(3)
        if(ziel.enthaelt(p))return 'Innen'
      }
    }
    // Deckungsgleiche bzw. achsenparallele Körper mit gemeinsamer Innenzone.
    p.set((Math.max(a.x,c.x)+Math.min(a.X,c.X))/2,(Math.max(a.y,c.y)+Math.min(a.Y,c.Y))/2,
      (Math.max(a.z,c.z)+Math.min(a.Z,c.Z))/2)
    if(this.enthaelt(p)&&b.enthaelt(p))return 'Innen'
    return false
  }
}
