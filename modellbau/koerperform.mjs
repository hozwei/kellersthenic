import {Matrix4,Vector3,MathUtils,Quaternion} from 'three'
import {beinvolumen} from './masse.mjs'
import {schichten} from './schichten.mjs'
import {verdraengen,hautspannung,beugedruck,flaechenhalt} from './polster.mjs'

const v=(...a)=>new Vector3(...a)
const weich=MathUtils.smoothstep
const glocke=t=>Math.exp(-t*t)
const positiv=(d,r)=>d>=r?d:Math.max(0,d+r)**2/(4*r)

function gelenk(zentrum,a,b){
  const n=a.clone().add(b).normalize(),innen=b.clone().sub(a).normalize()
  return {zentrum,n,innen,seite:v().crossVectors(n,innen).normalize(),winkel:a.angleTo(b)}
}

// Die Beuge lässt die Haut in der Kniekehle über die beiden Muskelbäuche
// gleiten. Das Polster vorn über der Kniescheibe bleibt dabei abgestützt.
function knieform(punkte,mitte,linien,k,s){
  const {zentrum,n,innen,seite,winkel}=linien
  const flex=weich(winkel,.24,1.97)
  if(!flex)return
  const d=v()
  for(const p of punkte){
    const l=(mitte.y-p.bind.y)/k
    if(Math.abs(l)>.225)continue
    d.subVectors(p.ort,zentrum).divideScalar(k)
    const x=d.dot(n),y=d.dot(innen),z=d.dot(seite)
    const band=(1-weich(Math.abs(l),.134,.222))*(1-weich(Math.abs(z),.055,.084))
    const hinter=weich((mitte.z-p.bind.z)/k,.001,.056)
    const seitlich=weich(Math.abs(z),.002,.048)
    const flanke=.009*seitlich*glocke(l/.083)*Math.sign(z)
    p.ort.addScaledVector(seite,k*flex*band*flanke)
    const aussen=weich(s*z,.005,.033)
    // Auf der Außenseite läuft die Sehne des Biceps femoris über
    // das Wadenbeinköpfchen. Die Kniekehle darf nicht zwischen
    // Gelenkspalt und Sehnenansatz nach vorn durchsacken.
    const fibula=(k<1?.026:.014)*aussen*weich(winkel,1.05,1.89)
    const stuetze=hinter*((.042+fibula)*glocke((l+.006)/.071)*(1-.24*seitlich)
      +.007*glocke((l-.116)/.062))
    const kappe=(1-hinter)*.012*glocke(x/.058)*(1-weich(y,-.05,.021))
    p.ort.addScaledVector(innen,k*flex*band*(stuetze-kappe))

    // In tiefer Kniebeugung zieht die Patellasehne über die vordere
    // Kante des Schienbeins. Die vor dem Gelenk gespannte Haut gleitet
    // vorn mit der Spitze der Kniescheibe und außen über das Wadenbein.
    if(winkel>1.91){
      const knick=weich(winkel,1.91,2.235)
      const spannung=k*knick*band*glocke((l-.016)/.052)*glocke(z/.04)*weich((p.bind.z-mitte.z)/k,.015,.045)
      p.ort.addScaledVector(innen,-spannung*.005).addScaledVector(n,spannung*.0015)
      const druck=k*band*aussen*knick*glocke((l+.011)/.047)*weich((mitte.z-p.bind.z)/k,.001,.038)
      const hebung=k<1?.005:.002
      p.ort.addScaledVector(n,-druck*hebung).addScaledVector(innen,druck*hebung*.65)
    }
    const ziel=.002+.115*l
    const gleiten=.84*flex*hinter*glocke(l/.069)
    p.ort.addScaledVector(n,k*band*gleiten*(ziel-x))
    // Die Stütze der äußeren Kniekehle muss bei starker Beugung weiter
    // über das Wadenbeinköpfchen gleiten. Das Volumen wird später im
    // selben Gewebeband ausgeglichen.
    if(k<1&&winkel>1.69&&s*z>0){
      const druck=k*band*aussen*weich(winkel,1.69,2.12)*glocke((l-.018)/.058)*weich((mitte.z-p.bind.z)/k,.001,.04)
      p.ort.addScaledVector(innen,druck*.007).addScaledVector(seite,s*druck*.003).addScaledVector(n,-druck*.006)
    }
    // Die Patellasehne läuft bei starker Beugung über die Rolle
    // und stützt das Polster an der Spitze der Kniescheibe.
    if(winkel>2.005){
      const tief=weich(winkel,2.005,2.38)
      const spitze=.032
      const rand=glocke((l-spitze)/(.063))*glocke(z/(.038))*weich((p.bind.z-mitte.z)/k,.013,.043)
      const weg=k*tief*rand*(k<1?.013:.009)
      p.ort.addScaledVector(n,weg*.85).addScaledVector(innen,-weg*.67)
    }

  }
}

function faltenbett(punkte,mitte,{zentrum,n,innen,seite,winkel},k,s){
  const aktiv=weich(winkel,1.94,2.24)
  const d=v()
  for(const p of punkte){
    p.faltendruck=0
    if(!aktiv)continue
    const l=(mitte.y-p.bind.y)/k,h=(mitte.z-p.bind.z)/k
    const r=Math.abs(l)
    if(r>.28)continue
    d.subVectors(p.ort,zentrum).divideScalar(k)
    const x=d.dot(n),y=d.dot(innen),z=d.dot(seite)
    const tief=weich(winkel,2.05,2.46)
    const schutz=weich(h,-.008,.044)
    const rand=weich(Math.abs(z),.031,.076)
    const quer=weich(z*s,.002,.024)*(1-weich(z*s,.041,.067))
    const kopf=k<1?weich(s*z,.005,.022)*(1-weich(s*z,.046,.069)):0
    const bogen=.065+.014*quer-.022*rand+.003*kopf
    const weg=Math.sqrt(bogen**2+1.08*l*l)
    const delta=aktiv*(1-weich(r,.067,.153))*schutz
    const tiefe=y+delta*(weg-y)
    // Eine gemeinsame Druckfläche, auch an der lateralen Wölbung.
    const fib=kopf*(1-weich(tiefe,.088,.173))
    const grenze=-.006-.003*quer-.010*fib-.10*Math.max(0,tiefe-.108)
    const x1=grenze+l*(.092+.18*rand)
    const offen=x+delta*(x1-x)
    const abstand=Math.sign(l)*(offen-grenze)
    const druck=aktiv*weich(r,.016,.047)*(1-weich(r,.216,.28))*weich(y,.030,.076)
    const ziel=offen+Math.sign(l)*druck*positiv(.002-abstand,.007)
    p.ort.addScaledVector(n,k*(ziel-x)).addScaledVector(innen,k*delta*(weg-y))
    p.faltendruck=Math.max(delta,druck*(1-weich(abstand,.005,.029)))
    const vorn=weich(-h,.001,.038)
    const last=tief*vorn*glocke((l+.10)/.080)*glocke(z/.044)
    p.ort.addScaledVector(n,-k*last*(k<1?.006:.015)).addScaledVector(innen,-k*last*(k<1?.002:.005))
    const breit=aktiv*weich(l,.010,.072)*(1-weich(l,.130,.196))*weich(Math.abs(z),.006,.032)
    p.ort.addScaledVector(seite,k*breit*.009*Math.sign(z))
  }
}

