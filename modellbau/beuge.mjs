import {Vector3,MathUtils,Matrix4,Float32BufferAttribute,NumberKeyframeTrack} from 'three'
import {schichten} from './schichten.mjs'

import {auflage} from './auflage.mjs'
import {koerperform} from './koerperform.mjs'
import {beugedruck} from './polster.mjs'
import {schaft} from './unterarm.mjs'
import {gewebe} from './gewebe.mjs'
import {faserzuege,seilzuglast,vorgabe} from './zugwege.mjs'

// Den Einfluss der beiden Armsegmente entlang der Winkelhalbierenden
// verteilen. Kurze Gewichtsübergänge kehren sonst die Innenseite der
// Armbeuge beim tiefen Zug um.
export function armbeuge(haut,neutral,frei=false){
 const {skinIndex,skinWeight,position}=haut.geometry.attributes
 const {bones,boneInverses}=haut.skeleton
 const v=()=>new Vector3()
 for(const seite of ['L','R']){
   const nr=name=>bones.findIndex(b=>b.name===name+'_'+seite)
   const punkt=name=>v().setFromMatrixPosition(boneInverses[nr(name)].clone().invert())
   const e=punkt('lowerarm01'),hand=punkt('wrist')
   const arm=e.clone().sub(punkt('upperarm01'))
   const laenge=arm.length(),a=arm.normalize()
   const b=hand.clone().sub(e).normalize()
   const t=a.clone().add(b).normalize(),r=b.clone().sub(a).normalize()
   const schulter=nr('upperarm01')
   const oben=nr('upperarm02'),unten=nr('lowerarm01'),dreh=nr('lowerarm02'),wrist=nr('wrist')
   for(let i=0;i<position.count;i++){
     if(![schulter,oben,unten,dreh].includes(skinIndex.getX(i))&&!(frei&&skinIndex.getX(i)===wrist))continue
     const p=v().fromBufferAttribute(position,i).sub(e)
     const x=p.dot(t),y=p.dot(r),l=p.dot(b)
     const u=-p.dot(a)/laenge
     if(frei){
       const axial=l-e.distanceTo(hand)
       if(axial>=-.048){
         if(axial<.039){
           const anteil=weich(axial,-.048,.036)
           skinIndex.setXYZW(i,anteil>.5?wrist:dreh,anteil>.5?dreh:wrist,0,0)
           skinWeight.setXYZW(i,Math.max(anteil,1-anteil),Math.min(anteil,1-anteil),0,0)
         }
         continue
       }
     }
     if(u>.46){
       // Originalbindung an der Schulter weich übernehmen, einschließlich
       // der Zwischenpunkte an Ärmel- und Muskelgrenzen.
       const anteil=weich(u,.46,.74)
       if(anteil<1){
         let summe=0
         for(let j=0;j<4;j++){
           const w=skinWeight.getComponent(i,j)*anteil
           skinWeight.setComponent(i,j,w)
           summe+=w
         }
         skinWeight.setX(i,skinWeight.getX(i)+1-summe)
       }
       continue
     }
     const breite=.035+1.05*Math.max(0,y)
     const falte=.5+.5*MathUtils.lerp(Math.tanh(x/breite),Math.sign(x),MathUtils.smoothstep(Math.abs(x),.094,.147))
     // Die Armbeuge endet vor dem Muskelbauch. Maßgeblich ist die Strecke
     // längs des Oberarmknochens, unabhängig von der Dicke des Muskels.
     const f=falte*(1-weich(u,.14,.46))
     const g=frei?weich(l,.068,.228):weich(l,neutral?.065:.043,neutral?.155:.144)
     const gewichte=[[oben,1-f],[unten,f*(1-g)],[dreh,f*g],[wrist,0]].sort((a,b)=>b[1]-a[1])
     skinIndex.setXYZW(i,...gewichte.map(([j])=>j))
     skinWeight.setXYZW(i,...gewichte.map(([,w])=>w))
   }
 }
}

// Posekorrekturen im bewegten Netz berechnen und in die Bindepose zurückführen.
// So sehen WebGL, externe GLB-Player und die Dreiecksprüfung dieselbe Oberfläche.
const v=()=>new Vector3()
const weich=MathUtils.smoothstep
function hautmatrix(haut,mat,i){
 const {skinIndex,skinWeight}=haut.geometry.attributes
 const m=new Matrix4()
 m.elements.fill(0)
 for(let j=0;j<4;j++){
   const w=skinWeight.getComponent(i,j),b=mat[skinIndex.getComponent(i,j)]
   for(let k=0;k<16;k++)m.elements[k]+=w*b.elements[k]
 }
 return m
}

const rueckweg=(haut,mat,i)=>hautmatrix(haut,mat,i).invert()

