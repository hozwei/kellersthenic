import {Group,Mesh,MeshStandardMaterial,CapsuleGeometry,SphereGeometry,QuaternionKeyframeTrack,VectorKeyframeTrack,MathUtils} from 'three'

// Die Studiofiguren haben keine Gesichtszüge. Ein vom Kopf gelöstes
// Zeichen zeigt den Augenwechsel im gesicherten Stand und auf dem Rückweg.
// Am offenen Auge liegen die beiden Bögen auf den gegenüberliegenden
// Seiten der Pupille. Beim Schließen senkt sich das Oberlid.
export function blicksignal(klein=false){
  const gruppe=new Group()
  gruppe.name='Blicksignal'
  gruppe.rotation.y=-Math.PI/4
  gruppe.position.set(.385,klein?1.557:1.647,-.295)
  const farbe=new MeshStandardMaterial({color:0x155955,roughness:.7})
  function mesh(name,netz,m=farbe){
    const teil=new Mesh(netz,m)
    teil.name=name
    gruppe.add(teil)
    return teil
  }
  function bogen(name,oben){
    const g=new CapsuleGeometry(.0065,.185,6,12,24)
    g.rotateZ(Math.PI/2)
    const p=g.attributes.position
    for(let i=0;i<p.count;i++){
      const u=Math.min(1,Math.abs(p.getX(i))/.0925)
      p.setY(i,p.getY(i)+(oben?1:-1)*.040*(1-u*u))
    }
    g.computeVertexNormals()
    const o=mesh(name,g)
    o.position.z=oben?.009:-.009
    return o
  }
  bogen('LidUnten',false)
  bogen('LidOben',true)
  const iris=mesh('BlickMitte',new SphereGeometry(.027,24,16),new MeshStandardMaterial({color:0x133948,roughness:.78}))
  iris.scale.z=.041
  return gruppe
}
export function blickphase(t){
  return MathUtils.smoothstep(t,.70,.91)
}
export function blickstellen(gruppe,t){
  const zu=blickphase(t)
  const oben=gruppe.getObjectByName('LidOben'),auge=gruppe.getObjectByName('BlickMitte')
  oben.rotation.x=Math.PI*zu
  auge.scale.set(1-.992*zu,1-.992*zu,.041)
  auge.position.y=-.04*zu
  return zu
}
export function blickspuren(gruppe,zeiten,weg){
  const skala=[],lage=[],winkel=[]
  const oben=gruppe.getObjectByName('LidOben'),auge=gruppe.getObjectByName('BlickMitte')
  for(const t of zeiten){
    blickstellen(gruppe,weg(t))
    skala.push(...auge.scale.toArray())
    lage.push(...auge.position.toArray())
    winkel.push(...oben.quaternion.toArray())
  }
  blickstellen(gruppe,0)
  return [new VectorKeyframeTrack('BlickMitte.scale',zeiten,skala),
    new VectorKeyframeTrack('BlickMitte.position',zeiten,lage),
    new QuaternionKeyframeTrack('LidOben.quaternion',zeiten,winkel)]
}
