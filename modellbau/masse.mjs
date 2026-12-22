import {MathUtils,Vector3} from 'three'
const v=()=>new Vector3()
const {smoothstep:weich,clamp}=MathUtils

// Ein Schnitt in der Welt hält beim Beugen nicht dasselbe Stück Haut
// fest. Wir schneiden deshalb einmal in der Bindepose. Jede Kante
// behält ihren Materialparameter. Auch die Punkte auf den Deckflächen
// folgen ihren Ausgangsdreiecken. Der obere Abschluss am Becken hat
// einen Rand, der untere zwei voneinander getrennte Schenkelränder.
function abschnitt(flaechen,material,oben,unten,seite,nummer){
  const punkte=new Set(),schnitt=[],deckel=new Map(),mantel=[]
  const gewichte=new Map()
  function ecke(p){
    punkte.add(p)
    const w=material.get(p).einfluss[nummer]||0
    gewichte.set(p,w)
    return p
  }
  function teilen(l,z,plus){
    const neu=[]
    for(let i=0;i<l.length;i++){
      const a=l[i],b=l[(i+1)%l.length]
      const x=(a.z-z)*plus>=0,y=(b.z-z)*plus>=0
      if(x)neu.push(a)
      if(x===y)continue
      const t=(z-a.z)/(b.z-a.z)
      const p={z,t,a,b,ort:v(),weg:v(),x:MathUtils.lerp(a.x,b.x,t)}
      neu.push(p)
      schnitt.push(p)
    }
    return neu
  }
  const ecken=new Map()
  function punkt(p){
    if(!ecken.has(p)){
      const {z}=material.get(p)
      ecken.set(p,{z,x:p.bind.x,ort:ecke(p).ort,weg:v()})
    }
    return ecken.get(p)
  }
  for(const f of flaechen){
    if(seite&&f[0].bind.x*seite<=0)continue
    const a=material.get(f[0]).z,b=material.get(f[1]).z,c=material.get(f[2]).z
    if(Math.max(a,b,c)<oben||Math.min(a,b,c)>unten)continue
    const l=teilen(teilen(f.map(punkt),oben,1),unten,-1)
    if(l.length<3)continue
    for(let j=2;j<l.length;j++)mantel.push([l[0],l[j-1],l[j]])
    for(let j=0;j<l.length;j++){
      const x=l[j],y=l[(j+1)%l.length]
      if(x.z!==y.z||x.z!==oben&&x.z!==unten)continue
      const key=x.z+'_'+(x.z<0?0:Math.sign(x.x))
      if(!deckel.has(key))deckel.set(key,{ort:v(),weg:v(),punkte:[]})
      const mitte=deckel.get(key)
      mitte.punkte.push(x)
      mantel.push([mitte,y,x])
    }
  }
  const u=v(),w=v(),n=v(),summe=v(),richtung=v()
  const bezug=deckel.values().next().value.ort
  let steigung=0
  function volumen(messen=false){
    for(const z of schnitt){
      z.ort.copy(z.a.ort).lerp(z.b.ort,z.t)
      z.weg.copy(z.a.weg).lerp(z.b.weg,z.t)
    }
    for(const d of deckel.values()){
      d.ort.setScalar(0)
      d.weg.setScalar(0)
      for(const p of d.punkte){d.ort.add(p.ort);d.weg.add(p.weg)}
      d.ort.multiplyScalar(1/d.punkte.length)
      d.weg.multiplyScalar(1/d.punkte.length)
    }
    let inhalt=0
    steigung=0
    summe.setScalar(0)
    for(const [a,b,c] of mantel){
      n.crossVectors(u.subVectors(b.ort,a.ort),w.subVectors(c.ort,a.ort))
      if(messen)summe.add(n)
      inhalt+=n.dot(u.subVectors(a.ort,bezug))
      // Ableitung des eingeschlossenen Volumens bei Bewegung in
      // Richtung des Druckausgleichs, einschließlich beider Deckel.
      steigung+=n.dot(richtung.addVectors(a.weg,b.weg).add(c.weg))
    }
    if(messen&&summe.length()>1e-8)throw Error('Offener Materialabschnitt '+nummer)
    return inhalt/6
  }
  for(const p of punkte)p.ort.copy(p.bind)
  const ziel=volumen(true)
  if(!(ziel>1e-5))throw Error('Leerer Materialabschnitt '+nummer)
  const aktiv=[]
  for(const [p,faktor] of gewichte)if(faktor)aktiv.push([p,ecken.get(p),faktor])
  function vorbereiten(){
    for(const [p,a,w] of aktiv)a.weg.copy(p.n).multiplyScalar(w)
  }
  let weg=0
  function berechne(){
    const diff=ziel-volumen()
    weg=steigung>1e-7?clamp(6*diff/steigung,-.009,.009):0
    return Math.abs(diff)/ziel
  }
  return {vorbereiten,berechne,get weg(){return weg}}
}

