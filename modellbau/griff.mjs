import * as T from 'three'
import {MarchingCubes} from 'three/addons/objects/MarchingCubes.js'
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js'
import {v} from './bauen.mjs'
import {verdraengen} from './polster.mjs'
import {querschnitt} from './unterarm.mjs'

// Offener Obergriff am MOST GRIP. Maße in mm, Nullpunkt auf der Achse der Stange.
// Die gemeinsame Oberfläche verschmilzt Fingerwurzeln, Daumenballen und Handfläche.
function obergriff(klein){
 const k=klein?.895:1, n=94, schritt=1.65
 const mc=new MarchingCubes(n,new T.MeshBasicMaterial(),false,false,80000)
 const offset=v(0,-26,9)
 mc.isolation=0
 mc.field.fill(-50)
 function segment(a,b,glatt){
   const [x,y,z,r]=a,dx=b[0]-x,dy=b[1]-y,dz=b[2]-z,dr=b[3]-r
   const l=dx*dx+dy*dy+dz*dz||1
   const rand=Math.max(r,b[3])+glatt+5
   const [x0,y0,z0]=[0,1,2].map(i=>Math.max(0,Math.floor((Math.min(a[i],b[i])-rand-offset.getComponent(i))/schritt+n/2)))
   const [x1,y1,z1]=[0,1,2].map(i=>Math.min(n-1,Math.ceil((Math.max(a[i],b[i])+rand-offset.getComponent(i))/schritt+n/2)))
   for(let iz=z0;iz<=z1;iz++)for(let iy=y0;iy<=y1;iy++)for(let ix=x0;ix<=x1;ix++){
     const px=(ix-n/2)*schritt-x,py=(iy-n/2)*schritt+offset.y-y,pz=(iz-n/2)*schritt+offset.z-z
     const t=Math.max(0,Math.min(1,(px*dx+py*dy+pz*dz)/l))
     const d=r+dr*t-Math.sqrt((px-dx*t)**2+(py-dy*t)**2+(pz-dz*t)**2)
     const index=ix+n*(iy+n*iz),old=mc.field[index]
     const h=Math.max(0,glatt-Math.abs(d-old))
     mc.field[index]=Math.max(d,old)+h*h/(4*glatt)
   }
 }
 function zug(punkte,glatt){
   for(let i=1;i<punkte.length;i++)segment(punkte[i-1],punkte[i],glatt)
 }
 // Mittelhand mit flach auslaufenden Seiten und angedeuteten Strecksehnen.
 for(let i=-2;i<=2;i++){
   const rand=Math.abs(i)
   zug([[i*7*k,-89*k,27,(16-rand)*k],[i*10*k,-54*k,29,(18-rand)*k],
      [i*13*k,(-24-rand)*k,31,(16-rand)*k],[i*14*k,-5*k,30,(13-rand)*k]],6)
 }
 for(const [x,r,beginn,ende] of [[-30,10.1,.42,3.54],[-9,10.6,.47,3.91],[11.3,9.7,.34,3.74],[29.5,8.5,.04,3.19]]){
   const finger=[]
   for(let i=0;i<=22;i++){
     const t=i/22,a=beginn+t*(ende-beginn)*(klein?.94:1)
     const dicke=k*r*(1.015-.20*t+.056*Math.cos(t*4*Math.PI))
     const radius=17.58+dicke
     finger.push([(x-.65*t)*k,radius*Math.sin(a),radius*Math.cos(a),dicke])
   }
   zug([[x*.58*k,-66*k,35,7*k],[x*.86*k,-31*k,34,(r+.7)*k],[x*k,-6*k,30,(r+1)*k],finger[0]],5)
   zug(finger,1.3)
 }
 // Daumen mit auf die Körperseite des geschlossenen Stegs legen.
 zug([[-14*k,-67*k,26,14*k],[-26*k,-49*k,25,15*k],[-36*k,-32*k,24,12*k],
      [-42*k,-15,25,10*k],[-44*k,-2,26,9*k],[-43*k,7,24,8*k]],5)
 mc.update()
 const geo=new T.BufferGeometry()
 const p=mc.geometry.attributes.position
 const coord=[]
 for(let i=0;i<mc.count;i++)coord.push(...v().fromBufferAttribute(p,i).multiplyScalar(n/2*schritt).add(offset).toArray())
 geo.setAttribute('position',new T.Float32BufferAttribute(coord,3))
 mc.dispose()
 return mergeVertices(geo,.0001)
}

