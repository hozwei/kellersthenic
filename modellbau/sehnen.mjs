import {Vector3,MathUtils} from 'three'
import {zwischenraum} from './zwischenraum.mjs'
import {bahnen,lauf} from './bahnen.mjs'
import {faserzuege} from './zugwege.mjs'
const v=(...a)=>new Vector3(...a),faser=0xe6d7b7
const glatt=MathUtils.smoothstep

// Sehnenlänge auf der gekrümmten Bahn abtragen. Beim Verkürzen des
// Muskelbauchs verschiebt sich der muskulotendinöse Übergang. Der
// Knochenansatz bleibt am gleichen anatomischen Ort.
function abschnitt(z,anteil,anfang){
  const n=19,p=z.punkte
  const pfad=[anfang?p[0]:p[p.length-1]]
  let rest=anteil*z.sehne
  for(let i=1;i<=n;i++){
    const q=lauf(p,anfang?i/n:1-i/n)
    const letztes=pfad[pfad.length-1],s=q.distanceTo(letztes)
    if(s>=rest){
      pfad.push(letztes.clone().lerp(q,rest/(s||1)))
      break
    }
    pfad.push(q)
    rest-=s
  }
  // Die Zahl erreichter Führungen kann beim Beugen wechseln.
  // Konstante Materialkoordinaten über der Bogenlänge halten die
  // sichtbaren Sehnenringe dabei auf demselben Bahnabschnitt.
  const s=[0]
  for(let i=1;i<pfad.length;i++)s[i]=s[i-1]+pfad[i].distanceTo(pfad[i-1])
  let j=1
  return Array.from({length:9},(_,i)=>{
    const l=i*s.at(-1)/8
    while(j<s.length-1&&s[j]<l)j++
    return pfad[j-1].clone().lerp(pfad[j],(l-s[j-1])/(s[j]-s[j-1]||1))
  })
}

// Führungen für die breite Sehnenfläche. Der skalare Muskelzug gibt
// die verfügbare Länge vor. In engen Kurven reicht ein Polygonzug durch
// den Mittelpunkt des Gelenks für die einzelnen Materialringe nicht aus.
// Ansatzflächen der sichtbaren Sehnenbänder. Das Kraftmodell gibt
// die Länge vor. In der Nähe des Gelenks laufen die Materialringe
// tangential zu der für diesen Ansatz maßgebenden Knochenfläche.
function hueftsehne(d,j,id,z,teil,anfang){
  const {s,bein:b}=d.seiten[j],k=d.k*.001
  const becken=(x,y,z)=>v(s*x,y,z).applyQuaternion(d.dreh('root')).multiplyScalar(k).add(b.H)
  let punkte
  if(id==='beinbeuger'){
    // Dorsale Fläche des Sitzbeinhöckers. Beim Beugen gleitet der
    // Sehnenstrang um dessen unteren Rand zur Oberschenkelrückseite.
    const hinten=d.klein?9:0
    punkte=[becken(-33,-41,-40-hinten),becken(-29,-54,-37-hinten),
      becken(-23,d.klein?-71:-65,-28-hinten),...z.punkte.slice(1)]
  }else if(id==='adduktoren'){
    // Proximale Sehne des Adductor longus vor dem Schambein.
    // Bei Beugung geht der Zug vom unteren Schambeinast nach vorn.
    const hoch=glatt(b.ob.dot(v(0,1,0).applyQuaternion(d.dreh('root'))),-.66,.24)
    const vorne=d.klein?50:68
    punkte=[becken(-85,d.klein?-27:-22,vorne),becken(-73,-42+13*hoch,vorne-10+20*hoch),
      ...z.punkte.slice(1)]
  }else if(id==='quadrizeps'){
    // Gerader Kopf des Rectus femoris, unterer vorderer Darmbeinstachel.
    // Auf dem Weg zum Oberschenkel zunächst vor der Gelenkpfanne bleiben.
    punkte=[becken(8,38,34),becken(9,24,44),...z.punkte.slice(1)]
  }else{
    // Laterale Facette des großen Rollhügels, im Rahmen des Femurs.
    // Der Femur dreht bei gebeugtem Knie unabhängig vom Becken.
    const vor=b.ob.clone().cross(b.femurX).multiplyScalar(s).normalize()
    const punkt=(x,y,z)=>b.H.clone().addScaledVector(b.femurX,x*k)
      .addScaledVector(b.ob,y*k).addScaledVector(vor,z*k)
    const x=d.klein?57:45,h=d.klein?-10:-6
    punkte=[...z.punkte.slice(0,-1),punkt(x+3,4,h-2),punkt(x+1,24,h)]
  }
  return abschnitt({...z,punkte},teil,anfang)
}

