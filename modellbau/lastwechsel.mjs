import assert from 'node:assert/strict'
import {Vector3,Matrix4} from 'three'

// Gilt ausschließlich für den federnden Liegestütz. In allen
// anderen Fällen bleibt die bisherige ortsgebundene Stützprobe zuständig.
export function lastart(pose,t){
  if(pose==='liege_feder')return t>.73&&t<.87?'flug':'hand'
  return null
}

export function druckorte(pose,t,gewicht,wo,richtung,schuhe){
  if(['seite_hantel_bogen','seite_hantel_huefte','seite_beckenhub','seite_halten'].includes(pose)){
    assert([1,-1].includes(richtung)&&schuhe instanceof Set,wo+' · Lastseite fehlt')
    const fuss=richtung===1?'foot_R':'foot_L'
    assert(schuhe.size===1&&schuhe.has(fuss),wo+' · seitliche Fußkante fehlt')
    const arm='arm'+(-richtung)
    assert(gewicht.length===1&&gewicht[0].id===arm&&gewicht[0].tiefe>0,wo+' · falsche Unterarmauflage')
    return
  }
  if(pose==='liege_fingerspitzen'||pose==='planke_lang'||pose==='planke_tippen'||pose==='planke_diagonal'||pose==='planke_wechsel'){
    // Die Stützsohle stammt aus der geometrischen Bodenprobe. Eine
    // unbelastete Hand oder ein zweiter Hautpunkt ersetzt sie nicht.
    assert(schuhe instanceof Set&&[1,-1].includes(richtung),wo+' · Sohlenmessung fehlt')
    const hand='hand'+richtung,gegen='hand'+(-richtung)
    const arm='arm'+richtung,unter='arm'+(-richtung)
    const fuss=richtung===1?'foot_L':'foot_R',frei=richtung===1?'foot_R':'foot_L'
    const orte=new Set(gewicht.map(o=>o.id))
    assert(orte.size===gewicht.length&&gewicht.every(o=>o.tiefe>0),wo+' · Druckfläche ungültig')
    assert(schuhe.has(fuss)&&[...schuhe].every(o=>o===fuss||o===frei),wo+' · Standfuß fehlt')
    if(pose==='liege_fingerspitzen'){
      assert(schuhe.has(frei)&&orte.has(hand)&&orte.has(gegen)&&gewicht.length===2,wo+' · Fingerkuppen oder Vorfuß fehlen oder Fremdkontakt')
      return
    }
    if(pose==='planke_lang'){
      assert(schuhe.has(frei)&&orte.has(hand)&&orte.has(gegen),wo+' · Hand oder Vorfuß fehlt')
      assert(gewicht.every(o=>o.id===hand||o.id===gegen||t<.5&&o.id.startsWith('rumpf')),wo+' · zusätzliche Auflage')
      if(t===0)assert(gewicht.some(o=>o.id.startsWith('rumpf')),wo+' · Rumpf nicht aufgelegt')
      return
    }
    if(pose==='planke_tippen'){
      assert(schuhe.has(frei)&&orte.has(gegen)&&gewicht.every(o=>o.id===hand||o.id===gegen),wo+' · Stützhand, Vorfuß oder Fremdkontakt')
      if(t===0)assert(orte.has(hand),wo+' · Ausgangsauflage fehlt')
      if(t>=.10)assert(!orte.has(hand),wo+' · Spielhand nicht frei')
      return
    }
    if(pose==='planke_diagonal'){
      assert(orte.has(gegen)&&gewicht.every(o=>o.id===hand||o.id===gegen),wo+' · Stützhand oder Fremdkontakt')
      if(t<=.15)assert(orte.has(hand)&&schuhe.has(frei),wo+' · Ausgangsauflage fehlt')
      if(t>=.20)assert(!schuhe.has(frei),wo+' · Spielbein nicht frei')
      if(t>=.25)assert(!orte.has(hand),wo+' · Spielhand nicht frei')
      return
    }
    assert(schuhe.has(frei),wo+' · Zweiter Fuß fehlt')
    const soll=new Set()
    if(t<=.05){soll.add(hand);soll.add(arm)}
    if(t>=.35)soll.add(hand)
    if(t<=.50)soll.add(unter)
    if(t<=.45||t>=.85)soll.add(gegen)
    assert(soll.size>0&&soll.size===orte.size&&[...soll].every(a=>orte.has(a)),wo+' · Lastwechsel an Hand oder Unterarm')
    return
  }
  if(pose==='gang_baer'){
    // Hautdruck und Sohlen werden aus getrennten Kontaktmessungen geliefert.
    assert(schuhe instanceof Set&&[1,-1].includes(richtung),wo+' · Sohlenmessung fehlt')
    assert(gewicht.every(o=>['hand1','hand-1'].includes(o.id)&&o.tiefe>0),wo+' · Fremdauflage')
    const haende=new Set(gewicht.map(o=>o.id))
    assert(haende.size===gewicht.length&&haende.size+schuhe.size>=3,wo+' · Dreipunktstütz fehlt')
    for(const s of [-1,1]){
      const aktiv=s===richtung
      const [a,b]=aktiv?[.05,.245]:[.51,.705]
      const [c,d]=aktiv?[.73,.94]:[.27,.475]
      const hand=haende.has('hand'+s),fuss=schuhe.has(s===1?'foot_L':'foot_R')
      if(t<=a||t>=b)assert(hand,wo+' · Handdruck fehlt '+s)
      if(t>=a+.04&&t<=b-.04)assert(!hand,wo+' · Hand nicht frei '+s)
      if(t<=c||t>=d)assert(fuss,wo+' · Fußdruck fehlt '+s)
      if(t>=c+.04&&t<=d-.04)assert(!fuss,wo+' · Fuß nicht frei '+s)
    }
    return
  }
  const art=lastart(pose,t)
  if(art==='flug'){
    assert.equal(gewicht.length,0,wo+' · Restdruck in der Flugphase')
    return
  }
  if(['kh_becken_ein','kh_becken_paar','kh_becken_quer','kh_becken_frosch'].includes(pose)){
    assert(schuhe instanceof Set&&[1,-1].includes(richtung),wo+' · Zuordnung der Füße fehlt')
    if(pose==='kh_becken_ein'){
      assert(schuhe.size===1&&schuhe.has(richtung===1?'foot_L':'foot_R'),wo+' · Standfuß oder Spielbein')
    }else assert(schuhe.size===2&&schuhe.has('foot_L')&&schuhe.has('foot_R'),wo+' · Fußkontakt fehlt')
    for(const s of [-1,1])assert(gewicht.some(d=>d.id==='rumpf'+s&&d.tiefe>0),wo+' · Rückenauflage fehlt '+s)
  }
  if(pose==='bruecke_tuch'||pose==='boden_ueberkopf'){
    assert(schuhe instanceof Set&&schuhe.has('foot_L')&&schuhe.has('foot_R'),wo+' · Fußkontakt fehlt')
    for(const s of [-1,1])assert(gewicht.some(d=>d.id==='rumpf'+s&&d.tiefe>0),wo+' · Rückenauflage fehlt '+s)
  }
  assert(gewicht.length>=2,wo+' · Auflagen fehlen')
  if(['langsitz_l','langsitz_v','flug_halb','flug_ganz','planche_tief','sturz_presse','sturz_halb','sturz_lang','sturz_raute','knie_druck'].includes(pose))for(const s of [-1,1])
    assert(gewicht.some(d=>d.id==='hand'+s&&d.tiefe>0),wo+' · fehlender Handdruck '+s)
  if(['flug_halb','flug_ganz','planche_tief','sturz_presse','sturz_halb','sturz_lang','sturz_raute'].includes(pose))assert.equal(gewicht.length,2,wo+' · zusätzliche Bodenauflage')
  if(pose==='langsitz_v'&&t>=.35)assert.equal(gewicht.length,2,wo+' · Zusatzauflage')
  if(pose==='klappe_seit'){
    assert(gewicht.some(o=>o.id.startsWith('arm')&&o.tiefe>0),wo+' · Unterarm trägt nicht')
    assert(gewicht.some(o=>o.id.startsWith('rumpf')&&o.tiefe>0),wo+' · seitliche Auflage fehlt')
  }
  if(['sitz_fersen_weit','sitz_fersen_eng'].includes(pose))for(const s of [-1,1])for(const ort of ['hand','bein'])
    assert(gewicht.some(o=>o.id===ort+s&&o.tiefe>0),wo+' · Auflage fehlt '+ort+s)
  if(['tisch_hub','rueck_lang'].includes(pose))for(const s of [-1,1])
    assert(gewicht.some(o=>o.id==='hand'+s&&o.tiefe>0),wo+' · Handauflage fehlt '+s)
  if(pose==='kobra_haende')for(const s of [-1,1]){
    assert(gewicht.some(o=>o.id==='hand'+s&&o.tiefe>0),wo+' · Hand tragen lassen '+s)
  }
  if(pose==='rueck_ell')for(const s of [-1,1])
    assert(gewicht.some(o=>o.id==='arm'+s&&o.tiefe>0),wo+' · Ellenbogen trägt nicht '+s)
  if(pose==='kh_presse_sitz'||pose==='kh_presse_knie'){
    for(const s of [-1,1])assert(gewicht.some(o=>o.id==='bein'+s&&o.tiefe>0),wo+' · Auflage fehlt auf Seite '+s)
  }
  if(pose==='knie_druck'){
    assert.equal(gewicht.length,4,wo+' · Knie und Hände müssen tragen')
    for(const s of [-1,1])assert(gewicht.some(d=>d.id==='bein'+s&&d.tiefe>0),wo+' · kein Kniedruck '+s)
  }
  if(['planche_vor'].includes(pose)){
    assert(schuhe instanceof Set&&schuhe.size===2&&schuhe.has('foot_L')&&schuhe.has('foot_R'),wo+' · Vorfüße fehlen')
    assert(gewicht.length===2&&[-1,1].every(s=>gewicht.some(d=>d.id==='hand'+s&&d.tiefe>0)),wo+' · Handauflage fehlt')
    return
  }
  if(!art)return
  const druck=id=>gewicht.some(f=>f.id===id&&f.tiefe>0)
  for(const s of [-1,1]){
    assert.equal(druck('hand'+s),art==='hand',wo+' · Handdruck '+s)
  }
  if(pose==='liege_feder')assert.equal(gewicht.length,2,wo+' · unerwartete Stütze')
}

