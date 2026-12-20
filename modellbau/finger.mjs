import {Vector3, MathUtils} from 'three'

const v=()=>new Vector3()
const weich=MathUtils.smoothstep
// Bei der Vorlage liegen die Mittelpunkte der Fingergrundgelenke näher
// am Handrücken als an der Haut der Handfläche. Das verbreitert den Weg
// der Beugeseite so weit, dass dort mehrere Hautringe die Richtung wechseln.
// Die Drehpunkte in die tragende Mitte und die Hautgewichte längs der
// einzelnen Glieder legen. In der Schwimmhaut teilen sich Nachbarfinger
// den Einfluss, weiter vorn bleibt jedes Glied in seiner eigenen Kette.
export function fingerbindung(joints,s){
  const haende=[1,-1].map(seite=>{
    const ende=seite===1?'.L':'.R'
    const ort=(f,j)=>joints['finger'+f+'-'+j+ende].p
    const basis=joints['wrist'+ende].p
    const lang=ort(3,1).clone().sub(basis).normalize()
    const quer=ort(2,1).clone().sub(ort(5,1)).normalize()
    const innen=lang.clone().cross(quer).normalize().multiplyScalar(seite)
    const finger=[2,3,4,5].map((f,i)=>{
      const knochen=[1,2,3].map(j=>'finger'+f+'-'+j+ende)
      const gelenk=knochen.map(n=>joints[n].p)
      for(let j=0;j<3;j++){
        const d=[ [6,9,8,5][i],4,2 ][j]
        gelenk[j].addScaledVector(innen,d*.001*s)
        joints[j?knochen[j-1]:'metacarpal'+(f-1)+ende].end.copy(gelenk[j])
      }
      const [a,b,c]=gelenk
      const u=b.clone().sub(a).normalize(),w=c.clone().sub(b).normalize()
      const richtung=[lang.clone().lerp(u,.46).normalize(),u.clone().lerp(w,.5).normalize(),w]
      return {knochen,gelenk,richtung,kurz:f===5}
    })
    return {ende,basis,finger,lang}
  })
  const d=v()
  return (p,alt)=>{
    const {basis,ende,finger,lang}=haende[Number(p.x<0)]
    if(Math.abs(p.x)<.321*s||d.subVectors(p,basis).dot(lang)<.045*s||p.distanceToSquared(basis)>(.28*s)**2)return alt
    if(!alt.some(([n,w])=>/^(finger[2-5]|metacarpal|wrist)/.test(n)&&w>0))return alt
    if(alt.some(([n,w])=>n.startsWith('finger1')&&w>.04))return alt
    const werte=[],hand='wrist'+ende
    let summe=0
    for(const {knochen,gelenk,richtung,kurz} of finger){
      const [x,y,z]=gelenk.map((a,j)=>d.subVectors(p,a).dot(richtung[j])/s)
      const r=weich(z,-.012,.011)
      const achse=richtung[1].clone().lerp(richtung[2],r).normalize()
      d.subVectors(p,gelenk[1])
      d.addScaledVector(achse,-d.dot(achse))
      const radius=.013-.008*weich(x,0,.022)
      const w=Math.exp(-.5*d.lengthSq()/(s*s*radius*radius))
      const [a,b,c]=[weich(x,-.025,.023),weich(y,-.020,.020),weich(z,-.016,.016)]
      const anteile=[1-a,a*(1-b),a*b*(1-c),a*b*c]
      for(const [j,n] of [hand,...knochen].entries())if(anteile[j])werte.push([n,w*anteile[j]])
      summe+=w
    }
    return summe<1e-12?alt:werte.map(([n,w])=>[n,w/summe])
  }
}

// Griff um eine gedachte Achse. Die Finger kommen bei der Beugung etwas
// zusammen, der Daumen schwenkt in Opposition vor den Zeigefinger.
// Der Winkel der mittleren Gelenke ist unabhängig vom Endglied.
export function handstellung(teil,bind,s,schluss,auflage=0,klein=false){
  const finger=(j,l)=>teil('finger'+j+'-'+l)
  const lang=bind(finger(3,1)).sub(bind(teil('wrist'))).normalize()
  const achse=bind(finger(2,1)).sub(bind(finger(5,1))).cross(lang).normalize()
  const quer=lang.clone().cross(achse).normalize()
  const beugen=(o,a,r)=>o.quaternion.setFromAxisAngle(a,r)
  if(auflage===1){
    // Mit Gewicht auf der Hand werden die Langfinger gestreckt.
    // Der Daumen spreizt sich in die Ebene der Handfläche ab.
    const streckung=klein?[[.058,.285,.081],[.072,.281,.096],[.046,.263,.067],[.162,.233,.05]]
      :[[.068,.293,.081],[.082,.281,.096],[.061,.263,.065],[.18,.233,.05]]
    for(let j=2;j<=5;j++)for(let l=1;l<=3;l++){
      beugen(finger(j,l),quer,s*streckung[j-2][l-1])
    }
    beugen(finger(1,1),lang,-s*.625)
    beugen(finger(1,2),quer,.025*s)
    beugen(finger(1,3),quer,0)
    return {lang,quer,innen:achse.multiplyScalar(-s)}
  }
  for(let j=2;j<=5;j++){
    const f=-(j-3.5)*.17*schluss
    const a=beugen(finger(j,1),quer,-s*(.07+.84*schluss+.2*f-.34*auflage))
    a.multiply(a.clone().setFromAxisAngle(achse,f))
    beugen(finger(j,2),quer,-s*(.12+.96*schluss-.28*auflage))
    beugen(finger(j,3),quer,-s*(.06+.61*schluss-.21*auflage))
  }
  const d=beugen(finger(1,1),achse,.20*schluss)
  d.multiply(d.clone().setFromAxisAngle(lang,.085*s*schluss))
  beugen(finger(1,2),quer,-.17*s*schluss)
  beugen(finger(1,3),achse,.19*schluss)
  return {lang,quer,innen:achse.multiplyScalar(-s)}
}
