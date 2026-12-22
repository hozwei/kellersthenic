import {zehengelenk} from './vorfuss.mjs'
import {Vector3,Matrix4,Quaternion,BufferGeometry,Float32BufferAttribute,Uint16BufferAttribute,Mesh,MeshStandardMaterial,Group,MathUtils,Box3} from 'three'

import {bandapparat} from './baender.mjs'
import {gelenkform,ueberzug} from './knorpel.mjs'
import {bewegungsapparat} from './achsen.mjs'

const v=(...a)=>new Vector3(...a)
export function atlasLesen(buffer){
  const quelle=new DataView(buffer),namen=new TextDecoder(),teile={}
  let i=0
  while(i<buffer.byteLength){
    const id=namen.decode(new Uint8Array(buffer,i,44)).split('\0')[0]
    const mitte=[0,1,2].map(j=>quelle.getInt32(i+44+4*j,true))
    const n=quelle.getUint32(i+56,true),k=quelle.getUint32(i+60,true)
    i+=64
    const xyz=new Int16Array(buffer,i,n)
    i+=n*2
    const index=new Uint16Array(buffer,i,k)
    i+=k*2
    const punkte=[]
    for(let j=0;j<n;j+=3){
      const p=v().fromArray(xyz,j).multiplyScalar(.05).add(v(...mitte))
      // Patientenachsen der CT-Daten in die Achsen der Szene überführen.
      if(/^[MW]_/.test(id))p.set(p.x,p.z,-p.y)
      punkte.push(p)
    }
    teile[id]={punkte,index}
  }
  return teile
}

// CT-Vorlagen und Präparate werden einmalig an die Ruhemaße angepasst.
// Pro Bild ändern sich nur starre, orthogonale Bezugssysteme. Auch ein
// gespiegeltes Paar hat zu jedem Zeitpunkt dieselben Längen und Radien.
const q=()=>new Quaternion()
const m=()=>new Matrix4()
const achseX=v(1),achseY=v(0,1),achseZ=v(0,0,1)
const ohne=(a,b)=>a.clone().addScaledVector(b,-a.dot(b)).normalize()
const mass=(a,b,c)=>v(a*.001,b*.001,c*.001)
const richtung=(a,b)=>b.clone().sub(a).normalize()
const zentrum=werte=>new Box3().setFromPoints(werte).getCenter(v())
const rahmen=(p,u,d,s=1)=>{
  const y=u.clone().normalize(),x=ohne(d,y)
  return m().makeBasis(x,y,y.clone().cross(x).multiplyScalar(s)).setPosition(p)
}
const gelenk=(p,d,s=1)=>m().makeRotationFromQuaternion(d).scale(v(s,1,1)).setPosition(p)
const bezug=(a,b,x,s=1)=>rahmen(a,richtung(a,b),x,s)
function anpassen(a,b,x,l,bf=1,tiefe=bf){
  const inv=bezug(a,b,x).invert(),sk=v(.001*bf,l/a.distanceTo(b),.001*tiefe)
  return punkt=>punkt.clone().applyMatrix4(inv).multiply(sk)
}

// Hauptachsen der drei vollständigen Einzelpräparate in deren STL-Raum.
// Die CT-Referenzen haben am Ellenbogen abgeschnittene Enden.
const praep={
 HUMERUS:[[53.69,49.67,415.24],[-.013081,.997543,.068828],[-.517114,.052166,-.854326],[-.855817,-.046767,.515161]],
 RADIUS:[[-4.08,50.494,349.07],[-.035812,.98946,.140306],[-.998717,-.030403,-.040508],[-.035816,-.141576,.989279]],
 ULNA:[[-2.65,22.184,578.474],[-.471756,.863769,.177058],[.876332,.481502,-.014078],[-.097414,.14852,-.9841]]
}
function ausrichten(id,a,b,x,l,bf,tiefe,spiegel=1){
  const [o,xx,zz,yy]=praep[id].map(p=>v(...p))
  const lokal=anpassen(a,b,x,l,bf,tiefe*spiegel)
  return punkt=>{
    const d=punkt.clone().sub(o)
    const p=lokal(v(d.dot(xx),d.dot(yy),d.dot(zz)))
    // Die Längenanpassung gehört zum Schaft. Die Enden werden
    // entsprechend der Gelenkbreite im gleichen Maßstab registriert.
    const delta=Math.min(p.y,l-p.y)
    const t=1-MathUtils.smoothstep(delta,.007,.065)
    const breit=bf*a.distanceTo(b)*.001/l
    p.y+=(p.y<l/2?1:-1)*t*delta*(breit-1)
    return p
  }
}

