// Webfassung = App für das Handy (Fassung 2, Uebungsformat.md, „Fassung 2
// für die App“). Nur die Oberfläche: keine Körperschichten, Atlanten,
// Gewebespuren und kein Hintergrundprozess (Entscheidung vom 19.12.2026:
// „Dann streichen wir alle ebenen bis auf die "normale" für die app im model
// lassen wirs.“). Die Vorschau (verpacken.mjs) behält alles.
// Aufteilung: Seite mit Übersicht aller Übungen (ID, Name, Ort, Geräte,
// Muskeln), Übungsdaten in Blöcken zu 50, Figur als GLB-Hülle plus Hautdatei,
// Übung als Bewegung (zuerst) plus Formen (danach), Latzug mit eigenem
// Latzugkörper je Figur (latzugdateien.mjs). Jede Datei trägt die
// Prüfsumme im Namen und darf dauerhaft im Cache bleiben, nur index.html und
// sw.js nicht. Gut packbare Dateien liegen als .gz daneben (nginx gzip_static).
// Aufruf: node webfassung.mjs <Zielordner> [--test=1000]
//   --test=N  hängt N erzeugte Testeinträge an (Messung mit 1.000 Übungen).
//   --geraete-original  Geräte unverändert (nur zum Vergleich beim Messen).
//
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import {gzipSync,gunzipSync} from 'node:zlib'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'
import {aktuellPruefen} from './uebungsexport.mjs'
import {figurTeilen,uebungTeilen,bindungKuerzen} from './appdateien.mjs'
import {latzugKoerper,latzugTeilen,naheImHintergrund,sha} from './latzugdateien.mjs'
import {geraetFuerApp} from './geraetkompakt.mjs'
import {atmungPruefen} from './atmung.mjs'
import {flaechenAktualisieren,flaechenDatei} from './muskelflaechen.mjs'
import {koerpermuskelnAktualisieren} from './koerpermuskeln.mjs'

const ordner=path.dirname(fileURLToPath(import.meta.url))
const basis=path.join(ordner,'../Ansichten/')
const ziel=path.resolve(process.argv[2]||'')
if(!process.argv[2]||process.argv[2].startsWith('--'))throw Error('Zielordner angeben')
if(ziel.startsWith(path.resolve(ordner,'..')))throw Error('Zielordner liegt im Projekt · '+ziel)
const geraeteOriginal=process.argv.includes('--geraete-original')
const testzahl=+(process.argv.find(a=>a.startsWith('--test='))?.slice(7)||0)
const BLOCK=50,FIGUREN=['maennlich','weiblich']
const lese=p=>fs.readFileSync(basis+p)
const text=p=>lese(p).toString('utf8')
const hash=b=>crypto.createHash('sha256').update(b).digest('hex').slice(0,12)
const jsWert=(datei,name)=>JSON.parse(text(datei).replace(new RegExp('^\\s*const\\s+'+name+'\\s*=\\s*'),'').trim().replace(/;$/,''))

const szenen=await aktuellPruefen()
atmungPruefen()
await flaechenAktualisieren()
koerpermuskelnAktualisieren()
const uebungen=jsWert('uebungen.js','UEBUNGEN')

// Name mit Prüfsumme vor der ersten Endung (kh_curl_maennlich.<h>.bew.bin).
const benennen=(p,inhalt)=>{const d=path.posix.dirname(p),n=path.posix.basename(p),i=n.indexOf('.');return (d==='.'?'':d+'/')+n.slice(0,i)+'.'+hash(inhalt)+n.slice(i)}
const ausgabe=new Map(),zuordnung={}
// Bewegungen und Formen gehen gleich auf die Platte: Bei über 600 Übungen passen sie nicht mehr zusammen in den Speicher.
const lager=ziel+'.teile';fs.rmSync(lager,{recursive:true,force:true});fs.mkdirSync(lager,{recursive:true})
const ablegen=(p,inhalt)=>{const n=benennen(p,inhalt)
  if(n.startsWith('Uebungen/')){const aus=path.join(lager,path.posix.basename(n));if(!ausgabe.has(n))fs.writeFileSync(aus,inhalt);ausgabe.set(n,{aus})}
  else ausgabe.set(n,Buffer.from(inhalt))
  return n}
