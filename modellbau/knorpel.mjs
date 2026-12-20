import {Vector3,MathUtils,BufferGeometry,Float32BufferAttribute} from 'three'
const v=(...a)=>new Vector3(...a)
const weich=MathUtils.smoothstep
const kleinste=(a,b,c)=>Math.min(a,b)-Math.max(0,c-Math.abs(a-b))**2/(4*c)
const groesste=(a,b,c)=>-kleinste(-a,-b,c)

// Registrierung vor dem ersten Bild. Angepasst werden die Gelenkpartner
// verschiedener Präparate, niemals die bewegte Pose. Die Gelenküberzüge
// sind Rekonstruktionen, sie sind in den Knochen-STLs nicht segmentiert.
// Parameter lokal in mm, Rückgabe in m.
export function gelenkform(id,p,d){
  const {klein,k,seiten}=d,{arm:a,bein:b}=seiten[0]
  const u=p.clone().multiplyScalar(1000/k)
  const l=(a,b)=>a.distanceTo(b)*1000/k
  let dicke=0
  function polster(t){dicke=Math.max(dicke,t)}
  function gelenkkugel(c,r,innen,schicht,anteil=1){
    const o=u.clone().sub(c),abstand=o.length()
    if(abstand<.001)return
    const radius=innen?kleinste(abstand,r,1.8):groesste(abstand,r,1.8)
    u.addScaledVector(o,anteil*(radius/abstand-1))
    polster(schicht*anteil*(1-weich(Math.abs(radius-r),.55,3.8)))
  }
  function rolle(mitte,grenze,innen,schicht,anteil){
    const y=u.y-mitte,z=u.z
    const abstand=Math.hypot(y,z)
    if(!anteil||abstand<.001)return
    const radius=innen?kleinste(grenze,abstand,1.5):groesste(grenze,abstand,1.5)
    const w=anteil*(radius/abstand-1)
    u.y+=w*y;u.z+=w*z
    polster(anteil*schicht*(1-weich(Math.abs(radius-grenze),.35,2.95)))
  }
  const huft=klein?20:20.9,schulter=17.15
  if(id==='FEMUR_LEFT'){
    const y=l(b.H,b.K)
    const xx=u.x,zz=u.z
    const oben=1-weich(xx,9,24)
    if(u.y<37)gelenkkugel(v(),huft,true,1.26,oben*(1-weich(u.y,21,36)))
    if(u.y>y-76){
      const lat=1-weich(Math.abs(xx),27,37)
      const hinten=1-weich(zz,0,9)
      const rand=weich(u.y-y,-27,-4)
      // Kondylen und Patellagleitlager gehen vorn stetig ineinander über.
      const r=klein?22.65:21.44
      rolle(y,r,true,1.62,lat*rand*hinten)
      const vorn=weich(zz,13,22)*(1-weich(u.y-y,7,23))
      const q=klein?31.8:32.1
      u.z=MathUtils.lerp(zz,kleinste(zz,q,3),vorn)
      polster(1.59*vorn*weich(u.z,24,31)*lat*weich(u.y-y,-53,-20))
    }
  }else if(id==='HIP_LEFT'){
    const c=v(d.bind('upperleg01_L').x,d.bind('upperleg01_L').y,d.bind('upperleg01_L').z).multiplyScalar(1000/k)
    if(u.x<0)c.x*=-1
    gelenkkugel(c,huft+2.72,false,1.26)
  }else if(id==='TIBIA_LEFT'||id==='FIBULA_LEFT'){
    const y=l(b.K,b.F)
    if(id==='TIBIA_LEFT'&&u.y<46){
      const lat=1-weich(Math.abs(u.x),28,39)
      const mittig=1-weich(Math.abs(u.x),3,13)
      const ziel=(klein?26.1:27.5)-mittig*4.8
      u.y=MathUtils.lerp(u.y,groesste(u.y,ziel,2),lat)
      polster(1.61*lat*(1-weich(u.y,ziel+1,ziel+6)))
    }
    if(u.y>y-48){
      if(id==='FIBULA_LEFT')u.x+=(klein?5.0:1.6)*weich(u.y,y-48,y-17)
      const unten=1-weich(Math.abs(u.x),16,27)
      // Trochlea tali zwischen den Knöcheln.
      u.y=MathUtils.lerp(u.y,kleinste(u.y,y-11.6+.006*u.z*u.z,3),unten)
      polster(.95*unten*weich(u.y,y-16,y-11))
    }
  }else if(id==='PATELLA_LEFT'){
    u.z=groesste(u.z,-9.6,2)
    polster(1.83*(1-weich(u.z,-7,-2))*weich(u.y,-18,-9))
  }else if(id==='CALCANEUS_LEFT'){
    u.y-=1.4*weich(u.y,-29,-16)
  }else if(id==='INTERMEDIATE_CUNEIFORM_LEFT'){
    u.z-=(klein?1.5:2.55)*weich(u.z,62,74)
  }else if(id==='TALUS_LEFT'){
    // Die Sprungbeinrolle ist auch in der Frontalebene gewölbt.
    // Ohne die seitliche Rundung schneidet die Außenkante schon
    // bei geringer kombinierter Dorsalflexion und Kippung ins Schienbein.
    const kuppel=9.5-.048*u.z*u.z-.0092*u.x*u.x
    u.y=kleinste(u.y+11.1*weich(u.y,-23,-5),Math.max(-17.5,kuppel),2)
    polster(.93*weich(u.y,2.7,7))
  }else if(id==='HUMERUS'){
    const y=l(a.S,a.E)
    gelenkkugel(v(),schulter,true,1.02,1-weich(u.y,13,28))
    if(u.y>y-40){
      const t=weich(u.y-y,-14,-4)
      const rand=t*(1-weich(Math.abs(u.x),16,24))
      rolle(y,10.05+.72*weich(-u.x,3,11),true,.94,rand)
      const randHinten=weich(-u.z,1,6)*(1-weich(Math.abs(u.x+7),8,16))
      rolle(y,10.97,true,.85,randHinten*weich(u.y-y,-20,-11))
    }
  }else if(id==='SCAPULA_LEFT'){
    gelenkkugel(v(),schulter+2.57,false,1.02)
    if(u.x>0&&u.y>0)gelenkkugel(v(),schulter+5.25,false,0,weich(u.x,0,9))
  }else if(id==='ULNA'){
    rolle(0,14.32,false,1.17,1-weich(Math.abs(u.y),14.6,20))
  }else if(id==='RADIUS'){
    u.y=groesste(u.y,-3.18,1.1)
    polster(1.0*(1-weich(u.y,-2,2)))
    const end=l(a.kopf,a.ende)
    if(klein)u.y-=.91*weich(u.y,end-24,end-5)
    polster(.86*weich(u.y,end-4,end+2))
  }
  p.copy(u.multiplyScalar(k*.001))
  return dicke*k*.001
}

// Zusammenhängende Flächen auf den Gelenkenden. Der Abfall zum Rand
// folgt der registrierten Kontaktregion und läuft ins Periost aus.
export function ueberzug(geo,dicke){
  if(!dicke.some(a=>a>0))return
  const p=geo.attributes.position,n=geo.attributes.normal,index=geo.index.array
  const xyz=[],ix=[],belegt=new Map()
  function ecke(i){
    if(!belegt.has(i)){
      const a=v().fromBufferAttribute(p,i),b=v().fromBufferAttribute(n,i)
      belegt.set(i,xyz.length/3)
      xyz.push(...a.addScaledVector(b,Math.max(-.00016,dicke[i]-.00012)).toArray())
    }
    return belegt.get(i)
  }
  for(let i=0;i<index.length;i+=3){
    const a=index[i],b=index[i+1],c=index[i+2]
    if(dicke[a]+dicke[b]+dicke[c]>.000026)ix.push(ecke(a),ecke(b),ecke(c))
  }
  if(!ix.length)return
  const g=new BufferGeometry()
  g.setAttribute('position',new Float32BufferAttribute(xyz,3))
  g.setIndex(ix);g.computeVertexNormals()
  return g
}
