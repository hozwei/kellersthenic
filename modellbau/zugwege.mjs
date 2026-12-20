import {Vector3,MathUtils} from 'three'
import {weglaenge} from './bahnen.mjs'
import {spannung} from './gewebe.mjs'
import {bewegungsapparat} from './achsen.mjs'

const v=(...a)=>new Vector3(...a),weich=MathUtils.smoothstep
const einheit=x=>MathUtils.clamp(x,0,1)
const lastdaten=new WeakMap()
export function vorgabe(haut,last){lastdaten.set(haut,last)}
export function seilzuglast(u){
  return {zug:.38+.62*Math.sin(u*2.15),griff:.69+.26*u,beugen:.08}
}
function ansteuerung(haut){
  const stuetzen=haut.userData.hub
  if(stuetzen){
    const u=stuetzen.reduce((s,t,i)=>s+t*haut.morphTargetInfluences[i],0)
    return seilzuglast(u)
  }
  return lastdaten.get(haut)||{}
}

// Repräsentative Faserzüge mit anatomischen Führungen. Jeder Weg hat
// einen proximalen und einen distalen Ansatz in bewegten Knochenräumen.
// Die Strecken folgen den Gelenken auch in unbelasteten Stellungen.
// Endpunkte und Umlenkradien sind Modellmaße in Millimetern.
export function zugwege(d,j){
  const {s,name,arm:a,bein:b,punkt}=d.seiten[j],k=d.k
  const p=(o,u,x,r,y,t,z)=>o.clone().addScaledVector(u,k*x*.001).addScaledVector(r,k*y*.001).addScaledVector(t,k*z*.001)
  const lokal=(o,q,x,y,z)=>v(s*x,y,z).multiplyScalar(k*.001).applyQuaternion(q).add(o)
  const wirbel=(n,x,y,z)=>lokal(d.ort(n),d.dreh(n),x,y,z)
  const blatt=(x,y,z)=>lokal(a.S,d.dreh(name('shoulder01')),x,y,z)
  const arm=(t,x,z)=>p(a.S.clone().lerp(a.E,t),a.lateral,x,a.vorn,z,a.oa,0)
  const elle=(x,y,z)=>p(a.E,a.lateral,x,a.ua,y,a.bauch,z)
  const unter=(t,x,z)=>p(a.E.clone().lerp(a.W,t),a.lateral,x,a.bauch,z,a.ua,0)
  const oberschenkel=(t,x,z)=>p(b.H.clone().lerp(b.K,t),b.femurX,x,b.obVorn,z,b.ob,0)
  const wade=(t,x,z)=>p(b.K.clone().lerp(b.F,t),b.aussen,x,b.unVorn,z,b.un,0)
  const becken=(x,y,z)=>lokal(b.H,d.dreh('root'),x,y,z)
  const fuss=(x,y,z)=>lokal(b.F,b.fuss,x,y,z)
  const hand=(x,y,z)=>p(a.W,a.handX,x,a.handY,y,a.handZ,z)
  const ansatz={},bogen={}
  function eintrag(id,anteil,...punkte){
    ansatz[id]={punkte,anteil,laenge:weglaenge(punkte)}
    bogen[id]=punkte
  }

  // Bizepssehne zur Tuberositas radii. Der distale Ansatz dreht mit
  // der Speiche um die Elle, der Trizeps setzt am Olekranon an.
  const schaft=a.ende.clone().sub(a.kopf).normalize()
  const radial=a.radial.clone().addScaledVector(schaft,-schaft.dot(a.radial)).normalize()
  const vorn=schaft.clone().cross(radial).multiplyScalar(s)
  const speiche=(x,y,z)=>p(a.kopf,radial,x,schaft,y,vorn,z)
  const tuberositas=speiche(-8.7,22,3.8)
  const beuge=weich(a.beugung,.18,2.38)
  const rille=arm(.11,-1,20)
  const drehpunkt=elle(5,15,12)
  const ursprung=blatt(-13,10,6)
  const gelenkrand=ursprung.clone().sub(a.S).normalize().add(rille.clone().sub(a.S).normalize())
    .addScaledVector(a.vorn,.63).setLength(.021*k).add(a.S)
  const untereSehne=arm(.821-.047*beuge,3,22+3*beuge)
  // Die freie Sehne richtet sich beim Beugen zwischen Muskelbauch
  // und Speiche aus. Eine starre Führung an der Ellenbeuge ergäbe
  // in tiefer Flexion eine Schleife mit künstlich verlängertem Weg.
  const frei=weich(a.beugung,.39,1.505)
  const leitpunkt=arm(.976,6,20).lerp(drehpunkt,.35+.35*beuge)
  // Tangente und anschließende Schraubenlinie zur ulnaren Seite
  // des Radius. Im abgewickelten Zylindermantel ist der kürzeste
  // Weg eine Gerade. Die Sehne behält bei Pronation ihre Wickelrichtung.
  function wickeln(von){
    const rel=von.clone().sub(a.kopf).multiplyScalar(1000/k)
    const x=rel.dot(radial)+1,y=rel.dot(schaft),z=rel.dot(vorn)
    const radius=Math.hypot(7.7,3.8),r=Math.hypot(x,z)
    const ziel=Math.atan2(3.8,-7.7)
    const phi=Math.atan2(z,x)
    const bogen=Math.acos(Math.min(1,radius/(r||1)))
    const alpha=phi+bogen
    const l1=Math.sqrt(Math.max(0,r*r-radius*radius))
    const l2=radius*(ziel-alpha)
    return t=>{
      if(l2<=0)return von.clone().lerp(tuberositas,t)
      const weg=t*(l1+l2)
      const winkel=alpha+Math.max(0,weg-l1)/radius
      const u=Math.min(1,weg/(l1||1))
      const lang=MathUtils.lerp(y,22,t)
      const stuetze=radius+1.6*(1-weich(lang,2,13))
      return speiche(MathUtils.lerp(x,stuetze*Math.cos(winkel),u)-1,
        lang,MathUtils.lerp(z,stuetze*Math.sin(winkel),u))
    }
  }
  const kontakt=leitpunkt.lerp(wickeln(untereSehne)(.38),frei)
  const kurve=wickeln(kontakt)
  const auslauf=[kontakt,...[.2,.4,.6,.8].map(kurve),tuberositas]
  eintrag('bizeps',.29,ursprung,gelenkrand,rille,arm(.46-.053*beuge,4,27+5*beuge),
    untereSehne,...auslauf)
  eintrag('bizeps_kurz',.235,blatt(-23,-2,15),arm(.25,-10,21),arm(.51-.04*beuge,-9,27+5*beuge),
    untereSehne,...auslauf)
  eintrag('brachialis',.19,arm(.38,2,9),arm(.695,-1,15),arm(.93,-4,14),elle(-6,28,8))
  const olekranon=elle(-6.9,-9.6,-22.3)
  const hinten=a.vorn.clone().add(a.bauch).normalize().multiplyScalar(-.0253*k).add(a.E).addScaledVector(a.lateral,-.0069*k)
  eintrag('trizeps',.22,blatt(-19,-18,-5),arm(.22,-10,-20),arm(.55,-5,-26),
    arm(.88,-5.7,-21.5),hinten,olekranon)
  eintrag('oberarmspeiche',.32,arm(.77,17,5),elle(23,3,8),unter(.254,29,12),
    a.ende.clone().addScaledVector(a.radial,k*.0106))
  eintrag('unterarmbeuger',.44,arm(.988,-24,0),unter(.19,-9,23),unter(.53,-4,19),
    hand(0,0,11),hand(0,59,12))
  eintrag('unterarmstrecker',.42,arm(.992,22,-4),unter(.215,16,-18),unter(.56,7,-17),
    hand(1,0,-12),hand(0,62,-10))

  // Schulterdach, Brustkorb und Rücken. Die Deltoidfasern haben
  // getrennte Ursprünge und eine gemeinsame Rauigkeit am Humerus.
  const delta=arm(.467,13,2)
  const ac=punkt('shoulder01'),sc=punkt('clavicle')
  const kante=blatt(7,15,-5),sk=blatt(-83,-75,-48)
  eintrag('schulter_vorn',.14,sc.clone().lerp(ac,.76),blatt(4,8,21),arm(.19,19,24),delta)
  eintrag('schulter_mitte',.12,ac,kante,arm(.12,33,1),arm(.26,29,1),delta)
  eintrag('schulter_hinten',.15,blatt(-76,1,-33),blatt(-3,4,-28),arm(.212,24,-22),delta)
  eintrag('rotatoren',.17,blatt(-82,-35,-42),blatt(-35,-18,-31),arm(.09,3,-18))
  // Der Supraspinatus verläuft über dem Gelenkkopf unter dem
  // Schulterdach zum Tuberculum majus. Den Durchtritt und den
  // Ansatz in getrennten Bezugssystemen mitführen.
  const dach=blatt(-13,15.8,-5.7),hoecker=arm(.001,17,1.3)
  const kamm=blatt(2,18.3,-1.7)
  const scheitel=kamm.lerp(hoecker,.235)
  scheitel.sub(a.S).setLength(.0189*k).add(a.S)
  eintrag('supraspinatus',.192,blatt(-91,7,d.klein?-27:-39),blatt(-64,13,d.klein?-21:-30),
    blatt(-41,15,d.klein?-13:-17),blatt(-24,16,-9),dach,scheitel,hoecker)
  eintrag('brust',.185,wirbel('spine01',10,-46,128),wirbel('spine01',86,-32,102),
    blatt(-30,-36,38),arm(.218,-4,14))
  eintrag('saegemuskel',.10,wirbel('spine02',78,24,94),wirbel('spine02',115,48,38),sk)
  eintrag('latissimus',.22,becken(-61,118,-39),wirbel('spine03',82,6,-60),
    wirbel('spine02',125,70,-17),blatt(-32,-58,-19),arm(.177,-10,5))
  eintrag('trapez',.12,wirbel('neck03',3,20,-42),wirbel('neck01',36,-9,-30),ac)
  eintrag('hals',.165,wirbel('head',49,-6,-12),wirbel('neck02',38,-12,24),sc)
  eintrag('rueckenstrecker',.14,becken(-77,96,-53),
    ...['spine04','spine03','spine02','spine01'].map(n=>wirbel(n,27,0,-46)),wirbel('neck01',16,-18,-31))
  eintrag('bauch',.18,becken(-84,-23,76),wirbel('spine04',33,0,96),wirbel('spine03',32,0,103),
    wirbel('spine02',30,20,123))
  eintrag('bauch_seite',.16,becken(-19,85,67),wirbel('spine03',109,-34,62),wirbel('spine02',100,70,44))

  // Zweigelenkige Bahnen überspannen Hüfte und Knie bzw. Knie und
  // Sprunggelenk. Die Patellasehne hat eine eigene Zwangsbedingung.
  const pat=p(b.patella,b.gleiten,-15,b.knieschild,4,b.aussen,0)
  const rolle=oberschenkel(.946,1,39)
  eintrag('quadrizeps',.23,becken(6,54,35),oberschenkel(.21,6,48),oberschenkel(.56,1,55),
    oberschenkel(.839,0,41),rolle,pat)
  eintrag('vasti',.17,oberschenkel(.13,24,10),oberschenkel(.48,35,27),oberschenkel(.846,25,26),pat)
  eintrag('beinbeuger',.255,becken(-54,-31,-28),oberschenkel(.24,2,-51),
    oberschenkel(.57,12,-53),oberschenkel(.889,26,-29),oberschenkel(.988,32,-21),wade(.097,41,-16))
  eintrag('adduktoren',.18,becken(-87,-22,27),oberschenkel(.27,-47,0),oberschenkel(.69,-16,6))
  eintrag('abduktoren',.138,becken(-14,117,-13),becken(22,56,-23),oberschenkel(.069,42,-7))
  eintrag('gesaess',.185,becken(-82,78,-44),becken(-46,12,-76),oberschenkel(.09,22,-49),oberschenkel(.24,30,-15))
  // Die kurzen Außenrotatoren des Hüftgelenks teilen sich zum
  // Teil eine Sehne. Die proximalen Führungen sitzen am Becken.
  // Die distalen Führungen drehen sich mit dem großen Rollhügel.
  const klein=d.klein
  const trochanter=(x,y,z)=>p(b.H,b.femurX,x+(klein?7:0),b.ob,y,b.obVorn,z-(klein?4:0))
  const innen=klein?-6:0
  const gemeinsam=trochanter(26,9,-21)
  const mitte=trochanter(8,10,-33)
  const sitzbein=becken(-49,-14,-44+innen)
  eintrag('piriformis',.19,becken(-83,46,klein?-39:-14),becken(-56,32,klein?-44:-30),
    becken(-24,17,-42),trochanter(9,-1,-31),trochanter(31,-4,-12))
  eintrag('gemellus_oben',.24,becken(-56,1,klein?-44:-29),
    becken(-24,-3,-44+innen),trochanter(8,4,-33),gemeinsam)
  eintrag('gemellus_unten',.24,becken(-43,-32,-44+innen),
    becken(-18,-24,-53+innen),trochanter(8,16,-32),gemeinsam)
  eintrag('obturator_innen',.30,becken(-77,-8,2+innen),sitzbein,
    becken(-20,-12,-50+innen),mitte,gemeinsam)
  eintrag('obturator_aussen',.17,becken(-85,-43,26+innen),becken(-54,-50,-1+innen),
    becken(-24,-53,-24+innen),trochanter(6,37,-24),trochanter(23,18,-20))
  eintrag('quadratus',.15,becken(-45,-48,-40+innen),
    becken(-18,-44,-47+innen),trochanter(10,48,-34),trochanter(30,39,-24))
  const achilles=fuss(-1,-30,-41)
  eintrag('waden',.39,oberschenkel(.94,-23,-17),wade(.106,-15,-31),wade(.365,-7,-43),
    wade(.726,-2,-27),achilles)
  eintrag('soleus',.34,wade(.16,21,-11),wade(.459,6,-26),wade(.73,-2,-26),achilles)
  eintrag('schienbein',.42,wade(.137,26,13),wade(.38,19,23),wade(.942,1,24),fuss(-24,-31,68))
  return {ansatz,bogen}
}