// Der Griff bleibt während des Zugs geschlossen. Die Fingerbeeren schon
// beim Greifen auf dem jeweiligen Zylinder abstützen. Die Anlageflächen
// und die seitliche Ausdehnung bleiben damit an der Hand verankert.
function fingerauflage(p,tris,anfang,mitte,drehung,klein,neutral){
 const k=klein?.895:1
 const radius=neutral?.017:.0173
 const weich=T.MathUtils.smoothstep
 const ziele=[]
 const zurueck=drehung.clone().invert()
 const punkte=p.slice(anfang).map((w,j)=>{
   const ort=w.clone().sub(mitte).applyQuaternion(zurueck)
   const d=Math.hypot(ort.y,ort.z)
   const radial=v(0,ort.y,ort.z).normalize()
   // Vor dem Umgreifen haben die Ballen eine rundere Innenseite.
   // Auf der Griffachse hält das Fingerskelett seine Position.
   const pad=(1-weich(d,.01785,.0227))*.00118*k*weich(ort.y,-.014,-.003)
   ort.addScaledVector(radial,-pad)
   return {i:anfang+j,ort,radial,ab:d-pad,n:v()}
 })
 const flaechen=[],x=v(),y=v()
 for(let i=0;i<tris.length;i+=3){
   const f=[punkte[tris[i]-anfang],punkte[tris[i+1]-anfang],punkte[tris[i+2]-anfang]]
   flaechen.push(f)
   const [a,b,c]=f
   const n=x.subVectors(b.ort,a.ort).cross(y.subVectors(c.ort,a.ort))
   for(const q of f)q.n.add(n)
 }
 const loesung=verdraengen(punkte,flaechen,p=>{
   if(p.ab>.039)return
   const normal=p.n.normalize()
   // Kleine Reserve für die Sehnen der triangulierten Rundung und
   // für die Animation zwischen zwei Abtastungen.
   const defizit=radius+.000177-p.ab
   const tiefe=defizit>.00024?defizit:Math.max(0,defizit+.00024)**2/.00096
   const druck=p.radial.clone().multiplyScalar(tiefe)
   // Bei einem geschlossenen Griff nehmen benachbarte Finger einander
   // den seitlichen Platz. An den Außenrändern, über dem Fingerrücken
   // und an den freien Kuppen kann die Auflage weiterhin ausweichen.
   const frei=weich(p.ab,radius+.0005,radius+.006)*(1-weich(p.ab,.034,.039))
   const a=weich(normal.dot(p.radial),-.19,.49)
   const rand=weich(Math.abs(p.ort.x)/k,.031,.039)
   const seite=weich(p.ort.y,-.015,-.004)*rand*Math.sign(p.ort.x)
   const breit=p.radial.clone().multiplyScalar(.7*a).addScaledVector(v(1,0,0),.44*seite).multiplyScalar(frei)
   const seitlich=p.radial.clone().multiplyScalar(.42*a).addScaledVector(v(1,0,0),.72*seite).multiplyScalar(frei)
   return {normal,druck,dicke:.0031*k,spannung:.8,breit,seitlich}
 },({i},...werte)=>ziele.push({i,werte}))
 if(!loesung||Math.abs(loesung.gesamt.rest)>2e-10||Math.abs(loesung.muskel.rest)>2e-10)
   throw Error('Volumenausgleich der Griffhand')
 for(const q of punkte)if(q.ab<=.039)p[q.i].copy(q.ort).applyQuaternion(drehung).add(mitte)
 return ziele
}

