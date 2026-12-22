import assert from 'node:assert/strict'
import {Vector3,Ray} from 'three'
import {Netz} from './kollision.mjs'
import {skelett} from './skelett.mjs'

const v=()=>new Vector3()
const fuss=/(TALUS|CUNEIFORM|TARSAL|CUBOID|NAVICULAR|FOOT|CALCANEUS|TIBIA|FIBULA)/
const kopfteil=/^(SKULL|MANDIBLE|HYOID|VERTEBRA_C|CRANIUM)/

// Bei Hals und Schuhschaft stoßen zwei Netze innerhalb des Körpers
// zusammen. Nur den tatsächlich verdeckten Teil der Naht ausnehmen.
// Die Enden des Schnittsegments ergeben sich aus Kante gegen Dreieck.
function verdeckt(a,b,andere){
  const r=new Ray(),p=v(),mitte=v()
  let n=0
  for(const [x,y] of [[a,b],[b,a]]){
    const t=[x.a,x.b,x.c]
    for(let i=0;i<3;i++){
      r.origin.copy(t[i])
      r.direction.subVectors(t[(i+1)%3],t[i])
      const laenge=r.direction.lengthSq()
      if(!laenge)continue
      r.direction.normalize()
      if(!r.intersectTriangle(y.a,y.b,y.c,false,p)||r.origin.distanceToSquared(p)>laenge+1e-14)continue
      if(!andere.enthaelt(p))return false
      mitte.add(p)
      n++
    }
  }
  return n>0&&andere.enthaelt(mitte.multiplyScalar(1/n))
}

// Die Körperhaut endet unter den überlappenden Netzen von Kopf und
// Schuhen. Die Innenprüfung braucht dort geschlossene Ringe. Virtuelle
// Deckel schließen ausschließlich die Strahlprobe, nie die Schnittprüfung.
export function ringe(haut){
  const {attributes:{position:p},index}=haut.mesh.geometry
  const stellen=new Map(),ecken=[],rand=new Map(),punkt=v()
  for(let i=0;i<p.count;i++){
    const key=punkt.fromBufferAttribute(p,i).toArray().join('/')
    if(!stellen.has(key))stellen.set(key,i)
    ecken.push(stellen.get(key))
  }
  for(let i=0;i<index.count;i+=3)for(let j=0;j<3;j++){
    const a=ecken[index.getX(i+j)],b=ecken[index.getX(i+(j+1)%3)]
    if(!rand.delete(b+','+a))rand.set(a+','+b,[a,b])
  }
  const weiter=new Map(rand.values()),ringe=[]
  assert.equal(weiter.size,rand.size,'Verzweigte Hautkante')
  haut.kappen=[]
  while(weiter.size){
    const start=weiter.keys().next().value
    let i=start
    const mitte=v(),rand=[]
    do{
      const j=weiter.get(i)
      assert(weiter.delete(i),'Unvollständige Hautkante')
      rand.push(haut.punkte[i])
      haut.kappen.push([mitte,haut.punkte[j],haut.punkte[i]])
      i=j
    }while(i!==start)
    ringe.push({mitte,rand})
  }
  assert.equal(ringe.length,3,'Öffnungen an Hals und beiden Knöcheln erwartet')
  return ()=>{
    for(const {mitte,rand} of ringe){
      mitte.setScalar(0)
      for(const q of rand)mitte.add(q)
      mitte.multiplyScalar(1/rand.length)
    }
  }
}

function starr(m){
  const a=v().setFromMatrixColumn(m,0),b=v().setFromMatrixColumn(m,1),c=v().setFromMatrixColumn(m,2)
  return [a.lengthSq()-1,b.lengthSq()-1,c.lengthSq()-1,a.dot(b),b.dot(c),c.dot(a)]
    .every(x=>Math.abs(x)<.00001)
}