function extremitaeten({k,klein,seiten},anlegen,haut){
  for(const [j,{s,seite,arm,bein}] of seiten.entries()){
    const ober=(id,abbild,pose,t)=>anlegen(id,abbild,d=>pose(d.seiten[j].arm),t,seite)
    const {S,E,ulna,uEnde,kopf,ende}=arm
    const l=E.distanceTo(S)
    ober('HUMERUS',ausrichten('HUMERUS',v(-2,17,5),v(-6,263,-1),v(0,0,-1),l,k*.91,k*.907),
      a=>bezug(a.S,a.E,a.lateral,s))
    ober('ULNA',ausrichten('ULNA',v(1,224,-19.5),v(-1,7,-7),achseX,ulna.distanceTo(uEnde),k*.871,k*.946,-1),
      a=>bezug(a.ulna,a.uEnde,a.lateral,s),'elle')
    ober('RADIUS',ausrichten('RADIUS',v(5.5,216,8),v(4,8,11),v(0,0,-1),kopf.distanceTo(ende),k*.875,k*.88,-1),
      a=>bezug(a.kopf,a.ende,a.radial,s),'speiche')

    const unten=(id,abbild,pose,t)=>anlegen(id+'_LEFT',abbild,d=>pose(d.seiten[j].bein),t,seite)
    const h=klein?v(336,884,-225):v(341,997,-238)
    const knie=klein?v(309,514,-239):v(366,566,-252)
    const fuss=klein?v(278,166,-262):v(418,160,-271)
    const lat=klein?v(1,0,-.12):v(1,0,-.29)
    const ob=anpassen(h,knie,klein?v(1,0,-.06):v(1,0,-.214),bein.H.distanceTo(bein.K),klein?.83:.881,klein?.804:.81)
    const un=anpassen(knie,fuss,lat,bein.K.distanceTo(bein.F),klein?.82:.868,klein?.84:.88)
    unten('FEMUR',punkt=>{
      const p=ob(punkt),l=bein.H.distanceTo(bein.K)
      const r=1-MathUtils.smoothstep(p.y,.018,.14)
      p.x*=1-(klein?.091:.264)*r
      p.z*=1-.11*r
      // Drehzentrum zwischen den Femurkondylen.
      const distal=MathUtils.smoothstep(p.y,l-.135,l-.019)
      p.y+=((klein?.051:.105)*p.x-.0015)*distal
      p.z+=.004*distal
      return p
    },a=>{
      // Bei tiefer Beugung rollt der Femur nach hinten über das
      // Tibiaplateau. Der Kopf bleibt im Hüftzentrum, die Länge
      // der Kondylenachse und die Knochenform bleiben erhalten.
      const tief=klein?MathUtils.smoothstep(a.winkel,2.38,2.56):MathUtils.smoothstep(a.winkel,2.225,2.525)
      if(!tief)return bezug(a.H,a.K,a.femurX,s)
      const dist=(klein?.0024:.0088)*k*tief
      return bezug(a.H,a.K.clone().addScaledVector(a.obVorn,dist),a.femurX,s)
    })
    for(const id of ['TIBIA','FIBULA'])unten(id,punkt=>{
      const p=un(punkt)
      const l=bein.K.distanceTo(bein.F)
      const f=MathUtils.smoothstep(p.y,l-.12,l-.02)
      p.x*=1-f*.126
      p.y-=(.009*k)*f
      p.x-=(klein?.003:.006)*(1-MathUtils.smoothstep(p.y,.056,.16))
      p.z-=(klein?.001:.004)*(1-MathUtils.smoothstep(p.y,.056,.16))
      return p
    },a=>bezug(a.K,a.F,a.aussen,s))
    const p=klein?v(322,518,-195):v(393,594,-204)
    const lokal=rahmen(p,v(0,-1),klein?v(.97,0,-.24):v(.86,0,-.51)).invert()
    unten('PATELLA',q=>q.clone().applyMatrix4(lokal).multiplyScalar(.000774*k),
      a=>rahmen(a.patella,a.gleiten,a.aussen,s),'rolle')
    // Der Fuß des liegenden Präparats ist plantarflexiert. Die
    // Fußwurzel wird in die Auflage des Schuhs gedreht, der Vorfuß
    // einmalig an die Schuhleisten in der Ruheform angepasst.
    const boden=q=>{
      const r=q.clone().sub(fuss).applyAxisAngle(achseX,klein?-.53:-.58)
      const anteil=MathUtils.smoothstep(r.z,80,170)
      const x=(r.x+(klein?6:1))*k*.84
      const y=MathUtils.lerp(r.y*.78,-.59*fuss.y*.4+(r.y+41)*.32,anteil)
      const z=r.z*(klein?.96:.965)
      // Die unbelastete Seitneigung des Präparats würde die äußeren
      // Mittelfußköpfchen bis in die Laufsohle stellen. Den Vorfuß
      // in der Ruheform auf Höhe des Ballenpolsters ausrichten.
      const ballen=MathUtils.smoothstep(z,55,120)
      const quer=(klein?17.3:5.7)+x*.219
      const ferse=Math.max(0,-y-33)*(klein?.157:.246)*(1-MathUtils.smoothstep(z,-3,26))
      return mass(x,y+MathUtils.lerp(ferse,quer,ballen),z)
    }
    const fussTeile=['CALCANEUS','TALUS','CUBOID','NAVICULAR',
      'INTERMEDIATE_CUNEIFORM','LATERAL_CUNEIFORM','MEDIAL_CUNEIFORM']
    for(let i=1;i<=5;i++)fussTeile.push('METATARSAL_'+i,'PHALANGE_FOOT_'+i)
    for(const id of fussTeile)unten(id,boden,a=>zehengelenk(haut,seite,id,gelenk(a.F,a.fuss,s),k,klein))
  }
}

