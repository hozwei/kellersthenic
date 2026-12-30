// Baut die Übungen aus freigaben.json (Reihe vom 22.12.2026: freigegebene Bahnen aus posen.mjs/mobilitaet.mjs) in eine
// Arbeitskopie für die App ein. Im Projekt stehen in Ansichten/uebungen.js und szenen.js nur die sieben Übungen der
// Vorschau: Die Übungsdateien aller Übungen sind zusammen mehrere hundert MB groß.
// Aufruf (nur in einer Arbeitskopie): node appuebungen.mjs <Ordner mit *.ueb.gz und bindung_*.bin.gz> [--nur-vorhandene]
//   Danach node atmung.mjs und node webfassung.mjs <Ziel>. Die Dateien entstehen mit serie.mjs (ohne Gerät, Kurzhanteln) und
//   den Bauwegen der Geräte (geraeteszenen/). Eine Übung kommt nur mit beiden Figuren hinein.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import {fileURLToPath} from 'node:url'
import {dateiLesen} from './uebungsdatei.mjs'
const basis=fileURLToPath(new URL('../Ansichten/',import.meta.url)),quelle=process.argv[2]
if(!quelle||quelle.startsWith('--'))throw Error('Ordner mit den Übungsdateien angeben')
// Der Projektordner hat Plattform/ neben Modellbau/, die Arbeitskopie nicht.
if(fs.existsSync(new URL('../Plattform/',import.meta.url)))throw Error('Nur in einer Arbeitskopie: '+basis)
// Die Wand der Wandübungen (wandlage.mjs, aus den Bahnen) steht noch nicht in der gerechneten Datei: im Kopf ergänzen, die Daten bleiben gleich.
// Der Lader baut sie daraus (wand.mjs), wie bei den Übungen, die sie von Anfang an haben.
function mitWand(inhalt,wand){
  const {kopf}=dateiLesen(inhalt);if(kopf.wand)return inhalt
  const alt=8+inhalt.readUInt32LE(4),daten=inhalt.subarray((alt+3)&~3),text=Buffer.from(JSON.stringify({...kopf,wand}))
  const vorn=Buffer.alloc((8+text.length+3)&~3);inhalt.copy(vorn,0,0,4);vorn.writeUInt32LE(text.length,4);text.copy(vorn,8)
  const neu=Buffer.concat([vorn,daten]),a=dateiLesen(inhalt),b=dateiLesen(neu)
  for(const n of Object.keys(a.teile))if(!Buffer.from(a.teile[n]).equals(Buffer.from(b.teile[n])))throw Error('Wand · Abschnitt '+n+' verändert')
  return neu
}
const wert=(d,n)=>JSON.parse(fs.readFileSync(basis+d,'utf8').replace(new RegExp('^\\s*const\\s+'+n+'\\s*=\\s*'),'').replace(/;\s*$/,''))
const uebungen=wert('uebungen.js','UEBUNGEN'),szenen=wert('szenen.js','SZENEN')
const freigaben=JSON.parse(fs.readFileSync(new URL('./freigaben.json',import.meta.url),'utf8')),fehlt=[]
// Jede Übung muss die Geräte zeigen, die der Katalog für sie nennt (23.12.2026: eine Kniebeuge stand ohne Hanteln und Bank da).
const katalog=new Map(JSON.parse(fs.readFileSync(new URL('../Uebungskatalog/03_Übungskatalog/Katalog.json',import.meta.url),'utf8')).map(u=>[u.id,u]))
function aufbauDerStufe(id,kopf,u,eintrag){
  if(id==='p2_frei_834'){
    if(u.id!=='UEB-001283'||u.stufen?.length!==4||u.stufen[3]!=='Drehe nach dem Aufschwung und aus dem freien Handstand aus'||
       u.umgebung.geraet!=='none'||!u.umgebung.bank?.bedingung?.includes('Nur für Stufe 1.')||
       !u.umgebung.platz.includes('für Stufen 2 und 3 eine freie, feste Wand.')||!u.positionierung.kontakt.includes('oder kein Fußkontakt.')||
       eintrag.ausfuehrung!==u.stufen[3]||eintrag.geraete.length!==0||kopf.geraete.length!==0||kopf.wand)
      throw Error(id+' · Aufbau des freien Handstands passt nicht mehr zum Katalog oder zur Szene')
    const {bank,...aufbau}=u.umgebung
    return aufbau
  }
  if(id!=='p2_frei_831')return u.umgebung
  if(u.id!=='UEB-001320'||u.stufen?.length!==2||u.stufen[1]!=='Stützhand am Boden'||u.umgebung.geraet!=='none'||
     !u.umgebung.bank?.bedingung?.includes('Nur für die erste Stufe:')||!u.positionierung.kontakt.includes('Hand auf Bank oder Boden')||
     eintrag.ausfuehrung!==u.stufen[1]||eintrag.geraete.length!==0||kopf.geraete.length!==0||kopf.wand)
    throw Error(id+' · Aufbau der Bodenstufe passt nicht mehr zum Katalog oder zur Szene')
  const {bank,...aufbau}=u.umgebung
  return aufbau
}
const GERAET={crosstrainer:/(^|\n)Modelle\/crosstrainer\.glb(\n|$)/,ball:/(^|\n)Modelle\/medizinball\.glb(\n|$)/,rudergeraet:/(^|\n)Modelle\/rudergeraet\.glb(\n|$)/,towelwall:/(^|\n)Modelle\/handtuch_schlinge\.glb(\n|$)/,kurzhanteln:/kurzhanteln|hantel_lang|hantel_kappe/,langhantel_frei:/langhantel/,sz_hantel:/sz(_scheiben)?\.glb/,maxxus_81:/multipresse/,sprossenwand:/sprossen/,ringe:/sprossen_zubehoer|ringe\.glb/,giboard_1:/giboard/,wall:/^wand$/m,none:/(?:)/,mark:/(?:)/,slide:/gleitscheiben/,rod:/gymnastikstab/,
  lowbar:/tolymp_cross|multipresse/,parallel:/dips|parallettes/,parallettes:/parallettes/,step:/steppbrett/,stick:/gymnastikstab/,kettlebell:/kettlebell/,baender:/baender/,anchor:/sprossen|baender/,bench:/bank/,bar:/multipresse|sprossen|tolymp_cross/,bars:/parallettes/,dipbarren:/dips/,box:/sprungkasten/,reckanlage:/tolymp_cross/,tolymp:/tolymp_cross/,walltowel:/^wand$|handtuch/m,grip:/sprossen|handtuch/,scheiben:/(^|\/)scheiben(_zwei)?\.glb/m}
