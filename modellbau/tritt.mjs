// Stand: 25.12.2026
// Erhöhte Auflage in der Prüfung der Haltungen: Kontakt auf Steppbrett, Sprungkasten und Slackline zählt wie Kontakt am Boden.
//
// Der Poseneintrag in posen.mjs beschreibt Höhe und Ort:
//   "tritt":{"hoehe":0.15,"ort":[0,0.55],"dreh":0}   Steppbrett (0.15, 0.2, 0.25) oder Sprungkasten (0.3, 0.4, 0.5, Modelle sprungkasten_30, _40, _50),
//             ort [x,z] der Mitte in m, dreh in Grad um die Hochachse (0: lange Seite quer zur Figur).
//   "tritt":{"line":[[-0.525,0.128],[0,0.117],[0.525,0.128]],"ort":[0,0],"dreh":90}   Slackline des GIBOARD. line ist das Profil des
//             belasteten Bandes: Weg vom Mittelpunkt entlang des Bandes und Höhe der Oberkante, dazwischen gerade. dreh wie beim Brett.
//   "tritt":{"line":{"0":[…],"0.5":[…],"1":[…]},…}   Gibt das Band während der Bewegung nach, steht je Zeitpunkt ein Profil mit gleich vielen
//             Punkten, dazwischen gleichmäßig überblendet (Freigabe 25.12.2026).
//   "tritt":{"line":[…],"auflage":{"hand:beide":[0,1],"knie:akt":[0,0.4]},…}   Körperteile, die auf dem Band liegen, mit ihrem Zeitraum
//             (Freigabe 25.12.2026, dritte Fassung). Teile: hand, unterarm, knie, unterschenkel, schuh mit :beide, :akt oder :gegen, dazu gesaess und ruecken.
//             koerpertest.mjs verlangt jedes genannte Teil im Zeitraum auf den 5 cm des Bandes, mit denselben Grenzen wie am Boden.
//   "tritt":{"keil":[[-0.15,-0.05,0],[0.15,-0.05,0]]}   Zwei Fersenkeile, je Fuß [x,z,Drehung in Grad] der Keilmitte. Grundfläche 12 × 23 cm, die Oberkante
//             folgt dem Modell fersenkeil.glb: vorn 1,25 cm, Schräge mit rund 19 Grad auf 6,5 cm, 4 cm flach, hinten steil auf 2,65 cm. Nur Schuhe stehen darauf.
// Als Auflage zählt beim Brett nur die ebene Matte (79 × 25 cm), beim Kasten die ebene Oberseite, beim Band die volle Breite von 5 cm. Kanten tragen nicht,
// dort prüft der Film die Berührung. Schuhe zählen immer. Hände, Knie, Gesäß und Rücken zählen, wenn der Eintrag zusätzlich "stuetze":{"boden":…} hat.
import assert from 'node:assert/strict'
import {posen} from './posen.mjs'
import {Vector3} from 'three'
const wandauflage=new Set()
for(const [id,p] of (posen.filter?posen.map(p=>[p.id,p]):Object.entries(posen)))if(p.wandkontakt!==undefined){
  const g=p.stuetze
  assert(p.wandkontakt==='Schuhpaar'&&g?.wand===true&&g.boden==='haende'&&g.hand==='beide'&&g.luft&&!p.tritt,id+' · Wandkontakt erfordert Wandstütz und Handwechsel')
  wandauflage.add(id)
}
export const schuheAnWand=pose=>wandauflage.has(pose)