function rumpf({klein,k,bind},daten,anlegen){
  const h=bind('upperleg01_L'),schulter=bind('upperarm01_L')
  const x=klein?238:255,y=klein?884:997,z=klein?-225:-238
  const dx=klein?98:86
  const huft=p=>{
    const f=MathUtils.smoothstep(p.y,y+20,y+116)
    const w=MathUtils.lerp(h.x*1000/dx,klein?.91:.985,f)
    const r=1-MathUtils.smoothstep(Math.abs(p.x-x),12,86)
    return mass((p.x-x)*w,(p.y-y)*.91,(p.z-z)*.795+f*10+r*(klein?7:32))
      .add(v(0,h.y,h.z))
  }
  const rel=(a,n)=>gelenk(a.ort(n),a.dreh(n)).multiply(m().makeTranslation(...bind(n).negate().toArray()))
  anlegen('SACRUM',p=>{
    const a=huft(p)
    a.y-=(klein?.0105:.011)*MathUtils.smoothstep(a.y-h.y,.035,.114)
    a.x*=klein?.952:.978
    return a
  },a=>rel(a,'root'))
  for(const s of [-1,1])anlegen('HIP_LEFT',p=>huft(p).multiply(v(s,1,1)),a=>rel(a,'root'),null,s>0?'L':'R')

  // Messmarken entlang der physiologischen Doppelkrümmung. Die zweite
  // Spalte ist die Höhe am Modell, die dritte die Tiefe der Bezugsfläche.
  const marken=klein?
    [[1007,969,0],[1064,1013,13],[1172,1111,17],[1280,1192,4],[1360,1263,-4],
      [1436,1320,-11],[1472,1376,-8],[1515,1423,-4],[1567,1487,0]]:
    [[1112,1054,0],[1200,1126,4],[1308,1213,0],[1393,1284,-8],[1477,1353,-10],
      [1573,1434,-5],[1608,1485,1],[1655,1533,4],[1713,1589,2]]
  const runden=(h,j)=>{
    let i=1
    while(i<marken.length-1&&h>marken[i][0])i++
    const a=marken[i-1],b=marken[i]
    return MathUtils.lerp(a[j],b[j],(h-a[0])/(b[0]-a[0]))
  }
  const skull=p=>{
    const a=mass((p.x-(klein?237:250))*(klein?.82:.92),
      (p.y-(klein?1516:1643))*(klein?.916:.956)+(klein?1476:1569),
      (p.z+(klein?221:204))*(klein?.797:.86)+(klein?39:45))
    const y=a.y
    a.y+=.105*(a.z-.105)
    a.z-=.105*(y-(klein?1.57:1.67))
    return a
  }
  const wirbel=p=>{
    const vorn=klein?p.z+254:p.z+234
    const l=MathUtils.smoothstep(p.y,klein?1400:1510,klein?1550:1700)
    const unten=1-MathUtils.smoothstep(p.y,klein?1050:1150,klein?1300:1390)
    const xx=MathUtils.lerp(p.x-x,p.x-(klein?235:246),l)
    const sx=(klein?.768:.819)-.13*l
    const b=mass(xx*sx,runden(p.y,1),vorn*(.766+.034*unten)+runden(p.y,2)+27+l*5)
    // Am kraniozervikalen Übergang gehören Hinterhaupt, Atlas und
    // der Zahn des Axis in ein und dasselbe Bezugssystem.
    const anteil= MathUtils.smoothstep(p.y,klein?1447:1584,klein?1545:1692)
    return b.lerp(skull(p).add(v(0,-.00165,0)),anteil)
  }
  // Kontinuierliche Bewegung der präsakralen Wirbel aus den
  // Stützstellen der Rücken- und Halskette. Die Rippen folgen ihren
  // Brustwirbeln. Die Form jedes einzelnen Knochens bleibt erhalten.
  const anker=[['root',.16],['spine05',.251],['spine04',.392],['spine03',.553],
    ['spine02',.746],['spine01',.932],['spine01',1.064],['neck01',1.195],
    ['neck02',1.282],['neck03',1.369],['head',1.422]]
  function folgen(p){
    const t=MathUtils.clamp((p.y-h.y)/(schulter.y-h.y),.16,1.422)
    const i=anker.findIndex(([,u],j)=>j>0&&u>=t)
    const [a,start]=anker[i-1],[b,ende]=anker[i]
    const f=(t-start)/(ende-start)
    return d=>{
      const o=p.clone().applyMatrix4(rel(d,a)).lerp(p.clone().applyMatrix4(rel(d,b)),f)
      const r=d.dreh(a).slerp(d.dreh(b),f)
      return gelenk(o,r).multiply(m().makeTranslation(-p.x,-p.y,-p.z))
    }
  }
  for(const n of Object.keys(daten)){
    if(!/^VERTEBRA/.test(n))continue
    const o=wirbel(zentrum(daten[n].punkte))
    const ziel=n==='VERTEBRA_C1'?a=>rel(a,'head'):folgen(o)
    const lagen=p=>{
      const a=wirbel(p)
      const facette=1-MathUtils.smoothstep(a.z-o.z,-.012,.013)
      const rand=n==='VERTEBRA_C1'?0:n==='VERTEBRA_C2'?.018:.046+.075*facette
      // Die oberen und unteren Gelenkfortsätze greifen seitlich
      // ineinander. Die Lendenfacetten stehen überwiegend sagittal.
      const seitlich=MathUtils.smoothstep(Math.abs(a.x),.002,.008)*(1-MathUtils.smoothstep(Math.abs(a.x),.018,.032))
      const ende=MathUtils.clamp((a.y-o.y)/.009,-1,1)*seitlich
      if(/^VERTEBRA_(T12|L)/.test(n))a.x+=.00146*ende*Math.sign(a.x)*facette
      if(/^VERTEBRA_T/.test(n))a.z+=.00094*ende*facette
      a.y+=(o.y-a.y)*(rand+.012)
      return a
    }
    anlegen(n,lagen,ziel,'achse')
    if(n.startsWith('VERTEBRA_T')){
      const nr=n.slice(10)
      for(const seite of ['LEFT','RIGHT'])anlegen('RIB_'+nr+'_'+seite,p=>{
        const a=wirbel(p)
        // Spiel an den Quergelenken der Rippen.
        a.x+=Math.sign(a.x)*.0031*(1-MathUtils.smoothstep(Math.abs(a.x),.037,.063))*
          (1-MathUtils.smoothstep(a.z,.015,.039))
        return a
      },ziel)
    }
  }
  anlegen('STERNUM',wirbel,a=>rel(a,'spine01'))
  for(const id of ['SKULL_CRANIAL_MAXILLA','SKULL_MANDIBLE'])anlegen(id,skull,a=>rel(a,'head'))

  for(const [j,s] of [1,-1].entries()){
    const seite=s===1?'L':'R'
    const glenoid=klein?v(391,1450,-244):v(418,1572,-235)
    const blatt=p=>{
      const a=p.clone().sub(glenoid).multiply(mass(.917*k,.723*k,.641*k))
      a.x-=k*(.008+.017*MathUtils.smoothstep(-a.y,.015,.076))
      if(klein)a.x+=.006*MathUtils.smoothstep(-a.x,.046,.09)
      a.z-=(klein?.004:.0065)*MathUtils.smoothstep(-a.x,.046,.09)
      a.y-=k*(.010+.005*MathUtils.smoothstep(a.y,.001,.031))
      return a
    }
    const lage=d=>gelenk(d.seiten[j].arm.S,d.dreh('shoulder01_'+seite),s)
    anlegen('SCAPULA_LEFT',blatt,lage,'guertel',seite)
    const c=klein?v(264,1426,-206):v(277,1547,-184)
    const a=klein?v(370,1489,-249):v(402,1618,-238)
    const start=bind('clavicle_'+seite),ende=bind('shoulder01_'+seite)
    const profil=anpassen(c,a,achseY,start.distanceTo(ende)-(klein?.002:0),k*.75,k*.82)
    anlegen('CLAVICLE_LEFT',p=>{
      const a=profil(p)
      const rand=MathUtils.smoothstep(a.y,.035,.109)
      a.x+=k*(klein?.001:.004)*(1-rand)
      a.y+=(klein?0:.0035)*(1-rand)
      return a
    },d=>{
      const p=d.seiten[j]
      const oben=achseY.clone().applyQuaternion(d.dreh(p.name('clavicle')))
      return bezug(p.punkt('clavicle'),p.punkt('shoulder01'),oben,s)
    },'guertel',seite)
  }
}

