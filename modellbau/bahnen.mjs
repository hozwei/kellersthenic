import {Vector3,BufferGeometry,Float32BufferAttribute,Mesh,MeshStandardMaterial,DynamicDrawUsage,Color,DoubleSide} from 'three'
const v=(...a)=>new Vector3(...a)

// Interpolation zwischen mitbewegten Ansatz- und Umlenkpunkten.
// Die Tangente wird durch die kürzere der beiden Teilstrecken begrenzt.
// So bleibt sie endlich, auch wenn zwei Führungen fast zusammenfallen.
export function lauf(p,t,ziel=v()){
  const u=t*(p.length-1)
  const i=Math.min(p.length-2,Math.floor(u)),f=u-i
  const a=p[i],b=p[i+1],vor=p[i-1]??a,nach=p[i+2]??b
  const l=a.distanceTo(b),l0=a.distanceTo(vor),l2=b.distanceTo(nach)
  const k1=f*(1-f)**2*l/(l+l0||1)
  const k2=-(1-f)*f*f*l/(l+l2||1)
  return ziel.copy(a).lerp(b,f*f*(3-2*f))
    .addScaledVector(b,k1).addScaledVector(vor,-k1)
    .addScaledVector(nach,k2).addScaledVector(a,-k2)
}

export function weglaenge(p,n=(p.length-1)*4){
  const a=p[0].clone(),b=v()
  let l=0
  for(let i=1;i<=n;i++){
    lauf(p,i/n,b);l+=a.distanceTo(b);a.copy(b)
  }
  return l
}

// Eine fortlaufende Fläche je Gewebetyp. Die Topologie wird nur einmal
// erstellt, danach werden die gleichen Ringe und Materialpunkte bewegt.
export function bahnen(name){
  const flaeche=new BufferGeometry(),farbe=[],ix=[],teile=[]
  const material=new MeshStandardMaterial({roughness:.71,side:DoubleSide,vertexColors:true})
  const mesh=new Mesh(flaeche,material)
  mesh.name=name;mesh.frustumCulled=false
  const tabelle=new Map()
  function mantel(id,l,r,ton,aktualisieren,offen=false){
    const anfang=farbe.length/3,schritt=offen?r+1:r
    const c=new Color()
    for(let i=0;i<=l;i++)for(let j=0;j<schritt;j++){
      const wert=typeof ton==='function'?ton(i/l,j/r,c):ton
      c.set(wert);farbe.push(c.r,c.g,c.b)
      if(i===l||j===r)continue
      const a=anfang+i*schritt+j,b=anfang+i*schritt+(j+1)%schritt
      ix.push(a,b,a+schritt,b,b+schritt,a+schritt)
    }
    if(!offen)for(let j=1;j<r-1;j++){
      const z=anfang+l*r
      ix.push(anfang,anfang+j+1,anfang+j,z,z+j,z+j+1)
    }
    const meta={id,anfang,n:(l+1)*schritt,l,r:schritt}
    teile.push({aktualisieren,meta})
    tabelle.set(id,meta)
  }
  // Ein elliptischer Querschnitt dreht sich parallel zur lokalen
  // Tangente. Der breite Durchmesser wird an einer Knochenachse geführt.
  function strang(id,ton,punkte,breite,tiefe,orientierung,n=8,r=9){
    const o=v(),x=v(),y=v(),d=v(),tmp=v()
    const linie=Array.from({length:n+1},()=>v())
    mantel(id,n,r,ton,(a,start,daten,meta)=>{
      const p=punkte(daten)
      const pol=orientierung(daten,p)
      let l=0
      for(let i=0;i<=n;i++){
        lauf(p,i/n,linie[i])
        if(i)l+=linie[i].distanceTo(linie[i-1])
      }
      meta.laenge=l
      for(let i=0;i<=n;i++){
        const t=i/n
        d.subVectors(linie[Math.min(n,i+1)],linie[Math.max(i-1,0)]).normalize()
        if(!i)x.copy(pol)
        x.addScaledVector(d,-d.dot(x))
        if(x.lengthSq()<1e-8)x.set(Math.abs(d.x)<.8?1:0,Math.abs(d.x)<.8?0:1,0).cross(d)
        x.normalize();y.crossVectors(d,x).normalize()
        const b=typeof breite==='function'?breite(t,daten):breite
        const h=typeof tiefe==='function'?tiefe(t,daten):tiefe
        o.copy(linie[i])
        for(let j=0;j<r;j++){
          const winkel=2*Math.PI*j/r
          tmp.copy(o).addScaledVector(x,b*Math.cos(winkel)).addScaledVector(y,h*Math.sin(winkel))
            .toArray(a,3*(start+i*r+j))
        }
      }
    })
  }
  function aufbauen(){
    flaeche.setIndex(ix)
    flaeche.setAttribute('color',new Float32BufferAttribute(farbe,3))
    const pos=new Float32BufferAttribute(new Float32Array(farbe.length),3)
    pos.setUsage(DynamicDrawUsage)
    flaeche.setAttribute('position',pos)
    function stellen(d){
      for(const {aktualisieren,meta} of teile)aktualisieren(pos.array,meta.anfang,d,meta)
      pos.needsUpdate=true
      flaeche.computeVertexNormals()
    }
    return {mesh,tabelle,stellen}
  }
  return {mantel,strang,aufbauen}
}