// Der Beckenboden wird von beiden Hüftgelenken flankiert. Im breiten
// Stand wirken dort gegenläufige Drehungen. Ein lineares Mischen der
// Positionen zieht die Bauchdecke mit dem gedrehten Oberschenkel durch
// das Becken. Die Schwenkung um den Hüftkopf und die Verdrehung um die
// Schaftachse gehen deshalb in getrennten Zonen in die Beckenlage über.
function hueftkappe(punkte,h,m,zentrum,basis,bein,seitlich,ob,k,bogen,neigung){
  if(!bogen&&!neigung)return
  const achse=m.clone().sub(h).normalize()
  const schwenk=new Quaternion().setFromUnitVectors(achse,ob.clone().applyQuaternion(basis.clone().invert()))
  const dreh=schwenk.clone().invert().multiply(basis.clone().invert()).multiply(bein).normalize()
  if(dreh.w<0)dreh.set(-dreh.x,-dreh.y,-dreh.z,-dreh.w)
  const a=new Quaternion(),p0=v()
  for(const p of punkte){
    const l=(h.y-p.bind.y)/k
    const band=(1-weich(l,.166,.264))*weich(l,-.117,-.061)
    if(!band)continue
    const x=Math.abs(p.bind.x)/k,z=(p.bind.z-h.z)/k
    const mitte=1-weich(x,.014,.105)
    const vorn=weich(z,.0,.088)
    const w=weich(l,-.074+.093*mitte,.121+.128*mitte)
    const roll=weich(l,-.033+.109*mitte,.194+.063*mitte)
    a.identity().slerp(dreh,roll)
    p0.copy(p.bind).sub(h).applyQuaternion(a)
    a.identity().slerp(schwenk,w)
    p0.applyQuaternion(a).applyQuaternion(basis).add(zentrum)
    const kontur=weich(x,.125,.169)*glocke((l+.011)/.100)*(1-.53*vorn)
    p0.addScaledVector(seitlich,.0105*k*kontur)
    p.ort.lerp(p0,band*Math.max(bogen,neigung*(1-weich(z,-.036,.068))))
  }
}
// Der große Rollhügel bewegt sich beim Abspreizen und Drehen mit dem
// Femur. Eine Kapsel nähert seinen oberen und unteren
// Anteil in derselben Lokalachse wie das CT-Netz an. Über dem Knochen
// soll Platz für Faszie, Unterhaut und Haut verbleiben. Der Druck wirkt
// über die Kontaktstelle hinaus, sein Volumen wird danach ausgeglichen.
function rollhuegel({punkte,s},bein,klein){
  const {H,ob,femurX}=bein
  const vorn=ob.clone().cross(femurX).multiplyScalar(s)
  const x=klein?.038:.031,z=klein?-.008:-.006
  const mitte=H.clone().addScaledVector(femurX,x).addScaledVector(vorn,z)
  const radius=klein?.031:.0287
  const druck=v(),d=v(),abstand=v(),zentrum=v()
  let gewicht=0,hub=0
  for(const p of punkte){
    p.rollschutz=0
    d.subVectors(p.ort,mitte)
    const y=MathUtils.clamp(d.dot(ob),.014,.042)
    abstand.copy(d).addScaledVector(ob,-y)
    const l=abstand.length()
    if(l>=radius+.006||l<1e-6)continue
    const tiefe=positiv(radius-l,.006)
    const w=tiefe**3
    druck.addScaledVector(abstand,w/l)
    zentrum.addScaledVector(p.ort,w)
    gewicht+=w
    hub=Math.max(hub,tiefe)
  }
  if(!gewicht)return
  zentrum.multiplyScalar(1/gewicht)
  druck.normalize()
  for(const p of punkte){
    const l=p.ort.distanceTo(zentrum)
    if(l>=.125)continue
    const band=(1-weich(l,.012,.124))*glocke(l/.092)
    p.rollschutz=band*weich(hub,.0001,.0065)
    p.ort.addScaledVector(druck,hub*band)
  }
}

