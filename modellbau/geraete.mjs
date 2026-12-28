import {aussenanlage,bodentexturen} from './boden.mjs'
import * as T from 'three'
import * as Z from './zubehoer.mjs'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {v,node,ball,mat,mesh,tube,box,save,pi,rad} from './bauen.mjs'
const steel=mat(0xb9c7d0,.52),iron=mat(0x485565,.21),black=0x202931,grip=0x39464d,wood=0xe6b276,oak=0xc18450,teal=0x10968a,light=0xa9dace,grey=0x8596a2
const sides=[-1,1]
const catalog=[]
let category,standort='keller'
async function asset(id,name,details,build){
 let o=node(null,id)
 const clips=build(o)
 const soll={giboard:[1.06,.13,.28],kettlebell:[.195,.33,.139],dips:[1.015,.90,.8],hangboard:[.58,.15,.058],multipresse:[2.05,2.17,1.83],rudergeraet:[.62,1.07,2.42]}
 const bezug={giboard:'Decklänge laut GIBBON · Aufbau nach Kellerfotos angenähert',kettlebell:"Höhe belegt, Breite und Tiefe angenähert",hangboard:"Herstellermaße",backboard:"Maßzeichnung und Fotos · Griffformen angenähert",leisten:"Projektmaße",sloper:"Projektmaße",pockets:"Grifftiefe belegt",dips:"Herstellermaße",sz:"Herstellermaße",multipresse:"Technische Tabelle · Details nach Fotos",bank:"Flache Bank · Abmessungen angenähert",rudergeraet:"AirRow · B07G5M8D68 · Anleitung",scheiben:"Bohrung belegt"}
 const quelle={giboard:'https://www.gibbon-slacklines.com/de/products/slackboard-deck-play-black',kabelgriffe:'https://www.amazon.de/dp/B0DXZ8X3ZF',kettlebell:'https://de.findthisbest.com/f/kettlebells/18-kg',hangboard:'https://www.beastmaker.co.uk/products/beastmaker-2000-beech',backboard:'https://www.monkeytailclimbing.com/cdn/shop/files/7_44544c92-9039-4179-8f44-1edac9351d0e.jpg?v=1747810444&width=1946',multipresse:'https://www.maxxus.com/products/multipresse-8-1',bank:'https://www.maxxus.com/products/multipresse-8-1',rudergeraet:'https://d.otto.de/files/0e625c7c-72de-5d57-be01-55a598892b74.pdf#page=12',dips:'https://www.gornation.com/de/products/premium-dip-barren',sz:'https://www.gorillasports.de/products/sz-curlstange-120-cm-50-51-mm-aus-chrom',pockets:'https://www.target10a.com/de/86-systemgriffe'}
 if(soll[id]){
   const ext=new T.Box3().setFromObject(o,true).getSize(v())
   o.scale.copy(v(...soll[id]).divide(ext))
 }
 const bounds=new T.Box3().setFromObject(o,true),center=bounds.getCenter(v())
 o.position.set(-center.x,-bounds.min.y,-center.z)
 const masse=bounds.getSize(v()).toArray().map(a=>Math.round(a*10000)/10000)
 if(['sprossen_l','sprossen_zubehoer','sprossenwand','deckensprossen'].includes(id)){
   bezug[id]='Herstellermaße · Montage angenähert'
   quelle[id]=artimex
 }
 if(id==='tolymp_cross'||id==='sportpark'){
   bezug[id]=id==='sportpark'?'Mit Kiesbett · Platzmaße geschätzt':'Herstellermaße und Fotos · Aufbau angenähert'
   quelle[id]='https://www.tolymp.de/bestseller/tolymp-cross/'
 }
 const verbund={hangboard:'backboard',leisten:'backboard',griffe:'backboard',pockets:'backboard',sloper:'backboard',
   sprossenwand:'sprossen_l',deckensprossen:'sprossen_l',klimmzugstange:'multipresse',langhantel:'multipresse',
   sprungkasten_30:'sportpark',sprungkasten_40:'sportpark',sprungkasten_50:'sportpark'}
 const wetter=standort==='garten'?'Schönes Wetter':'Kein schönes Wetter'
 o.userData={standort,wetter,masse,bezug:bezug[id]||'Näherung',quelle:quelle[id]||''}
 if(id==='rudergeraet')o.userData.airrow={
   asin:'B07G5M8D68',regler:'Luftklappe',stufen:o.getObjectByName('Luftregler').userData.stufen.length,
   programme:['Schnellstart','Strecke','Zeit','Kalorien','Intervall 20/10','Intervall 10/20','Freies Intervall','Spiel']
 }
 if(id==='bank'||id==='bank_aufsatz')Object.assign(o.userData,{stufen,bezug:'Polstermaße laut Anleitung · Winkel ab Stufe 1 geschätzt',quelle:quelle.bank})
 if(verbund[id])o.userData.teilVon=verbund[id]
 let nr=0
 o.traverse(m=>{if(m.isMesh)m.userData.bauteil=id+'/'+nr++})
 if(id==='bank_aufsatz'){
   catalog.find(g=>g.id==='bank').variante={id,name,info:details,...o.userData}
 }else if(id==='sprossen_zubehoer'){
   catalog.find(g=>g.id==='sprossen_l').variante={id,name,info:details,...o.userData,bezug:'Zubehör und Montage nach Fotos angenähert'}
 }else if(id==='rudergriff'){
   catalog.find(g=>g.id==='kabelgriffe').variante={id,name,info:details,...o.userData}
 }else if(id==='tolymp_cross'){
   catalog.find(g=>g.id==='sportpark').variante={id,name,info:details,...o.userData}
 }else catalog.push({id,name,gruppe:category,info:details,...o.userData})
 await save(o,id,Array.isArray(clips)?clips:[],['sportpark','backboard','hangboard','griffe','leisten','pockets','giboard'].includes(id)||/^(steppbrett_|sprungkasten_|fersenkeil|gleitscheiben|medizinball|zugstange_lang|fussschlaufe)/.test(id)?bodentexturen:null)
}
const geo=new Map()
function rod(g,c,r,a,b,n=24){
 let u=v(...a),d=v(...b).sub(u)
 if(!geo.has(n))geo.set(n,new T.CylinderGeometry(1,1,1,n))
 let m=mesh(g,geo.get(n),c)
 m.position.copy(u).addScaledVector(d,.5);m.quaternion.setFromUnitVectors(v(0,1,0),d.clone().normalize());m.scale.set(r,d.length(),r)
 return m
}
function rail(g,c,d,a,b,w=d){
 let u=v(...a),t=v(...b).sub(u),m=box(g,c,w,t.length(),d,0,0,0,.003)
 m.position.copy(u).addScaledVector(t,.5);m.quaternion.setFromUnitVectors(v(0,1,0),t.normalize())
}
const xbar=(g,c,r,x,y,z,l,n)=>rod(g,c,r,[x-l/2,y,z],[x+l/2,y,z],n)
const ybar=(g,c,r,x,y,z,l,n)=>rod(g,c,r,[x,y-l/2,z],[x,y+l/2,z],n)
const zbar=(g,c,r,x,y,z,l,n)=>rod(g,c,r,[x,y,z-l/2],[x,y,z+l/2],n)
const bolt=(g,x,y,z,r=.005)=>{zbar(g,iron,r,x,y,z,.003);zbar(g,black,r*.49,x,y,z+.0017,.001,6)}
function path(x,y,w,h,r,p=new T.Shape()){
 x-=w/2;y-=h/2
 p.moveTo(x+r,y);p.lineTo(x+w-r,y);p.quadraticCurveTo(x+w,y,x+w,y+r);p.lineTo(x+w,y+h-r);p.quadraticCurveTo(x+w,y+h,x+w-r,y+h);p.lineTo(x+r,y+h);p.quadraticCurveTo(x,y+h,x,y+h-r);p.lineTo(x,y+r);p.quadraticCurveTo(x,y,x+r,y);return p
}
function extrude(g,c,p,d,z,bevel=.002){
 return mesh(g,new T.ExtrudeGeometry(p,{depth:d,bevelEnabled:bevel>0,bevelThickness:bevel,bevelSize:bevel,bevelSegments:2,curveSegments:8}),c,0,0,z)
}
// Schmale Aufdrucke aus Strichen, auch im eigenständigen GLB lesbar.
function marke(g,text,breite,ton,x,y,z){
 const zeichen={A:'060220405256 0353',B:'060040515243034354554606',C:'51110006065655',D:'06003051553606',E:'50000656 0343',F:'500006 0343',G:'51010006565333',H:'0006 0353 5056',I:'0050 2026 0656',K:'0006 500356',M:'0600235056',O:'104051554616050110',P:'06004051524303',R:'06004051524303 2356',S:'51100102134455561505',T:'0050 2026',W:'0005234550',0:'104051554616050110',2:'0110405152030656',5:'500003435455461605',1:'112026 0656',L:'000656',N:'06005650',3:'01104051524323535455461605',4:'400454 4046',6:'50100105164655544303',8:'104051524313020110 134354554616050413',7:'005016',9:'03535140100103 53554616',X:'0056 0650',U:'000516465550','.':'2526'}
 const logo=node(g,'Aufdruck',x,y,z),s=breite/(text.length*7)
 for(let j=0;j<text.length;j++){
   const vorlage=zeichen[text[j]]
   if(!vorlage)continue
   for(const pfad of vorlage.split(' ')){
     const pkt=i=>[(7*j+Number(pfad[i])-text.length*3.5)*s,(3-Number(pfad[i+1]))*s*1.28,0]
     for(let i=2;i<pfad.length;i+=2)rod(logo,ton,s*.68,pkt(i-2),pkt(i),8)
   }
 }
 return logo
}
// Zweistufiger Buchenblock. Die 20 Fräsungen besitzen je einen eigenen
// Taschenboden. Die äußeren Rampen fallen nach vorn deutlich steiler ab.
const rotbuche=new T.MeshStandardMaterial({name:'Rotbuche',roughness:.65,vertexColors:true})
function board(g){
 const holz=rotbuche
 const oben=new T.Shape(),unten=path(0,-.047,.564,.046,.017)
 oben.moveTo(-.267,-.022)
 oben.lineTo(.267,-.022);oben.quadraticCurveTo(.285,-.022,.285,-.004)
 oben.lineTo(.285,.016);oben.quadraticCurveTo(.285,.022,.28,.022)
 oben.lineTo(.101,.022);oben.quadraticCurveTo(.088,.022,.088,.035)
 oben.lineTo(.088,.063);oben.quadraticCurveTo(.088,.070,.080,.070)
 oben.lineTo(-.08,.070);oben.quadraticCurveTo(-.088,.070,-.088,.063)
 oben.lineTo(-.088,.035);oben.quadraticCurveTo(-.088,.022,-.101,.022)
 oben.lineTo(-.28,.022);oben.quadraticCurveTo(-.285,.022,-.285,.016)
 oben.lineTo(-.285,-.004);oben.quadraticCurveTo(-.285,-.022,-.267,-.022)
 const gebohrt=[]
 function tasche(panel,x,y,w,h,t,schraube=false){
   const z=(panel===oben?.058:.036)-t
   const radius=Math.min(w,h)*.47
   panel.holes.push(path(x,y,w,h,radius,new T.Path()))
   const boden=extrude(g,holz,path(x,y,w+.0006,h+.0006,radius),.001,z-.001,0)
   gebohrt.push([boden,z,schraube,x,y,t])
 }
 for(const s of sides){
    tasche(oben,s*.041,.034,.057,.021,s===1?.019:.038,true)
    for(const [x,w,d] of [[.078,.041,.039],[.137,.042,.034],[.18,.020,.04],[.241,.077,.032]])tasche(oben,x*s,-.001,w,.021,d,x===.241)
    for(const [x,w,d] of [[.079,.041,.018],[.136,.041,.021],[.18,.020,.018],[.238,.075,.013]])tasche(unten,x*s,-.048,w,.021,d,x===.238)
 }
 tasche(oben,0,-.001,.081,.021,.051)
 tasche(unten,0,-.048,.092,.021,.025)
 function faerben(m,ton){
   const geo=m.geometry,{position,uv}=geo.attributes,farben=[]
   for(let i=0;i<position.count;i++){
     const x=position.getX(i),y=position.getY(i),z=position.getZ(i)+m.position.z
     uv.setXY(i,.5+x*1.6,.5-y*5.25+z*.82)
     const f=ton??(.24+.76*T.MathUtils.smoothstep(z,.002,y<-.024?.036:.058))
     farben.push(f,f**1.18,f**1.34)
   }
   geo.setAttribute('color',new T.Float32BufferAttribute(farben,3))
 }
 for(const [boden,z,schraube,x,y,t] of gebohrt){
   faerben(boden,.30-4*t)
   if(schraube){
     zbar(g,0x603e26,.0043,x,y,z+.0002,.0007,32)
     zbar(g,steel,.0031,x,y,z+.0008,.0006,32)
     zbar(g,black,.0015,x,y,z+.0012,.0003,6)
   }
 }
 for(const [profil,d] of [[oben,.058],[unten,.036]]){
   const geo=new T.ExtrudeGeometry(profil,{depth:d-.009,bevelSize:.0045,bevelThickness:.0045,bevelSegments:5,curveSegments:10})
   if(profil===oben){
     const a=geo.attributes.position
     for(let i=0;i<a.count;i++){
       const y=a.getY(i)
       if(y>.05)a.setY(i,y-Math.max(0,a.getZ(i)-.012)*Math.tan(20*rad)*T.MathUtils.smoothstep(y,.05,.074))
     }
     geo.computeVertexNormals()
   }
   faerben(mesh(g,geo,holz,0,0,.0045))
 }
 for(const s of sides)for(const [x,w,grad] of [[.14,.095,35],[.237,.099,45]]){
   const geo=new T.ExtrudeGeometry(path(x*s,.048,w-.008,.044,.005),
     {depth:.050,bevelSize:.004,bevelThickness:.004,bevelSegments:6,curveSegments:8})
   const a=geo.attributes.position
   for(let i=0;i<a.count;i++){
     const y=a.getY(i),z=a.getZ(i)+.004
     const tief=Math.max(0,z-.023)*Math.tan(grad*rad)
     a.setY(i,.022+(y-.022)*(1-tief/.052))
   }
   geo.computeVertexNormals()
   faerben(mesh(g,geo,holz,0,0,.004),.98)
 }
 marke(g,'BEASTMAKER',.079,0x795335,-.132,.028,.0582)
 marke(g,'2000 SERIES',.078,0x795335,.134,.028,.0582)
}
function holzteil(m,ton=1){
 const geo=m.geometry,{position,uv}=geo.attributes,farben=[]
 m.material=rotbuche
 for(let i=0;i<position.count;i++){
   const x=position.getX(i),y=position.getY(i),z=position.getZ(i)
   uv.setXY(i,.5+x*1.6,.5-y*3.5+z*1.45)
   const f=typeof ton==='function'?ton(x,y,z):ton
   farben.push(f,f**1.16,f**1.32)
 }
 geo.setAttribute('color',new T.Float32BufferAttribute(farben,3))
 return m
}
function rungs(g){
 for(let [i,d] of [.035,.027,.019].entries()){
   const o=node(g,'Linebreaker_'+['L','M','S'][i],0,.075*(1-i),0)
   const leiste=mesh(o,new RoundedBoxGeometry(.50,.047,d,6,.007),wood,0,0,d/2)
   holzteil(leiste,1)
   for(let x of [-.224,-.096,.096,.224])schraube(o,x,0,d)
   marke(o,['L 35','M 27','S 19'][i],.047,0x714830,.176,.002,d+.0001)
 }
}
function schraube(g,x,y,z){
 zbar(g,0x513a2a,.005,x,y,z-.0003,.0013,36)
 zbar(g,steel,.00415,x,y,z+.0002,.001,36)
 zbar(g,black,.00184,x,y,z+.0007,.00045,6)
}
// Geschlossene Ringflächen von der äußeren Kontur bis in die Bohrung.
// Die Mundöffnung der Pockets sitzt oberhalb der dicksten Griffstelle.
function griffForm(g,profil,breite,hoehe,form,geschlossen=false){
 const a=[],index=[],n=80
 for(const [k,[r,z,offset=0]] of profil.entries()){
   for(let j=0;j<n;j++){
     const w=2*pi*j/n
     const [x,y]=form(Math.cos(w),Math.sin(w),w,r)
     a.push(x*r*breite,y*r*hoehe+offset,z)
     const u=k*n+j,b=k*n+(j+1)%n,c=(b+n)%(n*profil.length),d=(u+n)%(n*profil.length)
     if(!geschlossen||k<profil.length-1)index.push(u,b,c,u,c,d)
   }
 }
 if(geschlossen){
   // Die Sackbohrung endet vier Zentimeter unter der Grifflippe.
   // Vorder- und Rückseite schließen separat, ohne durchgehendes Loch.
   const end=n*(profil.length-1),mitte=a.length/3
   a.push(0,profil.at(-1)[2],.005,0,0,0)
   for(let j=0;j<n;j++){
     const next=(j+1)%n
     index.push(end+j,end+next,mitte,next,j,mitte+1)
   }
 }
 const geo=new T.BufferGeometry()
 geo.setIndex(index)
 geo.setAttribute('position',new T.Float32BufferAttribute(a,3))
 geo.setAttribute('uv',new T.Float32BufferAttribute(new Float32Array(2*a.length/3),2))
 geo.computeVertexNormals()
 return holzteil(mesh(g,geo,wood),(x,y,z)=>.52+.48*T.MathUtils.smoothstep(z,0,.035))
}
function holds(g){
 const satz=[[-.205,-.039,.080,.043,.039,-.04],[-.061,.045,.066,.052,.059,.18],
   [.057,-.029,.051,.060,.055,-.10],[.198,.020,.090,.061,.064,-.40]]
 for(const [k,[x,y,b,h,t,w]] of satz.entries()){
   const o=node(g,'Griff'+(k+1),x,y,0)
   o.rotation.z=w
   const rand=.0085/b
   griffForm(o,[[.96,0],[.994,.004],[1,t*.26],[.98,t*.49],[.91,t*.71],[.79,t*.85],
     [.64,t*.93],[.44,t*.983],[rand+.098,t],[rand+.018,t-.001],[rand,t-.003],[rand,0]],
     b,h,(x,y,a,r)=>{
       const f=T.MathUtils.smoothstep(r,.18,.94)
       const u=(1-f)+f*(1+.043*Math.sin(3*a+k))
       if(k===0)return [x*(1+.27*y*f),y-.64*f*Math.max(y,0)**3]
       return [x*u*(1-.12*y*f),y*u]
     })
   zbar(o,0x493629,.0085,0,0,(t-.005)/2,t-.005,48)
   zbar(o,steel,.007,0,0,t-.005,.002,48)
   zbar(o,black,.004,0,0,t-.004,.0005,6)
 }
}
function holes(g){
 for(let i=0;i<4;i++){
   const mono=i%2===0
   const o=node(g,(mono?'Mono_':'Zweifinger_')+(i+1),[-.248,-.143,.140,.247][i],0,0)
   const r=mono?.26:.407
   const m=griffForm(o,[[.955,0],[.994,.003],[1,.009],[.98,.017],[.934,.026],
     [.851,.035,.001],[.741,.041,.004],[.618,.044,.008],[r+.106,.045,.013],
     [r+.04,.044,.016],[r,.04,.018],[r-.025,.034,.018],[r-.04,.022,.018],[r-.043,.009,.018],[r-.052,.006,.018],[r-.095,.005,.018]],
     .049,.073,(x,y,a,r)=>[x*(1-.17*y*T.MathUtils.smoothstep(r,.45,.95)),y*(.65+.35*T.MathUtils.smoothstep(r,.40,.89))],true)
   const {position,color}=m.geometry.attributes
   for(let j=0;j<position.count;j++){
     if(j<9*80)continue
     const f=.14+.81*T.MathUtils.smoothstep(position.getZ(j),.01,.044)
     color.setXYZ(j,f,f**1.25,f**1.50)
   }
   m.updateWorldMatrix(true,false)
   for(const [x,y] of [[0,.053],[-.029,-.028],[.029,-.028]]){
     const strahl=new T.Raycaster(o.localToWorld(v(x,y,.09)),v(0,0,-1).transformDirection(o.matrixWorld))
     const z=o.worldToLocal(strahl.intersectObject(m)[0].point).z
     schraube(o,x,y,z)
   }
 }
}
function kuppe(g,j,sg,x,y){
   let r=[.045,.0575,.06][j],d=[.08,.0645,.1][j]
   let o=node(g,'Sloper'+j+(sg<0?'R':'L'),x*sg,y,0)
   let m=mesh(o,new T.SphereGeometry(r,56,28,0,2*pi,0,pi/2),wood)
   m.scale.y=(d-.008)/r;m.rotation.x=pi/2;zbar(o,oak,r,0,0,-.004,.008)
   bolt(o,0,0,d-.0082,.006)
}
function slopes(g){
 for(let j=0;j<3;j++)for(let s of sides)kuppe(g,j,s,s*(j-1)*.16,s*.062)
}
category='Klettern'
await asset('hangboard','Hangboard','Beastmaker 2000 · Zwei mittlere Pockets, zwei gestufte Griffreihen und geneigte Sloper.',board)
await asset('backboard','Drehbares Backboard','MonkeyTail · Beastmaker 2000, vier Pockets, vier Holzgriffe und drei Linebreaker-Leisten.',g=>{
 let axis=node(g,'Walze')
 for(let i=0;i<4;i++){
   let side=node(axis,'Seite_'+(i+1));side.rotation.x=i*pi/2
   // Gehrung an allen vier Längskanten der Walze.
   const platte=box(side,wood,.659,.225,.028,0,0,.0985,.005)
   const pos=platte.geometry.attributes.position
   for(let j=0;j<pos.count;j++)pos.setY(j,pos.getY(j)*(.0984+pos.getZ(j))/.1125)
   platte.geometry.computeVertexNormals()
   holzteil(platte,.88)
   for(let sg of sides){
     box(side,black,.022,.184,.004,sg*.318,0,.1145,.002)
     for(let y of [-.062,0,.062])schraube(side,sg*.318,y,.1165)
   }
   let add=node(side,'Griffmodul',0,0,.1125)
   if(i===0)board(add)
   if(i===1)holes(add)
   if(i===2)holds(add)
   if(i===3)rungs(add)
 }
 for(let i of sides){
   box(axis,iron,.006,.225,.225,.3325*i,0,0,.003)
   xbar(g,black,.058,.347*i,0,0,.028)
   let arm=node(g,'Wandarm'+i,.358*i,0,0)
   arm.rotation.y=pi/2
   let shape=path(.104,0,.32,.117,.05)
   shape.holes.push(path(.155,0,.139,.043,.018,new T.Path()))
   extrude(arm,black,shape,.007,-.0035,.001)
   box(g,iron,.081,.167,.008,.322*i,0,-.2605,.004)
   for(let y of [-.06,.06])bolt(g,i*.313,y,-.254,.006)
   xbar(g,steel,.016,i*.366,0,0,.011,8)
 }
})
for(let row of [['leisten','Campusleisten','Linebreaker Rungs · L 35 mm, M 27 mm und S 19 mm.',rungs],['griffe','Bouldergriffe','Vier Holzgriffe mit mittiger Befestigung.',holds],['pockets','Pockets','target10a · Zwei Deep 2-Fingerpockets und zwei Deep Monos. Grifftiefe 40 mm.',holes],['sloper','Campus-Sloper','Drei Paare gewölbter Holzgriffe in XS, S und M.',slopes]])await asset(...row)
category='Hängen & Stützen'
// Ansicht von unten und Seitenfoto der MAXXUS 8.1. Die zwei Bügel
// enden getrennt am Querträger. Maße und Biegeradien nach Fotoproportionen.
function klimmzugrahmen(g){
 const rahmen=node(g,'Klimmzugstange')
 const lack=mat(0x171b22,.26),gummi=mat(0x27282d),alu=mat(0xd8dce2,.49)
 const traeger=new T.Shape()
 traeger.moveTo(-.606,.437)
 traeger.lineTo(-.464,.498)
 traeger.quadraticCurveTo(-.431,.512,-.399,.512)
 traeger.lineTo(.399,.512)
 traeger.quadraticCurveTo(.431,.512,.464,.498)
 traeger.lineTo(.606,.437)
 traeger.lineTo(.606,.515)
 traeger.lineTo(.476,.571)
 traeger.quadraticCurveTo(.432,.59,.403,.59)
 traeger.lineTo(-.403,.59)
 traeger.quadraticCurveTo(-.432,.59,-.476,.571)
 traeger.lineTo(-.606,.515)
 traeger.closePath()
 const quer=extrude(rahmen,lack,traeger,.078,0,.004)
 quer.name='Klimmzugtraeger'
 quer.rotation.x=pi/2
 quer.position.y=2.079
 // U-Öse unter der Mitte des Trägers.
 tube(rahmen,alu,.004,[[-.03,2.0,.558],[-.03,1.98,.558],[-.025,1.969,.558],[0,1.967,.558],[.025,1.969,.558],[.03,1.98,.558],[.03,2.0,.558]],40)
 for(const i of sides){
   ybar(rahmen,steel,.0095,i*.03,1.997,.558,.004,40)
   ybar(rahmen,steel,.009,i*.03,2.085,.558,.01,6)
   const seite=i<0?'L':'R'
   const teil=node(rahmen,'Klimmzugbuegel_'+seite)
   const y=2.016,z=.748,r=.0135
   // Ein durchgehend gebogenes Rohr vom engen Parallelgriff bis zum Außengriff.
   const kurve=new T.CurvePath()
   const ort=(x,t)=>v(i*x,y,t)
   kurve.add(new T.LineCurve3(ort(.087,.58),ort(.087,z-.05)))
   kurve.add(new T.CubicBezierCurve3(ort(.087,z-.05),ort(.087,z-.0224),ort(.1094,z),ort(.137,z)))
   kurve.add(new T.LineCurve3(ort(.137,z),ort(.341,z)))
   kurve.add(new T.QuadraticBezierCurve3(ort(.341,z),ort(.355,z),v(.368*i,y-.005,z+.001)))
   const ende=v(i*.555,y-.075,z+.017)
   kurve.add(new T.LineCurve3(v(.368*i,y-.005,z+.001),ende))
   mesh(teil,new T.TubeGeometry(kurve,104,r,32),lack).name='Innenbogen_'+seite
   rod(teil,lack,r,[.303*i,y,.58],[.303*i,y,z],40).name='Aussensteg_'+seite
   rod(teil,lack,r,[.109*i,y,.58],[.283*i,y,z],40).name='Diagonale_'+seite
   for(const x of [.087,.303]){
     zbar(teil,lack,.016,i*x,y,.592,.007,48)
     zbar(teil,lack,.012,i*x,y,.51,.011,40)
   }
   const achse=ende.clone().sub(v(.368*i,y-.005,z+.001)).normalize()
   const punkt=abstand=>ende.clone().addScaledVector(achse,abstand).toArray()
   rod(teil,gummi,.017,punkt(-.196),punkt(.001),56).name='Breitgriff_'+seite
   rod(teil,alu,.0173,punkt(0),punkt(.019),56).name='Endkappe_'+seite
   for(const d of [.003,.014])rod(teil,steel,.0175,punkt(d),punkt(d+.001),56)
 }
 return rahmen
}
await asset('klimmzugstange','Klimmzugstange','Zwei getrennte Bügel mit engen und weiteren Parallelgriffen, Diagonalen, geraden Quergriffen und gepolsterten, abgewinkelten Enden.',klimmzugrahmen)
await asset('ringe','Turnringe','Zwei frei hängende Holzringe mit Gurt und Schnalle.',g=>{
 for(let i of sides){
  let o=node(g,i<0?'Ring_R':'Ring_L',.267*i,0,0)
  mesh(o,new T.TorusGeometry(.105,.014,18,72),wood)
  for(let z of [-.016,.016])box(o,black,.032,.678,.004,0,.448,z,.001)
  for(let j=0;j<12;j++)box(o,j%3?grey:light,j%3?.009:.019,.003,.001,-.004,.24+j*.043,.018)
  for(let y of [.105,.788])xbar(o,black,.019,0,y,0,.032)
  box(o,iron,.049,.065,.044,0,.192,.004,.006);box(o,teal,.038,.034,.004,0,.20,.027,.002)
 }
})
// Artimex 221-MDW. Im lokalen System zeigt Y längs der Wangen, +Z in den Raum.
// Beide Montagerichtungen verwenden dasselbe Griffprofil und dieselben Achsen.
const artimex='https://www.artimex-sport.com/de/produkte/set-sprossenwand-f-r-wand-und-decke-artikelnr-221-mdw-39803'
const lack=mat(0xfafaf9,.025),kanteWeiss=mat(0xcfd4d6,.15)
const buche=new T.MeshStandardMaterial({name:'Buche',roughness:.65,vertexColors:true})
const stirnholz=mat(0xb58053)
const wangeX=.43,griffY=2.27,versatz=.075
// Die Maserung ist mit den Längslinien des ovalen Profils verbunden.
function holzprofil(){
 const g=new T.CylinderGeometry(1,1,.82,40,28).rotateZ(-pi/2).scale(1,.02,.015)
 const {position:p}=g.attributes,farben=[]
 const basis=new T.Color(0xd2a378)
 for(let i=0;i<p.count;i++){
   const x=p.getX(i),a=Math.atan2(p.getY(i)/.02,p.getZ(i)/.015)
   const f=a+.043*Math.sin(6*x+a*2)+.012*Math.sin(19*x-3*a)
   const licht=.98+.065*Math.sin(11*f)+.034*Math.cos(23*f-3*x)+.025*Math.cos(5*f+6*x)
   const anschluss=.78+.22*T.MathUtils.smoothstep(.41-Math.abs(x),0,.043)
   farben.push(...basis.clone().multiplyScalar(licht*anschluss).toArray())
 }
 g.setAttribute('color',new T.Float32BufferAttribute(farben,3))
 return g
}
const profil=holzprofil()
const kopfprofil=profil.clone().scale(.002/.82,.97,.97)
kopfprofil.deleteAttribute('color')
const buchse=new T.CylinderGeometry(1,1,.001,32).rotateZ(-pi/2).scale(1,.021,.016)
function leiter(g,decke){
 const typ=decke?'Decken':'Wand'
 const o=node(g,typ+'holme')
 if(decke)o.rotation.x=pi/2
 const tiefe=decke?.164:.129
 const winkel=decke?[.125,.535,.945,1.355,1.765,2.175]:[.185,.80,1.50,2.115]
 for(const s of sides){
   const x=s*wangeX
   const seite=s<0?'Links':'Rechts'
   const holm=node(o,typ+'wange_'+seite,x)
   // Fußschutz, Vierkantstahl und aufgeschweißte T-Endstücke
   const fuss=decke?.005:.092
   box(holm,lack,.04,2.24-fuss,.06,0,(2.24+fuss)/2,0,.0024)
   box(holm,decke?kanteWeiss:black,.04,fuss,.061,0,fuss/2,0,.002)
   box(holm,lack,.04,.06,.214,0,griffY,0,.0028)
   for(const richtung of sides)box(holm,kanteWeiss,.039,.058,.002,0,griffY,richtung*.107,.001)
   for(const [j,y] of winkel.entries()){
     const halter=node(holm,typ+'winkel_'+seite+'_'+(j+1),0,y,0)
     box(halter,lack,.031,.034,tiefe-.03,0,0,-(tiefe+.03)/2,.002)
     box(halter,lack,.036,.087,.005,0,.022,-tiefe+.0025,.001)
     zbar(halter,steel,.011,0,.045,-tiefe+.006,.003)
     zbar(halter,iron,.0068,0,.045,-tiefe+.01,.007,6)
   }
   for(const y of [.23,1.13,2.03]){
     const oese=node(holm,typ+'oese_'+seite+'_'+Math.round(y*100),s*.02,y+.045,0)
     oese.rotation.y=s<0?pi:0
     mesh(oese,new T.TorusGeometry(.016,.0035,10,32,pi),lack,.012,0,0).rotation.z=-pi/2
     for(const d of sides)xbar(oese,lack,.0035,.005,d*.016,0,.016)
   }
 }
 const ende=node(o,typ+'doppelgriff',0,griffY,0)
 function sprosse(n,y,z,paar=false){
   const stab=mesh(paar?ende:o,profil,buche,0,y,z)
   stab.name=typ+'sprosse_'+n
   stab.userData={griffachse:'X',freieBreite:.82,querschnitt:[.04,.03],doppelgriff:paar}
   for(const s of sides){
     mesh(stab,buchse,iron,s*.4496,0,0)
     mesh(stab,kopfprofil,stirnholz,s*.44919,0,0)
   }
 }
 for(let n=1;n<=13;n++)sprosse(n,.23+.15*(n-1),0)
 sprosse(14,0,-versatz,true)
 sprosse(15,0,versatz,true)
}
function kellerLeiter(g,zubehoer=false){
 leiter(node(g,'Wandteil'),false)
 leiter(node(g,'Deckenteil',0,2.36,.108),true)
 const stange=node(g,'Klimmzugstange',0,2.36-versatz,2.378)
 for(const s of sides){
   xbar(stange,grip,.021,s*.297,0,0,.163,56)
   for(const i of sides)xbar(stange,black,.0215,s*.297+i*.081,0,0,.004,48)
 }
 node(g,'Standpunkt',0,zubehoer?.062:0,zubehoer?1.77:1.56)
 if(!zubehoer)return
 const matte=node(g,'Turnmatte',0,0,1.184)
 box(matte,0x243b8a,1.025,.062,2.03,0,.031,0,.026)
 for(let s of sides){
   for(let j of sides)box(matte,0xe5cf9f,.096,.062,.105,j*.467,.031,s*.961,.02)
   const z=.108+.23+8*.15
   const ring=node(g,'Holzring_'+s,s*.242,.982,z)
   mesh(ring,new T.TorusGeometry(.105,.014,18,72),wood)
   for(let i of sides)box(ring,0x17181c,.035,1.28,.004,0,.74,i*.021,.001)
   for(let j=0;j<20;j++)box(ring,0x923e37,.01,.003,.001,-.004,.243+j*.053,.0232)
   for(let y of [.105,1.378])xbar(ring,0x17181c,.023,0,y,0,.035)
   box(ring,black,.046,.069,.055,0,1.27,0,.005)
   box(ring,iron,.036,.035,.01,0,1.278,.031,.003)
   const ende=node(g,'Haengegriffe_'+s,0,2.36-.075,2.378)
   // Das Griffband liegt bereits auf der Endstange.
   const sechseck=node(ende,'Holzsechseck_'+s,.383*s,-.202,0)
   const p=new T.Shape()
   for(let k=0;k<=6;k++)p[k?'lineTo':'moveTo'](.084*Math.cos(k*pi/3),.084*Math.sin(k*pi/3))
   extrude(sechseck,oak,p,.024,-.012)
   const rand=new T.Shape()
   for(const [j,r] of [.082,.065].entries()){
     let pfad=j?new T.Path():rand
     for(let k=0;k<=6;k++)pfad[k?'lineTo':'moveTo'](r*Math.cos(k*pi/3),r*Math.sin(k*pi/3))
     if(j)rand.holes.push(pfad)
   }
   extrude(sechseck,wood,rand,.01,.011,.001)
   zbar(sechseck,black,.0055,0,0,0,.031)
   for(const j of sides)rod(ende,black,.0023,[.383*s,-.202,.015*j],[.39*s,.006,j*.017])
   const stab=node(ende,'Holzstab_'+s,.184*s,-.194,-.011)
   ybar(stab,wood,.016,0,0,0,.155,32)
   mesh(stab,new T.TorusGeometry(.014,.0025,8,24),steel,0,.09,0)
   ybar(ende,black,.004,.184*s,-.049,-.011,.115)
 }
}
await asset('sprossen_l','Sprossenwand mit Deckenleiter','Artimex 221-MDW · Zwei Elemente à 230 × 90 cm mit weißen Stahlwangen, ovalen Buchensprossen und Klimmzugstange am freien Ende.',g=>kellerLeiter(g))
await asset('sprossen_zubehoer','Sprossenwand mit Deckenleiter','Artimex 221-MDW · Mit Turnringen, hängenden Holzgriffen und blauer Turnmatte.',g=>kellerLeiter(g,true))
await asset('sprossenwand','Sprossenwand','Artimex 221-MDW · Wandteil 230 × 90 cm mit 13 Einzelsprossen und einem Doppelgriff oben.',g=>leiter(g,false))
await asset('deckensprossen','Deckensprossen','Artimex 221-MDW · Deckenteil 230 × 90 cm mit 13 Einzelsprossen und einem Doppelgriff am freien Ende.',g=>leiter(g,true))
function stands(g){
 for(let i of sides){
  let h=.26,w=.396,o=node(g,'Holm'+i,i*.287,0,0)
  for(let sg of sides){
   let z=sg*w/2
   box(o,0x15191d,.229,.042,.074,0,.031,z,.006)
   for(let k of sides)box(o,black,.047,.061,.084,k*.096,.031,z,.008)
    box(o,0x1d2126,.047,h-.02,.046,0,.15,z,.005)
    zbar(o,black,.0235,0,h,z,.064)
    bolt(o,0,h,z+.028)
  }
  zbar(o,wood,.019,0,h,0,w+.047)

 }
}
await asset('dips','Dip-Barren','GORNATION Premium · 90 cm hoch, 80 cm lang. Griff Ø 40 mm, verstellbare Breite.',g=>{
 for(let i of sides){
   let bar=node(g,'Holm'+i,.2575*i,0,0)
   tube(bar,black,.02,[[0,.039,-.38],[0,.725,-.38],[0,.815,-.375],[0,.87,-.329],[0,.88,-.25],[0,.88,.25],[0,.87,.329],[0,.815,.375],[0,.725,.38],[0,.039,.38]],96)
   for(let j of sides){
    box(bar,0x1d2025,.498,.037,.039,0,.026,j*.38,.005)
    for(let sg of sides)box(bar,0x23252b,.055,.052,.049,sg*.222,.026,j*.38,.005)
    for(let z of [.325,.37,.415])xbar(bar,grey,.004,.02*i,z,j*.38,.006)
   }
 }
})
await asset('parallettes','Parallettes','Hohe Liegestützgriffe mit Holzholm und schwarzen Standfüßen.',stands)
// Zubehör vom 24.12.2026, Bau in zubehoer.mjs
for(const h of [15,20,25])await asset('steppbrett_'+h,'Steppbrett '+h+' cm','GORILLA SPORTS Aerobic Stepper XL · 95 cm lang, oben 28 cm tief, Höhe '+h+' cm von drei Stufen (15, 20, 25 cm). Nach Maßzeichnung und Produktbildern.',g=>Z.steppbrett(g,h/100))
category='Freie Gewichte'
function bell(o){
 xbar(o,steel,.016,0,0,0,.32)
 for(let i of sides){
  for(let j=0;j<4;j++){
    let x=i*(.084+j*.023)
    xbar(o,black,.092,x,0,0,.021,32)
    xbar(o,0x17181c,.085,x,0,0,.023,32)
  }
  xbar(o,iron,.067,i*.169,0,0,.016,36)
  xbar(o,0x121417,.052,i*.178,0,0,.006)
  xbar(o,black,.044,i*.182,0,0,.008)
  xbar(o,steel,.036,i*.189,0,0,.01,48)
  xbar(o,black,.021,i*.066,0,0,.01)
 }
 for(let j=-5;j<=5;j++)xbar(o,iron,.0165,j*.009,0,0,.004)
}
await asset('kurzhanteln','Kurzhanteln','ATIVAFIT · Drehgriff mit acht Gewichtsstufen von 2 bis 20 kg. Maße für beide Hanteln zusammen.',g=>{for(let i of sides)bell(node(g,'Hantel'+i,0,0,.12*i))})
await asset('kettlebell','Kettlebell','Fiar · Gehäuse mit seitlichem Steckstift, Metallgriff und sechs Gewichtsstufen von 3,8 bis 18 kg.',g=>{
 const chalk=0xe0e7e5
 mesh(g,new RoundedBoxGeometry(.176,.206,.139,5,.037),chalk,0,.104,0)
 box(g,grip,.145,.007,.117,0,.004,0,.003)
 for(let i of sides){
   box(g,0xb7c4c6,.003,.138,.025,.088*i,.086,0,.001)
   for(let j=0;j<6;j++){
     let y=.031+j*.022
     xbar(g,steel,.0077,.09*i,y,0,.003)
     xbar(g,iron,.0058,.092*i,y,0,.003)
   }
   xbar(g,iron,.0075,.094*i,.141,0,.011)
   mesh(g,new T.TorusGeometry(.012,.0032,10,40),0xbb6f2a,i*.095,.124,0).rotateY(pi/2).scale.y=1.35
   for(let j=0;j<15;j++){
     let x=(j-7)*.0078
     let l=Math.min(.032,.061-Math.abs(x))
     rod(g,0xd1dad9,.00072,[x-l,.086-l*1.35,i*.0695],[x+l,.086+l*1.35,i*.0695],6)
   }
 }
 tube(g,steel,.013,[[-.051,.193,0],[-.068,.252,0],[-.06,.294,0],[-.036,.313,0],[0,.316,0],[.036,.313,0],[.06,.294,0],[.068,.252,0],[.051,.193,0]],72)
})
function barbell(g,ez){
 let w=ez?.6:1.09
 if(ez)tube(g,steel,.014,[[-.44,0,0],[-.338,0,0],[-.24,.037,0],[-.105,-.023,0],[0,.012,0],[.105,-.023,0],[.24,.037,0],[.338,0,0],[.44,0,0]],90)
 else xbar(g,steel,.015,0,0,0,1.4)
 for(let i of sides){
  let d=ez?.180:.398,x=w-d
  xbar(g,steel,.025,i*(w-d/2),0,0,d)
  xbar(g,iron,.042,(x-.01375)*i,0,0,.0275)
  xbar(g,teal,.026,(w-.018)*i,0,0,.013)
  if(!ez)xbar(g,grey,.0154,i*.427,0,0,.34)
 }
}
await asset('sz','SZ-Stange','GORILLA SPORTS · Gebogene 28-mm-Griffstange mit zwei 18 cm langen Scheibenaufnahmen.',g=>barbell(g,true))
await asset('langhantel','Langhantel','Gerade Hantelstange mit Scheibenaufnahmen.',g=>barbell(g,false))
function drehprofil(g,material,profil){
 const punkte=[...profil,profil[0]].reverse().map(([r,z])=>new T.Vector2(r,z))
 return mesh(g,new T.LatheGeometry(punkte,112).rotateX(pi/2),material)
}
function plate(g,r,d,gewicht){
 const h=d/2
 // Durchgängige Stahlbuchse mit Fase und ein umlaufender, höherer Gummirand.
 const front=[[.035,h-.001],[.039,h],[.043,h-.0004],[.049,h-.004],[r*.78,h-.004],
   [r*.82,h-.003],[r*.85,h],[r-.006,h],[r-.003,h-.0008],[r-.001,h-.0026],[r,h-.005]]
 drehprofil(g,mat(0x25282c,.06),[...front,...front.map(([x,y])=>[x,-y]).reverse()])
 drehprofil(g,steel,[[.0255,h-.001],[.027,h+.0005],[.033,h+.0005],[.035,h-.001],
   [.035,-h+.001],[.033,-h-.0005],[.027,-h-.0005],[.0255,-h+.001]])
 for(let i of sides){
   const face=node(g,'Flanke',0,0,i*h)
   face.rotation.y=i<0?pi:0
   for(const [rr,t,c,z] of [[r*.89,.0014,0x44484c,0],[r*.755,.00165,0x187769,-.004],[.038,.001,grip,0]])
     mesh(face,new T.TorusGeometry(rr,t,10,112),c,0,0,z)
   if(gewicht){
     marke(face,gewicht,r*.132*gewicht.length,0xd4d8d8,0,r*.603,-.00365)
     marke(face,'KG',r*.227,0xabb3b8,0,-r*.603,-.00365)
   }
 }
}
await asset('fersenkeil','Fersenkeile','VLFIT Korkkeile · 2 Stück, je 23 × 12 × 6,5 cm. Profil nach Produktbild.',Z.fersenkeil)
await asset('gleitscheiben','Gleitscheiben','CAMPTECK Gleitscheiben · 2 Stück, Ø 17,8 cm, 7,5 mm dick, Stoff und Kunststoff.',Z.gleitscheiben)
await asset('gymnastikstab','Gymnastikstab','SPORT-TEC Turnstab · 120 cm, Ø 2,5 cm, blauer Kunststoff.',Z.gymnastikstab)
for(const [id,kg] of [['medizinball',3],['medizinball_5',5]])await asset(id,'Medizinball '+kg+' kg','GORILLA SPORTS Medizinball Schwarz/Silber · Gummi, Ø 23 cm, '+kg+' kg. Griffflächen und Linien nach Produktbild.',g=>Z.medizinball(g,kg))
await asset('scheiben','Hantelscheiben','Beispielgrößen für 2,5 kg, 5 kg und 10 kg mit 50-mm-Aufnahme.',g=>{
 for(let [k,r] of [.102,.14,.181].entries())plate(node(g,'Scheibe'+k,(k-1)*.332,r,0),r,.022+.006*k,['2.5','5','10'][k])
})
// Zum Heben vom Boden: je Seite eine 10-kg-Scheibe (Durchmesser 36,2 cm) direkt am Stellring. Die Schaftmitte liegt damit 18,1 cm hoch.
await asset('sz_scheiben','SZ-Stange mit Scheiben','GORILLA SPORTS · SZ-Curlstange mit je einer 10-kg-Scheibe je Seite, Schaftmitte 18,1 cm über dem Boden.',g=>{
 const o=node(g,'Stange',0,.181,0)
 barbell(o,true)
 for(let i of sides){const s=node(o,'Scheibe_'+i,i*.4382,0,0);s.rotation.y=i*pi/2;plate(s,.181,.034,'10')}
})
category='Kraftstation'
// Reihenfolge der Aufnahmen. Stufe 0 ist per Definition waagerecht.
// Die positiven Winkel sind aus den Ansichten geschätzt.
const stufen=[0,15,25,40,55,65,80].map((neigung,stufe)=>({
 stufe,neigung,sitz:[0,5,8,10,12,12,12][stufe],foto:[3061,3062,3063,3064,3066,3067,3068][stufe]
}))
const lackSchwarz=mat(0x171b22,.26),polsterton=mat(0x28292e),chrom=mat(0xd8dce2,.49)
function schrift(g){
 const linien=[
  [[0,0],[0,1],[.4,.51],[.8,1],[.8,0]],
  [[0,0],[0,.77],[.18,1],[.52,1],[.7,.77],[.7,0]],[[0,.44],[.7,.44]],
  [[0,0],[.8,1]],[[0,1],[.8,0]],
  [[0,0],[.8,1]],[[0,1],[.8,0]],
  [[0,1],[0,.19],[.13,0],[.53,0],[.66,.19],[.66,1]],
  [[.68,.78],[.68,.91],[.54,1],[.12,1],[0,.89],[0,.61],[.12,.51],[.56,.51],[.68,.39],[.68,.11],[.54,0],[.13,0],[0,.12],[0,.22]]
 ]
 const logo=node(g,'Schriftzug')
 for(const [j,l] of linien.entries()){
   const x=[-3.1,-2.05,-2.05,-.91,-.91,.12,.12,1.31,2.25][j]
   const xx=j>2&&j<7
   for(let i=1;i<l.length;i++){
     const pkt=([u,w])=>[(x+u)*.022,.0004,(.5-w)*.025]
     rod(logo,xx?0x417cd8:0xe9e6db,xx?.0025:.0016,pkt(l[i-1]),pkt(l[i]),8)
   }
 }
 const rand=path(0,0,.046,.039,.008)
 const k=rand.getPoints(8).map(p=>[p.x,.0005,p.y])
 tube(logo,0xe9e6db,.0011,k.slice(0,-1),48,true)
 return logo
}
function polsterform(parent,ruecken){
 // 840 × 330 × 50 und 370 × 300 × 50 mm gemäß Teileliste, mit 10 mm Kantenradius.
 const o=node(parent,ruecken?'Rueckenpolster':'Sitzpolster',0,.02,ruecken?-.012:.006)
 const p=new T.Shape()
 p.moveTo(0,.01)
 if(ruecken){
   p.bezierCurveTo(.118,.01,.155,.051,.155,.143)
   p.bezierCurveTo(.155,.272,.106,.315,.112,.465)
   p.bezierCurveTo(.117,.622,.14,.692,.124,.745)
   p.bezierCurveTo(.103,.823,.055,.83,0,.83)
   p.bezierCurveTo(-.055,.83,-.103,.823,-.124,.745)
   p.bezierCurveTo(-.14,.692,-.117,.622,-.112,.465)
   p.bezierCurveTo(-.106,.315,-.155,.272,-.155,.143)
   p.bezierCurveTo(-.155,.051,-.118,.01,0,.01)
 }else{
   p.bezierCurveTo(.105,.01,.14,.033,.14,.102)
   p.bezierCurveTo(.14,.205,.117,.23,.106,.277)
   p.bezierCurveTo(.093,.342,.061,.36,0,.36)
   p.bezierCurveTo(-.061,.36,-.093,.342,-.106,.277)
   p.bezierCurveTo(-.117,.23,-.14,.205,-.14,.102)
   p.bezierCurveTo(-.14,.033,-.105,.01,0,.01)
 }
 const leder=mesh(o,new T.ExtrudeGeometry(p,{depth:.030,bevelThickness:.01,bevelSize:.01,bevelSegments:5,curveSegments:12}),polsterton,0,.010,0)
 leder.rotation.x=-pi/2
 if(!ruecken)leder.scale.y=-1
 const k=p.getPoints(14).slice(0,-1),s=ruecken?-1:1
 for(const y of [.008,.042]){
   const rand=k.map((u,j)=>{
     const tangente=k[(j+1)%k.length].clone().sub(k[(j+k.length-1)%k.length]).normalize()
     return [u.x+.009*tangente.y,y,s*(u.y-.009*tangente.x)]
   })
   tube(o,0x44464c,.00165,rand,128,true)
 }
 if(ruecken){
   schrift(o).position.set(0,.05,-.558)
   for(const z of [-.50,-.617]){
     const w=z===-.50?.112:.121
     xbar(o,0x12141a,.0015,0,.05,z,w*2)
     xbar(o,0x747478,.00065,0,.05,z+.003,w*2)
   }
   node(o,'LatzugSitzflaeche',0,.05,-.617)
 }else node(o,'Sitzflaeche',0,.05,.18)
}
function bankSpuren(g){
 const teile=['SchlittenBank','Rueckenlehne','Sitz','Lehnenstuetze','Beinstrecker'].map(n=>g.getObjectByName(n))
 const [schlitten,lehne,sitz,arm,hebel]=teile
 // Starre Strebe zwischen hinterem Lager und dem Rahmen der Lehne.
 const fuss=v(0,.297,-.803),anschluss=v(0,-.013,-.349)
 const positionen=stufen.map(({neigung,sitz:kipp})=>{
   lehne.rotation.x=neigung*rad
   sitz.rotation.x=-kipp*rad
   const oben=anschluss.clone().applyQuaternion(lehne.quaternion).add(lehne.position)
   oben.y+=schlitten.position.y
   schlitten.position.z=fuss.z+Math.sqrt(.435**2-(oben.y-fuss.y)**2)-oben.z
   oben.z+=schlitten.position.z
   arm.position.copy(fuss)
   arm.rotation.x=-Math.atan2(oben.y-fuss.y,oben.z-fuss.z)
   return [schlitten.position,lehne.quaternion,sitz.quaternion,arm.quaternion].map(q=>q.toArray())
 })
 const zeiten=stufen.map(s=>s.stufe)
 const spuren=teile.slice(0,4).map((teil,i)=>{
   const Typ=i?T.QuaternionKeyframeTrack:T.VectorKeyframeTrack
   return new Typ(teil.name+(i?'.quaternion':'.position'),zeiten,positionen.flatMap(p=>p[i]),T.InterpolateDiscrete)
 })
 // Das Sitzpolster vor der steigenden Vorderkante der Lehne führen.
 // Versatz auf dem Träger, die beiden Drehachsen bleiben ortsfest.
 const polster=sitz.getObjectByName('Sitzpolster')
 const versatz=[0,0,0,.002,.013,.022,.033]
 spuren.push(new T.VectorKeyframeTrack('Sitzpolster.position',zeiten,
   zeiten.flatMap(i=>[0,polster.position.y,polster.position.z+versatz[i]]),T.InterpolateDiscrete))
 const bankClip=new T.AnimationClip('Bankstufen',-1,spuren)
 // Mit eingestecktem Curlpult stößt der Beinstrecker ab 43 Grad an das Armpolster, die Bewegung hält dort bei 40 Grad an.
 // Die Zeit bleibt Winkel durch 65, damit der Regler der Geräteansicht weiter die richtigen Grad zeigt.
 const winkel=w=>new T.Quaternion().setFromAxisAngle(v(1,0,0),-w*rad).toArray(),pult=!!g.getObjectByName('Curlpult')
 const beinClip=new T.AnimationClip('Fusstrainer',-1,[new T.QuaternionKeyframeTrack(
   hebel.name+'.quaternion',pult?[0,40/65,1]:[0,1],pult?[0,0,0,1,...winkel(40),...winkel(40)]:[0,0,0,1,...winkel(65)])])
 teile.slice(0,4).forEach((teil,i)=>(i?teil.quaternion:teil.position).fromArray(positionen[0][i]))
 return [bankClip,beinClip]
}
function bench(g,aufbau=false){
 const rahmen=lackSchwarz
 const basis=node(g,'Grundrahmen')
 box(basis,rahmen,.069,.069,1.28,0,.238,-.176,.006)
 box(basis,rahmen,.605,.057,.068,0,.036,-.803,.006)
 rail(basis,rahmen,.065,[0,.034,-.803],[0,.29,-.803],.06)
 rail(basis,rahmen,.045,[0,.055,-.803],[0,.223,-.675])
 xbar(basis,chrom,.014,0,.297,-.803,.113)
 xbar(basis,rahmen,.077/2,0,.038,.449,.307)
 for(let i of sides){
   box(basis,0x26282a,.058,.072,.078,i*.2885,.036,-.803,.006)
   box(basis,rahmen,.025,.023,.081,i*.199,.035,-.857,.003)
   xbar(basis,black,.036,i*.199,.036,-.883,.032)
   xbar(basis,steel,.012,i*.199,.036,-.883,.038)
   const k=new T.Shape()
   k.moveTo(.009,.404);k.lineTo(.119,.404)
   k.bezierCurveTo(.229,.404,.251,.341,.251,.257)
   k.lineTo(.251,.171);k.lineTo(.315,.171);k.lineTo(.315,.257)
   k.bezierCurveTo(.315,.382,.25,.469,.119,.469)
   k.lineTo(.009,.469);k.closePath()
   const patte=extrude(basis,rahmen,k,.037,0,.002)
   patte.rotation.x=pi/2;patte.scale.x=i;patte.position.y=.051
   box(basis,0x26272b,.069,.063,.071,i*.283,.0315,.166,.005)
 }
 for(let z of [-.666,-.481,-.295,-.109,.077,.263]){
   box(basis,0x080a0b,.016,.002,.095,0,.272,z,.001)
   for(const x of sides)box(basis,iron,.002,.002,.096,x*.009,.272,z)
 }
 const schlitten=node(g,'SchlittenBank',0,.3818,0)
 const lehne=node(schlitten,'Rueckenlehne',0,0,-.023)
 const sitz=node(schlitten,'Sitz',0,0,.024)
 const stuetze=node(g,'Lehnenstuetze')
 box(stuetze,rahmen,.038,.041,.435,0,0,.2175,.004)
 xbar(lehne,chrom,.013,0,-.013,-.349,.155)
 for(let i of sides){
   box(lehne,rahmen,.028,.04,.733,i*.052,0,-.362,.004)
   box(schlitten,rahmen,.012,.142,.19,i*.044,-.086,.041,.006)
   box(sitz,rahmen,.037,.036,.298,i*.042,.001,.137,.005)
   for(const [y,z] of [[-.007,-.023],[-.008,.024],[-.09,-.013],[-.094,.109]]){
     xbar(schlitten,chrom,.009,.054*i,y,z,.011,6)
   }
 }
 box(schlitten,rahmen,.095,.041,.176,0,-.078,.041,.003)
 xbar(schlitten,chrom,.015,0,0,-.023,.145)
 xbar(schlitten,chrom,.014,0,0,.024,.135)
 ybar(schlitten,rahmen,.024,0,-.181,.041,.056)
 polsterform(lehne,true)
 polsterform(sitz,false)
 // Runde, oben offene Steckaufnahme. Die Polsterrollen gehören zum eigenen Schwenkbügel.
 const fassung=node(g,'Steckaufnahme',0,0,.457)
 const rohr=new T.Shape();rohr.absarc(0,0,.035,0,2*pi)
 const innen=new T.Path();innen.absarc(0,0,.029,0,2*pi,true);rohr.holes.push(innen)
 for(let [y,h,c] of [[.035,.518,rahmen],[.553,.002,steel]]){
   const huelse=extrude(fassung,c,rohr,h,0,0)
   huelse.rotation.x=-pi/2;huelse.position.y=y
 }
 ybar(fassung,rahmen,.029,0,.271,0,.004)
 zbar(fassung,chrom,.009,0,.509,-.048,.042)
 zbar(fassung,rahmen,.025,0,.509,-.072,.022)
 for(let j=0;j<16;j++)zbar(fassung,black,.003,.024*Math.cos(j*pi/8),.509+.024*Math.sin(j*pi/8),-.072,.021,8)
 const lager=node(g,'Lager_Fusstrainer',0,.484,.568)
 for(let i of sides){
   const p=path(-.046,-.024,.119,.102,.018)
   p.holes.push(path(-.05,-.006,.018,.026,.008,new T.Path()))
   const blech=extrude(lager,rahmen,p,.006,0,.001)
   blech.rotation.y=-pi/2;blech.position.x=.039*i+.003
   xbar(lager,chrom,.015,i*.047,0,0,.012,6)
   xbar(lager,chrom,.01,i*.046,-.036,-.052,.011,6)
 }
 xbar(lager,chrom,.017,0,0,0,.106)
 const leg=node(lager,'Beinstrecker')
 // Gebogener Hebel aus Rechteckrohr mit zwei querliegenden Rollenpaaren.
 const b=new T.Shape()
 b.moveTo(-.026,-.314);b.lineTo(-.026,-.122)
 b.bezierCurveTo(-.026,.03,.067,.067,.182,.067)
 b.lineTo(.526,.067);b.lineTo(.526,.012);b.lineTo(.171,.012)
 b.bezierCurveTo(.07,.012,.028,-.041,.028,-.122)
 b.lineTo(.028,-.314);b.closePath()
 const buegel=extrude(leg,rahmen,b,.049,0,.003)
 buegel.rotation.y=-pi/2;buegel.position.x=.0245
 for(const i of sides){
   const p=path(.493,.082,.033,.041,.011)
   p.holes.push(path(.493,.09,.013,.013,.006,new T.Path()))
   const o=extrude(leg,rahmen,p,.004,0,.001)
   o.position.x=.025*i+.002;o.rotation.y=-pi/2
 }
 for(const [y,z,r] of [[.039,.411,.052],[-.281,0,.045]]){
   xbar(leg,chrom,.0125,0,y,z,.45)
   for(const s of sides){
     xbar(leg,polsterton,r,s*.129,y,z,.19,48)
     for(const edge of [.035,.221]){
       xbar(leg,0x17191b,r*.94,s*edge,y,z,.015,48)
       xbar(leg,polsterton,r*.83,s*edge,y,z,.019,48)
     }
     xbar(leg,black,r*.38,s*.229,y,z,.005)
     xbar(leg,iron,r*.124,s*.232,y,z,.003,6)
   }
 }
 const aufnahme=node(leg,'Scheibenaufnahme',0,-.235,.001)
 zbar(aufnahme,chrom,.0245,0,0,.169,.338)
 rail(aufnahme,rahmen,.022,[0,.10,.018],[0,.009,.119])
 for(const [z,r] of [[.163,.097],[.217,.129]]){
   zbar(aufnahme,0x1d1e22,r,0,0,z,.044,56)
   for(const i of sides){
     zbar(aufnahme,polsterton,r*.954,0,0,z+i*.019,.009,56)
     mesh(aufnahme,new T.TorusGeometry(r*.87,.003,8,48),black,0,0,z+i*.023)
   }
 }
 zbar(aufnahme,rahmen,.042,0,0,.266,.047,12)
 zbar(aufnahme,chrom,.039,0,0,.269,.006)
 if(aufbau){
   const curl=node(g,'Curlpult',0,0,.457)
   // Höhe angenommen: Oberkante des Armpolsters bei 0,90 m, damit die sitzende Figur (Schultergelenk 1,04 m) die Oberarme auflegen kann
   const t=.29
   ybar(curl,chrom,.026,0,.695-t/2,0,.592-t)
   box(curl,rahmen,.083,.045,.147,0,.986-t,.006,.005).rotation.x=.74
   box(curl,polsterton,.517,.078,.38,0,1.043-t,.025,.023).rotation.x=.74
 }
 return bankSpuren(g)
}
await asset('bank','Trainingsbank','MAXXUS 8.1 · Verstellbarer Sitz mit Fußtrainer und freier Curlpultaufnahme.',g=>bench(g))
await asset('bank_aufsatz','Trainingsbank','MAXXUS 8.1 · Fußtrainer und eingestecktes Curlpult.',g=>bench(g,true))
function zugstange(g){
 // MOST GRIP B0DXZ8X3ZF. Die gerundeten Lippen laufen quer über
 // den Steg, die äußersten Handauflagen stehen quer dazu.
 const bar=node(g,'Latzugstange')
 bar.userData={modell:'MOST GRIP',quelle:'https://www.amazon.de/dp/B0DXZ8X3ZF',
   griffpaare:['eng','mittel','neutral'],masse:'aus der Produktabbildung geschätzt'}
 const gummi=mat(0x202126),kante=mat(0x292a30)
 const p=new T.Shape()
 p.moveTo(0,.098)
 const seite=[
   [.014,.094],[.024,.069],[.055,.046],[.073,.046],[.073,.053],[.197,.053],
   [.197,.025],[.207,.011],[.244,-.006],[.262,-.006],[.262,0],[.386,0],
   [.386,-.022],[.402,-.022],[.421,-.013],[.442,-.013],[.442,-.09],
   [.265,-.09],[.236,-.086],[.023,.004],[0,.008]]
 for(const [x,y] of seite)p.lineTo(x,y)
 for(const [x,y] of seite.slice(0,-1).reverse())p.lineTo(-x,y)
 p.closePath()
 const loch=new T.Path()
 loch.absarc(0,.078,.011,0,pi*2,true)
 p.holes.push(loch)
 for(const s of sides){
   const druck=marke(bar,'MOST GRIP',.115,0xe9a64a,-.323*s,-.056,s*.0061)
   if(s<0)druck.rotation.y=pi
 }
 const steg=mesh(bar,new T.ExtrudeGeometry(p,{depth:.009,bevelSize:.003,bevelThickness:.003,
    curveSegments:24,bevelSegments:5}),gummi,0,0,-.006)
 steg.name='Griffsteg'
 for(const s of sides){
   for(const [art,x,y] of [['Eng',.135,.053],['Mittel',.324,0]]){
     const griff=node(bar,'Griff'+art+(s<0?'L':'R'),x*s,y,0)
     drehteil(griff,[[-.064,0],[-.064,.009],[-.063,.013],[-.061,.016],[-.058,.0173],
       [.058,.0173],[.061,.016],[.063,.013],[.064,.009],[.064,0]],0,0).material=kante
   }
   const aussen=node(bar,'GriffNeutral'+(s<0?'L':'R'),s*.441,0,0)
   aussen.rotation.y=pi/2
   const profil=path(0,-.029,.11,.113,.035)
   const pad=extrude(aussen,gummi,profil,.01,-.005,.005)
   const pp=pad.geometry.attributes.position
   for(let i=0;i<pp.count;i++)pp.setX(i,pp.getX(i)*(1+pp.getY(i)*5))
   pad.geometry.computeVertexNormals()
   xbar(aussen,kante,.017,0,.026,0,.112,48)
   for(let i of sides)ball(aussen,kante,.056*i,.026,0,.006,.017,.017)
 }
 for(const s of sides)mesh(bar,new T.TorusGeometry(.012,.0025,12,48),steel,0,.078,s*.007)
 const kar=tube(bar,silber,.0034,Array.from({length:24},(_,j)=>{
   const a=j*pi/12
   return [0,.101+.027*Math.cos(a),.013*Math.sin(a)]
 }),68,true)
 kar.name='KarabinerOben'
 zbar(bar,steel,.004,0,.102,.013,.008)
 ball(bar,0x353942,0,.135,0,.011,.014,.011)
 node(bar,'Seilanschluss',0,.135,0)
 return bar
}
// Parallelgriff nach der Detailaufnahme. Griffachsen und Drehhülse liegen
// parallel zu X, die gelochte Lasche dreht sich um die obere Querachse.
const silber=new T.MeshStandardMaterial({name:'Chrom',color:0xf5f6f7,metalness:.967,roughness:.10})
const diamant=new T.MeshStandardMaterial({name:'Kreuzraendel',color:0xe9ebee,metalness:.7,roughness:.31})
function raendelung(){
 // Abgewickeltes Rautenraster mit echten Flanken, damit auch die GLB
 // ohne Bildtexturen ein Relief unter streifendem Licht zeigt.
 const xyz=[],umfang=42,reihen=60,laenge=.118
 const punkt=(j,k,r)=>[laenge*(k/reihen-.5),r*Math.sin(j*pi*2/umfang),r*Math.cos(j*pi*2/umfang)]
 for(let j=0;j<umfang;j++)for(let k=0;k<reihen;k++){
   const x=j+(k%2)/2
   const spitze=punkt(x,k,.01335)
   const ecken=[[x-.5,k],[x,k+1],[x+.5,k],[x,k-1]].map(([u,w])=>punkt(u,w,.01291))
   for(let i=0;i<4;i++)xyz.push(...spitze,...ecken[i],...ecken[(i+1)%4])
 }
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
 g.computeVertexNormals()
 return g
}
const rauten=raendelung()
function drehteil(g,profil,y,z){
 const punkte=profil.map(([x,r])=>new T.Vector2(r,x))
 return mesh(g,new T.LatheGeometry(punkte,64),silber,0,y,z).rotateZ(-pi/2)
}
// zu: Drehhülse als geschlossener Ring mit 0,2 mm Spiel zum Rohr. Offen hing die Lage innen/außen von der Neigung ab, sobald sich der Griff im Film dreht (25.12.2026).
// Der ruhende Griff an der Multipresse behält die offene Form, damit sich deren Modell nicht ändert.
function parallelgriff(g,winkel=0,zu=false){
 const h=node(g,'Rudergriff')
 const achse=.111
 for(const i of sides){
   const holm=node(h,'Parallelgriff_'+i,0,.01335,i*.084)
   drehteil(holm,[[-.097,0],[-.097,.0117],[-.0966,.0125],[-.096,.013],[-.06,.013],
     [-.059,.0129],[.059,.0129],[.06,.013],[.096,.013],[.0966,.0125],[.097,.0117],[.097,0]],0,0)
   mesh(holm,rauten,diamant).name='Raendelung_'+i
   for(const s of sides){
     const x=.074*s
     const a=[x,.018,i*.084],b=[x,achse,0]
     rod(h,silber,.0068,a,b,28).name='Schraegstrebe_'+i+'_'+s
     ball(h,silber,x,.024,i*.079,.0085,.005,.009,16)
     ball(h,silber,x,achse-.005,i*.006,.008,.009,.009,16)
   }
 }
 drehteil(h,[[-.083,0],[-.082,.008],[-.078,.0125],[-.075,.013],[.075,.013],[.078,.0125],[.082,.008],[.083,0]],achse,0)
 const dreh=node(h,'Drehhuelse',0,achse,0)
 dreh.rotation.x=winkel
 drehteil(dreh,zu?[[.036,.0132],[-.036,.0132],[-.035,.014],[-.03,.0195],[-.029,.0205],[-.023,.0205],[-.022,.019],[-.021,.0205],[.021,.0205],[.022,.019],[.023,.0205],[.029,.0205],[.03,.0195],[.036,.0132]]:[[-.036,.013],[-.035,.014],[-.03,.0195],[-.029,.0205],[-.023,.0205],[-.022,.019],
    [-.021,.0205],[.021,.0205],[.022,.019],[.023,.0205],[.029,.0205],[.03,.0195],[.035,.014],[.036,.013]],0,0)
 zbar(dreh,0x151519,.0026,0,0,.0205,.0006)
 const lasche=new T.Shape()
 lasche.moveTo(-.019,.011);lasche.lineTo(-.014,.055)
 lasche.bezierCurveTo(-.014,.074,.014,.074,.014,.055)
 lasche.lineTo(.019,.011);lasche.closePath()
 const loch=new T.Path();loch.absarc(0,.053,.0085,0,pi*2,true)
 lasche.holes.push(loch)
 const oese=extrude(dreh,silber,lasche,.004,-.002,.0016)
 oese.rotateY(pi/2);oese.name='Zugoese'
 node(dreh,'Einhaengepunkt',0,.053,0)
 ball(dreh,silber,0,.0165,0,.009,.007,.022)
 return h
}
function untererZug(g){
 const o=node(g,'UntererSeilzug',0,0,-.243)
 const farbe=lackSchwarz
 // Tatsächlicher Durchbruch mit einer senkrechten Seilrolle dahinter.
 box(o,farbe,1.224,.073,.065,0,.061,-.109,.006)
 const plate=path(0,.162,.468,.282,.011)
 plate.holes.push(path(0,.15,.035,.157,.017,new T.Path()))
 const tritt=extrude(o,farbe,plate,.008,-.008,.001)
 tritt.name='Fussplatte_Ruderzug'
 for(let i of sides){
   box(o,farbe,.032,.141,.113,.156*i,.09,-.061,.004)
   zbar(o,steel,.016,i*.146,.07,.004,.007)
   zbar(o,chrom,.011,i*.146,.07,.011,.012,6)
 }
 // Versetzt geprägte Riffelung auf der Fußplatte
 const rippe=new T.BoxGeometry(.016,.004,.0019)
 for(let i=-9;i<=9;i++)for(let j=0;j<10;j++){
   if(Math.abs(i)<2&&j<8||Math.abs(i)===6&&j===1)continue
   mesh(o,rippe,0x353942,.023*i,.04+.026*j,.0012).rotation.z=(i+j)%2?pi/4:-pi/4
 }
 const rad=node(o,'UmlenkrolleUnten',0,.154,-.045)
 xbar(rad,black,.0435,0,0,0,.017,44)
 for(let i of sides){
   xbar(rad,0x3e4148,.052,i*.011,0,0,.0055,48)
   box(rad,farbe,.009,.052,.09,.024*i,0,-.013,.003)
   xbar(rad,steel,.011,.023*i,0,0,.026,6)
 }
 const punkte=[[0,.524,-.093],[0,.25,-.093]]
 for(let j=0;j<=16;j++){
   const a=j*pi/32
   punkte.push([0,.154-.048*Math.sin(a),-.045-.048*Math.cos(a)])
 }
 punkte.push([0,.106,.019],[0,.105,.034])
 tube(o,0x15181c,.0035,punkte,54).name='SeilUnten'
 node(o,'SeilauslassUnten',0,.106,.002)
 ball(o,iron,0,.106,.022,.021)
 zbar(o,steel,.012,0,.106,.047,.021)
 mesh(o,new T.TorusGeometry(.012,.003,8,24),chrom,0,.105,.061).rotation.x=pi/2
 const h=parallelgriff(o,-.51)
 h.position.set(.211,0,.313)
 h.rotation.y=.68
 const einhaken=v(0,.111+.053*Math.cos(.51),-.053*Math.sin(.51))
 const kar=tube(h,silber,.0026,Array.from({length:24},(_,j)=>{
   const a=j*pi/12
   return [.014*Math.sin(a),0,.029*Math.cos(a)]
 }),64,true)
 kar.position.copy(einhaken)
 kar.position.z-=.029
 zbar(h,silber,.004,.014,einhaken.y,kar.position.z,.027)
 const ende=einhaken.clone().add(v(0,0,-.055)).applyQuaternion(h.quaternion).add(h.position)
 const kette=node(o,'Ruderkette')
 // Runde Drahtquerschnitte auch in Längsrichtung. Die Ösen an beiden
 // Enden liegen waagerecht, die Kette gleicht die Drehung
 // der Endglieder schrittweise aus.
 const form=new T.TorusGeometry(.0085,.002,10,36)
 const start=v(0,.105,.067)
 let p=start
 for(let j=0;j<10;j++){
   const t=(j+1)/10
   const q=start.clone().lerp(ende,t)
   q.y-=.03*Math.sin(t*pi)
   const glied=node(kette,'Kettenglied_'+j,...p.clone().lerp(q,.5).toArray())
   glied.quaternion.setFromUnitVectors(v(0,0,1),q.clone().sub(p).normalize())
   glied.rotateZ((j+1)*pi/2+j*pi/18)
   const geo=form.clone(),a=geo.attributes.position
   const dehnung=(p.distanceTo(q)+.012)/.017
   for(let i=0;i<a.count;i++)a.setY(i,a.getY(i)+.0085*(dehnung-1)*Math.sin(2*pi*(i%37)/36))
   geo.computeVertexNormals()
   mesh(glied,geo,silber).rotation.x=pi/2
   p=q
 }
}
await asset('multipresse','Multipresse 8.1','MAXXUS · Geführte Langhantel, Mehrgriff-Klimmzugstange, Butterfly, MOST GRIP oben und Rudergriff unten.',g=>{
 const pad=polsterton,blau=mat(0x1346bd,.19),teal=0x272c33,iron=lackSchwarz
 untererZug(g)
 const smith=node(g,'Fuehrungsstange',0,1.110,0)
 const rack=node(g,'Diphalter')
 const schlitten=node(g,'Gewichtsschlitten',0,.36,-.563)
 box(schlitten,iron,.369,.109,.082,0,0,0,.009)
 node(schlitten,'Lastanschluss',0,.054,0)
 for(let i of sides){
   ybar(schlitten,black,.029,.142*i,0,0,.159)
   xbar(schlitten,steel,.025,.345*i,0,0,.334)
   xbar(schlitten,iron,.052,.203*i,0,0,.029)
   for(let k=0;k<2;k++){
     let scheibe=node(schlitten,'Last_'+i+'_'+k,(.245+k*.053)*i,0,0)
     scheibe.rotation.y=pi/2
     plate(scheibe,.15,.042)
   }
   xbar(schlitten,teal,.033,.332*i,0,0,.013)
 }

 for(let i of sides){
   let x=.607*i
   // Grundrahmen und nach hinten geneigte Streben
   box(g,blau,.082,.078,1.699,x,.099,-.005,.009)
   for(let z of [-.82,.82])ybar(g,blau,.042,x,.061,z,.036)
   rail(g,blau,.082,[x,.096,-.798],[x,2.054,-.457])
   box(g,blau,.082,2.109,.082,x,1.1155,.482,.008)
   for(let z of [-.82,.82])ybar(g,black,.092,x,.025,z,.05)
   box(g,blau,.075,.087,1.095,x,2.043,.005,.009)
   ybar(g,steel,.017,x,1.088,.298,1.96)
   let carrier=node(smith,'Schlitten'+i,x,0,.298)
   ybar(carrier,black,.036,0,0,0,.209)
   box(carrier,iron,.055,.038,.171,0,0,.046,.005)
   // Auflage innen neben der Säule, Unterkante auf dem Rastbolzen.
   box(carrier,iron,.043,.038,.119,-i*.061,0,.15,.004)
   xbar(carrier,iron,.018,-i*.038,0,.102,.069,32)
   xbar(carrier,steel,.025,i*.237,0,.088,.362)
   xbar(carrier,iron,.04,i*.069,0,.088,.018)
   for(let j=0;j<13;j++){
     let y=.239+j*.14
     xbar(g,chrom,.012,x-i*.075,y,.482,.105,24)
     xbar(g,steel,.018,x-i*.115,y,.482,.012,16)
     bolt(g,x,y,.525,.009)
   }
   for(let [y,z] of [[.38,-.75],[.89,-.66],[1.38,-.575]]){
    for(let n=0;n<2;n++){
      const ax=x+i*(.113+n*.042)
      xbar(g,0x17181b,.142,ax,y,z,.041,40)
      xbar(g,polsterton,.118,ax,y,z,.043,40)
    }
    xbar(g,steel,.025,x+i*.169,y,z,.328)
    xbar(g,iron,.044,x+i*.047,y,z,.03)
   }
   let handle=node(rack,'Dipgriff'+i,x,.892,.542)
   box(handle,black,.10,.138,.13,0,0,-.082,.008)
   xbar(handle,iron,.022,-i*.137,0,0,.32)
   zbar(handle,black,.022,-i*.281,0,.157,.327)
   zbar(handle,steel,.022,-i*.281,0,.325,.01)
   xbar(g,black,.052,i*.435,.238,.547,.226)
   xbar(g,steel,.016,i*.535,.238,.547,.207)
   zbar(g,iron,.022,x,.238,.529,.12)
   // Gewichtsschlitten, Umlenkrollen und Züge
   ybar(g,steel,.012,i*.142,1.048,-.563,1.928)


   for(let z of [-.807,.786])for(let xk of [-.018,.018])ybar(g,steel,.008,x+xk,.146,z,.019,6)
   for(let y of [.191,2.088]){
     box(g,grip,.09,.04,.089,x,y,.482,.005)
     bolt(g,x,y,.526,.011)
   }
   box(g,grip,.066,.013,.081,x,2.118,.482,.003)
   ybar(g,teal,.024,x,.225,.298,.011)
   ybar(g,teal,.024,x,1.959,.298,.011)
   for(let z of [-.543,.192])box(g,iron,.023,.12,.128,i*.034,1.99,z,.007)
   // Schwenkarme
   let fly=node(g,'Butterfly'+i,.315*i,1.711,-.267)
   ybar(fly,steel,.028,0,.131,0,.291)
   tube(fly,iron,.028,[[0,.034,0],[.061*i,0,.133],[.069*i,-.224,.184],[.064*i,-.584,.191]],28)
   ybar(fly,pad,.054,.064*i,-.493,.19,.243)
   tube(fly,iron,.014,[[.064*i,-.573,.194],[.064*i,-.65,.198],[.036*i,-.674,.21],[-.045*i,-.674,.215],[-.157*i,-.674,.215]])
   xbar(fly,polsterton,.02,-.102*i,-.674,.215,.132)
 }
 for(let y of [.107,2.046])box(g,iron,1.28,.079,.082,0,y,y<1?-.675:-.456,.009)
 box(g,iron,.122,.086,.963,0,2.037,.043,.007)
 box(g,iron,.089,1.619,.095,0,.891,-.415,.009)
 const lehne=node(g,'Butterflypolster',0,.533,-.358)
 const bogen=new T.Shape()
 bogen.moveTo(-.144,.103);bogen.bezierCurveTo(-.144,-.015,.144,-.015,.144,.103)
 bogen.lineTo(.144,.766);bogen.bezierCurveTo(.144,.958,-.144,.958,-.144,.766);bogen.closePath()
 extrude(lehne,pad,bogen,.058,.012,.012)
 schrift(lehne).position.set(0,.662,.083)
 lehne.getObjectByName('Schriftzug').rotation.x=pi/2
 for(let y of [.60,.727])xbar(lehne,0x414248,.0017,0,y,.082,.29)
 for(const i of sides)rail(g,iron,.047,[.094*i,.122,-.354],[.077*i,.61,-.374])
 box(g,iron,.754,.079,.085,0,1.725,-.267,.007)
 zbar(g,iron,.042,0,1.726,-.346,.173)
 box(g,iron,.076,.355,.072,0,1.871,-.263,.008)
 for(let i of sides){
   box(g,iron,.058,.103,.071,i*.16,1.976,-.556,.009)
   box(g,iron,.054,.072,.135,i*.16,2.035,-.511,.008)
 }
 xbar(smith,steel,.015,0,0,.386,1.386,48).name='Langhantel'
 for(const s of sides)xbar(smith,mat(0x8e969c,.42),.0154,.333*s,0,.386,.385,48)
 klimmzugrahmen(g)
 // Die Seilachse berührt beide Rollen an den Tangentialpunkten.
 const r=.049, y=1.936
 for(const [name,z] of [['Zugrolle',.195],['Lastrolle',-.563+r]]){
   const rolle=node(g,name,0,y,z)
   xbar(rolle,grip,r-.0048,0,0,0,.022,40)
   for(const i of sides){
     xbar(rolle,black,r+.004,i*.014,0,0,.006,40)
     xbar(rolle,steel,.013,i*.025,0,0,.027)
     xbar(rolle,teal,.008,i*.04,0,0,.005,6)
   }
   for(let n=0;n<6;n++)xbar(rolle,iron,.006,0,.032*Math.cos(n*pi/3),.032*Math.sin(n*pi/3),.038)
 }
 const front=.195+r
 node(g,'Seilauslass',0,y,front)
 node(g,'Seilruecklauf',0,y,-.563)
 const seil=0x263a3f
 for(const [z,sign] of [[.195,1],[-.563+r,-1]]){
   const punkte=Array.from({length:17},(_,j)=>[0,y+r*Math.sin(j*pi/32),z+sign*r*Math.cos(j*pi/32)])
   tube(g,seil,.004,punkte,24)
 }
 zbar(g,seil,.004,0,y+r,(.195-.563+r)/2,.195+.563-r)
 const last=rod(g,seil,.004,[0,.414,-.563],[0,y,-.563],12)
 last.name='Lastseil'
 const zug=rod(g,seil,.004,[0,1.484,front],[0,y,front],12)
 zug.name='Zugseil'
 zugstange(g).position.set(0,1.349,front)
})
await asset('kabelgriffe','Kabelzuggriffe','MOST GRIP · Je zwei enge, mittlere und seitliche Griffe. Dazu Einhandgriffe, Seil und Rudergriff.',g=>{
 zugstange(g).position.y=.29
 for(let i of sides){
  let x=.326*i
  tube(g,steel,.01,[[x-.076,-.049,0],[x-.09,.02,0],[x,.098,0],[x+.09,.02,0],[x+.076,-.049,0]],24)
  xbar(g,black,.019,x,-.049,0,.167)

  tube(g,grip,.018,[[0,-.173,0],[i*.102,-.236,0],[i*.32,-.324,0]])
  ball(g,black,i*.32,-.324,0,.036)
 }
 mesh(g,new T.TorusGeometry(.025,.008,10,26),steel,0,-.151,0)
 parallelgriff(g).position.y=-.078
})
// Seilgriff für Übungen am Kabelzug: Ring am Karabiner, je Seite ein freies Seilstück und ein Griffstück mit Endkappe. Am Gelenk knickt das Seil neben der Faust ab.
// Seil des Sets B07Z3YW8PS: 68 cm lang, 2,8 cm dick (Geraete.md), je Seite also 34 cm vom Ring bis zur Endkappe. Griffstück: Handmitte im Ursprung, Gelenk 7,8 cm darüber, damit der Daumen frei bleibt. Freies Stück: vom Gelenk 14 cm bis zum Ring.
await asset('zugseilgriff','Seilgriff','MAXXUS-Kabelzug · Nylonseil 68 cm, Ø 2,8 cm, zwei bewegliche Schenkel mit Endkappen an einem Ring. Ring und Kappen geschätzt.',g=>{
 const o=node(g,'Seilring',0,.31,0)
 mesh(o,new T.TorusGeometry(.021,.0045,12,40),steel).rotation.y=pi/2
 for(let i of sides){
   const x=i>0?'L':'R',w=.26,n=(l)=>[i*l*Math.sin(w),.31-l*Math.cos(w),0],frei=node(g,'Seilfrei'+x,...n(.14)),griff=node(g,'Seilgriff'+x,...n(.218))
   frei.rotation.z=griff.rotation.z=i*w
   ybar(frei,grip,.014,0,.061,0,.128,40)
   ball(frei,grip,0,0,0,.0145)
   ybar(griff,grip,.014,0,-.001,0,.162,40)
   ball(griff,black,0,-.096,0,.024)
 }
})
await asset('zugstange_kurz','Kurze Zugstange','GORILLA SPORTS Trizeps-Bizeps-Stange · 50 cm, Griff Ø 2,5 cm, Chrom, mit Drehgelenk.',Z.zugstangeKurz)
await asset('zugstange_lang','Lange Zugstange','Latzugstange 85 cm · dreiteilig, gummierte Arme, Enden 20 Grad geneigt, Drehgelenk. Nach Produktbild ausgemessen.',Z.zugstangeLang)
await asset('einhandgriff','Einhandgriff','YES4ALL Einhandgriff · 15,5 × 14,2 cm, Chrom, drehbarer Rändelgriff. Form nach Produktbild.',Z.einhandgriff)
await asset('fussschlaufe','Fußschlaufe','GORILLA SPORTS Fußschlaufe · Nylon mit Neoprenpolster, 50 cm lang, D-Ring. Nach Produktbild, Bandbreite geschätzt.',Z.fussschlaufe)
await asset('rudergriff','Rudergriff','Verchromter Parallelgriff mit Kreuzrändelung, vier schrägen Streben und drehbarer Zugöse.',g=>parallelgriff(g,0,true))
category='Ausdauer & Bänder'
function consoleUnit(g,y,z){
 let o=node(g,'Display',0,y,z);o.rotation.x=-.41
 box(o,black,.257,.197,.052,0,0,0,.018)
 box(o,grey,.212,.119,.004,0,.017,.026)
 for(let j=0;j<6;j++)box(o,iron,.012,.024+.008*j,.003,-.073+.028*j,.003+.004*j,.029)
 for(let i of [-1,0,1])zbar(o,i?grip:teal,.012,i*.047,-.066,.028,.005)
}
await asset('rudergeraet','AirRow','MAXXUS · Luftwiderstand je nach Zugtempo und Klappenstellung. LCD mit Zielwerten, Intervallen und Ruderspiel.',g=>{
 const iron=lackSchwarz
 for(let [z,w] of [[-1.144,.62],[1.154,.372]]){
   box(g,iron,w-.025,.041,.068,0,.032,z,.005)
   for(let i of sides)box(g,black,.041,.062,.088,(w/2-.0205)*i,.032,z,.006)
 }
 box(g,iron,.111,.094,1.512,0,.314,.437,.006)
 box(g,0x444950,.106,.017,1.511,0,.365,.437,.002)
 box(g,black,.133,.123,.039,0,.319,1.19,.009)
 rail(g,iron,.085,[0,.26,-.321],[0,.767,-1.067],.14)
 for(let i of sides){
   rail(g,iron,.061,[.20*i,-.001,-1.156],[.038*i,.511,-.683])
   rail(g,iron,.055,[.118*i,.034,1.152],[0,.302,1.147])
   xbar(g,black,.039,i*.184,.047,-1.075,.031)
 }
 const weiss=mat(0xfafafa,.035),gitter=mat(0x171a20,.13)
 const rotor=node(g,'Luefter',0,.703,-.948)
 xbar(rotor,0x484b52,.242,0,0,0,.182,112)
 // Heller Gehäusering, vertiefte dunkle Ansaugung und radiale Lüfterlamellen.
 for(let j=0;j<60;j++){
   const k=node(rotor,'Luftschlitz')
   k.rotation.x=j*pi/30
   box(k,weiss,.141,.008,.018,0,.242,0,.003)
 }
 for(const i of sides){
   const ring=node(rotor,'Lueftergitter',i*.091,0,0)
   ring.rotation.y=i*pi/2
   drehprofil(ring,weiss,[[.144,0],[.145,.016],[.15,.023],[.161,.026],[.231,.026],
     [.241,.021],[.246,.011],[.246,-.018],[.243,-.024],[.234,-.025],[.234,0]])
   zbar(ring,0x4c5055,.144,0,0,0,.006,112)
   // Das dunkle Schutzgitter vor dem Lüfter besteht aus konzentrischen Ringen.
   for(let j=0;j<12;j++){
     let f=node(ring,'Speiche')
     f.rotation.z=j*pi/6
     rod(f,gitter,.004,[.027,0,.011],[.147,0,.011],16)
     if(i===1&&(j<=2||j>=10))continue
     zbar(f,iron,.004,.216,0,.026,.002,24)
   }
   for(let j=0;j<8;j++){
     const r=.038+.015*j
     mesh(ring,new T.TorusGeometry(r,j===7?.007:.004,12,112),gitter,0,0,.016)
   }
   zbar(ring,iron,.033,0,0,.012,.02,72)
   zbar(ring,0x34363c,.024,0,0,.023,.005,72)
   if(i===1){
     const regler=node(ring,'Luftregler')
     // Regler und Skala liegen konzentrisch auf der äußeren Schale.
     const stufen=Array.from({length:9},(_,j)=>(j-4)*pi/12)
     regler.userData={stufen}
     regler.rotation.z=stufen[0]
     const bogen=new T.TorusGeometry(.221,.005,12,96,2*pi/3)
     mesh(ring,bogen,0x50535b,0,0,.0265).rotation.z=-pi/3
     for(const [j,w] of stufen.entries()){
       const strich=node(ring,'Stufe'+(j+1))
       strich.rotation.z=w
       box(strich,iron,.009,.002,.001,.207,0,.0266)
       marke(ring,String(j+1),.019,iron,.182*Math.cos(w),.182*Math.sin(w),.0265)
     }
     box(regler,iron,.039,.028,.019,.221,0,.0415,.005)
     for(let j=-1;j<=1;j++)box(regler,grip,.012,.002,.001,.228,j*.006,.051)
     box(regler,0xf59042,.012,.005,.002,.209,0,.051,.001)
   }
   const schrift=node(g,'Schienenlogo',i*.05565,.314,.86)
   schrift.rotation.y=i*pi/2
   marke(schrift,'AIRROW',.294,0xe3e9ee,0,0,0)
   for(const z of [.083,.215]){
     xbar(g,black,.024,i*.068,.398,z,.026,40)
     xbar(g,steel,.01,i*.082,.398,z,.004,32)
   }
  let foot=node(g,'Fussplatte'+i,i*.123,.293,-.344)
  foot.rotation.x=-.64
  box(foot,black,.127,.317,.057,0,0,0,.019)
  box(foot,0x55565a,.119,.099,.063,0,.029,.026,.008)
  for(let j=0;j<7;j++)box(foot,black,.097,.003,.008,0,.004+j*.009,.057)
  for(let k=0;k<6;k++)box(foot,grip,.099,.005,.006,0,.075+k*.011,.029,.002)
  tube(foot,black,.009,[[-.055,.019,.026],[-.056,.02,.07],[0,.02,.081],[.056,.02,.07],[.055,.019,.026]])
  box(foot,steel,.03,.021,.006,.035,.02,.081,.003)
  box(foot,black,.126,.041,.116,0,-.145,.021,.011)
 }
 box(g,black,.144,.066,.202,0,.416,.148,.014)
 const sitz=new RoundedBoxGeometry(.333,.068,.276,6,.032)
 const p=sitz.attributes.position
 for(let j=0;j<p.count;j++){
   const x=p.getX(j),z=p.getZ(j)
   p.setY(j,p.getY(j)+.026*(x/.166)**2+.013*(z/.138)**2)
   p.setZ(j,z+Math.max(0,-z)*.27*Math.exp(-(x*x)/.002))
 }
 sitz.computeVertexNormals()
 mesh(g,sitz,mat(0x303036,.07),0,.473,.148)
 const logo=node(g,'Rahmenlogo',.0702,.44,-.586)
 logo.rotation.y=pi/2
 logo.rotation.z=Math.atan2(.507,.746)
 marke(logo,'MAXXUS',.225,0xe3e9ee,0,0,0)
 rail(g,iron,.036,[0,.77,-.941],[0,.91,-.612])
 rail(g,iron,.036,[0,.805,-.941],[0,.945,-.612])
 const display=node(g,'Konsole',0,.958,-.615)
 display.rotation.x=-.19
 box(display,iron,.164,.215,.04,0,0,0,.012)
 box(display,0xabb7af,.137,.134,.003,0,.02,.0205,.004)
 for(let j=0;j<3;j++){
   marke(display,['0.00','500','24'][j],.05,black,.026,.064-j*.04,.0226)
   box(display,0x415053,.032,.006,.001,-.04,.064-j*.04,.0225)
 }
 for(let j=-1;j<=1;j++)zbar(display,j?grip:teal,.010,j*.044,-.075,.022,.005,36)
 rod(g,black,.004,[0,.729,-.843],[0,.556,-.444])
 tube(g,grip,.018,[[-.235,.54,-.414],[-.136,.553,-.449],[.136,.553,-.449],[.235,.54,-.414]])
})
await asset('crosstrainer','Crosstrainer','MAXXUS CX 4.3f · B00M6Q2VV2 · 16 Magnetbremsstufen, fester Handgriff und Pendelgriffe. Maße der Vorschau geschätzt.',g=>{
 const rahmen=mat(0x191c20,.12),gummi=mat(0x252629),rad=0x32353a,nabe=0x89929a
 for(let z of [-.815,.855]){
   box(g,rahmen,.645,.084,.106,0,.053,z,.035)
   for(let i of sides){
     ybar(g,gummi,.04,.263*i,.013,z,.026)
     if(z<0)xbar(g,gummi,.037,.234*i,.039,z-.063,.034)
   }
 }
 box(g,rahmen,.276,.114,.559,0,.115,-.59,.04)
 box(g,rahmen,.424,.07,.131,0,.083,-.228,.014)
 xbar(g,rahmen,.287,0,.366,-.569,.269,64)
 rail(g,rad,.114,[0,.519,-.606],[0,1.327,-.36],.105)
 const screen=node(g,'Konsole',0,1.33,-.369)
 screen.scale.set(.82,.83,.76);screen.rotation.x=-.26
 consoleUnit(screen,0,0)
 xbar(g,rahmen,.039,0,.924,-.481,.437)
 xbar(g,rahmen,.023,0,1.244,-.375,.355)
 for(let i of sides){
   const x=.146*i,h=.366+i*.13
   xbar(g,rad,.241,i*.136,.366,-.569,.018,64)
   xbar(g,nabe,.225,i*.151,.366,-.569,.018,64)
   xbar(g,steel,.216,i*.155,.366,-.569,.014,64)
   xbar(g,nabe,.21,i*.157,.366,-.569,.013,64)
   for(let j=0;j<3;j++){
     const a=pi*(j*2/3+(i>0?0:1))
     const p=new T.Shape()
     p.moveTo(-.036,0);p.quadraticCurveTo(-.023,.116,0,.197)
     p.quadraticCurveTo(.019,.198,.036,.0);p.closePath()
     const arm=extrude(g,steel,p,.007,0,.004)
     arm.rotation.y=i*pi/2;arm.rotateZ(a)
     arm.position.set(i*.162,.366,-.569)
   }
   xbar(g,nabe,.051,i*.17,.366,-.569,.02)
   box(g,nabe,.034,.141,.064,.175*i,.366+i*.064,-.569,.008)
   xbar(g,black,.029,.199*i,h,-.569,.066)
   box(g,rahmen,.089,.092,1.34,x,.111,.221,.029)
   zbar(g,steel,.018,x,.164,.306,1.146)
   const pedal=node(g,'Pedal_'+i,x,.221,.377-i*.106)
   pedal.rotation.x=.088*i
   box(pedal,rahmen,.159,.059,.431,0,.05,.002,.025)
   box(pedal,gummi,.14,.026,.401,0,.084,.002,.013)
   for(let j=0;j<11;j++)box(pedal,rad,.119,.006,.007,0,.098,-.147+j*.03,.003)
   for(let sg of sides)box(pedal,rahmen,.013,.045,.403,sg*.073,.096,0,.005)
   box(pedal,rahmen,.146,.048,.025,0,.094,-.194,.01)
   xbar(g,black,.038,x,.22,pedal.position.z+.076,.081)
   const a=[.202*i,h,-.569],b=[x,.226,pedal.position.z+.11]
   rail(g,rahmen,.048,a,b)
   const vorder=[i*.217,.32-i*.027,-.222-i*.049]
   rail(g,rahmen,.045,a,vorder)
   rail(g,rahmen,.04,vorder,b)
   xbar(g,gummi,.035,vorder[0],vorder[1],vorder[2],.062)
   ybar(g,rahmen,.047,i*.218,.924,-.481,.184)
   xbar(g,gummi,.036,i*.242,.924,-.481,.066)
   const griff=node(g,'Schwingarm_'+i,i*.218,.924,-.481)
   tube(griff,rahmen,.023,[[0,vorder[1]-.924,vorder[2]+.481],[0,-.373,.115],[0,-.175,.017],[0,0,0],
     [0,.093,.017],[i*.047,.209,.191],[i*.073,.353,.406+i*.059],[i*.085,.44,.468+i*.059],[i*.085,.581,.49+i*.059]],70)
   rod(griff,gummi,.026,[i*.085,.497,.48+i*.059],[i*.085,.855,.483+i*.059])
   ybar(griff,rahmen,.027,i*.085,.857,.483+i*.059,.019)
   tube(g,rahmen,.018,[[.165*i,1.244,-.375],[.211*i,1.25,-.328],[.203*i,1.29,-.193],[.18*i,1.35,-.144],[.159*i,1.469,-.172]])
   rod(g,gummi,.021,[.181*i,1.35,-.144],[.145*i,1.548,-.195])
 }
})
await asset('baender','Widerstandsbänder','Drei geschlossene Bänder in unterschiedlichen Stärken.',g=>{
 for(let [i,c] of [teal,iron,0xe29d49].entries()){
  let p=path(0,0,.245,.79,.122);p.holes.push(path(0,0,.229,.774,.114,new T.Path()))
  let o=node(g,'Band'+i,.189*(i-1),.01*i,.052*i);o.rotation.y=.35;extrude(o,c,p,.024+.011*i,0,.001)
 }
})
category='Balance'
await asset('giboard','GIBOARD Play Black','GIBBON · Gebogenes Buchendeck mit einer mittigen schwarzen Slackline. Druckmotiv nach Foto vereinfacht.',g=>{
 const deck=node(g,'Buchendeck')
 // Querschnitte mit gerundeten Außenkanten und sichtbaren Furnierschichten.
 const profil=[],ind=[],uv=[],farben=[],n=160
 const biege=x=>.109*Math.pow(Math.abs(x)/.528,3.8)
 const dunkel=mat(0x1b1f26)
 const material=new T.MeshStandardMaterial({name:'Play',vertexColors:true,roughness:.6})
 let breite
 for(let j=0;j<=n;j++){
   const x=-.528*Math.cos(pi*j/n)
   const z=.086+Math.sqrt(Math.max(0,.054**2-Math.max(0,Math.abs(x)-.474)**2))
   const querschnitt=[]
   for(const s of [-1,1]){
     for(let k=0;k<=5;k++)querschnitt.push([s*(z-.004+.004*Math.sin(k*pi/10)),.012+.004*Math.cos(k*pi/10)])
     for(let k=0;k<8;k++)querschnitt.push([s*z,.011-.00093*k])
     for(let k=0;k<=5;k++)querschnitt.push([s*(z-.004+.004*Math.cos(k*pi/10)),.004-.004*Math.sin(k*pi/10)])
   }
   breite=querschnitt.length
   querschnitt.splice(breite/2,breite/2,...querschnitt.slice(breite/2).reverse())
   for(const [k,[t,h]] of querschnitt.entries()){
     profil.push(x,biege(x)+h,t)
     uv.push(.5+x/1.056,.5+t/.28)
     const f=h<.012&&h>.004?k%2?.58:1:1
     farben.push(f,f,f)
     if(j===0)continue
     const a=(j-1)*breite+k,b=(j-1)*breite+(k+1)%breite
     ind.push(a,b,b+breite,a,b+breite,a+breite)
   }
 }
 for(let k=1;k<breite-1;k++){
   ind.push(0,k+1,k)
   const a=n*breite
   ind.push(a,a+k,a+k+1)
 }
 const geo=new T.BufferGeometry()
 for(const [key,arr,d] of [['position',profil,3],['uv',uv,2],['color',farben,3]])geo.setAttribute(key,new T.Float32BufferAttribute(arr,d))
 geo.setIndex(ind.reverse());geo.computeVertexNormals()
 mesh(deck,geo,material)
 const band=new T.MeshStandardMaterial({name:'Gewebe',roughness:.9})
 const gurt=node(g,'Slackline_schwarz')
 // Bahn vom unteren Klemmpunkt über beide Deckenden. Breite 5 cm.
 const a=Math.atan(3.8*biege(.474)/.474)
 const pinX=.474+.01095*Math.sin(a),pinY=biege(.474)-.01095*Math.cos(a)
 const bogen=[[pinX-.004,pinY-.0103],[pinX,pinY-.011],[pinX+.004,pinY-.0103],[.490,.052],[.496,.059],[.516,.087],[.528,.102],[.532,.107],[.533,.115],[.532,.123],[.529,.127],[.524,.1285]]
 const bahn=[...bogen.map(([x,y])=>[-x,y]),...bogen.slice().reverse()]
 const linie=new T.Shape()
 linie.moveTo(...bahn[0])
 for(let j=1;j<bahn.length;j++)linie.lineTo(...bahn[j])
 for(const [x,y] of bahn.slice().reverse()){
   const w=Math.sign(x)
   if(y<.104)linie.lineTo(x+w*(y<.058?.0004:.0016),y-.002)
   else if(y<.125)linie.lineTo(x+w*.0025,y)
   else linie.lineTo(x+w*.0006,y+.0024)
 }
 linie.closePath()
 const streifen=extrude(gurt,band,linie,.05,-.025,0)
 const p=streifen.geometry.attributes.position
 for(let i=0;i<p.count;i++)streifen.geometry.attributes.uv.setXY(i,p.getX(i)*7+p.getY(i)*5,p.getZ(i)*9)
 for(const s of sides){
   const o=node(deck,'Klemmung',s*.474,biege(.474),0)
   o.rotation.z=s*Math.atan(3.8*biege(.474)/.474)
   for(const t of sides)zbar(o,0xd7a86c,.011,0,-.01095,t*.0615,.073,48)
   zbar(o,dunkel,.011,0,-.01095,0,.05,48)
   for(const t of sides){
     box(o,0x563624,.008,.001,.052,-.027*s,.0175,t*.057,.0004)
     box(o,dunkel,.006,.001,.05,-.027*s,.0181,t*.057,.0004)
   }
 }
 const logo=node(deck,'GIBOARD',.327,biege(.327)+.0167,.094)
 logo.rotation.z=Math.atan(3.8*biege(.327)/.327)
 logo.rotation.order='ZXY'
 logo.rotation.x=-pi/2
 logo.rotateZ(pi/2)
 marke(logo,'GIB',.050,0xf6ede5,0,.013,0)
 marke(logo,'OARD',.063,0xf6ede5,0,-.012,0)
})
standort='garten'
category='Sportpark im Garten'
function tolymp(g){
 const edel=mat(0xb8c3cc,.44),klappe=mat(0x424e56,.31),dunkel=0x303b43
 const hoehe=2.40, x=.54,z=1.338,a=-x-1.81-.08
 function pfosten(name,px,pz,h){
   const o=node(g,name,px,0,pz)
   box(o,edel,.08,h,.06,0,h/2,0,.003)
   box(o,klappe,.081,.005,.061,0,h,0,.001)
   for(let i=0;i<25;i++){
     const y=.15+.09*i
     if(y>=h-.04)break
     for(const sg of sides){
       xbar(o,dunkel,.006,sg*.0401,y,0,.0007,10)
       zbar(o,dunkel,.006,0,y+.031,sg*.0301,.0007,10)
     }
   }
   for(let sg of sides)for(let y of [h-.056,h-.13])zbar(o,edel,.009,0,y,sg*.032,.007,6)
 }
 function knauf(parent,x,y,z){
   const o=node(parent,'Sterngriff',x,y,z)
   xbar(o,klappe,.018,0,0,0,.023)
   for(let j=0;j<6;j++)xbar(o,black,.009,0,.019*Math.sin(pi*j/3),.019*Math.cos(pi*j/3),.021,12)
   xbar(o,edel,.008,0,0,0,.027,6)
 }
 function sprosse(o,name,y,z,griff=false){
   const r=node(o,name,0,y,z)
   // Die Längsträger oben sind schmaler als die senkrechten Pfosten.
   const anschluss=name.startsWith('Hangelgriff_')?x-.061/2:x-.08/2
   xbar(r,edel,.017,0,0,0,2*anschluss)
   for(let i of sides){
     xbar(r,edel,.020,i*(anschluss-.004),0,0,.009)
     if(griff)knauf(r,i*.593,0,0)
     else xbar(r,klappe,.009,i*(2*x-anschluss+.004),0,0,.009,6)
   }
 }
 const leiter=node(g,'Hangelleiter')
 for(let sg of sides){
   for(let seite of sides)pfosten('Leiterpfosten_'+sg+'_'+seite,sg*x,seite*z,hoehe)
   box(leiter,edel,.061,.08,2.98,sg*x,hoehe+.04,0,.004)
   for(let i of sides)box(leiter,klappe,.061,.08,.006,sg*x,hoehe+.04,i*1.487,.002)
   for(let i=0;i<31;i++)xbar(leiter,dunkel,.006,(x+.031)*sg,hoehe+.04,(i-15)*.09,.001,10)
   for(let i of sides){
     box(leiter,edel,.007,.176,.052,sg*(x+.043),hoehe-.034,i*z,.003)
     for(let y of [-.092,-.041,.035])xbar(leiter,klappe,.01,sg*(x+.05),hoehe+y,i*z,.009,6)
   }
 }
 for(let i=0;i<8;i++)sprosse(leiter,'Hangelgriff_'+(i+1),hoehe+.04,(i-3.5)*.36)
 const wand=node(g,'Sprossenleiter')
 for(let i=0;i<6;i++)sprosse(wand,'Wandsprosse_'+(i+1),.15+i*.36,z)
 sprosse(wand,'Klimmzugstange_2',2.31,z)
 sprosse(g,'Einzelsprosse',1.14,-z,true)
 pfosten('Reckpfosten',a,z,hoehe)
 const reck=node(g,'Profi_Turnstange',(a-x)/2,2.175,z)
 xbar(reck,edel,.01685,0,0,0,1.81)
 for(let sg of sides){
   box(reck,edel,.008,.14,.048,sg*.901,0,0,.004)
   for(let y of [-.045,.045]){
     xbar(reck,klappe,.011,sg*.895,y,0,.009,12)
     knauf(reck,sg*.999,y,0)
   }
 }
 const barren=node(g,'Dip_Barren')
 pfosten('Barrenpfosten',a-.56,z,1.275)
 for(let i=0;i<2;i++){
   const h=node(barren,'Barren_'+i,a-i*.56,1.20,z-.03)
   zbar(h,edel,.0215,0,0,-.7,1.4)
   const bogen=[]
   for(let j=0;j<=16;j++)bogen.push([0,-.10+.10*Math.cos(pi*j/32),-1.4-.10*Math.sin(pi*j/32)])
   tube(h,edel,.0215,bogen,24)
   ybar(h,edel,.0215,0,-.65,-1.5,1.10)
   zbar(h,klappe,.026,0,0,-.005,.009)
   zbar(h,edel,.011,0,0,.065,.016,6)
 }
}
await asset('sportpark','TOLYMP Cross','Sportpark im Garten mit Granitumrandung, Kiesbett, 298 cm langer Hangelleiter, Reck und Barren.',g=>aussenanlage(g,tolymp))
await asset('tolymp_cross','TOLYMP Cross','Hangelleiter 298 cm mit acht Sprossen, Profi-Stange 181 cm, Sprossenwand und 150 cm lange Dip-Barren.',tolymp)
category='Freie Gewichte'
// Sprungkasten nur für den Garten
for(const h of [30,40,50])await asset('sprungkasten_'+h,'Sprungkasten '+h+' cm','PTC SPORT Plyo Box · Birkensperrholz, 50 × 40 × 30 cm, hier '+h+' cm hoch. Bis 150 kg.',g=>Z.sprungkasten(g,h/100))
await asset('garten_langhantel','Langhantel','Gerade Stange mit zwei Scheibenaufnahmen. Beispielmaß für die Gartenhantel.',g=>barbell(g,false))
// Zum Heben vom Boden: je Seite eine 10-kg-Scheibe (Durchmesser 36,2 cm), direkt am Stellring. Die Schaftmitte liegt damit 18,1 cm hoch.
await asset('garten_langhantel_scheiben','Langhantel mit Scheiben','Gerade Stange mit je einer 10-kg-Scheibe je Seite. Beispielmaß für die Gartenhantel, Schaftmitte 18,1 cm über dem Boden.',g=>{
 const o=node(g,'Stange',0,.181,0)
 barbell(o,false)
 for(let i of sides){const s=node(o,'Scheibe_'+i,i*.7112,0,0);s.rotation.y=i*pi/2;plate(s,.181,.034,'10')}
})
await asset('garten_sz','SZ-Hantel','Gebogene Hantelstange für den Garten. Bauform und Maße angenähert.',g=>barbell(g,true))
await asset('garten_kurzhanteln','Kurzhanteln','Beispielpaar mit Metallgriffen. Bauform und Abmessungen geschätzt.',g=>{
 for(let i of sides){
   const o=node(g,'Kurzhantel_'+i,0,.078,.109*i)
   drehteil(o,[[-.081,0],[-.081,.023],[-.069,.023],[-.065,.019],[-.063,.014],
     [-.059,.0129],[.059,.0129],[.063,.014],[.065,.019],[.069,.023],[.081,.023],[.081,0]],0,0)
   mesh(o,rauten,diamant)
   for(let s of sides){
     let kopf=node(o,'Gummikopf',.082*s,0,0)
     kopf.rotation.y=s*pi/2
     function sechs(r,d,z,b,c){
       const form=new T.Shape()
       const e=Array.from({length:6},(_,k)=>new T.Vector2(r*Math.cos(k*pi/3),r*Math.sin(k*pi/3)))
       form.moveTo(...e[0].clone().lerp(e[5],.15).toArray())
       for(let j=0;j<6;j++){
         const a=e[j],b=e[(j+1)%6]
         form.quadraticCurveTo(a.x,a.y,...a.clone().lerp(b,.15).toArray())
         if(j<5)form.lineTo(...a.clone().lerp(b,.85).toArray())
       }
       form.closePath()
       mesh(kopf,new T.ExtrudeGeometry(form,{depth:d,bevelThickness:b,bevelSize:b,bevelSegments:6,curveSegments:8}),c,0,0,z)
     }
     sechs(.070,.063,0,.008,mat(0x24282c,.06))
     sechs(.057,.001,.0718,.0008,0x454a50)
     sechs(.054,.001,.074,.0012,0x303539)
     mesh(kopf,new T.TorusGeometry(.034,.0012,12,80),iron,0,0,.076)
     zbar(kopf,black,.015,0,0,.076,.002,56)
     zbar(kopf,steel,.009,0,0,.077,.002,6)
     zbar(kopf,iron,.004,0,0,.078,.001,6)
   }
 }
})
import fs from 'node:fs'
for(const teil of catalog.filter(m=>m.teilVon)){
 const anlage=catalog.find(g=>g.id===teil.teilVon)
 ;(anlage.teile??=[]).push(teil)
}
fs.writeFileSync('../Ansichten/geraete.js','const GERAETE = '+JSON.stringify(catalog.filter(m=>!m.teilVon),null,2)+';\n')