const abbilden=(p,inhalt)=>(zuordnung[p]=ablegen(p,inhalt))

// Geräte und Muskelkarte über window.DATEIEN. Die Latzugszenen kommen als
// Latzugkörper, Bewegung und Formen (latzugdateien.mjs), nicht als GLB.
const latzuege=Object.values(uebungen).filter(u=>u.familie==='latzug').map(u=>u.id)
const kompakt=new Set([...Object.keys(szenen),...latzuege.flatMap(id=>FIGUREN.map(f=>id+'_'+f))])
// Geräte kompakt (geraetkompakt.mjs): Doppelte einmal, UV nur mit Textur,
// meshopt ohne Quantisierung; jede Datei wird sofort gegen das Original
// geprüft (Lage, Normalen, Dreiecke Bit für Bit).
const geraeteBericht={}
for(const n of fs.readdirSync(basis+'Modelle').sort()){
  if(!n.endsWith('.glb')||kompakt.has(n.slice(0,-4))||FIGUREN.includes(n.slice(0,-4)))continue
  const g=geraeteOriginal?{glb:lese('Modelle/'+n),art:'original'}:await geraetFuerApp(lese('Modelle/'+n),n)
  abbilden('Modelle/'+n,g.glb)
  geraeteBericht[n]={art:g.art,vorher_kb:g.vorher_kb,nachher_kb:g.nachher_kb}
}
abbilden('muskelkarte.svg',lese('muskelkarte.svg'))

// Figuren: Hülle, Haut, Gewichte der Grundfigur.
const figuren={},bericht={figuren:{},uebungen:{},geraete:geraeteBericht}
for(const f of FIGUREN){
  const t=figurTeilen(lese('Modelle/'+f+'.glb'),f,{datei:'Modelle/'+f+'.glb',sha256:crypto.createHash('sha256').update(lese('Modelle/'+f+'.glb')).digest('hex')})
  figuren[f]={huelle:ablegen('Figuren/'+f+'.glb',t.huelle),haut:ablegen('Figuren/haut_'+f+'.bin',t.haut),gewichte:ablegen('Figuren/gewichte_'+f+'.bin',t.gewichte),
    flaechen:ablegen('Figuren/flaechen_'+f+'.bin',gunzipSync(lese(flaechenDatei(f))))}
  bericht.figuren[f]=t.abweichung
}
// Übungen: Bewegung und Formen getrennt, Bindung entpackt (gzip macht der Server).
const appSzenen={}
for(const [s,e] of Object.entries(szenen)){
  const t=uebungTeilen(gunzipSync(lese(e.datei)))
  const bindung=ablegen(e.bindung.replace(/\.bin\.gz$/,'.bin').replace(/_[0-9a-f]{8}\.bin$/,'.bin'),bindungKuerzen(gunzipSync(lese(e.bindung))))
  appSzenen[s]={bew:ablegen('Uebungen/'+s+'.bew.bin',t.bewegung),form:ablegen('Uebungen/'+s+'.form.bin',t.formen),bindung,
    geraete:Object.fromEntries(e.geraete.map(g=>[g,zuordnung[g]||abbilden(g,lese(g))]))}
}

