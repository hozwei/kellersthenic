// Stand: 26.12.2026
// Weitere Stützen in der Prüfung freier Haltungen: feste Stange, Hang, Führung und Rückenlage am Boden.
//
// Der Poseneintrag in posen.mjs beschreibt den Aufbau mit genau einem der Felder:
//   "stuetze":{"fest":"beide|akt|gegen"}   Hände umfassen eine gesperrte Stange oder einen festen Griff.
//             Sie hält in jeder Richtung. Ob das reicht, entscheidet die Kräftebilanz mit den Füßen. Die Griffe dürfen nicht wandern.
//             Mit einer Bank (Feld "bank") zusammen dürfen die Füße auch auf dem Polster statt am Boden stehen, siehe griffbankreserve.
//   "stuetze":{"hang":"beide|akt|gegen"}   Hang ohne Bodenkontakt. Der Schwerpunkt liegt unter den Griffen.
//   "stuetze":{"fuehrung":true}            Die Schiene der geführten Stange hält nur waagerecht in Längsrichtung,
//             höchstens mit 0,15 des Körpergewichts. Das Gewicht tragen allein die Füße.
//   "stuetze":{"boden":"ruecken"}          Rückenlage am Boden, die Haut zählt mit zur Stützfläche.
//   "stuetze":{"boden":"knie"}             Hoher Kniestand, Knie und Schienbeine zählen mit. Beide Knie müssen aufliegen.
//   "stuetze":{"boden":"seite|bauch|sitz"} Seitlage, Bauchlage, Sitz: Die Haut zählt mit. Hüfte, Becken oder Gesäß müssen aufliegen.
//   "stuetze":{"boden":"vier"}             Vierfüßler und halber Kniestand mit Handstütz: Die Haut zählt mit. Mindestens ein Knie muss aufliegen.
//   "stuetze":{"boden":"haende"}           Nur die Hände tragen (Stützwaage, Frosch, Handstand), dazu Füße, soweit sie aufstehen.
//   Zu boden darf "hand":"beide|akt|gegen" kommen: Diese Handflächen liegen auf und tragen. Für sie gilt die Prüfung der Handauflage
//             in koerpertest.mjs mit denselben Grenzen wie bei den dort fest genannten Übungen.
//   Vierte Fassung, dazu je eines der Zusatzfelder, das Gleichgewicht rechnet dann immer die Kräftebilanz:
//   "sprosse":{"schuh:akt":[y,z],"schuh:gegen":[y,z]}   Der Schuh steht auf einer Sprosse der Wand oder liegt mit der Ferse unter ihr. Achse der Sprosse
//             längs x, Mitte bei y und z in m, ein dritter Wert ist z für die Frau. Querschnitt oval nach dem Modell sprossen_l.glb.
//             Der Schuh berührt höchstens 1 mm darüber und 0,1 mm darin, auf mindestens 3 cm Breite, und bleibt am Ort.
//   "ab":0.8   Nur mit "hand": Die Hände kommen erst in der Bewegung am Boden an. Ab diesem Zeitpunkt müssen sie flach aufliegen und tragen, mit denselben
//             Grenzen wie bei "hand" allein. Davor gelten die Grenzen einer freien Hand.
//   "gurt":{"haken":[x,y,z],"hand":"beide|akt|gegen"}   Ringe an Gurten: Der Haken der linken Hand steht fest, der rechte liegt spiegelbildlich, ein vierter Wert
//             ist y für die Frau. Der Abstand vom Haken zum Griff bleibt gleich, der Gurt zieht nur nach oben in seiner Richtung.
//   Fünfte Fassung:
//   "faust":"beide|akt|gegen"   Nur mit boden, statt "hand": Die Fäuste tragen. Grundglieder von Zeige- und Mittelfinger liegen auf, das Handgelenk ist gerade,
//             die Finger sind geschlossen, Handwurzel und Handfläche sind frei, die Faust wandert nicht.
//   "luft":{"hand:akt":[[0.2,0.4]],"hand:gegen":[[0.6,0.8]]}   Nur mit "fest":"beide", "hang":"beide" oder boden und "hand":"beide": Umgreifen. In diesen Zeiträumen löst sich
//             die Hand und trägt nicht, die andere muss tragen. Die Zeiträume beider Hände überschneiden sich nicht. Ein Zeitraum bis 1 endet in der Luft, der Rückweg des Films bringt die Hand zurück. Am neuen Ort gilt wieder das Wanderverbot.
//   "wand":true   Nur mit "boden":"haende": Die Schuhe lehnen an der Wand der Bahn (Feld wand mit last:true). Die Wand schiebt nur waagerecht, gerechnet wie bei den
//             Übungen im Stand an der Wand (stuetzabstand, höchstens halbes Körpergewicht).
//   "sprosse":{"schuh:akt":[[0,0.3,0.42,-1.05],[0.36,1,0.57,-1.05]]}   Der Schuh setzt um: je Zeitraum [von,bis,y,z(,z Frau)], dazwischen in der Luft.
//   "gleitet":true   Nur mit "boden":"haende" und "hand":"beide": Beide Vorfüße gleiten zusammen geradeaus auf einer Unterlage.
//   "abstoss":[ab,an]   Nur mit "fest":"beide": Absprung aus dem Stand in den Stütz. Bis ab steht mindestens ein Fuß, ab an ruht der Körper wie bei hang über den Griffen.
//   "griff_w":[0.083,0.032]   Lage der Stange in der Hand der Frau, wenn sie um den Schaft rollt: Abstand von der Handwurzel zu den Fingern und aus der Handfläche in m.
//   "bandzug":[x,y,z(,y Frau)]   Beide Hände halten ein Band, dessen Anker dort liegt. Es zieht nur zum Anker, je Hand höchstens mit 0,15 Körpergewicht, ein Fuß muss stehen.
//   "boden":"ruecken","fest":"beide"   Schultergürtel am Boden, beide Hände halten einen festen Griff.
//   "fest":"beide","frei":true   Freie Fahne: Ohne Fuß am Boden halten beide Hände mindestens 50 cm übereinander, Handkraft und Drehung um die Hände sind begrenzt.
//   "rollsitz":[y(,y Frau)]   Rudergerät: Das Gesäß liegt auf dem Rollsitz mit der Oberkante y, die Füße sind auf den Platten festgeschnallt.
//   "rollt":0.181   Nur mit "boden":"knie": Beide Hände drücken auf eine Stange, deren Scheiben (Radius in m) am Boden rollen (Rollout). Sie trägt nur senkrecht nach oben.
//   "gurt":{"haken":[x,y,z],"fuss":"beide|akt|gegen","auflage":[x,y,z]}   Fuß statt Hand im Ring. auflage: Mitte des Rohrs am linken Fuß in m vom Knöchel aus, im Schuh gemessen
//             (y nach oben, z zu den Zehen), drei weitere Werte gelten für die Frau. Haken, Länge des Gurts und Zug wie bei der Hand.
//   "lehne":[z,zFrau]   Nur mit "hang": Der obere Rücken lehnt an den Sprossen der Wand (Mitte bei z). Sie schieben nur waagerecht, höchstens mit dem halben Körpergewicht.
import assert from 'node:assert/strict'
import {Vector3,Quaternion} from 'three'
import {posen} from './posen.mjs'
const ZUSATZ=['rollsitz','frei','bandzug','abstoss','griff_w','lehne','sprosse','gurt','ab','faust','luft','wand','rollt','gleitet'],SCHUH=/^schuh:(akt|gegen)$/,HAND=/^hand:(akt|gegen)$/
// Halbachsen der Sprosse: nach oben und nach vorn, gemessen am Modell
// Schuhe an der Wand im Stütz auf den Händen: Es lehnen nur die Schuhe an, und die Bahn muss die Wandlast selbst angeben
export function wandstuetze(haut,wand,wo){
  const w=wandLesen(haut)
  assert(wand&&w?.last===true,wo+' · Stütze an der Wand ohne Wandlast')
  assert(w.kontakte.length&&w.kontakte.every(n=>/^Schuh[LR]$/.test(n))&&!w.gewichte&&!w.tuch,wo+' · An der Wand lehnen nur die Schuhe')
  for(const [n,a] of Object.entries(wand.abstand))assert(/^Schuh/.test(n)||a>.001,wo+' · Körper an der Wand '+n)
}
export const SPROSSE={hoch:.021,tief:.016}
const GURT=.006,BREIT=.03
import {bilanz,rand} from './kraftbilanz.mjs'
import {wandLesen} from './wand.mjs'

