import {MathUtils,Matrix4,Vector3} from 'three'

// Dünne Knochenplatten haben zwei Kontaktflächen. Allein der Weg
// zur nächsten Fläche kann in der Plattenmitte seine Richtung wechseln.
// Die Brustkorb- und Rückenseite des Schulterblatts werden getrennt
// abgetastet. Der Rand geht weich in die freie Gleitbewegung über.
const ventral=new Set([1459,1504,1456,1446,1447,1464])
const dorsal=new Set([1500,1507,1508,1513,1520,1521,1532,1536,1537,1554,9001])
const weich=MathUtils.smoothstep

export function gleitlager(objekt,teile){
  const g=objekt.geometry,position=g.attributes.position
  const schritt=.0015,breite=160,hoehe=132
  const c=3/Math.sqrt(13),s=2/Math.sqrt(13)
  const p=new Vector3()
  const raum=Array.from({length:position.count},(_,i)=>{
    p.fromBufferAttribute(position,i)
    return {x:116+(c*p.x+s*p.z)/schritt,y:89+p.y/schritt,w:c*p.z-s*p.x}
  })
  const hinten=new Float32Array(breite*hoehe).fill(Infinity)
  const vorn=new Float32Array(breite*hoehe).fill(-Infinity)
  const ix=g.index.array
  for(let i=0;i<ix.length;i+=3){
    const a=raum[ix[i]],b=raum[ix[i+1]],d=raum[ix[i+2]]
    const x0=Math.max(0,Math.ceil(Math.min(a.x,b.x,d.x)))
    const y0=Math.max(0,Math.ceil(Math.min(a.y,b.y,d.y)))
    const x1=Math.min(breite-1,Math.floor(Math.max(a.x,b.x,d.x)))
    const y1=Math.min(hoehe-1,Math.floor(Math.max(a.y,b.y,d.y)))
    const u=b.x-a.x,v=b.y-a.y,r=d.x-a.x,t=d.y-a.y
    const det=u*t-r*v
    if(Math.abs(det)<1e-8)continue
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
      const j=((x-a.x)*t-(y-a.y)*r)/det,k=(u*(y-a.y)-v*(x-a.x))/det
      if(j<0||k<0||j+k>1)continue
      const w=a.w+j*(b.w-a.w)+k*(d.w-a.w)
      const n=y*breite+x
      hinten[n]=Math.min(hinten[n],w)
      vorn[n]=Math.max(vorn[n],w)
    }
  }

  // Abseits der Platte die tangentiale Führung über wenige Millimeter
  // auslaufen lassen. Jeder Eintrag wird nur beim Laden berechnet.
  const rand=10
  function polster(feld,sinn){
    const z=new Float32Array(feld.length).fill(-.09)
    for(let y=rand;y<hoehe-rand;y++)for(let x=rand;x<breite-rand;x++){
      const n=y*breite+x
      for(let u=-rand;u<=rand;u++)for(let v=-rand;v<=rand;v++){
        const w=sinn*feld[n+u+v*breite]
        if(!Number.isFinite(w))continue
        const d2=u*u+v*v
        z[n]=Math.max(z[n],w-.00036*d2)
      }
    }
    return z
  }
  const vor=polster(vorn,1),rueck=polster(hinten,-1)
  const index=teile.filter(t=>dorsal.has(t.id)||ventral.has(t.id))
  const inv=new Matrix4(),normal=new Vector3()
  return function auflegen(x,ruhe){
    const pose=ruhe?objekt.ruhelage:objekt.matrix
    inv.copy(pose).invert()
    normal.set(-s,0,c).transformDirection(pose)
    for(const {von,bis,id} of index){
      const seite=ventral.has(id)?1:-1,z=seite>0?vor:rueck
      for(let i=3*von;i<3*bis;i+=3){
        p.fromArray(x,i).applyMatrix4(inv)
        if(p.y>.026||p.y<-.12||p.x>-.001||p.x<-.13)continue
        const u=116+(c*p.x+s*p.z)/schritt,v=89+p.y/schritt
        if(u<1||v<1||u>=breite-1||v>=hoehe-1)continue
        const l=Math.floor(u),j=Math.floor(v),n=j*breite+l
        const a=MathUtils.lerp(z[n],z[n+1],u-l),b=MathUtils.lerp(z[n+breite],z[n+breite+1],u-l)
        const tiefe=MathUtils.lerp(a,b,v-j)+.00164-seite*(c*p.z-s*p.x)
        if(tiefe<=0||tiefe>.023)continue
        const ansatz=weich(-p.x,.004,.028)*(1-weich(p.y,-.002,.021))
        const von=seite>0?rueck:vor
        const links=MathUtils.lerp(von[n],von[n+1],u-l),rechts=MathUtils.lerp(von[n+breite],von[n+breite+1],u-l)
        const gegen=MathUtils.lerp(links,rechts,v-j)+seite*(c*p.z-s*p.x)
        const rand=weich(gegen,-.009,.0001)*weich(tiefe+gegen,-.005,.002)
        const verschiebung=seite*Math.min(.008,tiefe)*ansatz*rand*(1-weich(tiefe,.008,.023))
        x[i]+=normal.x*verschiebung
        x[i+1]+=normal.y*verschiebung
        x[i+2]+=normal.z*verschiebung
      }
    }
  }
}
