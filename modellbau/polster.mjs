import {Vector3,MathUtils} from 'three'

const v=(...a)=>new Vector3(...a),weich=MathUtils.smoothstep
const kleinsteDistanz=.000012 // Rundung der als float32 gespeicherten Oberflächen

// Volumen, das ein bewegtes Dreieck durchstreicht. Über die Zeit sind die
// Eckgeschwindigkeiten konstant, das vektorielle Flächenmaß ist quadratisch.
// Simpson integriert es hier exakt, auch bei nicht parallelen Endflächen.
// Damit brauchen wir keine erfundene Abschlussfläche an einer Gelenkgrenze.
function transport(flaechen){
  let summe=0
  const u=v(),w=v(),du=v(),dw=v(),n=v(),d=v(),tmp=v()
  for(const [a,b,c] of flaechen){
    if(!a.bewegt&&!b.bewegt&&!c.bewegt)continue
    u.subVectors(b.von,a.von); w.subVectors(c.von,a.von)
    du.subVectors(b.weg,a.weg); dw.subVectors(c.weg,a.weg)
    d.copy(a.weg).add(b.weg).add(c.weg)
    n.crossVectors(u,w)
    u.addScaledVector(du,.5);w.addScaledVector(dw,.5)
    n.addScaledVector(tmp.crossVectors(u,w),4)
    u.addScaledVector(du,.5);w.addScaledVector(dw,.5)
    n.add(tmp.crossVectors(u,w))
    summe+=d.dot(n)
  }
  return summe/36
}

// Unterhaut und darunterliegende Muskulatur als zwei gekoppelte Schichten.
// Die örtlichen Schichtdicken und die relative Nachgiebigkeit sind Modellwerte.
// Der Druck ist eine geometrische Zwangsbedingung, keine Angabe in Pascal.
export function verdraengen(punkte,flaechen,feld,protokoll){
  const aktiv=[]
  for(const p of punkte){
    const f=feld(p)
    p.von=p.ort
    p.weg??=v()
    p.weg.setScalar(0)
    p.bewegt=!!f
    if(!f)continue
    const {dicke:d0,normal,druck,spannung}=f
    const schicht=p.schicht?.werte[p.i]
    // Die Auflage der Hand ist separat an Ballen und Fingergliedern
    // geformt. Für die übrigen Regionen die Dicke auch am Materialpunkt
    // auswerten. Mit steigender Kompression übernimmt der Kern mehr Weg.
    const lokal=schicht&&!schicht.ruhe
    const dicke=lokal?MathUtils.lerp(d0,schicht.dicke,.21):d0
    f.tiefe=druck.length()
    const weichheit=dicke/(dicke+.009/(1+spannung))
    const t=weichheit*f.tiefe/(.62*dicke)
    const anteil=lokal&&t>1e-6?weichheit*Math.tanh(t)/t:
      Math.min(.62*dicke/(f.tiefe+1e-10),weichheit)
    f.innen=p.ort.clone().addScaledVector(normal,-dicke)
    f.kern=druck.clone().multiplyScalar(1-anteil)
    p.feld=f
    aktiv.push(p)
  }
  if(!aktiv.some(p=>p.feld.druck.lengthSq()>1e-17))return
  const rand=flaechen.filter(([a,b,c])=>a.bewegt||b.bewegt||c.bewegt)
  const loesen=(basis,weg,richtung)=>{
    for(const p of aktiv)p.von=basis(p.feld,p)
    function volumen(s){
      for(const p of aktiv)p.weg.copy(weg(p.feld)).addScaledVector(richtung(p.feld),s)
      return transport(rand)
    }
    const verlust=-volumen(0)
    let rest=-verlust,ausgleich=0
    for(let i=0;i<5&&Math.abs(rest)>1e-12;i++){
      const ableitung=(volumen(ausgleich+.0001)-rest)/.0001
      if(Math.abs(ableitung)<1e-10)break
      ausgleich=MathUtils.clamp(ausgleich-rest/ableitung,-.018,.035)
      rest=volumen(ausgleich)
    }
    return {verlust,ausgleich,rest}
  }
  // Erst den tragenden Körper der Muskulatur verbreitern, danach den
  // Materialtransport der weicheren Auflage relativ zur Unterlage lösen.
  const muskel=loesen(f=>f.innen,f=>f.kern,f=>f.breit)
  for(const p of aktiv){
    const f=p.feld
    f.druck.addScaledVector(f.breit,muskel.ausgleich)
  }
  const gesamt=loesen((f,p)=>p.ort,f=>f.druck,f=>f.seitlich)
  const seite=v()
  for(const p of aktiv){
    const aufnehmen=protokoll??p.schicht?.eintragen
    if(aufnehmen){
      const f=p.feld
      seite.copy(f.breit).multiplyScalar(muskel.ausgleich).addScaledVector(f.seitlich,gesamt.ausgleich)
      aufnehmen(p,f.kern.length(),f.tiefe,seite.length(),f.seitlich.length()*gesamt.ausgleich)
    }
    p.ort.add(p.weg)
    p.feld=undefined
  }
  return {muskel,gesamt,punkte:aktiv.length}
}