// Über Farb- und Kleidungsnähte hinweg dieselben Nachbarn verwenden.
// Die Finger liegen fest auf den Polstern, nur die Armseite der Naht bewegt sich.
function armnetz(haut,seite,verbindung){
 const frei=!verbindung
 verbindung??={ringe:[],rand:[],formen(){}}
 const {position,skinIndex}=haut.geometry.attributes
 const {bones,boneInverses}=haut.skeleton
 const nr=name=>bones.findIndex(b=>b.name===name+'_'+seite)
 const bind=name=>v().setFromMatrixPosition(boneInverses[nr(name)].clone().invert())
 const e=bind('lowerarm01'),a=e.clone().sub(bind('upperarm01')),b=bind('wrist').sub(e)
 const laenge=b.length()
 const oben=a.length()
 a.normalize()
 const t=a.clone().add(b.normalize()).normalize()
 const vorn=b.clone().addScaledVector(a,-a.dot(b)).normalize()
 const gruppen=new Map(),punkte=[]
 const ringe=new Set(verbindung.ringe.flat()),rand=new Set(verbindung.rand)
 // Die neue Oberfläche folgt am proximalen Ende der Unterarmdrehung.
 // Die Last am anderen Ende bleibt mit der Hand verbunden.
 const mat=bones.map((b,i)=>b.matrixWorld.clone().multiply(boneInverses[i]))
 const {skinWeight}=haut.geometry.attributes
 for(const [j,reihe] of verbindung.ringe.entries()){
   const h=weich(j,0,verbindung.ringe.length-1)
   for(const i of reihe){
     const p=haut.getVertexPosition(i,v())
     skinIndex.setXYZW(i,nr('lowerarm02'),nr('wrist'),0,0)
     skinWeight.setXYZW(i,1-h,h,0,0)
     if(h>.5){
       skinIndex.setXY(i,nr('wrist'),nr('lowerarm02'))
       skinWeight.setXY(i,h,1-h)
     }
     position.setXYZ(i,...p.applyMatrix4(rueckweg(haut,mat,i)).toArray())
   }
 }
 for(let i=0;i<position.count;i++){
   const knochen=bones[skinIndex.getX(i)].name
   if(!knochen.endsWith('_'+seite)||!(/^(upperarm|lowerarm|wrist)/.test(knochen)))continue
   const p=v().fromBufferAttribute(position,i).sub(e)
   const x=p.dot(t),rest=laenge-p.dot(b)
   if(!ringe.has(i)&&!rand.has(i)&&!verbindung.ballen?.has(i)&&(x<-.245||rest<-.072))continue
   const key=p.toArray().join('/')
   if(!gruppen.has(key)){
     const einfluss=ringe.has(i)||knochen.startsWith('wrist')?0:weich(x,-.205,-.149)*(frei?weich(rest,.062,.157):1)
     const u=-p.dot(a)/oben,h=p.dot(vorn)
     gruppen.set(key,{i,x,material:x,u,h,bindung:p,flaeche:0,einfluss,nachbarn:new Set(),ids:[]})
   }
   const punkt=gruppen.get(key)
   punkt.ids.push(i)
   punkte[i]=punkt
 }
 const flaechen=[],ix=haut.geometry.index.array
 for(let i=0;i<ix.length;i+=3){
   const f=[punkte[ix[i]],punkte[ix[i+1]],punkte[ix[i+2]]]
   if(!f.every(Boolean))continue
   flaechen.push(f)
   const [a,b,c]=f.map(p=>p.bindung)
   const flaeche=v().subVectors(b,a).cross(v().subVectors(c,a)).length()
   for(const p of f)p.flaeche+=flaeche
   for(let j=0;j<3;j++){
     f[j].nachbarn.add(f[(j+1)%3])
     f[j].nachbarn.add(f[(j+2)%3])
   }
 }
 const liste=[...gruppen.values()]
 schichten(haut).binden(liste)
 const schnitt=liste.filter(p=>verbindung.schnitt?.has(p.i))
 // Flächengewichteter Filter in der Bindepose. Auch bei tiefer Beugung
 // bleiben die beiden gegenüberliegenden Hautseiten dabei unabhängig.
 const radius=.0215*oben/.26
 for(const p of liste){
   if(!p.einfluss||Math.abs(p.x)>.172)continue
   p.umfeld=[]
   let summe=0
   for(const q of liste){
     const d=p.bindung.distanceToSquared(q.bindung)/(radius*radius)
     if(d>12)continue
     const w=q.flaeche*Math.exp(-.5*d)
     summe+=w
     p.umfeld.push({q,w})
   }
   for(const a of p.umfeld)a.w/=summe
 }
 // Die Hand hat sehr viel kleinere Dreiecke als der Unterarm.
 // Normalen über dieselbe geodätische Nachbarschaft beiderseits der
 // Naht mitteln. Gewichtet wird nach Fläche statt nach Eckenzahl.
 const saume=[]
 if(verbindung.ballen){
   const ort=new Map()
   for(const p of liste)if(ringe.has(p.i)||verbindung.ballen.has(p.i))ort.set(p,haut.getVertexPosition(p.i,v()))
   for(const [p,o] of ort){
     const f=verbindung.ballen.get(p.i)??(ringe.has(p.i)?1:0)
     if(!f)continue
     const nachbarn=[],offen=[p],gesehen=new Set(offen)
     for(const a of offen){
       const d=ort.get(a).distanceToSquared(o)
       if(d>.018**2)continue
       nachbarn.push([a,Math.exp(-d/.0072**2)])
       for(const q of a.nachbarn)if(ort.has(q)&&!gesehen.has(q)){
         gesehen.add(q);offen.push(q)
       }
     }
     saume.push({p,nachbarn,f})
   }
 }
 const positionVon=name=>bones[nr(name)].getWorldPosition(v())
 return (delta,normale,mat,klein,profil,toleranz)=>{
   const last=begrenze(profil.werte.bizeps)
   const {bizeps,bizeps_kurz}=profil.ansatz
   const aufbau=weich(.5*(bizeps.radius+bizeps_kurz.radius),.993,1.173)
   const ellbogen=positionVon('lowerarm01'),hand=positionVon('wrist')
   const ober=ellbogen.clone().sub(positionVon('upperarm01')).normalize()
   const unter=hand.clone().sub(ellbogen).normalize()
   const quer=v().crossVectors(ober,unter).normalize()
   const innen=v().crossVectors(quer,ober).normalize()
   const winkel=ober.angleTo(unter),beugung=weich(winkel,.46,2.38)
   const k=klein?.905:1
   // Rotation der Handwurzel auf den geraden Unterarm zurückführen.
   const handbreite=bind('finger2-1').sub(bind('finger5-1'))
   const handlang=bind('finger3-1').sub(bind('wrist')).normalize()
   handbreite.addScaledVector(handlang,-handlang.dot(handbreite)).normalize()
   const gedreht=mat[nr('wrist')]
   handbreite.transformDirection(gedreht)
   handlang.transformDirection(gedreht)
   const drehachse=v().crossVectors(handlang,unter).normalize()
   handbreite.applyAxisAngle(drehachse,handlang.angleTo(unter))
   for(const p of liste){
     p.ort=haut.getVertexPosition(p.i,v())
     p.n=v()
     p.glatt=p.neu=null
     if(!p.einfluss)continue
     const d=p.ort.clone().sub(ellbogen)
     // Vorderseite im Bezugssystem des Oberarms. Der Bauch verkürzt
     // sich unter Zug, die Übergänge an beiden Enden bleiben flach.
     const vorn=weich(p.h/k,-.012,.045)
     const bauch=Math.exp(-(((p.u-.49)/(.251-.015*beugung))**2))
     // Beim Beugen gleitet die vordere Partie in Richtung Schulter.
     // Die hintere Seite und die festen Gelenkpositionen bleiben erhalten.
     const gleiten=(.024*beugung+.015*aufbau)*oben*vorn*weich(p.u,.11,.364)*(1-weich(p.u,.364,.702))
     d.addScaledVector(ober,-gleiten)
     p.ort.addScaledVector(ober,-gleiten)
     const ansatz=weich(p.u,.07,.37)*(1-weich(p.u,.65,.82))
     const hub=k*bauch*vorn*(.0075*beugung+.005*aufbau+.0083*beugung*last
       +.00265*last*weich(winkel,.48,1.157)*(1-weich(winkel,1.33,2.37)))
     const tiefe=d.dot(innen)
     let ziel=MathUtils.lerp(p.h,tiefe,weich(p.u,.43,.57))+hub
     const f=p.einfluss*ansatz*weich(p.h/k,-.014,.021)
     p.ort.addScaledVector(innen,f*(ziel-tiefe))
     const breite=(.039*beugung+.032*aufbau)*bauch
     const gelenk=.155*weich(winkel,1.05,2.4)*(1-weich(Math.abs(p.x),.035,.119))
     p.ort.addScaledVector(quer,p.einfluss*d.dot(quer)*(breite+gelenk))
   }
   verbindung.formen((i,q)=>punkte[i].ort=q)
   // Tangentiale Falten am Ansatz ausgleichen. Zur Hand hin den
   // Querschnitt kontinuierlich um die Unterarmachse führen.
   for(let lauf=0;lauf<7;lauf++){
     for(const p of liste){
       const f=p.einfluss*weich(p.x,.006,.097)
       if(!f||!p.nachbarn.size)continue
       const mittel=v()
       for(const q of p.nachbarn)mittel.add(q.ort)
       mittel.divideScalar(p.nachbarn.size)
       p.neu=p.ort.clone().lerp(mittel,f*.41)
     }
     for(const p of liste)if(p.neu)p.ort=p.neu
   }
   for(const p of liste){
     if(!p.einfluss||p.x<.025)continue
     const d=p.ort.clone().sub(ellbogen)
     const l=d.dot(unter)
     const radial=d.addScaledVector(unter,-l)
     const r=schaft(radial.normalize(),handbreite,l/laenge,k)
     const f=p.einfluss*weich(p.x,.025,.104)
     p.ort.lerp(ellbogen.clone().addScaledVector(unter,l).addScaledVector(radial,r),f)
   }
   // In der Beuge drückt die lineare Knochenmischung den Boden der
   // Ellenbeuge bis nahe an den Knochen. Das Polster aus Brachialis und
   // proximalem Unterarm in der aktuellen Beugeebene wieder aufspannen.
   const querweg=ober.clone().add(unter).normalize()
   const hoch=unter.clone().sub(ober).normalize()
   const tiefe=weich(winkel,.74,2.24)
   for(const p of liste){
     if(!p.einfluss||Math.abs(p.x)>.20)continue
     const d=p.ort.clone().sub(ellbogen).divideScalar(k)
     const x=d.dot(querweg),y=d.dot(hoch),z=d.dot(quer)
     const polster=Math.exp(-(((x-.003)/.050)**2))*(1-weich(Math.abs(p.x),.116,.19))
     const anheben=weich(y,-.015,.043)*(1-weich(y,.039,.159))
     p.ort.addScaledVector(hoch,k*tiefe*.033*polster*anheben)
     // Rundung der Außenseite am Ellbogen. Die Knochen bleiben ortsfest.
     // Der schmale Längsgraben neben der Sehne wird von beiden Seiten
     // her abgefangen. Nur die Flanken ausrunden, die Beuge bleibt frei.
     const band=weich(y,.004,.046)*(1-weich(y,.055,.132))
     const flanke=weich(Math.abs(z),.004,.032)
     const minimum=.041+.002*Math.tanh(-x/.031)
     const differenz=minimum-Math.abs(z)
     const auffuellen=.5*(differenz+Math.hypot(differenz,.010))
     p.ort.addScaledVector(quer,k*tiefe*polster*band*flanke*auffuellen*Math.sign(z))
     const r=weich(-y,-.022,.018)*Math.exp(-((x/.036)**2))
     p.ort.addScaledVector(hoch,-k*beugung*.005*r)
   }
   for(const p of liste){
     if(!p.umfeld)continue
     const mittel=v()
     for(const {q,w} of p.umfeld)mittel.addScaledVector(q.ort,w)
     const f=tiefe*(1-weich(-p.x,.105,.172))*(1-weich(p.x/k,.019,.111))
     p.neu=p.ort.clone().lerp(mittel,.972*f*(1-.42*weich(p.u,.27,.54)))
   }
   for(const p of liste)if(p.umfeld){
     p.ort=p.neu
     // Der Flächenfilter darf die äußere Ellbogenspitze nicht in
     // Richtung Knochen ziehen. Die Kappe samt beiden Flanken abstützen.
     const d=p.ort.clone().sub(ellbogen).divideScalar(k)
     const x=d.dot(querweg),y=d.dot(hoch)
     const kappe=(1-weich(y,-.008,.072))*Math.exp(-((x/.052)**2))
     p.ort.addScaledVector(hoch,-k*tiefe*.020*kappe*(1-weich(Math.abs(p.x),.11,.17)))
     // Olekranon unter der Trizepssehne. Der voluminösere hintere
     // Rand der Elle bleibt beim Beugen mit Weichgewebe überzogen.
     const hinten=hoch.clone().negate().addScaledVector(querweg,.63).normalize()
     const druck=Math.exp(-d.clone().addScaledVector(hinten,-.027).lengthSq()/.032**2)
     p.ort.addScaledVector(hinten,k*.0062*tiefe*druck)
   }
   // Druckmodell
   for(const p of liste){
     if(!p.einfluss||p.x<.002)continue
     const d=p.ort.clone().sub(ellbogen)
     const l=d.dot(unter)
     const radial=d.addScaledVector(unter,-l)
     const f=weich(p.x/k,.002,.056)*p.einfluss
     const q=radial.length()
     const ziel=schaft(radial.normalize(),handbreite,l/laenge,k)
     p.ort.addScaledVector(radial,f*(ziel-q))
   }
   // Den letzten Formanteil in der bewegten Lage aufbringen, bevor
   // die tatsächlich gegenüberliegenden Oberflächen Druck austauschen.
   for(const p of liste)if(p.einfluss){
     const d=v().fromArray(delta,p.i*3)
     if(d.lengthSq())p.ort.add(d.applyMatrix4(hautmatrix(haut,mat,p.i).setPosition(0,0,0)))
   }
   // Die Kante des alten Netzes läuft stellenweise im Zickzack.
   // Auf dem abgewickelten Unterarm nur die Verteilung von Winkel
   // und Höhe entspannen. Der Radius bleibt dabei unverändert.
   for(let j=0;j<7&&schnitt.length;j++){
     for(const p of schnitt){
       const radial=p.ort.clone().sub(ellbogen)
       radial.addScaledVector(unter,-radial.dot(unter))
       const tangente=v().crossVectors(unter,radial).normalize()
       const d=v()
       for(const q of p.nachbarn)d.add(q.ort)
       d.divideScalar(p.nachbarn.size).sub(p.ort)
       const phi=.58*d.dot(tangente)/(radial.length()||1)
       p.neu=p.ort.clone().sub(radial).addScaledVector(unter,.43*d.dot(unter))
         .add(radial.applyAxisAngle(unter,phi))
     }
     for(const p of schnitt)p.ort=p.neu
   }
   // An der Naht treffen sehr unterschiedliche Kantenlängen und
   // Drehwinkel aufeinander. Auf der Tangentialebene des Schafts
   // muss die orientierte Fläche positiv bleiben. Nur bei einer
   // Umkehr die drei Materialpunkte entlang der Achse und um sie
   // herum verteilen. Radius, Knochen und die Griffhand bleiben fest.
   if(schnitt.length){
     const u=v(),w=v(),n=v(),d=v(),g=v(),radial=v()
     const drehen=new Set()
     for(let pass=0;pass<6;pass++){
       let aktiv=false
       for(const f of flaechen){
         const [a,b,c]=f
         if(Math.min(a.x,b.x,c.x)<.06||!a.einfluss||!b.einfluss||!c.einfluss)continue
         n.addVectors(a.ort,b.ort).add(c.ort).multiplyScalar(1/3).sub(ellbogen)
         const l=n.dot(unter)
         if(l<.28*laenge||l>.83*laenge)continue
         n.addScaledVector(unter,-l).normalize()
         u.subVectors(b.ort,a.ort)
         w.subVectors(c.ort,a.ort)
         const ist=g.crossVectors(u,w).dot(n)
         const summe=u.lengthSq()+w.lengthSq()+b.ort.distanceToSquared(c.ort)
         if(ist>=0&&!drehen.has(f))continue
         const soll=.047*summe
         if(ist>=soll-1e-10||summe<1e-12)continue
         drehen.add(f)
         aktiv=true
         const schritt=(soll-ist)/summe
         for(let j=0;j<3;j++){
           const p=f[j].ort
           d.subVectors(f[(j+1)%3].ort,f[(j+2)%3].ort).cross(n)
           radial.subVectors(p,ellbogen)
           radial.addScaledVector(unter,-radial.dot(unter))
           const winkel=g.crossVectors(unter,radial).dot(d)*schritt/radial.lengthSq()
           p.sub(radial).addScaledVector(unter,schritt*d.dot(unter))
             .add(radial.applyAxisAngle(unter,winkel))
         }
       }
       if(!aktiv)break
     }
   }
   const kontakt=beugedruck(liste,flaechen,{e:ellbogen,ober,unter,k,last,toleranz})
   const griffdruck=verbindung.auflage?.(liste,flaechen,ringe)
   if(griffdruck)(profil.kontakt??={}).griff=griffdruck
   for(const [a,b,c] of flaechen){
     const n=v().crossVectors(v().subVectors(b.ort,a.ort),v().subVectors(c.ort,a.ort))
     a.n.add(n)
     b.n.add(n)
     c.n.add(n)
   }
   for(const {p,nachbarn,f} of saume){
     const n=v()
     for(const [q,gewicht] of nachbarn)n.addScaledVector(q.n,gewicht)
     p.naht=p.n.clone().normalize().lerp(n.normalize(),.965*f).normalize()
   }
   for(const {p} of saume)p.n.copy(p.naht)
   // Die Normale im Faltenbereich über kurze Kanten hinweg ausgleichen.
   for(const p of liste)p.n.normalize()
   // Normalen über mehrere Nachbarringe verteilen. Kurze Schnittkanten
   // einer Farbgrenze dürfen keine harte Schattengrenze erzeugen.
   for(let lauf=0;lauf<7;lauf++){
     for(const p of liste){
       const hand= !frei&&(ringe.has(p.i)||rand.has(p.i)||p.einfluss&&p.x>.101)
       const f=hand&&lauf<3?.69:p.einfluss*(1-weich(Math.abs(p.x),.096,.167))
       p.glatt=null
       if(!f||!p.nachbarn.size)continue
       const n=v()
       for(const q of p.nachbarn)n.add(q.n)
       p.glatt=p.n.clone().lerp(n.normalize(),.67*f).normalize()
     }
     for(const p of liste)if(p.glatt)p.n=p.glatt
   }
   for(const p of liste){
     const f=p.einfluss*(1-weich(p.u,.56,.73))*(1-weich(p.x,.057,.127))
     if(!f||!p.nachbarn.size)continue
     const n=v()
     for(const q of p.nachbarn)n.add(q.n)
     p.glatt=p.n.clone().lerp(n.normalize(),.68*f).normalize()
   }
   const {normal}=haut.geometry.attributes
   for(const p of liste){
     if(!p.einfluss&&!ringe.has(p.i)&&!rand.has(p.i)&&!p.naht)continue
     const m=rueckweg(haut,mat,p.i)
     const versatz=p.ort.applyMatrix4(m).sub(v().fromBufferAttribute(position,p.i))
     const n=(p.glatt||p.n).transformDirection(m)
     for(const i of p.ids){
       versatz.toArray(delta,i*3)
       n.clone().sub(v().fromBufferAttribute(normal,i)).multiplyScalar(p.einfluss||1).toArray(normale,i*3)
     }
   }
   return kontakt
 }
}