function leiste(punkte,flaechen,h,pose,quer,k,spannung,sitz,bogen){
  const {zentrum,n,innen,winkel}=pose
  const flex=weich(winkel,.55,1.84),tief=weich(winkel,1.25,1.91)
  if(!flex)return
  const d=v()
  for(const p of punkte){
    const l=(h.y-p.bind.y)/k-.012
    const vorn=(p.bind.z-h.z)/k
    const vorne=weich(vorn,.002,.078)
    const band=1-weich(Math.abs(l),.185,.285)
    p.vorne=vorne*band*(1-bogen*(1-.83*weich(Math.abs(p.bind.x)/k,.035,.118)*(1-weich(Math.abs(p.bind.x)/k,.138,.195))))
    p.l=l
    p.kontakt=0
    if(!vorne||!band)continue
    d.subVectors(p.ort,zentrum).divideScalar(k)
    const x=d.dot(n)
    // Im Grätschsitz liegen vordere Beckenwand und oberer
    // Oberschenkel auf fast derselben Tangentialebene.
    const druckfeld=bogen*weich(winkel,1.31,1.67)*weich(Math.abs(p.bind.x)/k,.034,.083)*vorne*band
    p.kontakt=druckfeld
    const auflage=flex*p.vorne
    // Der Stoff folgt dem Drehpunkt in einem Bogen. Der tiefste Punkt
    // ist eine kurze gerundete Falte, keine Umstülpung des Bauchnetzes.
    const boden=auflage*glocke(l/.084)
    const gleiten=(sitz?.040:.032-.011*bogen)*boden
    p.ort.addScaledVector(innen,k*gleiten)
    const tangente=sitz?.020:.029-.007*tief+.011*bogen*tief
    p.mitte=MathUtils.lerp(tangente,.018,druckfeld)
    const ziel=p.mitte+l*(.21-.115*tief+.12*bogen*(1-druckfeld))
    p.ort.addScaledVector(n,k*Math.max(auflage,druckfeld)*glocke(l/(.061+.042*druckfeld))*(ziel-x))
  }
  // Unterbauch und Schenkel werden in derselben Lage berechnet. Der
  // Druck fließt an der Hüfte nach außen, am Bein auch nach hinten.
  return verdraengen(punkte,flaechen,p=>{
    const l=p.l,band=1-weich(Math.abs(l),.186,.286)
    if(!band)return
    const s=l>0?1:-1
    d.subVectors(p.ort,zentrum).divideScalar(k)
    const x=d.dot(n)
    const grenze=(p.mitte??0)+s*(.00035+.002*(1-tief))
    const tiefe=k*Math.max(flex*p.vorne,p.kontakt||0)*positiv(s*(grenze-x),.002)*weich(Math.abs(l),.002,.018)
    const druck=n.clone().multiplyScalar(s*tiefe)
    if(sitz)druck.y-=k*p.vorne*weich(l,.022,.116)*glocke((l-.168)/.129)*.020
    const innen=quer.clone().multiplyScalar(-1)
    const a=quer.dot(d)
    const normal=quer.clone().multiplyScalar(a)
    normal.addScaledVector(pose.innen,d.dot(pose.innen)).normalize()
    const flanke=weich(a,-.045,.076)*weich(Math.abs(p.bind.x),.014,.09)
    const last=band*glocke((l-(sitz?.078:.008))/.184)
    const breit=quer.clone().multiplyScalar(flanke*last)
    const seitlich=quer.clone().multiplyScalar(flanke*last*glocke((l-(sitz?.066:0))/.128))
    // Bei breiten Schenkeln liegt ein Teil der Verdrängung medial.
    const frei=(1-weich(a,-.081,-.019))*weich(Math.abs(p.bind.x),.012,.063)
    breit.addScaledVector(innen,.55*frei*last)
    seitlich.addScaledVector(innen,.49*frei*last)
    return {normal,druck,dicke:k*(.011+.006*(1-weich(l,.02,.16))),spannung,breit,seitlich}
  })
}

// Bei gebeugter und abgespreizter Hüfte schiebt sich die Bauchdecke
// auf den oberen Quadrizeps. Nach der tangentialen Hautbewegung lösen
// wir beide Kontaktseiten nochmals getrennt, einschließlich der Faszie
// am seitlichen Rand. Der Ausgleich darf die Falte nicht wieder öffnen.
function hueftfalte(punkte,flaechen,pose,quer,k,spannung,bogen){
  const {zentrum,n,innen,winkel}=pose
  const druck=bogen*weich(winkel,1.31,1.67)
  if(!druck)return
  const d=v()
  // Entlang der Faltenkante steigt die Materialkoordinate stetig an.
  // Auf der gemeinsamen Tangente darf kein Punkt über seinen Nachbarn
  // zurückrollen. Die Schenkel der Falte bleiben frei verschieblich.
  for(const p of punkte){
    const l=p.l
    d.subVectors(p.ort,zentrum).divideScalar(k)
    const x=d.dot(n),y=d.dot(innen)
    const a=weich(Math.abs(p.bind.x)/k,.028,.088)*weich((p.bind.z)/k,.035,.092)
    const feld=weich(y,.047,.085)*druck*a*(1-weich(Math.abs(l),.068,.144))
    if(!feld)continue
    const grenze=.021+.114*l
    p.ort.addScaledVector(n,k*feld*(grenze-x))
  }
  const kontakt=[]
  for(const s of [-1,1]){
    kontakt.push(verdraengen(punkte,flaechen,p=>{
      const l=p.l
      if(s*l<0||s*l>.24)return
      d.subVectors(p.ort,zentrum).divideScalar(k)
      const x=d.dot(n),y=d.dot(innen),z=d.dot(quer)
      const vorne=weich(y,.027,.093)*(1-weich(y,.174,.256))
      const a=weich(Math.abs(p.bind.x)/k,.026,.076)
      const feld=vorne*druck*a
      const rand=.021+s*(.00032+.063*Math.min(.125,Math.abs(l)))
      const tiefe=k*feld*positiv((rand-x)*s,.0018)
      const flanke=weich(z,-.024,.072)*glocke((y-.042)/.127)*glocke((l-.018)/.154)
      const normal=d.clone().addScaledVector(n,-x).normalize()
      const breit=quer.clone().multiplyScalar(flanke)
      const seitlich=breit.clone().multiplyScalar(1-weich(y,.078,.147))
      return {normal,druck:n.clone().multiplyScalar(s*tiefe),dicke:k*(s>0?.011:.017),spannung,breit,seitlich}
    }))
  }
  return kontakt
}
// Auch die Fläche zwischen den Stützpunkten muss über der Naht
// liegen. Dreieck gegen den Grundriss des erhabenen Teils schneiden.
// Auf dem verbleibenden Polygon liegt das Minimum in einer Ecke.
function ueberstand(f,{min,max}){
  let ecken=f.map(p=>p.ort)
  for(const a of ['x','z'])for(const s of [1,-1]){
    const grenze=(s===1?min:max)[a],rest=[]
    let von=ecken[ecken.length-1]
    for(const nach of ecken){
      const innen=s*(nach[a]-grenze)>=0
      if(innen!==(s*(von[a]-grenze)>=0))
        rest.push(von.clone().lerp(nach,(grenze-von[a])/(nach[a]-von[a])))
      if(innen)rest.push(nach)
      von=nach
    }
    if(!rest.length)return 0
    ecken=rest
  }
  return max.y+.000005-Math.min(...ecken.map(p=>p.y))
}