// Der breite Rückenmuskel läuft am seitlichen Schulterblattrand
// vorbei zum Oberarm. Seine flache Endsehne nähert sich dem Humerus
// von unten. Die Führungen liegen im bewegten Schulterblattrahmen.
function rueckenarm(d,j,z,teil){
  const {s,arm,name}=d.seiten[j],k=d.k*.001
  const q=d.dreh(name('shoulder01'))
  const rand=(x,y,r)=>v(s*x,y,r).applyQuaternion(q).multiplyScalar(k).add(arm.S)
  // Die kleinere Vorlage lässt zwischen Haut und Schulterblattrand
  // weniger Raum. Derselbe Abstand würde das Band unter tiefer
  // Rumpfdrehung aus der seitlichen Brustwand herausführen.
  const kante=d.klein?[rand(-46,-89,-52),rand(-31,-79,-34)]:
    [rand(-53,-89,-67),rand(-35,-79,-48)]
  const punkte=[...z.punkte.slice(0,-2),...kante,rand(-24,-68,-25),z.punkte.at(-1)]
  return abschnitt({...z,punkte},teil,false)
}

// Die freie Achillessehne bleibt im hinteren Korridor des Unterschenkels.
// Bei Dorsalflexion rotiert der Ansatz mit dem Fersenbein. Ein einziger
// langer Abschnitt bis zum Muskelbauch verliefe zu weit hinter dem Knöchel.
function achilles(d,j,z,teil){
  const b=d.seiten[j].bein,k=d.k*.001
  const oben=b.F.clone().addScaledVector(b.un,-46*k).addScaledVector(b.unVorn,-25*k)
  const punkte=[...z.punkte.slice(0,-1),oben,z.punkte.at(-1)]
  return abschnitt({...z,punkte},teil,false)
}

// Distale äußere Beugesehne. Bei tiefer Kniebeugung folgt der
// Umlenkpunkt dem hinteren Wadenbeinkopf. Ein nur vom Femur geführter
// Weg würde dann den äußeren Tibiakondylus quer durchschneiden.
function kniekehle(d,j,z,teil){
  const b=d.seiten[j].bein,k=d.k*.001
  const w=glatt(b.winkel,1.31,1.86)
  if(!w)return abschnitt(z,teil,false)
  const a=b.K.clone().addScaledVector(b.aussen,43*k)
    .addScaledVector(b.un,35*k).addScaledVector(b.unVorn,-27*k)
  const fuehrung=z.punkte.at(-2).clone().lerp(a,w)
  const punkte=[...z.punkte.slice(0,-2),fuehrung,z.punkte.at(-1)]
  return abschnitt({...z,punkte},teil,false)
}

