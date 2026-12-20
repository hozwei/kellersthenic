// Einträge der Familie kurzhanteln in Ansichten/uebungen.js.
// Muskeln: Rollen primär/sekundär aus Uebungskatalog/06_Animationsdaten/
// Bewegungsphasen.json (häufigste Rollen der Kurzhantel-Ausführungen je
// Grundübung), nur IDs aus zugwege.mjs. Die Verläufe sind didaktisch wie beim
// Latzug (Stützstellen bei 0, 25, 50, 75, 100 % des Wegs, ohne Messanspruch):
// Armheben mit größtem Hebel oben, Curl in der Mitte, Rudern am Ende des Zugs.
// Zeiten wie clip.mjs: 2 s hin, 1 s halten, 2 s zurück.
import fs from 'node:fs/promises'

const farben={primaer:['#ffaf9f','#de172c'],sekundaer:['#ffe0a2','#f47d08']}
const verlauf={
  heben:{zug:[.15,.45,.75,.95,1],zurueck:[.15,.35,.6,.85,1]},
  curl:{zug:[.2,.6,1,.8,.45],zurueck:[.2,.45,.8,.7,.45]},
  rudern:{zug:[.25,.55,.8,.95,1],zurueck:[.25,.45,.65,.85,1]}
}
const skaliert=(v,f)=>({zug:v.zug.map(x=>+(x*f).toFixed(3)),zurueck:v.zurueck.map(x=>+(x*f).toFixed(3))})
function belastung(primaer,sekundaer,art){
  const b={}
  for(const id of primaer)b[id]={rolle:'primaer',...skaliert(verlauf[art],1)}
  for(const id of sekundaer)b[id]={rolle:'sekundaer',...skaliert(verlauf[art],.6)}
  return b
}
const griff=(art,titel)=>({modell:'ATIVAFIT Kurzhantel',position:'mittelgriff',art,titel})
export const kurzhanteluebungen=[
  {id:'kh_frontheben',name:'Frontheben mit Kurzhanteln',katalog:'GRU-021',
   belastung:belastung(['schulter_vorn'],['brust','saegemuskel','trapez'],'heben'),griff:griff('Obergriff','Obergriff')},
  {id:'kh_seitheben',name:'Seitheben mit Kurzhanteln',katalog:'GRU-020',
   belastung:belastung(['schulter_mitte'],['trapez','saegemuskel','rotatoren'],'heben'),griff:griff('Obergriff','Obergriff')},
  {id:'kh_curl',name:'Bizepscurl mit Kurzhanteln',katalog:'GRU-036',
   belastung:belastung(['bizeps','brachialis'],['oberarmspeiche'],'curl'),griff:griff('Neutralgriff zu Untergriff','Neutral zu Untergriff')},
  {id:'kh_rudern',name:'Rudern vorgebeugt mit Kurzhanteln',katalog:'GRU-027',
   belastung:belastung(['latissimus'],['trapez','schulter_hinten','bizeps','brachialis'],'rudern'),griff:griff('Neutralgriff','Neutralgriff')}
].map(u=>({id:u.id,name:u.name,katalog:u.katalog,standort:'keller',geraete:['kurzhanteln'],familie:'kurzhanteln',
  dauer:5,zugEnde:2,halteEnde:3,farben,belastung:u.belastung,griff:u.griff}))

if(import.meta.main){
  const datei='../Ansichten/uebungen.js'
  const katalog=JSON.parse((await fs.readFile(datei,'utf8')).replace(/^\s*const UEBUNGEN\s*=\s*/,'').replace(/;\s*$/,''))
  for(const u of kurzhanteluebungen)katalog[u.id]=u
  await fs.writeFile(datei,'const UEBUNGEN = '+JSON.stringify(katalog,null,2)+';\n')
  console.log('uebungen.js ·',Object.keys(katalog).length,'Einträge')
}