// Beugeseiten in der vom Gelenk aufgespannten Ebene abtasten. Je Zelle
// zählen nur die zwei einander zugewandten Grenzflächen. Die Unterteilung
// folgt dem Material der Bindepose, nicht der zufälligen Lage nach dem Beugen.
function gegendruck(flaechen,skala){
  const gitter=new Map(),d=.0035*skala
  for(const [a,b,c] of flaechen){
    const s=a.seite
    if(!s||b.seite!==s||c.seite!==s)continue
    const y0=Math.ceil(Math.min(a.tiefe,b.tiefe,c.tiefe)/d),y1=Math.floor(Math.max(a.tiefe,b.tiefe,c.tiefe)/d)
    const z0=Math.ceil(Math.min(a.quer,b.quer,c.quer)/d),z1=Math.floor(Math.max(a.quer,b.quer,c.quer)/d)
    if(y1<12||y0>51||z1<-12||z0>12||y1<y0||z1<z0)continue
    const py=b.tiefe-a.tiefe,pz=b.quer-a.quer,qy=c.tiefe-a.tiefe,qz=c.quer-a.quer
    const det=py*qz-pz*qy
    if(Math.abs(det)<1e-12)continue
    for(let iy=Math.max(12,y0);iy<=Math.min(y1,51);iy++)for(let iz=Math.max(-12,z0);iz<=Math.min(z1,12);iz++){
      const y=iy*d,z=iz*d
      const u=((y-a.tiefe)*qz-(z-a.quer)*qy)/det,w=(py*(z-a.quer)-pz*(y-a.tiefe))/det
      if(u<0||w<0||u+w>1)continue
      const key=iy*32+iz
      const punkt=gitter.get(key)??{y,z,oben:-Infinity,unten:Infinity}
      const x=a.abstand+(b.abstand-a.abstand)*u+(c.abstand-a.abstand)*w
      if(s>0)punkt.unten=Math.min(punkt.unten,x)
      else punkt.oben=Math.max(punkt.oben,x)
      gitter.set(key,punkt)
    }
  }
  // Eine gemeinsame Tangentialebene hält selbst bei unterschiedlich
  // triangulierten Kontaktflächen auch die Kanten auf der richtigen Seite.
  const werte=[]
  let sum=0,mx=0,my=0,maximum=-Infinity
  for(const {oben,unten,y,z} of gitter.values()){
    const ueber=oben-unten
    maximum=Math.max(maximum,ueber)
    if(ueber<-.003*skala)continue
    const w=ueber+.003*skala,x=.5*(oben+unten)
    werte.push({x,y,z,w})
    sum+=w;mx+=w*x;my+=w*y
  }
  if(!sum||maximum<-.0015*skala)return
  mx/=sum;my/=sum
  let xy=0,yy=0
  for(const {x,y,w} of werte){
    xy+=w*(x-mx)*(y-my);yy+=w*(y-my)**2
  }
  const steigung=MathUtils.clamp((xy+.18*sum*.000036)/(yy+sum*.000036),-.15,.37)
  return {mx,my,steigung,maximum}
}