// Die Griffmitte wird aus der Hand geschätzt. Rollt die Hand um den Schaft, wandert der Schätzwert einige Millimeter.
// Den genauen Griff (0,5 mm) prüft der Film.
const WANDERN=.006,HANG=.012,FUEHRUNG=.15,BANDZUG=.15
const eintraege=new Map(posen.filter?posen.filter(p=>p.stuetze).map(p=>[p.id,p.stuetze]):Object.entries(posen).filter(([,p])=>p.stuetze).map(([i,p])=>[i,p.stuetze]))
for(const [i,s] of eintraege){
  const k=Object.keys(s).filter(x=>!ZUSATZ.includes(x))
  if(s.sprosse)assert(Object.keys(s.sprosse).length&&Object.entries(s.sprosse).every(([n,q])=>SCHUH.test(n)&&(Array.isArray(q[0])?q.every((a,j)=>[4,5].includes(a.length)&&a.every(Number.isFinite)&&a[0]>=0&&a[1]<=1&&a[1]-a[0]>=.05&&(!j||a[0]-q[j-1][1]>=.02)):[2,3].includes(q.length)&&q.every(Number.isFinite))),i+' · Stütze · Sprosse je Schuh [y,z] oder [[von,bis,y,z],…]')
  if(s.ab!==undefined)assert(s.hand&&s.boden&&s.ab>0&&s.ab<1,i+' · Stütze · ab nur mit boden und hand, zwischen 0 und 1')
  if(s.faust!==undefined)assert(['beide','akt','gegen'].includes(s.faust)&&s.boden&&!s.hand,i+' · Stütze · faust nur mit boden und ohne hand')
  if(s.lehne!==undefined)assert(s.hang==='beide'&&!s.luft&&[1,2].includes(s.lehne.length)&&s.lehne.every(Number.isFinite),i+' · Stütze · lehne [z,zFrau] nur im Hang an beiden Händen')
  if(s.wand!==undefined)assert(s.wand===true&&s.boden==='haende'&&(s.hand||s.faust),i+' · Stütze · wand nur im Stütz auf den Händen')
  if(s.gleitet!==undefined)assert(s.gleitet===true&&s.boden==='haende'&&s.hand==='beide'&&!s.sprosse&&!s.wand,i+' · Stütze · gleitet nur im Stütz auf beiden Händen')
  if(s.rollt!==undefined)assert(s.rollt>.02&&s.rollt<.3&&s.boden==='knie'&&Object.keys(s).length===2,i+' · Stütze · rollt nur mit boden knie, als Radius der Scheiben in m')
  if(s.frei!==undefined)assert(s.frei===true&&s.fest==='beide'&&Object.keys(s).length===2,i+' · Stütze · frei nur mit fest an beiden Händen')
  if(s.abstoss!==undefined)assert(s.fest==='beide'&&!s.luft&&!s.sprosse&&s.abstoss.length===2&&s.abstoss.every(Number.isFinite)&&s.abstoss[0]>0&&s.abstoss[1]<1&&s.abstoss[1]-s.abstoss[0]>=.05&&s.abstoss[1]-s.abstoss[0]<=.6,i+' · Stütze · abstoss [ab,an] nur mit beiden Händen am festen Griff')
  if(s.griff_w!==undefined)assert((s.fest||s.hang)&&s.griff_w.length===2&&s.griff_w[0]>=.07&&s.griff_w[0]<=.12&&s.griff_w[1]>=.02&&s.griff_w[1]<=.045,i+' · Stütze · griff_w [zu den Fingern, aus der Handfläche] in m')
  if(s.luft!==undefined){
    assert(!s.gurt&&s.ab===undefined&&!s.faust&&(s.fest==='beide'||s.hang==='beide'||s.boden&&s.hand==='beide'),i+' · Stütze · luft nur mit beiden Händen an festem Griff, im Hang oder am Boden')
    assert(Object.keys(s.luft).length&&Object.entries(s.luft).every(([n,L])=>HAND.test(n)&&L.length&&L.every(([a,b])=>a>0&&b<=1&&b-a>=.05)),i+' · Stütze · luft je Hand [Anfang,Ende]')
    const L=Object.values(s.luft).flat().sort((a,b)=>a[0]-b[0]);assert(L.every(([a],j)=>!j||a>=L[j-1][1]),i+' · Stütze · beide Hände zugleich in der Luft')
  }
  if(s.gurt){
    const {haken,hand,fuss,auflage}=s.gurt,wer=hand??fuss
    assert(['beide','akt','gegen'].includes(wer)&&[3,4].includes(haken?.length)&&haken.every(Number.isFinite)&&(hand?fuss===undefined&&Object.keys(s.gurt).length===2:[3,6].includes(auflage?.length)&&auflage.every(Number.isFinite)&&Object.keys(s.gurt).length===3),i+' · Stütze · Gurt braucht haken und hand oder haken, fuss und auflage')
    assert(!s.fest&&!s.hang,i+' · Stütze · Gurt und fester Griff schließen sich aus')
    if(!k.length)continue
  }
  if(s.rollsitz!==undefined){assert(Object.keys(s).length===1&&[1,2].includes(s.rollsitz.length)&&s.rollsitz.every(y=>y>.1&&y<.8),i+' · Stütze · rollsitz [y(,y Frau)] steht allein');continue}
  if(s.bandzug!==undefined){
    assert(Object.keys(s).length===1&&[3,4].includes(s.bandzug.length)&&s.bandzug.every(Number.isFinite),i+' · Stütze · bandzug [x,y,z(,y Frau)] steht allein')
    continue
  }
  // Schultergürtel am Boden und beide Hände an einem festen Griff (Fahne in Rückenlage, Dragon Flag)
  if(k.length===2&&s.boden==='ruecken'&&s.fest==='beide')continue
  assert((k.length===1||k.length===2&&k[0]==='boden'&&k[1]==='hand'&&['beide','akt','gegen'].includes(s.hand))&&['fest','hang','fuehrung','boden'].includes(k[0]),i+' · Stütze · genau ein Feld fest, hang, fuehrung oder boden')
  if(k[0]==='fest'||k[0]==='hang')assert(['beide','akt','gegen'].includes(s[k[0]]),i+' · Stütze · Hand')
  if(k[0]==='boden')assert(['ruecken','knie','seite','bauch','sitz','vier','haende'].includes(s.boden),i+' · Stütze · Boden')
}
const aufBand=new Set((posen.filter?posen:Object.entries(posen).map(([id,p])=>({...p,id}))).filter(p=>p.tritt).map(p=>p.id))
const OBEN=new Vector3(0,1,0),amBoden=p=>rand(p.map(q=>new Vector3(q.x,q.y??0,q.z)),OBEN).map(ort=>({ort,normale:OBEN}))
export const stuetzeintrag=pose=>eintraege.get(pose)
// Umgreifen: Ist diese Hand gerade in der Luft, und die wievielte Haltestelle hat sie erreicht?
const zeiten=(pose,akt)=>eintraege.get(pose)?.luft?.[akt?'hand:akt':'hand:gegen']??[]
export const inLuft=(pose,akt,t)=>zeiten(pose,akt).some(([a,b])=>t>a+1e-9&&(t<b-1e-9||b===1))
const stelle=(pose,akt,t)=>zeiten(pose,akt).filter(([,b])=>b<1&&t>=b-1e-9).length
// Hände mit ab: Davor zählen sie nirgends als Stütze, danach dürfen sie nicht wandern (Entscheidung PC-Chat, 26.12.2026)
export const handab=(pose,t)=>t<(eintraege.get(pose)?.ab??0)-1e-9
export function handort(haut,d,pose,s,t,wo){
  const e=eintraege.get(pose)
  if(e?.luft&&e.boden)for(const {seite,arm:{W}} of d.seiten){
    const akt=(seite==='L')===(s>0),ort=W.clone().applyMatrix4(haut.matrixWorld)
    if(inLuft(pose,akt,t)){
      // Mitten im Zeitraum hebt sich die Hand sichtbar ab
      const [a,b]=zeiten(pose,akt).find(([a,b])=>t>a&&(t<b||b===1));if(Math.abs(t-(a+b)/2)<.026)assert(tiefste(haut,seite)>.005,wo+' · Hand löst sich nicht vom Boden '+seite)
      continue
    }
    const key='luft/'+pose+'/'+s+'/'+seite+'/'+stelle(pose,akt,t);if(t===0||!orte.has(key))orte.set(key,ort)
    else assert(orte.get(key).distanceTo(ort)<WANDERN,wo+' · Hand wandert am Boden '+seite+' '+orte.get(key).distanceTo(ort))
  }
  if(e?.ab===undefined||handab(pose,t))return
  for(const {seite,arm:{W}} of d.seiten.filter(x=>bodenhand(pose,(x.seite==='L')===(s>0),t))){
    const key='ab/'+pose+'/'+s+'/'+seite,ort=W.clone().applyMatrix4(haut.matrixWorld)
    if(handab(pose,t-.05)||!orte.has(key))orte.set(key,ort)
    else assert(orte.get(key).distanceTo(ort)<WANDERN,wo+' · Hand wandert am Boden '+seite+' '+orte.get(key).distanceTo(ort))
  }
}
// Trägt diese Hand laut Poseneintrag auf dem Boden? akt: Hand der Übungsseite
export const bodenhand=(pose,akt,t=1)=>{const e=eintraege.get(pose),h=e?.hand;return !(t<(e?.ab??0)-1e-9)&&!inLuft(pose,akt,t)&&(h==='beide'||h===(akt?'akt':'gegen'))}
// Einarmiger Stütz: nur eine Hand und beide Vorfüße (Entscheidung PC-Chat, 26.12.2026), nicht auf dem Band
export const einarmig=pose=>{const e=eintraege.get(pose);return e?.boden==='haende'&&['akt','gegen'].includes(e.hand)&&!aufBand.has(pose)?e.hand:null}
export const nurHaende=pose=>eintraege.get(pose)?.boden==='haende'
// Auflage nach dem Poseneintrag statt nach den Namenslisten: Dafür gilt auch die Prüfung der Druckstellen in pruefung.mjs
export const auflageEintrag=pose=>['seite','bauch','sitz','vier','haende'].includes(eintraege.get(pose)?.boden)
const orte=new Map()
const handpunkte=new WeakMap()
function punkteDerHand(haut,seite){
  let L=handpunkte.get(haut);if(!L)handpunkte.set(haut,L={})
  if(!L[seite]){const {skinIndex}=haut.geometry.attributes,G=L[seite]={};for(let i=0;i<skinIndex.count;i++){const m=haut.skeleton.bones[skinIndex.getX(i)].name.match(/^(wrist|metacarpal\d*|finger\d-\d)_([LR])$/);if(m&&m[2]===seite)(G[m[1]]??=[]).push(i)}}
  return L[seite]
}
const tiefste=(haut,seite)=>{const p=new Vector3();let y=Infinity;for(const L of Object.values(punkteDerHand(haut,seite)))for(const i of L)y=Math.min(y,haut.getVertexPosition(i,p).applyMatrix4(haut.matrixWorld).y);return y}
// Faust am Boden (Entscheidung PC-Chat, 26.12.2026)
// auf: wie nah am Boden Haut als aufliegend zählt, derselbe Wert wie bei der Sohle in standreserve. gerade: weit unter der bisherigen Grenze der Handbeugung (-82 bis 70°).
// zu: Beugung im Grund- und Mittelgelenk zusammen. Die geschlossene Hand des Modells (handstellung 1) hat 123 bis 138°, bei 0,8 sind es 104 bis 116°.
const FAUST={auf:.0002,punkte:3,gerade:15,zu:120,frei:.01}
export function faustauflage(haut,d,pose,s,t,wo){
  const e=eintraege.get(pose);if(!e?.faust)return
  const k=klein(haut)?.91:1,p=new Vector3()
  for(const {seite,arm:{W,E}} of d.seiten.filter(x=>e.faust==='beide'||e.faust===((x.seite==='L')===(s>0)?'akt':'gegen'))){
    const G=punkteDerHand(haut,seite),y=i=>haut.getVertexPosition(i,p).applyMatrix4(haut.matrixWorld).y,ort=n=>d.ort(n+'_'+seite).clone()
    for(const j of [2,3])assert((G['finger'+j+'-1']??[]).filter(i=>y(i)<FAUST.auf).length>=FAUST.punkte,wo+' · Faust liegt nicht auf dem Grundglied '+j+' auf '+seite)
    for(const [n,L] of Object.entries(G))if(/^(wrist|metacarpal)/.test(n))assert(Math.min(...L.map(y))>FAUST.frei*k,wo+' · Handwurzel oder Handrücken am Boden '+seite)
    const grad=W.clone().sub(E).angleTo(ort('finger3-1').sub(W))*180/Math.PI
    assert(grad<=FAUST.gerade,wo+' · Handgelenk der Faust nicht gerade '+seite+' '+grad)
for(const j of [2,3,4,5]){const [a,b,c]=[1,2,3].map(n=>ort('finger'+j+'-'+n)),u=b.clone().sub(a),w=(a.clone().sub(W).angleTo(u)+u.angleTo(c.sub(b)))*180/Math.PI;assert(w>=FAUST.zu,wo+' · Faust nicht geschlossen '+seite+' Finger '+j+' '+w)}
    const key='faust/'+pose+'/'+s+'/'+seite,o=W.clone().applyMatrix4(haut.matrixWorld)
    if(t===0||!orte.has(key))orte.set(key,o)
    else assert(orte.get(key).distanceTo(o)<WANDERN,wo+' · Faust wandert '+seite+' '+orte.get(key).distanceTo(o))
  }
}