function armsehne(z,id,a,k,anteil,anfang){
  if(id==='trizeps'&&!anfang){
    // Die ulnare Anheftung bleibt mit der Elle verbunden. Solange
    // sie hinter der Umlenkung steht, folgt der Zug dem Oberarm.
    // In Beugung liegt zunehmend mehr Sehne auf dem hinteren Bogen.
    // Bogen und anschließende Gerade teilen dieselbe Tangente.
    const start=z.punkte.at(-1),r=k*.001*Math.hypot(9.6,22.3)
    const winkel=Math.max(0,a.beugung-Math.atan2(9.6,22.3))
    return Array.from({length:9},(_,i)=>{
      const s=z.sehne*anteil*i/8
      const t=Math.max(0,winkel-s/r)
      return start.clone().addScaledVector(a.oa,r*(Math.sin(t)-Math.sin(winkel))-Math.max(0,s-r*winkel))
        .addScaledVector(a.vorn,r*(Math.cos(winkel)-Math.cos(t)))
    })
  }
  if(id==='oberarmspeiche'&&!anfang){
    // Vom distalen Speichenansatz rückwärts. Die radiale Seite bewegt
    // sich beim Drehen der Hand mit, auch wenn sie die Elle überkreuzt.
    const achse=a.kopf.clone().sub(a.ende).normalize()
    return Array.from({length:9},(_,i)=>{
      const s=z.sehne*anteil*i/8
      return z.punkte.at(-1).clone().addScaledVector(achse,s)
        .addScaledVector(a.radial,k*.0052*glatt(s/k,0,.026))
    })
  }
  const pfad=abschnitt(z,anteil,anfang)
  if(id==='bizeps'&&!anfang){
    // Bei tiefer Beugung bleibt der muskelnahe Teil der Sehne auf
    // der Oberarmseite der Hautfalte. Das untere Ende wickelt sich
    // weiterhin mit der Speiche um deren Schaft.
    const tief=glatt(a.beugung,1.54,2.1)
    // An der tief gebeugten Vorderseite nähern sich beide Hautseiten
    // bis auf wenige Millimeter. Vor der Querschnittskorrektur auch
    // den äußeren Saum des Bandes auf der Oberarmseite halten.
    const profil=.0173-.0059*glatt(a.beugung,1.97,2.35)
    for(const p of pfad){
      const rel=p.clone().sub(a.E)
      const l=-rel.dot(a.oa)/k
      const hub=Math.max(0,rel.dot(a.vorn)-k*profil)
      p.addScaledVector(a.vorn,-hub*tief*glatt(l,.021,.044))
    }
  }
  if(anfang&&(id==='unterarmbeuger'||id==='unterarmstrecker')){
    // Medialen und lateralen Ursprung getrennt führen. Die flachen
    // Querschnitte stehen tangential zur jeweiligen Knochenfläche.
    const innen=id==='unterarmbeuger'
    for(const [i,p] of pfad.entries()){
      const w=1-glatt(i/8,0,.62)
      p.addScaledVector(a.lateral,(innen?-.0045:.005)*k*w)
        .addScaledVector(a.vorn,(innen?.0035:0)*k*w)
    }
  }
  return pfad
}

// Abstand der digitalen Beuge- und Strecksehnen vom Zentrum der
// einzelnen Glieder. Die dazwischen liegenden Umlenkpunkte wandern
// mit den Beugeachsen an Grund-, Mittel- und Endgelenk.
function fingerweg(d,j,f,beuger,neben=0){
  const {s,arm}=d.seiten[j],{handX,handZ,W,radial,ua}=arm
  const k=d.k,vor=beuger?1:-1
  const kette=d['hand'+j].ketten[f]
  const ulnar=neben!==0&&!beuger
  const x0=f===0?(ulnar?.018:.012):(2.5-f)*.0043-(ulnar?.0029:0)
  const palmar=ua.clone().cross(radial).multiplyScalar(s)
  const z0=beuger?(neben?.0151:.0122):-.0138
  const bahn=[W.clone().addScaledVector(ua,-.009*k).addScaledVector(radial,k*x0).addScaledVector(palmar,k*z0),
    W.clone().addScaledVector(handX,k*x0)
      .addScaledVector(palmar.lerp(handZ,.5).normalize(),k*z0)]
  const x=handX.clone()
  for(let i=0;i<kette.length;i++){
    const a=kette[Math.max(0,i-1)],b=kette[Math.min(i+1,kette.length-1)]
    const y=b.clone().sub(a).normalize()
    x.addScaledVector(y,-x.dot(y)).normalize()
    const z=y.cross(x).multiplyScalar(s*vor)
    const r=[.0082,.009,.0063,.0043,.0025][i]
    const letzter=i===kette.length-1,p=kette[i].clone()
    if(letzter)p.lerp(a,beuger?.71:.55)
    if(neben&&beuger){
      // Oberflächlicher Beuger. Vor dem Mittelgelenk passieren zwei
      // Zügel die tiefe Sehne und enden am Mittelglied.
      if(i===2){
        bahn.push(a.clone().lerp(p,.56).addScaledVector(z,k*.0086).addScaledVector(x,neben*.0031*k))
        bahn.push(p.addScaledVector(z,k*.0056).addScaledVector(x,neben*.0038*k))
        bahn.push(kette[2].clone().lerp(kette[3],.28).addScaledVector(z,k*.0044).addScaledVector(x,neben*.0026*k))
        break
      }
      p.addScaledVector(x,k*neben*.00077).addScaledVector(z,k*.00225)
    }
    if(ulnar){
      if(f===0&&i===2){
        bahn.push(a.clone().lerp(p,.26).addScaledVector(z,k*.0057).addScaledVector(x,.0036*k))
        break
      }
      if(f!==0&&i===3)break
      p.addScaledVector(x,k*(f===0?.0048:-.00285))
    }
    bahn.push(p.addScaledVector(z,k*r))
  }
  return bahn
}

