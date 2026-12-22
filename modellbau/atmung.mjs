// Atmung in der 3D-Ansicht. Auftrag vom 20.12.2026: „können wir easy ein und
// ausatmen mit einbauen wenn es relevant ist?“ und „nein das mit dem atmen ist eine anforderung die umgesetzt
// werden muss, wo wann und wie überlasse ich dir“.
//
// Die Atmung kommt aus dem Katalog (phasen[].atmung), nicht aus neuen Angaben in den Animationen. Hier steht je
// Animation nur, welche Katalogausführung sie zeigt und welcher Abschnitt der Animation zu welcher Phase gehört.
//
// Abschnitte (Zeitfolge der Animation, Felder dauer, zugEnde, halteEnde in uebungen.js):
//   start    Ausgangsstellung, nur der Zeitpunkt 0 (angehalten am Anfang, unter „Körper“ Bewegung 0 %)
//   hin      0 bis zugEnde
//   halten   zugEnde bis halteEnde
//   zurueck  halteEnde bis dauer
//   umlauf1  erste Hälfte eines Umlaufs, umlauf2 zweite Hälfte (Rumpfdrehung)
//   ganz     der ganze Ablauf (etwa Gehen mit Last: eine Phase, viele Schritte)
// Ein Abschnitt ohne Katalogphase zeigt keinen Hinweis (nichts dazuerfinden).
// bezug:
//   genau        die Animation ist diese Katalogübung (Latzug, UEB-000295 bis -297)
//   ausfuehrung  Beispiel einer Grundübung (GRU); die Animation zeigt genau diese Ausführung der Grundübung
//   aehnlich     Beispiel einer Grundübung ohne genau passende Ausführung; nächstliegende Ausführung derselben
//                Grundübung (der Unterschied steht in hinweis)
//
// Übungen aus freigaben.json (Reihe vom 22.12.2026, appuebungen.mjs) sind immer „genau“. Bei ihnen dürfen Phasen offen
// bleiben, die die Animation nicht zeigt (etwa ein zweiter Durchgang); sie stehen dann nur im Text der App.
//
// Aufruf: node atmung.mjs            schreibt das Feld atmung in Ansichten/uebungen.js und Ansichten/atmung.js
//         node atmung.mjs --pruefen  prüft nur, ob beides zum Katalog passt (webfassung.mjs, verpacken.mjs)
// Nach latzug.mjs oder kurzhanteluebungen.mjs (sie schreiben ihre Einträge neu) wieder node atmung.mjs ausführen.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'

// Phase 1..n → [Abschnitt, erwarteter Phasenname]. Ändert der Katalog Namen oder Reihenfolge, bricht atmung.mjs ab und
// die Zuordnung muss neu durchgesehen werden (die Uhrzeiten stehen nur beim Latzug im Katalog).
const S=(abschnitte,namen)=>Object.fromEntries(abschnitte.map((a,i)=>[i+1,[a,namen[i]]]))
const VIER=S(['start','hin','halten','zurueck'],['Ansetzen','Kraftphase','Zielposition','Rückführung'])
const KH=S(['start','hin','halten','zurueck'],['Hebel einstellen','Anheben','Höhe prüfen','Gebremst senken'])

const FREIGABEN=fileURLToPath(new URL('./freigaben.json',import.meta.url))
const freigaben=fs.existsSync(FREIGABEN)?JSON.parse(fs.readFileSync(FREIGABEN,'utf8')):{}