// Gemessene Zustände. Die beiden Sohlen müssen auch bei abgehobenen
// Händen tragen. Schwerpunkt und Massenträgheitsmoment beziehen sich auf
// dieselbe Querachse durch die gemessenen Schuhspitzen.
export function erfassen(haut,d,sohlen,schwerpunkt){
  const p=new Vector3(),arm=[],knie=[],beug=[],wrist=[]
  const {skinIndex,position}=haut.geometry.attributes
  for(const {seite,arm:a,bein:b} of d.seiten){
    let h=Infinity,k=Infinity
    const K=b.K.clone().applyMatrix4(haut.matrixWorld)
    for(let i=0;i<position.count;i++){
      const n=haut.skeleton.bones[skinIndex.getX(i)].name
      if(!n.endsWith('_'+seite))continue
      const hand=/^(wrist|finger|metacarpal)/.test(n)
      if(!hand&&!/^(upperleg|lowerleg)/.test(n))continue
      haut.getVertexPosition(i,p).applyMatrix4(haut.matrixWorld)
      if(hand)h=Math.min(h,p.y)
      else if(p.distanceTo(K)<.119*d.k)k=Math.min(k,p.y)
    }
    arm.push(h)
    knie.push(k)
    beug.push(a.beugung*180/Math.PI)
    wrist.push(a.W.clone().applyMatrix4(haut.matrixWorld))
  }
  const zehen=[...sohlen.values()].map(q=>q.ort.clone())
  const schuh=[...sohlen.values()].map(q=>q.matrix.toArray())
  const z=zehen.reduce((s,p)=>s+p.z,0)*.5
  let J=0
  const c=schwerpunkt(d,(m,w)=>{
    p.copy(m).applyMatrix4(haut.matrixWorld)
    J+=w*(p.y**2+(p.z-z)**2)
  }).applyMatrix4(haut.matrixWorld)
  return {arm,knie,beug,wrist,zehen,schuh,c,J,phi:Math.atan2(c.y,c.z-z),hebel:c.z-z,k:d.k}
}