export function beugedruck(punkte,flaechen,{e,ober,unter,k,last,toleranz=0}){
  if(ober.dot(unter)>-.35)return
  const quer=ober.clone().add(unter).normalize()
  const hoch=unter.clone().sub(ober).normalize()
  const z=v().crossVectors(ober,unter).normalize(),d=v()
  for(const p of punkte){
    d.subVectors(p.ort,e)
    p.abstand=d.dot(quer);p.tiefe=d.dot(hoch);p.quer=d.dot(z)
    p.seite=Math.abs(p.material)<.011*k?0:Math.sign(p.material)
  }
  const kontakt=gegendruck(flaechen,k)
  if(!kontakt)return
  const {mx,my,steigung,maximum}=kontakt
  const aktiv=weich(maximum/k,-.0015,0)
  const aussage=[]
  for(const seite of [-1,1]){
    const achse=seite>0?unter:ober
    const form=verdraengen(punkte,flaechen,p=>{
      if(p.seite!==seite||Math.abs(p.material)>.199*k)return
      const y=(p.tiefe-my)/k
      const einfluss=weich(Math.abs(p.material)/k,.011,.021)*(1-weich(Math.abs(p.material)/k,.134,.188))
      const lokal=einfluss*(1-weich(Math.abs(y),.044,.076))*weich(p.tiefe/k,.018,.062)
      if(!lokal)return
      const x=p.abstand-mx-steigung*(p.tiefe-my)
      const weg=kleinsteDistanz+toleranz-seite*x
      // Weicher Übergang von der druckfreien Rundung in den flachen Kontakt.
      const tief=weg>.001?weg:Math.max(0,weg+.001)**2/.004
      const druck=quer.clone().multiplyScalar(seite*tief*lokal*aktiv)
      const normal=p.ort.clone().sub(e)
      normal.addScaledVector(achse,-normal.dot(achse)).normalize()
      const a=p.quer/k
      const frei=weich(Math.abs(a),.007,.036)*lokal*Math.sign(a)
      const breit=z.clone().multiplyScalar(frei*Math.exp(-((y/.046)**2)))
      const seitlich=z.clone().multiplyScalar(frei*Math.exp(-((y/.029)**2)))
      const dicke=k*(seite<0?.0056:.0043)
      return {dicke,normal,druck,spannung:seite<0?last:.54,breit,seitlich}
    })
    if(form)aussage.push({seite,...form})
  }
  return {maximum,seiten:aussage}
}

// Oberflächenspannung der Haut über der weicheren Unterlage. Nachbarschaft
// und Flächengewichte in der Bindepose ermitteln. Dadurch zieht eine Falte
// niemals einen gegenüberliegenden Muskel durch die Nachbarschaft mit.
export function hautspannung(punkte,flaechen,radius,gewicht,freiraum){
  const aktiv=[],zellen=new Map(),d=2.8*radius
  const key=(x,y,z)=>x+128*(y+128*z)
  for(const [index,p] of punkte.entries()){
    p.index=index
    const {x,y,z}=p.bind
    const a=key(Math.floor(x/d),Math.floor(y/d),Math.floor(z/d))
    if(!zellen.has(a))zellen.set(a,[])
    zellen.get(a).push(p)
    p.zelle=a
  }
  for(const p of punkte){
    const f=gewicht(p)
    if(!f)continue
    let summe=0
    const ort=[],w=[]
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(let l=-1;l<=1;l++){
      const zone=zellen.get(p.zelle+key(i,j,l))
      if(!zone)continue
      for(const q of zone){
        const dist=p.bind.distanceToSquared(q.bind)/(radius*radius)
        if(dist>7.84)continue
        const a=q.flaeche*Math.exp(-.5*dist)*(1-weich(dist,4,7.84))*weich(p.ruhe.dot(q.ruhe),-.35,.4)
        if(!a)continue
        summe+=a;ort.push(q.index);w.push(a)
      }
    }
    if(!summe)continue
    for(let i=0;i<w.length;i++)w[i]/=summe
    const ids=punkte.length<65536?new Uint16Array(ort):new Uint32Array(ort)
    aktiv.push({p,f,ort:ids,w:new Float64Array(w),frei:freiraum(p.bind)})
  }
  const a=v(),b=v()
  const teil=new Set(aktiv.map(m=>m.p))
  const rand=flaechen.filter(([a,b,c])=>teil.has(a)||teil.has(b)||teil.has(c))
  return faktor=>{
    if(!faktor)return
    for(const p of punkte){
      p.von=p.ort
      p.weg??=v()
      p.weg.setScalar(0)
      p.n.setScalar(0)
      p.bewegt=false
    }
    for(const {p,f,ort,w} of aktiv){
      const mittel=p.weg
      for(let j=0;j<w.length;j++)mittel.addScaledVector(punkte[ort[j]].ort,w[j])
      mittel.sub(p.ort).multiplyScalar(faktor*f)
      p.bewegt=true
    }
    for(const [p,q,r] of rand){
      a.subVectors(q.ort,p.ort).cross(b.subVectors(r.ort,p.ort))
      p.n.add(a);q.n.add(a);r.n.add(a)
    }
    let rest=transport(rand)
    // Volumen entlang der freien Hülle lokal zurückgeben. Die Stützpunkte
    // an der Grenze dieses Gebiets bleiben unverändert.
    for(const p of punkte)p.n.normalize()
    for(const {p,f,frei,ort,w} of aktiv){
      p.glatt.setScalar(0)
      for(let j=0;j<w.length;j++)p.glatt.addScaledVector(punkte[ort[j]].n,w[j])
      p.glatt.multiplyScalar(f*frei)
    }
    for(const {p} of aktiv)p.n.copy(p.glatt)
    for(let j=0;j<3&&Math.abs(rest)>1e-11;j++){
      for(const {p} of aktiv)p.weg.addScaledVector(p.n,.0001)
      const steigung=(transport(rand)-rest)/.0001
      const korrektur=Math.abs(steigung)>1e-7?MathUtils.clamp(-rest/steigung,-.005,.005):0
      for(const {p} of aktiv)p.weg.addScaledVector(p.n,korrektur-.0001)
      rest=transport(rand)
    }
    for(const {p} of aktiv)p.ort.add(p.weg)
    return rest
  }
}