function geraetePruefen(id,kopf,umgebung){
  if(['p2_maxxus_654','p2_maxxus_658'].includes(id)&&kopf.geraete.some(g=>/\/bank/.test(g.datei)))return // Beinteil der Bank, ohne Seilzug
  if(['p2_frei_842','p2_frei_851'].includes(id))umgebung={...umgebung,bank:null} // Bank nur für eine andere Stufe, gezeigt ist die Fassung an der Wand bzw. am Boden
  const da=[...kopf.geraete.map(g=>g.datei),...(kopf.wand?['wand']:[])].join('\n'),soll=GERAET[umgebung.geraet]
  if(!soll)throw Error(id+' · Gerät '+umgebung.geraet+' ist appuebungen.mjs unbekannt')
  if(!soll.test(da)||(umgebung.bank&&!/\/bank/.test(da)))throw Error(id+' · Gerät laut Katalog fehlt in der Animation: '+umgebung.geraet+(umgebung.bank?' mit Bank':'')+' (vorhanden: '+(da||'nichts')+')')
}
let neu=0,bytes=0
for(const [id,f] of Object.entries(freigaben)){
  const dateien=['maennlich','weiblich'].map(x=>path.join(quelle,id+'_'+x+'.ueb.gz'))
  if(!dateien.every(d=>fs.existsSync(d))){fehlt.push(id);continue}
  dateien.forEach((d,i)=>{
    const s=id+'_'+['maennlich','weiblich'][i],figur=['maennlich','weiblich'][i]
    let b=fs.readFileSync(d)
    if(f.wand)b=zlib.gzipSync(mitWand(zlib.gunzipSync(b),f.wand[figur]),{level:9})
    const {kopf}=dateiLesen(zlib.gunzipSync(b))
    geraetePruefen(id,kopf,aufbauDerStufe(id,kopf,katalog.get(f.eintrag.katalog),f.eintrag))
    for(const g of [kopf.basis,kopf.bindung,...kopf.geraete]){
      if(!fs.existsSync(basis+g.datei)&&fs.existsSync(path.join(quelle,'..',g.datei)))fs.copyFileSync(path.join(quelle,'..',g.datei),basis+g.datei)
      if(!fs.existsSync(basis+g.datei))throw Error(s+' · fehlt '+g.datei)
    }
    fs.writeFileSync(basis+'Uebungen/'+s+'.ueb.gz',b);bytes+=b.length
    // ohne_szene: Die GLB-Szene (50 MB je Figur) wurde nach dem Vergleich gelöscht; aktuellPruefen lässt nur diese Prüfung aus.
    szenen[s]={datei:'Uebungen/'+s+'.ueb.gz',basis:kopf.basis.datei,bindung:kopf.bindung.datei,geraete:kopf.geraete.map(g=>g.datei),bytes:b.length,quelle:kopf.quelle.sha256,ohne_szene:true}
  })
  uebungen[id]={...f.eintrag,atmung:uebungen[id]?.atmung};neu++
}
if(fehlt.length&&!process.argv.includes('--nur-vorhandene'))throw Error(fehlt.length+' Übungen ohne Datei: '+fehlt.join(', '))
fs.writeFileSync(basis+'uebungen.js','const UEBUNGEN = '+JSON.stringify(uebungen,null,2)+';\n')
fs.writeFileSync(basis+'szenen.js','const SZENEN = '+JSON.stringify(szenen,null,2)+';\n')
console.log(neu,'Übungen eingebaut,',(bytes/1e6).toFixed(1),'MB',fehlt.length?'· ohne Datei: '+fehlt.length:'')