// Längsachse der kleinen Röhrenknochen aus der jeweils längsten
// Richtung der Punktwolke. Die Daumenseite ist die erste Fingerreihe.
function laengs(punkte){
  const fern=o=>punkte.reduce((a,b)=>a.distanceToSquared(o)>b.distanceToSquared(o)?a:b)
  let a=fern(punkte[0]),b=fern(a)
  if(a.y<b.y)[a,b]=[b,a]
  const u=richtung(a,b),x=ohne(achseZ,u),z=u.clone().cross(x)
  const ort=p=>v(x.dot(p),u.dot(p),z.dot(p))
  const p=punkte.map(ort)
  const box=new Box3().setFromPoints(p)
  const o=box.getCenter(v()).setY(box.min.y)
  const l=box.max.y-o.y
  return punkt=>{const r=ort(punkt).sub(o);r.y/=l;return r}
}

// Knochenketten der Finger sind im CT jeweils als eine Reihe
// segmentiert. Die beiden bzw. drei Glieder werden an den Gelenken
// getrennt und auf die Mittellinie der gebeugten Finger registriert.
function reihe(daten,teil,von,bis,l,k){
  const {punkte,index}=daten
  const p=punkte.map(teil),r=[],ix=[]
  const a=v(),b=v()
  let wa=0,wb=0
  for(const u of p){
    const t=(u.y-von)/(bis-von)
    const s=Math.exp(-((t/.16)**2)),t2=Math.exp(-(((t-1)/.16)**2))
    a.addScaledVector(u,s);b.addScaledVector(u,t2);wa+=s;wb+=t2
  }
  a.divideScalar(wa);b.divideScalar(wb)
  const ort=new Map()
  function ecke(u){
    const t=MathUtils.clamp((u.y-von)/(bis-von),0,1)
    const mitte=a.clone().lerp(b,t)
    const d=k*.00068*(.55+.45*MathUtils.smoothstep(Math.min(t,1-t),0,.105))
    const x=v((u.x-mitte.x)*d,(.074+t*.852)*l,(u.z-mitte.z)*d)
    const key=x.toArray().map(a=>Math.round(a*1e6)).join(',')
    if(!ort.has(key))ort.set(key,r.push(x)-1)
    return ort.get(key)
  }
  for(let i=0;i<index.length;i+=3){
    let poly=[p[index[i]],p[index[i+1]],p[index[i+2]]]
    for(const [rand,zeichen] of [[von,1],[bis,-1]]){
      const neu=[]
      for(let j=0;j<poly.length;j++){
        const a=poly[j],b=poly[(j+1)%poly.length]
        const inA=(a.y-rand)*zeichen>=0,inB=(b.y-rand)*zeichen>=0
        if(inA)neu.push(a)
        if(inA!==inB)neu.push(a.clone().lerp(b,(rand-a.y)/(b.y-a.y)))
      }
      poly=neu
    }
    const ids=poly.map(ecke)
    for(let j=2;j<ids.length;j++){
      const t=[ids[0],ids[j-1],ids[j]]
      if(new Set(t).size===3)ix.push(...t)
    }
  }
  // Kleine Gelenkflächen an der Trennung schließen.
  for(const t of [.074,.926]){
    const rand=[]
    for(const [i,p] of r.entries())if(Math.abs(p.y-t*l)<1e-7)rand.push(i)
    rand.sort((a,b)=>Math.atan2(r[a].z,r[a].x)-Math.atan2(r[b].z,r[b].x))
    const m=r.push(v(0,t*l,0))-1
    for(let i=0;i<rand.length;i++){
      const a=rand[i],b=rand[(i+1)%rand.length]
      ix.push(m,t<.5?a:b,t<.5?b:a)
    }
  }
  return {punkte:r,index:ix}
}