// Latzug: je Figur ein Latzugkörper (mittlerer Griff), je Griff Bewegung mit
// Griffteil und Formen. Jede Datei wird beim Bau gegen die Szene geprüft.
if(latzuege.length&&!latzuege.includes('latzug'))throw Error('Latzug ohne mittleren Griff')
const geraetDateien=new Map(['multipresse','bank'].map(g=>['Modelle/'+g+'.glb',lese('Modelle/'+g+'.glb')]))
// Nahstellen der Haut je Szene in eigenen Threads (je rund 45 s, parallel).
const nahe=new Map(latzuege.flatMap(id=>FIGUREN.map(f=>id+'_'+f)).map(s=>[s,naheImHintergrund(lese('Modelle/'+s+'.glb'))]))
bericht.latzug={}
for(const f of latzuege.length?FIGUREN:[]){
  const mittel=lese('Modelle/latzug_'+f+'.glb'),fg=lese('Modelle/'+f+'.glb')
  const koerper=await latzugKoerper(mittel,f,{datei:'Modelle/latzug_'+f+'.glb',sha256:sha(mittel)})
  const koerperDatei=ablegen('Uebungen/latzugkoerper_'+f+'.bin',koerper.inhalt)
  for(const id of latzuege){
    const s=id+'_'+f,glb=lese('Modelle/'+s+'.glb')
    const e=await latzugTeilen({szeneId:s,glb,quelle:{datei:'Modelle/'+s+'.glb',sha256:sha(glb)},koerper,koerperDatei:'Uebungen/latzugkoerper_'+f+'.bin',
      figurGlb:fg,figurQuelle:{datei:'Modelle/'+f+'.glb',sha256:sha(fg)},geraete:geraetDateien,nahe:nahe.get(s)})
    appSzenen[s]={bew:ablegen('Uebungen/'+s+'.bew.bin',e.bewegung),form:ablegen('Uebungen/'+s+'.form.bin',e.formen),koerper:koerperDatei,
      geraete:Object.fromEntries([...geraetDateien.keys()].map(g=>[g,zuordnung[g]]))}
    bericht.latzug[s]={abweichung:e.abweichung,griffteil_punkte:e.punkte,exakte_punkte:e.exakt,nahstellen_punkte:e.nahe}
  }
}