// Übungen mit eigener Szene (Ansichten/uebungen.js)
export const ZUORDNUNG={
  latzug:{katalog:'UEB-000296',bezug:'genau',phasen:VIER},
  latzug_eng:{katalog:'UEB-000295',bezug:'genau',phasen:VIER},
  latzug_neutral:{katalog:'UEB-000297',bezug:'genau',phasen:VIER},
  kh_frontheben:{katalog:'UEB-000428',bezug:'ausfuehrung',phasen:KH},
  kh_seitheben:{katalog:'UEB-000422',bezug:'ausfuehrung',phasen:KH},
  kh_curl:{katalog:'UEB-000444',bezug:'aehnlich',phasen:S(['start','hin','halten','zurueck'],['Griff einstellen','Ellenbogen beugen','Oben kontrollieren','Gebremst öffnen']),
    hinweis:'Die Animation dreht aus dem Neutralgriff in den Untergriff.'},
  kh_rudern:{katalog:'UEB-000390',bezug:'ausfuehrung',phasen:S(['start','hin','halten','zurueck'],['Stützpunkte ordnen','Ziehen','Zugende halten','Kontrolliert lösen'])}
}
for(const [id,f] of Object.entries(freigaben)){
  assert(!ZUORDNUNG[id],id+' · doppelt zugeordnet')
  ZUORDNUNG[id]={katalog:f.eintrag.katalog,bezug:'genau',phasen:f.phasen,zeiten:f.zeiten,teilweise:true}
}

// Bewegungen ohne Gerät unter „Körper“ (posen.mjs). Dort gibt es keinen Clip, sondern den Regler „Bewegung“:
// 0 % ist die Ausgangsstellung, 100 % das Ende der Hinbewegung. Steigt der Regler, gilt hin, fällt er, zurueck;
// bei 100 % halten. Zeiten wie clip.mjs: 2 s hin, 1 s halten, 2 s zurück, Umlauf 5 s.
export const KOERPER={
  ausfallschritt:{grund:'GRU-002',katalog:'UEB-001294',bezug:'aehnlich',
    phasen:S(['start','hin','halten','zurueck'],['Schrittstand einrichten','Absenken','Tiefster Punkt','Aufstehen']),
    hinweis:'Die Animation beugt weniger tief.'},
  knieheben:{grund:'GRU-055',katalog:'UEB-000091',bezug:'ausfuehrung',phasen:S(['hin','halten','zurueck'],['Überwinden','Halten','Nachgeben'])},
  frontheben:{grund:'GRU-021',katalog:'UEB-000428',bezug:'aehnlich',phasen:KH,hinweis:'Die Animation ist ohne Kurzhanteln.'},
  armseitheben:{grund:'GRU-020',katalog:'UEB-000422',bezug:'aehnlich',phasen:KH,hinweis:'Die Animation ist ohne Kurzhanteln.'},
  hueftbeuge:{grund:'GRU-006',katalog:'UEB-000050',bezug:'aehnlich',phasen:S(['hin','zurueck'],['Nachgeben','Überwinden']),
    hinweis:'In der Animation hängen die Arme, im Katalog liegen die Hände am Kopf.'},
  rueckseitheben:{grund:'GRU-022',katalog:'UEB-000432',bezug:'aehnlich',phasen:KH,hinweis:'Die Animation ist ohne Kurzhanteln.'},
  standwaage:{grund:'GRU-052',katalog:'UEB-000236',bezug:'aehnlich',phasen:S(['hin','halten','zurueck'],['Neigen','Ausrichten','Aufrichten']),
    hinweis:'Die Animation steht am Boden, der Katalog auf dem Band.'},
  // Zuordnung vorhandener Bahnen (Bauchat C1, 20.12.2026; zuordnung.md)
  kosake:{grund:'GRU-001',katalog:'UEB-001295',bezug:'ausfuehrung',
    phasen:S(['start','hin','halten','zurueck'],['Gewicht verlagern','Seitlich absenken','Tiefster Punkt','Zurück oder wechseln']),
    hinweis:'Die Animation beginnt in der Grätsche; das Verlagern geht in das Absenken über.'},
  ausfall:{grund:'GRU-002',katalog:'UEB-000068',bezug:'ausfuehrung',
    phasen:S(['hin','halten','zurueck'],['Nachgeben','Halten','Überwinden']),
    hinweis:'In der Animation reichen die Arme nach vorn, im Katalog liegen die Hände vor den Hüften.'},
  seitheben:{grund:'GRU-009',katalog:'UEB-000053',bezug:'ausfuehrung',
    phasen:S(['hin','halten','zurueck'],['Überwinden','Halten','Nachgeben'])},
  // Bündel M1
  vorbeuge_lang:{grund:'GRU-085',katalog:'UEB-001160',bezug:'ausfuehrung',
    phasen:S(['start','hin','halten','zurueck'],['Hüfte nach hinten schieben','In die Vorbeuge sinken','Zug halten','Aufrichten']),
    hinweis:'In der Animation hängen die Arme von Anfang an, im Katalog gleiten die Hände an den Oberschenkeln abwärts.'},
  graetsch_kniebeuge:{grund:'GRU-001',katalog:'UEB-000225',bezug:'ausfuehrung',phasen:S(['hin','zurueck'],['Nachgeben','Überwinden']),
    hinweis:'In der Animation sind die Hände vor den Oberschenkeln, im Katalog liegen sie an den Hüften.'},
  seitbeuge_federnd:{grund:'GRU-080',katalog:'UEB-001251',bezug:'ausfuehrung',
    phasen:S(['start','hin','halten','zurueck'],['Einrichten','Neigen','Kleine Wippbewegungen','Aufrichten']),
    hinweis:'Die Animation neigt einmal und wippt nicht nach.'},
  // Umlauf (mobilitaet.mjs, rumpfdrehung): erste Hälfte Drehung nach links, zweite nach rechts. Phase 1 des Katalogs
  // („linken Ellbogen zum rechten Knie“) ist die Drehung nach rechts.
  rumpfdrehung:{grund:'GRU-047',katalog:'UEB-000093',bezug:'aehnlich',phasen:S(['umlauf2','umlauf1'],['Koordinieren','Koordinieren']),umlauf:true,
    hinweis:'Die Animation dreht im Stand, der Katalog im Sitz.'},
  rumpfseitbeuge:{grund:'GRU-049',katalog:'UEB-000560',bezug:'aehnlich',
    phasen:S(['hin','halten','zurueck','start'],['Seitlich neigen','Umkehr sichern','Zur Mitte aufrichten','Ausrichten']),
    hinweis:'Die Animation ist ohne Kurzhantel.'}
}
const KOERPER_ZEITEN={dauer:5,zugEnde:2,halteEnde:3}