// Mitte des Griffs in der Hand, gleiche Lage wie beim Anbau der Handgeräte und in bankauflage.mjs.
function griffmitte(haut,d,{seite,s,arm:{W}},mass){
  const [vor,tief]=mass??[.105,.036]
  const ort=n=>d.ort(n+'_'+seite).clone(),lang=ort('finger3-1').sub(W).normalize()
  const quer=ort('finger2-1').sub(ort('finger5-1'));quer.addScaledVector(lang,-quer.dot(lang)).normalize()
  const innen=quer.clone().cross(lang).multiplyScalar(-s)
  return W.clone().addScaledVector(lang,vor).addScaledVector(innen,tief).applyMatrix4(haut.matrixWorld)
}

// Mitten der Griffe, die laut Eintrag halten. Sie dürfen über die Bewegung nicht wandern.
function festeGriffe(haut,d,pose,art,s,t,wo){
  const punkte=[]
  for(const x of d.seiten.filter(x=>art==='beide'||art===((x.seite==='L')===(s>0)?'akt':'gegen'))){
    const akt=(x.seite==='L')===(s>0);if(inLuft(pose,akt,t))continue
    const n=stelle(pose,akt,t),g=griffmitte(haut,d,x,klein(haut)?eintraege.get(pose)?.griff_w:undefined),key=pose+'/'+s+'/'+x.seite+(n?'/'+n:'')
    if(t===0||n&&!orte.has(key))orte.set(key,g.clone())
    else if(orte.has(key))assert(orte.get(key).distanceTo(g)<WANDERN,wo+' · Griff wandert an der festen Stange '+x.seite+' '+orte.get(key).distanceTo(g))
    punkte.push(g)
  }
  return punkte
}

