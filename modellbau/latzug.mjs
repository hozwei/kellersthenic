import {schulterguertel} from './achsen.mjs'
import {koerperbindung} from './haltung.mjs'
import {armbeuge,zugform,sitzprobe} from './beuge.mjs'
import {muskelzonen} from './muskelzonen.mjs'
import {griffpose} from './griff.mjs'
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import fs from 'node:fs/promises'
import {v,node,save,pi} from './bauen.mjs'

// Didaktische Kurven für die Darstellung. Stützstellen vom oberen zum
// unteren Stangenende bei 0, 25, 50, 75 und 100 % Weg, ohne Messanspruch.
// Die Endwerte stimmen in beiden Richtungen überein, auch an der Schleife.
const standard={
 id:'latzug',name:'Latzug im Sitzen',standort:'keller',geraete:['multipresse','bank','kabelgriffe'],
 familie:'latzug',
 bank:{stufe:0,neigung:0,curlpult:false},
 dauer:4.8,zugEnde:1.94,halteEnde:2.28,
 farben:{primaer:['#ffaf9f','#de172c'],sekundaer:['#ffe0a2','#f47d08']},
 belastung:{
   latissimus:{rolle:'primaer',zug:[.20,.60,.87,1,.91],zurueck:[.20,.44,.68,.79,.91]},
   schulter_hinten:{rolle:'sekundaer',zug:[.09,.22,.38,.55,.63],zurueck:[.09,.17,.29,.45,.63]},
   bizeps:{rolle:'sekundaer',zug:[.11,.41,.69,.70,.49],zurueck:[.11,.28,.46,.54,.49]}
 }
}

const varianten=[
 {id:'latzug_eng',position:'eng',art:'Obergriff',titel:'Eng',oben:.245,unten:[.251,.250],winkel:.19,ende:.048},
 {id:'latzug',position:'mittel',art:'Obergriff',titel:'Mittel',oben:.245,unten:[.274,.286],winkel:.46,ende:.035},
 {id:'latzug_neutral',position:'neutral',art:'Neutralgriff',titel:'Breit',oben:.267,unten:[.331,.332],winkel:.52,ende:.042}
]
const laden=async id=>{
 const bytes=await fs.readFile('../Ansichten/Modelle/'+id+'.glb')
 return (await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'')).scene
}
const pos=o=>o.getWorldPosition(v())
const quat=()=>new T.Quaternion()
const oben=v(0,1,0)
const relativ=(o,q)=>o.quaternion.copy(o.parent.getWorldQuaternion(quat()).invert().multiply(q))
const richtung=(a,b)=>quat().setFromUnitVectors(a.clone().normalize(),b.clone().normalize())
function basis(a,b){
 const x=a.clone().normalize()
 const z=v().crossVectors(x,b).normalize()
 return quat().setFromRotationMatrix(new T.Matrix4().makeBasis(x,v().crossVectors(z,x),z))
}
const drehen=(a,b,c,d)=>basis(c,d).multiply(basis(a,b).invert())

// Kreis der möglichen Knie- bzw. Ellbogenpositionen bei festen Knochenlängen.
function gelenk(start,ziel,pol,l1,l2){
 const achse=ziel.clone().sub(start),d=achse.length()
 if(d>l1+l2+1e-6||d<Math.abs(l1-l2))throw Error('Ziel außerhalb der Reichweite')
 achse.normalize()
 const x=(d*d+l1*l1-l2*l2)/(2*d)
 const r=Math.sqrt(Math.max(0,l1*l1-x*x))
 const seite=pol.addScaledVector(achse,-pol.dot(achse)).normalize()
 return start.clone().addScaledVector(achse,x).addScaledVector(seite,r)
}
function spannen(seil,a,b){
 const d=b.clone().sub(a)
 seil.position.lerpVectors(a,b,.5)
 seil.scale.y=d.length()
 seil.quaternion.copy(richtung(oben,d))
 return d.length()
}