// Die lineare Mischung am Handgelenk und an den Fingerwurzeln zieht
// die Haut bei Rotation nach innen. An der Speiche trägt der radiale
// Fortsatz das Gewebe, an den Fingergelenken die jeweilige Gelenkrolle.
// Alle Abstände werden im mitbewegten Hand- oder Fingerrahmen gemessen.
function handpolster(haut,klein){
 const {bones,boneInverses}=haut.skeleton
 const {position,skinIndex,normal}=haut.geometry.attributes
 const k=klein?.91:1
 const haende=[1,-1].map(s=>{
   const seite=s===1?'L':'R'
   const ort=name=>v().setFromMatrixPosition(boneInverses[bones.findIndex(b=>b.name===name+'_'+seite)].clone().invert())
   const gelenk=ort('wrist'),daumen=ort('finger1-3'),kleinfinger=ort('finger5-1')
   const punkte=[]
   for(let i=0;i<position.count;i++){
     const n=bones[skinIndex.getX(i)].name
     if(!n.endsWith('_'+seite)||!(/^(finger|wrist|lowerarm|metacarpal)/.test(n)))continue
     const p=v().fromBufferAttribute(position,i)
     const speiche=p.distanceTo(gelenk)<.066*k
     const fuenf=p.distanceTo(kleinfinger)<.046*k
     const eins=p.distanceTo(daumen)<.037*k
     if(speiche||fuenf||eins)punkte.push({i,p,speiche,fuenf,eins})
   }
   return {s,punkte}
 })
 const d=v(),ort=v(),schub=v(),m=new Matrix4(),inv=new Matrix4()
 const x=v(),y=v(),z=v(),alt=v(),neu=v(),normale=v()
 return (delta,n,mat,profil,faust=false,daumen=false,speichenrand=0)=>{
   for(const {s,punkte} of haende){
     const {arm:a,punkt}=profil[s].seite
     const {ua,radial,W,handX,handY,handZ}=a
     const innen=ua.clone().cross(radial).normalize().multiplyScalar(s)
     const speiche=W.clone().addScaledVector(radial,.0213*k).addScaledVector(ua,-.0115*k).addScaledVector(innen,.0053*k)
     const druck=radial.clone().multiplyScalar(.85).addScaledVector(innen,.53).normalize()
     const drehen=weich(Math.abs(a.rotation),1.81,2.38)*(1-weich(handZ.dot(ua),.30,.53))
     // Die Haut gleitet bei gestreckter Stützhand bis auf die distale Speichenkante.
     const randlast=(speichenrand===s||speichenrand===true)?weich(handY.angleTo(ua),.24,.49)*weich(Math.abs(a.rotation),1.52,1.91):0
     const randort=randlast?W.clone().addScaledVector(radial,.02195*k).addScaledVector(ua,.0007*k).addScaledVector(innen,.00512*k):null
     const wurzel=punkt('finger5-1')
     const beugen=weich(punkt('finger5-2').sub(wurzel).normalize().dot(handZ),.52,.83)
     const ballen=wurzel.clone().addScaledVector(handZ,.0068*k).addScaledVector(handX,.0012*k)
     // Bei der Faust gleitet die Haut über die zur Handwurzel weisende
     // Kante der gebeugten Finger, besonders am vierten und fünften Strahl.
     const rollen=[]
     if(faust)for(const j of [4,5]){
       const basis=punkt('finger'+j+'-1')
       const winkel=punkt('finger'+j+'-2').sub(basis).normalize().angleTo(handY)
       const faktor=weich(winkel,.83,1.22)
       if(!faktor)continue
       const druck=handX.clone().multiplyScalar(.31).addScaledVector(handY,j===5?-.82:-.65).addScaledVector(handZ,j===5?.49:.66).normalize()
       const mitte=W.clone().addScaledVector(handX,(j===5?(klein?-.041:-.046):-.020)*k)
          .addScaledVector(handY,(j===5&&klein?.090:.097)*k).addScaledVector(handZ,(j===5?.012:.008)*k)
       rollen.push({mitte,druck,weg:(j===5?.00146:.00094)*k*faktor})
     }
     const ende=punkt('finger1-3'),achse=ende.clone().sub(punkt('finger1-2')).normalize()
     // Im freien Handflächenschluss ist der Daumen abgespreizt.
     // Das Endgelenk behält sein Polster auch ohne Bodendruck.
     const oeffnen=daumen?1:weich(achse.dot(handX),.5,.82)
     if(!drehen&&!randlast&&!beugen&&!oeffnen)continue
     for(const {i,p,speiche:nah,fuenf,eins} of punkte){
       if(!(nah&&(drehen||randlast)||fuenf&&beugen||eins&&oeffnen))continue
       m.copy(hautmatrix(haut,mat,i))
       function formen(ort){
         schub.setScalar(0)
         if(nah&&drehen){
           d.subVectors(ort,speiche)
           const ortsfaktor=1-weich(d.length()/k,.005,.021)
           const rand=.00135*k-d.dot(druck)
           if(rand>0&&ortsfaktor)schub.addScaledVector(druck,ortsfaktor*drehen*(.0027*k)*Math.tanh(rand/(.0036*k)))
         }
         if(nah&&randlast){
           d.subVectors(ort,randort)
           const anteil=1-weich(d.length()/k,.005,.019)
           const weg=.00125*k-d.dot(druck)
           if(weg>0&&anteil)schub.addScaledVector(druck,randlast*anteil*.0015*k*Math.tanh(weg/(.00135*k)))
         }
         if(fuenf&&beugen){
           const f=1-weich(ort.distanceTo(ballen)/k,.004,.015)
           schub.addScaledVector(handZ,.00063*k*f*beugen)
         }
         if(fuenf&&faust)for(const r of rollen){
           const f=1-weich(ort.distanceTo(r.mitte)/k,.005,.015)
           schub.addScaledVector(r.druck,r.weg*f)
         }
         if(eins&&oeffnen){
           d.subVectors(ort,ende)
           const t=d.dot(achse)
           const f=1-weich(Math.abs(t)/k,.003,.013)
           d.addScaledVector(achse,-t)
           schub.addScaledVector(d,(daumen?.21:.094)*oeffnen*f*(1-weich(d.length()/k,.012,.017)))
         }
         return ort.add(schub)
       }
       alt.fromArray(delta,3*i).add(p)
       neu.copy(formen(ort.copy(alt).applyMatrix4(m)))
       if(schub.lengthSq()<1e-14)continue
       inv.copy(m).invert()
       neu.applyMatrix4(inv)
       // Dieselbe Verformung an zwei kurzen Tangenten auswerten.
       // Das Licht folgt so dem Polster auch an feinen Hautnähten.
       normale.fromBufferAttribute(normal,i)
       z.fromArray(n,3*i).add(normale).normalize()
       if(Math.abs(z.x)<.8)x.set(1,0,0)
       else x.set(0,1,0)
       y.crossVectors(z,x).normalize()
       x.crossVectors(y,z).normalize()
       for(const t of [x,y]){
         t.multiplyScalar(.00001).add(alt).applyMatrix4(m)
         formen(t).applyMatrix4(inv).sub(neu)
       }
       z.crossVectors(x,y).normalize().sub(normale).toArray(n,3*i)
       neu.sub(p).toArray(delta,3*i)
     }
   }
 }
}

