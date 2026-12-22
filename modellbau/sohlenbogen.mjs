import {Vector3,BufferGeometry,Float32BufferAttribute} from 'three'

// Gilt für den in figur.mjs gebauten Schuh mit 11 Querringen und
// 24 Punkten pro Ring. An jeder Ecke der Abrolllinie einen tangential
// anschließenden quadratischen Bogen einziehen. Die obere Kante der
// weißen Sohle folgt weiterhin der ursprünglichen Kontur des Schuhs.
function ballen(sohle){
  const g=sohle.geometry,p=g.attributes.position
  if(p.count!==11*24||g.index.count!==1572)return
  const punkt=(j,i)=>new Vector3().fromBufferAttribute(p,24*j+i)
  const ort=[],ix=[]
  function ring(fn){
    const j=ort.length/72
    for(let i=0;i<24;i++){
      ort.push(...fn(i).toArray())
      const a=j*24+i,b=j*24+(i+1)%24
      if(j)ix.push(a-24,a,b,b,b-24,a-24)
    }
  }
  for(let j=0;j<=5;j++)ring(i=>punkt(j,i))
  for(let j=6;j<10;j++){
    const z=punkt(j,0).z
    const a=Math.min(.5,.010/(z-punkt(j-1,0).z))
    const b=j===9?1:Math.min(.5,.010/(punkt(j+1,0).z-z))
    for(let r=0;r<=(j===9?12:6);r++){
      const t=r/(j===9?12:6),l=(1-t)**2*a,h=t*t*b
      ring(i=>{
        const m=punkt(j,i),v=punkt(j-1,i),w=punkt(j+1,i)
        const glatt=m.clone().multiplyScalar(1-l-h).addScaledVector(v,l).addScaledVector(w,h)
        const e=glatt.z-z
        const alt=e>0?m.lerp(w,e/(w.z-z)):m.lerp(v,e/(v.z-z))
        return alt.lerp(glatt,Math.max(0,-Math.cos(i*Math.PI/12)))
      })
    }
  }
  const ende=ort.length/3-24
  for(let i=1;i<23;i++)ix.push(0,i,i+1,ende,ende+i+1,ende+i)
  const neu=new BufferGeometry()
  neu.setAttribute('position',new Float32BufferAttribute(ort,3))
  neu.setIndex(ix)
  neu.computeVertexNormals()
  sohle.geometry=neu
  sohle.userData.abrollsohle=1
}

// Vor dem Aufbau der Gelenkbahnen und der Kollisionsnetze einmalig
// anwenden. Bereits unterteilte Sohlen bleiben unverändert.
export function ballensohlen(haut){
  for(const s of ['L','R']){
    const fuss=haut.skeleton.getBoneByName('foot_'+s)
    ballen(fuss.getObjectByName('Schuh'+s).children[0])
  }
}
