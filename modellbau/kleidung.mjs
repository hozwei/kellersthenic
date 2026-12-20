import * as T from 'three'
import {v} from './bauen.mjs'

// Die Schnittlinien werden vor dem Skinning in das Körpernetz geschnitten.
// Stoff und Haut teilen sich dort dieselben Positionen und Knochengewichte.
export function schnittmuster(joints,s,klein){
  const haut=0xbfc6cc,hose=0x263344,bund=0x192735
  const trikot=klein?0x126764:0x214759,saum=klein?0x0d4649:0x172f40
  const arm=joints['upperarm01.L'].p
  const richtung=joints['lowerarm01.L'].p.clone().sub(arm)
  const laenge=richtung.length()
  richtung.normalize()
  const taille=joints.root.p.y+.111*s
  const bein=(klein?.166:.639)*s
  function aermel(p){
    const lokal=v(Math.abs(p.x),p.y,p.z).sub(arm)
    return Math.min(lokal.dot(richtung)-.413*laenge,lokal.x+.005*s-.48*Math.max(0,arm.y-.175*s-p.y))
  }
  function kragen(p){
    // Flacher Rundhals, hinten höher als vorn.
    return p.y-arm.y+.41*(p.z-arm.z)-.027*s-9.4*p.x*p.x/s
  }
  return [
    [p=>p.y-.089*s,null],[p=>p.y-.142*s,0xf2f5ef],[p=>p.y-.15*s,hose],
    [p=>p.y-bein,haut],[p=>p.y-bein-.011*s,bund],
    [p=>p.y-taille+.028*s,hose],[p=>p.y-taille,bund],
    [p=>p.y-taille-.005*s,saum],
    [p=>Math.max(aermel(p)+.009*s,kragen(p)+.0065*s),trikot],
    [p=>Math.max(aermel(p),kragen(p)),saum],
    [p=>p.y-1.487*s,haut],[()=>-1,null]
  ]
}