function auflage(punkte,flaechen,sitz,k,seit,spannung){
  const korrektur=new Map()
  const start=punkte.map(p=>p.ort.clone())
  const loesen=melden=>sitzdruck(punkte,flaechen,sitz,k,seit,spannung,korrektur,melden)
  // Nach dem seitlichen Ausweichen die wirksame Auflage prüfen.
  // Nur der endgültige Druckschritt zählt im Schichtprotokoll.
  for(let n=0;n<3;n++){
    loesen(()=>{})
    const plus=new Map()
    for(const f of flaechen){
      if(f.every(p=>p.ort.y>sitz.y+.01))continue
      for(const teil of sitz.erhaben){
        const {min,max}=teil
        if(f.every(p=>p.ort.y>max.y+.000005)||f.every(p=>p.ort.z<min.z)||
          f.every(p=>p.ort.z>max.z)||f.every(p=>p.ort.x<min.x)||f.every(p=>p.ort.x>max.x))continue
        const d=ueberstand(f,teil)
        if(d>0)for(const p of f)plus.set(p,Math.max(plus.get(p)||0,d*1.25+.000015))
      }
    }
    punkte.forEach((p,i)=>p.ort.copy(start[i]))
    if(!plus.size)break
    for(const [p,d] of plus)korrektur.set(p,(korrektur.get(p)||0)+d)
  }
  return loesen()
}

function sitzdruck(punkte,flaechen,sitz,k,seit,spannung,korrektur,melden){
  const normal=v(0,-1,0)
  return verdraengen(punkte,flaechen,p=>{
    const {x,y,z}=p.ort
    const l=(y-sitz.y)/k
    const a=(Math.abs(x)-sitz.x)/k,b=(sitz.z-z)/k
    const kante=1-weich(Math.max(a,b),.003,.049)
    if(!kante||l>.136||z>.787)return
    // Die Haut spannt sich über schmale Steppnähte. Ein ganzer
    // Dreiecksstreifen trägt den Kontakt, auch wenn zwischen zwei
    // Stützpunkten ein nur millimeterbreiter Wulst verläuft.
    let aufbau=0
    for(const {min,max} of sitz.erhaben){
      const d=Math.hypot(Math.max(0,min.x-x,x-max.x),Math.max(0,min.z-z,z-max.z))
      aufbau=Math.max(aufbau,(max.y-sitz.y)*(1-weich(d,.015,.039)))
    }
    const tiefe=positiv((.000033+aufbau+(korrektur.get(p)||0))/k-l,.008)*k*kante
    const druck=v(0,tiefe,0)
    const frei=weich(l,-.006,.026)*(1-weich(l,.078,.135))*weich(Math.abs(x)/k,.019,.103)
    const flanke=frei*kante*weich(Math.abs(x)/k,.06,.162)
    const hinten=frei*kante*weich(z,.435,.584)
    const vorn=frei*kante*(1-weich(z,.262,.438))
    const breit=v(seit*flanke,0,hinten-.37*vorn)
    const seitlich=v(seit*flanke,0,.7*hinten-.71*vorn).multiplyScalar(1-weich(l,.038,.101))
    return {normal,druck,dicke:k*(.012+.011*weich(z,.305,.509)),spannung,breit,seitlich}
  },melden)
}