// Einatmen, Ausatmen oder neutral (weiter, rhythmisch, frei) aus dem Katalogtext. Maßgeblich ist der erste
// Satzteil, außer der Text nennt Ein- und Ausatmen ohne Reihenfolge („Atme ruhig ein und aus“).
// Geprüft gegen alle 89 Atemtexte des Katalogs 1.30 (atmungtest.mjs).
export function atemArt(text){
  const t=String(text||'').toLowerCase()
  const ein=s=>/einatm|\bein\b/.test(s),aus=s=>/ausatm|\baus\b/.test(s)
  if(ein(t)&&aus(t)&&!/\bdann\b/.test(t))return 'neutral'
  const erst=t.split(/,|\bdann\b/)[0]
  return ein(erst)&&!aus(erst)?'ein':aus(erst)&&!ein(erst)?'aus':'neutral'
}

function abschnittZeit(abschnitt,z){
  switch(abschnitt){
    case 'start':return [0,0]
    case 'hin':return [0,z.zugEnde]
    case 'halten':return [z.zugEnde,z.halteEnde]
    case 'zurueck':return [z.halteEnde,z.dauer]
    case 'umlauf1':return [0,z.dauer/2]
    case 'umlauf2':return [z.dauer/2,z.dauer]
    case 'ganz':return [0,z.dauer]
  }
  throw Error('Unbekannter Abschnitt '+abschnitt)
}
const zahl=s=>Number(s.replace(',','.'))