// Nicht jedes Stück einer verformten Hülle hat dieselbe Länge wie
// im Stand. Die Druckantwort verläuft deshalb über breite Gewebezonen
// mit überlappenden Übergängen. Eine Materialgrenze ist kein Gelenk.
export function beinvolumen(flaechen,h,k,skala){
  const laenge=h.y-k.y
  const material=new Map()
  const punkte=[]
  for(const f of flaechen)for(const p of f){
    if(material.has(p))continue
    const z=(h.y-p.bind.y)/laenge
    const x=Math.abs(p.bind.x)/skala,t=(p.bind.z-h.z)/skala
    const ende=(1-weich(z,1.52,1.70))*weich(z,-.38,-.16)
    const bein=weich(z,.145,.49),knie=weich(z,.64,.965),wade=weich(z,1.05,1.41)
    const seite=p.bind.x>0?0:3
    const einfluss=[]
    // Druck hinter dem Darmbein und über der seitlichen Gesäßmuskulatur
    // aufnehmen. Die Leistenfalte und die Kniekehle bleiben ausgespart.
    const frei=1-weich(t,.005,.111)
    einfluss[0]=ende*(1-bein)*frei
    einfluss[1+seite]=ende*bein*(1-knie)*weich(x,.023,.083)
    einfluss[2+seite]=ende*knie*(1-wade)*(.27+.73*weich(Math.abs(x-.155),.005,.046))
    einfluss[3+seite]=ende*wade*(1-weich(t,.003,.073))
    material.set(p,{z,einfluss})
    if(ende)punkte.push({p,einfluss,seite,bein:weich(z,.175,.42),huefte:new Vector3(clamp(p.bind.x/(skala*.185),-1,1),0,-weich(-t,.0,.114))})
  }
  const teile=[abschnitt(flaechen,material,-.38,.35,0,0)]
  for(const s of [1,-1])for(const [a,b] of [[.35,.81],[.81,1.22],[1.22,1.7]]){
    teile.push(abschnitt(flaechen,material,a,b,s,teile.length))
  }
  const u=v(),w=v()
  return (basis,gestuetzt)=>{
    for(const {p} of punkte)p.n.setScalar(0)
    for(const [p,q,r] of flaechen){
      u.subVectors(q.ort,p.ort).cross(w.subVectors(r.ort,p.ort))
      p.n.add(u);q.n.add(u);r.n.add(u)
    }
    for(const {p} of punkte)p.n.normalize()
    for(let j=0;j<3;j++){
      for(const {p} of punkte){
        u.setScalar(0)
        for(const q of p.nachbarn)u.add(q.n)
        p.glatt.copy(p.n).lerp(u.normalize(),.70).normalize()
      }
      for(const {p} of punkte)p.n.copy(p.glatt)
    }
    for(const {p,huefte,bein} of punkte)if(bein<1){
      // Auf der Bank begrenzt die Stützfläche die freie Ausdehnung
      // am Becken. Die Druckverteilung im Sitz folgt in auflage().
      if(gestuetzt)p.n.lerp(u.setScalar(0),1-bein)
      else p.n.lerp(u.copy(huefte).applyQuaternion(basis),1-bein)
    }
    // Das Gewebe über dem Rollhügel kann nicht gegen den
    // Knochendruck zurückgeschoben werden. Die lokale Nachgiebigkeit
    // gilt auch für die Volumenableitung in vorbereiten().
    for(const {p} of punkte)if(p.rollschutz)p.n.multiplyScalar(1-.94*p.rollschutz)
    for(const {p} of punkte)if(p.faltendruck)p.n.multiplyScalar(1-p.faltendruck)
    for(const teil of teile)teil.vorbereiten()
    for(let j=0;j<6;j++){
      let fehler=0
      for(const teil of teile)fehler=Math.max(fehler,teil.berechne())
      if(fehler<.00075)break
      for(const {p,einfluss:e,seite:s} of punkte){
        const l=e[0]*teile[0].weg+e[s+1]*teile[s+1].weg+e[s+2]*teile[s+2].weg+e[s+3]*teile[s+3].weg
        p.ort.addScaledVector(p.n,l*.89)
      }
    }
  }
}