// Fester Griff und Bank zugleich (Freigabe 25.12.2026): Die Kontakte auf den Polstern kommen aus bankauflage.mjs, dort sind auch Pflichtauflagen,
// Schuhe am Boden und Wandern geprüft. Hier entscheidet dieselbe Kräftebilanz wie ohne Bank, nur mit den Polstern als weiteren Druckflächen.
export function griffbankreserve(haut,d,pose,st,s,t,kontakte,boden,schwerpunkt,wo){
  // Ringe an Gurten mit der Bank (27.12.2026, für 903 und 922): dieselbe Gurtregel wie ohne Bank, Zug nur längs des Gurts, Gurtlänge fest. Entweder fest oder gurt, nie beides
  assert(!!st.fest!==!!st.gurt,wo+' · mit der Bank zusammen gilt genau eines der Felder fest oder gurt')
  if(st.gurt)assert(!st.gurt.fuss&&!st.hang&&!st.fuehrung&&!st.sprosse,wo+' · mit der Bank nur Hände an Gurten')
  const griffe=st.fest?festeGriffe(haut,d,pose,st.fest,s,t,wo).map(ort=>({ort,fest:true})):anGurten(haut,d,pose,st,s,t,wo),flaechen=new Map()
  for(const k of kontakte.filter(k=>k.teil!=='kopf')){const n=k.polster.name;if(!flaechen.has(n))flaechen.set(n,{normale:k.polster.normale,liste:[]});flaechen.get(n).liste.push(new Vector3(k.x,k.y,k.z))}
  assert(flaechen.size,wo+' · keine tragende Auflage auf der Bank')
  const polster=[...flaechen.values()].flatMap(({normale,liste})=>rand(liste,normale).map(ort=>({ort,normale})))
  return bilanz([...(boden.length?amBoden(boden):[]),...polster,...griffe],[{ort:schwerpunkt(d).applyMatrix4(haut.matrixWorld),gewicht:1}])
}