async function bauen(figur,latzug,variante){
 const {position}=variante
 const neutral=position==='neutral',eng=position==='eng'
 const kippung=u=>eng?variante.winkel*u-.232*Math.sin(pi*u):
   T.MathUtils.lerp(neutral?.285:.14,variante.winkel,u)+(neutral?0:.052)*Math.sin(pi*u)
 const klein=figur==='weiblich'
 const rollen=neutral?(klein?.042:.032):0
 const szene=new T.Scene()
 szene.add(...[...(await laden(figur)).children])
 const station=(await laden('multipresse')).getObjectByName('multipresse')
 const bank=(await laden('bank')).getObjectByName('bank')
 szene.add(station,bank)
 const teil=name=>szene.getObjectByName(name)
 const haut=teil('Koerper'),root=teil('root')
 const stange=teil('Latzugstange'),last=teil('Gewichtsschlitten')
 teil('Diphalter').removeFromParent()
 teil('Fuehrungsstange').position.y=1.810
 // Zum oberen Zug sitzt die Figur auf dem Kopfende, mit dem Fußtrainer hinter sich.
 // Den losen Rudergriff mit Kette aus dem Fußraum nehmen.
 teil('Rudergriff').removeFromParent()
 teil('Ruderkette').removeFromParent()
 const stufe=bank.userData.stufen.find(s=>s.stufe===latzug.bank.stufe)
 if(!stufe||stufe.neigung!==latzug.bank.neigung||stufe.neigung!==0)throw Error('Latzug erfordert eine flache Bank')
 bank.userData.einstellung=latzug.bank
 bank.position.z+=.465-pos(teil('LatzugSitzflaeche')).z
 const sitz=pos(teil('LatzugSitzflaeche')).y
 // Querwülste und Aufdruck gehören zur real gerenderten Kontaktfläche.
 // Ihre Höhen und Grenzen direkt aus den montierten Bauteilen übernehmen.
 const kissen=teil('Rueckenpolster')
 kissen.updateWorldMatrix(true,true)
 const erhaben=[]
 kissen.traverse(o=>{
   if(!o.isMesh)return
   const {min,max}=new T.Box3().setFromObject(o,true)
   if(max.y>sitz+.00001)erhaben.push({min,max})
 })
 // Das Skelett in seiner Bindepose vermessen. Kein Strecken oder Skalieren der Figur.
 for(const b of haut.skeleton.bones)b.quaternion.identity()
 szene.updateMatrixWorld(true)
 const ruhe=new Map(haut.skeleton.bones.map(b=>[b,pos(b)]))
 const delta=(a,b)=>ruhe.get(b).clone().sub(ruhe.get(a))
 const seiten=[1,-1].map(s=>{
   const suffix=s===1?'L':'R'
   const knochen=name=>teil(name+'_'+suffix)
   const fuss=knochen('foot'),huefte=knochen('upperleg01'),knie=knochen('lowerleg01')
   const schulter=knochen('upperarm01'),ellbogen=knochen('lowerarm01'),hand=knochen('wrist')
   const sohle=pos(fuss).y-new T.Box3().setFromObject(teil('Schuh'+suffix),true).min.y
   const achse=delta(hand,knochen('finger3-1'))
   const quer=delta(knochen('finger5-1'),knochen('finger2-1'))
   // Die Handwurzel und der Bogen an den Fingergrundgelenken
   // stehen beim Greifen nicht zwingend parallel. Die Mittelhand
   // nähert sich dem engen Griff leicht schräg von außen.
   const schraeg=eng?.082:0,bogen=eng?(klein?.154:.218):0
   const angriff=quat().setFromAxisAngle(v(0,0,1),s*schraeg)
     .multiply(quat().setFromAxisAngle(oben,-s*bogen))
   const q=angriff.multiply(drehen(achse,quer,oben,v(-s,.175,0)))
   const lang=achse.length()-(klein?.004:.014)
   const griff=v(-s*lang*Math.sin(schraeg),lang*Math.cos(schraeg),.032)
   const kontakt=node(hand,'Handkontakt_'+suffix)
   kontakt.userData={rollwinkel:rollen,bogen,schraeg,lang}
   kontakt.quaternion.copy(q).invert()
   kontakt.position.copy(griff).applyQuaternion(q.clone().invert())
   // Den Zielpunkt unmittelbar im Koordinatensystem des jeweiligen Polsters verankern.
   const paar=teil('Griff'+position[0].toUpperCase()+position.slice(1)+suffix)
   const ziel=node(paar,'Griff_'+suffix,eng?-s*.017:0,neutral?.026:0,0)
   const auflage=stange.worldToLocal(pos(ziel)).applyAxisAngle(oben,pi)
   const drehung=quat().setFromAxisAngle(oben,neutral?-s*pi/2:0).multiply(quat().setFromAxisAngle(v(1),rollen))
   return {s,knochen,fuss,huefte,knie,sohle,schulter,ellbogen,hand,q,griff,auflage,drehung}
 })

 // Die Bewegung wird in Blickrichtung +Z gelöst, dann zur Station gedreht.
 koerperbindung(haut,klein)
 root.position.set(0,.558,-.514)
 const messen=sitzprobe(haut,klein)
 function hinsetzen(){
   for(const {s,huefte,knie,fuss,sohle} of seiten){
     const a=delta(huefte,knie),b=delta(knie,fuss)
     const start=pos(huefte),ziel=v(s*.227,sohle,klein?-.051:-.022)
     const k=gelenk(start,ziel,v(.16*s,.1,1),a.length(),b.length())
     relativ(huefte,richtung(a,k.clone().sub(start)))
     relativ(knie,richtung(b,ziel.clone().sub(k)))
     relativ(fuss,quat().setFromAxisAngle(oben,s*.14))
   }
   szene.updateMatrixWorld(true)
 }
 // Die ursprüngliche leichte Kompression gilt nach dem Formen der
 // Haut und vor dem Aufsetzen. Die Sohlen behalten bei jeder
 // Höhenkorrektur ihre Position. Die Handziele folgen der Schulter.
 const einsinken=klein?.015:.012
 for(let i=0;i<6;i++){
   hinsetzen()
   const rest=sitz-einsinken-messen()
   if(Math.abs(rest)<.00003)break
   root.position.y+=rest
 }
 hinsetzen()

 // Schlüsselbein und Schultergürtel leiten den Zug ein. Die obere
 // Brustwirbelsäule richtet sich etwas später auf, der Blick bleibt ruhig.
 // Das Skelett hat je Seite zwei kurze Glieder für den Schultergürtel.
 function rumpf(u,rueckweg=false){
   const bogen=Math.sin(pi*u)
   const senken=u+(rueckweg?.045:.101)*bogen
   const aufrichten=u+(rueckweg?.018:-.056)*bogen
   const zurueck=(neutral?.097:eng?.056:.08)*u
   teil('spine04').rotation.x=-.055-.067*aufrichten
   teil('spine02').rotation.x=-.025-.038*aufrichten
   teil('spine01').rotation.x=-.026*bogen
   for(const [i,n] of ['neck01','neck02','neck03','head'].entries()){
     teil(n).rotation.x=(-.124+.149*aufrichten+.026*bogen)*[.27,.23,.22,.28][i]
   }
   for(const {s,knochen} of seiten){
     schulterguertel(knochen,s,.397-.413*senken,
       (eng?.104:0)*(1-u)-.045*bogen-zurueck,.727-.69*aufrichten,-.085*(1-u),klein)
   }
 }
 rumpf(0)
 const zOben=neutral&&klein?.286:variante.oben,zUnten=variante.unten[Number(klein)]
 const hoehe=Math.min(...seiten.map(({schulter,ellbogen,hand,griff,auflage,drehung})=>{
   const p=pos(schulter)
   const l=delta(schulter,ellbogen).length()+delta(ellbogen,hand).length()-(neutral?(klein?.022:.014):.012)
   const versatz=auflage.clone().sub(griff.clone().applyQuaternion(drehung)).applyAxisAngle(v(1,0,0),kippung(0))
   return p.y-versatz.y+Math.sqrt(l*l-(p.x-versatz.x)**2-(p.z+zOben-versatz.z)**2)
 }))
 rumpf(1)
 const tief=pos(seiten[0].schulter).y+variante.ende
 console.log(latzug.id,figur,hoehe,tief)
 function arme(y,z,u){
   for(const {s,schulter,ellbogen,hand,griff,q,knochen,auflage,drehung} of seiten){
     const a=delta(schulter,ellbogen),b=delta(ellbogen,hand)
     const kippen=quat().setFromAxisAngle(v(1,0,0),kippung(u))
     const neigung=kippen.clone().multiply(drehung)
     const handlage=neigung.clone().multiply(q)
     const start=pos(schulter),ziel=v(0,y,-z).add(auflage.clone().applyQuaternion(kippen)).sub(griff.clone().applyQuaternion(neigung))
     const pol=eng?v(s*(.52+.48*(1-T.MathUtils.smoothstep(u,0,.48))-.145*u*u),-1,.175):
       neutral?v(s*(.78+.427*u*u),-1,-.044):v(s*.43,-1,-.236)
     const e=gelenk(start,ziel,pol,a.length(),b.length())
     // Der Ellenbogen bleibt frei auf dem Kreis um die Greifachse.
     const drehenAmGriff=eng?-.243*Math.exp(-(((u-.145)/.139)**2))+.103*T.MathUtils.smoothstep(u,.52,.86):
       neutral?(klein?.144:.079)*T.MathUtils.smoothstep(u,.12,.8):-.116*Math.sin(pi*u)**2
     e.sub(start).applyAxisAngle(ziel.clone().sub(start).normalize(),s*drehenAmGriff).add(start)
     const c=e.clone().sub(start),d=ziel.clone().sub(e)
     relativ(schulter,drehen(a,b,c,d))
     relativ(ellbogen,drehen(b,a,d,c))
     // Pronation im Unterarm verteilen, damit das Handgelenk nicht allein verdreht.
     const achse=b.clone().normalize()
     const rel=ellbogen.getWorldQuaternion(quat()).invert().multiply(handlage)
     const parallel=achse.clone().multiplyScalar(achse.dot(v(rel.x,rel.y,rel.z)))
     const rolle=quat().set(...parallel.toArray(),rel.w).normalize()
     knochen('lowerarm02').quaternion.identity().slerp(rolle,.57)
     relativ(hand,handlage)
     for(let f=1;f<=5;f++){
       // Fingerglieder um den Griff legen, mit gegenüberliegendem Daumen.
       const punkt=delta(hand,knochen('finger'+f+'-1')).applyQuaternion(q).sub(griff)
       let winkel=Math.atan2(punkt.y,-punkt.z)
       for(let j=1;j<=3;j++){
         const finger=knochen('finger'+f+'-'+j)
         const basis=j===3?delta(knochen('finger'+f+'-2'),finger):delta(finger,knochen('finger'+f+'-'+(j+1)))
         const bogen=2*Math.asin(Math.min(.91,basis.length()/(klein?.054:.059)))
         const h=winkel+bogen/2
         const ziel=f===1?[v(-s*.5,1,.54),v(s*.26,.56,1),v(s,.42,.25)][j-1]:v(0,Math.cos(h),Math.sin(h))
         winkel+=bogen
         relativ(finger,neigung.clone().multiply(richtung(basis.applyQuaternion(q),ziel)).multiply(q))
       }
     }
   }
 }

 // Gelenkwinkel in der gelösten Pose für die zeitliche Einordnung der Muskelanzeige.
 const winkel=[]
 const lokal=name=>station.worldToLocal(pos(teil(name)))
 const auslass=lokal('Seilauslass'),ruecklauf=lokal('Seilruecklauf')
 let anfang
 function stellen(u,aufzeichnen=false,rueckweg=false){
   root.quaternion.identity()
   root.position.z=-.514
   rumpf(u,rueckweg)
   const y=T.MathUtils.lerp(hoehe,tief,u)
   const z=T.MathUtils.lerp(zOben,zUnten,u**4)-(eng?.017*Math.sin(pi*u)**2:0)
   arme(y,z,u)
   const {schulter,ellbogen,hand}=seiten[0]
   const oberarm=pos(ellbogen).sub(pos(schulter))
   if(aufzeichnen)winkel.push({u,schulter:oberarm.angleTo(oben),ellbogen:oberarm.angleTo(pos(hand).sub(pos(ellbogen)))})
   root.rotation.y=pi
   root.position.z=.514
   stange.position.copy(station.worldToLocal(v(0,y,z)))
   stange.rotation.x=-kippung(u)
   const laenge=spannen(teil('Zugseil'),lokal('Seilanschluss'),auslass)
   anfang??=laenge
   const hub=laenge-anfang
   last.position.y=.36+hub
   spannen(teil('Lastseil'),lokal('Lastanschluss'),ruecklauf)
   for(const name of ['Zugrolle','Lastrolle'])teil(name).rotation.x=hub/.049
 }
 // Alles im GLB ablegen, damit kein Laufzeit-IK-Modul im Webplayer nötig ist.
 const {dauer,zugEnde,halteEnde}=latzug,abtastrate=60,anzahl=Math.round(dauer*abtastrate),zeiten=[],kanaele=[]
 function kanal(objekt,eigenschaft='quaternion'){
   kanaele.push({objekt,eigenschaft,werte:[]})
 }
 for(const name of ['spine04','spine02','spine01','neck01','neck02','neck03','head','Zugrolle','Lastrolle'])kanal(teil(name))
 for(const {knochen} of seiten)for(const name of ['clavicle','shoulder01','upperarm01','lowerarm01','lowerarm02','wrist'])kanal(knochen(name))
 for(const seil of [teil('Zugseil'),teil('Lastseil')]){
   for(const key of ['position','quaternion','scale'])kanal(seil,key)
 }
 kanal(stange,'position')
 kanal(stange)
 kanal(last,'position')
 for(let j=0;j<=anzahl;j++){
   const t=dauer*j/anzahl
   zeiten.push(t)
   const phase=Math.min(1,t/zugEnde,(dauer-t)/(dauer-halteEnde))
   stellen(.5-.5*Math.cos(pi*phase),true,t>halteEnde)
   for(const {objekt,eigenschaft,werte} of kanaele){
     const werteNeu=objekt[eigenschaft].toArray()
     if(eigenschaft==='quaternion'&&werte.length&&quat().fromArray(werte,werte.length-4).dot(objekt.quaternion)<0){
       for(let i=0;i<4;i++)werteNeu[i]*=-1
     }
     werte.push(...werteNeu)
   }
 }
 const spuren=kanaele.map(({objekt,eigenschaft,werte})=>{
   const Typ=eigenschaft==='quaternion'?T.QuaternionKeyframeTrack:T.VectorKeyframeTrack
   return new Typ(objekt.name+'.'+eigenschaft,zeiten,werte)
 })
 szene.updateMatrixWorld(true)
 const verbindungen=griffpose(haut,teil,klein,neutral,rollen)
 muskelzonen(haut,klein,latzug)
 armbeuge(haut,neutral)
 spuren.push(zugform(haut,klein,verbindungen,zeiten,winkel,u=>{
   stellen(u)
   szene.updateMatrixWorld(true)
 },{y:sitz,x:.165,z:.242,erhaben}))
 stange.userData.auswahl=latzug.griff
 await save(szene,latzug.id+'_'+figur,[new T.AnimationClip('Latzug '+latzug.griff.titel,dauer,spuren)])
 return winkel.slice(0,Math.ceil(zugEnde*abtastrate)+1)
}

