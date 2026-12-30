import assert from 'node:assert/strict'
import {Vector3,Matrix4} from 'three'
import {posen} from './posen.mjs'
import {einarmig,handab,inLuft} from './stuetzen.mjs'
const eintraege=()=>posen.filter?posen.map(p=>[p.id,p]):Object.entries(posen)
const vierer=new Set(eintraege().filter(([,p])=>p.stuetze?.boden==='vier').map(([i])=>i))
const haendeluft=new Set(eintraege().filter(([,p])=>p.stuetze?.boden==='haende'&&p.stuetze.hand==='beide'&&p.stuetze.luft).map(([i])=>i))

import {fingerprobe,tragt} from './querschnitt.mjs'
// Die Tragfähigkeit wird an der Haut der tragenden Hand vermessen.
// Zulässig ausschließlich beim Handwechsel im freien Handstand ohne Gerät.
const druckpaare=new Set(),gemessenePaare=new WeakMap()
for(const [id,p] of eintraege())if(p.druckflaechen!==undefined){
  const g=p.stuetze
  assert(p.druckflaechen==='Ballen und Daumenkuppe'&&g?.boden==='haende'&&g.hand==='beide'&&g.luft&&
    Object.keys(g).every(k=>['boden','hand','luft'].includes(k))&&!p.wandkontakt&&!p.tritt&&!p.sprung&&!p.bank&&!p.wand&&p.einseitig&&haendeluft.has(id)&&!einarmig(id),id+' · Druckflächen nur beim freien Handwechsel')
  druckpaare.add(id)
}
export const hatDruckfelder=pose=>druckpaare.has(pose)
export function messeDruckfelder(haut,d,pose,s,t,wo,schuhe,schwerpunkt,stuetzabstand){
  assert(hatDruckfelder(pose)&&schuhe instanceof Set&&schuhe.size===0&&!gemessenePaare.has(schuhe),wo+' · Fremdauflage')
  for(const {arm:{W,S},bein:{F,H}} of d.seiten)
    assert(F.y>H.y&&H.y>S.y&&S.y>W.y,wo+' · Linie im freien Handstand')
  const paar=handdruckwechsel(haut,d,pose,s,t,wo,schwerpunkt,stuetzabstand)
  gemessenePaare.set(schuhe,{pose,s,t,paar})
}
function hautauflagen(gewicht,pose,t,s,schuhe,wo){
  if(!druckpaare.has(pose))return gewicht
  const messung=gemessenePaare.get(schuhe)
  assert(messung&&messung.pose===pose&&messung.t===t&&messung.s===s&&schuhe.size===0&&!schuhe.zehenwand,wo+' · Aktueller Drucknachweis fehlt')
  const {paar}=messung
  if(!paar){
    assert(!inLuft(pose,true,t)&&!inLuft(pose,false,t)&&gewicht.length===2&&[1,-1].every(j=>gewicht.some(d=>d.id==='hand'+j&&d.tiefe>0)),wo+' · Beide Hände müssen tragen')
    return gewicht
  }
  assert(gewicht.length===1&&gewicht[0].id==='hand'+paar.tragend&&gewicht[0].tiefe>0&&paar.reserve>.004,wo+' · Tragende Hand oder Druckreserve')
  // Gezählt werden die zwingend belasteten, getrennten Flächen. Der
  // Sammeldruck derselben Hand wird nicht nochmals als Auflage gezählt.
  const felder=[paar.ballen,paar.daumen]
  for(const x of felder)assert(x.flaeche>0&&x.punkte>=3&&x.ohne<-.004&&x.anteil>0&&x.anteil<1,wo+' · Belastung nicht nachgewiesen')
  return felder
}