export function pruefeLage(pose,t,q,wo){
  const art=lastart(pose,t)
  assert(q.zehen.length===2&&q.zehen.every(p=>p.y<.0002&&p.y>=-.00001),wo+' · Schuhkontakt fehlt')
  for(const h of q.arm){
    assert(Number.isFinite(h)&&h>=-.00001,wo+' · Handlage')
    if(art==='hand')assert(h<=.0002,wo+' · Auflage der Hand fehlt')
    else assert(h>.0005*q.k,wo+' · Hand nicht frei')
  }
  if(pose==='liege_feder')assert(q.knie.every(y=>y>.001),wo+' · unzulässige Knieauflage')
}

// Beide Raster (21 und 101 Stellungen) enthalten die gleichen Hauptmarken.
// Die Flugzeit wird vom taktfesten Bewegungsweg in Sekunden umgerechnet.
export function pruefeFolge(pose,reihe,wo){
  const bei=t=>{
    const q=reihe.get(t)
    assert(q,wo+' · fehlende Stellung '+t)
    return q
  }
  for(let i=0;i<=20;i++)bei(i/20)
  const an=bei(0),tief=bei(.45),vor=bei(.70),auf=bei(.75),hoch=bei(.80),ab=bei(.85),land=bei(.90),fang=bei(.95)
  const k=an.k
  for(const [t,q] of reihe){
    for(let s=0;s<2;s++){
      // Die tiefste Ecke der abrollenden Sohle wechselt. Den festen
      // Materialpunkt der Schuhspitze durch die Sohlenmatrizen verfolgen.
      const ort=an.zehen[s].clone().applyMatrix4(new Matrix4().fromArray(an.schuh[s]).invert())
        .applyMatrix4(new Matrix4().fromArray(q.schuh[s]))
      assert(ort.sub(an.zehen[s]).setY(0).length()<.003,wo+' · Schuhspitze verschoben '+t)
      if(t>=.7)assert(q.zehen[s].distanceTo(an.zehen[s])<.003,wo+' · Drehachse verschoben '+t)
      const w=q.wrist[s],v=an.wrist[s]
      if(lastart(pose,t)==='hand')assert(Math.hypot(w.x-v.x,w.z-v.z)<.001,wo+' · Hand gerutscht '+t)
    }
  }
  for(let s=0;s<2;s++){
    assert(tief.beug[s]>100&&tief.beug[s]>vor.beug[s]+30&&vor.beug[s]>auf.beug[s],wo+' · Abdrücken fehlt')
    assert(hoch.arm[s]>=.01&&hoch.arm[s]>Math.max(auf.arm[s],ab.arm[s]),wo+' · keine freie Flugspitze')
    assert(land.beug[s]>ab.beug[s]&&fang.beug[s]>land.beug[s]&&fang.beug[s]>bei(1).beug[s]+8,wo+' · Abfedern fehlt')
  }
  assert(tief.c.y<an.c.y-.12*k&&vor.c.y<auf.c.y&&auf.c.y<hoch.c.y&&hoch.c.y>ab.c.y&&ab.c.y>land.c.y&&land.c.y>fang.c.y,wo+' · Lastfolge des Rumpfs')
  // Punktmassenmodell um den festen Vorfuß. Moment der Schwerkraft
  // geteilt durch Massenträgheitsmoment, jeweils pro kg Körpermasse.
  const sekunden=k<1?1.12:1.17
  const dt=.05*sekunden,omega=(2*hoch.phi-auf.phi-ab.phi)/dt**2
  const soll=9.81*hoch.hebel/hoch.J
  assert(soll>0&&Math.abs(omega/soll-1)<.05,wo+' · Flugbeschleunigung '+omega+' statt '+soll)
  assert(Math.abs(auf.phi-ab.phi)<.001,wo+' · Flugspitze versetzt')
  return {dauer:sekunden,schwung:.14*sekunden,omega,soll,luft:Math.min(...hoch.arm)}
}