// Oberfläche der beiden bewegten Tritte für eine volle Kurbelumdrehung.
// Die Tragrippen liegen 101 mm über der Pedalstange. Drehpunkt und
// Kurbellänge stammen vom Gerät, die Figur liefert keine Kontaktpunkte.
function pedalfahrt(t){
  assert(Number.isFinite(t)&&t>=0&&t<=1,'Kurbelstellung')
  const pedale=[1,-1].map(s=>{
    const a=.13,l=1.106,y=.22,z=.419-.003500000312924356
    const kurbel=2*Math.PI*t-Math.asin((.366-y)/(l-a))+(s>0?0:Math.PI)
    const schraeg=Math.asin((.366-a*Math.sin(kurbel)-y)/l)
    const b=Math.sin(schraeg),c=Math.cos(schraeg)
    const nullpunkt=new Vector3(s*.146,y+.165*b+.101*c,z+.569+a*Math.cos(kurbel)-(l-.165)*c-.101*b)
    return {s,b,c,schraeg,nullpunkt}
  })
  const hoehe=(x,z)=>{
    const {b,c,nullpunkt:p}=pedale[x>0?0:1],tief=(z-p.z)/c
    if(Math.abs(x-p.x)>.0665||tief<-.1985||tief>.1815)return 0
    return p.y+b*tief
  }
  hoehe.pedale=pedale
  return hoehe
}