// Baut das Feld atmung einer Animation und prüft es gegen den Katalog.
export function atmungBauen(id,z,eintrag,grund,zeiten){
  assert(eintrag,id+' · Katalogeintrag '+z.katalog+' fehlt')
  if(z.bezug==='genau')assert(!grund||grund===eintrag.id,id+' · genau, aber Animation hat '+grund)
  else{
    assert(['ausfuehrung','aehnlich'].includes(z.bezug),id+' · bezug')
    assert.equal(eintrag.ordnung?.grund_id,grund,id+' · '+z.katalog+' gehört nicht zur Grundübung '+grund)
  }
  // Geräteübungen bringen eigene Zeiten mit (längere Abläufe, Phasen in Durchgängen mehrfach): nur Name und Reihenfolge prüfen.
  if(z.zeiten){
    let zuletzt=0
    return {katalog:z.katalog,name:eintrag.name,bezug:z.bezug,phasen:z.zeiten.map(([nr,name,abschnitt,von,bis])=>{
      const p=eintrag.phasen.find(q=>q.nr===nr)
      assert(p?.phase===name&&p.atmung,id+' · Phase '+nr+' von '+z.katalog+' heißt jetzt „'+p?.phase+'“ statt „'+name+'“')
      assert(von>=zuletzt-1e-6||(von===0&&bis===0),id+' · Phase '+nr+' beginnt vor der vorigen');assert(bis>=von&&bis<=zeiten.dauer+1e-6,id+' · Zeit der Phase '+nr)
      zuletzt=Math.max(zuletzt,von)
      return {nr,phase:p.phase,atmung:p.atmung,art:atemArt(p.atmung),abschnitt,von,bis}
    })}
  }
  const phasen=(eintrag.phasen||[]).filter(p=>!z.teilweise||z.phasen[p.nr])
  assert.deepEqual(Object.keys(z.phasen).map(Number).sort((a,b)=>a-b),phasen.map(p=>p.nr),id+' · nicht jede Phase von '+z.katalog+' zugeordnet')
  const belegt=new Set()
  const aus=phasen.map(p=>{
    const [abschnitt,name]=z.phasen[p.nr]
    assert.equal(p.phase,name,id+' · Phase '+p.nr+' von '+z.katalog+' heißt jetzt „'+p.phase+'“. Zuordnung in atmung.mjs durchsehen.')
    assert(!belegt.has(abschnitt),id+' · Abschnitt '+abschnitt+' doppelt')
    belegt.add(abschnitt)
    assert(p.atmung&&p.phase,id+' · Phase '+p.nr+' ohne Text')
    const [von,bis]=abschnittZeit(abschnitt,zeiten)
    // Steht im Katalog eine Uhrzeit der Animation („Bis 1,94 s“, „1,94–2,28 s“), muss sie passen.
    const m=/^bis (\d+,\d\d) s$/i.exec(p.tempo||'')||/^(\d+,\d\d)–(\d+,\d\d) s$/.exec(p.tempo||'')
    if(m){
      const [a,b]=m.length===3?[zahl(m[1]),zahl(m[2])]:[von,zahl(m[1])]
      assert(Math.abs(a-von)<.006&&Math.abs(b-bis)<.006,id+' · Phase '+p.nr+' „'+p.tempo+'“ passt nicht zu '+von+'–'+bis+' s')
    }
    return {nr:p.nr,phase:p.phase,atmung:p.atmung,art:atemArt(p.atmung),abschnitt,von,bis}
  })
  // Reihenfolge der Bewegung: Phasen folgen den Abschnitten; start nur als erste oder letzte Phase. Im Umlauf ist die
  // Reihenfolge frei (er beginnt in der Mitte).
  const s=aus.findIndex(p=>p.abschnitt==='start')
  assert(s<0||s===0||s===aus.length-1,id+' · start nur am Anfang oder Ende')
  if(!z.umlauf){
    const folge=['hin','halten','zurueck']
    const bewegt=aus.filter(p=>p.abschnitt!=='start'&&!(p.abschnitt==='ganz'&&aus.every(q=>q===p||q.abschnitt==='start'))).map(p=>folge.indexOf(p.abschnitt))
    assert(bewegt.every(i=>i>=0),id+' · Abschnitt')
    assert.deepEqual(bewegt,[...bewegt].sort((a,b)=>a-b),id+' · Phasen nicht in der Reihenfolge der Animation')
  }
  return {katalog:z.katalog,name:eintrag.name,bezug:z.bezug,...(grund&&z.bezug!=='genau'?{grund}:{}),...(z.hinweis?{hinweis:z.hinweis}:{}),
    ...(z.umlauf?{umlauf:true}:{}),phasen:aus}
}

