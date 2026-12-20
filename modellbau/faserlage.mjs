import {MathUtils,Vector3,Quaternion} from 'three'
import {faserband} from './ruempfe.mjs'
import {lauf} from './bahnen.mjs'
const v=(...a)=>new Vector3(...a)
const weich=MathUtils.smoothstep,lerp=MathUtils.lerp
const begrenze=x=>MathUtils.clamp(x,0,1)
const glocke=t=>Math.exp(-t*t)

// Stützstellen der Registrierung in den Koordinaten von BodyParts3D
// (mm, Längsrichtung Y, vorn Z). Die Länge jeder Kette kommt aus dem
// bewegten Skelett der gewählten Figur. Stützstellen werden nicht auf
// eine einzelne Perspektive oder einen bestimmten Griff abgestimmt.
const achsen=[
  [755,-.109,-.056,.86,1.05],[808,0,-.062,.89,1.055],[930,.231,-.059,.827,1.04],
  [1027,.429,-.062,.816,1.02],[1100,.572,-.077,.87,1.01],[1184,.729,-.079,.905,.99],
  [1285,.935,-.046,.809,1.02],[1325,1.02,-.023,.676,1.06],[1361,1.086,-.013,.685,.99],
  [1423,1.218,-.004,.65,.906],[1476,1.359,.008,.59,.794],[1515,1.407,.012,.59,.767]
]
// Sagittale Bezugskurve des zweiten Rumpfes. Eine Skalierung um die
// Weltachse würde hier die individuelle Lordose unberücksichtigt lassen.
// Die Tiefenwerte liegen an der dorsalen Grenze, vor der Unterhaut.
const kleinprofil=[
  [755,-.066,.95],[808,-.070,1.034],[930,-.051,1.071],[982,-.033,.993],
  [1027,-.022,.955],[1100,-.025,.947],[1184,-.038,.929],[1285,-.043,.837],
  [1325,-.021,.739],[1361,-.002,.66],[1423,.003,.609],[1476,.013,.556],[1515,.018,.55]
]
const wirbel=[['root',.16],['spine05',.251],['spine04',.392],['spine03',.553],
  ['spine02',.746],['spine01',.932],['spine01',1.064],['neck01',1.195],
  ['neck02',1.282],['neck03',1.369],['head',1.422]]

// Querschnitt und Faserverschiebung im Muskelbauch bei gleichzeitig
// verankerten Sehnen. Das Produkt der drei lokalen Faktoren der
// aktivierten Mittelschicht ist eins. Die Längenänderung der ganzen
// Bahn wird getrennt davon berücksichtigt.
function kontraktion(z,t){
  const u=begrenze(t),b=16*u*u*(1-u)*(1-u)
  return [1+b*(z.radius*Math.sqrt(1/z.schub)-1),t+b*z.aktiv*.118*(.495-u)]
}
function achse(werte,y){
  let i=1
  while(i<werte.length-1&&y>werte[i][0])i++
  const a=werte[i-1],b=werte[i]
  return [a,b,(y-a[0])/(b[0]-a[0])]
}
const daumenbeuger=[
  [793,257,131],[837,258,121],[875,262,98],[902,256,93],[934,253,89],[968,240,89],[994,232,88]
]
// Verlauf in der Leiste. Die beiden Randpunkte gehören zu Femur
// und Becken. Der Zwischenraum verkürzt sich bei starker Hüftbeugung.
const leiste={
  1434:[622,63,135,875,122,128,-24,13],
  1438:[690,159,101,906,138,121,7,5],
  1433:[628,120,139,868,113,104,4,-9],
  1402:[613,67,107,800,24,132,9,-2],
  1401:[653,82,92,804,23,123,12,-2],
  1427:[680,94,90,816,42,121,7,9]
}
const wadenband={
  1394:[269,90,25,421,99,62,0,-13],
  1397:[269,47,51,418,58,66,2,-18],
  1429:[285,69,42,429,93,76,2,-12]
}
const armspeiche=[
  [807,278,120],[829,275,114],[855,268,106],[885,265,101],[915,265,98],[945,260,98],
  [975,256,93],[1006,245,90],[1036,244,87],[1064,240,73],[1094,230,64],[1143,211,59]
]
const ellenbeuger=[
  [832,228,113],[855,224,105],[880,218,95],[918,207,83],[942,206,76],
  [968,204,69],[995,203,63],[1020,201,55],[1046,199,55]
]
const rectus=[
  [793,1,-1],[845,8,-2],[901,21,-4],[947,24,-15],[987,22,-19],
  [1034,11,-21],[1084,1,-18],[1121,-4,-12],[1157,0,-1],[1183,4,0]
]
// Mittelpunkt des jeweiligen Muskelquerschnitts im Vorlagenraum.
// Die erste Koordinate verläuft hier quer vom Becken zum Trochanter.
const dreher={
  1416:['gemellus_unten',[56,789,31],[80,792,37],[98,796,49],[125,799,72]],
  1417:['gemellus_oben',[44,819,35],[76,810,40],[99,804,53],[128,801,75]],
  1425:['obturator_aussen',[23,780,97],[46,776,74],[68,781,70],[98,785,62],[130,790,64]],
  1426:['obturator_innen',[23,789,97],[54,815,66],[79,801,42],[100,800,55],[120,797,68]],
  1428:['piriformis',[25,858,22],[63,845,40],[91,827,49],[112,815,58],[139,809,69]],
  1432:['quadratus',[55,761,46],[79,766,49],[102,763,51],[130,776,49]]
}
const obergrate=[
  [67,1317,18],[96,1317,25],[122,1329,41],[140,1331,54],[155,1336,68],[170,1337,76],[186,1325,84]
]
const bauchLang=[
  [994,228,82,7],[1017,223,85,6],[1055,217,87,5],[1092,215,86,4],
  [1180,202,92,3],[1293,173,88,2],[1328,162,94,1],[1340,157,86,0]
]
const bauchKurz=[
  [1064,209,87,3.19],[1082,208,88,2.95],[1110,193,90,2.68],[1149,183,85,2.26],
  [1175,185,83,2],[1255,174,88,1],[1328,136,104,0]
]

// Gelenkzonen enthalten zwei benachbarte Bezugssysteme. Bei einer
// Drehung werden Richtung und Abstand vom Drehpunkt einzeln gemischt.
function gleiten(a,b,o,t,f=.89){
  if(t<=0)return a
  if(t>=1)return b
  const l=lerp(a.distanceTo(o),b.distanceTo(o),t)
  const p=a.lerp(b,t).sub(o)
  const ziel=lerp(p.length(),l,f)
  return p.setLength(ziel).add(o)
}