// Katalog: Übersicht in der Seite, Daten in Blöcken.
const liste=Object.values(uebungen).map(u=>({...u}))
if(testzahl){
  // Vorlagen nur aus Übungen im kompakten Format, ohne den Latzug (er hängt an seiner Familie).
  const vorlagen=Object.values(uebungen).filter(u=>u.familie!=='latzug'&&FIGUREN.every(f=>appSzenen[u.id+'_'+f]))
  let z=12345;const zufall=()=>(z=(z*1103515245+12345)&0x7fffffff)
  const woerter=Array.from({length:600},(_,i)=>{let w='';for(let k=0;k<3+i%9;k++)w+='abdeghiklmnorstuwzäöüß'[(i*7+k*13+(i>>3))%22];return w})
  for(let i=1;i<=testzahl;i++){
    const v=vorlagen[i%vorlagen.length],id='test_'+String(i).padStart(4,'0')
    // Rund 1 KB Text je Eintrag wie die Anzeigefelder des Katalogs (Format-Messung.md).
    const textfeld=n=>Array.from({length:n},()=>woerter[zufall()%woerter.length]).join(' ')
    liste.push({...structuredClone(v),id,szene:v.szene||v.id,name:'Test '+String(i).padStart(4,'0')+' · '+v.name,familie:'test_'+String(Math.floor((i-1)/50)).padStart(2,'0'),griff:undefined,
      test:{dos:[textfeld(25),textfeld(25)],donts:[textfeld(25)],technik:textfeld(40),start:textfeld(20)}})
  }
}
// Startübung: die erste Kurzhantelübung o. Ä., nie der Latzug (eigener Körper, mehr Daten).
const start=liste.find(u=>u.familie!=='latzug'&&FIGUREN.every(f=>appSzenen[(u.szene||u.id)+'_'+f]))
if(!start)throw Error('Keine Übung im kompakten Format für den Start')
const daten={},stub={}
liste.forEach((u,i)=>{
  const sz=u.szene||u.id,block=Math.floor(i/BLOCK)
  const d={...u}
  const eigene=Object.fromEntries(FIGUREN.filter(f=>appSzenen[sz+'_'+f]).map(f=>[f,appSzenen[sz+'_'+f]]))
  if(Object.keys(eigene).length)d.szenen=eigene
  daten[u.id]=d
  stub[u.id]={id:u.id,name:u.name,familie:u.familie,standort:u.standort,geraete:u.geraete,muskeln:Object.keys(u.belastung||{}),block,
    ...(u.griff?{griff:u.griff}:{}),...(u.szene?{szene:u.szene}:{})}
})
const bloecke=[]
for(let b=0;b*BLOCK<liste.length;b++){
  const inhalt=Object.fromEntries(liste.slice(b*BLOCK,(b+1)*BLOCK).map(u=>[u.id,daten[u.id]]))
  bloecke.push(ablegen('Uebungsdaten/block_'+String(b).padStart(3,'0')+'.json',Buffer.from(JSON.stringify(inhalt))))
}
// Bündel der App (ohne Innenansicht) und Exporter für den Download.
const buendel=async(eingang,name,plugins=[])=>(await build({entryPoints:[path.join(ordner,eingang)],bundle:true,minify:true,format:'iife',globalName:name,write:false,logLevel:'warning',plugins})).outputFiles[0].contents
const exporter=ablegen('exporter.js',await buendel('bundle-export.mjs','BDX'))
// Körper-Bündel: three.js nicht noch einmal, sondern aus BD.drei.
const ausApp={name:'drei-aus-app',setup(b){
  b.onResolve({filter:/^three$/},()=>({path:'three',namespace:'drei'}))
  b.onLoad({filter:/.*/,namespace:'drei'},()=>({contents:'module.exports=globalThis.BD.drei',loader:'js'}))
}}
const koerperCode=await buendel('bundle-koerper.mjs','BDK',[ausApp])
const koerper=ablegen('koerper.js',koerperCode)
const app={start:start.id,figuren,bloecke,exporter,koerper}
const startdaten={...daten[start.id]}
let uebersicht='const APP='+JSON.stringify(app)+';\nconst UEBUNGEN='+JSON.stringify(stub)+';\n'+
  'Object.assign(UEBUNGEN[APP.start],'+JSON.stringify(startdaten)+');\nconst SZENEN={};\n'+
  'for(const [f,sz] of Object.entries(UEBUNGEN[APP.start].szenen||{}))SZENEN[(UEBUNGEN[APP.start].szene||APP.start)+"_"+f]={...sz,figur:f};\n'
const skripte={'technik.js':ablegen('technik.js',await buendel('bundle-app.mjs','BD')),'uebungen.js':ablegen('uebersicht.js',Buffer.from(uebersicht))}
const schrift=ablegen('Manrope.woff2',lese('Manrope-App.woff2'))
const css=ablegen('stil.css',Buffer.from(text('stil.css').replace('url(Manrope.ttf) format("truetype")','url('+path.posix.basename(schrift)+') format("woff2")')))
if(!ausgabe.get(css).toString().includes('woff2'))throw Error('Schrift in stil.css nicht ersetzt')
let html=text('index.html')
html=html.replace(/\s*<!--NUR-MODELL[\s\S]*?<!--\/NUR-MODELL-->/g,'')
if(html.includes('Körperschichten'))throw Error('Abschnitt Körperschichten nicht entfernt')
html=html.replace('<link rel="stylesheet" href="stil.css">',()=>'<link rel="preload" href="'+schrift+'" as="font" type="font/woff2" crossorigin>\n  <link rel="stylesheet" href="'+css+'">\n  <link rel="manifest" href="app.webmanifest">')
html=html.replace(/\s*<script src="szenen\.js"><\/script>/,'')
html=html.replace(/<script src="([\w.-]+\.js)"><\/script>/g,(_,p)=>'<script src="'+(skripte[p]||ablegen(p,lese(p)))+'"></script>')
for(const l of ['Three-Lizenz.txt','Manrope-Lizenz.txt'])ausgabe.set(l,lese(l))
html=html.replace('<!--DATEIMODUS-->',()=>'<script>window.DATEIEN='+JSON.stringify(zuordnung)+'</script>')
if(!html.includes('window.DATEIEN='))throw Error('Marke <!--DATEIMODUS--> fehlt in index.html')
ausgabe.set('index.html',Buffer.from(html))
ausgabe.set('app.webmanifest',Buffer.from(JSON.stringify({name:'Kellersthenic',short_name:'Kellersthenic',start_url:'./',display:'standalone',background_color:'#f4f6f7',theme_color:'#190C41',lang:'de',
  icons:[{src:'icon.svg',sizes:'any',type:'image/svg+xml'}]})))
