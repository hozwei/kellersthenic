// Prüft atemArt (atmung.mjs) gegen Atemtexte des Katalogs 1.30. Aufruf: node atmungtest.mjs
// Die Liste ist von Hand durchgesehen. Ein neuer Katalogtext wird gemeldet und muss hier eingetragen werden.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {atemArt,katalogPfad,atmungPruefen} from './atmung.mjs'
const SOLL={
  ein:['Einatmen','Atme ruhig ein','Beginne das Einatmen','Atme weiter ein','Schließe die Einatmung ruhig ab','Atme locker ein','Atme beim Absenken ein',
    'Atme beim Aufrichten ein','Atme ein, dann atme ruhig weiter','Atme beim Senken ein','Atme vor dem Absenken ein','Atme vor dem Absprung ein','Atme beim Absetzen ein'],
  aus:['Ausatmen','Beginne das Ausatmen','Atme gleichmäßig aus','Beende die Ausatmung','Atme lang aus, halte die Rippen ruhig','Ausatmen, ohne zu pressen',
    'Atme kontrolliert aus, ohne zu pressen','Atme beim Verlängern aus','Atme ruhig aus','Atme locker aus','Atme kurz aus','Atme beim Öffnen aus','Atme beim Hochziehen aus',
    'Atme beim Heben aus','Atme kräftig aus','Atme beim Beugen aus','Atme beim Ziehen aus','Atme beim Herunterführen aus','Atme beim Drücken aus','Atme beim Absinken aus',
    'Atme beim Zug aus, atme im Halt ruhig weiter','Atme beim Aufrichten aus','Atme beim Aufrollen aus','Atme beim Absetzen aus','Atme beim Aufdrehen aus',
    'Drehe mit dem Ausatmen','Atme beim Drehen aus','Atme aus, dann atme ruhig weiter','Atme beim Neigen aus','Atme lang aus','Atme ruhig aus, dann atme gleichmäßig weiter',
    'Ausatmen beim Heben','Atme beim Aufstehen aus','Atme beim Zurückführen aus','Atme beim Zurückdrücken aus','Atme beim Anheben aus','Atme beim Absprung aus',
    'Atme beim Vorbeugen aus','Atme beim Absenken aus','Atme beim Abheben aus','Atme beim Heranziehen aus','Atme weiter aus','Atme zu Beginn jedes Kreises aus'],
  neutral:['Atme ruhig weiter','Atme ruhig','Weiteratmen','Atme gleichmäßig weiter','Lass den Atem frei fließen','Lass den Atem fließen','Atme ruhig und gleichmäßig',
    'Atme vor dem nächsten Zug ruhig neu','Passe den Atem dem schnellen Ablauf an, halte ihn nicht lange an','Passe den Atem an den Bewegungsrhythmus an, halte ihn nicht an',
    'Atme gleichmäßig','Atme gleichmäßig im Schrittrhythmus','Atme ruhig und kontrolliere die Rippen','Atme ruhig weiter, ohne zu pressen','Atme beim Stützwechsel weiter',
    'Atme ruhig weiter, atme bei Bedarf neu ein','Bleibe im eigenen Atemrhythmus','Atme locker weiter','Atme ohne Pressen weiter','Einatmen in der Mitte, ausatmen zur Seite',
    'Atme ruhig und gleichmäßig weiter','Atme ruhig und tief weiter','Atme ruhig ein und aus','Atme ruhig und tief, gib mit dem Ausatmen nach','5–10 tiefe Atemzüge',
    'Atme ruhig weiter, presse nicht','Atme locker','Halte kurz','Halte den Atem nicht an','Atme im Rhythmus weiter','Atme im Laufrhythmus weiter','Atme rhythmisch','Werde ruhiger']
}
const bekannt=new Map()
for(const [art,texte] of Object.entries(SOLL))for(const t of texte){assert.equal(atemArt(t),art,t);bekannt.set(t,art)}
let neu=0
if(fs.existsSync(katalogPfad)){
  for(const e of JSON.parse(fs.readFileSync(katalogPfad,'utf8')))for(const p of e.phasen||[])if(!bekannt.has(p.atmung)){neu++;console.warn('Neuer Atemtext:',JSON.stringify(p.atmung),'→',atemArt(p.atmung))}
}
console.log('atemArt:',bekannt.size,'Texte geprüft',neu?', '+neu+' neue Texte (durchsehen und eintragen)':'')
console.log('Atmung der Animationen:',atmungPruefen())
if(neu)process.exitCode=1