// Freier Flug des ganzen Körpers. Unabhängige Sollzeiten, keine
// Kontaktinformation aus der Bahn selbst. Sonstige Posen unverändert.
export const sprungplan=new Map([
  ["sprung_hampel",{"ab":0.3,"an":0.75,"dauer":0.332,"start":"paar","ende":"paar","vor":0,"quer":0,"hub":0}],
  ["sprung_kniebrust",{"ab":0.3,"an":0.9,"dauer":0.578,"start":"paar","ende":"paar","vor":0,"quer":0,"hub":0}],
  ["sprung_hocke",{"ab":0.45,"an":0.55,"dauer":0.447,"start":"paar","ende":"paar","vor":0,"quer":0,"hub":0}],
  ["sprung_mike",{"ab":0.3,"an":0.7,"dauer":0.444,"start":"paar","ende":"paar","vor":0,"quer":0,"hub":0}],
  ["sprung_einbeuge",{"ab":0.65,"an":0.85,"dauer":0.387,"start":"ein","ende":"paar","vor":0,"quer":0,"hub":0}],
  ["sprung_hueftzug",{"ab":0.65,"an":0.85,"dauer":0.347,"start":"ein","ende":"paar","vor":0,"quer":0,"hub":0}],
  ["sprung_pogo",{"ab":0.35,"an":0.7,"dauer":0.244,"start":"paar","ende":"paar","vor":0,"quer":0,"hub":0.04}],
  ["sprung_huepfen",{"ab":0.35,"an":0.7,"dauer":0.257,"start":"ein","ende":"ein","vor":0,"quer":0,"hub":0.04}],
  ["sprung_einweit",{"ab":0.45,"an":0.6,"dauer":0.407,"start":"ein","ende":"ein","vor":0.23,"quer":0,"hub":0}],
  ["sprung_weit",{"ab":0.45,"an":0.6,"dauer":0.49,"start":"paar","ende":"paar","vor":0.55,"quer":0,"hub":0}],
  ["sprung_skater",{"ab":0.45,"an":0.6,"dauer":0.571,"start":"wechsel","ende":"gegen","vor":0,"quer":0.38,"hub":0}]
])