// Druckflächen im freien Handstand. Alle Koordinaten in Metern.
// Das vollständige Dreiecksnetz der Stützhand wird an der Kontaktgrenze
// geschnitten. Eine günstige Wahl zweier Messpunkte genügt nicht.
function kontaktflaechen(P,flaechen,X,wo,stuetzabstand){
  const h=.0002,N=P.length
  const verband=Int32Array.from({length:N},(_,i)=>i),naht=new Map()
  function gruppe(i){while(i!==verband[i]){verband[i]=verband[verband[i]];i=verband[i]}return i}
  function verbinden(i,j){verband[gruppe(j)]=gruppe(i)}
  for(const [i,p] of P.entries()){
    assert(Number.isFinite(p.x+p.y+p.z+p.druck),wo+' · Hand nicht messbar')
    if(p.y>h)continue
    assert(p.y>=-.0001,wo+' · Hand unter dem Boden')
    const schluessel=[p.x,p.y,p.z].map(x=>x.toFixed(12)).join(':')
    if(naht.has(schluessel))verbinden(i,naht.get(schluessel))
    else naht.set(schluessel,i)
  }
  for(const dreieck of flaechen){
    const e=dreieck.filter(i=>P[i].y<=h)
    for(let j=1;j<e.length;j++)verbinden(e[0],e[j])
  }
  const teile=new Map()
  for(let i=0;i<N;i++)if(P[i].y<=h){
    const t=gruppe(i)
    if(!teile.has(t))teile.set(t,{innen:[],druck:[],rand:[],flaeche:0})
    const d=teile.get(t);d.innen.push(P[i])
    if(P[i].druck<127)d.druck.push(P[i])
  }
  for(const e of flaechen){
    const i=e.find(j=>P[j].y<=h)
    if(i===undefined)continue
    const d=teile.get(gruppe(i)),q=[]
    for(let j=0;j<3;j++){
      const a=P[e[j]],b=P[e[(j+1)%3]]
      if(a.y<=h)q.push(a)
      if((a.y<=h)!==(b.y<=h)){
        const k=(h-a.y)/(b.y-a.y)
        q.push({x:a.x+k*(b.x-a.x),z:a.z+k*(b.z-a.z)})
      }
    }
    const a=q[0]
    for(let j=2;j<q.length;j++){
      const b=q[j-1],c=q[j]
      d.flaeche+=Math.abs((b.x-a.x)*(c.z-a.z)-(c.x-a.x)*(b.z-a.z))*.5
    }
    d.rand.push(...q)
  }
  const inseln=Array.from(teile.values()),ballen=inseln.filter(d=>d.innen.some(p=>/^(wrist|metacarpal)/.test(p.knochen))),daumen=inseln.filter(d=>d.innen.some(p=>p.knochen.startsWith('finger1-3_')))
  assert(ballen.length===1&&daumen.length===1&&ballen[0]!==daumen[0],wo+' · Handballen und Daumenkuppe nicht getrennt')
  const B=ballen[0],D=daumen[0]
  assert(B.druck.some(p=>/^(wrist|metacarpal)/.test(p.knochen))&&D.druck.some(p=>p.knochen.startsWith('finger1-3_')),wo+' · Kompression an beiden Auflagen erforderlich')
  const daten=[B,D].map(d=>{
    assert(d.druck.length>=3&&d.flaeche>0,wo+' · Druckfläche fehlt')
    const rest=inseln.filter(e=>d!==e).flatMap(e=>e.rand)
    const ohne=stuetzabstand(rest,X)
    // Vollständige verbleibende Fläche, auch die nicht eingedrückten
    // Zwischenbereiche und ALLE übrigen Finger dürfen als Gegenprobe tragen.
    assert(Number.isFinite(ohne)&&ohne<-.004,wo+' · Einzelauflage nicht zwingend')
    const arm=Math.max(...d.rand.map(q=>Math.hypot(X.x-q.x,X.z-q.z)))
    const anteil=(-ohne)/(arm-ohne)
    assert(anteil>0&&anteil<1,wo+' · Kraftanteil ohne Nachweis')
    return {flaeche:d.flaeche,punkte:d.druck.length,ohne,anteil}
  })
  // Dagegen im positiven Nachweis ausschließlich komprimierte Knoten beider Flächen.
  const reserve=stuetzabstand([...B.druck,...D.druck],X)
  assert(reserve>.004&&Number.isFinite(reserve),wo+' · Druckmittelpunkt außerhalb der Stützfläche')
  assert(daten[0].anteil+daten[1].anteil<=1,wo+' · Lastverteilung')
  return {ballen:daten[0],daumen:daten[1],reserve}
}