// Gemeinsame Materialpunkte an den Farbgrenzen. Die innere Lage ist
// an das Skelett gebunden. Nach dem Lösen wird die sichtbare Oberfläche
// mit der vollen lokalen Matrix in die Bindepose zurückgerechnet.
export function koerperform(haut,klein,sitz){
  const {position,normal,skinIndex,skinWeight}=haut.geometry.attributes
  const {bones,boneInverses}=haut.skeleton
  const k=klein?.91:1
  const nr=name=>bones.findIndex(b=>b.name===name)
  const bind=name=>v().setFromMatrixPosition(boneInverses[nr(name)].clone().invert())
  const ort=name=>bones[nr(name)].getWorldPosition(v())
  const regionen=[1,-1].map(s=>{
    const name=typ=>typ+(s===1?'_L':'_R')
    const h=bind(name('upperleg01')),m=bind(name('lowerleg01'))
    return {s,name,h,m,punkte:[],flaechen:[]}
  })
  const gruppen=new Map(),liste=[],punkt=[]
  const H=regionen[0].h,S=bind('upperarm01_L'),K=regionen[0].m
  for(let i=0;i<position.count;i++){
    const b=bones[skinIndex.getX(i)].name
    if(!/^(root|pelvis|spine|upperleg|lowerleg|upperarm|clavicle|shoulder|neck)/.test(b))continue
    const p=v().fromBufferAttribute(position,i)
    if(p.y<.122*k||p.y>S.y+.18*k)continue
    const key=p.toArray().join('/')
    let q=gruppen.get(key)
    if(!q){
      const einfluss=weich(p.y/k,.14,.21)*(1-weich((p.y-S.y)/k,.106,.157))*(1-weich((Math.abs(p.x)-S.x)/k,.063,.133))
      q={ids:[],i,bind:p,flaeche:0,ruhe:v().fromBufferAttribute(normal,i),ort:v(),m:new Matrix4(),n:v(),glatt:v(),nachbarn:new Set(),einfluss}
      gruppen.set(key,q)
      liste.push(q)
      regionen[Number(p.x<0)].punkte.push(q)
    }
    q.ids.push(i)
    punkt[i]=q
  }
  const ix=haut.geometry.index.array,flaechen=[]
  for(let j=0;j<ix.length;j+=3){
    const f=[punkt[ix[j]],punkt[ix[j+1]],punkt[ix[j+2]]]
    if(!f.every(Boolean))continue
    flaechen.push(f)
    const [a,b,c]=f.map(p=>p.bind)
    const flaeche=v().subVectors(b,a).cross(v().subVectors(c,a)).length()
    for(const p of f)p.flaeche+=flaeche
    for(const r of regionen)if(f.every(p=>Number(p.bind.x<0)===Number(r.s<0)))r.flaechen.push(f)
    for(let i=0;i<3;i++)f[i].nachbarn.add(f[(i+1)%3]).add(f[(i+2)%3])
  }
  // In der Bindepose reicht das Ende des Oberarms auf die Höhe der
  // Taille. Es gehört weder zum Hüftkontakt noch zum Volumenausgleich
  // der Glutealregion. Die Schulter behält ihren eigenen Punktbereich.
  for(const r of regionen){
    r.kappe=r.punkte
    const becken=p=>/^(root|pelvis|spine|upperleg|lowerleg)/.test(bones[skinIndex.getX(p.i)].name)
    r.punkte=r.punkte.filter(becken)
    r.flaechen=r.flaechen.filter(f=>f.every(becken))
  }
  const gewebe=new Set(regionen.flatMap(r=>r.punkte))
  const ausgleichen=beinvolumen(flaechen.filter(f=>f.every(p=>gewebe.has(p))),H,K,k)
  const sichern=flaechenhalt(liste,flaechen)
  schichten(haut).binden(liste)
  const hueftband=hautspannung(liste,flaechen,.024*k,({bind:p})=>{
    const t=(H.y-p.y)/k,z=(p.z-H.z)/k
    return (1-weich(Math.abs(t-.034),.149,.292))*(.48+.5*weich(z,-.032,.064))
  },p=>(1-weich((p.z-H.z)/k,.011,.078))*weich(Math.abs(p.x),.02,.08))
  let seitband
  const seitlichSpannen=()=>hautspannung(liste,flaechen,.037*k,({bind:p})=>{
    const t=(H.y-p.y)/k,x=Math.abs(p.x)/k
    return (1-weich(Math.abs(t-.034),.075,.231))*weich(x,.034,.151)
  },p=>weich(Math.abs(p.x)/k,.037,.121))
  const kniekehle=hautspannung(liste,flaechen,.018*k,({bind:p})=>
    .86*(1-weich(Math.abs(K.y-p.y)/k,.071,.172)),p=>weich((p.z-K.z)/k,-.05,-.015))
  const schulter=hautspannung(liste,flaechen,(klein?.019:.020)*k,({bind:p})=>{
    const t=(p.y-S.y)/k,x=Math.abs(p.x)/S.x
    return (1-weich(Math.abs(t+.021),.081,.169))*weich(x,.28,.64)*(1-weich(x,1.15,1.48))
  },p=>weich(Math.abs(p.x)/S.x,.65,1.23))
  return (delta,n,mat,profil,querarm,frontablage,langsitz=false,rueckstuetz=false)=>{
    const erg=[]
    const kniewinkel=Math.max(profil[1].beuge,profil[-1].beuge)
    for(const p of liste){
      const e=p.m.elements
      e.fill(0)
      for(let j=0;j<4;j++){
        const w=skinWeight.getComponent(p.i,j)
        if(w===0)continue
        const a=mat[skinIndex.getComponent(p.i,j)].elements
        for(let l=0;l<16;l++)e[l]+=a[l]*w
      }
      p.ort.fromArray(delta,p.i*3).add(p.bind).applyMatrix4(p.m)
      p.n.setScalar(0)
    }
    const root=bones[nr('root')].matrixWorld
    const rechts=v(1,0,0).transformDirection(root),unten=v(0,-1,0).transformDirection(root)
    const basis=new Quaternion().setFromRotationMatrix(root)
    const spreizung=Math.max(...regionen.map(({name,s})=>ort(name('lowerleg01')).sub(ort(name('upperleg01'))).normalize().dot(rechts)*s))
    const querdrehung=Math.max(...regionen.map(({name})=>{
      const vorn=v(0,0,1).transformDirection(bones[nr(name('upperleg01'))].matrixWorld)
      return Math.abs(vorn.dot(rechts))
    }))
    // Im engen Langsitz wird zuerst die Vorderfläche der Leiste geführt.
    const druckbogen=langsitz&&!klein?Math.max(...regionen.map(({name})=>weich(ort(name('lowerleg01')).sub(ort(name('upperleg01'))).angleTo(unten),1.25,1.52))):0
    const bogen=Math.max(weich(spreizung,.23,.47),weich(querdrehung,.305,.505),druckbogen)
    // Die Haut über der Schambeinfuge bleibt zusammenhängend, auch
    // wenn nur ein Bein stark gebeugt wird. Das breitere Becken
    // benötigt an der Mittellinie beidseits denselben Vorschub.
    // Bei gekreuzten Beinen wird die Haut an der Schambeinfuge
    // auf beiden Seiten vom stärker gebeugten Oberschenkel mitgeführt.
    const kreuzung=klein?0:weich(ort('foot_R').sub(ort('foot_L')).dot(rechts)/k,0,.036)
    const vorschub=kreuzung?kreuzung*Math.max(...regionen.map(({name})=>
      weich(ort(name('lowerleg01')).sub(ort(name('upperleg01'))).angleTo(unten),.93,1.30))):0
    const leistenzug=klein?Math.max(...regionen.map(({name})=>weich(ort(name('lowerleg01')).sub(ort(name('upperleg01'))).angleTo(unten),1.29,1.66))):0
    for(const {s,name,h,m,punkte,flaechen,kappe} of regionen){
      const huefte=ort(name('upperleg01')),knie=ort(name('lowerleg01')),fuss=ort(name('foot'))
      const ob=knie.clone().sub(huefte).normalize(),un=fuss.clone().sub(knie).normalize()
      const seitlich=rechts.clone().multiplyScalar(s)
      const bein=ob.clone().addScaledVector(seitlich,-ob.dot(seitlich)).normalize()
      const last=profil[s].werte
      // Pars descendens zwischen Nacken und äußerem Schlüsselbein.
      // Bei Oberarmhebung schiebt sich das Schulterdach unter den
      // Trapezmuskel. Die Kontur folgt dem Hebewinkel relativ zum Thorax.
      const oben=v(0,1).transformDirection(bones[nr('spine01')].matrixWorld)
      const arm=ort(name('lowerarm01')).sub(ort(name('upperarm01'))).normalize()
      // Bei hängendem Oberarm wandert die Achselfalte mit dem
      // Schultergürtel nach oben. Der rumpfseitig gebundene Anteil
      // bleibt sonst bei hochgezogenen Schultern auf den Rippen liegen.
      const abwaerts=weich(-arm.dot(oben),.72,.92)
      if(abwaerts){
        const ruhe=bind(name('upperarm01')).applyMatrix4(mat[nr('spine01')])
        const hebung=ort(name('upperarm01')).sub(ruhe).dot(oben)
        // Bei nach hinten gerichtetem Oberarm folgt auch der hintere
        // Teil der Falte der Schulter. Die Rippen bleiben ortsfest.
        const rueck=weich(-arm.dot(v(0,0,1).transformDirection(bones[nr('spine01')].matrixWorld)),.11,.24)
        const nah=Math.max(weich(-arm.dot(oben),.94,.968),rueck)
        const zug=abwaerts*(klein?.29:.58)*positiv(hebung-(klein?.015:MathUtils.lerp(.015,.007,nah))*k,.003*k)
        // Druck zwischen der Innenseite des Oberarms und dem
        // Brustkorb. Der Raum verengt sich beim Hochziehen der Schulter.
        const quer=v(s,0,0).transformDirection(bones[nr('spine01')].matrixWorld)
        const eng=positiv(.28-arm.dot(quer)+2*positiv(hebung/k-.012,.003),.04)
        const vorn=v(0,0,1).transformDirection(bones[nr('spine01')].matrixWorld)
        const seitennah=1-weich(Math.abs(arm.dot(vorn)),.15,.30)
        const anheben=weich(hebung/k,.007,.012)
        const druck=k*abwaerts*anheben*seitennah*Math.min(.29,eng)*.085
        if(zug||druck)for(const p of kappe){
          const x=(s*p.bind.x-S.x)/k,y=(p.bind.y-S.y)/k,z=(p.bind.z-S.z)/k
          if(x<-.145||x>.14||y<-.34||y>.13)continue
          const falte=glocke((x+.007)/(klein?.056:.085))*glocke((y+.099)/.078)*glocke((z+.005)/.097)
          p.ort.addScaledVector(oben,zug*falte)
          const seite=2*weich(x,-.013,.035)-1
          const polster=glocke((x-.009)/.068)*glocke((y+.119)/.081)*glocke((z+.007)/.060)
          p.ort.addScaledVector(quer,druck*seite*polster)
        }
      }
      // Bei vorgestrecktem, nach außen gedrehtem Oberarm gleiten
      // die Haut der hinteren Achselfalte und der Rippenbogen aneinander.
      // Die Beugeebene liefert die Drehung auch bei kleinem Beugewinkel.
      {
        const aussen=v(s,0,0).transformDirection(bones[nr('spine01')].matrixWorld)
        const brust=v(0,0,1).transformDirection(bones[nr('spine01')].matrixWorld)
        const pol=profil[s].seite.arm.vorn
        const vorschub=weich(arm.dot(brust),.83,.96)
        const druck=vorschub*weich(pol.dot(oben),.74,.94)*(1-weich(-pol.dot(aussen),.07,.31))
        if(druck)for(const p of kappe){
          const x=(s*p.bind.x-S.x)/k,y=(p.bind.y-S.y)/k,z=(p.bind.z-S.z)/k
          if(x<-.145||x>.14||y<-.29||y>.10||z<-.15||z>.16)continue
          const falte=glocke((x+.005)/.057)*glocke((y+.097)/.055)*glocke((z-.004)/.074)
          const seite=2*weich(x-.38*z,-.027,.013)-1
          p.ort.addScaledVector(aussen,k*.012*druck*falte*seite)
        }
      }
      // Beim Quergriff liegt die vordere Achselfalte zwischen
      // Brustkorb und Oberarm. Das Polster weicht beidseits der
      // Falte in Richtung der gemeinsamen Kontaktnormalen aus.
      if(querarm){
        const seit=v(s,0,0).transformDirection(bones[nr('spine01')].matrixWorld)
        const vorn=v(0,0,1).transformDirection(bones[nr('spine01')].matrixWorld)
        const druck=weich(-arm.dot(seit),.21,.66)*weich(arm.dot(vorn),.35,.67)
        const achse=vorn.clone().addScaledVector(seit,.6).normalize()
        if(druck)for(const p of kappe){
          const x=(s*p.bind.x-S.x)/k,y=(p.bind.y-S.y)/k,z=(p.bind.z-S.z)/k
          if(x<-.145||x>.14||y<-.24||y>.09||z<-.06)continue
          const falte=glocke((x+.005)/.081)*glocke((y+.065)/.074)*glocke((z-.056)/.069)
          const seite=2*weich(x,-.040,.016)-1
          p.ort.addScaledVector(achse,k*.023*druck*falte*(seite+.14))
        }
      }
      // Bei gebeugtem Ellbogen zieht die hintere Achselfalte über die
      // Rippen nach vorn. Den Versatz eines Punkts an der Innenseite
      // des Oberarms zu derselben Stelle auf dem Brustkorb ermitteln.
      const kontraktion=weich(profil[s].seite.arm.beugung,1.18,1.96)
      if(kontraktion){
        const ansatz=bind(name('upperarm01')).add(v(s*.005,-.098,-.030).multiplyScalar(k))
        const verschub=ansatz.clone().applyMatrix4(mat[nr(name('upperarm01'))]).sub(ansatz.applyMatrix4(mat[nr('spine01')]))
        const aussen=v(s,0,0).transformDirection(bones[nr('spine01')].matrixWorld)
        const brust=v(0,0,1).transformDirection(bones[nr('spine01')].matrixWorld)
        // Bei besonders enger Armführung belastet bereits ein
        // kleinerer Vorlauf die hintere Falte.
        const einwaerts=-verschub.dot(aussen)/k
        const andruck=positiv(einwaerts-.040,.003)
        const scherung=kontraktion*weich(einwaerts,.029,.039)*weich(verschub.dot(brust)/k+2.8*andruck,.060,.085)
        if(scherung)for(const p of kappe){
          const x=(s*p.bind.x-S.x)/k,y=(p.bind.y-S.y)/k,z=(p.bind.z-S.z)/k
          if(x<-.145||x>.14||y<-.34||y>.13)continue
          const streifen=glocke(x/.063)*glocke((y+.096)/.057)*glocke((z+.016)/.061)
          // Rippenpolster und Oberarm geben in Gegenrichtung nach.
          const seite=2*weich(x,-.014,.028)-1
          p.ort.addScaledVector(aussen,scherung*k*streifen*(.012*seite+.001))
        }
      }

      // Beim Griff hinter die Hüfte dreht der Oberarm nach innen.
      // Die Haut über dem Ansatz des Deltas folgt dem Schulterdach.
      // Erst zum Ellbogen hin geht sie in die volle Drehung über.
      const zurueck=-arm.dot(v(0,0,1).transformDirection(bones[nr('spine01')].matrixWorld))
      const streckung=weich(zurueck,.124,.296)*weich(-arm.dot(oben),.44,.68)
      // In der Frontablage liegt der Unterarm fast auf dem Oberarm.
      // Bei der Außenrotation folgt der hintere Deltamuskel am
      // Ansatz dem Schulterdach und weiter unten dem Humerus.
      const geladen=frontablage?weich(profil[s].seite.arm.beugung,1.3,1.98)*weich(-arm.dot(oben),.35,.67):0
      // Beim Rückstütz bewegt sich die hintere Achselfalte auch
      // bei weit nach hinten geführtem Oberarm über das Schulterdach.
      const lastHinten=rueckstuetz?weich(zurueck,.56,.88)*weich(-arm.y,.6,.85):0
      if(streckung||geladen||lastHinten){
        const ansatz=bind(name('upperarm01'))
        const achse=bind(name('lowerarm01')).sub(ansatz).normalize()
        const rumpf=new Quaternion().setFromRotationMatrix(mat[nr('spine01')])
        const ausrichtung=new Quaternion().setFromUnitVectors(achse.clone().applyQuaternion(rumpf),arm).multiply(rumpf)
        const ist=new Quaternion().setFromRotationMatrix(mat[nr(name('upperarm01'))])
        const rueckdrehung=ausrichtung.multiply(ist.clone().invert())
        const winkel=2*Math.acos(Math.min(1,Math.abs(rueckdrehung.w)))
        const zug=Math.max(streckung,geladen*.60,lastHinten)*weich(winkel,.38,.97)*(1-weich(winkel,2.7,3.13))
        const aussen=v(s,0,0).transformDirection(bones[nr('spine01')].matrixWorld)
        const drehen=new Quaternion(),offset=v(),plus=v()
        if(zug)for(const p of kappe){
          const x=(s*p.bind.x-S.x)/k,y=(p.bind.y-S.y)/k,z=(p.bind.z-S.z)/k
          if(x<-.20||x>.25||y<-.34||y>.15)continue
          const entfernung=offset.copy(p.bind).sub(ansatz).dot(achse)/k
          const rolle=.64*zug*(1-weich(entfernung,.023,.209))
          if(rolle>0){
            let anteil=0
            for(let j=0;j<4;j++)if(bones[skinIndex.getComponent(p.i,j)].name.startsWith('upperarm'))anteil+=skinWeight.getComponent(p.i,j)
            if(anteil){
              offset.applyQuaternion(ist)
              drehen.identity().slerp(rueckdrehung,rolle)
              plus.copy(offset).applyQuaternion(drehen).sub(offset)
              p.ort.addScaledVector(plus,anteil)
            }
          }
          // Bei Druck in der Achselfalte geben die einander
          // gegenüberliegenden Seiten des Polsters nach.
          const polster=glocke((x-.009)/.08)*glocke((y+.093)/.066)*glocke((z+.007)/.069)
          const seite=2*weich(x,-.018,.027)-1
          p.ort.addScaledVector(aussen,.011*zug*k*seite*polster)
        }
      }
      const hub=weich(arm.dot(oben),.406,.895)
      if(hub)for(const p of kappe){
        const x=Math.abs(p.bind.x)/S.x,y=(p.bind.y-S.y)/k,z=(p.bind.z-S.z)/k
        const mantel=glocke((x-.708)/.289)*glocke((y-.026)/.084)*glocke((z-.021)/.088)
        // Unter dem vorderen Teil des Deltamuskels geht der Zug
        // am Schlüsselbein in den angehobenen Arm über.
        const dach=glocke((x-.886)/.185)*glocke((y+.012)/.059)*glocke((z-.046)/.068)
        p.ort.addScaledVector(oben,k*hub*(mantel*(.015+.01*last.trapez)+dach*.0084))
      }
      const dreh=bones[nr(name('upperleg01'))].getWorldQuaternion(new Quaternion())
      hueftkappe(punkte,h,m,huefte,basis,dreh,seitlich,ob,k,bogen,weich(ob.angleTo(unten),.26,1.35))
      // Bei tiefer Beugung dehnt sich die Haut am vorderen Beckenrand.
      // Die Verschiebung läuft beidseits der Mitte und über die Leiste aus.
      const lastLeiste=Math.max(vorschub,weich(ob.angleTo(unten),1.29,1.66))
      if(klein?leistenzug:lastLeiste){
        const vorn=v(0,0,1).transformDirection(root)
        for(const p of punkte){
          const x=Math.abs(p.bind.x)/k,l=(h.y-p.bind.y)/k,z=(p.bind.z-h.z)/k
          if(x>.09||Math.abs(l-.087)>.14)continue
          const d=k*(klein?leistenzug:lastLeiste)*glocke(x/.048)*glocke((l-.089)/.075)*glocke((z-.026)/.056)
          p.ort.addScaledVector(vorn,d*(klein?.025:.012)).addScaledVector(unten,d*(klein?.012:.006))
        }
      }
      knieform(punkte,m,gelenk(knie,ob,un),k,s)
      const druck=leiste(punkte,flaechen,h,gelenk(huefte,unten,bein),seitlich,k,last.quadrizeps,sitz,bogen)
      erg.push({s,druck})
    }
    hueftband(sitz?1:Math.max(.82*bogen,weich(kniewinkel,.34,1.78)))
    if(bogen)(seitband??=seitlichSpannen())(.91*bogen)
    kniekehle(weich(kniewinkel,.31,1.34))
    for(const r of regionen)rollhuegel(r,profil[r.s].seite.bein,klein)
    for(const {s,m,punkte,name} of regionen){
      const e=ort(name('lowerleg01'))
      const ob=e.clone().sub(ort(name('upperleg01'))).normalize()
      const un=ort(name('foot')).sub(e).normalize()
      faltenbett(punkte,m,gelenk(e,ob,un),k,s)
    }
    ausgleichen(basis,Boolean(sitz))
    for(const [i,{s,name,m,punkte,flaechen}] of regionen.entries()){
      const e=ort(name('lowerleg01'))
      const h=ort(name('upperleg01'))
      const ober=e.clone().sub(h).normalize()
      // Bei geschlossenen Beinen kann die gleiche tiefe Hüftfalte
      // wie im Grätschsitz entstehen. Die Last folgt dem Hüftwinkel.
      const faltenlast=langsitz?Math.max(bogen,weich(ober.angleTo(unten),1.25,1.52)):bogen
      if(faltenlast){
        const seitlich=rechts.clone().multiplyScalar(s)
        const bein=ober.clone().addScaledVector(seitlich,-ober.dot(seitlich)).normalize()
        erg[i].falte=hueftfalte(punkte,flaechen,gelenk(h,unten,bein),seitlich,k,profil[s].werte.quadrizeps,faltenlast)
      }
      const unter=ort(name('foot')).sub(e).normalize()
      for(const p of punkte)p.material=m.y-p.bind.y
      erg[i].kehle=beugedruck(punkte,flaechen,{e,ober,unter,k:k*1.52,last:profil[s].werte.beinbeuger})
    }
    const kontakt=adduktoren(regionen,basis,H,k,profil)
    if(kontakt)erg.adduktoren=kontakt
    schulter(.97)
    sichern()
    if(sitz?.probe){
      // Auf der Bank wird die Sitzhöhe vor dem endgültigen Lösen von
      // Schultern und Griff an der unverdrängten Sitzfläche ermittelt.
      let min=Infinity
      for(const p of gewebe){
        if(Math.abs(p.ort.x)<.150&&p.ort.z<-.30&&p.ort.z>-.68&&p.ort.y>.25)
          min=Math.min(min,p.ort.y)
      }
      return min
    }
    if(sitz)for(const [i,{s,punkte,flaechen}] of regionen.entries()){
      erg[i].bank=auflage(punkte,flaechen,sitz,k,-s,profil[s].werte.gesaess)
    }
    for(const p of liste)p.n.setScalar(0)
    const a=v(),b=v()
    for(const [p,q,r] of flaechen){
      a.subVectors(q.ort,p.ort).cross(b.subVectors(r.ort,p.ort))
      p.n.add(a);q.n.add(a);r.n.add(a)
    }
    for(const p of liste)p.n.normalize()
    for(let j=0;j<3;j++){
      for(const p of liste){
        a.setScalar(0)
        for(const q of p.nachbarn)a.add(q.n)
        p.glatt.copy(p.n).lerp(a.normalize(),.43).normalize()
      }
      for(const p of liste)p.n.copy(p.glatt)
    }
    for(const p of liste){
      if(!p.einfluss)continue
      const m=p.m.invert()
      const d=p.ort.applyMatrix4(m).sub(p.bind)
      const neu=p.n.transformDirection(m)
      for(const i of p.ids){
        a.fromArray(delta,3*i).lerp(d,p.einfluss).toArray(delta,3*i)
        b.fromBufferAttribute(normal,i)
        a.fromArray(n,3*i).add(b).lerp(neu,p.einfluss).normalize().sub(b).toArray(n,3*i)
      }
    }
    return erg
  }
}

