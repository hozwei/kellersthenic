// Muskelrollen der Bewegungen unter „Körper“ für die 3D-Färbung (Steuerung
// Nr. 3g, 20.12.2026). Je Bewegung die Katalogausführung, die
// atmung.mjs ihr zuordnet (ATMUNG_KOERPER in Ansichten/atmung.js), und deren
// Feld muskeln (primär, sekundär; stabilisierend nicht). Die Karte kennt 25
// Gruppen; feinere Katalog-IDs zählen zur Gruppe, deren Fläche sie abdeckt
// (Tabelle FEIN), andere ohne Fläche fallen weg (z. B. hueftbeuger).
// Neue Bewegungen bekommen ihre Rollen ohne Handarbeit, sobald atmung.mjs
// sie einer Ausführung zuordnet.
// Aufruf: node koerpermuskeln.mjs [--katalog=<Katalog.json>]
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

const ordner=path.dirname(fileURLToPath(import.meta.url))
const basis=path.join(ordner,'../Ansichten/')
const DATEI='koerpermuskeln.js'
export const FEIN={
  fingerbeuger_oberfl:'unterarmbeuger',fingerbeuger_tief:'unterarmbeuger',handbeuger_radial:'unterarmbeuger',
  handbeuger_ulnar:'unterarmbeuger',pronatoren:'unterarmbeuger',
  fingerstrecker:'unterarmstrecker',handstrecker_radial:'unterarmstrecker',handstrecker_ulnar:'unterarmstrecker',
  supinator:'unterarmstrecker',anconeus:'trizeps',rautenmuskeln:'trapez',schulterblattheber:'trapez',
  quadratus_lumborum:'rueckenstrecker',schenkelbindenspanner:'abduktoren'
}
const jsWert=(t,name)=>JSON.parse(t.replace(new RegExp('^[\\s\\S]*?const\\s+'+name+'\\s*=\\s*'),'').replace(/;\s*\n[\s\S]*$/,'').trim().replace(/;$/,''))

export function koerpermuskelnText(katalogDatei=path.join(ordner,'../Uebungskatalog/03_Übungskatalog/Katalog.json')){
  const MUSKELN=jsWert(fs.readFileSync(basis+'muskeln.js','utf8'),'MUSKELN')
  const atmung=jsWert(fs.readFileSync(basis+'atmung.js','utf8'),'ATMUNG_KOERPER')
  const katalog=new Map(JSON.parse(fs.readFileSync(katalogDatei,'utf8')).map(e=>[e.id,e]))
  const aus={}
  for(const [bewegung,a] of Object.entries(atmung)){
    const e=katalog.get(a.katalog)
    if(!e)throw Error('Katalogausführung fehlt · '+a.katalog+' ('+bewegung+')')
    const belastung={}
    for(const rolle of ['primaer','sekundaer'])for(const roh of e.muskeln?.[rolle]||[]){
      const id=FEIN[roh]||roh
      if(!Object.hasOwn(MUSKELN,id)||belastung[id])continue
      belastung[id]={rolle}
    }
    if(Object.keys(belastung).length)aus[bewegung]={katalog:a.katalog,belastung}
  }
  return '// Erzeugt von Modellbau/koerpermuskeln.mjs. Nicht von Hand ändern.\n'+
    '// Muskelrollen der Bewegungen unter „Körper“ aus der zugeordneten Katalogausführung.\n'+
    'const KOERPER_MUSKELN='+JSON.stringify(aus)+';\n'
}
// Für verpacken.mjs und webfassung.mjs: bei Änderung neu schreiben.
export function koerpermuskelnAktualisieren(katalog){
  const neu=koerpermuskelnText(katalog),datei=basis+DATEI
  if(fs.existsSync(datei)&&fs.readFileSync(datei,'utf8')===neu)return false
  fs.writeFileSync(datei,neu)
  console.log('koerpermuskeln.js neu geschrieben')
  return true
}
if(process.argv[1]===fileURLToPath(import.meta.url))
  koerpermuskelnAktualisieren(process.argv.find(a=>a.startsWith('--katalog='))?.slice(10))
