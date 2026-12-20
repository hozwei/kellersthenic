import assert from 'node:assert/strict'
import {Vector3} from 'three'
const v=()=>new Vector3()
// Unabhängige Messung am ausgegebenen Netz. Die in der Bindepose
// geschnittenen Teilflächen und ihre Randkanten folgen dem Material.
// Die Wade wird relativ zur Länge des Unterschenkels abgemessen.
// Die Messung kennt weder Druckrichtung noch Volumenkorrektur des
// Modells. Alle Größen in m, Ausgabe in ml und mm².
function volumenband(haut,basis,waehlen,koordinate,a,b,seite){
  const g=haut.geometry,{position,skinIndex}=g.attributes,ix=g.index.array
  const p=[]
  for(let i=0;i<position.count;i++){
    const name=haut.skeleton.bones[skinIndex.getX(i)].name
    const bind=v().fromBufferAttribute(position,i)
    if(!waehlen(name,bind))continue
    p[i]={i,bind,z:koordinate(bind),ort:v()}
  }
  const ecken=new Set(),schnitt=[],flaechen=[]
  const raender=new Map()
  function halb(l,z,plus){
    const neu=[]
    for(let i=0;i<l.length;i++){
      const x=l[i],y=l[(i+1)%l.length]
      const m=(x.z-z)*plus>=0,n=(y.z-z)*plus>=0
      if(m)neu.push(x)
      if(m===n)continue
      const t=(z-x.z)/(y.z-x.z)
      const r={z,t,x,y,bind:x.bind.clone().lerp(y.bind,t),ort:v()}
      neu.push(r)
      schnitt.push(r)
      ecken.add(x);ecken.add(y)
    }
    return neu
  }
  for(let i=0;i<ix.length;i+=3){
    let u=p[ix[i]],w=p[ix[i+1]],r=p[ix[i+2]]
    if(!u||!w||!r||Math.max(u.z,w.z,r.z)<a||Math.min(u.z,w.z,r.z)>b)continue
    const l=halb(halb([u,w,r],a,1),b,-1)
    if(l.length<3)continue
    for(let j=2;j<l.length;j++)flaechen.push([l[0].ort,l[j-1].ort,l[j].ort])
    for(let j=0;j<l.length;j++){
      const x=l[j],y=l[(j+1)%l.length]
      ecken.add(x)
      if(x.z!==y.z||x.z!==a&&x.z!==b)continue
      const key=x.z+'_'+seite(x.z,x.bind)
      if(!raender.has(key))raender.set(key,{mitte:v(),kanten:[]})
      const {mitte,kanten}=raender.get(key)
      kanten.push(x.ort)
      flaechen.push([mitte,y.ort,x.ort])
    }
  }
  const punkte=[...ecken].filter(p=>p.i!==undefined)
  const mitte=v(),d=v(),e=v(),summe=v()
  return (ruhe=false)=>{
    for(const p of punkte){
      if(ruhe)p.ort.copy(p.bind)
      else basis(p.i,p.ort)
    }
    for(const p of schnitt)p.ort.copy(p.x.ort).lerp(p.y.ort,p.t)
    for(const {mitte,kanten} of raender.values()){
      mitte.setScalar(0)
      for(const p of kanten)mitte.add(p)
      mitte.multiplyScalar(1/kanten.length)
    }
    mitte.copy(raender.values().next().value.mitte)
    summe.setScalar(0)
    let vol=0
    for(const [a,b,c] of flaechen){
      d.subVectors(b,a).cross(e.subVectors(c,a))
      summe.add(d)
      vol+=d.dot(e.subVectors(a,mitte))
    }
    return [vol*1e6/6,summe.length()*1e6]
  }
}

export function volumenprobe(haut){
  const ecken=new Map()
  function holen(i,x){
    if(!ecken.has(i))ecken.set(i,haut.getVertexPosition(i,v()))
    x.copy(ecken.get(i))
  }
  const {bones,boneInverses}=haut.skeleton
  const bind=name=>v().setFromMatrixPosition(boneInverses[bones.findIndex(b=>b.name===name)].clone().invert())
  const h=bind('upperleg01_L'),k=bind('lowerleg01_L'),f=bind('foot_L')
  const teile={}
  const punkt=(t,b)=>t<0?0:Math.sign(b.x)
  const z=b=>b.y>k.y?(h.y-b.y)/(h.y-k.y):1+(k.y-b.y)/(k.y-f.y)
  function abb(n,a,b,s=0){
    const w=(name,p)=>/^(root|pelvis|spine|upperleg|lowerleg|foot)/.test(name)&&(!s||p.x*s>0)
    teile[n]=volumenband(haut,holen,w,z,a,b,punkt)
  }
  abb('Becken',-.38,.35)
  abb('Unterkoerper',-.38,1.79)
  for(const s of [1,-1]){
    let r=s>0?'L':'R'
    abb('Schenkel'+r,.35,.81,s)
    abb('Knie'+r,.81,1.22,s)
    abb('Wade'+r,1.22,1.79,s)
  }
  const nullwerte=Object.entries(teile).map(([id,lesen])=>{
    const [ziel,offen]=lesen(true)
    assert(ziel>1&&offen<.001,id+' · ungültige Referenzfläche')
    return {id,lesen,ziel}
  })
  const spitzen={}
  return wo=>{
    for(const [i,p] of ecken)haut.getVertexPosition(i,p)
    for(const {id,lesen,ziel} of nullwerte){
      const [aktuell,offen]=lesen()
      const delta=100*(aktuell-ziel)/ziel
      assert(offen<.001,wo+' · offener Materialrand '+id)
      const grenze=id==='Unterkoerper'?1.65:3.40
      assert(Math.abs(delta)<grenze,wo+' · '+id+' · Volumenänderung '+delta.toFixed(3)+' %')
      spitzen[id]=Math.max(Math.abs(delta),spitzen[id]??0)
    }
    return spitzen
  }
}