// Pro Bahn die proximale Längenfraktion und zwei Halbachsen in mm.
// Dies sind repräsentative Leitstrukturen, keine vollständige
// histologische Trennung zwischen Muskel-, Ansatz- und Sehnengewebe.
const abmessungen=[
  ['bizeps',.45,3.8,2],['bizeps_kurz',1,3.3,1.9],
  ['trizeps',.34,8.5,2.1],['brachialis',0,4.6,2.4],
  ['oberarmspeiche',0,3.8,1.75],['unterarmbeuger',.22,5.5,1.9],
  ['unterarmstrecker',.2,5.6,1.6],['brust',0,8.2,1.7],
  ['latissimus',0,7.8,1.5],['rotatoren',0,7,1.55],
  ['schulter_vorn',0,3.8,1.7],['schulter_mitte',0,4,1.8],
  ['schulter_hinten',0,3.8,1.65],['quadrizeps',.31,11.8,3.4],
  ['beinbeuger',.42,5,2.7],['adduktoren',.7,4.8,2.3],
  ['abduktoren',0,7,2],['gesaess',0,8,2.3],
  ['waden',.23,6,3.4],['schienbein',.21,3.5,2],['supraspinatus',0,4,.93]
]

function fuehren(mesh,tabelle,gewebe){
  const pos=mesh.geometry.attributes.position
  const p=v(),q=v(),n=v(),a=v(),b=v()
  // Zunächst den ganzen Sehnenquerschnitt auslenken. An den Ansätzen
  // darf der Überzug anliegen. Unter hoher lokaler Pressung flacht
  // der Querschnitt in Normalenrichtung ab und wird seitlich breiter.
  let fuss=0
  const deckung=(p,ab)=>{
    const {fest,aussen}=gewebe
    const f=fest.druck(p.x,p.y,p.z,.00042,n)
    if(f)p.addScaledVector(n,f)
    const s=aussen.druck(p.x,p.y,p.z,ab,n,fuss)
    if(s)p.addScaledVector(n,s)
    return p
  }
  // Die Kontaktverschiebung darf über die Breite eines Sehnenbandes
  // nicht auf die andere Seite eines Knochens springen. Den Unterschied
  // benachbarter Verschiebungen begrenzen, nicht die Koordinaten selbst.
  // Eine gemeinsame Translation oder die Biegung der freien Zugbahn
  // erzeugt damit keine Glättung. Rand und Ansatz bekommen keine
  // zusätzlichen Nachbarn über die Stirnfläche hinweg.
  const frei=pos.array.slice(),verschoben=new Float32Array(frei.length)
  const druck=v(),summe=v(),punkt=v(),alt=v(),delta=v()
  function verbinden(anfang,r,l,ab){
    const ende=anfang+r*(l+1)
    for(let schritt=0;schritt<6;schritt++){
      for(let j=anfang*3;j<ende*3;j++)verschoben[j]=pos.array[j]-frei[j]
      let bewegung=0
      for(let i=anfang;i<ende;i++){
        const j=(i-anfang)%r
        punkt.fromArray(frei,i*3)
        alt.fromArray(verschoben,i*3)
        summe.setScalar(0)
        let anzahl=0
        for(let f=0;f<4;f++){
          const u=f===0?(j?i-1:i+r-1):f===1?(j===r-1?i-r+1:i+1):f===2?i-r:i+r
          if(u<anfang||u>=ende)continue
          anzahl++
          delta.fromArray(verschoben,u*3).sub(alt)
          const laenge=delta.length()
          if(laenge<.00024)continue
          const weg=druck.fromArray(frei,u*3).distanceTo(punkt)
          const freiheit=.00024+weg*(f<2?.23:.27)
          if(laenge>freiheit)summe.addScaledVector(delta,1-freiheit/laenge)
        }
        if(summe.lengthSq()<1e-10)continue
        punkt.add(alt).addScaledVector(summe,.91/anzahl)
        for(let l=0;l<2;l++)deckung(punkt,ab)
        if(gewebe.fest.loesen(punkt.x,punkt.y,punkt.z,.00018,n))punkt.copy(n)
        bewegung=Math.max(bewegung,punkt.distanceToSquared(druck.fromBufferAttribute(pos,i)))
        punkt.toArray(pos.array,i*3)
      }
      if(bewegung<1e-10)break
    }
  }
  const gleiten=Array.from({length:24},()=>v())
  for(const {anfang,r,l,id} of tabelle.values()){
    const klein=id.startsWith('Finger')
    fuss=/^Sehne_(waden|schienbein)_/.test(id)?(id.endsWith('_0_0')?1:-1):0
    const ab=klein?.00078:.0012
    for(let i=0;i<=l;i++){
      q.setScalar(0)
      for(let j=0;j<r;j++){
        const k=anfang+i*r+j
        a.fromBufferAttribute(pos,k)
        q.add(deckung(p.copy(a),ab).sub(a))
      }
      gleiten[i].copy(q).divideScalar(r)
    }
    for(let i=0;i<=l;i++){
      const richtung=a.copy(gleiten[i]).multiplyScalar(.52)
        .addScaledVector(gleiten[Math.max(0,i-1)],.24)
        .addScaledVector(gleiten[Math.min(l,i+1)],.24)
      const mitte=q.setScalar(0)
      for(let j=0;j<r;j++)mitte.add(p.fromBufferAttribute(pos,anfang+i*r+j))
      mitte.divideScalar(r)
      const eta=glatt(richtung.length(),.0004,.005)
      const tangente=b.copy(richtung).normalize()
      for(let j=0;j<r;j++){
        const k=anfang+i*r+j
        p.fromBufferAttribute(pos,k).sub(mitte)
        p.addScaledVector(tangente,-.25*eta*p.dot(tangente)).multiplyScalar(1+.124*eta)
          .add(mitte).add(richtung)
        for(let l=0;l<3;l++)deckung(p,ab)
        if(gewebe.fest.loesen(p.x,p.y,p.z,.00018,n))p.copy(n)
        p.toArray(pos.array,k*3)
      }
    }
    verbinden(anfang,r,l,ab)
  }
  pos.needsUpdate=true
  mesh.geometry.computeVertexNormals()
}
export function sehnen(haut,knochen){
  const profil=faserzuege(haut),netz=bahnen('Sehnen')
  for(let j=0;j<2;j++){
    const seite=j===0?1:-1
    for(const [i,[id,t,w,h]] of abmessungen.entries()){
      const richtung=d=>i<13||id==='supraspinatus'?d.seiten[j].arm.lateral:d.seiten[j].bein.aussen
      for(const anfang of [true,false]){
        const teil=anfang?t:1-t
        if(teil<=0)continue
        const anHuefte=anfang?id==='beinbeuger'||id==='quadrizeps'||id==='adduktoren':id==='abduktoren'
        const pfad=d=>id==='latissimus'?rueckenarm(d,j,d.profil[seite].ansatz[id],teil):
          id==='waden'&&!anfang?achilles(d,j,d.profil[seite].ansatz[id],teil):
          id==='beinbeuger'&&!anfang?kniekehle(d,j,d.profil[seite].ansatz[id],teil):
          anHuefte?hueftsehne(d,j,id,d.profil[seite].ansatz[id],teil,anfang):
          armsehne(d.profil[seite].ansatz[id],id,d.seiten[j].arm,d.k,teil,anfang)
        const ausrichtung=(d,p)=>{
          if(anHuefte){
            const b=d.seiten[j].bein
            return id==='abduktoren'?b.ob.clone().cross(b.femurX).multiplyScalar(seite).normalize():
              v(seite,0,0).applyQuaternion(d.dreh('root'))
          }
          const a=d.seiten[j].arm
          if(id==='oberarmspeiche'&&!anfang)return a.radial.clone().cross(a.achse).normalize()
          if(anfang&&(id==='unterarmbeuger'||id==='unterarmstrecker'))
            return p[1].clone().sub(p[0]).cross(a.lateral).normalize()
          return richtung(d)
        }
        const ende=(u,d)=>d.k*.001*(1+.33*glatt(u,.65,1))
        netz.strang('Sehne_'+id+'_'+j+'_'+Number(anfang),faser,pfad,
          (u,d)=>w*ende(u,d),(u,d)=>h*.001*d.k*(1-.3*glatt(u,.69,1)),ausrichtung,12,8)
      }
    }
    for(let i=0;i<5;i++)for(const vorne of [true,false]){
      netz.strang('Fingersehne_'+j+'_'+i+'_'+Number(vorne),faser,
        d=>fingerweg(d,j,i,vorne),(t,d)=>d.k*(.00139-.00051*t),.00079,
        d=>d.seiten[j].arm.handX,21,6)
      const neben=vorne?(i?[1,-1]:[]):[0,1,4].includes(i)?[1]:[]
      for(const s of neben){
        const name=vorne?'FDS':i===0?'EPB':i===1?'EIP':'EDM'
        netz.strang('Fingersehne_'+name+'_'+j+'_'+i+'_'+s,faser,
          d=>fingerweg(d,j,i,vorne,s),(_,d)=>d.k*(vorne?.00076:.00105),
          (_,d)=>d.k*.00059,d=>d.seiten[j].arm.handX,18,6)
      }
    }
  }
  const {mesh,tabelle,stellen}=netz.aufbauen()
  return {mesh,tabelle,stellen(d){
    d.profil??=profil(d)
    stellen(d)
    d.materialprobe?.(mesh.geometry.attributes.position.array,0)
    if(knochen)fuehren(mesh,tabelle,zwischenraum(haut,knochen,d))
  },entfernen(){mesh.removeFromParent();mesh.geometry.dispose();mesh.material.dispose()}}
}