// Schnittkanten eines Dreiecksnetzes in Umlaufrichtung verfolgen.
function ring(tris,punkte,test){
 const kanten=new Map()
 for(let i=0;i<tris.length;i+=3)for(let j=0;j<3;j++){
   const a=tris[i+j],b=tris[i+(j+1)%3]
   if(!test(punkte[a])||!test(punkte[b]))continue
   if(!kanten.delete(b+','+a))kanten.set(a+','+b,[a,b])
 }
 const nach=new Map(kanten.values())
 const start=nach.keys().next().value
 const k=[]
 let a=start
 do{
   if(a===undefined||k.length>nach.size)throw Error('Offene Schnittkante am Handgelenk')
   k.push(a)
   a=nach.get(a)
 }while(a!==start)
 return k
}

export function griffpose(haut,teil,klein,neutral,rollen){
 const verbindungen={}
 const alt=haut.geometry,attr=alt.attributes
 const pos=o=>o.getWorldPosition(v())
 const m=obergriff(klein)
 const start=teil('Latzugstange').getWorldQuaternion(new T.Quaternion())

 const handNetz=Array.from({length:m.attributes.position.count},(_,i)=>v().fromBufferAttribute(m.attributes.position,i))
 const knochen=haut.skeleton.bones
 const altP=Array.from({length:attr.position.count},(_,i)=>haut.getVertexPosition(i,v()))
 const farbe=new T.Color(0xbfc6cc)
 const p=altP.slice(), index=[],bindung=[],ersetzt=new Set()
 const haende=[1,-1].map(s=>{
   const seite=s>0?'L':'R'
   const gelenk=teil('wrist_'+seite),w=pos(gelenk)
   const richtung=w.clone().sub(pos(teil('lowerarm01_'+seite))).normalize()
   const mitte=pos(teil('Griff_'+seite))
   for(let i=0;i<altP.length;i++){
     const b=knochen[attr.skinIndex.getX(i)].name
     if(!b.endsWith('_'+seite))continue
     if(b.startsWith('finger')||b.startsWith('wrist')||
       (b.startsWith('lowerarm')&&altP[i].clone().sub(w).dot(richtung)>-.099))ersetzt.add(i)
   }
   return {s,gelenk,w,r:richtung,mitte}
 })
 const ix=alt.index.array
 for(let i=0;i<ix.length;i+=3)if(![ix[i],ix[i+1],ix[i+2]].some(a=>ersetzt.has(a)))index.push(ix[i],ix[i+1],ix[i+2])
 const rand=new Set()
 for(const {s,gelenk,w,r,mitte} of haende){
   const lage=new T.Quaternion().setFromAxisAngle(v(0,1,0),neutral?-s*Math.PI/2:0)
     .multiply(new T.Quaternion().setFromAxisAngle(v(1,0,0),-rollen))
   const {bogen,schraeg,lang}=gelenk.children.find(o=>o.name.startsWith('Handkontakt_')).userData
   const handachse=new T.Quaternion().setFromAxisAngle(v(0,0,1),-s*schraeg)
     .multiply(new T.Quaternion().setFromAxisAngle(v(0,1,0),-s*bogen))
   const aufwaerts=v(0,1,0).applyQuaternion(handachse).applyQuaternion(lage).applyQuaternion(start)
   const pol=v(0,-lang,.032),zentrumHand=pol.clone().applyAxisAngle(v(0,0,1),-s*schraeg)
   const a=ring(index,p,t=>t.distanceTo(w)<.168)
   const anfang=p.length
   for(const punkt of handNetz){
     const u=punkt.clone().multiplyScalar(.001)
     u.x*=-s
     // Beim neutralen Griff zeigen die Handflächen zueinander und die Daumen zum Körper.
     u.z+=(klein?.003:.002)*T.MathUtils.smoothstep(-u.y,.027,.065)
     // Der Ballen liegt am Blech, die Finger folgen weiterhin dem
     // runden Griff. Die Beugung um den Griff wird im Fingerbogen verteilt.
     const a=T.MathUtils.smoothstep(Math.atan2(u.y,u.z),.47,2.77)
     const grad=u.z<0&&u.y<0?1:a
     u.applyAxisAngle(v(1,0,0),rollen*grad)
     if(schraeg||bogen){
       const f=1-T.MathUtils.smoothstep(u.y,.012-lang,-.004)
       u.lerp(u.clone().sub(pol).applyQuaternion(handachse).add(zentrumHand),f)
     }
     u.applyQuaternion(lage)
     p.push(u.applyQuaternion(start).add(mitte))
     bindung.push(knochen.indexOf(gelenk))
   }
   const tris=[]
   for(let i=0;i<m.index.count;i+=3){
     const [a,b,c]=m.index.array.subarray(i,i+3)
     if(Math.min(handNetz[a].y,handNetz[b].y,handNetz[c].y)<(klein?-65:-76))continue
     tris.push(anfang+a,anfang+(s>0?c:b),anfang+(s>0?b:c))
   }
   const finger=fingerauflage(p,tris,anfang,mitte,start.clone().multiply(lage),klein,neutral)
   const b=ring(tris,p,t=>t.dot(aufwaerts)<mitte.dot(aufwaerts)-.06).reverse()
   // Die Schnittkante des triangulierten Handballens besitzt kleine
   // Zacken. Vor der Naht ausschließlich längs der geschlossenen Kante
   // glätten. Der Handumfang wird am Nachbarring abgestützt.
   for(let j=0;j<4;j++){
     const alt=b.map(i=>p[i].clone())
     for(const [i,t] of b.entries()){
       const l=alt[(i+b.length-1)%b.length],r=alt[(i+1)%b.length]
       p[t].lerp(l.clone().lerp(r,.5),.45)
     }
   }
   for(let i of tris)index.push(i)
   const zentrum=liste=>liste.reduce((t,i)=>t.add(p[i]),v()).divideScalar(liste.length)
   function verbinden(a,b){
     const ca=zentrum(a),cb=zentrum(b)
     // Die beiden Ränder über einen leicht taillierten Übergang verbinden.
     const radial=(l,i,c)=>p[l[i%l.length]].clone().sub(c).normalize()
     const abstand=(i,j)=>radial(a,i,ca).distanceToSquared(radial(b,j,cb))
     let start=0
     for(let i=1;i<b.length;i++)if(abstand(0,i)<abstand(0,start))start=i
     b.push(...b.splice(0,start))
     for(let i of [...a,...b])rand.add(i)
     for(let i=0,j=0;i<a.length||j<b.length;){
       if(j===b.length||(i<a.length&&abstand(i+1,j)<abstand(i,j+1))){
         index.push(a[(i+1)%a.length],a[i%a.length],b[j%b.length])
         i++
       }else{
         index.push(a[i%a.length],b[j%b.length],b[(j+1)%b.length])
         j++
       }
     }
   }
   const seite=s>0?'L':'R'
   const unterarm=teil('lowerarm02_'+seite),ellbogen=teil('lowerarm01_'+seite)
   const startArm=unterarm.getWorldQuaternion(new T.Quaternion()).invert()
   const startHand=gelenk.getWorldQuaternion(new T.Quaternion()).invert()
   const k=klein?.905:1
   const breite=(neutral?v(0,0,1):v(1,0,0).applyQuaternion(handachse)).applyQuaternion(start)
   const achse=breite.clone().applyQuaternion(new T.Quaternion().setFromUnitVectors(aufwaerts,r))
   const lange=w.distanceTo(pos(ellbogen))
   const ende=v()
   // Das Handnetz ist an der Schnittkante ungleichmäßig abgetastet.
   // Die Mitte der Hüllbox ist unabhängig von der Anzahl der Punkte je Seite.
   const zurueck=start.clone().invert()
   new T.Box3().setFromPoints(b.map(i=>p[i].clone().sub(w).applyQuaternion(zurueck))).getCenter(ende).applyQuaternion(start)
   // Querschnitt und Tangente am Handballen fortsetzen. Die Form geht
   // innerhalb der Hohlhand in deren anatomische Asymmetrie über.
   const basis=breite.clone().cross(aufwaerts).normalize()
   const mitteHand=ende.clone().add(w),abstand=ende.dot(aufwaerts)
   for(let i=anfang;i<p.length;i++){
     const r=p[i].clone().sub(mitteHand)
     const u=r.dot(aufwaerts),gew=1-T.MathUtils.smoothstep(u,.001,.038)
     if(!gew)continue
     const x=r.dot(breite),z=r.dot(basis),l=Math.hypot(x,z)
     if(l<.008)continue
     const [rx,rz]=querschnitt(1+(abstand+u)/lange,k)
     const potenz=2+.46*T.MathUtils.smoothstep(u,.0,.024)
     const d=(Math.abs(x/rx)**potenz+Math.abs(z/rz)**potenz)**(-1/potenz)
     // Über der Basis des ersten Mittelhandknochens liegt der
     // Daumenballen. Sein Volumen setzt sich bis zur Handwurzel fort.
     const ballen=T.MathUtils.smoothstep(u,0,.009)*(1-T.MathUtils.smoothstep(u,.019,.037))
       *T.MathUtils.smoothstep(s*x/rx,.08,.56)*T.MathUtils.smoothstep(-z/rz,.12,.58)
     p[i].addScaledVector(breite,x*(d-1)*gew+s*.00088*ballen*k)
       .addScaledVector(basis,z*(d-1)*gew-.00242*ballen*k)
   }
   const ballen=new Map()
   for(let i=anfang;i<p.length;i++){
     const u=p[i].clone().sub(mitteHand).dot(aufwaerts)
     if(u<.056)ballen.set(i,1-T.MathUtils.smoothstep(u,.012,.034))
   }
   const anzahl=40
   const ringe=[]
   for(let j=0;j<10;j++){
     const ids=Array.from({length:anzahl},()=>{
       bindung.push(knochen.indexOf(gelenk))
       return p.push(v())-1
     })
     ringe.push(ids)
   }
   function formen(setze){
     const dreh=gelenk.getWorldQuaternion(new T.Quaternion()).multiply(startHand)
     const arm=unterarm.getWorldQuaternion(new T.Quaternion()).multiply(startArm)
     const hand=pos(gelenk),richtung=hand.clone().sub(pos(ellbogen)).normalize()
     const oben=aufwaerts.clone().applyQuaternion(dreh)
     const rechts=breite.clone().applyQuaternion(dreh)
     // Gerade bis zum Handgelenk. Die Rundung dort verteilt die
     // Richtungsänderung auf das Handwurzelpolster und den Handballen.
     const ziel=ende.clone().applyQuaternion(dreh)
     const lang=ziel.dot(oben),fillet=Math.min(.021,lang*.88)
     const seitlich=ziel.addScaledVector(oben,-lang)
     const erster=achse.clone().applyQuaternion(arm)
     const zurHand=new T.Quaternion().setFromUnitVectors(richtung,oben)
     const letzte=erster.clone().applyQuaternion(zurHand)
     const verdrehung=Math.atan2(v().crossVectors(letzte,rechts).dot(oben),letzte.dot(rechts))
     for(const [j,ids] of ringe.entries()){
       const t=j/ringe.length
       const s=T.MathUtils.lerp(-.074,lang,t)
       const f=T.MathUtils.clamp((s+fillet)/(2*fillet),0,1)
       const tangente=richtung.clone().lerp(oben,f).normalize()
       const mitte=hand.clone().addScaledVector(richtung,Math.min(0,s+fillet)-fillet*(1-f)**2)
         .addScaledVector(oben,Math.max(0,s-fillet)+fillet*f*f)
         .addScaledVector(seitlich,T.MathUtils.smoothstep(s,-fillet,lang))
       const x=erster.clone().applyQuaternion(new T.Quaternion().setFromUnitVectors(richtung,tangente))
       x.applyAxisAngle(tangente,verdrehung*T.MathUtils.smoothstep(t,0,1))
       const z=v().crossVectors(tangente,x).normalize()
       const [breite,dicke]=querschnitt(1+s/lange,k)
       for(let i=0;i<anzahl;i++){
         const a=i*2*Math.PI/anzahl
         setze(ids[i],mitte.clone().addScaledVector(x,breite*Math.cos(a)).addScaledVector(z,dicke*Math.sin(a)))
       }
     }
   }
   // Das seitliche Polster hat unten einen 5-mm-Rand. Bei einer
   // Berührung mit dem Unterarm verteilt sich der Druck zu beiden
   // Seiten des Kontaktflecks. Der Radius bleibt an der Elle abgestützt.
   const platte=teil('GriffNeutral'+seite)
   function auflage(punkte,flaechen,bereich){
     const m=platte.matrixWorld,inv=m.clone().invert()
     const seitlich=v(1,0,0).transformDirection(m)
     const oben=v(0,1,0).transformDirection(m),aussen=v(0,0,-s).transformDirection(m)
     const n=aussen.clone().multiplyScalar(.893).addScaledVector(oben,-.45).normalize()
     const ort=v()
     return verdraengen(punkte,flaechen,p=>{
       if(!bereich.has(p.i))return
       ort.copy(p.ort).applyMatrix4(inv)
       const u=(ort.y+.0855)*1000,h=-s*ort.z*1000
       const rand=Math.abs(ort.x)
       if(rand>.046||u<-26||u>25)return
       // Abstand zur Ebene, zur runden Kante oder zur Unterseite.
       // Eine über den Rand hinaus verlängerte Tangentialebene
       // würde selbst den bereits vom Blech gelösten Ballen eindrücken.
       const ab=u>=0?h-5:h>=5?Math.hypot(h-5,u):-u
       // Auch die Kanten zwischen zwei Materialringen müssen
       // außerhalb der Rundung bleiben. Lokale Stützebene mit weichem
       // Auslauf über knapp zwei Ringabstände auf jeder Seite.
       const ebene=5.84-.893*(h-5)+.45*u
       const freiheit=1-T.MathUtils.smoothstep(Math.abs(u+2.6),7.4,22)
       const tiefe=Math.max(5.43-ab,ebene*freiheit-(1-freiheit)*2)
       const druck=n.clone().multiplyScalar(.001*(tiefe>1.55?tiefe:Math.max(0,tiefe+1.55)**2/6.2))
       const w=Math.sin(T.MathUtils.clamp(ort.x/.029,-1,1)*Math.PI/2)
       const frei=w*(1-T.MathUtils.smoothstep(rand,.029,.046))
       const breit=seitlich.clone().multiplyScalar(frei*Math.exp(-((u/11)**2)))
       const seit=seitlich.clone().multiplyScalar(frei*Math.exp(-((u/7.5)**2)))
       const normal=aussen.clone().multiplyScalar((h-34)/24).addScaledVector(seitlich,w).normalize()
       return {normal,druck,dicke:.0042*k,spannung:.48,breit,seitlich:seit}
     })
   }
   formen((i,q)=>p[i]=q)
   const z=zentrum(b)
   const orientierung=b.reduce((wert,i,j)=>wert+v().crossVectors(p[i].clone().sub(z),p[b[(j+1)%b.length]].clone().sub(z)).dot(aufwaerts),0)
   let vorher=a
   for(const ids of ringe){
     const reihe=ids.slice()
     if(orientierung<0)reihe.reverse()
     verbinden(vorher,reihe)
     vorher=reihe
   }
   verbinden(vorher,b)
   for(const i of b)rand.delete(i)
   for(const ids of ringe)for(const i of ids)rand.delete(i)
   verbindungen[seite]={formen,ringe,b,ballen,finger,schnitt:a,auflage:neutral?auflage:null}
 }
 const nachbarn=new Map()
 for(let i of rand)nachbarn.set(i,new Set())
 for(let i=0;i<index.length;i+=3)for(let j=0;j<3;j++){
   const a=index[i+j],b=index[i+(j+1)%3]
   nachbarn.get(a)?.add(b)
   nachbarn.get(b)?.add(a)
 }
 for(let pass=0;pass<(neutral?3:4);pass++){
   const neu=[]
   for(const [i,umfeld] of nachbarn){
     const mittel=v()
     for(const a of umfeld)mittel.add(p[a])
     neu.push([i,p[i].clone().lerp(mittel.divideScalar(umfeld.size),.31)])
   }
   for(const [i,q] of neu)p[i]=q
 }
 const normal=new Map()
 for(let i=0;i<index.length;i+=3){
   const ids=index.slice(i,i+3)
   if(ids.every(a=>a<altP.length&&!rand.has(a)))continue
   const [a,b,c]=ids.map(a=>p[a])
   const n=v().crossVectors(v().subVectors(b,a),v().subVectors(c,a))
   for(const id of ids){
     if(!normal.has(id))normal.set(id,v())
     normal.get(id).add(n)
   }
 }
 const map=new Map(),neu=new T.BufferGeometry()
 const skin=knochen.map((b,i)=>b.matrixWorld.clone().multiply(haut.skeleton.boneInverses[i]))
 const daten={position:[],normal:[],skinIndex:[],skinWeight:[],color:[]}
 for(let i of index){
   if(map.has(i))continue
   map.set(i,map.size)
   if(i<altP.length&&!rand.has(i)){
     for(const [name,werte] of Object.entries(daten)){
       const {array,itemSize:n}=attr[name]
       werte.push(...array.subarray(n*i,n*i+n))
     }
   }else{
     const bone=i<altP.length?attr.skinIndex.getX(i):bindung[i-altP.length]
     const inverse=skin[bone].clone().invert()
     daten.position.push(...p[i].clone().applyMatrix4(inverse).toArray())
     daten.normal.push(...normal.get(i).transformDirection(inverse).toArray())
     daten.skinIndex.push(bone,0,0,0)
     daten.skinWeight.push(1,0,0,0)
     daten.color.push(...farbe.toArray())
   }
 }
 for(const [name,werte] of Object.entries(daten)){
   const Attribut=name==='skinIndex'?T.Uint16BufferAttribute:T.Float32BufferAttribute
   neu.setAttribute(name,new Attribut(werte,attr[name].itemSize))
 }
 neu.setIndex(index.map(i=>map.get(i)))
 haut.geometry=neu
 return Object.fromEntries(Object.entries(verbindungen).map(([seite,{formen,ringe,b,auflage,ballen,schnitt,finger}])=>[seite,{
   finger:finger.filter(p=>map.has(p.i)).map(({i,werte})=>({i:map.get(i),ids:[map.get(i)],werte})),
   auflage,schnitt:new Set(schnitt.map(i=>map.get(i))),
   ballen:new Map([...ballen].filter(([i])=>map.has(i)).map(([i,w])=>[map.get(i),w])),
   ringe:ringe.map(reihe=>reihe.map(i=>map.get(i))),rand:b.map(i=>map.get(i)),
   formen:setze=>formen((i,q)=>setze(map.get(i),q))
 }]))
}