// Gemeinsame Oberflächenberechnung für freie Posen und animierte GLBs.
// Alle Winkel nach der Kinematik messen. Eine Übung kann die Last links
// und rechts getrennt sowie je Muskelgruppe vorgeben.
export function oberflaeche(haut,klein,verbindungen,sitz){
 const {bones,boneInverses}=haut.skeleton
 const lagen=schichten(haut)
 const finger=verbindungen?Object.values(verbindungen).flatMap(v=>v.finger??[]):[]
 let haende
 const arme=['L','R'].map(s=>armnetz(haut,s,verbindungen?.[s]))
 const koerper=gewebe(haut,klein)
 const rumpf=koerperform(haut,klein,sitz)
 const fasern=faserzuege(haut)
 let stuetze
 function formen(delta,n,last){
   lagen.anfang()
   const mat=bones.map((b,i)=>b.matrixWorld.clone().multiply(boneInverses[i]))
   vorgabe(haut,last)
   const profil=fasern(undefined,last)
   koerper.formen(delta,n,profil)
   const arm=arme.map((form,i)=>form(delta,n,mat,klein,profil[i===0?1:-1],last.toleranz))
   const bein=rumpf(delta,n,mat,profil,last.querarm,last.frontablage,last.langsitz,last.rueckstuetz)
   if(last.handpolster)(haende??=handpolster(haut,klein))(delta,n,mat,profil,last.faustpolster,last.daumenpolster,last.speichenrand)
   const boden=last.boden||last.wand?.polster?(stuetze??=auflage(haut,klein)).druecken(delta,n,mat,profil,last.handdruck,last.wand,last.beckenauflage,last.handwechsel):[]
   for(const p of finger)lagen.eintragen(p,...p.werte)
   lagen.ende()
   return {arm,bein,profil,boden}
 }
 return {formen,markieren:koerper.markieren,zurueck:()=>{lagen.anfang();stuetze?.zurueck()}}
}
// Die glatte Sitzkontur kann gegenüber der linearen Knochenbindung
// mehrere Zentimeter tiefer liegen. Bestimme die Höhe mit der
// tatsächlichen freien Kontur, noch ohne Druck durch das Sitzpolster.
export function sitzprobe(vorlage,klein){
  // Die Griffhand bekommt später zusätzliche Materialpunkte. Die
  // Lagen der Sitzprobe dürfen nicht an diesem anderen Netz hängen.
  const haut=vorlage.clone(false)
  haut.geometry=vorlage.geometry.clone()
  const {bones,boneInverses}=haut.skeleton
  const lagen=schichten(haut)
  const koerper=gewebe(haut,klein)
  const druckfrei=koerperform(haut,klein,{probe:true})
  const fasern=faserzuege(haut)
  const delta=new Float32Array(haut.geometry.attributes.position.count*3)
  const normale=new Float32Array(delta.length)
  return ()=>{
    lagen.anfang()
    const mat=bones.map((b,i)=>b.matrixWorld.clone().multiply(boneInverses[i]))
    const profil=fasern(undefined,seilzuglast(0))
    delta.fill(0);normale.fill(0)
    koerper.formen(delta,normale,profil)
    const minimum=druckfrei(delta,normale,mat,profil)
    lagen.anfang()
    if(!Number.isFinite(minimum))throw Error('Keine Sitzfläche gefunden')
    return minimum
  }
}
const begrenze=x=>MathUtils.clamp(x,0,1)

