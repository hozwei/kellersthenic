import assert from 'node:assert/strict'
import {Vector3,Box3} from 'three'
import {wandLesen,wandBauen} from './wand.mjs'

const zuordnung=new WeakMap()
function hautteile(haut){
  if(zuordnung.has(haut))return zuordnung.get(haut)
  const {skinIndex:i,skinWeight:w}=haut.geometry.attributes
  const teile=Array.from({length:i.count},(_,j)=>{
    let a=0
    for(let b=1;b<4;b++)if(w.getComponent(j,b)>w.getComponent(j,a))a=b
    const name=haut.skeleton.bones[i.getComponent(j,a)].name
    const seite=name.slice(-1)
    if(/^(root|pelvis|upperleg|spine0[45])/.test(name))return 'Becken'
    if(/^(spine0[123]|clavicle|shoulder)/.test(name))return 'Ruecken'
    if(/^wrist/.test(name))return 'Hand'+seite
    if(/^finger/.test(name))return 'Finger'+seite
    if(/^lowerarm/.test(name))return 'Unterarm'+seite
    if(/^upperarm/.test(name))return 'Oberarm'+seite
    if(/^lowerleg/.test(name))return 'Wade'+seite
    return name
  })
  zuordnung.set(haut,teile)
  return teile
}

export function wandprobe(haut){
  const reihen=new Map()
  return (pose,t,s,d,wo)=>{
    const w=wandLesen(haut),key=pose+'/'+s
    if(!w){
      assert(!reihen.has(key),wo+' · Wand fehlt')
      return
    }
    const {achse:a,richtung:r,ort,kontakte,last,tuch}=w
    assert(['x','z'].includes(a)&&Math.abs(r)===1&&Number.isFinite(ort),wo+' · Wandlage')
    const quer=a==='x'?'z':'x'
    const lage=JSON.stringify([a,r,ort,tuch])
    if(t===0){
      const wand=wandBauen(w),flaeche=wand.getObjectByName('Handtuch')||wand
      const box=new Box3().setFromObject(flaeche,true)
      const grenze=(r===1?box.min:box.max)[a]
      assert(Math.abs(grenze-ort)<1e-7,wo+' · Wandmesh')
      reihen.set(key,{lage,grenze,box,wand})
    }
    const reihe=reihen.get(key)
    assert(reihe?.lage===lage,wo+' · bewegte Wand')
    const {grenze,box}=reihe
    const p=new Vector3(),abstand={},punkte={},anzahl={}
    const teile=hautteile(haut)
    function messen(m,teil){
      for(let j=0;j<m.geometry.attributes.position.count;j++){
        m.getVertexPosition(j,p).applyMatrix4(m.matrixWorld)
        let id=m===haut?teile[j]:teil
        if(/^(Unterarm|Oberarm)/.test(id)){
          const E=d.seiten[id.endsWith('L')?0:1].arm.E
          if(p.distanceTo(E)<.084*d.k)id='Ellbogen'+id.at(-1)
        }
        const spalt=r*(grenze-p[a])
        if(!(spalt>=0))assert.fail(wo+' · Wanddurchtritt '+id+' '+spalt)
        if(spalt<.001){
          assert(p[quer]>=box.min[quer]&&p[quer]<=box.max[quer]&&p.y>=box.min.y&&p.y<=box.max.y,wo+' · außerhalb der Fläche '+id)
          anzahl[id]=(anzahl[id]||0)+1
        }
        if(!(id in abstand)||spalt<abstand[id]){abstand[id]=spalt;punkte[id]=p.clone()}
      }
    }
    messen(haut)
    for(const id of ['SchuhL','SchuhR','Kopfdetails'])haut.skeleton.bones.find(b=>b.name===(id==='Kopfdetails'?'head':'foot_'+id.at(-1))).getObjectByName(id).traverse(m=>{if(m.isMesh)messen(m,id)})
    for(const b of haut.skeleton.bones)if(b.name.startsWith('wrist_'))b.traverse(m=>{if(m.isMesh)messen(m,'Geraet'+b.name.at(-1))})
    for(const x of w.druck||[]){
      assert(x.tiefe<.03,wo+' · Wanddruck '+x.id)
      for(const q of [x.muskel,x.gesamt])assert(Math.abs(q.rest)<2e-7,wo+' · Wandvolumen '+x.id)
    }
    for(const id of kontakte){
      assert(abstand[id]<.001,wo+' · Wandkontakt '+id+' fehlt '+abstand[id])
    }
    if(last)assert(kontakte.length>0,wo+' · Wandlast ohne Kontakt')
    const hoehe=last?kontakte.reduce((h,id)=>h+punkte[id].y,0)/kontakte.length:0
    return {achse:a,richtung:r,hoehe,abstand,anzahl,punkte,grund:w.grund,gewichte:w.gewichte,wand:reihe.wand}
  }
}
