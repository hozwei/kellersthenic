import {MathUtils,Vector3} from 'three'
import {Netz} from './kollision.mjs'
import {verdraengen} from './polster.mjs'

const v=()=>new Vector3(),weich=MathUtils.smoothstep
const positiv=(x,b)=>x>=b?x:Math.max(0,x+b)**2/(4*b)

// Zwei getrennte Oberflächen. Der Kontakt wird im Weltraum gefunden,
// der Druck in den Materialkoordinaten beider Partner abgebaut.
// Bei jeder neuen Stellung von der unbelasteten Kopfform ausgehen.
export function kopfkontakt(haut,k){
  const kopf=haut.skeleton.bones.find(o=>o.name==='head').getObjectByName('Kopfdetails').children.find(o=>o.isMesh)
  const {geometry:g}=kopf,{position,normal}=g.attributes
  const p0=position.array.slice(),n0=normal.array.slice()
  const netz=new Netz(kopf)
  const liste=netz.punkte.map((ort,i)=>({i,ort,n:v()}))
  const flaechen=[]
  for(let i=0;i<g.index.count;i+=3)flaechen.push([0,1,2].map(j=>liste[g.index.getX(i+j)]))
  // Auch eine bereits berechnete Kontaktlage kann in die Geometrie
  // geladen worden sein. Deshalb beim Stellungswechsel die neutralen
  // Punkte unabhängig vom vorigen Aufruf von druecken() herstellen.
  function zurueck(){
    position.array.set(p0);normal.array.set(n0)
    position.needsUpdate=normal.needsUpdate=true
  }
  function druecken(hand,flaechenHand){
    zurueck()
    kopf.updateWorldMatrix(true,false)
    netz.update()
    const flaeche=[]
    for(const p of hand){
      if(p.region!=='finger'&&p.region!=='wrist')continue
      const t=netz.naechste(p.ort,.017*k)
      if(!t||t.d>.00045)continue
      const weg=positiv(.00008-t.d,.00054)
      flaeche.push({zentrum:t.punkt,weg:Math.min(.0019*k,.26*weg)})
    }
    if(!flaeche.length)return
    const inv=kopf.matrixWorld.clone().invert()
    const d=v()
    for(const p of liste)p.n.fromBufferAttribute(normal,p.i).transformDirection(kopf.matrixWorld)
    // Die Auflage verteilt sich über eine Umgebung der Fingerspitze.
    // Weiter seitlich kann sich das Polster der Schläfe wölben.
    const stirn=verdraengen(liste,flaechen,p=>{
      let abstand=Infinity,weg=0
      for(const {zentrum,weg:w} of flaeche){
        const r2=d.subVectors(p.ort,zentrum).lengthSq()/(k*k)
        if(r2<abstand)abstand=r2
        if(r2<.0016)weg=Math.max(weg,w*Math.exp(-r2/.000175))
      }
      if(abstand>.0025)return
      const hebel=weich(abstand,.00009,.00052)*(1-weich(abstand,.00055,.0025))
      const breit=p.n.clone().multiplyScalar(hebel)
      return {normal:p.n,druck:p.n.clone().multiplyScalar(-weg),dicke:k*.0031,spannung:.42,
        breit,seitlich:breit.clone().multiplyScalar(1-weich(abstand,.00052,.00154))}
    })
    for(const p of liste)d.copy(p.ort).applyMatrix4(inv).toArray(position.array,3*p.i)
    position.needsUpdate=true
    g.computeVertexNormals()
    netz.update()
    const kontakt=new Map(),felder=new Set()
    for(const p of hand){
      if(p.region!=='finger'&&p.region!=='wrist')continue
      const t=netz.naechste(p.ort,.033*k)
      if(!t)continue
      const id=p.name.split('-')[0]+'_'+p.s
      kontakt.set(p,{id,...t})
      if(t.d<.0005)felder.add(id)
    }
    const polster=[]
    for(const id of felder){
      let tiefe=0
      const last=verdraengen(hand,flaechenHand,p=>{
        const t=kontakt.get(p)
        if(!t||t.id!==id)return
        // Die Kanten der Handfläche überspannen mehrere feinere
        // Kopfpolygone. Die Sehnenhöhe hängt vom Kantenabstand ab.
        const rand=p.region==='wrist'?.00036:.00008
        const weg=positiv(rand-t.d,.00058)
        tiefe=Math.max(tiefe,weg)
        const normal=p.n.clone()
        const offen=weich(t.d,.00015,.005*k)*(1-weich(t.d,.012*k,.028*k))
        const frei=normal.clone().addScaledVector(t.n,-Math.min(0,t.n.dot(normal)))
        const breit=frei.multiplyScalar(offen)
        const seitlich=breit.clone().multiplyScalar(1-weich(t.d,.009*k,.023*k))
        return {normal,druck:t.n.clone().multiplyScalar(weg),dicke:(p.region==='wrist'?.006:.0032)*k,
          spannung:.47,breit,seitlich}
      })
      if(last)polster.push({id,tiefe,...last})
    }
    return {stirn,polster}
  }
  return {druecken,zurueck}
}