export function zugform(haut,klein,verbindungen,zeiten,winkel,stellen,sitz){
 const g=haut.geometry
 haut.userData.unterarm=Object.fromEntries(Object.entries(verbindungen).map(([s,{ringe}])=>[s,ringe.map(r=>r.filter((_,i)=>i%(r.length/4)===0))]))
 const koerper=oberflaeche(haut,klein,verbindungen,sitz)
 const position=[],normal=[]
 // Zur tiefen Beugung hin wird die Kontaktfläche breiter. Die
 // Umkehr der Ellbogenbewegung liegt vor dem Ende des Stangenwegs.
 const stuetzen=[0,.19,.405,.57,.694,.767,.832,.893,.95,1]
 for(const u of stuetzen){
   stellen(u)
   const delta=new Float32Array(g.attributes.position.count*3),n=new Float32Array(delta.length)
   koerper.formen(delta,n,{...seilzuglast(u),toleranz:.00024*(1-weich(u,.965,1))})
   schichten(haut).ablegen(position.length)
   position.push(new Float32BufferAttribute(delta,3))
   normal.push(new Float32BufferAttribute(n,3))
 }
 stellen(0)
 schichten(haut).anfang()
 haut.userData.hub=stuetzen
 g.morphTargetsRelative=true
 g.morphAttributes={position,normal}
 haut.updateMorphTargets()
 haut.morphTargetInfluences[0]=1
 const gewichte=winkel.flatMap(({u})=>{
   const j=Math.max(1,stuetzen.findIndex(t=>t>=u))
   const t=(u-stuetzen[j-1])/(stuetzen[j]-stuetzen[j-1])
   return stuetzen.map((_,i)=>i===j?t:i===j-1?1-t:0)
 })
 return new NumberKeyframeTrack(haut.name+'.morphTargetInfluences',zeiten,gewichte)
}