const LATZUG_KATALOG={eng:'UEB-000295',mittel:'UEB-000296',neutral:'UEB-000297'}
export function alleBauen(uebungen,katalog){
  const ids=new Map(katalog.map(e=>[e.id,e]))
  const ergebnis={uebungen:{},koerper:{}}
  for(const [id,u] of Object.entries(uebungen)){
    const z=ZUORDNUNG[u.szene||id]
    assert(z,'Keine Zuordnung der Atmung für '+id+' (Modellbau/atmung.mjs, ZUORDNUNG)')
    const grund=u.familie==='latzug'?LATZUG_KATALOG[u.griff?.position]:u.katalog
    assert(grund,id+' · Katalog-ID der Animation fehlt')
    ergebnis.uebungen[id]=atmungBauen(id,z,ids.get(z.katalog),grund,u)
  }
  for(const [id,z] of Object.entries(KOERPER))ergebnis.koerper[id]=atmungBauen(id,z,ids.get(z.katalog),z.grund,KOERPER_ZEITEN)
  return ergebnis
}

const KOPF='// Erzeugt von Modellbau/atmung.mjs. Nicht von Hand ändern.\n'+
  '// Atmung der Bewegungen unter „Körper“ und Einordnung eines Katalogtexts als Einatmen, Ausatmen oder neutral.\n'
export function atmungJs(koerper){
  return KOPF+'const ATMUNG_KOERPER='+JSON.stringify(koerper)+';\n'+atemArt.toString()+'\n'
}

export const katalogPfad=fileURLToPath(new URL('../Uebungskatalog/03_Übungskatalog/Katalog.json',import.meta.url))
const basis=fileURLToPath(new URL('../Ansichten/',import.meta.url))
const lesen=d=>JSON.parse(fs.readFileSync(basis+d,'utf8').replace(/^\s*const UEBUNGEN\s*=\s*/,'').replace(/;\s*$/,''))

// Prüft Ansichten/uebungen.js und Ansichten/atmung.js gegen den Katalog.
export function atmungPruefen({katalog=katalogPfad}={}){
  const uebungen=lesen('uebungen.js')
  for(const [id,u] of Object.entries(uebungen))assert(u.atmung?.phasen?.length||(ZUORDNUNG[u.szene||id]?.teilweise&&u.atmung),'Atmung fehlt bei '+id+'. Bitte node atmung.mjs ausführen.')
  // Ohne Katalog lässt sich nicht prüfen, ob die Texte aktuell sind: dann abbrechen (Arbeitskopie mit Uebungskatalog/).
  assert(fs.existsSync(katalog),'Katalog fehlt: '+katalog+'. Die Arbeitskopie braucht Uebungskatalog/03_Übungskatalog/Katalog.json.')
  const soll=alleBauen(uebungen,JSON.parse(fs.readFileSync(katalog,'utf8')))
  for(const [id,u] of Object.entries(uebungen))assert.deepEqual(u.atmung,soll.uebungen[id],'Atmung veraltet bei '+id+'. Bitte node atmung.mjs ausführen.')
  assert.equal(fs.readFileSync(basis+'atmung.js','utf8'),atmungJs(soll.koerper),'Ansichten/atmung.js veraltet. Bitte node atmung.mjs ausführen.')
  return 'aktuell'
}

if(import.meta.main){
  if(process.argv.includes('--pruefen')){console.log('Atmung',atmungPruefen());process.exit(0)}
  const uebungen=lesen('uebungen.js')
  const soll=alleBauen(uebungen,JSON.parse(fs.readFileSync(katalogPfad,'utf8')))
  for(const [id,a] of Object.entries(soll.uebungen))uebungen[id].atmung=a
  fs.writeFileSync(basis+'uebungen.js','const UEBUNGEN = '+JSON.stringify(uebungen,null,2)+';\n')
  fs.writeFileSync(basis+'atmung.js',atmungJs(soll.koerper))
  console.log('Atmung ·',Object.keys(soll.uebungen).length,'Übungen,',Object.keys(soll.koerper).length,'Bewegungen unter „Körper“')
}