const klein=haut=>haut.userData.hoehe_m<1.75
// Berührung jedes genannten Schuhs mit seiner Sprosse, als Kontaktstellen mit der Normalen des Ovals
function aufSprosse(haut,pose,st,s,t,wo){
  const kontakte=[],p=new Vector3()
  for(const [n,Q] of Object.entries(st.sprosse)){
    // Umsetzen (27.12.2026): Steht statt [y,z] eine Liste [[von,bis,y,z(,z Frau)],…], trägt der Schuh nur in diesen Zeiträumen auf der genannten Sprosse.
    // Dazwischen ist er in der Luft und trägt nicht, die übrigen Kontakte müssen das Gleichgewicht allein halten.
    const weg=Array.isArray(Q[0]),j=weg?Q.findIndex(a=>t>=a[0]-1e-9&&t<=a[1]+1e-9):-1,akt=n.endsWith(':akt'),seite=(s>0)===akt?'L':'R'
    if(weg&&t===0)for(const i of Q.keys())orte.delete('sprosse/'+pose+'/'+s+'/'+seite+'/'+i)
    if(weg&&j<0)continue
    const [y,zm,zw]=weg?Q[j].slice(2):Q,fuss=haut.skeleton.bones.find(b=>b.name==='foot_'+seite),z=klein(haut)&&zw!==undefined?zw:zm,L=[]
    let tiefste=Infinity
    const messe=p=>{
      const a=(p.y-y)/SPROSSE.hoch,b=(p.z-z)/SPROSSE.tief,F=Math.hypot(a,b)
      // Abstand vom Oval in erster Näherung, nahe am Rand auf Hundertstelmillimeter genau
      const g=Math.hypot(a/SPROSSE.hoch,b/SPROSSE.tief)/(F||1),abst=F<.2?-SPROSSE.hoch:(F-1)/g
      tiefste=Math.min(tiefste,abst)
      if(abst<=.001){const w=new Vector3(0,a/SPROSSE.hoch,b/SPROSSE.tief).normalize();L.push({ort:p.clone(),normale:w})}
    }
    // Die Sohle hat große Dreiecke, deshalb zählen neben den Eckpunkten Zwischenpunkte im Abstand von höchstens 3 mm
    fuss.getObjectByName('Schuh'+seite).traverse(o=>{if(!o.isMesh)return
      const g=o.geometry,n=g.attributes.position.count,E=Array.from({length:n},(_,i)=>o.getVertexPosition(i,new Vector3()).applyMatrix4(o.matrixWorld)),I=g.index?.array??E.map((_,i)=>i),R=SPROSSE.hoch+.002
      for(let i=0;i<I.length;i+=3){
        const T=[E[I[i]],E[I[i+1]],E[I[i+2]]],y0=Math.min(...T.map(q=>q.y)),y1=Math.max(...T.map(q=>q.y)),z0=Math.min(...T.map(q=>q.z)),z1=Math.max(...T.map(q=>q.z))
        if(y0>y+R||y1<y-R||z0>z+R||z1<z-R)continue
        const m=Math.min(40,Math.ceil(Math.max(T[0].distanceTo(T[1]),T[1].distanceTo(T[2]),T[2].distanceTo(T[0]))/.003))
        for(let u=0;u<=m;u++)for(let w=0;w<=m-u;w++)messe(p.set(0,0,0).addScaledVector(T[0],u/m).addScaledVector(T[1],w/m).addScaledVector(T[2],(m-u-w)/m))
      }
    })
    assert(tiefste>=-.0001,wo+' · Schuh in der Sprosse '+seite+' '+tiefste)
    assert(L.length,wo+' · Schuh berührt die Sprosse nicht '+seite+' '+tiefste)
    L.sort((a,b)=>a.ort.x-b.ort.x)
    assert(L.length>1&&L.at(-1).ort.x-L[0].ort.x>=BREIT,wo+' · Auflage auf der Sprosse zu schmal '+seite)
    // Der Ballen darf auf der Sprosse rollen. Gezählt wird, wie weit sich die Stelle des Schuhs, die eben noch auflag, bis zur nächsten Stellung verschiebt
    const key='sprosse/'+pose+'/'+s+'/'+seite+(weg?'/'+j:''),mitte=L.reduce((m,q)=>m.add(q.ort),new Vector3()).divideScalar(L.length),alt=t===0?null:orte.get(key),M=fuss.matrixWorld.clone()
    let rutsch=alt?.rutsch??0
    if(alt&&t>alt.t){rutsch+=alt.lokal.clone().applyMatrix4(M).distanceTo(alt.mitte);assert(rutsch<WANDERN,wo+' · Schuh rutscht auf der Sprosse '+seite+' '+rutsch)}
    if(alt)assert(Math.abs(mitte.x-alt.x0)<WANDERN,wo+' · Schuh wandert auf der Sprosse '+seite+' '+Math.abs(mitte.x-alt.x0))
    orte.set(key,{t,rutsch,mitte,lokal:mitte.clone().applyMatrix4(M.invert()),x0:alt?.x0??mitte.x})
    // Die Kräfte greifen an den Enden der Auflage an, je Ende an der tiefsten und höchsten Stelle
    for(const T of [L.filter(q=>q.ort.x<L[0].ort.x+.004),L.filter(q=>q.ort.x>L.at(-1).ort.x-.004)]){T.sort((a,b)=>a.ort.z-b.ort.z);kontakte.push(T[0]);if(T.length>1)kontakte.push(T.at(-1))}
  }
  return kontakte
}
// Ringe an Gurten: gleicher Abstand zum festen Haken, Zug nur längs des Gurts nach oben
// Fuß im Ring: Der untere Bogen (Mittellinie 10,5 cm Radius, Rohr 28 mm) liegt an einer festen Stelle des Schuhs, so wie der Griff an einer festen Stelle der Hand.
// Der Ring hängt gerade am Gurt und steht quer zum Fuß. Berührung und Breite wie beim Schuh auf der Sprosse.
const RING={radius:.105,rohr:.014}
function ringstelle(haut,st,seite,haken,wo){
  const fuss=haut.skeleton.bones.find(b=>b.name==='foot_'+seite),a=st.gurt.auflage,[x,y,z]=klein(haut)&&a.length===6?a.slice(3):a,Q=new Quaternion();fuss.getWorldQuaternion(Q)
  const G=fuss.getWorldPosition(new Vector3()).add(new Vector3(seite==='L'?x:-x,y,z).applyQuaternion(Q)),U=haken.clone().sub(G).normalize(),e=new Vector3(1,0,0).applyQuaternion(Q);e.addScaledVector(U,-e.dot(U)).normalize()
  const M=G.clone().addScaledVector(U,RING.radius),n=e.clone().cross(U),r=new Vector3(),quer=[];let tiefste=Infinity
  const messe=p=>{r.subVectors(p,M);const l=Math.hypot(Math.hypot(r.dot(e),r.dot(U))-RING.radius,r.dot(n))-RING.rohr;tiefste=Math.min(tiefste,l);if(l<=.001&&r.dot(U)<0)quer.push(r.dot(e))}
  const p=new Vector3()
  fuss.getObjectByName('Schuh'+seite).traverse(o=>{if(!o.isMesh)return
    const g=o.geometry,E=Array.from({length:g.attributes.position.count},(_,i)=>o.getVertexPosition(i,new Vector3()).applyMatrix4(o.matrixWorld)),I=g.index?.array??E.map((_,i)=>i)
    for(let i=0;i<I.length;i+=3){
      const T=[E[I[i]],E[I[i+1]],E[I[i+2]]],w=T.map(q=>r.subVectors(q,M).dot(n));if(Math.min(...w)>RING.rohr+.002||Math.max(...w)<-RING.rohr-.002)continue
      const m=Math.min(40,Math.ceil(Math.max(T[0].distanceTo(T[1]),T[1].distanceTo(T[2]),T[2].distanceTo(T[0]))/.003))
      for(let u=0;u<=m;u++)for(let w=0;w<=m-u;w++)messe(p.set(0,0,0).addScaledVector(T[0],u/m).addScaledVector(T[1],w/m).addScaledVector(T[2],(m-u-w)/m))
    }
  })
  assert(tiefste>=-.0001,wo+' · Schuh im Holz des Rings '+seite+' '+tiefste)
  assert(quer.length,wo+' · Schuh liegt nicht im Ring '+seite+' '+tiefste)
  assert(Math.max(...quer)-Math.min(...quer)>=BREIT,wo+' · Auflage im Ring zu schmal '+seite+' '+(Math.max(...quer)-Math.min(...quer)))
  return G
}
function anGurten(haut,d,pose,st,s,t,wo){
  const [x,ym,z,yw]=st.gurt.haken,y=klein(haut)&&yw!==undefined?yw:ym,kontakte=[],wer=st.gurt.hand??st.gurt.fuss
  for(const q of d.seiten.filter(q=>wer==='beide'||wer===((q.seite==='L')===(s>0)?'akt':'gegen'))){
    const haken=new Vector3(q.seite==='L'?x:-x,y,z),g=st.gurt.fuss?ringstelle(haut,st,q.seite,haken,wo):griffmitte(haut,d,q),weg=haken.sub(g),lang=weg.length(),key='gurt/'+pose+'/'+s+'/'+q.seite
    assert(weg.y>0,wo+' · Haken liegt unter dem Griff '+q.seite)
    if(t===0)orte.set(key,lang)
    else if(orte.has(key))assert(Math.abs(orte.get(key)-lang)<=GURT,wo+' · Gurt ändert seine Länge '+q.seite+' '+(lang-orte.get(key)))
    kontakte.push({ort:g,zug:weg.divideScalar(lang)})
  }
  return kontakte
}

