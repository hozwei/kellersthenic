import {vorfussStellen} from './vorfuss.mjs'
import {wandSetzen,wandLesen} from './wand.mjs'
import {blicksignal,blickstellen} from './blicksignal.mjs'
import {ballensohlen} from './sohlenbogen.mjs'
import {posen,studien} from './posen.mjs'
import {mobilitaet} from './mobilitaet.mjs'
import {schulterguertel} from './achsen.mjs'
import {vorgabe} from './zugwege.mjs'
import {handstellung} from './finger.mjs'
import {Vector3,Matrix4,Quaternion,MathUtils,Mesh,PlaneGeometry,Float32BufferAttribute,MeshStandardMaterial,DoubleSide} from 'three'
import {armbeuge,oberflaeche} from './beuge.mjs'

const v=(...a)=>new Vector3(...a),q=()=>new Quaternion()
const pos=b=>b.getWorldPosition(v())
const welt=b=>b.getWorldQuaternion(q())
const relativ=(b,r)=>b.quaternion.copy(welt(b.parent).invert().multiply(r))
function basis(achse,pol){
  const x=achse.clone().normalize(),z=v().crossVectors(x,pol).normalize()
  return q().setFromRotationMatrix(new Matrix4().makeBasis(x,v().crossVectors(z,x),z))
}

// Kontinuierliche Übergänge an Hüfte, Knie und Wirbelsäule. Die Beine
// teilen sich in der Schrittmitte den Einfluss des Beckens. Der hintere
// Kniebereich gleitet über eine längere Strecke als die Kniescheibe.
export function koerperbindung(haut,klein){
  const {bones,boneInverses}=haut.skeleton
  const {position,skinWeight,skinIndex}=haut.geometry.attributes
  const nr=name=>bones.findIndex(b=>b.name===name)
  const ort=name=>v().setFromMatrixPosition(boneInverses[nr(name)].clone().invert())
  const h=ort('upperleg01_L'),k=ort('lowerleg01_L'),s=ort('upperarm01_L')
  const sk=klein?.91:1,weich=MathUtils.smoothstep
  const punkte=[['root',.25],['spine04',.37],['spine03',.495],['spine02',.61],['spine01',.8]]
  for(let i=0;i<position.count;i++){
    const p=v().fromBufferAttribute(position,i),seite=p.x>0?'L':'R'
    const y=(p.y-h.y)/sk,x=Math.abs(p.x)/sk
    if(p.y>s.y+.222*sk||x>.265)continue
    let anteil=1,werte
    if(p.y<.241*sk){
      // Die durch den Strumpfrand verdichteten Eckpunkte tragen
      // dasselbe kontinuierliche Gewicht wie der Schienbeinschaft.
      // Die Drehung des Fußes endet vor dem unteren Wadenansatz.
      const oben=weich(p.y/sk,.067,.135)
      werte=[['lowerleg02_'+seite,oben],['foot_'+seite,1-oben]]
      anteil=weich(p.y/sk,.108,.154)*(1-weich(p.y/sk,.164,.241))
    }else if(p.y<k.y-.155*sk)continue
    else if(y<-.22){
      const w=.074+.062*(1-weich((p.z-k.z)/sk,-.05,.053))
      const oben=weich((p.y-k.y)/sk,-w,w)
      werte=[['upperleg01_'+seite,oben],['lowerleg01_'+seite,1-oben]]
    }else if(y<.115){
      const oben=weich(y,-.176,.113)
      const links=weich(p.x,-.039,.039)
      werte=[['root',oben],['upperleg01_L',(1-oben)*links],['upperleg01_R',(1-oben)*(1-links)]]
    }else{
      const t=(p.y-h.y)/(s.y-h.y)
      const hals=weich(t,1.036,1.195)
      // Die vorhandenen vier Schultergewichte (Brustkorb, Schlüsselbein,
      // Schultergürtel, Oberarm) bleiben beim Heben der Arme erhalten.
      anteil=1-weich(x,.102-.055*weich(t,.65,.88),.164-.086*weich(t,.65,.88))*weich(t,.29,.45)
      if(anteil===0)continue
      if(t<.25)werte=[['root',1]]
      else if(t>=.8){
        const kopf=weich(t,1.31,1.427)
        werte=[['spine01',1-hals],['neck01',hals-kopf],['head',kopf]]
      }else{
        const j=punkte.findIndex(([,u])=>u>t)
        const [a,start]=punkte[j-1],[b,ende]=punkte[j]
        const f=(t-start)/(ende-start)
        werte=[[a,1-f],[b,f]]
      }
    }
    const gewichte=new Map()
    for(const [name,w] of werte)gewichte.set(nr(name),anteil*w)
    for(let j=0;j<4;j++){
      const index=skinIndex.getComponent(i,j)
      gewichte.set(index,(gewichte.get(index)||0)+(1-anteil)*skinWeight.getComponent(i,j))
    }
    const top=[...gewichte].sort((a,b)=>b[1]-a[1]).slice(0,4)
    const summe=top.reduce((s,[,w])=>s+w,0)
    for(let j=0;j<4;j++){
      skinIndex.setComponent(i,j,top[j]?.[0]||0)
      skinWeight.setComponent(i,j,(top[j]?.[1]||0)/summe)
    }
  }
}