// Die Ärmelenden drehen mit den Oberarmen. Kragen und Bund sitzen auf
// Brustkorb und Becken. Der Übergang in die Schulter bleibt verformbar.
export function passform(haut,klein){
  schulterverlauf(haut,klein)
  const {position,skinWeight,skinIndex}=haut.geometry.attributes
  const knochen=haut.skeleton.bones
  const nr=name=>knochen.findIndex(b=>b.name===name)
  const bind=name=>v().setFromMatrixPosition(haut.skeleton.boneInverses[nr(name)].clone().invert())
  const schulter=bind('upperarm01_L'),huefte=bind('root')
  const arm=bind('lowerarm01_L').sub(schulter)
  const l=arm.length()
  arm.normalize()
  const s=(a,b,x)=>T.MathUtils.smoothstep(x,a,b)
  const links=nr('upperarm01_L'),rechts=nr('upperarm01_R')
  const rumpf=nr('spine01'),becken=nr('root')
  const schenkel=bind('upperleg01_L')
  const knie=bind('lowerleg01_L')
  const beinachse=knie.clone().sub(schenkel).normalize()
  function anteil(i,b,t){
    if(t<=0)return
    const gewichte={[b]:t}
    for(let k=0;k<4;k++){
      const n=skinIndex.getComponent(i,k)
      gewichte[n]=(gewichte[n]||0)+(1-t)*skinWeight.getComponent(i,k)
    }
    const w=Object.entries(gewichte).sort((a,b)=>b[1]-a[1]).slice(0,4)
    const sum=w.reduce((n,a)=>n+a[1],0)
    for(let k=0;k<4;k++){
      skinIndex.setComponent(i,k,Number(w[k]?.[0]||0))
      skinWeight.setComponent(i,k,(w[k]?.[1]||0)/sum)
    }
  }
  for(let i=0;i<position.count;i++){
    const p=v().fromBufferAttribute(position,i),x=Math.abs(p.x)
    const y=p.y-huefte.y
    const lokal=v(x,p.y,p.z).sub(schulter)
    const a=lokal.dot(arm)/l
    if(!klein && p.y>knie.y && p.y<schenkel.y && x<.235){
      const bein=v(x,p.y,p.z).sub(schenkel).dot(beinachse)/knie.distanceTo(schenkel)
      anteil(i,nr(p.x>0?'upperleg01_L':'upperleg01_R'),s(.27,.44,bein)*(1-s(.735,.86,bein)))
    }
    if(x<.195)anteil(i,becken,s(.023,.076,y)*(1-s(.14,.205,y)))
    if(x<.11)anteil(i,rumpf,(1-s(.038,.107,x))*s(-.071,-.01,lokal.y)*(1-s(.061,.108,lokal.y)))
    if(x>schulter.x-.014)anteil(i,p.x>0?links:rechts,s(.026,.37,a)*(1-s(.48,.73,a))*s(-.014,.011,lokal.x))
  }
  bewegungsprobe(haut)
  // Volumen an der Schulterkuppe erhalten. Bei gehobenem Arm würde
  // die lineare Knochenmischung den äußeren Bogen nach innen falten.
  for(let i=0;i<position.count;i++){
    const p=v().fromBufferAttribute(position,i)
    const r=Math.abs(p.x)/schulter.x
    const y=p.y-schulter.y
    const t=v(Math.abs(p.x),p.y,p.z).sub(schulter).dot(arm)/l
    anteil(i,rumpf,.106*s(.86,1.27,r)*(1-s(1.27,1.66,r))*s(-.081,.011,y)*(1-s(.235,.39,t)))
  }
  // Gleiche Kanten auf beiden Seiten einer Naht gemeinsam behandeln.
  // Kleine Einflüsse der Hilfsknochen können sonst beim Begrenzen auf
  // vier Gewichte abwechselnd wegfallen und sichtbare Spitzen erzeugen.
  const g=haut.geometry
  const alle=[],liste=[],index=new Map()
  for(let i=0;i<position.count;i++){
    const p=v().fromBufferAttribute(position,i)
    const x=Math.abs(p.x),y=p.y-schulter.y
    if(x<.035||x>.354||y<-.209||y>.15)continue
    const key=p.toArray().map(x=>Math.round(x*1e6)).join(',')
    if(!index.has(key)){
      const a=v(x,p.y,p.z).sub(schulter).dot(arm)/l
      const seite=p.x>0?'L':'R'
      const kn=[rumpf,nr('clavicle_'+seite),nr('shoulder01_'+seite),nr('upperarm01_'+seite)]
      const w=[0,0,0,0]
      for(let j=0;j<4;j++){
        const b=skinIndex.getComponent(i,j)
        const n=knochen[b].name.startsWith('upperarm')?3:Math.max(0,kn.indexOf(b))
        w[n]+=skinWeight.getComponent(i,j)
      }
      const faktor=s(.046,.089,x)*(1-s(.24,.386,a))*s(-.181,-.103,y)*(1-s(.086,.126,y))
      index.set(key,liste.length)
      liste.push({p,w,kn,faktor,nachbarn:new Set()})
    }
    alle[i]=index.get(key)
  }
  const ix=g.index.array
  for(let i=0;i<ix.length;i+=3)for(let k=0;k<3;k++){
    const a=alle[ix[i+k]],b=alle[ix[i+(k+1)%3]]
    if(a===undefined||b===undefined||a===b)continue
    liste[a].nachbarn.add(b)
    liste[b].nachbarn.add(a)
  }
  for(const a of liste){
    a.kanten=Array.from(a.nachbarn,j=>[j,1/Math.max(.0003,a.p.distanceTo(liste[j].p))])
    const sum=a.kanten.reduce((n,k)=>n+k[1],0)
    for(const k of a.kanten)k[1]/=sum
  }
  for(let pass=0;pass<15;pass++){
    const neu=liste.map(a=>{
      if(!a.faktor||!a.kanten.length)return a.w
      const w=[0,0,0,0]
      for(const [j,g] of a.kanten)for(let k=0;k<4;k++)w[k]+=liste[j].w[k]*g
      return w.map((x,k)=>T.MathUtils.lerp(a.w[k],x,.67*a.faktor))
    })
    liste.forEach((a,i)=>a.w=neu[i])
  }
  alle.forEach((j,i)=>{
    const {kn,w,faktor}=liste[j]
    if(!faktor)return
    const t=s(0,.82,faktor),gew={}
    for(let k=0;k<4;k++){
      const n=skinIndex.getComponent(i,k)
      gew[n]=(gew[n]||0)+(1-t)*skinWeight.getComponent(i,k)
      gew[kn[k]]=(gew[kn[k]]||0)+t*w[k]
    }
    const werte=Object.entries(gew).sort((a,b)=>b[1]-a[1]).slice(0,4)
    const sum=werte.reduce((n,a)=>n+a[1],0)
    for(let k=0;k<4;k++){
      skinIndex.setComponent(i,k,Number(werte[k][0]))
      skinWeight.setComponent(i,k,werte[k][1]/sum)
    }
  })

}

 
// Die Schulter dreht sich beim Überkopfgriff weit. Die Gewichte im Übergang
// zu Schlüsselbein und Rumpf über die Kleidungsnähte hinweg ausgleichen.
function schulterverlauf(haut,klein){
 const {position,skinWeight,skinIndex}=haut.geometry.attributes
 const punkte=[],nachbarn=[],gewichte=[],id=[],zuordnung=new Map()
 const basis=v().setFromMatrixPosition(haut.skeleton.boneInverses[0].clone().invert())
 for(let i=0;i<position.count;i++){
   const p=v().fromBufferAttribute(position,i).sub(basis)
   if(p.y<.31||p.y>.63||Math.abs(p.x)<.039||Math.abs(p.x)>.3)continue
   const key=p.toArray().map(a=>Math.round(a*1e6)).join(',')
   if(!zuordnung.has(key)){
     zuordnung.set(key,punkte.length)
     punkte.push(p)
     nachbarn.push(new Set())
     const w={}
     for(let k=0;k<4;k++){
       const b=skinIndex.getComponent(i,k)
       w[b]=(w[b]||0)+skinWeight.getComponent(i,k)
     }
     gewichte.push(w)
   }
   id[i]=zuordnung.get(key)
 }
 const ix=haut.geometry.index.array
 for(let i=0;i<ix.length;i+=3)for(let k=0;k<3;k++){
   const a=id[ix[i+k]],b=id[ix[i+(k+1)%3]]
   if(a===undefined||b===undefined)continue
   nachbarn[a].add(b)
   nachbarn[b].add(a)
 }
 const s=(a,b,x)=>T.MathUtils.smoothstep(x,a,b)
 for(let pass=0;pass<14;pass++){
   const neu=punkte.map((p,i)=>{
     const x=Math.abs(p.x)
     const t=.74*s(.05,.1,x)*(1-s(.216,.29,x))*s(.32,.43,p.y)*(1-s(.56,.61,p.y))
     if(!nachbarn[i].size||!t)return gewichte[i]
     const gewicht={}
     function add(j,f){
       for(const [b,w] of Object.entries(gewichte[j]))gewicht[b]=(gewicht[b]||0)+w*f
     }
     add(i,1-t)
     for(const j of nachbarn[i])add(j,t/nachbarn[i].size)
     return gewicht
   })
   gewichte.splice(0,gewichte.length,...neu)
 }
 id.forEach((j,i)=>{
   const ort=punkte[j]
   const x=Math.abs(ort.x),y=ort.y/(klein?.46:.487)
   const seite=ort.x>0?'L':'R'
   // Über die Schulterkuppe ein kontinuierlicher Verlauf vom Oberkörper
   // zum Oberarm. Die vier Bernstein-Gewichte ergeben zusammen eins.
   const q=x/(klein?.1624:.1929)
   const anteil=s(.15,.43,q)*(1-s(1.47,1.67,q))*s(.80,1.01,y)
   const neu={}
   for(const [b,z] of Object.entries(gewichte[j]))neu[b]=z*(1-anteil)
   const linear=T.MathUtils.clamp((q-.22)/1.03,0,1)
   const u=linear+(1-linear)*linear*.88*s(.27,.69,q)*(1-s(.69,1.25,q))
   const namen=['spine01','clavicle_'+seite,'shoulder01_'+seite,'upperarm01_'+seite]
   for(const [k,z] of [(1-u)**3,3*u*(1-u)**2,3*u*u*(1-u),u**3].entries()){
     const b=haut.skeleton.bones.findIndex(b=>b.name===namen[k])
     neu[b]=(neu[b]||0)+anteil*z
   }
   const w=Object.entries(neu).sort((a,b)=>b[1]-a[1]).slice(0,4)
   const z=w.reduce((x,k)=>x+k[1],0)
   for(let k=0;k<4;k++){
     skinIndex.setComponent(i,k,Number(w[k]?.[0]||0))
     skinWeight.setComponent(i,k,(w[k]?.[1]||0)/z)
   }
 })
}