// Die Abfolge folgt der Beugung im Ellbogen bzw. der Bewegung des Oberarms.
// Das ist eine schematische Darstellung, keine Berechnung von Muskelkräften.
// Für beide Figuren derselbe mittlere Verlauf, damit beim Wechsel der Figur
// der Maßstab gleich bleibt. Die mittlere Griffposition bleibt die Referenz.
function profil(reihen,referenz){
 const gemittelt=(daten,key,u)=>daten.reduce((summe,reihe)=>{
   const i=reihe.findIndex(p=>p.u>=u)
   const a=reihe[Math.max(0,i-1)],b=reihe[i]
   const wert=T.MathUtils.lerp(a[key],b[key],(u-a.u)/(b.u-a.u||1))
   return summe+(wert-reihe[0][key])/daten.length
 },0)
 const kurven=structuredClone(standard.belastung)
 for(const [name,werte] of Object.entries(kurven)){
   const key=name==='bizeps'?'ellbogen':'schulter'
   const weg=gemittelt(reihen,key,1),basis=gemittelt(referenz,key,1)
   for(const richtung of ['zug','zurueck']){
     const werteAlt=werte[richtung]
     werte[richtung]=werteAlt.map((wert,i)=>{
       const u=i/(werteAlt.length-1)
       const delta=gemittelt(reihen,key,u)/weg-gemittelt(referenz,key,u)/basis
       // Den gemessenen Bewegungsfortschritt mit dem Stangenweg mischen.
       // Keine pauschale Auf- oder Abwertung einer Griffweite.
       const x=T.MathUtils.clamp(u+.5*delta,0,1)*(werteAlt.length-1)
       const j=Math.min(Math.floor(x),werteAlt.length-2)
       return +T.MathUtils.lerp(werteAlt[j],werteAlt[j+1],x-j).toFixed(3)
     })
   }
 }
 return kurven
}
const datei='../Ansichten/uebungen.js'
const bisher=await fs.readFile(datei,'utf8').catch(e=>{
  if(e.code==='ENOENT')return '{}'
  throw e
})
const katalog=JSON.parse(bisher.replace(/^\s*const UEBUNGEN\s*=\s*/,'').replace(/;\s*$/,''))
const winkelreihen={}
for(const variante of varianten){
 const {id,position,art,titel}=variante
 const latzug={...standard,id,griff:{modell:'MOST GRIP',position,art,titel}}
 winkelreihen[id]=[]
 for(const figur of ['maennlich','weiblich'])winkelreihen[id].push(await bauen(figur,latzug,variante))
 katalog[id]=latzug
}
for(const {id} of varianten)katalog[id].belastung=profil(winkelreihen[id],winkelreihen.latzug)
await fs.writeFile(datei,'const UEBUNGEN = '+JSON.stringify(katalog,null,2)+';\n')