// Sehne und Muskelbauch als Reihenschaltung. Die Werte der Aktivierung
// sind didaktische Vorgaben und keine aus dem Bild geschätzten Kräfte.
// Für längere, kürzere und isometrisch aktive Fasern gilt derselbe
// Zusammenhang zwischen Weg, Querschnitt und annähernd konstantem Volumen.
export function faserzuege(haut){
  const posen=bewegungsapparat(haut),start=posen(true)
  const ruhe=[zugwege(start,0),zugwege(start,1)]
  return (pose=posen(),last=ansteuerung(haut))=>{
    const profil={}
    for(const [j,{s,seite,arm,bein}] of pose.seiten.entries()){
      const eingabe={...last,...last[seite]}
      const beuge=bein.winkel
      const werte={...spannung({...eingabe,seite:s,arm:arm.beugung,knie:beuge,heben:arm.heben}),...eingabe.gruppen}
      const {ansatz,bogen}=zugwege(pose,j)
      for(const [id,p] of Object.entries(ansatz)){
        const feld=({soleus:'waden',supraspinatus:'rotatoren',vasti:'quadrizeps',bizeps_kurz:'bizeps',piriformis:'gesaess',
          quadratus:'gesaess',gemellus_oben:'abduktoren',gemellus_unten:'abduktoren',
          obturator_innen:'abduktoren',obturator_aussen:'abduktoren'})[id]||id
        const l=ruhe[j].ansatz[id].laenge
        const aktiv=einheit(werte[feld]||0)
        const dehnung=p.laenge/l-1
        const elastisch=.029*aktiv+.014*weich(dehnung,.085,.29)
        const faktor=(p.laenge/l-p.anteil*(1+elastisch))/(1-p.anteil)
        const faser=1+.38*Math.tanh((faktor-1)/.38)
        Object.assign(p,{aktiv,ruhe:l,dehnung,faser,sehne:l*p.anteil*(1+elastisch),
          radius:1/Math.sqrt(faser),umfang:1+.105*aktiv,schub:1-.095*aktiv})
      }
      profil[s]={werte,beuge,drehung:eingabe.drehung||0,ansatz,bogen,seite:pose.seiten[j]}
    }
    return profil
  }
}