export const BAND=.025,BANDLANG=.525
// Oberkante: [Weg, Höhe], Mitte des Keils bei 0, plus ist vorn bei den Zehen. Dazwischen gerade. Gemessen an fersenkeil.glb (KeilL, KeilR)
export const KEIL={breit:.06,lang:.115,profil:[[-.115,.0265],[-.0795,.0632],[-.0745,.065],[-.037,.065],[-.031,.064],[.115,.0125]]}
export const keilhoehe=q=>{const P=KEIL.profil;let i=1;while(i<P.length-1&&q>P[i][0])i++;const [a,h]=P[i-1],[b,g]=P[i];return h+(g-h)*(q-a)/(b-a)}
const TEILE=/^(?:(?:hand|unterarm|knie|unterschenkel|schuh):(?:beide|akt|gegen)|gesaess|ruecken)$/
// Höhe: [halbe Länge, halbe Tiefe] der ebenen Fläche. Kästen am Modell gemessen, 2 mm Rand abgezogen
export const FLAECHEN={.15:[.395,.125],.2:[.395,.125],.25:[.395,.125],.3:[.246,.198],.4:[.246,.148],.5:[.198,.146]}
const eintraege=new Map((posen.filter?posen.filter(p=>p.tritt).map(p=>[p.id,p.tritt]):Object.entries(posen).filter(([,p])=>p.tritt).map(([i,p])=>[i,p.tritt])).map(([i,t])=>{
  if(t.pedale){
    assert(Object.keys(t).length===1&&t.pedale==='crosstrainer',i+' · Nur die beiden festen Trittflächen des Crosstrainers')
    return [i,pedalfahrt]
  }
  if(t.keil){
    assert(Object.keys(t).length===1&&t.keil.length===2&&t.keil.every(q=>q.length===3&&q.every(Number.isFinite)),i+' · Tritt · Keil je Fuß [x,z,Drehung]')
    const K=t.keil.map(([x,z,g])=>[x,z,Math.cos(g*Math.PI/180),Math.sin(g*Math.PI/180)])
    assert(Math.hypot(K[0][0]-K[1][0],K[0][1]-K[1][1])>=2*KEIL.breit,i+' · Tritt · Keile liegen ineinander')
    // Höhe unter einem Punkt nach dem Profil, hinten liegt gegen die Blickrichtung des Fußes
    return [i,()=>(x,y)=>{for(const [X,Z,c,s] of K){const a=x-X,b=y-Z,u=c*a-s*b,q=s*a+c*b;if(Math.abs(u)<=KEIL.breit&&Math.abs(q)<=KEIL.lang)return keilhoehe(q)}return 0}]
  }
  const L=t.line,feld=FLAECHEN[t.hoehe]
  assert(Object.keys(t).every(k=>['hoehe','line','ort','dreh','auflage'].includes(k))&&(L!=null)!==(t.hoehe!=null),i+' · Tritt · hoehe oder line')
  const gut=l=>Array.isArray(l)&&l.length>1&&l.every((p,j)=>p.length===2&&p.every(Number.isFinite)&&Math.abs(p[0])<=BANDLANG+1e-9&&p[1]>=.04&&p[1]<=.135&&(!j||p[0]>l[j-1][0]))
  const zeiten=!L?null:Array.isArray(L)?[[0,L]]:Object.entries(L).map(([z,l])=>[+z,l]).sort((a,b)=>a[0]-b[0])
  if(L){
    assert(zeiten.every(([z,l])=>Number.isFinite(z)&&z>=0&&z<=1&&gut(l)&&l.length===zeiten[0][1].length),i+' · Tritt · Profil der Line')
    if(zeiten.length>1)assert(zeiten[0][0]===0&&zeiten.at(-1)[0]===1,i+' · Tritt · Profile von 0 bis 1')
  }else assert(feld,i+' · Tritt · Höhe 0,15 bis 0,5 m laut Tabelle')
  if(t.auflage)assert(L&&Object.keys(t.auflage).length&&Object.entries(t.auflage).every(([k,z])=>TEILE.test(k)&&z.length===2&&z.every(Number.isFinite)&&z[0]>=0&&z[1]<=1&&z[0]<z[1]),i+' · Tritt · Auflage auf dem Band')
  assert(t.ort?.length===2&&t.ort.every(Number.isFinite)&&Number.isFinite(t.dreh??0),i+' · Tritt · Ort')
  const w=(t.dreh??0)*Math.PI/180,c=Math.cos(w),s=Math.sin(w),[X,Z]=t.ort
  const zurZeit=z=>{const j=zeiten.findIndex(q=>q[0]>=z);if(j<1)return zeiten.at(j)[1];const [a,p]=zeiten[j-1],[b,q]=zeiten[j],f=(z-a)/(b-a);return p.map((x,k)=>[x[0]+f*(q[k][0]-x[0]),x[1]+f*(q[k][1]-x[1])])}
  const hoehe=(l,u)=>{if(u<l[0][0]||u>l.at(-1)[0])return 0;const j=l.findIndex(p=>p[0]>=u);if(j<1)return l[0][1];const [a,h]=l[j-1],[b,g]=l[j];return h+(g-h)*(u-a)/(b-a)}
  // Höhe der Standfläche unter einem Punkt: Matte, Kasten, Band oder Boden
  return [i,z=>{const l=L?zurZeit(z??0):null;return (x,y)=>{const a=x-X,b=y-Z,u=c*a-s*b,q=s*a+c*b;return l?Math.abs(q)<=BAND?hoehe(l,u):0:Math.abs(u)<=feld[0]&&Math.abs(q)<=feld[1]?t.hoehe:0}}]
}))
// Körperteile, die laut Eintrag auf dem Band liegen: [Teil, Seite, von, bis]
const auflagen=new Map((posen.filter?posen.map(p=>[p.id,p]):Object.entries(posen)).filter(([,p])=>p.tritt?.auflage).map(([i,p])=>[i,Object.entries(p.tritt.auflage).map(([k,[a,b]])=>[...k.split(':'),...(k.includes(':')?[]:['beide']),a,b])]))
export const bandauflage=pose=>auflagen.get(pose)
// Nummer des Keils unter einem Punkt oder -1, für die Prüfung je Schuh
const keile=new Map((posen.filter?posen.map(p=>[p.id,p]):Object.entries(posen)).filter(([,p])=>p.tritt?.keil).map(([i,p])=>[i,p.tritt.keil]))
export const keilnummer=pose=>{const K=keile.get(pose);return K&&((x,y)=>K.findIndex(([X,Z,g])=>{const w=g*Math.PI/180,a=x-X,b=y-Z;return Math.abs(Math.cos(w)*a-Math.sin(w)*b)<=KEIL.breit&&Math.abs(Math.sin(w)*a+Math.cos(w)*b)<=KEIL.lang}))}
export const trittflaeche=(pose,t=0)=>eintraege.get(pose)?.(t)??null
