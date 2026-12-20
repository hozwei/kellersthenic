// Muskelflächen der Grundfiguren für die 3D-Färbung jeder Übung (Steuerung
// Nr. 3g, 20.12.2026). Quelle sind die 25 Felder der Muskelkarte aus
// gewebe.mjs, die auch „Körper“ markiert (dieselben Konturen, dieselbe
// Weichzeichnung). Je Hautpunkt höchstens drei Paare Gruppe/Anteil (gemessen:
// nie mehr als drei überlappende Felder). Einmal je Figur geladen, nicht je
// Übung. Der Latzug behält seine geschnittenen Flächen (muskelzonen.mjs).
// Aufruf: node muskelflaechen.mjs  (schreibt nur, wenn sich etwas ändert)
// Format: Uebungsformat.md, „Muskelflächen“ (Kennung BTM1).
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import {gzipSync,gunzipSync} from 'node:zlib'
import {fileURLToPath} from 'node:url'
import {Color} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {gewebe} from './gewebe.mjs'

globalThis.self??=globalThis
const ordner=path.dirname(fileURLToPath(import.meta.url))
const basis=path.join(ordner,'../Ansichten/')
export const FIGUREN=['maennlich','weiblich']
export const flaechenDatei=f=>'Uebungen/flaechen_'+f+'.bin.gz'
const sha=b=>crypto.createHash('sha256').update(b).digest('hex')
// Eingänge der Rechnung: ändert sich einer, ist die Datei veraltet.
const EINGAENGE=['gewebe.mjs','schichten.mjs','muskelflaechen.mjs']
function quellen(f){
  const q={figur:sha(fs.readFileSync(basis+'Modelle/'+f+'.glb'))}
  for(const d of EINGAENGE)q[d]=sha(fs.readFileSync(path.join(ordner,d)))
  q.muskeln=sha(fs.readFileSync(basis+'muskeln.js'))
  return q
}
function gruppenListe(){
  const t=fs.readFileSync(basis+'muskeln.js','utf8')
  return Object.keys(JSON.parse(t.replace(/^\s*const\s+MUSKELN\s*=\s*/,'').trim().replace(/;$/,'')))
}

function container(kopf,teile){
  kopf.abschnitte=teile.map(([n,b])=>[n,b.length])
  const k=Buffer.from(JSON.stringify(kopf)),stuecke=[Buffer.from('BTM1'),Buffer.alloc(4),k]
  stuecke[1].writeUInt32LE(k.length)
  let laenge=8+k.length
  const auffuellen=()=>{const r=(4-laenge%4)%4;if(r)stuecke.push(Buffer.alloc(r));laenge+=r}
  auffuellen()
  for(const [,b] of teile){stuecke.push(Buffer.from(b.buffer,b.byteOffset,b.byteLength));laenge+=b.length;auffuellen()}
  return Buffer.concat(stuecke)
}

export async function flaechenBerechnen(f){
  const glb=fs.readFileSync(basis+'Modelle/'+f+'.glb')
  const {scene}=await new GLTFLoader().parseAsync(glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.byteLength),'')
  const haut=scene.getObjectByName('Koerper')
  const c=haut.geometry.attributes.color,n=c.count,vorher=c.array.slice()
  const gruppen=gruppenListe()
  if(gruppen.length>254)throw Error('Zu viele Muskelgruppen')
  // Anteil genau so, wie markieren() ihn in „Körper“ zeichnet: aus der
  // Farbe je Gruppe zurückgerechnet, ohne gewebe.mjs zu ändern.
  const gw=gewebe(haut,haut.userData.hoehe_m<1.75)
  const rot=new Color('#de172c').toArray()
  const paare=Array.from({length:n},()=>[])
  gruppen.forEach((id,g)=>{
    gw.markieren(new Set([id]))
    for(let i=0;i<n;i++){
      let k=0,d=0
      for(let j=0;j<3;j++){const q=Math.abs(rot[j]-vorher[3*i+j]);if(q>d){d=q;k=j}}
      const a=d>1e-4?(c.array[3*i+k]-vorher[3*i+k])/(rot[k]-vorher[3*i+k]):0
      const q=Math.round(Math.min(1,Math.max(0,a))*255)
      if(q)paare[i].push([g,q])
    }
  })
  gw.markieren(new Set())
  const SLOTS=3,ids=new Uint8Array(SLOTS*n).fill(255),anteil=new Uint8Array(SLOTS*n)
  let voll=0
  for(let i=0;i<n;i++){
    const p=paare[i].sort((a,b)=>b[1]-a[1])
    if(p.length>SLOTS)throw Error('Mehr als '+SLOTS+' Muskelfelder an Punkt '+i)
    if(p.length)voll++
    p.forEach(([g,q],s)=>{ids[s*n+i]=g;anteil[s*n+i]=q})
  }
  const kopf={version:1,figur:f,netz:'Koerper',punkte:n,slots:SLOTS,gruppen,quelle:quellen(f)}
  return {inhalt:container(kopf,[['gruppen',ids],['anteil',anteil]]),punkte:n,belegt:voll}
}

// Prüft die Quellen im Kopf gegen die heutigen Dateien.
export function flaechenAktuell(f){
  const d=basis+flaechenDatei(f)
  if(!fs.existsSync(d))return false
  const b=gunzipSync(fs.readFileSync(d)),l=b.readUInt32LE(4)
  const kopf=JSON.parse(b.toString('utf8',8,8+l))
  return JSON.stringify(kopf.quelle)===JSON.stringify(quellen(f))&&JSON.stringify(kopf.gruppen)===JSON.stringify(gruppenListe())
}
// Für verpacken.mjs und webfassung.mjs: veraltete Dateien neu schreiben.
export async function flaechenAktualisieren(){
  for(const f of FIGUREN){
    if(flaechenAktuell(f))continue
    const {inhalt,punkte,belegt}=await flaechenBerechnen(f)
    fs.writeFileSync(basis+flaechenDatei(f),gzipSync(inhalt,{level:9,mtime:0}))
    console.log('Muskelflächen',f,'neu ·',punkte,'Punkte,',belegt,'in einem Feld')
  }
}
if(process.argv[1]===fileURLToPath(import.meta.url))await flaechenAktualisieren()
