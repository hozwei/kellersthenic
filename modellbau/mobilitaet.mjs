import {Vector3,Matrix4,Quaternion,MathUtils} from 'three'
import {schulterguertel} from './achsen.mjs'
import {handstellung} from './finger.mjs'
const v=(...a)=>new Vector3(...a),q=()=>new Quaternion()
const pos=o=>o.getWorldPosition(v()),welt=o=>o.getWorldQuaternion(q())
const relativ=(b,r)=>b.quaternion.copy(welt(b.parent).invert().multiply(r))
const weich=MathUtils.smoothstep,lerp=MathUtils.lerp
const X=v(1),Y=v(0,1),Z=v(0,0,1),dreh=(n,w)=>q().setFromAxisAngle(n,w)
const einheit=(a,b)=>a.clone().addScaledVector(b,-a.dot(b)).normalize()
const paar=(l,u,w)=>Math.sqrt(l*l+u*u+2*l*u*Math.cos(w))
function basis(achse,pol){
  const x=achse.clone().normalize(),z=v().crossVectors(x,pol).normalize()
  return q().setFromRotationMatrix(new Matrix4().makeBasis(x,v().crossVectors(z,x),z))
}

// Zwei Segmente mit festen Längen. Der Pol orientiert die Gelenkebene.
// Die Projektion auf die Reichweite wird für die Prüfung zurückgemeldet.
function kette(a,b,pol,l,r){
  const achse=b.clone().sub(a),d=achse.length()
  const e=achse.normalize(),m=MathUtils.clamp(d,Math.abs(l-r)+1e-7,l+r-1e-7)
  const x=(m*m+l*l-r*r)/(2*m)
  const oben=einheit(pol,e).multiplyScalar(Math.sqrt(Math.max(0,l*l-x*x))).addScaledVector(e,x)
  return {oben,unten:e.multiplyScalar(m).sub(oben),fehler:Math.abs(d-m)}
}
function verteilen(b,{beugen=0,drehen=0,neigen=0,nicken=0,blick=0,kopf=0}){
  // Lenden- und Brustwirbelsäule teilen die Rotation anders auf
  // als die Vorbeuge. Das Becken wird unabhängig davon eingestellt.
  for(const [i,w] of [.076,.141,.233,.30,.25].entries()){
    const o=b('spine0'+(5-i))
    o.rotation.x+=beugen*w
    o.rotation.y+=drehen*[.042,.078,.152,.39,.338][i]
    o.rotation.z+=neigen*[.095,.175,.20,.27,.26][i]
  }
  for(const [i,w] of [.27,.25,.225,.255].entries()){
    const o=b(['neck01','neck02','neck03','head'][i])
    o.rotation.x+=nicken*w
    o.rotation.y+=blick*[.16,.19,.47,.18][i]
    o.rotation.z+=kopf*w
  }
}

// Standbein, Knieachse und Schuh. Die Hüfte behält die natürliche
// Schiefstellung des Oberschenkels gegenüber dem Schienbein.
function bein(f,oben,unten,vorn,schuh){
  relativ(f.huefte,basis(oben,vorn).multiply(basis(f.ober,Z).invert()))
  relativ(f.knie,basis(unten,vorn).multiply(basis(f.unter,Z).invert()))
  relativ(f.fuss,schuh)
}
function stand(f,ziel,pol,schuh){
  const {oben,unten,fehler}=kette(pos(f.huefte),ziel,pol,f.ober.length(),f.unter.length())
  bein(f,oben,unten,pol,schuh)
  return fehler
}
function fussraum(f,schuh){
  let y=Infinity
  const p=v()
  for(const punkt of f.sohle)y=Math.min(y,p.copy(punkt).applyQuaternion(schuh).y)
  return -y
}

// Abrollen ohne seitliches Gleiten. Der tiefste Sohlenpunkt ist bei
// jedem kleinen Drehschritt der augenblickliche Drehpol. Die Ferse wird
// erst beim Anheben der Zehen zum alleinigen Auflagepunkt.
function rollen(f,verlauf,t){
  const versatz=v(),p=v(),vorher=verlauf(0)
  const schritte=32
  for(let i=0;i<schritte&&t>0;i++){
    const anteil=t/schritte
    const nachher=verlauf((i+1)*anteil)
    const lot=Y.clone().applyQuaternion(verlauf((i+.5)*anteil).invert())
    let tief=Infinity,pol
    for(const punkt of f.sohle){
      const h=punkt.dot(lot)
      if(h<tief){tief=h;pol=punkt}
    }
    versatz.add(p.copy(pol).applyQuaternion(vorher)).sub(p.copy(pol).applyQuaternion(nachher))
    vorher.copy(nachher)
  }
  return versatz.setY(0)
}

export {studien} from './posen.mjs'