// Druckflächen werden gemeinsam mit dem tatsächlich tragenden Fuß- und
// Handkontakt am aktuellen Hautnetz bestimmt. Die übrigen Prüfungen des
// Handstands und des Handwechsels laufen für diese Bewegung vollständig.
const palmennetze=new WeakMap()
function drucknetz(haut,seite){
  const g=haut.geometry.attributes,ix=haut.geometry.index.array
  const w=new Map(),rand=new Set(),liste=[]
  const knochen=i=>haut.skeleton.bones[g.skinIndex.getX(i)].name
  for(let i=0;i<g.position.count;i++){
    const n=knochen(i)
    if(n.endsWith('_'+seite)&&/^(wrist|metacarpal\d*|finger\d-\d)_/.test(n))w.set(i,w.size)
  }
  for(let j=0;j<ix.length;j+=3){
    const e=[ix[j],ix[j+1],ix[j+2]]
    if(!e.some(i=>w.has(i)))continue
    for(const i of e)if(!w.has(i))rand.add(i)
    liste.push(e)
  }
  assert(w.size&&rand.size&&liste.length,'Unvollständige Handfläche')
  for(const i of rand)w.set(i,w.size)
  const punkte=Array.from(w.keys(),i=>({i,knochen:knochen(i),aussen:rand.has(i)}))
  return {punkte,dreiecke:liste.map(e=>e.map(i=>w.get(i))),kuppen:fingerprobe(haut,seite)}
}
function handdruckwechsel(haut,d,pose,s,t,wo,schwerpunkt,stuetzabstand){
  const aktiv=inLuft(pose,true,t),gegen=inLuft(pose,false,t)
  if(!aktiv&&!gegen)return null
  assert(aktiv!==gegen&&(s===1||s===-1),wo+' · Keine eindeutige Stützseite')
  const tragend=aktiv?-s:s,seite=tragend>0?'L':'R'
  const netz=palmennetze.get(haut)||{}
  if(!palmennetze.has(haut))palmennetze.set(haut,netz)
  const {punkte,dreiecke,kuppen}=netz[seite]??=drucknetz(haut,seite)
  const g=haut.geometry.attributes,p=new Vector3()
  for(const a of punkte){
    haut.getVertexPosition(a.i,p).applyMatrix4(haut.matrixWorld)
    if(a.aussen)assert(p.y>.001,wo+' · Rand der Hand liegt nicht frei')
    a.x=p.x;a.y=p.y;a.z=p.z;a.druck=g._unterhaut.array[4*a.i+2]
  }
  const druck=kuppen(d.k)
  for(let j=1;j<=5;j++)assert(tragt(druck,j),wo+' · Druck der Fingerkuppe '+j+' fehlt')
  const X=schwerpunkt(d).applyMatrix4(haut.matrixWorld)
  return {...kontaktflaechen(punkte,dreiecke,X,wo,stuetzabstand),tragend}
}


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
  const einarm=pose==='plank_zug'?'gegen':einarmig(pose)
  if(einarm){
    // Einarmiger Stütz: genau eine Hand und beide Vorfüße tragen. plank_zug: die Hand der Gegenseite, sonst nach dem Poseneintrag.
    assert([1,-1].includes(richtung)&&schuhe instanceof Set,wo+' · Lastseite fehlt')
    assert(schuhe.size===2&&schuhe.has('foot_L')&&schuhe.has('foot_R'),wo+' · Vorfuß fehlt')
    assert(gewicht.length===1&&gewicht[0].id==='hand'+(einarm==='akt'?richtung:-richtung)&&gewicht[0].tiefe>0,wo+' · Stützhand oder Fremdkontakt')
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
  if(handab(pose,t))gewicht=gewicht.filter(o=>!/^hand/.test(o.id))
  gewicht=gewicht.filter(o=>!/^hand-?1$/.test(o.id)||!inLuft(pose,o.id==='hand'+richtung,t))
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
  // Halber Kniestand (Freigabe 25.12.2026): Nur beim Eintrag "stuetze":{"boden":"vier"} zählt ein aufstehender Schuh als zweite Auflage.
  // Eine Druckstelle aus Haut muss bleiben, das Gleichgewicht prüft bodenprobe unverändert.
  if(vierer.has(pose)&&gewicht.length===1&&gewicht[0].tiefe>0&&schuhe instanceof Set&&schuhe.size>0)return
  // Umsetzen einer Hand im Stütz auf Händen und Füßen (27.12.2026): Nur beim Eintrag "boden":"haende" mit "luft" zählen beide aufstehenden Schuhe zusammen
  // als zweite Auflage. Die andere Hand muss drücken, beide Schuhe müssen stehen, das Gleichgewicht prüft bodenprobe unverändert.
  if(haendeluft.has(pose)&&gewicht.length===1&&/^hand/.test(gewicht[0].id)&&gewicht[0].tiefe>0&&schuhe instanceof Set&&schuhe.has('foot_L')&&schuhe.has('foot_R'))return
  // Auflage auf der Slackline (Freigabe 25.12.2026): Die in koerpertest.mjs gemessenen Stellen auf dem Band und die Schuhe zählen neben den
  // Druckstellen am Boden. Es bleiben mindestens zwei Auflagen nötig.
  const mitBand=schuhe instanceof Set&&[...schuhe].some(n=>n.startsWith('band_'))
  // Zwei gemessene Schuhspitzen mit positiver gemeinsamer Wandreaktion
  // zählen zusammen einmal. Die Stützhand muss tatsächlich Druck tragen.
  const wandpaar=schuhe?.zehenwand
  if(wandpaar){
    assert(!mitBand&&schuhe.size===0&&haendeluft.has(pose),wo+' · Widersprüchliche Wandauflage')
    assert(wandpaar.kraft>0&&wandpaar.kraft<=.5&&wandpaar.reserve>.004,wo+' · Wandkraft oder Gleichgewicht')
    assert(gewicht.length===1&&gewicht[0].id==='hand'+wandpaar.tragend&&gewicht[0].tiefe>0,wo+' · Stützhand an der Wand')
  }
  const flaechen=hautauflagen(gewicht,pose,t,richtung,schuhe,wo)
  assert(flaechen.length+(mitBand?schuhe.size:0)+(wandpaar?1:0)>=2,wo+' · Auflagen fehlen')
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

// Weitere Sprünge stehen im Poseneintrag: "sprung":{"ab","an","dauer","start","ende","vor","quer","hub"}, dieselben Felder wie oben,
// oder eine Liste solcher Einträge für mehrere Flugphasen hintereinander (Tiefensprung).
// Der Eintrag nennt nur den Sollablauf. sprungfolge prüft ihn an der Bahn: freier Fall mit 9,81 m/s² über genau diese Dauer,
// in der Luft trägt nichts, davor und danach die normale Standreserve, Abdruck und Abfedern im Druckmittelpunkt.
export const LAENGSTER_FLUG=.65
const raster=t=>Number.isFinite(t)&&Math.abs(t*20-Math.round(t*20))<1e-9
for(const [i,p] of eintraege()){
  if(!p.sprung)continue
  assert(!sprungplan.has(i),i+' · Sprung · steht schon in der Liste')
  const liste=Array.isArray(p.sprung)?p.sprung:[p.sprung]
  assert(liste.length>0,i+' · Sprung · leer')
  for(const [j,q] of liste.entries()){
    assert.deepEqual(Object.keys(q).sort(),['ab','an','dauer','ende','hub','quer','start','vor'],i+' · Sprung · Felder')
    assert(raster(q.ab)&&raster(q.an)&&q.ab>=.1&&q.an<=.95&&q.an-q.ab>=.1-1e-9,i+' · Sprung · Zeitpunkte')
    assert(q.dauer>=.15&&q.dauer<=LAENGSTER_FLUG,i+' · Sprung · Flugdauer')
    assert(['paar','ein','wechsel'].includes(q.start)&&['paar','ein','gegen'].includes(q.ende),i+' · Sprung · Füße')
    assert([q.vor,q.quer,q.hub].every(x=>Number.isFinite(x)&&x>=0),i+' · Sprung · Weg')
    if(j){
      const v=liste[j-1]
      // Zwischen zwei Flügen liegt mindestens eine Stellung mit normaler Standprüfung, dazu Landung und Abdruck selbst
      assert(q.ab-v.an>=.1-1e-9,i+' · Sprung · keine Standphase zwischen den Flügen')
      assert(q.start===v.ende&&q.start==='paar',i+' · Sprung · Füße zwischen den Flügen')
      assert(Math.abs(q.dauer/(q.an-q.ab)/(v.dauer/(v.an-v.ab))-1)<.01,i+' · Sprung · Zeitmaß der Flüge verschieden')
    }
  }
  sprungplan.set(i,Array.isArray(p.sprung)?{liste:liste.map(q=>({...q}))}:{...p.sprung})
}
export const imFlug=(plan,t)=>!!plan&&(plan.liste??[plan]).some(q=>t>q.ab&&t<q.an)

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

// Mehrere Flüge: Jeder wird für sich mit denselben Grenzen geprüft wie ein einzelner. Der Bodenkontakt dazwischen
// überträgt den Impuls von der Landung in den nächsten Abdruck, sein Druckmittelpunkt muss in der Standfläche liegen.
function sprungreihe(plan,reihe,s,abstand,wo){
  const g=9.81,L=plan.liste,bei=t=>reihe.get(t),zeiten=[...reihe.keys()]
  for(let i=0;i<=20;i++)assert(bei(i/20),wo+' · Stellung fehlt '+i)
  for(const [j,t] of zeiten.entries())if(j)assert(t>zeiten[j-1],wo+' · Reihenfolge')
  const mass=L[0].dauer/(L[0].an-L[0].ab)
  const werte=L.map(({ab,an,dauer,hub,vor,quer},n)=>{
    const A=bei(ab).c,B=bei(an).c,v=B.clone().sub(A).divideScalar(dauer)
    v.y+=.5*g*dauer
    const w=v.clone();w.y-=g*dauer
    assert(v.y>0&&w.y<0&&v.y**2/(2*g)>=hub,wo+' · Flugrichtung oder Höhe '+n)
    if(vor)assert(Math.abs(B.z-A.z)>=vor,wo+' · Sprungweite '+n)
    if(quer)assert((A.x-B.x)*s>=quer,wo+' · Seitenwechsel '+n)
    let fehler=0,schwerkraft=0,luft=Infinity
    for(const [j,t] of zeiten.entries()){
      if(!(t>ab&&t<an))continue
      const {c,fuss}=bei(t)
      assert(!fuss.some(p=>p.traegt),wo+' · Bodenkontakt im Flug '+t)
      luft=Math.min(luft,...fuss.map(p=>p.y))
      const dt=dauer*(t-ab)/(an-ab),soll=A.clone().addScaledVector(v,dt);soll.y-=.5*g*dt**2
      fehler=Math.max(fehler,c.distanceTo(soll))
      const l=zeiten[j-1],r=zeiten[j+1],links=(c.y-bei(l).c.y)/(t-l),rechts=(bei(r).c.y-c.y)/(r-t)
      schwerkraft=Math.max(schwerkraft,Math.abs(2*(links-rechts)/(r-l)*((an-ab)/dauer)**2-g))
    }
    assert(luft>.0002&&fehler<.001&&schwerkraft<.01,wo+' · Wurfparabel oder Bodenfreiheit '+[n,fehler,schwerkraft,luft])
    assert(bei(zeiten[zeiten.indexOf(ab)-1]).c.y<A.y&&bei(zeiten[zeiten.indexOf(an)+1]).c.y<B.y,wo+' · Abdruck oder Abfederung '+n)
    return {v,w,A,B,fehler,schwerkraft,luft}
  })
  assert(bei(1).c.y<werte.at(-1).B.y-.02,wo+' · Abfederung am Ende')
  for(const t of zeiten){
    if(imFlug(plan,t))continue
    const {fuss,reserve}=bei(t)
    assert(fuss.every(p=>Number.isFinite(p.y)&&p.y>=-.00001&&p.traegt),wo+' · Fußkontakt fehlt '+t)
    assert(reserve>.004,wo+' · Stützreserve '+t)
  }
  const impuls=(von,bis,v0,v1)=>{
    const ts=zeiten.filter(t=>von<=t&&t<=bis),T=(bis-von)*mass,J=g*T+v1.y-v0.y,p=new Vector3()
    assert(J>0,wo+' · negativer Bodenimpuls')
    for(const a of ['x','z']){
      const moment=(c,u)=>c[a]*u.y-c.y*u[a]
      let m=moment(bei(bis).c,v1)-moment(bei(von).c,v0)
      for(let i=1;i<ts.length;i++)m+=.5*g*T*(ts[i]-ts[i-1])/(bis-von)*(bei(ts[i-1]).c[a]+bei(ts[i]).c[a])
      p[a]=m/J
    }
    const rand=abstand(ts.flatMap(t=>bei(t).flaeche),p)
    assert(rand>.004,wo+' · Druckmittelpunkt ab '+von+' · '+rand)
    return {J,rand,p}
  }
  const null0=()=>new Vector3()
  return {phasen:werte,stoesse:[impuls(0,L[0].ab,null0(),werte[0].v),...L.slice(1).map((q,n)=>impuls(L[n].an,q.ab,werte[n].w,werte[n+1].v)),impuls(L.at(-1).an,1,werte.at(-1).w,null0())]}
}

export function sprungfolge(plan,reihe,s,abstand,wo){
  if(plan.liste)return sprungreihe(plan,reihe,s,abstand,wo)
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

// Sprung im Stütz (Freigabe 25.12.2026, Nr. 236 bis 238): Die Hände bleiben fest am Boden, beide Füße fliegen.
// Poseneintrag "fussflug":{"ab":0.3,"an":0.7,"dauer":0.35} oder eine Liste davon, dazu "stuetze":{"boden":"haende","hand":"beide"}.
// Statt der ruhenden Projektion gilt im Flug der dynamische Druckmittelpunkt aus den Teilmassen:
//   p = Σ w·[(ÿ+g)·x − ẍ·y] / Σ w·(ÿ+g), Beschleunigungen aus den Nachbarstellungen über die eingetragene Dauer.
// Er muss in jeder Flugstellung mit derselben Mindestreserve in der Fläche der Hände liegen, und die Kraft am Boden muss nach oben zeigen.
export const fussflug=new Map()
for(const [i,p] of eintraege()){
  if(!p.fussflug)continue
  const liste=Array.isArray(p.fussflug)?p.fussflug:[p.fussflug]
  assert(liste.length>0&&!p.sprung&&!p.bank,i+' · Fußflug · leer oder mit Sprung oder Bank')
  assert(p.stuetze?.boden==='haende'&&p.stuetze?.hand==='beide',i+' · Fußflug · nur mit beiden Händen am Boden')
  for(const [j,q] of liste.entries()){
    assert.deepEqual(Object.keys(q).sort(),['ab','an','dauer'],i+' · Fußflug · Felder')
    // Mindestens fünf Stellungen im Flug, sonst sind die Beschleunigungen nicht belastbar
    assert(raster(q.ab)&&raster(q.an)&&q.ab>=0&&q.an<=1&&q.an-q.ab>=.3-1e-9,i+' · Fußflug · Zeitpunkte')
    assert(q.dauer>=.15&&q.dauer<=LAENGSTER_FLUG,i+' · Fußflug · Dauer')
    if(j)assert(q.ab-liste[j-1].an>=.1-1e-9,i+' · Fußflug · keine Standphase dazwischen')
  }
  fussflug.set(i,liste.map(q=>({...q})))
}
export const imFussflug=(pose,t)=>!!fussflug.get(pose)?.some(q=>t>q.ab&&t<q.an)
export function fussfluglage(haut,d,schwerpunkt,sohlen,flaeche){
  const teile=[],p=new Vector3();let y=Infinity
  schwerpunkt(d,(ort,w)=>teile.push([ort.clone().applyMatrix4(haut.matrixWorld),w]))
  for(const n of ['L','R'])haut.skeleton.getBoneByName('foot_'+n).getObjectByName('Schuh'+n).traverse(o=>{
    if(o.isMesh)for(let i=0;i<o.geometry.attributes.position.count;i++)y=Math.min(y,o.getVertexPosition(i,p).applyMatrix4(o.matrixWorld).y)
  })
  return {teile,schuhe:sohlen.size,y,flaeche:flaeche.map(q=>({...q}))}
}
export function fussflugfolge(pose,reihe,abstand,wo){
  const g=9.81,zeiten=[...reihe.keys()],bei=t=>reihe.get(t),aus=[]
  for(let i=0;i<=20;i++)assert(bei(i/20),wo+' · Stellung fehlt '+i)
  for(const {ab,an,dauer} of fussflug.get(pose)){
    assert(bei(ab).schuhe===2&&bei(an).schuhe===2,wo+' · Fußflug beginnt und endet mit beiden Füßen am Boden')
    const innen=zeiten.filter(t=>t>ab&&t<an);let kleinste=Infinity,kraft=Infinity
    for(const t of innen){
      const q=bei(t),j=zeiten.indexOf(t),v=bei(zeiten[j-1]),n=bei(zeiten[j+1])
      assert(q.schuhe===0&&q.y>.0002,wo+' · Fuß berührt im Flug den Boden '+t)
      const h1=dauer*(t-zeiten[j-1])/(an-ab),h2=dauer*(zeiten[j+1]-t)/(an-ab),m=new Vector3();let N=0
      q.teile.forEach(([r,w],i)=>{
        const a=n.teile[i][0].clone().sub(r).divideScalar(h2).sub(r.clone().sub(v.teile[i][0]).divideScalar(h1)).multiplyScalar(2/(h1+h2))
        N+=w*(a.y+g);m.x+=w*((a.y+g)*r.x-a.x*r.y);m.z+=w*((a.y+g)*r.z-a.z*r.y)
      })
      assert(N>0,wo+' · Kraft am Boden zeigt nicht nach oben '+t+' · '+N)
      const rand=abstand(q.flaeche.map(x=>({...x})),m.divideScalar(N))
      assert(rand>.004,wo+' · Druckmittelpunkt außerhalb der Hände '+t+' · '+rand)
      kleinste=Math.min(kleinste,rand);kraft=Math.min(kraft,N)
    }
    aus.push({kleinste,kraft})
  }
  return aus
}