// In schmalen Dreiecken am Kragen und am Saum kann die Stoffkante
// umschlagen, obwohl die Längen der langen Seiten fast gleich bleiben.
// Beschränke die orientierte Fläche in der lokalen Tangentialebene.
// Die Ableitung nach jeder Ecke liegt ebenfalls in dieser Ebene.
// So gleiten die Ecken seitlich, ohne das Gelenk flacher zu drücken.
export function flaechenhalt(punkte,flaechen){
  const u=v(),w=v(),n=v(),a=v(),b=v(),c=v()
  const ref=new Float64Array(flaechen.length)
  for(const [j,[p,q,r]] of flaechen.entries()){
    ref[j]=u.subVectors(q.bind,p.bind).cross(w.subVectors(r.bind,p.bind)).length()
  }
  return ()=>{
    for(const p of punkte)p.n.setScalar(0)
    for(const [p,q,r] of flaechen){
      u.subVectors(q.ort,p.ort).cross(w.subVectors(r.ort,p.ort))
      p.n.add(u);q.n.add(u);r.n.add(u)
    }
    for(const p of punkte)p.n.normalize()
    let liste=[]
    for(let i=0;i<flaechen.length;i++){
      const [p,q,r]=flaechen[i]
      n.addVectors(p.n,q.n).add(r.n).normalize()
      u.subVectors(q.ort,p.ort).cross(w.subVectors(r.ort,p.ort))
      if(n.dot(u)<ref[i]*.32&&n.lengthSq()>.9)liste.push(i)
    }
    for(let pass=0;pass<6&&liste.length;pass++){
      let fehler=0
      for(const i of liste){
        const [p,q,r]=flaechen[i]
        n.addVectors(p.n,q.n).add(r.n).normalize()
        u.subVectors(q.ort,p.ort)
        w.subVectors(r.ort,p.ort)
        b.crossVectors(w,n)
        const rest=.185*ref[i]-u.dot(b)
        if(rest<=1e-10)continue
        c.crossVectors(n,u)
        a.addVectors(b,c).negate()
        const summe=a.lengthSq()+b.lengthSq()+c.lengthSq()
        const l=Math.min(.99*rest/(summe+1e-13),.0014/Math.sqrt(summe+1e-13))
        p.ort.addScaledVector(a,l)
        q.ort.addScaledVector(b,l)
        r.ort.addScaledVector(c,l)
        fehler++
      }
      if(!fehler)break
    }
  }
}