ausgabe.set('icon.svg',Buffer.from(html.match(/<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="32"[\s\S]*?<\/svg>/)[0]))
// Service Worker: Kern vorab, alles andere beim ersten Abruf in den Cache.
const kern=['./','app.webmanifest','icon.svg',...[...html.matchAll(/(?:src|href)="([^"#:]+\.(?:js|css|woff2))"/g)].map(m=>m[1]),'muskelkarte.svg'].map(p=>zuordnung[p]||p)
const version=hash(Buffer.from(kern.join()+html))
ausgabe.set('sw.js',Buffer.from(text('../Modellbau/sw-vorlage.js').replace("'@KERN@'",JSON.stringify(kern)).replace('@VERSION@',version)))

fs.rmSync(ziel,{recursive:true,force:true})
let gesamt=0,gepackt=0
for(const [n,wert] of ausgabe){
  const inhalt=wert.aus?fs.readFileSync(wert.aus):wert,datei=path.join(ziel,n)
  fs.mkdirSync(path.dirname(datei),{recursive:true})
  fs.writeFileSync(datei,inhalt)
  gesamt+=inhalt.length
  if(!n.endsWith('.gz')){
    const gz=gzipSync(inhalt,{level:9})
    if(gz.length<.95*inhalt.length){fs.writeFileSync(datei+'.gz',gz);gepackt+=gz.length}
    else gepackt+=inhalt.length
  }else gepackt+=inhalt.length
}
fs.rmSync(lager,{recursive:true,force:true})
const gz=n=>{const f=path.join(ziel,n);return fs.existsSync(f+'.gz')?fs.statSync(f+'.gz').size:fs.statSync(f).size}
const seite=['index.html',skripte['technik.js'],skripte['uebungen.js'],css,schrift,zuordnung['muskelkarte.svg'],...[...html.matchAll(/src="([\w.-]+\.js)"/g)].map(m=>m[1])]
bericht.seite_kb=Math.round([...new Set(seite)].reduce((s,n)=>s+gz(n),0)/1e3)
bericht.uebersicht_kb=Math.round(gz(skripte['uebungen.js'])/1e3)
bericht.figur_kb=Object.fromEntries(FIGUREN.map(f=>[f,Object.fromEntries(Object.entries(figuren[f]).map(([k,n])=>[k,Math.round(gz(n)/1e3)]))]))
bericht.bloecke=bloecke.length
bericht.block_kb=Math.round(Math.max(...bloecke.map(gz))/1e3)
for(const [s,e] of Object.entries(appSzenen))bericht.uebungen[s]={bew_kb:+(gz(e.bew)/1e3).toFixed(1),form_kb:Math.round(gz(e.form)/1e3),...(e.koerper?{koerper_kb:Math.round(gz(e.koerper)/1e3)}:{})}
fs.writeFileSync(path.join(ziel,'..',path.basename(ziel)+'-bericht.json'),JSON.stringify(bericht,null,1))
console.log('Webfassung (App)',ziel,'·',ausgabe.size,'Dateien,',(gesamt/1e6).toFixed(1),'MB, über das Netz',(gepackt/1e6).toFixed(1),'MB ·',liste.length,'Übungen,',bloecke.length,'Blöcke · Seite',bericht.seite_kb,'KB')