const gesaess=new WeakMap()
// Punkte von Becken und Oberschenkeln, die auf dem Rollsitz liegen: höchstens 3 mm darüber und höchstens 1 cm darin (weiches Gesäß, wie auf der Bank)
function sitzpunkte(haut,y,wo){
  let I=gesaess.get(haut);if(!I){const {skinIndex:si,skinWeight:sw}=haut.geometry.attributes;I=[];for(let i=0;i<si.count;i++){let b=0;for(let k=1;k<4;k++)if(sw.getComponent(i,k)>sw.getComponent(i,b))b=k;if(/^(root|pelvis|upperleg)/.test(haut.skeleton.bones[si.getComponent(i,b)].name))I.push(i)}gesaess.set(haut,I)}
  const p=new Vector3(),L=[];let tief=Infinity;for(const i of I){haut.getVertexPosition(i,p).applyMatrix4(haut.matrixWorld);tief=Math.min(tief,p.y-y);if(p.y-y<=.003)L.push(p.clone())}
  assert(tief>=-.01,wo+' · Gesäß im Rollsitz '+tief);assert(L.length,wo+' · Gesäß berührt den Rollsitz nicht '+tief);return L
}
const rumpf=new WeakMap()
// Punkte des oberen Rückens, die eine Sprosse berühren. Der ganze Rumpf bleibt außerhalb des Holzes
function lehnpunkte(haut,z,wo){
  let I=rumpf.get(haut);if(!I){const {skinIndex:si,skinWeight:sw}=haut.geometry.attributes;I=[];for(let i=0;i<si.count;i++){let b=0;for(let k=1;k<4;k++)if(sw.getComponent(i,k)>sw.getComponent(i,b))b=k;const n=haut.skeleton.bones[si.getComponent(i,b)].name;if(/^(spine0|shoulder01|clavicle|root|pelvis|upperleg)/.test(n))I.push([i,/^(spine0[123]|shoulder01|clavicle)/.test(n)])}rumpf.set(haut,I)}
  const p=new Vector3(),L=[];let tief=Infinity,nah=Infinity
  for(const [i,oben] of I){haut.getVertexPosition(i,p).applyMatrix4(haut.matrixWorld);if(p.z>z+.03)continue;const n=Math.round((p.y-.23)/.15);if(n<0||n>12)continue;const a=(p.y-.23-.15*n)/SPROSSE.hoch,b=(p.z-z)/SPROSSE.tief,F=Math.hypot(a,b),g=Math.hypot(a/SPROSSE.hoch,b/SPROSSE.tief)/(F||1),d=F<.2?-SPROSSE.hoch:(F-1)/g;tief=Math.min(tief,d);if(oben){nah=Math.min(nah,d);if(d<=.001)L.push(p.clone())}}
  assert(tief>=-.0001,wo+' · Rücken in der Sprosse '+tief);assert(L.length,wo+' · Oberer Rücken berührt keine Sprosse '+nah);return L
}
export function stuetzreserve(haut,d,pose,st,s,t,sohlen,boden,schwerpunkt,stuetzabstand,wo){
  const mitte=schwerpunkt(d).applyMatrix4(haut.matrixWorld),art=st.fest??st.hang
  if(st.rollsitz){
    // Rollsitz des Rudergeräts (Nr. 924, 27.12.2026): Das Gesäß liegt auf dem Sitz (Oberkante y), der Sitz rollt und trägt nur nach oben. Die Füße sind auf den Platten
    // festgeschnallt und halten den Körper nach vorn und hinten, das prüft der Film. Der Schwerpunkt bleibt höchstens 30 cm vor oder hinter der Sitzauflage und seitlich über ihr
    const y=klein(haut)&&st.rollsitz[1]!==undefined?st.rollsitz[1]:st.rollsitz[0],L=sitzpunkte(haut,y,wo),z0=L.reduce((m,q)=>m+q.z,0)/L.length,xs=L.map(q=>q.x),vor=mitte.z-z0
    assert(Math.max(...xs)-Math.min(...xs)>=.08,wo+' · Gesäß liegt zu schmal auf dem Rollsitz');assert(mitte.x>Math.min(...xs)&&mitte.x<Math.max(...xs),wo+' · Schwerpunkt seitlich neben dem Rollsitz');assert(Math.abs(vor)<=.3,wo+' · Schwerpunkt zu weit vom Rollsitz '+vor)
    return .004+HANG
  }
  if(st.bandzug){
    // Band in beiden Händen (27.12.2026): Es zieht nur zum Anker, je Hand höchstens mit 0,15 Körpergewicht (zusammen 0,3, bei 80 kg 24 kg). Mindestens ein Fuß steht,
    // und das Band wird über den Weg nicht kürzer als am Anfang, wo es leicht gespannt ist.
    assert(sohlen.size>0,wo+' · kein Fuß am Boden, das Band trägt nicht allein')
    const [x,ym,z,yw]=st.bandzug,anker=new Vector3(x,klein(haut)&&yw!==undefined?yw:ym,z),H=[]
    for(const q of d.seiten){const g=griffmitte(haut,d,q),weg=anker.clone().sub(g),lang=weg.length(),key='bandzug/'+pose+'/'+s+'/'+q.seite;if(t===0)orte.set(key,lang);else if(orte.has(key))assert(lang>=orte.get(key)-.02,wo+' · Band wird schlaff '+q.seite+' '+(lang-orte.get(key)));H.push({ort:g,zug:weg.divideScalar(lang),grenze:BANDZUG})}
    return bilanz([...amBoden(boden),...H],[{ort:mitte,gewicht:1}])
  }
  if(st.boden==='ruecken'&&st.fest){
    // Der Rücken muss aufliegen wie bei boden ruecken, die Hände halten wie bei fest. Das Gleichgewicht rechnet die Bilanz aus beidem
    stuetzreserve(haut,d,pose,{boden:'ruecken'},s,t,sohlen,boden,schwerpunkt,stuetzabstand,wo)
    assert(boden.length>0,wo+' · Rücken liegt nicht auf')
    return bilanz([...amBoden(boden),...festeGriffe(haut,d,pose,'beide',s,t,wo).map(ort=>({ort,fest:true}))],[{ort:mitte,gewicht:1}])
  }
  if(st.rollt){
    // Stange auf rollenden Scheiben (27.12.2026): Beide Knie liegen auf, beide Hände drücken auf den Schaft. Die Scheiben rollen, darum trägt die Stange
    // nur senkrecht nach oben, ohne Haftung nach vorn oder hinten und ohne Zug. Die Hände bleiben auf gleicher Höhe (WANDERN) und wandern nicht auf dem Schaft.
    // Die geschätzte Griffmitte darf bis 3 cm neben der Achse liegen, den Griff am Schaft selbst (0,5 mm) prüft der Film.
    stuetzreserve(haut,d,pose,{boden:'knie'},s,t,sohlen,boden,schwerpunkt,stuetzabstand,wo)
    const g=d.seiten.map(q=>griffmitte(haut,d,q)),key='rollt/'+pose+'/'+s,breit=g[0].distanceTo(g[1])
    for(const q of g)assert(Math.abs(q.y-st.rollt)<=BREIT,wo+' · Stange liegt nicht auf ihren Scheiben '+(q.y-st.rollt))
    if(t===0)orte.set(key+'/y',g.map(q=>q.y))
    else if(orte.has(key+'/y'))orte.get(key+'/y').forEach((y,i)=>assert(Math.abs(g[i].y-y)<=WANDERN,wo+' · Stange verlässt den Boden '+(g[i].y-y)))
    assert(Math.abs(g[0].z-g[1].z)<=WANDERN,wo+' · Stange steht schräg '+(g[0].z-g[1].z))
    if(t===0)orte.set(key,breit)
    else if(orte.has(key))assert(Math.abs(orte.get(key)-breit)<=WANDERN,wo+' · Hand wandert auf der Stange '+(breit-orte.get(key)))
    return bilanz([...amBoden(boden),...g.map(ort=>({ort,zug:OBEN}))],[{ort:mitte,gewicht:1}])
  }
  if(st.sprosse||st.gurt){
    // Knie, Becken und Rücken müssen dort aufliegen, wo es der Eintrag boden sagt, das Gleichgewicht rechnet die Bilanz aus allen Kontakten
    assert(!st.hang&&!st.fuehrung,wo+' · Sprosse und Gurt nur mit Boden oder festem Griff')
    if(st.boden)stuetzreserve(haut,d,pose,{boden:st.boden},s,t,sohlen,boden,schwerpunkt,stuetzabstand,wo)
    return bilanz([...amBoden(boden),...(st.fest?festeGriffe(haut,d,pose,st.fest,s,t,wo).map(ort=>({ort,fest:true})):[]),...(st.sprosse?aufSprosse(haut,pose,st,s,t,wo):[]),...(st.gurt?anGurten(haut,d,pose,st,s,t,wo):[])],[{ort:mitte,gewicht:1}])
  }
  if(art){
    const punkte=festeGriffe(haut,d,pose,art,s,t,wo)
    // Absprung in den Stütz (27.12.2026): Bis ab stehen die Füße wie bei fest, danach heben sie ab. Zwischen ab und an stoßen Beine und Arme den Körper hoch,
    // dort gilt kein ruhendes Gleichgewicht, die Hände bleiben aber fest am Griff. Ab an muss der Körper wie bei hang über den Griffen ruhen.
    const flug=st.abstoss&&t>st.abstoss[0]+1e-9
    if(flug&&t<st.abstoss[1]-1e-9)return .004+HANG
    if(st.hang||flug){
      assert.equal(sohlen.size,0,wo+' · Fuß berührt im Hang den Boden')
      // Abstand des Schwerpunkts von der Linie oder dem Punkt der Griffe, waagerecht gemessen
      const [a,b]=punkte,p=new Vector3(mitte.x,0,mitte.z);let e
      if(!b)e=Math.hypot(p.x-a.x,p.z-a.z)
      else{const u=new Vector3(b.x-a.x,0,b.z-a.z),l=u.length();u.divideScalar(l);const q=new Vector3(p.x-a.x,0,p.z-a.z),x=q.dot(u);e=x<0||x>l?Infinity:q.addScaledVector(u,-x).length()}
      if(st.lehne){
        const L=lehnpunkte(haut,klein(haut)&&st.lehne[1]!==undefined?st.lehne[1]:st.lehne[0],wo),yk=L.reduce((m,q)=>m+q.y,0)/L.length,kraft=(p.z-(a.z+b.z)/2)/((a.y+b.y)/2-yk)
        assert(Math.max(...L.map(q=>q.x))-Math.min(...L.map(q=>q.x))>=BREIT,wo+' · Rücken liegt zu schmal an')
        assert(Math.abs(p.x-(a.x+b.x)/2)<Math.abs(a.x-b.x)/2,wo+' · Schwerpunkt seitlich neben den Griffen')
        assert(kraft>=0&&kraft<=.5,wo+' · Wandkraft '+kraft)
        return .004+HANG
      }
      assert(e<=HANG,wo+' · Schwerpunkt nicht unter den Griffen '+e)
      return .004+(HANG-e)
    }
    if(st.frei&&!sohlen.size){
      // Freie Fahne (27.12.2026): Beide Hände halten übereinander, oben Zug, unten Druck. Aus dem Hebel folgt ihre Kraft (höchstens 1,2 Körpergewicht je Hand), quer zur
      // Linie der Hände darf das Gewicht nur wenig drehen, denn das hält allein der Griff (höchstens 0,015 Körpergewicht mal Meter, bei 80 kg rund 12 Nm)
      const [a,b]=punkte;assert(punkte.length===2,wo+' · freie Fahne nur mit beiden Händen')
      const h=Math.abs(a.y-b.y),r=Math.hypot(mitte.x-(a.x+b.x)/2,mitte.z-(a.z+b.z)/2),achse=b.clone().sub(a).normalize(),dreh=Math.abs(mitte.clone().sub(a).cross(new Vector3(0,-1,0)).dot(achse))
      assert(h>=.5,wo+' · Hände der freien Fahne nicht weit genug übereinander '+h);assert(r/h<=1.2,wo+' · Hebel der freien Fahne zu lang '+r/h);assert(dreh<=.015,wo+' · freie Fahne dreht um die Hände '+dreh)
      return .004+HANG
    }
    assert(sohlen.size>0,wo+' · kein Fuß am Boden, für den freien Hang das Feld hang verwenden')
    return bilanz([...amBoden(boden),...punkte.map(ort=>({ort,fest:true}))],[{ort:mitte,gewicht:1}])
  }
  if(st.fuehrung){
    const g=d.seiten.map(x=>griffmitte(haut,d,x))
    return bilanz([...amBoden(boden),{ort:g[0].clone().add(g[1]).multiplyScalar(.5),schiene:new Vector3(0,0,1),grenze:FUEHRUNG}],[{ort:mitte,gewicht:1}])
  }
  if(st.boden==='knie')for(const x of ['L','R']){const k=d.ort('lowerleg01_'+x).clone().applyMatrix4(haut.matrixWorld);assert(boden.some(q=>Math.hypot(q.x-k.x,q.z-k.z)<.09),wo+' · Knie liegt nicht auf '+x)}
  const nah=(n,r)=>{const k=d.ort(n).clone().applyMatrix4(haut.matrixWorld);return boden.some(q=>Math.hypot(q.x-k.x,q.z-k.z)<r)}
  if(['seite','bauch','sitz'].includes(st.boden))assert(['upperleg01_L','upperleg01_R','root'].some(n=>nah(n,.15)),wo+' · Becken liegt nicht auf')
  if(st.boden==='vier')assert(['lowerleg01_L','lowerleg01_R'].some(n=>nah(n,.09)),wo+' · Kein Knie liegt auf')
  return null
}