// An der Schulter kann eine glatte Gewichtsverteilung in der Bindepose beim
// Heben des Arms immer noch eine Falte erzeugen. Die Nachbarschaft deshalb
// zusätzlich in mehreren verdrehten Stellungen auswerten. Nur die gemeinsamen
// Bindungsgewichte ändern sich, Geometrie und Skelett bleiben unverändert.
function bewegungsprobe(haut){
  const g=haut.geometry,{position,skinWeight,skinIndex}=g.attributes
  const bones=haut.skeleton.bones
  const nummer=name=>bones.findIndex(b=>b.name===name)
  const bind=name=>v().setFromMatrixPosition(haut.skeleton.boneInverses[nummer(name)].clone().invert())
  const schulter=bind('upperarm01_L'),ellbogen=bind('lowerarm01_L')
  const s=(a,b,x)=>T.MathUtils.smoothstep(x,a,b)
  const l=ellbogen.distanceTo(schulter),achse=ellbogen.sub(schulter).normalize()
  const ix=new Map(),liste=[],zuordnung=[]
  for(let i=0;i<position.count;i++){
    const p=v().fromBufferAttribute(position,i)
    const x=Math.abs(p.x),y=p.y-schulter.y
    if(x<.052||x>schulter.x+.151||y<-.15||y>.129)continue
    const key=p.toArray().map(a=>Math.round(a*1e6)).join(',')
    if(!ix.has(key)){
      const seite=p.x>0?'L':'R'
      const n=['spine01','clavicle_'+seite,'shoulder01_'+seite,'upperarm01_'+seite].map(nummer)
      const w=[0,0,0,0]
      for(let j=0;j<4;j++){
        const k=n.indexOf(skinIndex.getComponent(i,j))
        w[k<0?0:k]+=skinWeight.getComponent(i,j)
      }
      const t=v(x,p.y,p.z).sub(schulter).dot(achse)/l
      const faktor=s(.068,.123,x)*(1-s(.22,.37,t))*s(-.062,-.002,y)*(1-s(.073,.112,y))
      ix.set(key,liste.length)
      liste.push({p,n,w,faktor,ring:new Set(),matrix:[]})
    }
    zuordnung[i]=ix.get(key)
  }
  for(let i=0;i<g.index.count;i+=3)for(let k=0;k<3;k++){
    const a=zuordnung[g.index.getX(i+k)],b=zuordnung[g.index.getX(i+(k+1)%3)]
    if(a===undefined||b===undefined||a===b)continue
    liste[a].ring.add(b);liste[b].ring.add(a)
  }
  for(const a of liste){
    a.kanten=Array.from(a.ring,j=>[j,1/Math.max(.003,a.p.distanceTo(liste[j].p))])
    const sum=a.kanten.reduce((n,k)=>n+k[1],0)
    for(const k of a.kanten)k[1]/=sum
  }
  const vorher=bones.map(b=>b.quaternion.clone())
  const posen=[[.45,.44,.94,-.25],[.5,.36,1.31,0],[.44,0,1.52,0],[.21,.1,.76,0],[.05,0,-.55,0],[.16,.14,-.18,-1.23],[.16,.12,.43,.69]]
  for(const [k,sch,arm,vor] of posen){
    for(const b of bones)b.quaternion.identity()
    for(const [r,seite] of [[1,'L'],[-1,'R']]){
      bones[nummer('clavicle_'+seite)].rotation.z=r*k
      bones[nummer('shoulder01_'+seite)].rotation.z=r*sch
      bones[nummer('upperarm01_'+seite)].rotation.set(vor,0,r*arm)
    }
    bones[0].updateMatrixWorld(true)
    const m=bones.map((b,i)=>b.matrixWorld.clone().multiply(haut.skeleton.boneInverses[i]))
    for(const a of liste){
      const f=a.n.map(b=>a.p.clone().applyMatrix4(m[b]))
      const p=v()
      for(let j=0;j<4;j++)p.addScaledVector(f[j],a.w[j])
      a.matrix.push({f,p})
    }
    let geglaettet=liste.map(a=>a.matrix.at(-1).p)
    for(let pass=0;pass<16;pass++){
      geglaettet=liste.map((a,i)=>{
        if(!a.kanten.length||!a.faktor)return geglaettet[i]
        const q=v()
        for(const [j,g] of a.kanten)q.addScaledVector(geglaettet[j],g)
        return geglaettet[i].clone().lerp(q,.62*a.faktor)
      })
    }
    for(const [j,a] of liste.entries())a.matrix.at(-1).ziel=geglaettet[j]
  }
  bones.forEach((b,i)=>b.quaternion.copy(vorher[i]))
  bones[0].updateMatrixWorld(true)
  for(const a of liste){
    if(!a.faktor)continue
    const w=a.w.slice()
    // Paarweiser Gewichtstransfer mit positiver Bindung und konstanter Summe.
    for(let pass=0;pass<9;pass++)for(let j=0;j<3;j++)for(let k=j+1;k<4;k++){
      let num=.00018*((a.w[j]-w[j])-(a.w[k]-w[k])),den=.00036
      for(const {f,p,ziel} of a.matrix){
        const d=v().subVectors(f[j],f[k])
        num+=d.dot(v().subVectors(ziel,p))
        den+=d.lengthSq()
      }
      const delta=T.MathUtils.clamp(num/den,-w[j],w[k])
      w[j]+=delta;w[k]-=delta
      for(const {f,p} of a.matrix)p.addScaledVector(f[j],delta).addScaledVector(f[k],-delta)
    }
    a.ergebnis=w
  }
  zuordnung.forEach((j,i)=>{
    const a=liste[j]
    if(!a.ergebnis)return
    const t=.95*a.faktor
    const gewichte={}
    for(let k=0;k<4;k++){
      const n=skinIndex.getComponent(i,k)
      gewichte[n]=(gewichte[n]||0)+(1-t)*skinWeight.getComponent(i,k)
      gewichte[a.n[k]]=(gewichte[a.n[k]]||0)+t*a.ergebnis[k]
    }
    const w=Object.entries(gewichte).sort((a,b)=>b[1]-a[1]).slice(0,4)
    const sum=w.reduce((n,a)=>n+a[1],0)
    for(let k=0;k<4;k++){
      skinIndex.setComponent(i,k,Number(w[k][0]))
      skinWeight.setComponent(i,k,w[k][1]/sum)
    }
  })
}