// Freie Studien, ohne Gerät. Die Ausgangsdaten bleiben unverändert,
// damit selbst nach vielen Wechseln keine Formabweichung aufsummiert wird.
export function haltungen(haut,klein){
  let zeichen

  // Gefaltetes Tuch, Oberseite bündig mit der Unterlage des Rumpfs.
  // Nur die seitlichen Säume liegen oberhalb der belasteten Fläche.
  let tuch
  function gleitflaeche(id,t){
    if(id!=='bruecke_tuch'){
      if(tuch?.parent)tuch.removeFromParent()
      return
    }
    if(!tuch){
      const g=new PlaneGeometry(.38,.4,76,1)
      g.rotateX(-Math.PI/2)
      const p=g.attributes.position,farben=[]
      for(let j=0;j<p.count;j++){
        const x=Math.abs(p.getX(j))
        p.setY(j,x>.187?.001:x>.182?.004:x>.177?.002:0)
        farben.push(...(x>.158&&x<.168?[.61,.83,.80]:x>.177?[.018,.19,.23]:[.033,.36,.41]))
      }
      g.setAttribute('color',new Float32BufferAttribute(farben,3))
      g.computeVertexNormals()
      tuch=new Mesh(g,new MeshStandardMaterial({vertexColors:true,roughness:1,side:DoubleSide}))
      tuch.name='Gleittuch'
    }
    if(!tuch.parent)haut.parent.add(tuch)
    const u=MathUtils.clamp((t-.51)/.49,0,1)
    tuch.position.z=(klein?.554:.610)+(klein?.33988:.37074)*u**3*(10+u*(6*u-15))
    tuch.updateWorldMatrix(true,false)
  }
  function hinweis(id,t){
    gleitflaeche(id,t)
    if(id!=='einbein_ruhe'){
      if(zeichen?.parent)zeichen.removeFromParent()
      return
    }
    zeichen??=blicksignal(klein)
    if(!zeichen.parent)haut.parent.add(zeichen)
    blickstellen(zeichen,t)
  }
  const {bones,boneInverses}=haut.skeleton,g=haut.geometry
  const b=name=>bones.find(o=>o.name===name)
  const bind=o=>v().setFromMatrixPosition(boneInverses[bones.indexOf(o)].clone().invert())
  const root=b('root'),start=root.position.clone()
  const standard=bones.map(o=>o.quaternion.clone())
  const original=Object.entries(g.attributes).filter(([id])=>['skinWeight','skinIndex','position','normal'].includes(id))
    .map(([id,a])=>[a,a.array.slice(),id])
  const {position,normal}=g.attributes
  const delta=new Float32Array(position.array.length),n=new Float32Array(delta.length)
  const seiten=[1,-1].map(s=>{
    const teil=id=>b(id+(s===1?'_L':'_R'))
    const [schulter,ellbogen,hand,huefte,knie,fuss]=['upperarm01','lowerarm01','wrist','upperleg01','lowerleg01','foot'].map(teil)
    const a=bind(ellbogen).sub(bind(schulter)),u=bind(hand).sub(bind(ellbogen))
    const achse=v().crossVectors(a,u).normalize()
    const ober=bind(knie).sub(bind(huefte)),unter=bind(fuss).sub(bind(knie))
    const knoechel=pos(fuss),richtung=welt(fuss)
    // Die Ausgangsfigur steht mit ausgerichteten Füßen und leicht
    // gebeugten Knien. Die Bindeform hat einen anderen Kniepol.
    const startOben=pos(knie).sub(pos(huefte)),startUnten=knoechel.clone().sub(pos(knie))
    const drehbein={oben:startOben,unten:startUnten,h:welt(huefte),k:welt(knie)}
    const handachse=bind(teil('finger3-1')).sub(bind(hand))
    const greifen=q().setFromUnitVectors(handachse.normalize(),u.clone().normalize())
    return {s,teil,schulter,ellbogen,hand,huefte,knie,fuss,a,u,achse,ober,unter,knoechel,richtung,greifen,drehbein}
  })
  koerperbindung(haut,klein)
  armbeuge(haut,false,true)
  const form=oberflaeche(haut,klein)
  const bindung=original.map(([a])=>a.array.slice())

  ballensohlen(haut)
  const studie=mobilitaet({seiten,root,bind,b,klein})
  let lastfall
  // Der Export tastet die schnellen Bewegungen der Gelenke deutlich
  // dichter ab als die Formschlüssel. Dieselbe Gelenkbahn dient beiden.
  function eingabe(id,weg,seite){
    if(!Object.hasOwn(posen,id))throw Error('Unbekannte Körperhaltung · '+id)
    if(!Number.isFinite(weg)||![-1,1].includes(seite))throw Error('Weg oder Körperseite prüfen · '+id)
  }
  function achsenStellen(id,weg=1,seite=1){
    eingabe(id,weg,seite)
    const t=MathUtils.clamp(weg,0,1)
    const stand=id==='stand',kniebeuge=id==='kniebeuge'?t:0
    const drehen=id==='links'?t:id==='rechts'?-t:0
    const druck=id==='druck',zug=id==='zug'
    root.position.copy(start)
    bones.forEach((o,j)=>o.quaternion.copy(standard[j]))
    if(stand)return {}
    const muster=studie(id,t,seite)
    if(muster)return muster
    if(studien.includes(id))throw Error('Gelenkbahn fehlt · '+id)
    // Für die Kniebeuge Fuß und Körpermitte festlegen. Schienbein und
    // Oberschenkel bestimmen über ihre Länge den Weg des Beckens.
    // Es kippt um die Hüftzentren mit, die Lendenwirbelsäule bleibt lang.
    const kippen=.515*kniebeuge
    if(kniebeuge){
      const {huefte,knie,knoechel,ober,unter}=seiten[0]
      const h=pos(huefte),k=pos(knie),d=k.clone().sub(knoechel)
      const schienbein=MathUtils.lerp(Math.atan2(d.z,d.y),.56,kniebeuge)
      const bein=MathUtils.lerp(Math.atan2(k.z-h.z,h.y-k.y),1.32,kniebeuge)
      const x=MathUtils.lerp(d.x,Math.sin(.56)*unter.length()*Math.tan(.208),kniebeuge)
      const a=Math.sqrt(unter.lengthSq()-x*x)
      const z=Math.sqrt(ober.lengthSq()-(knoechel.x+x-h.x)**2)
      const ziel=v(0,knoechel.y+a*Math.cos(schienbein)+z*Math.cos(bein),
        knoechel.z+a*Math.sin(schienbein)-z*Math.sin(bein))
      root.rotation.x=kippen
      root.position.add(ziel.sub(pos(huefte)).setX(0))
    }
    // Beim Blick zur Seite drehen Hüftgelenke und Brustkorb gemeinsam.
    // Die leichte Kniebeugung schafft Spielraum bei bleibendem Stand.
    if(drehen){
      const h=pos(seiten[0].huefte).lerp(pos(seiten[1].huefte),.5)
      root.rotation.y=.261*drehen
      root.position.add(h.sub(pos(seiten[0].huefte).lerp(pos(seiten[1].huefte),.5)))
      root.position.y-=(klein?.010:.011)*drehen*drehen
    }
    const winkel=.529*drehen,neigung=.066*kniebeuge+.12*Math.abs(drehen)
    for(const [j,faktor] of [.076,.141,.233,.30,.25].entries()){
      const o=b('spine0'+(5-j))
      o.rotation.x+=neigung*faktor
      o.rotation.y+=winkel*[.043,.073,.185,.37,.329][j]
      o.rotation.z-=.11*drehen*faktor
    }
    const nicken=neigung*.47+kippen*.6
    for(const [j,g] of [.27,.25,.225,.255].entries()){
      const o=b(['neck01','neck02','neck03','head'][j])
      o.rotation.x-=nicken*g
      o.rotation.y+=.21*drehen*[.16,.19,.47,.18][j]
    }
    for(const {s,teil,schulter,ellbogen,hand,huefte,knie,fuss,a,u,achse,ober,unter,knoechel,richtung,greifen,drehbein} of seiten){
      // Zweigliedrige Kette bei fester Sohle. Nur das Becken fährt
      // zurück und abwärts. Das Knie folgt der jeweiligen Fußseite.
      if(kniebeuge||drehen){
        const d=knoechel.clone().sub(pos(huefte)),l=d.length(),r=d.clone().normalize()
        const pol=v(.21*s,0,1)
        if(drehen){
          const lot=drehbein.oben.clone().add(drehbein.unten).normalize()
          const anfang=drehbein.oben.clone().addScaledVector(lot,-drehbein.oben.dot(lot)).normalize()
          pol.lerp(anfang,1-MathUtils.smoothstep(Math.abs(drehen),0,.87))
        }
        pol.addScaledVector(r,-r.dot(pol)).normalize()
        const x=(l*l+ober.lengthSq()-unter.lengthSq())/(2*l)
        const z=r.multiplyScalar(x).addScaledVector(pol,Math.sqrt(Math.max(0,ober.lengthSq()-x*x)))
        // Bei einer Drehung die tatsächlich stehenden Segmente zum
        // Ziel drehen. So ist auch der Grenzfall bei Weg 0 stetig.
        const h=q().setFromUnitVectors((drehen?drehbein.oben:ober).clone().normalize(),z.clone().normalize())
        const k=q().setFromUnitVectors((drehen?drehbein.unten:unter).clone().normalize(),d.sub(z).normalize())
        relativ(huefte,drehen?h.multiply(drehbein.h):h)
        relativ(knie,drehen?k.multiply(drehbein.k):k)
        relativ(fuss,richtung)
      }
      // Schultergürtel, Oberarm und Unterarm lösen. Die Achse der
      // Ellenbeuge ist Bestandteil des lokalen Oberarmrahmens.
      let ziel,innen,beugung,heben=0,vor=0
      if(zug){
        ziel=v(s,-.18,.19)
        innen=v(0,.94,.33)
        beugung=.37+1.92*t
        heben=.26
      }else if(druck){
        ziel=v(s*(.55-.42*t),-.75+.64*t,.13+.87*t)
        innen=v(-.33*s,.65,1)
        beugung=1.72-1.51*t
        heben=.13*t
        vor=.18*t
      }else if(id==='kniebeuge'){
        ziel=v(s*(.29-.18*t),-.58+1.22*t,.81)
        innen=v(-.13*s,1,.65)
        beugung=.32-.20*t
        heben=.19*t
        vor=.07*t
      }else{
        ziel=v(.48*s,-.68,.64)
        innen=v(-.72*s,.74,.36)
        beugung=1.21-.26*drehen*s
        heben=.105
        vor=.062*s*drehen
      }
      schulterguertel(teil,s,heben,vor,heben*1.85,0,klein)
      const orientierung=basis(ziel,innen).multiply(basis(a,u).invert())
      relativ(schulter,welt(b('spine01')).multiply(orientierung))
      ellbogen.quaternion.setFromAxisAngle(achse,beugung-a.angleTo(u))
      hand.quaternion.copy(greifen)
      handstellung(teil,bind,s,zug?1:druck?.07:.025)
      if(zug||druck){
        const drehung=-s*(zug?1.18:.56)
        const radius=u.clone().normalize()
        teil('lowerarm02').quaternion.setFromAxisAngle(radius,.67*drehung)
        hand.quaternion.premultiply(q().setFromAxisAngle(radius,.33*drehung))
      }
    }
    return {zug:zug?.9:0,druck:druck?.57+.42*t:0,griff:zug?.75:druck?.34:.14,
      stuetz:.17+.81*kniebeuge,beugen:neigung+kippen,drehung:winkel}
  }
  function stellen(id,weg=1,seite=1){
    eingabe(id,weg,seite)
    hinweis(id,weg)
    const stand=id==='stand'
    for(const [j,[a,alt]] of original.entries()){
      a.array.set(stand?alt:bindung[j])
      a.needsUpdate=true
    }
    form.zurueck()
    const last=achsenStellen(id,weg,seite)
    lastfall=last
    wandSetzen(haut,null)
    root.updateMatrixWorld(true)
    vorfussStellen(haut,klein,last?.vorfuss)
    if(stand){vorgabe(haut,last);return}
    delta.fill(0);n.fill(0)
    const ergebnis=form.formen(delta,n,last)
    wandSetzen(haut,last.wand,ergebnis.boden.wand)
    ergebnis.wand=last.wand
    ergebnis.fehler=last.fehler||0
    for(let i=0;i<delta.length;i++){
      position.array[i]+=delta[i]
      normal.array[i]+=n[i]
    }
    return ergebnis
  }
  haut.frustumCulled=false
  stellen('stand')
  // Ausschließlich für den Betrachter. Prüfungen und Erzeugung der
  // Bewegungsdaten rechnen jede Stellung weiterhin unabhängig aus.
  // Nur Lage und Druckfeld speichern. Die Farben gehören zur aktuellen
  // Auswahl und dürfen bei einem Rücksprung nicht zurückgesetzt werden.
  const besucht=new Map()
  function ansehen(id,weg=1,seite=1){
    eingabe(id,weg,seite)
    const key=id+'/'+weg+'/'+seite
    const alt=besucht.get(key)
    if(!alt){
      stellen(id,weg,seite)
      const kopf=b('head').getObjectByName('Kopfdetails').children.find(o=>o.isMesh)
      const a=kopf.geometry.attributes
      const felder=[position,normal,g.attributes._unterhaut]
      if(lastfall?.boden)felder.push(a.position,a.normal)
      besucht.set(key,{ort:root.position.clone(),winkel:bones.map(o=>o.quaternion.clone()),
        felder:felder.map(f=>[f,f.array.slice()]),last:lastfall,wand:wandLesen(haut)})
      if(besucht.size>21)besucht.delete(besucht.keys().next().value)
      return
    }
    hinweis(id,weg)
    besucht.delete(key)
    besucht.set(key,alt)
    form.zurueck()
    for(const [j,[a,start,idAttribut]] of original.entries()){
      if(idAttribut==='skinIndex'||idAttribut==='skinWeight'){
        a.array.set(id==='stand'?start:bindung[j])
        a.needsUpdate=true
      }
    }
    for(const [a,werte] of alt.felder){
      a.array.set(werte)
      a.needsUpdate=true
    }
    root.position.copy(alt.ort)
    bones.forEach((o,j)=>o.quaternion.copy(alt.winkel[j]))
    root.updateMatrixWorld(true)
    vorfussStellen(haut,klein,alt.last?.vorfuss)
    wandSetzen(haut,alt.wand,alt.wand?.druck)
    vorgabe(haut,lastfall=alt.last)
  }
  return {stellen,achsenStellen,ansehen,markieren:form.markieren}
}