// Die Zwischenrippenräume folgen den beiden angrenzenden Rippenbögen.
// Die Stützpunkte beider Kanten werden auf dem CT-Mesh ermittelt.
export function zwischenrippen(knochen){
  const b=bahnen('Zwischenrippen')
  for(const s of [-1,1]){
    let oben
    for(let i=1;i<=12;i++){
      const o=knochen['RIB_'+i+(s===1?'_LEFT':'_RIGHT')]
      const a=o.geometry.attributes.position
      const teile=[]
      for(let j=0;j<a.count;j++){
        const p=v().fromBufferAttribute(a,j)
        const w=Math.atan2(s*p.x,.028-p.z)
        if(w>0)teile.push({p,w})
      }
      const bis=Math.max(...teile.map(e=>e.w)),von=Math.min(...teile.map(e=>e.w))
      const rand=(t,vor)=>{
        const m=v()
        let n=0
        for(const {p,w} of teile){
          const d=Math.exp(-(((t-w)/.097)**2))
          n+=d;m.addScaledVector(p,d)
        }
        m.divideScalar(n||1)
        m.y+=vor*.0033
        return m
      }
      if(oben){
        const l=Math.max(oben.von,von)+.083,r=Math.min(oben.bis,bis)-.034
        const reihen=[],n=25,fest=oben.o
        for(let j=0;j<=n;j++){
          const t=MathUtils.lerp(l,r,j/n)
          reihen.push([oben.rand(t,-1),rand(t,1)])
        }
        if(r>l)b.mantel('Zwischenrippen_'+i+'_'+s,n,3,0x904637,(ar,start)=>{
          for(let j=0;j<=n;j++){
            const [a,c]=reihen[j]
            const p=a.clone().applyMatrix4(fest.matrix),q=c.clone().applyMatrix4(o.matrix)
            for(let k=0;k<4;k++)v().lerpVectors(p,q,k/3).toArray(ar,3*(start+j*4+k))
          }
        },true)
      }
      oben={o,bis,von,rand}
    }
  }
  const {mesh,stellen}=b.aufbauen()
  return {mesh,stellen}
}