// Das tatsächliche CT-Netz gegen die gezeichnete Haut prüfen. Weder
// gekürzte Linienmodelle noch die Position des Gelenkzentrums erkennen
// einen austretenden Knochenfortsatz oder zwei kollidierende Flächen.
export function innenprobe(haut,atlas,melden=msg=>assert.fail(msg)){
  const s=skelett(haut,atlas)
  const knochen=Object.values(s.knochen).map(m=>new Netz(m))
  const b=name=>haut.skeleton.bones.find(t=>t.name===name)
  assert.equal(knochen.length,haut.userData.hoehe_m<1.75?161:160)
  const huelle=new Netz(haut),schliessen=ringe(huelle)
  const kopf=new Netz(b('head').getObjectByName('Kopfdetails').children.find(t=>t.isMesh))
  const schuh=Object.fromEntries(['L','R'].map(seite=>
    [seite,new Netz(b('foot_'+seite).getObjectByName('Schuh'+seite).children[1])]))
  function pruefen(wo){
    s.stellen()
    huelle.update()
    schliessen()
    kopf.update()
    schuh.L.update();schuh.R.update()
    for(const n of knochen)n.update()
    for(const [j,n] of knochen.entries()){
      const name=n.mesh.name
      const fehler=text=>{melden(wo+' · '+name+' · '+text);return true}
      if(!starr(n.mesh.matrix))fehler('Dehnung der Knochenmatrix')
      if(n.box.y<.0005)fehler('Bodenkontakt')
      // Auch bei äußerer Rotation und weitem Stand muss vor dem
      // Rollhügel Platz für eine Hülle bleiben. In lokalen Koordinaten
      // auswählen, den Abstand im gezeichneten Weltmodell messen.
      if(name.startsWith('FEMUR_')){
        const pos=n.mesh.geometry.attributes.position
        for(let i=0;i<pos.count;i++){
          if(pos.getY(i)>.070||pos.getX(i)<.029)continue
          if(huelle.naechste(n.punkte[i],.002)){
            fehler('Hautabstand unter 2 mm am Rollhügel '+i)
            break
          }
        }
      }
      const socke=fuss.test(name)?schuh[name.slice(-1)]:null
      const helm=kopfteil.test(name)?kopf:null
      const andere=socke||helm
      n.kontakte(huelle,(a,b)=>{
        if(andere&&verdeckt(a,b,andere))return false
        return fehler('Hautdurchtritt '+a.i+'/'+b.i)
      })
      if(andere)n.kontakte(andere,(a,b)=>verdeckt(a,b,huelle)?false:
        fehler((socke?'Schuh':'Kopf')+' durchdrungen '+a.i+'/'+b.i))
      for(let i=0;i<j;i++){
        const m=knochen[i]
        if(n.kontakte(m,()=>true))fehler('Schnitt mit '+m.mesh.name)
      }
    }
    const p=s.baender.mesh.geometry.attributes.position
    assert(p.count>0&&p.array.every(Number.isFinite),wo+' · Bandapparat')
  }
  // Die Schicht darf auch mitten in einer Bewegung geöffnet werden.
  // Direkt in dieser Haltung eine zweite Instanz erzeugen und sämtliche
  // Knochenformen mit der beim Laden erzeugten Instanz abgleichen.
  function einschalten(wo){
    s.stellen()
    const spaet=skelett(haut,atlas)
    try{
      const namen=Object.keys(s.knochen)
      assert.deepEqual(Object.keys(spaet.knochen),namen)
      for(const name of namen){
        const a=s.knochen[name],b=spaet.knochen[name]
        const x=a.geometry.attributes.position.array,y=b.geometry.attributes.position.array
        const ort=wo+' · nachträglich eingeblendet · '+name
        assert.equal(x.length,y.length,ort)
        assert(a.matrix.equals(b.matrix),ort+' · Lage')
        // Mittelhand und Finger werden direkt aus der Bindepose erzeugt.
        // Bei den langen Röhrenknochen kann die Float32-Interpolation
        // der Gelenkabstände um wenige Hundertstel Mikrometer abweichen.
        if(/^(METACARPAL|PHALANGE_HAND)/.test(name))assert.deepEqual(x,y,ort)
        else {
          let maximum=0
          for(let i=0;i<x.length;i++)maximum=Math.max(maximum,Math.abs(x[i]-y[i]))
          assert(maximum<1e-6,ort+' · Form um '+maximum*1e6+' µm verändert')
        }
      }
    }finally{spaet.entfernen()}
  }
  return {pruefen,einschalten,entfernen:s.entfernen}
}