export function registrierung(d,j,profil){
  const {s,name,arm:a,bein:b}=d.seiten[j],k=d.k,m=k*.001
  const {ansatz,bogen}=profil
  const h=d.bind('upperleg01_L'),sH=d.bind('upperarm01_L')
  const guertel=d.dreh(name('shoulder01'))
  const fussX=v(s,0,0).applyQuaternion(b.fuss),fussY=v(0,1).applyQuaternion(b.fuss)
  const rot=a.rotation*s<-.95?a.rotation+2*Math.PI*s:a.rotation
  const lat=a.lateral.clone().addScaledVector(a.ua,-a.ua.dot(a.lateral)).normalize()
  const tabelle=wirbel.map(([id,t])=>({r:d.dreh(id),p:d.ort(id),o:d.bind(id),t}))
  const rueckgrat=new Map()
  function rumpf(x,y,z){
    let frame=rueckgrat.get(y)
    if(!frame){
      const [u,w,f]=achse(achsen,y)
      const wert=i=>lerp(u[i],w[i],f)
      const t=wert(1),y0=lerp(h.y,sH.y,t)
      let i=1
      while(i<tabelle.length-1&&t>tabelle[i].t)i++
      const a=tabelle[i-1],b=tabelle[i],r=begrenze((t-a.t)/(b.t-a.t))
      const q=a.r.clone().slerp(b.r,r)
      const [l,hinter,teilfaktor]=achse(kleinprofil,y)
      const g=i=>lerp(l[i],hinter[i],teilfaktor)
      const ort=teil=>v(0,y0,0).sub(teil.o).applyQuaternion(teil.r).add(teil.p)
      const taillierung=weich(y,920,1070)*(1-weich(y,1180,1302))
      const extens=weich(y,946,1092)*(1-weich(y,1210,1320))
      frame={o:ort(a).lerp(ort(b),r),q,breit:wert(4)*(1-(d.klein?.057:.016)*taillierung),
        tief:d.klein?g(2):wert(3)+.052*extens,vorn:d.klein?g(1):wert(2)+.012*extens}
      rueckgrat.set(y,frame)
    }
    const {q,o,breit,tief,vorn}=frame
    return v(x*m*s*breit,0,k*vorn+z*m*tief).applyQuaternion(q).add(o)
  }
  const blatt=(x,y,z)=>v(s*(x-160)*.974,(y-1314)*.79,(z-77)*.759).multiplyScalar(m)
    .applyQuaternion(guertel).add(a.S)
  function ober(x,y,z,zug){
    const t=(1314-y)/271
    const [querschnitt,u]=kontraktion(zug,t)
    const r=(x-160-51*t)*.913,vor=(z-77+6*t)*.889
    return a.S.clone().lerp(a.E,u).addScaledVector(a.lateral,m*r*querschnitt)
      .addScaledVector(a.vorn,m*vor*querschnitt)
  }
  const unterlagen=new Map()
  function unten(x,y,z,zug){
    const t=(1043-y)/238
    const [f,u]=kontraktion(zug,t)
    let e=unterlagen.get(y)
    if(!e){
      const quer=lat.clone().applyAxisAngle(a.ua,rot*(.09+.91*weich(t,-.13,1)))
      e={quer,vor:a.ua.clone().cross(quer).multiplyScalar(s)}
      unterlagen.set(y,e)
    }
    // Der Radius liegt distal auf der Daumenseite. Die große proximale
    // Fleischmasse dreht dabei weniger weit als die Sehnen am Handgelenk.
    const w=begrenze(t)
    const r=x-214-34*t-8*Math.sin(w*Math.PI)
    const p=z-71-45*t+4*Math.sin(w*Math.PI)
    const breit=.887-.068*weich(t,.46,1),tief=.91-.09*weich(t,.44,1)
    return a.E.clone().lerp(a.W,u).addScaledVector(e.quer,m*r*breit*f).addScaledVector(e.vor,m*p*tief*f)
  }
  // Mittellinien der beiden gekrümmten Schäfte, aus den registrierten
  // Querschnitten. Das lokale Drehzentrum liegt bei Pronation zwischen
  // den Knochen und nicht auf der Verbindung Ellbogen–Handgelenk.
  const schaftlagen=new Map()
  function schaefte(y){
    if(schaftlagen.has(y))return schaftlagen.get(y)
    const t=(1043-y)/238
    const u=a.ulna.clone().lerp(a.uEnde,t)
      .addScaledVector(lat,m*(-1.4+3.7*weich(t,.28,.8)))
      .addScaledVector(a.bauch,-m*(19.5-18.7*weich(t,.19,1)))
    const r=a.kopf.clone().lerp(a.ende,(t-.067)/.933)
      .addScaledVector(a.radial,m*(1+5.4*weich(t,.245,.538)*(1-weich(t,.785,.99))))
      .addScaledVector(a.ua.clone().cross(a.radial),-s*m*1.15)
    const quer=r.clone().sub(u)
    quer.addScaledVector(a.ua,-quer.dot(a.ua)).normalize()
    const vor=a.ua.clone().cross(quer).multiplyScalar(s)
    const lage={u,r,quer,vor}
    schaftlagen.set(y,lage)
    return lage
  }
  const hand=d['hand'+j]
  function palma(x,y,z){
    const t=805-y,q=weich(t,25,83)
    const mitte=246+.21*t
    const seit=x-mitte
    const rad=(z-117-t*(.19+.44*weich(t,71,146)))
    const o=a.W.clone().addScaledVector(a.handX,m*(seit*.658-2)).addScaledVector(a.handY,m*(t*.824+2))
      .addScaledVector(a.handZ,m*rad*.54)
    if(!hand||t<18)return o
    const f=seit>42&&t<84?0:seit>11?1:seit>-10?2:seit>-27?3:4
    const finger=hand.ketten[f]
    const v=(t-28)/59
    const u=v<1?v/(f===0?4.1:4.7):.216+(t-87)/[160,108,119,108,98][f]
    const p=lauf(finger,begrenze(u))
    const dx=MathUtils.clamp(seit-[43,25,2,-17,-36][f],-7.5,7.5)
    const vor=lauf(finger,begrenze(u+.02)).sub(lauf(finger,begrenze(u-.02))).normalize()
    const innen=vor.cross(a.handX).multiplyScalar(s).normalize()
    p.addScaledVector(a.handX,m*dx*.65).addScaledVector(innen,m*MathUtils.clamp(rad*.50,-5.7,5.7))
    return o.lerp(p,q)
  }
  function bizeps(x,y,z,id){
    const kurz=id===1512
    const [l,h,f]=achse(kurz?bauchKurz:bauchLang,y)
    const muskel=ansatz[kurz?'bizeps_kurz':'bizeps']
    const kontakt=kurz?4:5
    const ort=lerp(l[3],h[3],f)
    const t=begrenze(ort/(kontakt+2))
    const u=begrenze((ort+1.5*Math.max(0,ort-kontakt))/(muskel.punkte.length-1))
    const anteil=weich(t,.14,.42)*(1-weich(t,.50,.81))
    const ausdehnung=1+(muskel.radius/Math.sqrt(muskel.schub)-1)*anteil
    const o=lauf(muskel.punkte,u)
    const r=x-lerp(l[1],h[1],f),w=z-lerp(l[2],h[2],f)
    const enger=weich(a.beugung,1.48,2.38)*weich(t,.36,.71)
    // Das dünne distale Bündel liegt ulnar an der Tuberositas
    // radii. Dort folgen seine beiden Achsen dem Radius mit.
    const distal=weich(t,.625,1)
    const haken=1-weich(t,.598,.89)*.54
    const laufachse=lauf(muskel.punkte,Math.min(1,u+.073))
      .sub(lauf(muskel.punkte,Math.max(0,u-.073))).normalize()
    const q=new Quaternion().setFromUnitVectors(a.oa,laufachse)
    const daumen=a.lateral.clone().applyQuaternion(q).applyAxisAngle(laufachse,distal*rot)
    const richtung=laufachse.clone().cross(daumen).multiplyScalar(s)
    const proximal=1-weich(t,.56,.73)
    daumen.lerp(a.lateral,proximal)
    richtung.lerp(a.vorn,proximal)
    o.addScaledVector(daumen,m*(r*.871*ausdehnung*(1+.122*enger)*haken+(kurz?-4.6:5.2)*anteil))
    o.addScaledVector(richtung,m*w*.908*ausdehnung/(1+.122*enger)*haken)
    return o
  }
  // Unterseite der Clavicula. Ihr Bezugssystem ist vom
  // Schulterblatt unabhängig und dreht sich um das Sternoklavikulargelenk.
  const sternum=d.ort(name('clavicle'))
  const clav=d.ort(name('shoulder01')).sub(sternum).normalize()
  const hoch=v(0,1).applyQuaternion(d.dreh(name('clavicle')))
  hoch.addScaledVector(clav,-hoch.dot(clav)).normalize()
  const vorn=clav.clone().cross(hoch).multiplyScalar(s)
  function unterSchluessel(x,y,z){
    const t=((x-36)*62+(y-1314)*26+(132-z)*51)/7121
    const quer=(x-36)*.635+(z-132)*.773
    const breite=(y-1314)-t*26
    const profil=sternum.clone().addScaledVector(clav,m*(21+74*t))
      .addScaledVector(hoch,m*((d.klein?-4.6:-3.3)+breite*.69))
      .addScaledVector(vorn,m*(7-10*weich(t,.31,.99)+.64*quer))
    const brust=sternum.clone().add(v(14*s,-22,4).multiplyScalar(m).applyQuaternion(d.brust))
      .addScaledVector(clav,m*71*t).addScaledVector(hoch,m*breite*.69).addScaledVector(vorn,m*.64*quer)
    return brust.lerp(profil,weich(t,-.12,.85))
  }
  // Die drei Anteile des Deltamuskels ziehen vom Schultergürtel
  // außen um den Humeruskopf. Über dem Hals des Knochens wechselt
  // das Zentrum des Querschnitts zur Schaftachse. Der Gewebezug
  // behält auch dann seine Seite, wenn die nächste Fläche wechselt.
  function schulterkappe(p,id){
    const rel=p.clone().sub(a.S)
    const y=rel.dot(a.oa)/m
    if(y< -24||y>131)return p
    const u=weich(y,0,23)
    const x=rel.dot(a.lateral)/m-3-4*u,z=rel.dot(a.vorn)/m-u
    const anlage=weich(y,-24,-5)*(1-weich(y,89,131))
    const r=11.6+7.6*(1-weich(Math.abs(y),4,22))
    // Der vordere Deltamuskel bleibt beim Heben auf der Vorderseite
    // des Humerus. Eine radiale Projektion durch die Schaftmitte würde
    // dort beim Drehen um wenige Grad auf die Gegenseite wechseln.
    if(id===1468){
      const rand=r-.043*x*x
      const druck=Math.max(0,rand-z)
      const w=anlage*(1-weich(Math.abs(x),r*.78,r+5))
      return p.addScaledVector(a.vorn,w*m*druck*.94)
    }
    const abstand=Math.hypot(x,z)
    if(abstand>r+2)return p
    const seite=id===1513?-1:0
    const schutz=11*(1-weich(abstand,2,12))
    const dx=x+schutz*(seite?.34:1),dz=z+schutz*(seite||-.195)
    const l=Math.hypot(dx,dz)||1
    const dot=(x*dx+z*dz)/l
    const rand=Math.sqrt(Math.max(0,r*r-abstand*abstand+dot*dot))
    const breite=rand-dot
    const versatz=anlage*m*Math.max(0,breite)*(1-weich(abstand,r-2,r+2))/l
    return p.addScaledVector(a.lateral,dx*versatz).addScaledVector(a.vorn,dz*versatz)
  }
  // Der vordere Muskelzug läuft in einem Bogen über die Ellenbeuge.
  // Auf dem kurzen Umlenkstück dreht sich der Querschnitt mit der
  // Tangente, an beiden Enden geht er ohne Knick in die Schaftachse über.
  // Zum Beugen darf er seitlich ausweichen. Eine Interpolation zwischen
  // Ober- und Unterarm würde hier die Fasern zurück durch sich selbst ziehen.
  function ellenbogen(t,seit,dicke,nah){
    const phi=.5*a.beugung,sinus=Math.sin(phi),bogen=sinus*sinus
    const radius=nah?11.8:16.5
    const weg=t*(1-bogen*(nah&&t>0?.61:.43))
    const winkel=Math.min(phi,Math.max(-phi,weg/radius))
    const rest=weg-winkel*radius
    const sin=Math.sin(winkel),cos=Math.cos(winkel)
    const r=radius-Math.min(.83*radius,dicke)
    const q=r*sin+rest*cos-(nah?5.9:1.9)*sinus
    const h=(nah?11.2:13.9)+(nah?10.4:17.2)*bogen+radius-r*cos+rest*sin
    return a.E.clone().addScaledVector(scharnier,m*q)
      .addScaledVector(a.vorn.clone().add(a.bauch).normalize(),m*h)
      .addScaledVector(a.lateral,m*seit)
  }
  function arm(x,y,z,id,g,zug){
    if(id===1478||id===1512)return bizeps(x,y,z,id)
    if(g==='hand')return palma(x,y,z)
    if(id===1506){
      const [l,h,t]=achse(obergrate,x)
      const u=begrenze((obergrate.indexOf(l)+t)/(obergrate.length-1))
      const [r,f]=kontraktion(ansatz.supraspinatus,u)
      const p=lauf(ansatz.supraspinatus.punkte,f)
      const ny=(y-lerp(l[1],h[1],t))*.52
      const nz=(z-lerp(l[2],h[2],t))*.68
      const flach=weich(x,126,166)
      const quer=v(0,ny*(1-.77*flach),nz*(1-.49*flach)).multiplyScalar(m*r)
      quer.applyQuaternion(guertel)
      return p.add(quer)
    }
    if(g==='blatt'){
      const u=weich(x,143,182)
      const r=blatt(x,y,z-(id===1508?11:0)*(1-weich(x,122,177)))
      const tropfen=weich(1315-y,24,124)*(1-weich(x,117,166))
      if(tropfen>0){
        // An der Schulterblattgräte bleiben die Ursprünge der
        // Rotatorenmanschette fest. Nur die Gleitfläche zum Thorax
        // gibt am unteren Winkel etwas nach.
        r.lerp(rumpf(x,y,z),tropfen*.094)
        r.addScaledVector(v(0,0,1).applyQuaternion(guertel),m*tropfen*(id===1504?5:-3))
      }
      const auflage=ober(x,y,z,zug)
      const kurz=1-weich(x,155,177)
      auflage.lerp(r,.43*kurz)
      return gleiten(r,auflage,a.S,u,.32)
    }
    if(g==='kappe'){
      const u=weich(1335-y+.31*(x-174),-8,103)
      return schulterkappe(gleiten(blatt(x,y,z),ober(x,y,z,zug),a.S,u,.989),id)
    }
    if(g==='brust'){
      if(id===1460)return unterSchluessel(x,y,z)
      const amArm=id!==1456
      // Die unteren Fasern folgen zunächst der Brustwand. Erst nahe der
      // Achselfalte gehen sie in die bewegte Oberarmsehne über.
      const basis=rumpf(x,y,z)
      if(!amArm){
        const f=weich(y,1204,1322)*weich(x,43,122)
        // Der kleine Brustmuskel läuft unter der Achselfalte zu
        // seinem Ansatz am Processus coracoideus. Die Kontaktseite
        // folgt dem Brustkorb, nicht der Humerusdrehung.
        const tiefe=weich(y,1188,1254)*(1-weich(y,1291,1320))*weich(x,47,85)
        const normal=v(0,0,1).applyQuaternion(d.brust)
        return basis.lerp(blatt(x,y,z),f).addScaledVector(normal,-m*(13.9+3.1*weich(a.heben,1.7,2.77))*tiefe)
      }
      const u=weich(x,101,181)*weich(y,1174,1247)
      const w=weich(x,64,146)*weich(y,1130,1260)
      const stuetz=blatt(x,1314+(y-1314)*.85,77+(z-77)*.667)
      const aussen=ober(x,y,z,zug)
      const vorn=weich(z,107,191)
      const untere=1-weich(y,1126,1202)
      const korrektur=(.005-(d.klein?.024:.014)*untere)*vorn-.013*weich(x,72,133)
      basis.addScaledVector(v(0,0,1).applyQuaternion(d.brust),k*korrektur)
      basis.lerp(stuetz,.49*w)
      if(id===1447||id===1464||id===1446){
        const coracoid=weich(x,83,125)*(1-weich(x,143,169))*weich(y,1238,1303)
        basis.addScaledVector(v(0,0,1).applyQuaternion(guertel),.0118*k*coracoid)
      }
      return gleiten(basis,aussen,a.S,u,.18)
    }
    if(g==='oberarm'){
      const oa=ober(x,y,z,zug)
      if(id===1486){
        // Der Brachialis zieht zur proximalen Elle, vor der
        // Oberarmrolle und medial vom Speichenkopf.
        const u=weich(y,998,1111)
        const seit=(x-216+12*u)*(.32+.49*u)-5.8
        const tiefe=(z-78)*(.33+.31*u)
        const g=ellenbogen(1046-y,seit,tiefe,true)
        // Die ulnare Anheftung bleibt auf der Elle. Proximal davon
        // verläuft der Brachialis auch bei geschlossener Ellenbeuge
        // ventral am Humerusschaft. Die Winkelhalbierende allein
        // würde den tiefen Anteil durch den Schaft führen.
        const beugung=weich(a.beugung,.56,2.38)
        const auflage=weich(y,1018,1057)*(1-weich(y,1096,1166))
        g.addScaledVector(a.vorn,m*14.8*beugung*auflage)
        const vorder=weich(y,1108,1198)*(1-weich(y,1190,1218))
        oa.addScaledVector(a.vorn,6*m*vorder)
        return g.lerp(oa,weich(y,1081,1168))
      }
      if(id===1485){
        // Anconeus zwischen lateralem Epicondylus und Rückseite der
        // proximalen Ulna. Sein Ansatz läuft nicht mit der Speiche mit.
        const u=weich(y,981,1067)
        const ell=a.ulna.clone().addScaledVector(a.ua,m*(1045-y))
          .addScaledVector(a.lateral,m*(9+.63*(x-219)))
          .addScaledVector(a.bauch,m*(-21+.79*(z-53)))
        return gleiten(ell,oa,a.E,u*.87,.91)
      }
      const oben=weich(y,1230,1319)
      if(id===1479||id===1488)return gleiten(oa,blatt(x,y,z),a.S,oben)
      const f=weich(1069-y,-20,47)
      if(!f)return oa
      const u=1043-y
      const t=a.E.clone().addScaledVector(a.ua,u*m).addScaledVector(a.lateral,(x-211)*m*.87)
        .addScaledVector(a.bauch,(z-71)*m*.931)
      // Die drei Trizepsköpfe liefen auf verschiedenen Seiten
      // durch den Ellenhaken. Gemeinsame dorsale Führung zum Olekranon.
      if(id===1477||id===1479||id===1480){
        const spitze=a.ulna.clone().addScaledVector(a.lateral,(x-204)*m*.72)
          .addScaledVector(a.ua,m*(1033-y)*.57)
          .addScaledVector(a.bauch,m*(-25.4+.46*(z-51)))
        const weg=gleiten(oa,t,a.E,f,.68)
        return gleiten(spitze,weg,a.E,weich(y,1031,1085),.88)
      }
      return gleiten(oa,t,a.E,f,.68)
    }
    if(y<732)return palma(x,y,z)
    const band=weich(y,887,1025)
    const ua=unten(x-(id===1490||id===1487?6:1)*band,y,z,zug)
    if(id===1503){
      // Pronator quadratus quer über das distale Gelenk. Die ulnaren
      // und radialen Ansatzfasern bleiben je an ihrem eigenen Ufer.
      const {u,r,vor}=schaefte(y)
      const w=(x-229)/38
      const tiefe=z-(111+.325*(849-y))
      const q=u.clone().lerp(r,-.19+1.4*w)
      return q.addScaledVector(vor,m*(8.1+1.9*Math.sin(Math.PI*w)+tiefe*.64))
    }
    if(id===1498||id===1474||id===1518){
      // Der lange Daumenbeuger entspringt vorn an der Speiche.
      // Der runde Einwärtsdreher erreicht sie seitlich. Der ulnare
      // Handbeuger bleibt dagegen auf der Seite der Elle.
      const t=begrenze((1043-y)/238)
      const [l,h,a0]=achse(id===1518?ellenbeuger:daumenbeuger,y)
      const dx=x-lerp(l[1],h[1],a0),dz=z-lerp(l[2],h[2],a0)
      if(id===1518){
        // Die ulnare Portion zieht vom hinteren Rand der Elle
        // um deren Schaft bis zur gemeinsamen oberflächlichen Sehne.
        const winkel=rot*weich(t,.39,1.06)
        const seite=lat.clone().applyAxisAngle(a.ua,winkel)
        const q=schaefte(y).u.clone()
          .addScaledVector(seite,m*(-13.6+dx*.84+4*weich(t,.52,1)))
          .addScaledVector(a.ua.clone().cross(seite),s*m*(3.2+dz*.85))
        ua.lerp(q,weich(y,823,884)*(1-weich(y,995,1048)))
      }else{
        const vor=a.ua.clone().cross(a.radial).multiplyScalar(s).normalize()
        const q=a.kopf.clone().lerp(a.ende,(t-.067)/.933)
        if(id===1498){
          const lage=schaefte(y)
          const bauch=lage.vor.clone().lerp(vor,.31).normalize()
          const seite=bauch.clone().cross(a.ua).multiplyScalar(s)
          q.copy(lage.r).addScaledVector(seite,m*(-5.9+dx*.856))
            .addScaledVector(bauch,m*(13.9+dz*.79))
          ua.lerp(q,weich(y,810,876))
        }else{
          q.addScaledVector(a.radial,m*(12+(x-255)*.83))
            .addScaledVector(vor,m*(3+(z-88)*.698))
          ua.lerp(q,1-weich(y,933,985))
        }
      }
    }
    if(id===1487){
      const [l,h,a0]=achse(armspeiche,y)
      const dx=x-lerp(l[1],h[1],a0),dz=z-lerp(l[2],h[2],a0)
      const {r,vor,quer}=schaefte(y)
      const amRadius=r.clone().addScaledVector(quer,m*(7+dx*.69)).addScaledVector(vor,m*(8.2+dz*.74))
      ua.lerp(amRadius,1-weich(y,844,931))
      const seit=weich(y,935,1003)
      const amOber=ellenbogen(1046-y,29.2+dx*.81-11*weich(y,1060,1144),dz*.66,false)
      amOber.lerp(ober(x,y,z,zug),weich(y,1096,1151))
      return ua.lerp(amOber,seit)
    }
    if(id===1518||id===1497){
      // Vom medialen Rand bzw. von der Vorderfläche der Ulna.
      const t=begrenze((1043-y)/238)
      const anteil=id===1518?weich(y,931,1034):weich(y,832,907)*(1-weich(y,1019,1057))
      const q=ua.clone().sub(a.ulna.clone().lerp(a.uEnde,t))
      const pole=id===1518?a.lateral.clone().negate():a.bauch
      const rand=(id===1518?11.2:-6)*m
      const l=q.dot(pole)
      ua.addScaledVector(pole,anteil*Math.max(0,rand-l)*.94)
    }
    if([1475,1491,1492,1493,1494,1495,1497,1498].includes(id)){
      // Endquerschnitt vor dem Retinaculum. Unter dem Handgelenk
      // verlaufen die einzelnen Fingersehnen im gemeinsamen Modell.
      const palm=id===1475||id===1497||id===1498
      const vorne=a.ua.clone().cross(a.radial).multiplyScalar(s)
      const daumen=[1494,1495,1498].includes(id)
      const h=id===1475?15:id===1498?12:palm?11.8:-13.6
      const u=(x-252)*.408+(daumen?5:0)
      const l=z-(palm?132:107)+(y-805)*.156
      const end=a.W.clone().addScaledVector(a.ua,(797.5-y)*m)
        .addScaledVector(a.radial,m*u).addScaledVector(vorne,m*(h+.46*l))
      ua.lerp(end,1-weich(y,807,851))
      if(y<851)return ua
    }
    if(y<847){
      // Extensor carpi ulnaris verläuft dorsal bis zur Basis des
      // fünften Mittelhandknochens, der Beuger palmar zum Erbsenbein.
      if(id===1472||id===1517||id===1473){
        const rueck=id!==1473
        const punkt=a.W.clone().addScaledVector(a.handX,m*((x-235)*.68-(rueck?23:16)))
          .addScaledVector(a.handY,m*((805-y)*.87+(rueck?4:-5)))
          .addScaledVector(a.handZ,m*((z-122)*.47+(rueck?-9.2:10.4)))
        return gleiten(ua,punkt,a.W,1-weich(y,780,846),.63)
      }
      return gleiten(ua,palma(x,y,z),a.W,1-weich(y,759,837),.8)
    }
    if(y<994)return ua
    return gleiten(ua,ober(x,y,z,zug),a.E,weich(y,1004,id===1487?1111:1068),.94)
  }

  function schenkel(x,y,z,zug){
    const t=(810-y)/424
    const [f,u]=kontraktion(zug,t)
    const w=begrenze(t),tau=Math.sin(w*Math.PI)
    const q=x-89+17*t-7*tau-7*weich(t,.52,.88),r=z-75-3*t
    const nahe=1-weich((x-103)**2+(z-88)**2,250,2650)
    const mitte=weich(w,.02,.23)*(1-weich(w,.71,.98))
    const dx=(.914*q-.173*r)+(8*mitte+2)*nahe-3.1*weich(x,117,157)
    const dz=.942*r+.165*q-nahe*((d.klein?11.2:7.7)*mitte+2)
    return b.H.clone().lerp(b.K,u).addScaledVector(b.femurX,dx*m*f)
      .addScaledVector(b.obVorn,dz*m*f)
  }
  function schienbein(x,y,z,zug){
    const t=(386-y)/386
    const [f,u]=kontraktion(zug,t)
    const q=x-72-2*t,r=z-78-2*t-(d.klein?7.2:4.7)*weich(y,30,142)
    return b.K.clone().lerp(b.F,u).addScaledVector(b.aussen,(q*.889-r*.188)*m*f)
      .addScaledVector(b.unVorn,(r*.92+q*.18)*m*f)
  }
  function fuss(x,y,z){
    const dx=x-74,dz=z-80
    // Die äußeren Mittelfußköpfchen des Präparats liegen tiefer
    // als im Leisten. Wie beim Fußskelett die Auflage des Vorfußes
    // um seine Längsachse einrollen. Die Ferse folgt der Fersenmulde.
    const lang=dz+dx*.33,quer=dx*.90-dz*.32
    const sohle=weich(-y,19,66),vor=weich(lang,4,99)
    const hub=(d.klein?2.45:3.75)+quer*(d.klein?.086:.149)
    const y0=y+sohle*lerp(2.4,hub,vor)
    const x0=quer*(1-.067*vor*sohle)
    const z0=lang+3.1*weich(-lang,21,55)*weich(-y,0,40)
    return b.F.clone().addScaledVector(fussX,x0*m)
      .addScaledVector(fussY,m*y0).addScaledVector(b.fussVorn,z0*m)
  }
  function rotator(x,y,z,id){
    const [pfad,...ebenen]=dreher[id],muskel=ansatz[pfad]
    const [l,h,f]=achse(ebenen,x),stufe=ebenen.indexOf(l)
    const t=(stufe+f)/(ebenen.length-1)
    const [breite,u]=kontraktion(muskel,t)
    const p=lauf(muskel.punkte,begrenze(u))
    const y0=lerp(l[1],h[1],f),z0=lerp(l[2],h[2],f)
    const q=d.dreh('root').slerp(d.dreh(name('upperleg01')),weich(t,.36,1))
    const punkt=v(0,(y-y0)*.81,(z-z0)*.78).multiplyScalar(m*breite).applyQuaternion(q)
    const weit=x-lerp(l[0],h[0],begrenze(f))
    p.add(punkt).addScaledVector(d.rechts,s*m*weit*.83)
    if(id===1426&&x<71){
      // Breiter Ursprung im kleinen Becken, Wendung an der
      // Incisura ischiadica minor vor der gemeinsamen Sehne.
      const innen=b.H.clone().add(v(s*(x-107),y-814,z-74).multiplyScalar(m).applyQuaternion(d.dreh('root')))
      p.lerp(innen,1-weich(x,43,71))
    }
    return p
  }
  function bruecke(x,y,z,u,amBecken,zug){
    const [y0,x0,z0,y1,x1,z1,dx,dz]=u
    const t=(y-y0)/(y1-y0),mitte=4*t*(1-t)
    const a=amBecken?schenkel(x0,y0,z0,zug):schienbein(x0,y0,z0,zug)
    const e=amBecken?rumpf(x1,y1,z1):schenkel(x1,y1,z1,zug)
    const vektor=a.clone().sub(e).normalize()
    // Querschnitt normal zur Zuglinie parallel mitführen. Bei starker
    // Verkürzung wächst der freie Anteil zur Seite.
    const anteil=begrenze(t),nah=amBecken?b.ob:b.un
    const weit=amBecken?d.unten:b.ob
    const achse=nah.clone().lerp(weit,anteil).normalize()
    const seite=(amBecken?b.femurX:b.aussen).clone()
      .lerp(amBecken?d.rechts.clone().multiplyScalar(s):b.femurX,anteil)
    seite.addScaledVector(achse,-seite.dot(achse)).normalize()
    seite.applyQuaternion(new Quaternion().setFromUnitVectors(achse,vektor))
    const vor=vektor.clone().cross(seite).multiplyScalar(s)
    const schub=Math.min(1.16,Math.sqrt((y1-y0)*m/a.distanceTo(e)))
    const xRel=x-lerp(x0,x1,t),zRel=z-lerp(z0,z1,t)
    return a.lerp(e,t).addScaledVector(seite,m*(xRel*.85*schub+mitte*dx*.32))
      .addScaledVector(vor,m*(zRel*.78+mitte*dz*.43))
  }
  function bein(x,y,z,id,g,zug){
    if(dreher[id])return rotator(x,y,z,id)
    if(g==='fuss'){
      // Caput obliquum des Adductor hallucis. Der schräge Kopf
      // liegt plantar der Basen der mittleren Mittelfußknochen.
      if(id===1424){
        // Langes Sohlenband vom Fersenbein über das Würfelbein.
        const ansatz=weich(z,85,120)*weich(x,76,100)
        return fuss(x+1.6*ansatz,y-1.6*ansatz,z)
      }
      if(id===1398){
        const basis=1-weich(z,141,179)
        return fuss(x-1.6*basis,y-basis*(d.klein?4.7:3.1),z)
      }
      return fuss(x,y,z)
    }
    if(id===1403&&y<482){
      // Der distale Anteil des Adductor magnus endet oberhalb
      // des medialen Kondylus und folgt dem Oberschenkel.
      const distal=1-weich(y,409,482)
      const punkt=schenkel(x,y,z,zug)
      const ansatz=b.K.clone().addScaledVector(b.ob,-m*(27+(y-391)*.76))
        .addScaledVector(b.femurX,m*((d.klein?-31:-34)+(x-48)*.57))
        .addScaledVector(b.ob.clone().cross(b.femurX),m*s*((z-79)*.68-1.6))
      return punkt.lerp(ansatz,distal)
    }
    if(id===1444){
      // Kurzer Kopf des Biceps femoris. Vom hinteren Schaftrand
      // zunächst nach dorsal, am Knie außen zum Fibulaköpfchen.
      const hinten=weich(y,379,507)
      z-=hinten*10.4
      x+=5.2*(1-weich(y,351,403))
    }
    if(id===1442)z+=4.2*weich(y,417,516)*(1-weich(y,663,773))
    if(id===1423)x+=6.7*(1-weich(y,341,384))
    if(g==='becken'||y>625){
      const fest=weich(y,702,id===1418?872:822)
      if(!fest&&!leiste[id])return schenkel(x,y,z,zug)
      const grund=rumpf(x,y,z)
      if(id===1419||id===1420){
        // Die beiden Fächer liegen auf der Außenseite der Darmbeinschaufel.
        const tief=id===1420
        const mantel=weich(z,34,94)
        const lateral=(d.klein?(tief?16:21):(tief?20:17))+mantel*(tief?9:5)
        const hinten=(1-weich(z,36,95))*(d.klein?(tief?16:6):(tief?20:11))
        grund.addScaledVector(d.rechts,s*m*lateral).addScaledVector(d.vorne,-m*hinten)
        const hintenUnten=1-weich(z,50,82)
        const trochanter=d.klein?57:43
        const dx=(x-130)*.62
        const spitze=b.H.clone().addScaledVector(b.femurX,trochanter*m)
          .addScaledVector(b.ob,(807-y)*m).addScaledVector(b.obVorn,(z-82+hintenUnten*3)*m)
        spitze.addScaledVector(b.femurX,(dx-Math.max(0,dx)*(d.klein?.31:.81))*m)
        if(!d.klein){
          // Mit dem nach hinten laufenden Rand nimmt der Platz
          // zwischen lateraler Beckenschaufel und Unterhaut ab.
          const weit=weich(x,96,157)
          grund.addScaledVector(d.rechts,-s*m*weit*(29-18*mantel))
          grund.addScaledVector(d.vorne,m*weit*(11-10*mantel))
          spitze.addScaledVector(b.obVorn,m*(10-8*mantel))
        }
        return gleiten(spitze,grund,b.H,weich(y,783,857),.47)
      }
      if(id===1418){
        const dach=weich(x,64,114)*weich(y,778,848)*(1-weich(y,895,956))
        grund.addScaledVector(d.vorne,-m*(11*weich(y,790,895)+8*dach)*(1-weich(z,25,60)))
        grund.addScaledVector(d.rechts,s*m*4*dach)
      }
      if(fest===1&&!leiste[id])return grund
      const femur=schenkel(x,y,z,zug)
      const p=gleiten(femur,grund,b.H,fest,z>88?.35:.89)
      const u=leiste[id]
      if(u&&y>u[0]){
        const last=weich(b.ob.angleTo(d.unten),.26,1.08)
        const umleitung=last*weich(y,u[0],u[0]+92)*(id===1402||id===1401||id===1433?.52:1)
        if(umleitung>0)p.lerp(bruecke(x,y,z,u,true,zug),umleitung)
      }
      // Die Ischiokruralmuskulatur gleitet bei Flexion über den
      // Sitzbeinhöcker. Das Gesäß bleibt hinter der Beckenachse.
      const beugung=weich(b.ob.angleTo(d.unten),.26,1.56)
      const druck=beugung*glatthuefte(y)*(1-weich(z,32,82))
      return p.addScaledVector(d.vorne,-.006*k*druck)
    }
    if(y<122){
      const frei=weich(y,-10,78)
      if(!frei)return fuss(x,y,z)
      return gleiten(fuss(x,y,z),schienbein(x,y,z,zug),b.F,frei)
    }
    const kniekehle=id===1430?14*(1-weich(x,72,106)):0
    const wade=(id===1437||id===1440||id===1429||id===1397)?6*(1-weich(y,318,367)):0
    if(id===1397||id===1394){
      // Zwischen den Beugesehnen an den beiden Seiten der Kniekehle.
      const innen=id===1397?1:-1
      const rand=weich(y,259,336)*(1-weich(y,368,419))
      x+=innen*rand*(id===1397?5.8:3.1)*weich(b.winkel,.73,1.75)
    }
    const tibia=schienbein(x,y,z-kniekehle-wade,zug)
    if(y<283)return tibia
    const femur=schenkel(x,y,z,zug)
    if(y>502)return femur
    if([1433,1441,1442,1443].includes(id)){
      // Alle vier Köpfe des Quadrizeps laufen zur bewegten
      // Patella. Darunter zieht der Sehnenansatz mit der Tibia.
      // Der Rectus femoris liegt oberflächlich, die beiden seitlichen
      // Anteile divergieren zu den Retinacula, der Intermedius bleibt tief.
      const a=weich(y,380,492),u=begrenze((y-310)/68)
      const anker=b.ansatz.clone().lerp(b.patella,u)
      const rand=(id===1442?5.3:id===1443?-4.5:0)*(.62+.38*u)
      const tiefe=(id===1433?2.36:id===1441?-2.6:.3)*u
      const ort=anker.addScaledVector(b.aussen,m*((x-80)*lerp(.45,.82,u)+rand))
        .addScaledVector(b.knieschild,m*((z-108)*.65+tiefe)).addScaledVector(b.gleiten,m*Math.min(0,378-y)*.77)
      return gleiten(ort,femur,b.K,a,.68)
    }
    const lage=gleiten(tibia,femur,b.K,weich(y,g==='wade'?352:318,g==='wade'?435:454),z<66?.56:.78)
    const u=wadenband[id]
    if(u&&y>u[0]){
      const anteil=weich(b.winkel,.07,1.14)*weich(y,u[0],u[0]+74)
      if(anteil>0)lage.lerp(bruecke(x,y,z,u,false,zug),anteil)
    }
    return lage
  }
  const glatthuefte=y=>glocke((y-773)/113)
  const scharnier=a.oa.clone().add(a.ua).normalize()
  const kehle=a.ua.clone().sub(a.oa).normalize()
  const last=weich(a.beugung,.97,2.13)
  function kontakt(p,id,g,y){
    if(id===1487||id===1486)return p
    if(last===0||!(g==='oberarm'||g==='unterarm')||y<802||y>1245)return p
    const oben=g==='oberarm'?1:-1
    const r=p.clone().sub(a.E)
    const ort=r.dot(scharnier)*oben/m,tiefe=r.dot(kehle)/m
    const anteil=(id===1478?weich(y,1032,1082):1)*last*weich(tiefe,25,48)*(1-weich(tiefe,180,224))
    if(!anteil||ort<-16)return p
    const d=Math.min(25,(ort<0?(ort+16)**2/32:ort+8))*anteil
    const seite=r.dot(a.lateral)/m
    return p.addScaledVector(scharnier,-oben*d*m)
      .addScaledVector(a.lateral,.4*m*d*Math.tanh(seite/15))
  }
  // Ein medialer Punkt sieht auf beiden Körperseiten dieselbe
  // bewegte Spiegelebene. Für die Zuordnung zählt die aktuelle Höhe
  // längs des gebogenen Rumpfes, auch beim Gleiten zweier Schichten.
  let achseMitte
  function mittellinie(x,orte,block){
    if(!achseMitte){
      const o=rumpf(0,777,75)
      const n=rumpf(0,1467,75).sub(o).normalize()
      const ebenen=[]
      for(let y=705;y<=1515;y+=9){
        rumpf(0,y,75)
        const {q}=rueckgrat.get(y)
        const p=rumpf(0,y,75)
        ebenen.push({h:n.dot(p),p,r:v(s,0,0).applyQuaternion(q)})
      }
      achseMitte={n,ebenen}
    }
    const {n,ebenen}=achseMitte
    const ort=v(),r=v(),o=v()
    for(const i of orte){
      ort.fromArray(x,i)
      const h=ort.dot(n)
      let a=0,b=ebenen.length-1
      while(b-a>1){
        const m=(a+b)>>1
        if(ebenen[m].h<h)a=m
        else b=m
      }
      const l=ebenen[a],u=ebenen[b],t=begrenze((h-l.h)/(u.h-l.h))
      r.lerpVectors(l.r,u.r,t).normalize()
      o.lerpVectors(l.p,u.p,t)
      const d=ort.sub(o).dot(r)
      if(d>.00068)continue
      const weg=d<-.00036?.00016-d:(.00068-d)**2/.00208
      block[i/3]=Math.max(block[i/3],weich(weg,0,.00036))
      x[i]+=weg*r.x;x[i+1]+=weg*r.y;x[i+2]+=weg*r.z
    }
  }
  abbilden.mitte=mittellinie
  return abbilden
  function abbilden(id,g,gruppe,x,y,z){
    const zug=id===1437?ansatz.soleus:[1441,1442,1443].includes(id)?ansatz.vasti:ansatz[gruppe]
    if(g==='becken'||g==='schenkel'||g==='wade'||g==='fuss')return bein(x,y,z,id,g,zug)
    if(g!=='rumpf'&&g!=='hals')return kontakt(arm(x,y,z,id,g,zug),id,g,y)
    const r=rumpf(x,y,z)
    if(id===9001){
      // Die breite Ursprungsschicht bleibt auf der Faszie des
      // Rückens. Der obere Rand gleitet unter dem Schulterblatt
      // zur medialen Bizepsrinne des bewegten Oberarms.
      const rueck=1-weich(y,1108,1198)
      const w=weich(x,32,118)
      const rand=weich(x,49,109)*(1-weich(y,934,1017))
      r.addScaledVector(d.vorne,k*(.008*rueck-.012*rand))
      r.addScaledVector(d.rechts,s*k*.007*zug.aktiv*w*rueck)
      if(y<1111)return r
      const [breite,dicke]=faserband(x,y,z)
      // Die obere Kante schmiegt sich von dorsal an den Teres major.
      // Die untere Kante bildet mit ihm die hintere Achselfalte.
      const kante=weich(y,1111,1212)*weich(x,35,111)
      const winkel=blatt(x+11+6*breite,y+6,z-18)
      const fern=1-weich(y,1190,1247)
      winkel.addScaledVector(a.oa,m*(21*breite-9)*fern)
      const hinter=gleiten(r,winkel,a.S,kante*.9,.27)
      // Zum Ansatz hin dreht sich das Band nach vorn. Die Breite wird
      // am Schaft in Längsrichtung übertragen (etwa 33 mm).
      const mitte=a.S.clone().addScaledVector(a.oa,m*(34+33*breite))
        .addScaledVector(a.lateral,m*(-10+dicke))
        .addScaledVector(a.vorn,m*(8+3*breite))
      const q=weich(y,1214+10*breite,1274)
      return hinter.lerp(mitte,q)
    }
    if(id===9002){
      const fix=weich(y,860,986)*(1-weich(y,1142,1190))
      const [l,r1,t]=achse(rectus,y),i=d.klein?2:1
      const w=lerp(l[i],r1[i],t)*.001
      const hueftwinkel=weich(b.ob.angleTo(d.unten),.26,1.93)
      const biegen=weich(d.ruecken.angleTo(d.unten.clone().negate()),.03,.46)
      const falte=weich(y,794,862)*(1-weich(y,900,1042))
      const druck= Math.min(.047,hueftwinkel*(d.klein?.009:.019)+.027*biegen)*falte
      r.addScaledVector(v(0,0,1).applyQuaternion(d.brust),k*(w+zug.aktiv*.004*fix-druck))
      r.addScaledVector(d.vorne,k*.004*(1-weich(y,800,838)))
      r.addScaledVector(d.unten,-k*.020*biegen*falte)
      return r
    }
    if(id===9003)return r
    if(id===1565){
      // Unterer Bauch des Omohyoideus am oberen Schulterblattrand.
      const ursprung=blatt(x-4,y+4,z+1)
      return r.lerp(ursprung,weich(x,59,103)*(1-weich(y,1331,1357)))
    }
    if(id===1558){
      // Das Platysma ist eine dünne Schicht vom oberen Brustkorb bis
      // zum Unterkieferrand. Im Atlas steht das Kinn weiter vor. Den
      // oberen Rand in den Halsrahmen der jeweiligen Figur einpassen,
      // damit beide Seiten des Blatts gemeinsam der Kieferlinie folgen.
      const kinn=weich(y,1385,1429)*(1-weich(y,1440,1483))
      const hals=d.klein?weich(y,1341,1388):0
      const mitte=1-weich(x,8,66),seite=weich(x,0,27)*(1-weich(x,48,74))
      const tief=(11+8*mitte)*kinn+7.5*hals
      const w=v(-s*seite*(kinn*5+2.7*hals),kinn*(d.klein?10:7),-tief)
      r.add(w.multiplyScalar(m).applyQuaternion(d.dreh('neck02')))
      // Die oberflächliche Faszie des Platysmas zieht vor Schlüsselbein
      // und Schulterdach zum Hals. Beim Schulterhub folgt ihr unterer
      // Rand der Clavicula. Das obere Blatt bleibt am Kiefer geführt.
      const ort=r.clone().sub(sternum)
      const laengs=ort.dot(clav)/m,h=ort.dot(hoch)/m,t=ort.dot(vorn)/m
      const rand=18-6*weich(laengs,63,101)+12*weich(laengs,110,141)
      const teil=weich(x,28,69)*(1-weich(y,1358,1408))*(1-weich(h,11,45))
      const druck=.5*(rand-t+Math.hypot(rand-t,2))
      // Der seitliche Saum folgt der oberen Faszie des Deltamuskels.
      // Unter der angehobenen Clavicula steht der Rabenschnabelfortsatz
      // hervor. Der flache Muskel gleitet als zusammenhängendes Blatt
      // über diese Kante. Erst jeden Punkt einzeln aus dem Knochen zu
      // drücken ließe ihn zwischen beiden Seiten des Fortsatzes springen.
      const hoehe=.5*(11-h+Math.hypot(11-h,2))
      const ansatz=weich(x,61,126)*(1-weich(y,1372,1425))
      const mitnahme=ansatz*.95*hoehe
      r.addScaledVector(hoch,m*mitnahme)
      const mantel=weich(x,64,127)*(1-weich(y,1372,1425))*(1-weich(h+mitnahme,10,26))
      const schicht=.5*(35-t+Math.hypot(35-t,2))
      return r.addScaledVector(vorn,m*lerp(teil*.82*druck,.92*schicht,mantel))
    }
    if([1555,1559,1562].includes(id)){
      const amKinn=weich(z,95,156)
      const bahn=v(0,11,-(d.klein?26:21)).multiplyScalar(m*amKinn)
      return r.add(bahn.applyQuaternion(d.dreh('neck02')))
    }
    if(gruppe==='trapez'||id===1532||id===1536||id===1537){
      const rand=weich(x,28,112)*weich(y,1155,1300)
      r.lerp(blatt(x,y,z),rand)
      if(id===1536||id===1537)r.addScaledVector(v(0,0,1).applyQuaternion(d.brust),-m*(9.5*weich(x,25,61)+10.8*weich(x,22,47)*(1-weich(x,68,99))))
    }else if(id===1459){
      // Der Ansatz des Serratus liegt auf der Rippenseite des
      // medialen Rands. Die Zacken bleiben am Brustkorb.
      const medial=weich(y,1050,1244)*(1-weich(z,8,186))
      const rand=(1-weich(x,65,123))*(1-weich(z,16,92))
      const ansatz=blatt(x-3.5+11.5*rand,y,z+12-rand*(d.klein?2:11))
      r.lerp(ansatz,medial)
      r.addScaledVector(d.ruecken,-m*22*weich(y,1190,1322))
    }else if(id===1452){
      const a=glocke((y-1040)/152)
      const ueberzug=weich(z,157,191)*(1-weich(x,43,78))*weich(y,860,939)
      r.addScaledVector(d.vorne,(-.022*weich(z,126,180)*a-.023*weich(z,126,180)*(1-weich(y,873,968))+.007*ueberzug)*k)
    }
    return r
  }
}
