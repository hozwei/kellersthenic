import {Vector3} from 'three'
import {treffen} from './kollision.mjs'

// Die Kontaktliste einer gespeicherten Bewegung kann eine Falte
// zwischen zwei ihrer Abtastpunkte verfehlen. Eine stark zurückgelegte
// Kante dient nur als Hinweis. Erst der tatsächliche Durchtritt zweier
// Dreiecke löst eine Korrektur aus.
export function faltenprobe({index,anzahl}){
  const erster=new Int32Array(anzahl).fill(-1)
  const weiter=new Int32Array(index.length)
  for(let i=0;i<index.length;i++){
    const a=index[i]
    weiter[i]=erster[a];erster[a]=i
  }
  const paare=[]
  for(let i=0;i<index.length;i++){
    const a=index[i],b=index[i%3===2?i-2:i+1]
    if(a>=b)continue
    for(let j=erster[b];j>=0;j=weiter[j]){
      if(index[j%3===2?j-2:j+1]!==a)continue
      paare.push(i-i%3,j-j%3)
      break
    }
  }
  const kanten=Uint32Array.from(paare)
  const norm=new Float64Array(index.length)
  const flaeche=()=>({a:new Vector3(),b:new Vector3(),c:new Vector3(),n:new Vector3()})
  const links=flaeche(),rechts=flaeche()
  function laden(t,x,i){
    t.a.fromArray(x,index[i]*3)
    t.b.fromArray(x,index[i+1]*3)
    t.c.fromArray(x,index[i+2]*3)
    t.n.fromArray(norm,i)
  }
  const feld=new Set(),fund=new Set()
  return function pruefen(x,kandidaten){
    for(let i=0;i<index.length;i+=3){
      const o=index[i]*3,a=index[i+1]*3,b=index[i+2]*3
      const u=x[a]-x[o],v=x[a+1]-x[o+1],w=x[a+2]-x[o+2]
      const r=x[b]-x[o],s=x[b+1]-x[o+1],t=x[b+2]-x[o+2]
      const nx=v*t-w*s,ny=w*r-u*t,nz=u*s-v*r
      const f=1/(Math.sqrt(nx*nx+ny*ny+nz*nz)||1)
      norm[i]=nx*f;norm[i+1]=ny*f;norm[i+2]=nz*f
    }
    fund.clear()
    // Die Projektion auf den Knochen kann auch eine flache Falte
    // wieder schließen. In der Aufnahmeliste bekannte Paare deshalb
    // nach dem letzten Kontakt unabhängig vom Winkel nachprüfen.
    if(kandidaten)for(let k=0;k<kandidaten.length;k+=2){
      const a=kandidaten[k],b=kandidaten[k+1]
      laden(links,x,a);laden(rechts,x,b)
      if(treffen(links,rechts))fund.add(Math.min(a,b)*1048576+Math.max(a,b))
    }
    for(let k=0;k<kanten.length;k+=2){
      const a=kanten[k],b=kanten[k+1]
      const dot=norm[a]*norm[b]+norm[a+1]*norm[b+1]+norm[a+2]*norm[b+2]
      if(dot>-.90)continue
      feld.clear()
      for(const i of [a,b])for(let j=i;j<i+3;j++){
        for(let l=erster[index[j]];l>=0;l=weiter[l])feld.add(l-l%3)
      }
      for(const i of feld){
        laden(links,x,i)
        for(const j of feld){
          if(j<=i)continue
          laden(rechts,x,j)
          if(treffen(links,rechts))fund.add(i*1048576+j)
        }
      }
    }
    if(!fund.size)return
    const plan=new Uint32Array(2*fund.size)
    let k=0
    for(const z of fund){
      plan[k++]=Math.floor(z/1048576)
      plan[k++]=z%1048576
    }
    return plan
  }
}

// Beim Entfalten jeden zusammenhängenden Abschnitt zuerst als Ganzes
// an der festen Oberfläche entlangführen. Zwischen zwei Knochen können
// am anderen Rand wieder einzelne Punkte aufliegen. Erst dort und erst
// zum Schluss den unvermeidbaren Unterschied der Kontaktwege zulassen.
export function auflegen(x,index,plan,fest){
  const teil=new Map()
  for(let k=0;k<plan.length;k+=2){
    let gruppe=new Set()
    for(let i=0;i<6;i++){
      const j=3*index[plan[k+(i>=3?1:0)]+i%3]
      let alt=teil.get(j)
      if(alt===gruppe)continue
      if(!alt){
        gruppe.add(j);teil.set(j,gruppe)
      }else{
        if(alt.size>gruppe.size)[gruppe,alt]=[alt,gruppe]
        for(const z of alt){gruppe.add(z);teil.set(z,gruppe)}
      }
    }
  }
  const ziel=new Vector3(),weg=new Vector3(),p=new Vector3()
  for(const gruppe of new Set(teil.values())){
    for(let r=0;r<3;r++){
      weg.set(0,0,0)
      for(const i of gruppe){
        p.fromArray(x,i)
        if(fest.loesen(p.x,p.y,p.z,.000034,ziel)){
          ziel.sub(p)
          if(ziel.lengthSq()>weg.lengthSq())weg.copy(ziel)
        }
      }
      if(weg.lengthSq()<1e-12)break
      for(const i of gruppe)p.fromArray(x,i).add(weg).toArray(x,i)
    }
    for(const i of gruppe){
      p.fromArray(x,i)
      if(fest.loesen(p.x,p.y,p.z,.000034,ziel))ziel.toArray(x,i)
    }
  }
}