function haende(haut,modell,daten,anlegen){
  const {k,klein,seiten}=modell
  const mitte=klein?v(423,1049,-168):v(421,1109,-126)
  const lang=richtung(mitte,klein?v(396,968,-120):v(366,1036,-83))
  const radial=klein?v(-26,12,53):v(-38,24,46)
  const basis=rahmen(mitte,lang,radial).invert()
  const wurzel=(p,id)=>{
    const a=p.clone().applyMatrix4(basis).multiply(mass(.692*k,.866*k,.60*k)).add(mass(-3,-.67,0))
    // Gelenkspalt der proximalen zur distalen Handwurzelreihe.
    if(id==='PISIFORM')a.z+=.0013
    if(id==='CAPITATE')a.z-=.0012*MathUtils.smoothstep(a.z,.0002,.006)
    if(id==='TRIQUETRUM')a.y-=k*.00205*MathUtils.smoothstep(a.y/k,.008,.019)
    if(id==='SCAPHOID'){
      a.y+=.00135*(1-MathUtils.smoothstep(a.y,.005,.014))
      a.x+=.0014*(1-MathUtils.smoothstep(a.x,.003,.013))
      a.z+=.00036*MathUtils.smoothstep(a.z,.003,.008)
    }
    return a
  }
  const polster=[[-30,10.1,.42,3.54],[-9,10.6,.47,3.91],[11.3,9.7,.34,3.74],[29.5,8.5,.04,3.19]]
  for(const [j,{s,seite}] of seiten.entries()){
    const stift=haut.skeleton.getBoneByName('wrist_'+seite).getObjectByName('Handkontakt_'+seite)
    const stege=klein?.895:1
    function hand(d){
      const {arm,ursprung,punkt,name}=d.seiten[j]
      const {W,handX,handY,handZ}=arm
      const start=W.clone()
      const origin=stift&&stift.position.clone().applyQuaternion(arm.hand).add(W)
      const achse=stift&&arm.hand.clone().multiply(stift.quaternion)
      const griff=(x,y,z)=>v(s*x*.001*stege,y*.001,-z*.001).applyQuaternion(achse).add(origin)
      // Gemeinsame Basis an den distalen Handwurzelknochen. Der Daumen
      // opponiert auf der Hohlhandseite. Keine Verlängerung beim Greifen.
      const basis=f=>{
        const [x,y,z]=[[18.3,27,10],[11.3,28,-1],[1,29,0],[-10,29.4,0],[-20.9,27,2]][f-1]
        return start.clone().addScaledVector(handX,k*x*.001).addScaledVector(handY,k*y*.001).addScaledVector(handZ,k*z*.001)
      }
      const ketten=[]
      for(let f=1;f<=5;f++){
        if(stift){
          if(f===1)ketten.push([basis(1),griff(-36,-36*stege,24),griff(-42,-15,25),griff(-43,6,24)])
          else{
            const [x,r,b,e]=polster[f-2]
            const punkte=[0,.412,.746,1].map(t=>{
              const winkel=b+(e-b)*t*(klein?.94:1)
              const a=winkel-(stift.userData.rollwinkel??0)*MathUtils.smoothstep(winkel,.47,2.77)
              const radius=19.9+stege*r*(1.015-.20*t)+(1-MathUtils.smoothstep(t,.41,.69))*(klein?.72:1.75)
              return griff(x-.65*t,radius*Math.sin(a),radius*Math.cos(a))
            })
            ketten.push([basis(f),...punkte])
          }
        }else{
          const glied=l=>'finger'+f+'-'+l
          const punkte=[1,2,3].map(l=>punkt(glied(l)))
          const u=richtung(ursprung(glied(2)),ursprung(glied(3))).applyQuaternion(d.dreh(name(glied(3))))
          const ende=punkte[2].clone().addScaledVector(u,[.015,.016,.018,.016,.013][f-1]*k)
          if(f===5)punkte[0].addScaledVector(handZ,-.0012*k)
          if(f===1){
            punkte[2].lerp(punkte[1],.13)
            ende.lerp(punkte[1],.13)
          }
          ketten.push(f===1?[basis(1),...punkte.slice(1),ende]:[basis(f),...punkte,ende])
        }
      }
      return {ketten,start,handX,handY}
    }
    const lesen=d=>d['hand'+j]??=hand(d)
    // Die proximale Reihe trägt einen Teil der Beugung. Um den
    // gemeinsamen Schwerpunkt der Handwurzel rotieren, damit die
    // Basis der Mittelhand beim Abwinkeln in Kontakt bleibt.
    const lage=proximal=>d=>{
      const a=lesen(d),p=d.seiten[j].arm
      const streckung=MathUtils.smoothstep(p.handZ.dot(p.ua),.55,.976)
      const richtung=a.handY.clone().lerp(p.ua,proximal?.44+.139*streckung:.04).normalize()
      const o=a.start.clone().addScaledVector(a.handY,.011*k).addScaledVector(richtung,-(proximal?.013:.011)*k)
        .addScaledVector(p.ua,(klein?.0048:.0042)*k*streckung)
      // Bei abgeknickter Stützhand gleiten beide Reihen gemeinsam zur
      // Handfläche. Den Längsanteil am Übergang zur Mittelhand begrenzen,
      // damit die feste Basis des vierten Strahls frei bleibt.
      if(!stift){
        const auflage=(1-MathUtils.smoothstep(p.W.y/k,.112,.170))*MathUtils.smoothstep(-p.handZ.y,.56,.84)
        const laengs=Math.max(0,p.ua.dot(a.handY))
        o.addScaledVector(a.handY,-.5*(klein?.0048:.0042)*k*streckung*auflage*laengs)
      }
      return rahmen(o,richtung,a.handX,s)
    }
    for(const id of ['CAPITATE','HAMATE','LUNATE','PISIFORM','SCAPHOID','TRAPEZIUM','TRAPEZOID','TRIQUETRUM'])
      anlegen(id+'_LEFT',p=>wurzel(p,id),lage(['LUNATE','PISIFORM','SCAPHOID','TRIQUETRUM'].includes(id)),null,seite)
    for(let f=0;f<5;f++){
      const finger='PHALANGE_HAND_'+(f+1)+'_LEFT'
      const meta='METACARPAL_'+(f+1)+'_LEFT'
      const logik=laengs(daten[finger].punkte)
      const schritte=f?[0,.465,.76,1]:[0,.575,1]
      const p=lesen(modell).ketten[f]
      for(let i=0;i<p.length-1;i++){
        const l=p[i].distanceTo(p[i+1])
        const rahmen=d=>{
          const {ketten,handX,handY}=lesen(d)
          const [a,b]=ketten[f].slice(i)
          const pol=Math.abs(richtung(a,b).dot(handX))>.96?handY:handX
          return bezug(a,b,pol,s)
        }
        if(!i){
          const teil=laengs(daten[meta].punkte)
          anlegen(meta,q=>{const x=teil(q);return v(x.x*.00059*k,(.033+.923*x.y)*l,x.z*.000646*k)},rahmen,null,seite)
        }else{
          const glied=reihe(daten[finger],logik,schritte[i-1],schritte[i],l,k)
          anlegen(finger+'_'+i,p=>p,rahmen,null,seite,glied)
        }
      }
    }
  }
}