export function mobilitaet({seiten,root,bind,b,klein}){
  const k=klein?.91:1
  const [l,r]=seiten
  const h=bind(l.huefte).x
  const o=l.ober.length(),u=l.unter.length(),laenge=o+u
  for(const f of seiten){
    const schuh=f.fuss.getObjectByName(f.s===1?'SchuhL':'SchuhR')
    const inv=f.fuss.matrixWorld.clone().invert()
    f.sohle=[]
    schuh.traverse(m=>{
      if(!m.isMesh)return
      const p=m.geometry.attributes.position
      for(let i=0;i<p.count;i++)f.sohle.push(v().fromBufferAttribute(p,i).applyMatrix4(m.matrixWorld).applyMatrix4(inv))
    })
    f.lang=bind(f.teil('finger3-1')).sub(bind(f.hand)).normalize()
    f.quer=einheit(bind(f.teil('finger2-1')).sub(bind(f.teil('finger5-1'))),f.lang)
    const achse=f.u.clone().normalize()
    const radial=f.quer.clone().applyQuaternion(f.greifen)
    const lat=v().crossVectors(achse,f.a).normalize().multiplyScalar(f.s)
    f.roll=Math.atan2(achse.dot(v().crossVectors(lat,radial)),lat.dot(radial))
  }
  function becken(mitte,vorn=0,seit=0,drehung=0){
    root.rotation.set(vorn,drehung,seit,'YXZ')
    root.position.add(mitte.sub(pos(l.huefte).lerp(pos(r.huefte),.5)))
    root.updateMatrixWorld(true)
  }
  function schulter(f,hub,vor,w=1.77*hub,kippung=0){
    schulterguertel(f.teil,f.s,hub,vor,w,kippung,klein)
    return pos(f.schulter)
  }
  function finger(f,rollen,schluss,auflage=0){
    const {teil,s,hand,u,greifen}=f
    const radius=u.clone().normalize()
    const winkel=Math.atan2(Math.sin(s*rollen-f.roll),Math.cos(s*rollen-f.roll))
    teil('lowerarm02').quaternion.setFromAxisAngle(radius,.68*winkel)
    hand.quaternion.copy(greifen).premultiply(dreh(radius,.32*winkel))
    handstellung(teil,bind,s,schluss,auflage,klein)
  }
  function arm(f,ziel,innen,w,rollen=1.45,schluss=.045,lokal=true){
    const {a,u,achse,schulter,ellbogen}=f
    const orientierung=basis(ziel,innen).multiply(basis(a,u).invert())
    if(lokal)orientierung.premultiply(welt(b('spine01')))
    relativ(schulter,orientierung)
    ellbogen.quaternion.setFromAxisAngle(achse,w-a.angleTo(u))
    finger(f,rollen,schluss)
  }
  function armziel(f,ziel,pol,rollen,schluss,auflage=0){
    const {oben,unten,fehler}=kette(pos(f.schulter),ziel,pol,f.a.length(),f.u.length())
    arm(f,oben,unten,oben.angleTo(unten),rollen,schluss,false)
    if(auflage)handstellung(f.teil,bind,f.s,schluss,auflage)
    return fehler
  }
  function armeVorn(t){
    for(const f of seiten){
      const s=f.s
      schulter(f,.085+.088*t,.095)
      arm(f,v(s*(.19+.11*t),-.94+.616*t,.21+.566*t),v(-s*.38,.82,.72),.52+.653*t,1.518,.22)
    }
  }
  function kreise(t,sinn){
    const phi=2*Math.PI*t*sinn
    const y=.38*Math.cos(phi),z=.388*Math.sin(phi)
    for(const f of seiten){
      schulter(f,.21+.23*y,.018+.266*z,.416+.36*y,-.051*y)
      arm(f,v(f.s,y,z+.10),v(-f.s*z,.33,1),.162+.025*Math.sin(phi),2.34-.18*Math.cos(phi),.026)
    }
    return {stuetz:.23,griff:.09}
  }
  function seitheben(t,s){
    const last=weich(t,0,.24),hub=weich(t,.24,1)
    const x=.164*k,anker=-((x+.005*k)*last+.010*hub)*s
    const schuh=q(),sohle=fussraum(l,schuh)
    const d=Math.sqrt(paar(o,u,.16)**2-(x-h)**2)
    const dy=d-.034*k*last+.018*k*hub
    becken(v(anker,sohle+dy,.001),.025,.064*s*hub)
    verteilen(b,{neigen:s*(.075*last+.062*hub),kopf:-s*.083*hub,nicken:-.03})
    let fehler=0
    for(const f of seiten){
      const a=f.s
      if(a!==s||t<.24){
        fehler+=stand(f,v(a*x,sohle,.012),v(.08*a,0,1),schuh)
      }else{
        const H=pos(f.huefte)
        const aus=v(s*x,sohle,.012).sub(H)
        const ziel=v(s*Math.sin(.778),-Math.cos(.778),.047).setLength(paar(o,u,.114))
        const ort=aus.clone().lerp(ziel,hub).setLength(lerp(Math.min(aus.length(),laenge-.001),ziel.length(),hub)).add(H)
        const richtung=dreh(Z,s*.737*hub).multiply(dreh(X,-.162*hub))
        fehler+=stand(f,ort,v(.104*a,0,1),richtung)
      }
      schulter(f,.131,.035)
      arm(f,v(a*.88,-.54,.18),v(-a*.28,.36,1),.33,1.786)
    }
    return {fehler,stuetz:.57,beugen:.03,
      [s===1?'L':'R']:{stuetz:.32,gruppen:{abduktoren:.17+.77*hub,gesaess:.34,quadrizeps:.39}},
      [s===1?'R':'L']:{stuetz:.57+.38*last,gruppen:{abduktoren:.29+.54*last,gesaess:.60}}}
  }
  function seitbeuge(t,s,tief){
    const a=weich(t,tief?0:.50,1),weit=tief?1:weich(t,.162,.495)
    const breite=laenge*(tief?.615:.522),start=tief?breite:.146*k
    const oeffnen=2*(breite-start)*weit
    const x=breite-h,zug=tief?.924:.795
    // Das Gewicht wechselt erst aufs Standbein, dann setzt der freie
    // Fuß voraus. Das Becken folgt noch nach dem ersten Bodenkontakt.
    const wechsel=weich(t,.149,.776)
    const z=-(tief?.169:.154)*k*a-(tief?0:.047*k*weich(t,.0,.18)*(1-wechsel))
    const dx=zug*x*a+(breite-start)*wechsel-(tief?0:.170*k*weich(t,0,.148)*(1-wechsel))
    const belastet=s===1?l:r,lang=s===1?r:l
    const w=weich(a,.065,.979)
    const drehung=r=>tief?dreh(Y,-s*(.752+.544*r)).multiply(dreh(X,-1.14*r)).multiply(dreh(Z,-s*.118*(1-r))):
      dreh(Y,-s*.496).multiply(dreh(Z,-s*r))
    const roll=tief?w:.100*weit+.24*w
    const schuh=drehung(roll)
    // Die Innenkante nähert sich zuerst dem Boden. Mit der Übernahme
    // der Last rollt die Sohle flach, während das Knie nach außen zieht.
    const abrollen=tief?.118*(1-w):.108*weit*(1-w)+.154*weich(t,.254,.43)*(1-weich(t,.485,.613))
    const fusslage=r=>dreh(Y,s*(tief?.752:.433)).multiply(dreh(Z,s*r))
    const achse=fusslage(abrollen)
    // Bei der Kosakenkniebeuge bleibt die Ferse der langen Seite am
    // Boden. Beim Ausfallschritt rollt die Sohle über die Innenkante ab.
    const anker=v(-s*start,fussraum(lang,schuh),0)
    anker.add(rollen(lang,drehung,roll))
    // Die Sohle erst frei anheben, dann absetzen. Ein zweites
    // Abflachen der bereits weichen Wegkurve lässt den Schuh sonst
    // einige Millimeter knapp über dem Boden seitlich rutschen.
    const luft=4*weit*(1-weit)
    const lastfuss=v(s*(start+oeffnen),fussraum(belastet,achse)+.042*k*luft,.018*k*luft)
    lastfuss.add(rollen(belastet,fusslage,abrollen))
    // Reichweite beider Beine bestimmt die maximale Beckenhöhe. Beim
    // Aufsetzen geht die Last ohne Knick vom Standbein in den Schritt.
    const distanz=paar(o,u,lerp(tief?.215:.174,tief?.116:.182,a))
    const langY=anker.y+Math.sqrt(Math.max(0,distanz**2-(Math.abs(anker.x)+dx-h)**2-(z-anker.z)**2))
    const kurzY=lastfuss.y+Math.sqrt(Math.max(0,distanz**2-(Math.abs(lastfuss.x)-dx-h)**2-(z-lastfuss.z)**2))
    // Im Schritt die Stützlast über eine längere Phase wechseln.
    // Am scharfen Minimum der beiden Reichweiten schnellt sonst
    // erst das Spielbein, dann das Standknie in Streckung.
    const spiel=(.008+(tief?0:.126*weich(t,.10,.56)*(1-weich(t,.69,.97))))*k
    const heben=.5*(langY+kurzY-Math.hypot(langY-kurzY,spiel))
      -(tief?0:.024*k*weich(t,.0,.15)*(1-weit))
    const beugung=(tief?.34:.359)*a+.045
    becken(v(s*dx,heben,z),beugung)
    verteilen(b,{beugen:(tief?.036:.079)*a,neigen:-.105*s*a,drehen:-.09*s*a,nicken:-.63*beugung})
    let fehler=stand(lang,anker,v(0,0,1).applyQuaternion(schuh),schuh)
    fehler+=stand(belastet,lastfuss,v(0,0,1).applyQuaternion(achse),achse)
    if(tief){
      for(const f of seiten){
        const S=schulter(f,.07,.131)
        const d=welt(b('spine01'))
        const ziel=v(-f.s*(klein?.038:.046),-.115,.245).multiplyScalar(k).applyQuaternion(d).add(S)
        fehler+=armziel(f,ziel,v(.28*f.s,-1,.10).applyQuaternion(d),1.264,.54)
      }
    }else armeVorn(.68*a+.32*weit)
    return {fehler,beugen:beugung,stuetz:.56,
      [s===1?'L':'R']:{stuetz:.55+.45*a},
      [s===1?'R':'L']:{stuetz:.45-.21*a,gruppen:{adduktoren:.22+.56*a}}}
  }
  function stuetzhand(f,vor,quer,boden=false){
    // Position und Drehung der Handfläche bestimmen die Unterarmrollung.
    // Die Streckung wird erst in der Handwurzel aufgebracht.
    const ua=pos(f.hand).sub(pos(f.ellbogen)).normalize()
    const oa=pos(f.ellbogen).sub(pos(f.schulter)).normalize()
    const lat=v().crossVectors(ua,oa).normalize().multiplyScalar(f.s)
    if(boden){
      quer=quer.clone().applyAxisAngle(vor,-f.s*(klein?.040:.032))
    }
    const radial=quer.clone().applyQuaternion(q().setFromUnitVectors(vor,ua))
    const roll=f.s*Math.atan2(ua.dot(lat.clone().cross(radial)),lat.dot(radial))
    finger(f,roll,0,1)
    relativ(f.hand,basis(vor,quer).multiply(basis(f.lang,f.quer).invert()))
  }
  function graetsche(t,s){
    // Beide Sitzbeine bleiben belastet. Die Gegenseite hält einen
    // Bezugspunkt vor dem Becken, der freie Ellbogen öffnet nach hinten.
    const winkel=.633*s*t
    const yH=klein?.098:.101
    becken(v(0,yH,-.24),.108)
    verteilen(b,{beugen:.035,drehen:winkel,blick:winkel*.19,nicken:-.111})
    let fehler=0
    for(const f of seiten){
      const oeffnen=dreh(Y,f.s*.505)
      const schuh=oeffnen.clone().multiply(dreh(X,-1.317))
      const H=pos(f.huefte)
      const y=fussraum(f,schuh)-H.y
      const z=Math.sqrt(paar(o,u,.17)**2-y*y)
      const ziel=v(0,y,z).applyQuaternion(oeffnen).add(H)
      fehler+=stand(f,ziel,Y,schuh)
    }
    const kopf=b('head')
    for(const f of seiten){
      if(f.s===s){
        schulter(f,.221,.109-.19*t,.464)
        const d=welt(kopf),ziel=v(s*(klein?.1754:.1816),.003,.138).multiplyScalar(k).applyQuaternion(d).add(pos(kopf))
        const pol=v(s*.76,-.28,.97-.73*t).applyQuaternion(welt(b('spine01')))
        fehler+=armziel(f,ziel,pol,1.56,.04)
        const lang=v(-s*.437,.607,-.655).normalize().applyQuaternion(d)
        const quer=einheit(v(0,-.655,-.607).applyQuaternion(d),lang).applyAxisAngle(lang,-.131*s)
        stuetzhand(f,lang,quer)
        handstellung(f.teil,bind,s,.01,.47)
      }else{
        schulter(f,.047,.223,.171)
        const ziel=v(-s*.043*k,(klein?.251:.259),.183*k)
        fehler+=armziel(f,ziel,v(-s*.49,-.93,-.33),1.446,.39)
      }
    }
    return {fehler,drehung:winkel,beugen:.12,stuetz:.21,boden:true,griff:.08}
  }
  // Schnitt der zulässigen Ellbogenbahn mit der Auflageebene.
  function stuetzpol(f,S,W,y,vor){
    const U=f.a.length(),L=f.u.length()
    const d=S.distanceTo(W)
    const achse=W.clone().sub(S).normalize()
    const l=(U*U-L*L+d*d)/(2*d),r=Math.sqrt(Math.max(0,U*U-l*l))
    const hoch=einheit(Y,achse),seit=einheit(v().crossVectors(achse,hoch),achse)
    if(seit.dot(vor)<0)seit.negate()
    const sin=MathUtils.clamp((y-S.y-l*achse.y)/(r*hoch.y),-1,1)
    return hoch.multiplyScalar(sin).addScaledVector(seit,Math.sqrt(1-sin*sin))
  }
  function schere(t,s){
    // Seitenlage. Die Längsachse bleibt ruhig, das obere Bein
    // bewegt sich in der Frontalebene des Beckens.
    const boden=s*Math.PI/2,hub=weich(t,0,1)
    becken(v(0,klein?.178:.180,0),0,boden)
    verteilen(b,{beugen:.053,neigen:-s*(klein?.219:.284),kopf:s*(klein?.203:.326),nicken:-.041})
    let fehler=0
    for(const f of seiten){
      const oben=f.s===s
      const H=pos(f.huefte)
      const distanz=paar(o,u,.137)
      const waagerecht=dreh(Z,boden)
      let neigen=oben?lerp(-.118,.532,hub):Math.asin((fussraum(f,waagerecht)-H.y)/distanz)
      const schuh=dreh(Z,boden+s*neigen)
      if(!oben)for(let j=0;j<4;j++){
        neigen=Math.asin((fussraum(f,schuh)-H.y)/distanz)
        schuh.setFromAxisAngle(Z,boden+s*neigen)
      }
      const ziel=v(0,-distanz,0).applyQuaternion(schuh).add(H)
      fehler+=stand(f,ziel,Z,schuh)
    }
    const unten=s===1?r:l,oben=s===1?l:r
    const kopf=b('head')
    const S=schulter(unten,.098,.337,.345)
    const d=welt(kopf)
    const W=v(-s*(klein?.092:.094),.022,.11).multiplyScalar(k).applyQuaternion(d).add(pos(kopf))
    const pol=stuetzpol(unten,S,W,.037*k,Z)
    fehler+=armziel(unten,W,pol,1.39,.035)
    const lang=v(-s*(klein?.060:.033),.159,-.99).normalize().applyQuaternion(d)
    const quer=einheit(v(0,-.99,-.122).applyQuaternion(d),lang)
    stuetzhand(unten,lang,quer)
    handstellung(unten.teil,bind,-s,.015,.48)
    unten.teil('finger1-1').quaternion.setFromAxisAngle(unten.lang,s*.513)
    schulter(oben,.147,.34,.325)
    const ziel=v(-s*.356,klein?.0242:.0268,.354).multiplyScalar(k)
    fehler+=armziel(oben,ziel,v(s*.744,0,.72),2.71,0)
    const vor=v(-s,-(klein?.089:.093),0).normalize().applyAxisAngle(Y,s*.513)
    stuetzhand(oben,vor,v(0,0,-1).applyAxisAngle(Y,s*.513),true)
    return {fehler,druck:.29,stuetz:.22,boden:true,
      [s===1?'L':'R']:{stuetz:.08,gruppen:{abduktoren:.28+.56*hub,gesaess:.36,quadrizeps:.30}},
      [s===1?'R':'L']:{stuetz:.29}}
  }
  function vierfuss(t,s){
    const hub=weich(t,.115,1),last=weich(t,0,.43)
    const breit=h+.026*k,yK=.052*k,zK=-.186*k
    const x=-s*.083*k*last
    const mitte=v(x,yK+Math.sqrt(o**2-(breit-h-Math.abs(x))**2),zK)
    verteilen(b,{beugen:.078,neigen:-.145*s*last,blick:-.037*s*hub,nicken:-.28})
    for(const f of seiten)schulter(f,.106,.112,.345)
    const S=pos(l.schulter).lerp(pos(r.schulter),.5)
    const abstand=S.clone().sub(pos(l.huefte).lerp(pos(r.huefte),.5))
    const yW=(klein?.0242:.0268)*k
    const strecke=paar(l.a.length(),l.u.length(),.455)
    const phi=Math.acos((yW+strecke-mitte.y)/Math.hypot(abstand.y,abstand.z))-Math.atan2(abstand.z,abstand.y)
    becken(mitte,phi)
    let fehler=0
    for(const f of seiten){
      const gepresst=f.s!==s
      const H=pos(f.huefte)
      const winkel=Math.asin((breit-h)/o)+(gepresst?0:.844*hub)
      const K=gepresst?v(f.s*breit,yK,zK):v(f.s*Math.sin(winkel),-Math.cos(winkel),.041*hub).setLength(o).add(H)
      const ob=K.clone().sub(H)
      const schuh=dreh(X,Math.PI-.685)
      const neigen=Math.asin((fussraum(f,schuh)-yK)/u)
      const un=v(0,Math.sin(neigen),-Math.cos(neigen)).multiplyScalar(u)
      if(!gepresst){
        const d=dreh(Z,f.s*.844*hub)
        schuh.premultiply(d);un.applyQuaternion(d)
      }
      bein(f,ob,un,ob.clone().normalize().sub(un.clone().normalize()),schuh)
      const z=zK+Math.sqrt((klein?.505:.507)**2-(yW+strecke-yK-o)**2)
      const ziel=v(f.s*.225*k,yW,z+.041*k)
      fehler+=armziel(f,ziel,v(f.s*.567,0,-1),2.71,0)
      const spreizen=dreh(Y,f.s*.139)
      stuetzhand(f,Z.clone().applyAxisAngle(X,klein?.089:.093).applyQuaternion(spreizen),v(-f.s,0,0).applyQuaternion(spreizen),true)
    }
    return {fehler,druck:.55,stuetz:.31,beugen:.64,boden:true,
      [s===1?'L':'R']:{stuetz:.12,gruppen:{abduktoren:.20+.70*hub,gesaess:.34+.35*hub}},
      [s===1?'R':'L']:{stuetz:.61+.22*last,gruppen:{abduktoren:.41+.24*last}}}
  }
  // ---- Neue Übungen: Schrittkniebeuge, Knieheben ----
  // Nur Gelenkbahnen. Figur, Skelett, Gewichte und Formkorrekturen
  // bleiben unverändert. Konstanten in Metern bei 1,80 m (Faktor k).
  // Sohlenpunkt, der bei dieser Schuhlage am tiefsten liegt (lokal).
  function spitze(f,schuh){
    let tief=Infinity,p
    const w=v()
    for(const punkt of f.sohle){
      const y=w.copy(punkt).applyQuaternion(schuh).y
      if(y<tief){tief=y;p=punkt}
    }
    return p
  }
  // Knöchel so setzen, dass ein fester Sohlenpunkt am Bodenpunkt T bleibt.
  function aufSpitze(f,T,schuh,punkt){
    const A=T.clone().sub(punkt.clone().applyQuaternion(schuh))
    A.y=Math.max(A.y,fussraum(f,schuh))
    return A
  }
  // Ober- und Unterschenkel mit eigener Vorderseite je Segment.
  function beinFrei(f,oben,unten,vO,vU,schuh){
    relativ(f.huefte,basis(oben,vO).multiply(basis(f.ober,Z).invert()))
    relativ(f.knie,basis(unten,vU).multiply(basis(f.unter,Z).invert()))
    relativ(f.fuss,schuh)
  }
  // Wie stand(), aber die Vorderseite folgt der Kniebeuge. So bleibt die
  // Drehung um den Oberschenkel stetig, auch wenn er waagerecht steht.
  function standFrei(f,ziel,pol,schuh){
    const H=pos(f.huefte),e=ziel.clone().sub(H).normalize()
    const {oben,unten,fehler}=kette(H,ziel,pol,f.ober.length(),f.unter.length())
    bein(f,oben,unten,einheit(pol,e),schuh)
    return fehler
  }
  // Schrittkniebeuge (Ausfallschritt am Ort). Vorderer Fuß flach,
  // hinterer auf dem Ballen. Das Becken senkt sich zwischen den Füßen.
  let afDaten
  function ausfallschritt(t0,s){
    // Weicher An- und Auslauf, Arme und Kopf setzen versetzt ein.
    const t=sanft(t0),pa=sanft(t0,.15,1)
    const vorn=s===1?l:r,hinten=s===1?r:l
    const xF=.115*k,zV=.37*k,zT=-.40*k,zB=-.04*k
    if(!afDaten)afDaten={zehe:{1:spitze(l,dreh(X,.72)),[-1]:spitze(r,dreh(X,.72))}}
    const Av=v(vorn.s*xF,fussraum(vorn,q()),zV)
    const AF={f0:.70,f1:1.20,zv:.035,kb:-.08}
    const schuh=dreh(X,lerp(AF.f0,AF.f1,t))
    const Ah=aufSpitze(hinten,v(hinten.s*xF,0,zT),schuh,afDaten.zehe[hinten.s])
    const hoch=(A,w)=>A.y+Math.sqrt(Math.max(0,paar(o,u,w)**2-(Math.abs(A.x)-h)**2-(A.z-zB)**2))
    const yTop=Math.min(hoch(Av,.12),hoch(Ah,.12))
    const yBot=Av.y+.975*u
    becken(v(0,lerp(yTop,yBot,t),zB+AF.zv*k*t),.15+AF.kb*t)
    verteilen(b,{beugen:-.11+.03*t+AFA.rumpf*Math.sin(Math.PI*t),nicken:-.06+.03*sanft(t0,.2,1)})
    let fehler=standFrei(vorn,Av,v(.05*vorn.s,0,1),q())
    fehler+=standFrei(hinten,Ah,v(.05*hinten.s,-1,.3),schuh)
    // Arme hängen locker und schwingen beim Absenken etwas nach vorn.
    for(const f of seiten)armePendel(f,AFA.arm*pa+(f.s===s?.02:-.02)*Math.sin(Math.PI*pa))
    return {fehler,stuetz:.5+.4*t,beugen:.05+.05*t,
      [s===1?'L':'R']:{stuetz:.55+.35*t,gruppen:{quadrizeps:.35+.55*t,gesaess:.3+.55*t,adduktoren:.2+.3*t}},
      [s===1?'R':'L']:{stuetz:.45,gruppen:{quadrizeps:.25+.35*t,gesaess:.2+.2*t,waden:.35}}}
  }

  // Knieheben im Stand. Erst Gewicht aufs Standbein, dann Hüfte und
  // Knie gemeinsam beugen, bis der Oberschenkel waagerecht steht.
  function knieheben(t,s){
    const last=weich(t,0,.24),hub=sanft(t,.24,1)
    // Hüfte führt, das Knie beugt früher und lässt den Unterschenkel hängen.
    const po=sanft(t,.24,1),pu=lerp(po,sanft(t,.24,.82),sanft(t,.36,.6))
    const x=.164*k,anker=-((x+.005*k)*last+.008*hub)*s
    const schuh0=q(),sohle=fussraum(l,schuh0)
    const d=Math.sqrt(paar(o,u,.16)**2-(x-h)**2)
    const dy=d-.034*k*last+.012*k*hub
    becken(v(anker,sohle+dy,.001-.022*k*hub),.025-.07*hub,.035*s*hub)
    verteilen(b,{beugen:.02-KH.zurueck*hub,neigen:s*.04*last,nicken:-.03+.025*hub})
    let fehler=0
    for(const f of seiten){
      const a=f.s,A=v(a*x,sohle,.012),pol=v(.08*a,0,1)
      if(a!==s||t<.24)fehler+=stand(f,A,pol,schuh0)
      else{
        const H=pos(f.huefte)
        const k0=kette(H,A,pol,o,u)
        const o0=k0.oben.clone().normalize(),u0=k0.unten.clone().normalize()
        const o1=v(.05*a,-Math.cos(1.50),Math.sin(1.50)).normalize()
        const u1=v(.02*a,-1,.04).normalize()
        const qo=q().slerp(q().setFromUnitVectors(o0,o1),po)
        const qu=q().slerp(q().setFromUnitVectors(u0,u1),pu)
        const oben=o0.clone().applyQuaternion(qo),unten=u0.clone().applyQuaternion(qu)
        const vO=einheit(pol.clone().applyQuaternion(qo),oben),vU=einheit(pol.clone().applyQuaternion(qu),unten)
        beinFrei(f,oben,unten,vO,vU,qu.clone().multiply(dreh(X,.28*hub)))
      }
      // Gegenarm pendelt nach vorn, der gleichseitige leicht zurück.
      const pa=sanft(t,.30,1)
      armePendel(f,(a===s?-KH.zurueckArm:KH.vorArm)*pa)
    }
    return {fehler,stuetz:.57,beugen:.03,
      [s===1?'L':'R']:{stuetz:.32*(1-hub),gruppen:{quadrizeps:.3+.35*hub,bauch:.25+.3*hub}},
      [s===1?'R':'L']:{stuetz:.57+.38*last,gruppen:{gesaess:.5,abduktoren:.35+.35*last,waden:.35}}}
  }


  // Grundstand wie beim Knieheben: Füße hüftbreit, Knie leicht gebeugt.
  const gsX=.164*k
  function grundstand(dz=0,dy=0,vorn=.025){
    const sohle=fussraum(l,q())
    const d=Math.sqrt(paar(o,u,.16)**2-(gsX-h)**2)
    becken(v(0,sohle+d+dy,.001+dz),vorn)
    return sohle
  }
  // Lockere Grundhaltung: Arme hängen nah am Körper, Ellbogen und
  // Schultern weich, Handflächen zum Oberschenkel.
  const G=globalThis.__G||{ax:.28,az:.25,w:.45,hub:.09,vor:.02}
  const haengen=f=>v(f.s*G.ax,-1,G.az).normalize()
  const haengenInnen=f=>v(-f.s*.30,.30,1).normalize()
  function armeHaengen(f,hub=G.hub){
    schulter(f,hub,G.vor)
    arm(f,haengen(f),haengenInnen(f),G.w,1.786)
  }
  // Pendelnder Arm aus der lockeren Haltung: w>0 nach vorn, w<0 zurück.
  // Nach vorn beugt der Ellbogen etwas mehr, die Schulter geht leicht mit.
  function armePendel(f,w,hub=G.hub){
    schulter(f,hub,G.vor+.04*w)
    const ziel=haengen(f).applyQuaternion(dreh(X,-w))
    arm(f,ziel,haengenInnen(f),G.w+.45*Math.max(0,w),1.786,.045+.04*Math.abs(w))
  }
  const KH=globalThis.__KH||{zurueck:.02,vorArm:.22,zurueckArm:.10}
  const AFA=globalThis.__AFA||{arm:.12,rumpf:.015}
  // Menschlicher Ablauf: Gelenke setzen versetzt ein, sanfter Anlauf.
  const sanft=(t,a=0,b=1)=>{const x=MathUtils.clamp((t-a)/(b-a),0,1);return x*x*x*(x*(6*x-15)+10)}
  function grundhaltung(t=0,{beugen=0,nicken=0,neigen=0}={}){
    grundstand()
    verteilen(b,{beugen:.02+beugen,nicken:-.03+nicken,neigen})
    let fehler=0
    for(const f of seiten)fehler+=stand(f,v(f.s*gsX,fussraum(f,q()),.012),v(.08*f.s,0,1),q())
    return fehler
  }

  // Zurückgestellt (Modellgrenze Oberarmquerschnitt, siehe Ablauf.md), nicht
  // in posen.mjs eingetragen. Schulterheben im Stand. Die Schultern ziehen senkrecht nach oben,
  // der Kopf sinkt minimal ein, die Arme bleiben locker.
  const SH=globalThis.__SH||{hub:.075}
  function schulterheben(t){
    const p=sanft(t)
    let fehler=grundhaltung(t,{nicken:.03*p})
    for(const f of seiten)armeHaengen(f,G.hub+SH.hub*p)
    return {fehler,stuetz:.57,beugen:.02,gruppen:{trapez:.35+.6*p}}
  }

  // Frontheben und Seitheben ohne Gerät. Der Arm führt, die Schulter
  // folgt verzögert, der Ellbogen streckt sich früh. Der Rumpf gleicht
  // mit einer kleinen Gegenbewegung aus.
  const AH={hub:.10,vor:.06}
  // Kein Brett: Der Ellbogen gibt in der Bewegungsmitte nach, die Bahn
  // läuft im leichten Bogen, Hand und Unterarm folgen verzögert und die
  // Arme sind minimal gegeneinander versetzt.
  const AW=globalThis.__AW||{knick:.28,bogen:.10,versatz:.03,dreh:.18}
  // Kurzhantelgriff (19.12.2026 gerastert, beide Figuren): Griffachse
  // schräg in der Hand (dreh), Mitte wie GRIFF in _anbau.mjs, im Bezug des
  // Handgelenks gespeichert. Die Langfinger schließen Glied für Glied um
  // die Griffachse, bis sie den Griff erreichen (Gelenkmitte–Achse =
  // Radius + spalt); liegt ein Glied schon im Griff, öffnet es. Der
  // Daumen nimmt die Standardbeugung (daumen), stärker gebeugt faltet die
  // Haut am Daumenballen (Modellgrenze, siehe Ablauf.md).
  const KGG=globalThis.__KGG||{vor:.105,tief:.036,quer:0,dreh:-.4,R:.0165,basis:.30,spalt:[.014,.013,.012],max:1.7,daumen:1}
  const griffLage=seiten.map(f=>{
    f.hand.updateWorldMatrix(true,true)
    const W=pos(f.hand),k2=pos(f.teil('finger2-1')),k5=pos(f.teil('finger5-1')),k3=pos(f.teil('finger3-1'))
    const lang=k3.clone().sub(W).normalize()
    const quer=k2.clone().sub(k5);quer.addScaledVector(lang,-quer.dot(lang)).normalize()
    const innen=quer.clone().cross(lang).multiplyScalar(-f.s).normalize()
    const C=W.clone().addScaledVector(lang,KGG.vor).addScaledVector(innen,KGG.tief).addScaledVector(quer,KGG.quer)
    quer.applyAxisAngle(innen,KGG.dreh*f.s)
    const inv=f.hand.matrixWorld.clone().invert()
    return {C:C.applyMatrix4(inv),A:quer.clone().transformDirection(inv)}
  })
  function umgreifen(f){
    handstellung(f.teil,bind,f.s,KGG.daumen,0,klein)
    const dq=[1,2,3].map(l=>f.teil('finger1-'+l).quaternion.clone())
    handstellung(f.teil,bind,f.s,KGG.basis,0,klein)
    dq.forEach((x,i)=>f.teil('finger1-'+(i+1)).quaternion.copy(x))
    f.hand.updateWorldMatrix(true,true)
    const g=griffLage[seiten.indexOf(f)],M=f.hand.matrixWorld
    const C=g.C.clone().applyMatrix4(M),A=g.A.clone().transformDirection(M).normalize()
    const abstand=p=>{const r=p.clone().sub(C);r.addScaledVector(A,-r.dot(A));return r.length()}
    for(let j=2;j<=5;j++){
      const knochen=[1,2,3].map(l=>f.teil('finger'+j+'-'+l))
      for(const [i,k] of knochen.entries()){
        const kind=knochen[i+1]
        const spitze=()=>{
          k.updateWorldMatrix(true,true)
          if(kind)return pos(kind)
          return pos(k).add(k.position.clone().applyQuaternion(welt(k)).multiplyScalar(.75))
        }
        const basisQ=welt(k),J=pos(k),P0=spitze()
        const vz=Math.sign(v().crossVectors(A,P0.clone().sub(J)).dot(C.clone().sub(P0)))||1
        const naehe=th=>{
          relativ(k,dreh(A,vz*th).multiply(basisQ))
          const S=spitze(),Jn=pos(k)
          let dmin=Infinity;for(const u of [.35,.6,.8,1])dmin=Math.min(dmin,abstand(Jn.clone().lerp(S,u)))
          return dmin-KGG.R-KGG.spalt[i]
        }
        let th=0
        if(naehe(0)>0){for(;th<KGG.max;th+=.02)if(naehe(th)<=0)break}
        else for(;th>-.9;th-=.02)if(naehe(th)>=0)break
      }
    }
  }
  function armheben(t,ziel1,innen1,ausgleich,bogen1,kh=false){
    let fehler=grundhaltung(t,ausgleich(sanft(t)))
    for(const f of seiten){
      const tt=MathUtils.clamp(t+(f.s===1?AW.versatz:-AW.versatz)*Math.sin(Math.PI*t),0,1)
      const pa=sanft(tt),ps=sanft(tt,.2,1),pe=sanft(tt,0,.6),ph=sanft(tt,.12,1)
      const mitte=Math.sin(Math.PI*pa)
      const ziel=haengen(f).lerp(ziel1(f.s).normalize(),pa).addScaledVector(bogen1(f.s),AW.bogen*mitte).normalize()
      const innen=haengenInnen(f).lerp(innen1(f.s).normalize(),pa)
      schulter(f,G.hub+AH.hub*ps,G.vor+AH.vor*ps)
      arm(f,ziel,innen,lerp(G.w,.16,pe)+AW.knick*mitte,1.786-AW.dreh*Math.sin(Math.PI*ph),kh?KGG.basis:(.045+.08*mitte)*(1-HB.oeffnen*ph))
      if(!kh)handGerade(f,HB.streck*sanft(tt,HB.start,1))
      else umgreifen(f)
    }
    return fehler
  }
  // Hand in Verlängerung des Unterarms: Die Linie Handgelenk bis
  // Spitze des Mittelfingers wird am Unterarm ausgerichtet (Anteil 0..1).
  // Das Handgelenk streckt dabei leicht, die Finger bleiben locker.
  const HB=globalThis.__HB||{streck:1,start:.25,oeffnen:1}
  function handGerade(f,anteil){
    if(anteil<=0)return
    f.hand.updateWorldMatrix(true,true)
    const U=pos(f.hand).sub(pos(f.ellbogen)).normalize()
    const m=pos(f.teil('finger3-2')),e=pos(f.teil('finger3-3'))
    const L=e.clone().multiplyScalar(2).sub(m).sub(pos(f.hand)).normalize()
    const d=q().slerp(q().setFromUnitVectors(L,U),anteil)
    relativ(f.hand,d.multiply(welt(f.hand)))
  }
  function frontheben(t){
    const fehler=armheben(t,s=>v(s*.22,-.02,1),s=>v(-s,.2,0),p=>({beugen:-.035*p,nicken:.04*p}),s=>v(s*.6,0,.4))
    return {fehler,stuetz:.57,beugen:.02,gruppen:{schulter_vorn:.3+.6*t,brust:.15+.2*t,saegemuskel:.2+.3*t}}
  }
  function khFrontheben(t){
    const fehler=armheben(t,s=>v(s*.22,-.02,1),s=>v(-s,.2,0),p=>({beugen:-.045*p,nicken:.04*p}),s=>v(s*.6,0,.4),true)
    return {fehler,stuetz:.57,beugen:.02,gruppen:{schulter_vorn:.35+.6*t,brust:.15+.2*t,saegemuskel:.2+.3*t,unterarmbeuger:.3}}
  }
  function khSeitheben(t){
    const fehler=armheben(t,s=>v(s,-.04,.12),s=>v(0,.2,1),p=>({beugen:-.02*p,nicken:.02*p}),s=>v(0,0,1),true)
    return {fehler,stuetz:.57,beugen:.02,gruppen:{schulter_mitte:.35+.6*t,trapez:.2+.3*t,saegemuskel:.2+.3*t,unterarmbeuger:.3}}
  }
  // Bizepscurl mit Kurzhanteln im Stand: Oberarm bleibt seitlich am
  // Rumpf (Grundhaltung, Ellbogen wandert nur wenig vor), der Unterarm
  // dreht beim Beugen von neutral in den Untergriff, Handgelenk gerade.
  const KC=globalThis.__KC||{beuge:2.1,vor:.10,roll0:1.1,roll1:0,rumpf:.03,aus:.15,unter:.35}
  function khCurl(t){
    let fehler=grundhaltung(t,{beugen:-KC.rumpf*sanft(t),nicken:.02*sanft(t)})
    for(const f of seiten){
      const tt=MathUtils.clamp(t+(f.s===1?AW.versatz:-AW.versatz)*Math.sin(Math.PI*t),0,1)
      const pe=sanft(tt),pr=sanft(tt),ps=sanft(tt,.2,1)
      schulter(f,G.hub+.015*ps,G.vor+.02*ps)
      const ziel=haengen(f).add(v(f.s*KC.aus*pe,0,0)).normalize().applyQuaternion(dreh(X,-KC.vor*ps))
      arm(f,ziel,haengenInnen(f).lerp(v(f.s*KC.unter,0,1),pe).normalize(),lerp(G.w,KC.beuge,pe),lerp(KC.roll0,KC.roll1,pr),KGG.basis)
      umgreifen(f)
    }
    return {fehler,stuetz:.57,beugen:.02,gruppen:{bizeps:.35+.6*t,brachialis:.3+.5*t,unterarmbeuger:.35+.3*t}}
  }
  // Rudern vorgebeugt mit Kurzhanteln: erst in die Hüftbeuge (wie
  // rueckseitheben), Arme hängen im Lot, dann ziehen die Ellbogen dicht am
  // Rumpf nach hinten oben, die Schulterblätter gehen zusammen. Neutralgriff.
  const KR=globalThis.__KR||{kipp:.72,zurueck:.15,tief:.05,beuge:1.65,hoch:.45,aus:.40,pol:[0,-.6,.8],bis:.35,ab:.15}
  function khRudern(t){
    const pb=sanft(t,0,KR.bis),pa=MathUtils.smoothstep(t,KR.ab,1)
    let fehler=kippstand(KR.kipp*pb,KR.zurueck*k*pb,KR.tief*k*pb,.03,-.03-.06*pb)
    for(const f of seiten){
      const tt=MathUtils.clamp(pa+(f.s===1?AW.versatz:-AW.versatz)*Math.sin(Math.PI*pa),0,1)
      const pe=MathUtils.smoothstep(tt,0,1),ps=sanft(tt,.15,1)
      const lot=v(f.s*G.ax,-1,G.az+.25*pb).normalize()
      const hinten=v(f.s*KR.aus,-KR.hoch,-1).normalize()
      const ziel=lot.lerp(hinten,pe).normalize()
      schulter(f,G.hub+.02*ps,G.vor+.04*pb-.08*ps)
      arm(f,ziel,v(-f.s*.30,.30,1).normalize().lerp(v(f.s*KR.pol[0],KR.pol[1],KR.pol[2]).normalize(),pe).normalize(),lerp(G.w,KR.beuge,pe),1.786,KGG.basis,false)
      umgreifen(f)
    }
    return {fehler,stuetz:.57,beugen:.03+.35*pb,gruppen:{latissimus:.3+.6*pa,trapez:.3+.4*pa,schulter_hinten:.25+.4*pa,bizeps:.2+.3*pa,rueckenstrecker:.35+.2*pb}}
  }
  // Zurückgestellt (Modellgrenze Arm über Kopf: ab etwa 45° über der
  // Waagerechten schneiden sich Schulterblatt und Oberarm), nicht in
  // posen.mjs eingetragen. Schulterdrücken mit Kurzhanteln im Stand: Start mit den Hanteln auf
  // Schulterhöhe (Ellbogen unter den Händen, leicht vor dem Körper), dann
  // über den Kopf drücken, bis die Arme fast gestreckt sind. Obergriff.
  const KD=globalThis.__KD||{w0:1.75,w1:.22,roll:1.7,rumpf:.03,hub:.28,dreh:.6,ox:1,oy:1}
  function khDruecken(t){
    const p=sanft(t)
    let fehler=grundhaltung(t,{beugen:-KD.rumpf*Math.sin(Math.PI*p),nicken:.02*Math.sin(Math.PI*p)})
    for(const f of seiten){
      const tt=MathUtils.clamp(t+(f.s===1?AW.versatz:-AW.versatz)*Math.sin(Math.PI*t),0,1)
      const pe=sanft(tt),ps=sanft(tt,.15,1)
      const unten=v(f.s*.92,-.25,.30).normalize(),oben=v(f.s*KD.ox,KD.oy,.10).normalize()
      const ziel=unten.clone().lerp(oben,pe).normalize()
      const innen=v(0,1,.15).normalize().lerp(v(-f.s,.25,.1).normalize(),pe).normalize()
      schulter(f,G.hub+KD.hub*ps,G.vor+.02*ps,1.77*G.hub+KD.dreh*ps)
      arm(f,ziel,innen,lerp(KD.w0,KD.w1,sanft(tt,.05,1))+.15*Math.sin(Math.PI*pe),KD.roll,KGG.basis,false)
      umgreifen(f)
    }
    return {fehler,stuetz:.57,beugen:.02,gruppen:{schulter_vorn:.35+.55*t,schulter_mitte:.3+.5*t,trizeps:.25+.5*t,trapez:.25+.35*t}}
  }
  function armseitheben(t){
    const fehler=armheben(t,s=>v(s,-.04,.12),s=>v(0,.2,1),p=>({beugen:-.015*p,nicken:.02*p}),s=>v(0,0,1))
    return {fehler,stuetz:.57,beugen:.02,gruppen:{schulter_mitte:.3+.6*t,trapez:.2+.25*t,saegemuskel:.2+.3*t}}
  }
  // Arm im Raum hängen lassen (Schwerkraft), auch bei geneigtem Rumpf.
  // vor>0 bringt die Hand vor den Körper, Ellbogen weich.
  function armLot(f,vor=0,aus=0,w=G.w,hub=G.hub,schulterVor=G.vor){
    schulter(f,hub,schulterVor)
    arm(f,v(f.s*(G.ax+aus),-1,G.az+vor).normalize(),v(-f.s*.30,.30,1).normalize(),w,1.786,.06,false)
  }
  // Beckenkippung um die Hüftachse bei festen Füßen. Das Becken weicht
  // zurück, damit der Schwerpunkt über der Fußmitte bleibt.
  function kippstand(kipp,zurueck,tief,beugen,nicken){
    grundstand(-zurueck,-tief,.025+kipp)
    verteilen(b,{beugen,nicken})
    let fehler=0
    for(const f of seiten)fehler+=stand(f,v(f.s*gsX,fussraum(f,q()),.012),v(.08*f.s,0,1),q())
    return fehler
  }

  // Hüftbeuge (Good Morning ohne Last): Becken zurück, Rumpf gerade vor,
  // Knie geben leicht nach. Die Arme hängen im Lot und gleiten vor die
  // Oberschenkel. Rückweg: Hüfte streckt, der Rumpf richtet sich auf.
  const HU=globalThis.__HU||{kipp:.85,zurueck:.16,tief:.05,rumpf:.06,arm:.20}
  function hueftbeuge(t){
    const p=sanft(t),pr=sanft(t,.08,1),pa=sanft(t,.15,1)
    const fehler=kippstand(HU.kipp*p,HU.zurueck*k*pr,HU.tief*k*p,.02+HU.rumpf*Math.sin(Math.PI*p*.5),-.03-.05*pr)
    for(const f of seiten){
      const tt=MathUtils.clamp(pa+(f.s===1?.02:-.02)*Math.sin(Math.PI*pa),0,1)
      armLot(f,HU.arm*tt,0,G.w+.12*Math.sin(Math.PI*tt),G.hub,G.vor+.04*tt)
    }
    return {fehler,stuetz:.57,beugen:.03+.4*p,gruppen:{gesaess:.3+.5*p,beinbeuger:.3+.55*p,rueckenstrecker:.3+.4*p,bauch:.25}}
  }

  // Rückwärtiges Seitheben im Stand: erst in die Hüftbeuge, dann die
  // Arme mit weichen Ellbogen seitlich bis knapp unter die Waagerechte.
  // Die Schulterblätter ziehen zur Mitte, der Kopf bleibt in Rückenlinie.
  const RS=globalThis.__RS||{kipp:.72,zurueck:.15,tief:.05,hoch:.15,knick:.30}
  function rueckseitheben(t){
    const pb=sanft(t,0,.35),pa=sanft(t,.25,1)
    let fehler=kippstand(RS.kipp*pb,RS.zurueck*k*pb,RS.tief*k*pb,.03,-.03-.06*pb)
    for(const f of seiten){
      const tt=MathUtils.clamp(pa+(f.s===1?AW.versatz:-AW.versatz)*Math.sin(Math.PI*pa),0,1)
      const ps=sanft(tt,.15,1),mitte=Math.sin(Math.PI*tt)
      const lot=v(f.s*G.ax,-1,G.az+.25*pb).normalize()
      const ziel=lot.lerp(v(f.s,-RS.hoch,.10).normalize(),tt).addScaledVector(v(0,0,1),.08*mitte).normalize()
      const innen=v(-f.s*.30,.30,1).normalize().lerp(v(0,.2,1).normalize(),tt)
      schulter(f,G.hub+.03*ps,G.vor+.04*pb-.07*ps)
      arm(f,ziel,innen,lerp(G.w,RS.knick,tt)+.12*mitte,1.786,.06,false)
      handGerade(f,.8*sanft(tt,.3,1))
    }
    return {fehler,stuetz:.57,beugen:.03+.35*pb,gruppen:{schulter_hinten:.3+.6*pa,trapez:.25+.4*pa,rotatoren:.2+.3*pa,rueckenstrecker:.35+.2*pb}}
  }

  // Standwaage: Gewicht aufs Standbein, dann kippt der Rumpf vor und das
  // freie Bein geht in einer Linie mit dem Rumpf nach hinten. Die Arme
  // hängen locker und helfen beim Ausbalancieren.
  const SW=globalThis.__SW||{kipp:.62,zurueck:.035,knie:.10,arm:.25,aus:.10,lift:.07,ferse:.22,zehe:.08}
  function standwaage(t,s){
    const last=weich(t,0,.24),hub=sanft(t,.24,1),pk=sanft(t,.30,1),pz0=sanft(t,.42,1)
    const x=.164*k,anker=-((x+.005*k)*last+.008*hub)*s
    const schuh0=q(),sohle=fussraum(l,schuh0)
    const d=Math.sqrt(paar(o,u,.16)**2-(x-h)**2)
    const dy=d-.034*k*last-.02*k*pz0
    const kipp=SW.kipp*pk
    becken(v(anker,sohle+dy,.001-SW.zurueck*k*hub),.025+kipp,.03*s*hub)
    verteilen(b,{beugen:.02,neigen:s*.04*last,nicken:-.03-.08*pk})
    let fehler=0
    for(const f of seiten){
      const a=f.s,A=v(a*x,sohle,.012),pol=v(.08*a,0,1)
      if(a!==s||t<.24)fehler+=stand(f,A,pol,schuh0)
      else{
        const H=pos(f.huefte)
        const k0=kette(H,A,pol,o,u)
        const o0=k0.oben.clone().normalize(),u0=k0.unten.clone().normalize()
        const r=dreh(X,.025+kipp)
        const o1=v(.03*a,-1,0).applyQuaternion(r).normalize()
        const u1=v(.03*a,-1,-SW.knie).applyQuaternion(r).normalize()
        // Erst hebt der Fuß senkrecht ab, dann geht er nach hinten oben
        // (Knöchel direkt geführt). Danach schwingt der Oberschenkel in
        // die Rumpflinie und das Knie streckt sich bis auf einen Rest.
        const pl=sanft(t,.24,.42),pb=sanft(t,.30,.55),pf=sanft(t,.24,.55),pz=sanft(t,.45,1),pk2=sanft(t,.55,1)
        const k1=kette(H,A.clone().add(v(0,SW.lift*k*pl,-SW.ferse*k*pb)),pol,o,u)
        const o2=k1.oben.clone().normalize(),u2=k1.unten.clone().normalize()
        const qo=q().setFromUnitVectors(o0,o2.lerp(o1,pz).normalize())
        const qu=q().setFromUnitVectors(u0,u2.lerp(u1,pk2).normalize())
        const oben=o0.clone().applyQuaternion(qo),unten=u0.clone().applyQuaternion(qu)
        const vO=einheit(pol.clone().applyQuaternion(qo),oben),vU=einheit(pol.clone().applyQuaternion(qu),unten)
        const schuh=dreh(X,-SW.zehe*pf).slerp(qu.clone().multiply(dreh(X,.30)),pk2)
        beinFrei(f,oben,unten,vO,vU,schuh)
      }
      const pa=sanft(t,.3,1)
      armLot(f,SW.arm*pa,.04+SW.aus*pa,G.w+.1*pa)
    }
    return {fehler,stuetz:.57,beugen:.03+.3*pk,
      [s===1?'L':'R']:{stuetz:.32*(1-hub),gruppen:{gesaess:.3+.4*hub,beinbeuger:.25+.3*hub}},
      [s===1?'R':'L']:{stuetz:.57+.38*last,gruppen:{waden:.4+.3*last,abduktoren:.35+.35*last,gesaess:.4+.3*pk,beinbeuger:.3+.4*pk,quadrizeps:.3}}}
  }

  // Rumpfdrehung im Stand: Füße fest, das Becken dreht wenig mit, Brustkorb
  // und Kopf drehen weiter. Hände vor der Brust, Ellbogen locker seitlich.
  // Ein Umlauf: Mitte, links, Mitte, rechts, Mitte.
  const RD=globalThis.__RD||{dreh:.75,becken:.12,blick:.35}
  function rumpfdrehung(t){
    const w=Math.sin(2*Math.PI*t),wv=Math.sin(2*Math.PI*t-.35)
    grundstand(0,0,.025)
    root.rotation.y=RD.becken*w;root.updateMatrixWorld(true)
    grundstand(0,0,.025)
    verteilen(b,{beugen:.02,drehen:RD.dreh*w,nicken:-.03,blick:RD.blick*wv})
    let fehler=0
    for(const f of seiten)fehler+=stand(f,v(f.s*gsX,fussraum(f,q()),.012),v(.08*f.s,0,1),q())
    for(const f of seiten){
      const S=schulter(f,.07,.13)
      const r=welt(b('spine01'))
      const ziel=v(-f.s*(klein?.038:.046),-.14,.27).multiplyScalar(k).applyQuaternion(r).add(S)
      fehler+=armziel(f,ziel,v(.28*f.s,-1,.10).applyQuaternion(r),1.264,.5)
    }
    return {fehler,stuetz:.57,beugen:.03,gruppen:{bauch_seite:.35+.5*Math.abs(w),bauch:.3,rueckenstrecker:.3}}
  }

  // Seitbeuge im Stand: Füße fest, das Becken weicht zur Gegenseite aus,
  // der Rumpf neigt sich seitlich, Kopf folgt verzögert. Die Arme hängen
  // locker und gleiten an der Außenseite der Beine.
  const SB=globalThis.__SB||{neigen:.60,aus:.03,kopf:.03,lot:.12}
  function rumpfseitbeuge(t,s){
    const p=sanft(t),pk=sanft(t,.15,1)
    grundstand(0,-.006*k*p,.025)
    root.position.x+=s*SB.aus*k*p;root.rotation.z=-.03*s*p;root.updateMatrixWorld(true)
    verteilen(b,{beugen:.02,neigen:s*SB.neigen*p,nicken:-.03,kopf:s*SB.kopf*pk})
    let fehler=0
    for(const f of seiten)fehler+=stand(f,v(f.s*gsX,fussraum(f,q()),.012),v(.08*f.s,0,1),q())
    for(const f of seiten){
      const tt=MathUtils.clamp(p+(f.s!==s?.03:-.03)*Math.sin(Math.PI*p),0,1)
      // Beugeseite: Arm geht mit dem Rumpf und gleitet am Bein entlang.
      // Gegenseite: Arm hängt im Lot nah am Rumpf.
      if(f.s!==s){
        schulter(f,G.hub+.03*tt,G.vor)
        arm(f,haengen(f).clone().add(v(f.s*.06*tt,0,0)).normalize(),haengenInnen(f),G.w+.05*Math.sin(Math.PI*tt),1.786)
      }else{
        // Zwischen Rumpfrichtung und Lot (Anteil SB.lot); ganz im Lot
        // öffnet sich der Oberarmquerschnitt (Modellgrenze).
        schulter(f,G.hub-.02*tt,G.vor)
        const mit=haengen(f).add(v(f.s*.06*tt,0,0)).normalize().applyQuaternion(welt(b('spine01')))
        const lot=v(f.s*G.ax,-1,G.az).normalize()
        const innen=haengenInnen(f).applyQuaternion(welt(b('spine01')))
        arm(f,mit.lerp(lot,SB.lot*tt).normalize(),innen,G.w+.05*Math.sin(Math.PI*tt),1.786,.045,false)
      }
    }
    return {fehler,stuetz:.57,beugen:.03,
      [s===1?'R':'L']:{gruppen:{bauch_seite:.4+.35*p}},
      [s===1?'L':'R']:{gruppen:{bauch_seite:.35+.5*p,rueckenstrecker:.3+.3*p}}}
  }
  // ---- Ende neue Übungen ----
  return (id,t,s=1)=>{
    if(id==='ausfallschritt')return ausfallschritt(t,s)
    if(id==='knieheben')return knieheben(t,s)
    if(id==='frontheben')return frontheben(t)
    if(id==='kh_frontheben')return khFrontheben(t)
    if(id==='kh_seitheben')return khSeitheben(t)
    if(id==='kh_curl')return khCurl(t)
    if(id==='kh_rudern')return khRudern(t)
    if(id==='kh_druecken')return khDruecken(t)
    if(id==='armseitheben')return armseitheben(t)
    if(id==='hueftbeuge')return hueftbeuge(t)
    if(id==='rueckseitheben')return rueckseitheben(t)
    if(id==='standwaage')return standwaage(t,s)
    if(id==='rumpfdrehung')return rumpfdrehung(t)
    if(id==='rumpfseitbeuge')return rumpfseitbeuge(t,s)
    if(id==='schere')return schere(t,s)
    if(id==='graetsche')return graetsche(t,s)
    if(id==='vierfuss')return vierfuss(t,s)
    if(id==='kreise')return kreise(t,s)
    if(id==='seitheben')return seitheben(t,s)
    if(id==='ausfall'||id==='kosake')return seitbeuge(t,s,id==='kosake')
    return null
  }
}