export function sprunglage(haut,d,schwerpunkt,sohlen,flaeche,reserve){
  const c=schwerpunkt(d).applyMatrix4(haut.matrixWorld)
  const fuss=[]
  for(const name of ['foot_L','foot_R']){
    const b=haut.skeleton.getBoneByName(name)
    let y=Infinity
    const p=new Vector3()
    b.getObjectByName('Schuh'+name.at(-1)).traverse(o=>{
      if(o.isMesh)for(let i=0;i<o.geometry.attributes.position.count;i++)
        y=Math.min(y,o.getVertexPosition(i,p).applyMatrix4(o.matrixWorld).y)
    })
    fuss.push({y,traegt:sohlen.has(name)})
  }
  return {c,fuss,flaeche,reserve}
}

export function sprungfolge(plan,reihe,s,abstand,wo){
  const {ab,an,dauer,start,ende,hub,vor,quer}=plan
  const g=9.81,bei=t=>reihe.get(t)
  for(let i=0;i<=20;i++)assert(bei(i/20),wo+' · Stellung fehlt '+i)
  const A=bei(ab).c,B=bei(an).c
  const v=B.clone().sub(A).divideScalar(dauer)
  v.y+=.5*g*dauer
  const w=v.clone()
  w.y-=g*dauer
  assert(v.y>0&&w.y<0&&v.y**2/(2*g)>=hub,wo+' · Flugrichtung oder Höhe')
  if(vor)assert(B.z-A.z>=vor,wo+' · Sprungweite')
  if(quer)assert((A.x-B.x)*s>=quer,wo+' · Seitenwechsel')
  const zeiten=[...reihe.keys()]
  const einzeln=s===1?[true,false]:[false,true]
  const paar=[true,true]
  let fehler=0,schwerkraft=0,luft=Infinity
  for(const [j,t] of zeiten.entries()){
    if(j)assert(t>zeiten[j-1],wo+' · Reihenfolge')
    const {c,fuss,reserve}=bei(t)
    const kontakt=fuss.map(p=>p.traegt)
    assert(fuss.every(p=>Number.isFinite(p.y)&&p.y>=-.00001),wo+' · Schuh unter Boden '+t)
    if(t<=ab||t>=an){
      assert(reserve>.004,wo+' · Stützreserve '+t)
      const soll=t>=an?(ende==='ein'?einzeln:ende==='gegen'?[...einzeln].reverse():paar):
        start==='paar'||start==='wechsel'&&t<=.16?paar:einzeln
      assert.deepEqual(kontakt,soll,wo+' · falsche Lastseite '+t)
      continue
    }
    assert(!kontakt.some(Boolean),wo+' · Bodenkontakt im Flug '+t)
    luft=Math.min(luft,...fuss.map(p=>p.y))
    const dt=dauer*(t-ab)/(an-ab)
    const soll=A.clone().addScaledVector(v,dt)
    soll.y-=.5*g*dt**2
    fehler=Math.max(fehler,c.distanceTo(soll))
    const l=zeiten[j-1],r=zeiten[j+1]
    const links=(c.y-bei(l).c.y)/(t-l),rechts=(bei(r).c.y-c.y)/(r-t)
    schwerkraft=Math.max(schwerkraft,Math.abs(2*(links-rechts)/(r-l)*((an-ab)/dauer)**2-g))
  }
  assert(luft>.0002&&fehler<.001&&schwerkraft<.01,wo+' · Wurfparabel oder Bodenfreiheit '+[fehler,schwerkraft,luft])
  assert(bei(zeiten[zeiten.indexOf(ab)-1]).c.y<A.y&&bei(zeiten[zeiten.indexOf(an)+1]).c.y<B.y&&bei(1).c.y<B.y-.02,wo+' · Abdruck oder Abfederung')
  // Punktmassenmodell mit Ruhe an den beiden Enden. Integration
  // von (r × F) um den Bodenursprung. Der vertikale Bodenimpuls
  // muss positiv sein und sein Druckmittelpunkt im tatsächlich
  // verfügbaren Kontaktpolygon der jeweiligen Phase liegen.
  function impuls(von,bis,v0,v1){
    const ts=zeiten.filter(t=>von<=t&&t<=bis)
    const T=(bis-von)*dauer/(an-ab),J=g*T+v1.y-v0.y
    assert(J>0,wo+' · negativer Bodenimpuls')
    const p=new Vector3()
    for(const a of ['x','z']){
      const moment=(c,u)=>c[a]*u.y-c.y*u[a]
      let m=moment(bei(bis).c,v1)-moment(bei(von).c,v0)
      for(let i=1;i<ts.length;i++){
        const l=ts[i-1],r=ts[i]
        m+=.5*g*T*(r-l)/(bis-von)*(bei(l).c[a]+bei(r).c[a])
      }
      p[a]=m/J
    }
    const rand=abstand(ts.flatMap(t=>bei(t).flaeche),p)
    assert(rand>.004,wo+' · Druckmittelpunkt ab '+von+' · '+rand)
    return {J,rand,p}
  }
  return {fehler,schwerkraft,luft,v,w,abdruck:impuls(0,ab,new Vector3(),v),fang:impuls(an,1,w,new Vector3())}
}
