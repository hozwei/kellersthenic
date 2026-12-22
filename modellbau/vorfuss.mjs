import {Vector3,Matrix4,MathUtils} from 'three'
const stand=new WeakMap()
const x=new Vector3(1,0,0)
// Die Stellung ist eine feste Vorfußbeugung unter Last. In einem
// exportierten Clip bleibt sie konstant. Die Fußwurzel bewegt sich frei.
export function vorfussStellen(haut,klein,werte){
 let seiten=stand.get(haut)
 if(!werte&&!seiten)return
 if(!seiten){seiten={};stand.set(haut,seiten)}
 const k=klein?.91:1
 for(const seite of ['L','R']){
  const w=werte?.[seite]
  if(!w&&!seiten[seite])continue
  if(!seiten[seite]){
   const fuss=haut.skeleton.getBoneByName('foot_'+seite)
   const liste=[]
   fuss.getObjectByName('Schuh'+seite).traverse(m=>{
    if(!m.isMesh)return
    // Nur die unveränderlichen lokalen Matrizen benutzen. So bleibt
    // der Punktvergleich mit der Grundfigur unabhängig von der Pose.
    const a=new Matrix4()
    for(let o=m;o!==fuss;o=o.parent){
     if(o.matrixAutoUpdate)o.updateMatrix()
     a.premultiply(o.matrix)
    }
    const b=a.clone().invert()
    const g=m.geometry
    liste.push({a,b,g,p0:g.attributes.position.clone(),n0:g.attributes.normal.clone()})
   })
   seiten[seite]={liste}
  }
  const o=seiten[seite]
  if(w===o.w)continue
  o.w=w
  const schuh=haut.skeleton.getBoneByName('foot_'+seite).getObjectByName('Schuh'+seite)
  if(w)schuh.userData.vorfuss={y:w.y,z:w.z,winkel:w.winkel}
  else delete schuh.userData.vorfuss
  const p=new Vector3()
  for(const {a,b,g,p0,n0} of o.liste){
   const {position,normal}=g.attributes
   if(!w){
    position.array.set(p0.array)
    normal.array.set(n0.array)
   }else{
    const achse=new Vector3(0,w.y*k,w.z*k)
    for(let i=0;i<p0.count;i++){
     p.fromBufferAttribute(p0,i).applyMatrix4(a)
     const f=MathUtils.smoothstep(p.z/k,w.z-.016,w.z+.033)
     if(f>0){
      p.sub(achse).applyAxisAngle(x,f*w.winkel).add(achse).applyMatrix4(b)
      position.setXYZ(i,p.x,p.y,p.z)
     }else position.setXYZ(i,p0.getX(i),p0.getY(i),p0.getZ(i))
    }
    g.computeVertexNormals()
   }
   position.needsUpdate=normal.needsUpdate=true
   g.computeBoundingSphere()
   g.computeBoundingBox()
  }
 }
}
// Proximaler Rand der Zehengrundgelenke im CT-Referenzmaß.
// Starre Transformation pro Zehenstrahl um die jeweilige Querachse.
const koepfe=[
 [[-.034,.139,.818/.62],[-.034,.143,.818/.62],[-.036,.139,.68/.62],[-.040,.134],[-.043,.121]],
 [[-.033,.136],[-.036,.141,.643/.52],[-.037,.137],[-.041,.129],[-.044,.120]]
]
export function zehengelenk(haut,seite,id,m,k,klein){
 const w=stand.get(haut)?.[seite]?.w
 if(!w||!id.startsWith('PHALANGE_FOOT_'))return m
 const [y,z,anteil=1]=koepfe[+klein][+id.at(-1)-1]
 const r=new Matrix4().makeRotationX(w.winkel*anteil)
 const ort=new Vector3(0,y*k,z*k)
 const delta=ort.clone().sub(ort.clone().applyMatrix4(r))
 return m.multiply(r.setPosition(delta))
}