// Flächenkontakt der beiden Oberschenkel. Die Trennebene folgt den
// Beinachsen. Beide Seiten tragen zur Lage der Berührung bei und geben
// unter Druck nach. Das Gewebe weicht nach vorn und hinten aus.
function adduktoren(regions,basis,h,k,profil){
  const [links,rechts]=regions
  const seit=v(1,0,0).applyQuaternion(basis)
  const l=profil[1].seite.bein,r=profil[-1].seite.bein
  const unten=l.ob.clone().add(r.ob).normalize()
  seit.addScaledVector(unten,-seit.dot(unten)).normalize()
  const vorn=unten.clone().cross(seit).normalize()
  const d=v()
  const mitte=l.H.clone().lerp(r.H,.5)
  const waehlen=({s,punkte,flaechen})=>{
    const band=[]
    let minimum=Infinity
    for(const p of punkte){
      const t=(h.y-p.bind.y)/k
      if(t<.073||t>.431){p.innenlage=null;continue}
      d.subVectors(p.ort,mitte).divideScalar(k)
      const x=d.dot(seit)
      const y=d.dot(unten),z=d.dot(vorn)
      p.innenlage={x,y,z,t}
      if(s*x<.064&&t>.107&&y>.092){
        minimum=Math.min(minimum,s*x)
        band.push(p.innenlage)
      }
    }
    return {s,band,minimum,flaechen}
  }
  const a=waehlen(links),b=waehlen(rechts)
  if(a.minimum+b.minimum>.003)return
  let sum=0,mx=0,my=0,mz=0,max=-Infinity
  const proben=[]
  function abtasten({s,band},{flaechen}){
    for(const f of flaechen){
      const a=f[0].innenlage,b=f[1].innenlage,c=f[2].innenlage
      if(!a||!b||!c||Math.max(a.x*s,b.x*s,c.x*s)<-.067)continue
      const u=b.y-a.y,w=b.z-a.z,z=c.z-a.z,y=c.y-a.y,det=u*z-w*y
      if(Math.abs(det)<1e-12)continue
      for(const p of band){
        const i=((p.y-a.y)*z-(p.z-a.z)*y)/det
        if(i<0||i>1)continue
        const j=(u*(p.z-a.z)-w*(p.y-a.y))/det
        if(j<0||i+j>1)continue
        const x=a.x+(b.x-a.x)*i+(c.x-a.x)*j
        const druck=(x-p.x)*s
        if(druck<-.003)continue
        const kraft=druck+.003,m=(p.x+x)*.5
        max=Math.max(max,druck)
        proben.push({x:m,y:p.y,z:p.z,kraft})
        sum+=kraft;mx+=kraft*m;my+=kraft*p.y;mz+=kraft*p.z
      }
    }
  }
  abtasten(a,b);abtasten(b,a)
  if(!sum||max<-.0011)return
  mx/=sum;my/=sum;mz/=sum
  let yy=sum*9e-6,zz=yy,yz=0,xy=0,xz=0
  for(const p of proben){
    const x=p.x-mx,y=p.y-my,z=p.z-mz
    yy+=y*y*p.kraft;zz+=z*z*p.kraft;yz+=y*z*p.kraft
    xy+=x*y*p.kraft;xz+=x*z*p.kraft
  }
  const det=yy*zz-yz*yz
  const dy=MathUtils.clamp((xy*zz-xz*yz)/det,-.32,.32)
  const dz=MathUtils.clamp((xz*yy-xy*yz)/det,-.32,.32)
  const druck=regions.map(({s,punkte,flaechen})=>{
    const normal=seit.clone().multiplyScalar(-s)
    return verdraengen(punkte,flaechen,p=>{
      if(!p.innenlage)return
      const {x,y,z,t}=p.innenlage
      const l=z-mz,h=y-my
      const d=(x-mx-h*dy-l*dz)*s
      const anteil=weich(t,.092,.124)*(1-weich(t,.335,.415))*(1-weich(d,.043,.125))
      if(!anteil)return
      const last=anteil*weich(max,-.0011,-.00015)
      const weg=last*positiv(.000033-d,.0012)*k
      const seitlich=vorn.clone().multiplyScalar(Math.tanh(l/.030)*anteil*weich(d,.003,.031)*glocke(h/.107))
      const breit=seitlich.clone().multiplyScalar(.82)
      return {normal,druck:seit.clone().multiplyScalar(s*weg),spannung:profil[s].werte.adduktoren,
        dicke:k*.014,breit,seitlich}
    })
  })
  return {druck,tiefe:max*k}
}