const bindungen=new WeakMap()
export const ruhelage=knochen=>bindungen.get(knochen)

export function skelett(haut,atlas){
  const ablesen=bewegungsapparat(haut)
  const start=ablesen()
  const daten=Object.fromEntries(Object.entries(atlas)
    .filter(([id])=>!id.startsWith(start.klein?'M_':'W_')).map(([id,t])=>[id.replace(/^[MW]_/,'') ,t]))
  const gruppe=new Group(),bewegung=[]
  gruppe.name='Bewegungsapparat'
  const material=Object.fromEntries(Object.entries({knorpel:0x9bc7cb,bein:0xe9d5af,achse:0xe4c89e,guertel:0xe2be8a,
    rolle:0xe2964c,speiche:0x5da999,elle:0x73a5c4}).map(([id,color])=>[id,new MeshStandardMaterial({color,roughness:.72})]))
  function anlegen(id,f,pose,ton,seite,quelle=daten[id]){
    if(!quelle)throw Error('Fehlende Knochenvorlage '+id)
    const g=new BufferGeometry()
    const punkte=quelle.punkte.map(f),index=Uint16Array.from(quelle.index)
    // Die Vorlagen überlappen sich an einzelnen dünnen Fortsätzen und
    // zwischen Hand- und Fußwurzelknochen bereits in der CT-Ruhelage.
    // Konturen einmal beim Registrieren entgraten.
    if(/^(VERTEBRA|RIB|SACRUM|HIP|.*CUNEIFORM|TALUS|CUBOID|NAVICULAR|CALCANEUS|METATARSAL|PHALANGE_FOOT|PISIFORM|HAMATE|TRAPEZ|LUNATE|SCAPHOID|CAPITATE|TRIQUETRUM|FIBULA)/.test(id)){
      const kurz=/^(PISIFORM|HAMATE|TRAPEZ|LUNATE|SCAPHOID|CAPITATE|TRIQUETRUM)/.test(id)
      const n=punkte.map(()=>new Set())
      for(let i=0;i<index.length;i+=3){
        const a=index[i],b=index[i+1],c=index[i+2]
        n[a].add(b).add(c);n[b].add(a).add(c);n[c].add(b).add(a)
      }
      const rand=kurz?.46:/^(VERTEBRA|RIB)/.test(id)?.235:.31
      const mitte=zentrum(punkte)
      const neu=n.map((reihe,i)=>{
        const m=v()
        for(const j of reihe)m.add(punkte[j])
        const p=punkte[i].clone().lerp(m.divideScalar(reihe.size||1),reihe.size?rand:0)
        return kurz?p.lerp(mitte,.052):p
      })
      for(let i=0;i<punkte.length;i++)punkte[i]=neu[i]
    }
    const dicke=punkte.map(p=>gelenkform(id,p,start))
    const o=zentrum(punkte),a=v(),b=v(),c=v()
    let volumen=0
    for(let i=0;i<index.length;i+=3){
      a.subVectors(punkte[index[i]],o);b.subVectors(punkte[index[i+1]],o);c.subVectors(punkte[index[i+2]],o)
      volumen+=a.dot(b.cross(c))
    }
    if(volumen<0)for(let i=0;i<index.length;i+=3)[index[i],index[i+1]]=[index[i+1],index[i]]
    g.setAttribute('position',new Float32BufferAttribute(punkte.flatMap(p=>p.toArray()),3))
    g.setIndex(new Uint16BufferAttribute(index,1))
    g.computeVertexNormals()
    const objekt=new Mesh(g,material[ton||'bein'])
    objekt.name=seite?id.replace('_LEFT','')+'_'+seite:id
    objekt.matrixAutoUpdate=false
    const gelenk=ueberzug(g,dicke)
    if(gelenk){
      const schicht=new Mesh(gelenk,material.knorpel)
      schicht.name='Knorpel_'+objekt.name
      objekt.add(schicht)
    }
    gruppe.add(objekt);bewegung.push({objekt,pose})
  }
  extremitaeten(start,anlegen,haut)
  rumpf(start,daten,anlegen)
  // Die Ausdehnung jedes Handknochens wird einmal in der Bindepose
  // bestimmt. Der Zeitpunkt, an dem die Schicht erstmals eingeblendet
  // wird, darf weder die Fingerlängen noch den Kontaktraum ändern.
  const ruhe=ablesen(true)
  haende(haut,ruhe,daten,anlegen)
  const knochen=Object.fromEntries(gruppe.children.map(o=>[o.name,o]))
  ruhe.ruhe=true
  for(const {objekt,pose} of bewegung)objekt.ruhelage=pose(ruhe).clone()
  bindungen.set(knochen,ruhe)
  const baender=bandapparat(knochen,start)
  gruppe.add(baender.mesh)
  function stellen(){
    const d=ablesen()
    for(const {objekt,pose} of bewegung){
      objekt.matrix.copy(pose(d))
      objekt.matrixWorldNeedsUpdate=true
    }
    baender.stellen(d)
    gruppe.updateMatrixWorld(true)
    return d
  }
  function entfernen(){
    gruppe.removeFromParent()
    gruppe.traverse(o=>o.geometry?.dispose())
    baender.mesh.material.dispose()
    for(const m of Object.values(material))m.dispose()
  }
  stellen()
  return {gruppe,stellen,entfernen,knochen,baender}
}
