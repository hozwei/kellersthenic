// Räumlicher Test für lange Bildfolgen. Die volle Genauigkeit der
// Float32-Koordinaten bleibt erhalten. Der Baum grenzt nur die Suche ein.
// Die Punktprobe, die drei Richtungen und das Schnittkriterium entsprechen
// dem Einzeltest in gewebetest.mjs und Netz in kollision.mjs.
import {Ray,Triangle,Vector3} from 'three'
import {treffen} from './kollision.mjs'
import {baum,einpassen} from './gleitflaechen.mjs'

const eps=1e-7
const achsen=['x','y','z'].map(k=>{
  const r=new Vector3(.0361,.0113,.0217)
  r[k]=1
  return r.normalize()
})

export function netzprobe(g){
  const index=g.index.array
  if(!(g.attributes.position.array instanceof Float32Array)||g.attributes.position.itemSize!==3){
    throw Error('Netzprobe benötigt jeweils drei Float32-Koordinaten pro Punkt')
  }
  const {baum:b,ix}=baum([{erster:0,ende:index.length,von:0,bis:g.attributes.position.count}],index,g.attributes.position.array)
  const box={},grenzen=new Float32Array(ix.length*2)
  const flaeche=()=>({a:new Vector3(),b:new Vector3(),c:new Vector3(),n:new Vector3()})
  const links=flaeche(),rechts=flaeche()
  const hilfe=new Vector3(),p=new Vector3(),q=new Vector3()
  const strahl=new Ray(),treffer=[],tri=new Triangle()
  let x,ox,oy,m
  // Konservative Projektion auf die xy-Ebene. Jede von einem
  // Dreiecksquader überdeckte Zelle enthält dessen Index.
  const aufloesung=368
  let erste=new Int32Array(0),folge=new Int32Array(0)
  function raster(){
    const w=aufloesung
    ox=1-w*box.x;oy=1-w*box.y
    m=Math.ceil((box.X-box.x)*w)+3
    const n=m*(Math.ceil((box.Y-box.y)*w)+3)
    if(erste.length<n)erste=new Int32Array(2*n)
    erste.fill(0,0,n)
    let k=2
    for(let i=0;i<ix.length;i+=3){
      const j=2*i
      const x0=Math.floor(ox+w*grenzen[j]),x1=Math.floor(ox+w*grenzen[j+3])
      const y0=Math.floor(oy+w*grenzen[j+1]),y1=Math.floor(oy+w*grenzen[j+4])
      const laenge=k+2*(x1-x0+1)*(y1-y0+1)
      if(laenge>folge.length){
        const neu=new Int32Array(Math.max(2*laenge,4*ix.length))
        neu.set(folge);folge=neu
      }
      for(let y=y0*m;y<=y1*m;y+=m)for(let f=y+x0;f<=y+x1;f++){
        folge[k]=i;folge[k+1]=erste[f];erste[f]=k;k+=2
      }
    }
  }
  function update(){
    x=g.attributes.position.array
    einpassen(b,ix,x)
    box.x=b[0];box.y=b[1];box.z=b[2]
    box.X=b[3];box.Y=b[4];box.Z=b[5]
    // Die letzte Ebene hat bis zu fünf Dreiecke pro Blatt.
    for(let i=0;i<ix.length;i+=3){
      const a=ix[i],h=ix[i+1],c=ix[i+2]
      for(let j=0;j<3;j++){
        grenzen[2*i+j]=Math.min(x[a+j],x[h+j],x[c+j])
        grenzen[2*i+3+j]=Math.max(x[a+j],x[h+j],x[c+j])
      }
    }
    raster()
  }
  update()
  function laden(t,i){
    t.a.fromArray(x,ix[i])
    t.b.fromArray(x,ix[i+1])
    t.c.fromArray(x,ix[i+2])
    if(t.n)t.n.subVectors(t.b,t.a).cross(hilfe.subVectors(t.c,t.a)).normalize()
  }
  function getrennt(a,i,c,j){
    return a[i]>c[j+3]||a[i+3]<c[j]||a[i+1]>c[j+4]||a[i+4]<c[j+1]||a[i+2]>c[j+5]||a[i+5]<c[j+2]
  }
  // Gleiche Toleranz wie in treffen(). Nur Paare, bei denen je
  // mindestens ein Punkt beiderseits der anderen Ebene liegt, können
  // sich durchdringen. Die Flächen erst danach vollständig laden.
  const normalen=new Float64Array(ix.length)
  function seitenwechsel(i,j){
    const l=ix[i],a=ix[j],h=ix[j+1],c=ix[j+2]
    const u=x[l],v=x[l+1],w=x[l+2],nx=normalen[i],ny=normalen[i+1],nz=normalen[i+2]
    const d=(x[a]-u)*nx+(x[a+1]-v)*ny+(x[a+2]-w)*nz
    const e=(x[h]-u)*nx+(x[h+1]-v)*ny+(x[h+2]-w)*nz
    const f=(x[c]-u)*nx+(x[c+1]-v)*ny+(x[c+2]-w)*nz
    return Math.min(d,e,f)<-eps&&Math.max(d,e,f)>eps
  }
  function selbst(melden){
    for(let i=0;i<ix.length;i+=3){
      laden(links,i)
      links.n.toArray(normalen,i)
    }
    // Jedes ungeordnete Paar höchstens einmal. Auch Dreiecke mit einem
    // gemeinsamen Scheitel brauchen die Prüfung auf einen Durchtritt.
    function paar(i,j){
      const a=b[i+6],c=b[j+6]
      if(i!==j&&getrennt(b,i,b,j))return
      if(a>=0&&i===j){
        paar(i+8,i+8);paar(i+8,a);paar(a,a)
      }else if(a>=0&&(c<0||b[i+7]-i>b[j+7]-j)){
        paar(i+8,j);paar(a,j)
      }else if(c>=0){
        paar(i,j+8);paar(i,c)
      }else{
        for(let l=-a-1;l<b[i+7];l+=3){
          for(let r=i===j?l+3:-c-1;r<b[j+7];r+=3){
            if(getrennt(grenzen,2*l,grenzen,2*r))continue
            if(!seitenwechsel(l,r)||!seitenwechsel(r,l))continue
            laden(links,l)
            laden(rechts,r)
            if(treffen(links,rechts))melden()
          }
        }
      }
    }
    paar(0,0)
  }

  // Dieselbe Vorprobe wie schnittzahl(). Beim Grenzfall sind
  // die drei unabhängigen Schrägstrahlen entscheidend.
  function moeglich(){
    const {x:a,y:h,z:c}=p
    let innen=false
    const zelle=Math.floor(ox+aufloesung*a)+m*Math.floor(oy+aufloesung*h)
    for(let k=erste[zelle];k;k=folge[k+1]){
      const i=folge[k],j=2*i
      if(a<grenzen[j]||a>grenzen[j+3]||h<grenzen[j+1]||h>grenzen[j+4]||c>grenzen[j+5])continue
      const o=ix[i],s=ix[i+1],t=ix[i+2]
      const dx=a-x[o],dy=h-x[o+1]
      const ux=x[s]-x[o],uy=x[s+1]-x[o+1],vx=x[t]-x[o],vy=x[t+1]-x[o+1]
      const det=ux*vy-vx*uy
      if(Math.abs(det)<1e-16)return true
      const u=(dx*vy-dy*vx)/det,v=(dy*ux-dx*uy)/det
      if(u< -1e-8||v< -1e-8||u+v>1+1e-8)continue
      if(u<1e-8||v<1e-8||u+v>1-1e-8)return true
      if(x[o+2]+u*(x[s+2]-x[o+2])+v*(x[t+2]-x[o+2])>=c)innen=!innen
    }
    return innen
  }
  function schneidet(h,i,d){
    const lo=Math.max((h[i]-p.x)/d.x,(h[i+1]-p.y)/d.y,(h[i+2]-p.z)/d.z)
    const hi=Math.min((h[i+3]-p.x)/d.x,(h[i+4]-p.y)/d.y,(h[i+5]-p.z)/d.z)
    return hi>=lo&&hi>=-eps
  }
  function innen(){
    if(p.x<=b[0]+eps||p.x>=b[3]-eps||p.y<=b[1]+eps||p.y>=b[4]-eps||p.z<=b[2]+eps||p.z>=b[5]-eps)return false
    for(const d of achsen){
      strahl.direction.copy(d)
      strahl.origin.copy(p).addScaledVector(d,-2*eps)
      treffer.length=0
      for(let k=0;k<b.length;){
        const l=b[k+6]
        if(!schneidet(b,k,d)){k=l<0?k+8:b[k+7];continue}
        if(l<0)for(let i=-l-1;i<b[k+7];i+=3){
          if(!schneidet(grenzen,2*i,d))continue
          laden(tri,i)
          if(strahl.intersectTriangle(tri.a,tri.b,tri.c,false,q))treffer.push(q.distanceTo(p))
        }
        k+=8
      }
      treffer.sort((a,b)=>a-b)
      if(!treffer.length||treffer[0]<=2*eps)return false
      let n=1
      for(let i=1;i<treffer.length;i++)if(treffer[i]-treffer[i-1]>eps)n++
      if(n%2===0)return false
    }
    return true
  }
  // Ein einziger näherer Punkt schließt ein neues Maximum aus.
  // Nur mögliche Rekordpunkte benötigen alle drei Innenproben.
  function tiefe(bisher){
    let d2=Infinity
    for(let k=0;k<b.length;){
      const dx=Math.max(0,b[k]-p.x,p.x-b[k+3])
      const dy=Math.max(0,b[k+1]-p.y,p.y-b[k+4])
      const dz=Math.max(0,b[k+2]-p.z,p.z-b[k+5])
      const l=b[k+6]
      if(dx*dx+dy*dy+dz*dz>=d2){k=l<0?k+8:b[k+7];continue}
      if(l<0)for(let i=-l-1;i<b[k+7];i+=3){
        laden(tri,i)
        tri.closestPointToPoint(p,q)
        d2=Math.min(d2,p.distanceToSquared(q))
        if(d2<=bisher*bisher)return 0
      }
      k+=8
    }
    return Math.sqrt(d2)
  }
  function eindringen({punkte:v,von,bis},bisher=0){
    let wert=bisher
    for(let i=von;i<bis;i+=3){
      if(v[i]<b[0]||v[i]>b[3]||v[i+1]<b[1]||v[i+1]>b[4]||v[i+2]<b[2]||v[i+2]>b[5])continue
      p.fromArray(v,i)
      if(!moeglich())continue
      const d=tiefe(wert)
      if(d>wert&&innen())wert=d
    }
    return wert
  }
  return {box,update,selbst,eindringen}
}
