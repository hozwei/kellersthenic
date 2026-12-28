import {druckorte} from './lastwechsel.mjs'
import {ballensohlen} from './sohlenbogen.mjs'
import {pruefeRueckspruenge,pruefeAuswahl,pruefeMuskelfarben,pruefePolster} from './schichttest.mjs'
import {grundhaltungen,studien,bewegungen,posen} from './posen.mjs'
import {pruefeBankszene} from './bankauflage.mjs'
import {pruefeKniedruck,konturprobe,bodenprobe,vierAuflage,lageAuflage,liegeAuflage} from './koerpertest.mjs'
import {auflageEintrag} from './stuetzen.mjs'
import {atlasLesen} from './skelett.mjs'
import {innenprobe} from './innentest.mjs'
import {haltungen} from './haltung.mjs'
import {spannung} from './gewebe.mjs'
import {Worker,workerData,parentPort,threadId} from 'node:worker_threads'
import {availableParallelism,freemem} from 'node:os'
import {createHash} from 'node:crypto'
import {readFileSync,existsSync,mkdirSync,writeFileSync,renameSync} from 'node:fs'
import {Netz} from './kollision.mjs'
import {anschluesse} from './verbindungen.mjs'
import {pruefeGeometrie,pruefeStandpunkt,pruefeGelenkbahnen,zeitpunkte} from './bewegungstest.mjs'
import fs from 'node:fs/promises'
import assert from 'node:assert/strict'
import {AnimationMixer,Box3,Color,Quaternion,Vector3,Ray,Raycaster} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'

// Node hat keinen Bilddecoder. Die GLB-Prüfung prüft die eingebetteten
// PNG-Köpfe. Farbe und Normalen werden zusätzlich im Browser geprüft.
globalThis.self=globalThis
globalThis.createImageBitmap=async blob=>{
  const png=Buffer.from(await blob.arrayBuffer())
  assert.equal(png.readUInt32BE(0),0x89504e47)
  return {width:png.readUInt32BE(16),height:png.readUInt32BE(20)}
}
const basis = '../Ansichten/'
const lese = p => fs.readFile(basis+p, 'utf8')
const json = async name=>JSON.parse((await lese(name+'.js')).split('=').slice(1).join('=').trim().replace(/;$/, ''))
const knochenatlas=atlasLesen(Uint8Array.from(await fs.readFile(basis+'knochen.bin')).buffer)
const katalog = await json('geraete')
const uebungen=await json('uebungen')
const latzuege=Object.values(uebungen).filter(u=>u.familie==='latzug')
assert.deepEqual(latzuege.map(u=>u.griff.position).sort(),['eng','mittel','neutral'])
for(const u of latzuege){
  assert.equal(u.griff.art,u.griff.position==='neutral'?'Neutralgriff':'Obergriff')
  assert.deepEqual(Object.keys(u.belastung),Object.keys(uebungen.latzug.belastung))
}
for(const muskel of Object.keys(uebungen.latzug.belastung)){
  assert.equal(new Set(latzuege.map(u=>JSON.stringify(u.belastung[muskel]))).size,3,muskel+' · Griffverläufe')
}
assert(Object.keys(uebungen).length,'Übungskatalog leer')
for(const [id,u] of Object.entries(uebungen)){
  assert.equal(u.id,id)
  assert(Array.isArray(u.geraete),id)
  if(!u.geraete.includes('bank'))continue
  const stufen=katalog.find(g=>g.id==='bank').stufen
  assert(u.bank&&Number.isInteger(u.bank.stufe)&&Number.isFinite(u.bank.neigung),'Bankstufe und Neigung fehlen bei '+u.id)
  assert.equal(stufen.find(s=>s.stufe===u.bank.stufe)?.neigung,u.bank.neigung,u.id+' · Bankwinkel')
}
const muskeln = await json('muskeln')
if(!workerData)pruefeAuswahl(await lese('index.html'))
const svg = await lese('muskelkarte.svg')
const ids = [...svg.matchAll(/data-muscle="([^"]+)"/g)].map(t=>t[1])
assert.deepEqual(new Set(ids),new Set(Object.keys(muskeln)))
assert.deepEqual(katalog.filter(m=>m.standort==='garten').map(m=>m.id),['sportpark','garten_langhantel','garten_langhantel_scheiben','garten_sz','garten_kurzhanteln'])
for(const g of katalog)assert.equal(g.wetter,g.standort==='garten'?'Schönes Wetter':'Kein schönes Wetter')
const dateien = await fs.readdir(basis+'Modelle')
const personen = {maennlich:1.80, weiblich:1.69}
const modelle = [...katalog,...katalog.flatMap(g=>g.teile||[]),...katalog.flatMap(g=>g.variante?[g.variante]:[]),
  ...Object.values(uebungen).flatMap(u=>Object.entries(personen).map(([name,hoehe])=>
    ({id:u.id+'_'+name,uebung:{...u,hoehe}}))),...Object.keys(personen).map(id=>({id}))]
assert.deepEqual(new Set(dateien),new Set(modelle.map(m=>m.id+'.glb')))
const pruefe = (ist,soll,id) => assert(Math.abs(ist-soll)<0.0001,id+' · '+ist+' ≠ '+soll)
// Erst alle montierten Bauteile prüfen. Unabhängige Szenen können
// danach mit derselben geprüften Menge von Verbindungen parallel laufen.
// Ein Posenfaden prüft nur die ihm zugeteilten
// Bewegungsstudien einer Figur. Alles Übrige bleibt beim Hauptfaden.
const posenLaeufe=[]
const aufgaben=workerData?.szene?[workerData.szene]:workerData?.figurTeil?modelle.filter(m=>m.id===workerData.figurTeil.id):modelle.filter(m=>!m.uebung)
for(const {id,masse,uebung} of aufgaben){
  const daten = await fs.readFile(basis+'Modelle/'+id+'.glb')
  const {scene,animations}=await new GLTFLoader().parseAsync(Uint8Array.from(daten).buffer,'')
  scene.updateMatrixWorld(true)
  const box=new Box3().setFromObject(scene,true)
  const [x,y,z]=box.getSize(new Vector3()).toArray()
  pruefe(box.min.y,0,id)
  const bolzen=pruefeGeometrie(scene,animations,id,uebung,workerData?.montage)
  if(scene.getObjectByName('Standpunkt')&&!uebung){
    for(const name of Object.keys(personen)){
      const glb=await fs.readFile(basis+'Modelle/'+name+'.glb')
      const figur=await new GLTFLoader().parseAsync(Uint8Array.from(glb).buffer,'')
      pruefeStandpunkt(scene,figur.scene,id+' '+name)
    }
  }
  if(['multipresse','klimmzugstange'].includes(id)||uebung?.geraete.includes('multipresse')){
    pruefeKlimmzugrahmen(scene,id)
  }
  if(uebung){
    pruefeBankszene(scene,animations,uebung)
    if(uebung.familie==='latzug')pruefeZug(scene,animations[0],id,uebung,bolzen)
    continue
  }
  if(masse){
    assert(['keller','garten'].includes(scene.children[0].userData.standort))
    if(id==='sportpark'){
      assert(scene.getObjectByName('Granitumrandung')&&scene.getObjectByName('Kieselsteine'))
      for(let name of ['Randsteine','Kiesschuettung']){
        const m=scene.getObjectByName(name).material
        assert(m.map&&m.normalMap)
      }
    }
    if(id==='sprossen_l'||id==='sprossen_zubehoer'||id==='sprossenwand')pruefeLeiter(scene,false)
    if(id==='sprossen_l'||id==='sprossen_zubehoer'||id==='deckensprossen')pruefeLeiter(scene,true)
    if(id==='sprossen_l'){
      const wand=new Box3().setFromObject(scene.getObjectByName('Wandteil'),true)
      const decke=new Box3().setFromObject(scene.getObjectByName('Deckenteil'),true)
      assert(!wand.intersectsBox(decke))
      assert(decke.min.y-wand.max.y<.05)
    }
    if(id==='tolymp_cross'||id==='sportpark'){
      const leiter=scene.getObjectByName('Hangelleiter')
      const sprossen=leiter.children.filter(n=>n.name.startsWith('Hangelgriff_'))
      assert.equal(sprossen.length,8)
      const holme=leiter.children.filter(n=>n.isMesh&&n.geometry.boundingBox.getSize(new Vector3()).z>2.9)
      assert.equal(holme.length,2)
      const links=new Box3().setFromObject(holme[0],true)
      const rechts=new Box3().setFromObject(holme[1],true)
      for(const sprosse of sprossen){
        const rohr=new Box3().setFromObject(sprosse.children[0],true)
        pruefe(rohr.min.x,links.max.x,'Anschluss links')
        pruefe(rohr.max.x,rechts.min.x,'Anschluss rechts')
      }
    }
    if(id==='sprossen_zubehoer'){
      assert(scene.getObjectByName('Turnmatte'))
      for(let seite of [-1,1])for(let objekt of ['Holzring','Holzsechseck','Holzstab'])assert(scene.getObjectByName(objekt+'_'+seite))
    }
    if(['multipresse','rudergriff','kabelgriffe'].includes(id)){
      const griff=scene.getObjectByName('Rudergriff')
      assert(griff.getObjectByName('Zugoese')&&griff.getObjectByName('Einhaengepunkt'))
      for(const i of [-1,1]){
        const holm=griff.getObjectByName('Parallelgriff_'+i)
        const raendelung=holm.getObjectByName('Raendelung_'+i)
        assert(raendelung.geometry.attributes.position.count>10000)
        for(const s of [-1,1])assert(griff.getObjectByName('Schraegstrebe_'+i+'_'+s))
        pruefe(holm.position.z,i*.084,'Griffabstand')
      }
    }
    if(id==='rudergeraet')assert.equal(scene.getObjectByName(id).userData.airrow.stufen,9)
    if(id==='giboard'){
      assert(scene.getObjectByName('Slackline_schwarz')&&scene.getObjectByName('Buchendeck'))
      pruefe(x,1.06,id)
    }
    if(id==='backboard'){
      const anzahl=(n,prefix)=>scene.getObjectByName('Seite_'+n).children.find(t=>t.name.startsWith('Griffmodul')).children.filter(t=>t.name.startsWith(prefix)).length
      assert.equal(anzahl(2,'Mono_'),2)
      assert.equal(anzahl(2,'Zweifinger_'),2)
      assert.equal(anzahl(3,'Griff'),4)
      assert.equal(anzahl(4,'Linebreaker_'),3)
      for(let j=1;j<=4;j++)assert(scene.getObjectByName('Seite_'+j))
    }
    if(['sprossen_l','sprossen_zubehoer','multipresse'].includes(id))assert(scene.getObjectByName('Klimmzugstange'))
    if(id==='multipresse'){
      assert(scene.getObjectByName('Langhantel'))
      assert.equal(scene.getObjectByName('Latzugstange').userData.modell,'MOST GRIP')
      for(const name of ['UntererSeilzug','UmlenkrolleUnten','SeilUnten','SeilauslassUnten','Fussplatte_Ruderzug','Rudergriff'])assert(scene.getObjectByName(name))
      assert.equal(scene.getObjectByName('Ruderkette').children.length,10)
    }
  }
  if(id.startsWith("bank"))pruefeBank(scene,animations,id)
  else assert.equal(animations.length,0)
  if(id in personen){
    pruefe(y,personen[id],id)
    const koerper=scene.getObjectByName('Koerper')
    assert(koerper.isSkinnedMesh)
    const teil=workerData?.figurTeil
    if(!teil)pruefeMuskelfarben(koerper,await fs.readFile(basis+'muskelatlas.bin'),muskeln,id==='maennlich')
    const naht=nahtprobe(koerper,id)
    ballensohlen(koerper)
    if(teil)parentPort.postMessage(posenTeil(scene,koerper,id,naht,teil))
    else if(posenFaeden()>1)posenLaeufe.push(freiePosenVerteilt(id))
    else{
      const speicher=posenSpeicher(id),zaehler={speicher:0}
      const schritte=mitZaehlung(id,()=>pruefeGeometrie(scene,[],id,undefined,undefined,freiePosen(koerper,id,naht,{speicher,zaehler})))
      console.log(id+' · '+(schritte+zaehler.speicher)+' Stellungen geprüft')
      if(zaehler.speicher)console.log(id+' · '+zaehler.speicher+' Stellungen aus dem Ergebnisspeicher übernommen')
    }
    assert.equal(koerper.skeleton.bones.length,66)
  }else{
    ;[x,y,z].forEach((ist,index)=>pruefe(ist,masse[index],id))
  }
}
// Beide Figuren teilen sich die Posenfäden, das Protokoll bleibt in der Reihenfolge.
for(const zeilen of await Promise.all(posenLaeufe))for(const zeile of zeilen)console.log(zeile)
if(!workerData){
  const queue=modelle.filter(m=>m.uebung)
  const speicher=ablage()
  let uebernommen=0
  async function pruefen(){
    while(queue.length){
      const szene=queue.shift(),schluessel=speicher&&szenenSchluessel(szene)
      const alt=speicher?.lesen(schluessel,'szene '+szene.id)
      if(alt){
        process.stdout.write(alt.protokoll)
        uebernommen++
        continue
      }
      let protokoll=''
      await new Promise((resolve,reject)=>{
        const job=new Worker(new URL(import.meta.url),{workerData:{szene,montage:anschluesse},stdout:!!speicher})
        // Mit Speicher das Protokoll mitlesen, vollständig erst nach dessen Ende.
        const ende=speicher?new Promise(r=>job.stdout.setEncoding('utf8').on('data',d=>{protokoll+=d}).once('end',r)):null
        job.once('error',e=>{process.stdout.write(protokoll);reject(e)})
        job.once('exit',async code=>{
          if(code!==0)return reject(Error('Szenentest fehlgeschlagen: '+szene.id))
          await ende
          resolve()
        })
      })
      if(speicher){
        assert(protokoll.includes(szene.id+' · '),'Protokoll fehlt: '+szene.id)
        process.stdout.write(protokoll)
        speicher.schreiben(schluessel,'szene '+szene.id,{protokoll})
      }
    }
  }
  // Auf Maschinen mit knappem RAM die teuren Szenen nacheinander
  // prüfen. Der Umfang der Kontrolle bleibt bei jeder Einstellung gleich.
  const limit=Number(process.env.MODELL_JOBS??3)
  assert(Number.isInteger(limit)&&limit>=1&&limit<=12,'MODELL_JOBS muss zwischen 1 und 12 liegen')
  const parallel=Math.min(queue.length,availableParallelism(),limit,Math.max(1,Math.floor(freemem()/(1024**3))))
  console.log('Parallele Übungsprüfungen',parallel)
  await Promise.all(Array.from({length:parallel},pruefen))
  if(uebernommen)console.log(uebernommen+' Übungsszenen aus dem Ergebnisspeicher übernommen')
  console.log(modelle.length+' Modelle mit Bodenbezug, zwei Skelette und '+Object.keys(muskeln).length+' Muskelgruppen geprüft.')
  // Übungsdateien (szenen.js): jede Übung außer den
  // Latzugszenen hat eine, sie passt per Prüfsumme zu Szene, Figur, Bindung
  // und Geräten, und wiederhergestellt liegt kein Punkt mehr als 0,5 mm daneben.
  const {aktuellPruefen,vergleichen,einlesen,entpackt}=await import('./uebungsexport.mjs')
  const szenen=await aktuellPruefen()
  for(const u of Object.values(uebungen))if(u.familie!=='latzug')
    for(const f of Object.keys(personen))assert(szenen[u.id+'_'+f],'Übungsdatei fehlt · '+u.id+'_'+f+' (node uebungsexport.mjs)')
  for(const [s,e] of Object.entries(szenen)){
    const d=await vergleichen(s,await entpackt(e.datei),await einlesen('Modelle/'+s+'.glb'))
    assert(d.haut_mm<=.5&&d.geraet_mm<=.5,s+' · Übungsdatei weicht ab '+JSON.stringify(d))
  }
  console.log(Object.keys(szenen).length+' Übungsdateien gegen ihre Szenen geprüft.')
}
// Maschinenlesbare Übersicht pro Modell. Intern bleiben die Messungen
// ungerundet. Bei mehreren Prüffäden kann die Reihenfolge wechseln.
function messwerte(id,bericht){
  const daten=JSON.stringify(bericht,(_,w)=>typeof w==='number'?Number(w.toFixed(5)):w)
  return id+' Messwerte '+daten
}

function pruefeZug(scene,clip,id,latzug,bolzen){
  const teil=name=>scene.getObjectByName(name)
  const pos=name=>teil(name).getWorldPosition(new Vector3())
  // Die Drehungen müssen im Wiederholungspunkt anschließen. Eine
  // springende Ellbogenlösung kann trotz korrekter Handkontakte auffallen.
  for(const spur of clip.tracks){
    const n=spur.getValueSize(),werte=spur.values
    assert(werte.every(Number.isFinite))
    if(!spur.name.endsWith('.quaternion')){
      for(let j=0;j<n;j++)pruefe(werte[j],werte[werte.length-n+j],spur.name)
      continue
    }
    const rot=i=>new Quaternion().fromArray(werte,i).normalize()
    assert(rot(0).angleTo(rot(werte.length-n))<.0001,spur.name)
    if(!teil(spur.name.split('.')[0]).isBone)continue
    for(let i=n;i<werte.length;i+=n){
      const dt=spur.times[i/n]-spur.times[i/n-1]
      assert(rot(i).angleTo(rot(i-n))<dt*3.2,id+' · abrupte Drehung von '+spur.name)
    }
  }
  const mixer=new AnimationMixer(scene)
  const aktion=mixer.clipAction(clip).play()
  aktion.paused=true
  const koerper=teil('Koerper')
  assert.equal(koerper.skeleton.bones.length,66)
  assert(!teil('Curlpult')&&teil('Beinstrecker')&&!teil('Diphalter')&&teil('UntererSeilzug'))
  assert.deepEqual(teil('bank').userData.einstellung,latzug.bank)
  pruefe(teil('Rueckenlehne').rotation.x,latzug.bank.neigung*Math.PI/180,'Bankwinkel')
  pruefe(teil('Sitz').rotation.x,0,'Sitzwinkel')
  pruefePolster(koerper,id)
  const pruefeNaht=nahtprobe(koerper,id)
  const bericht={bizepsMaxMm:{L:0,R:0},rastbolzenMinMm:bolzen.mm,rastbolzenZeit:bolzen.zeit}
  const pruefeArm=armprobe(koerper,id,bericht),kontur=konturprobe(koerper,id,bericht)
  const sitz=pos('LatzugSitzflaeche')
  const abstand={griff:Infinity,halter:bolzen.mm/1000,kopf:Infinity,brust:Infinity,sitz:Infinity,schuh:Infinity,stange:Infinity}
  const min=(k,d)=>abstand[k]=Math.min(abstand[k],d)
  const p=new Vector3()
  const kissen=teil('Rueckenpolster').children[0]
  const strahl=new Raycaster(new Vector3(),new Vector3(0,-1,0))
  let soll,weg=0,fehler=0
  const mesh=koerper.geometry
  assert.deepEqual(koerper.userData.muskelgruppen,['latissimus','schulter_hinten','bizeps'])
  pruefe(clip.duration,latzug.dauer,'Dauer')
  assert(0<latzug.zugEnde&&latzug.zugEnde<latzug.halteEnde&&latzug.halteEnde<clip.duration)
  assert.deepEqual(koerper.userData.muskelrollen,['primaer','sekundaer','sekundaer'])
  assert.notDeepEqual(latzug.farben.primaer,latzug.farben.sekundaer)
  for(const [k,name] of koerper.userData.muskelgruppen.entries()){
    const profil=latzug.belastung[name]
    assert.equal(koerper.userData.muskelrollen[k],profil.rolle)
    assert.equal(profil.zug.length,profil.zurueck.length)
    for(const a of [profil.zug,profil.zurueck]){
      assert(a.every(w=>w>0&&w<=1)&&Math.max(...a)>Math.min(...a))
    }
    for(const n of [0,-1])assert.equal(profil.zug.at(n),profil.zurueck.at(n))
    const ton=new Color(latzug.farben[profil.rolle][1])
    let anz=0
    for(let i=0;i<mesh.attributes.position.count;i++){
      if(mesh.attributes._muskel.getComponent(i,k)<.7)continue
      const farbe=new Color().fromBufferAttribute(mesh.attributes.color,i)
      pruefe(farbe.r,ton.r,'Rot')
      pruefe(farbe.g,ton.g,'Grün')
      pruefe(farbe.b,ton.b,'Blau')
      anz++
    }
    assert(anz>20)
    assert(Object.hasOwn(muskeln,name))
    let links=0,rechts=0
    for(let i=0;i<mesh.attributes.position.count;i++){
      const wert=mesh.attributes._muskel.getComponent(i,k)
      assert(wert>=0&&wert<=1)
      if(mesh.attributes.position.getX(i)<0)links+=wert
      else rechts+=wert
    }
    assert(links>50&&Math.abs(links-rechts)<links*.07,name+' beidseitig')
  }
  const neutral=latzug.griff.position==='neutral'
  const paar={eng:'Eng',mittel:'Mittel',neutral:'Neutral'}[latzug.griff.position]
  const radius=neutral?.017:.0173
  const druck=teil('Latzugstange')
  assert.deepEqual(druck.userData.auswahl,latzug.griff)
  const griffachsen=['L','R'].map(seite=>{
    const ziel=teil('Griff_'+seite)
    assert.equal(ziel.parent,teil('Griff'+paar+seite))
    // Die Finger nutzen beim engen Obergriff die äußere Hälfte
    // der geraden Auflage. Der Handkontakt bleibt ortsfest.
    const a=latzug.griff.position==='eng'?(seite==='L'?-.017:.017):0
    pruefe(ziel.position.distanceTo(new Vector3(a,neutral?.026:0,0)),0,'Griffpunkt')
    assert(Math.abs(a)+.040<=(neutral?.056:.058),id+' · Finger außerhalb der Auflage')
    return ziel
  })
  const hand=new Set(),rumpf=[]
  for(let i=0;i<mesh.attributes.position.count;i++){
    const b=koerper.skeleton.bones[mesh.attributes.skinIndex.getX(i)].name
    if(b.startsWith('wrist'))hand.add(i)
    rumpf[i]=b.startsWith('spine')
  }
  assert(hand.size>500)
  const stangenrand=new Box3().setFromObject(druck,true).max.x
  // Freiraum zur Führung. Die Rastbolzen werden im Netztest einzeln vermessen.
  min('stange',.607-.017-stangenrand)
  const kopf=teil('Kopfdetails')
  const innen=innenprobe(koerper,knochenatlas)
  const faktor=id.endsWith('_weiblich')?.895:1
  for(const [i,t] of zeitpunkte(clip).entries()){
    aktion.time=t
    mixer.update(0)
    scene.updateMatrixWorld(true)
    pruefeNaht()
    pruefeArm()
    kontur('latzug',t)
    if(i%12===0)innen.pruefen(id+' · '+t)
    if(i===0)schulterprobe(koerper,id)
    if(i===Math.round(clip.duration*60))innen.einschalten(id+' · '+t)
    const bar=pos('Latzugstange')
    const oben=pos('Seilauslass'),unten=pos('Seilanschluss')
    const pull=oben.distanceTo(unten)
    const gesamt=pull+pos('Lastanschluss').distanceTo(pos('Seilruecklauf'))
    soll??=gesamt
    pruefe(gesamt,soll,id+' Seillänge')
    weg=Math.max(weg,pos('Gewichtsschlitten').y-.36)
    for(const [name,a,b] of [['Zugseil',unten,oben],['Lastseil',pos('Lastanschluss'),pos('Seilruecklauf')]]){
      const o=teil(name)
      pruefe(o.localToWorld(p.set(0,-.5,0)).distanceTo(a),0,name+' unten')
      pruefe(o.localToWorld(p.set(0,.5,0)).distanceTo(b),0,name+' oben')
    }
    for(const seite of ['L','R']){
      const d=pos('Handkontakt_'+seite).distanceTo(pos('Griff_'+seite))
      fehler=Math.max(d,fehler)
    }
    for(const seite of ['L','R']){
      const schuh=new Box3().setFromObject(teil('Schuh'+seite),true)
      pruefe(schuh.min.y,0,'Fußkontakt')
      min('schuh',.206-schuh.max.z)
    }
    const kopfBox=new Box3().setFromObject(kopf,true)
    min('kopf',kopfBox.min.z-Math.max(unten.z,bar.z)-.027)
    min('stange',bar.z-.169-.022)
    const invers=griffachsen.map(o=>o.matrixWorld.clone().invert())
    const koordinaten=[]
    const anlage=new Uint16Array(10)
    const ids=mesh.index.array
    for(let j=0;j<mesh.attributes.position.count;j++){
      koerper.getVertexPosition(j,p)
      const x=Math.abs(p.x)
      if(x<.165&&p.z>sitz.z-.235&&p.z<sitz.z+.23&&p.y<sitz.y+.003){
        strahl.ray.origin.set(p.x,sitz.y+.1,p.z)
        const hit=strahl.intersectObject(kissen)[0]
        if(hit)min('sitz',p.y-hit.point.y)
      }
      if(rumpf[j])min('brust',Math.hypot(p.y-bar.y,p.z-bar.z)-.027)
      if(hand.has(j)){
        const seite=p.x<0?0:1,punkt=griffachsen[seite]
        p.applyMatrix4(invers[seite])
        if(Math.abs(p.x+punkt.position.x)<(neutral?.056:.058)){
          koordinaten[j]=[p.y,p.z]
          // Jeder Finger braucht eine Anlagefläche am realen Griff,
          // auch während der Interpolation zwischen den Greifposen.
          if(p.y*p.y+p.z*p.z<(radius+.00032)**2){
            const u=p.x/faktor*(neutral||seite===1?1:-1)
            const f=u<-.037?0:u<-.019?1:u<.001?2:u<.021?3:4
            if(mesh.attributes._kontakt0.array[j*4]<126)anlage[5*seite+f]++
          }
        }
      }
    }
    for(const [n,anzahl] of anlage.entries())assert(anzahl>20,
      id+' · '+t+' · fehlende Fingerauflage '+(n<5?'L':'R')+(n%5+1)+' · '+anzahl)
    // Nächster Punkt jeder projizierten Handkante zur zylindrischen Griffachse.
    for(let j=0;j<ids.length;j++){
      const a=koordinaten[ids[j]],b=koordinaten[ids[j%3===2?j-2:j+1]]
      if(!a||!b)continue
      const x=b[0]-a[0],y=b[1]-a[1]
      const f=Math.min(1,Math.max(0,-(a[0]*x+a[1]*y)/(x*x+y*y||1)))
      min('griff',Math.sqrt((a[0]+x*f)**2+(a[1]+y*f)**2)-radius)
    }
  }
  innen.entfernen()
  console.log(id,'Kleinste Abstände (mm)',Object.fromEntries(Object.entries(abstand).map(([k,d])=>[k,(d*1000).toFixed(2)])),'Grifffehler (mm)',(fehler*1000).toFixed(3))
  // Beim breiten Griff ist die vertikale Reichweite kleiner.
  assert(weg>({eng:.44,mittel:.49,neutral:.34})[latzug.griff.position]&&fehler<.0005,id+' · Zugweg oder Handkontakt')
  for(const [name,d] of Object.entries(abstand)){
    if(name==='sitz')assert(d>=0&&d<.001)
    else assert(d>=0&&Number.isFinite(d),id+' '+name)
  }
  assert(abstand.griff<.001)
  bericht.griffzielMaxMm=fehler*1000
  bericht.griffabstandMinMm=abstand.griff*1000
  bericht.sitzabstandMinMm=abstand.sitz*1000
  console.log(messwerte(id,bericht))
}

// Auch eine schnittfreie Oberfläche kann sich zusammenziehen oder schlingern.
// Dieselben Reglerstufen wie in der Webansicht, einschließlich der
// Endpunkte. Netz, Nähte, Fußkontakt, Farben und Rückkehr in den Stand.
// Phase B: teil wählt Grundteil, Studien und Abschluss.
// Ohne Angabe läuft alles wie bisher in einem Faden. Ein Posenfaden prüft
// nur seine Studien. Der Hauptfaden prüft Grundhaltungen, Gelenkbahnen,
// Muskelfelder, Abschluss und Rücksprünge über alle Posen. Mit speicher
// werden unveränderte Studien übernommen (Schlüssel siehe posenSpeicher).
function* freiePosen(haut,id,naht,teil={}){
  const {grund=true,gelenke=true,spruenge=true,auswahl=studien,abschluss=true,melden=true,bericht={},speicher=null,zaehler={speicher:0}}=teil
  const gespeichert={unterarm:{min:1,max:1},volumen:null}
  const g=haut.geometry.attributes,bones=haut.skeleton.bones
  const stand=g.position.array.slice(),farbe=g.color.array.slice()
  const sohlen=bones.filter(b=>b.name.startsWith('foot_')).map(b=>[b,b.matrixWorld.clone()])
  // Die Bewegung der Hände kommt aus den Gelenken. Das Weichgewebe
  // des Rumpfs darf diese Punkte der Bindepose nicht verschieben.
  const haende=[]
  for(let i=0;i<g.position.count;i++){
    if(/^(finger|wrist)/.test(bones[g.skinIndex.getX(i)].name))haende.push(3*i)
  }
  assert(haende.length>0)
  const form=haltungen(haut,id==='weiblich'),kontur=konturprobe(haut,id,bericht)
  // Vor der Innenprobe sammeln. Ihre Knochennetze folgen erst beim Prüfen
  // und hingen sonst von der zuvor geprüften Pose ab. Sie ergeben sich aus
  // Knochenlage, Atlas und Modulen, die alle im Schlüssel stehen.
  const figurteile=speicher?figurnetze(haut):null
  const innen=innenprobe(haut,knochenatlas),boden=bodenprobe(haut,id)
  assert.throws(()=>form.stellen(''),/Unbekannte Körperhaltung/)
  assert.throws(()=>form.achsenStellen('zug',NaN),/Weg/)
  assert.throws(()=>form.ansehen('zug',0,0),/Körperseite/)
  if(grund){ // Grundteil nur im Hauptfaden (nicht neu eingerückt)
  bericht.gelenkbahn=gelenke?pruefeGelenkbahnen(haut,form,id):{} // sonst aus den Posenfäden
  const zug=spannung({zug:1,arm:1.75}),druck=spannung({druck:1,arm:1.75})
  assert.deepEqual(new Set(Object.keys(zug)),new Set(Object.keys(muskeln)))
  assert(zug.bizeps>druck.bizeps&&zug.trizeps<druck.trizeps&&zug.brust<druck.brust)
  for(const name of Object.keys(muskeln)){
    form.markieren(new Set([name]))
    for(const seite of [1,-1]){
      assert(g.color.array.some((wert,i)=>i%3===0&&Math.abs(wert-farbe[i])>.015&&stand[i]*seite>0),
        id+' · leeres Muskelfeld '+name+' '+seite)
    }
  }
  form.markieren(new Set())
  assert.deepEqual(g.color.array,farbe)
  for(const pose of grundhaltungen){
    if(pose==='stand')continue
    for(let i=0;i<=20;i++){
      form.stellen(pose,i/20)
      boden(pose,i/20,kontur(pose,i/20))
      if(i%4===0)innen.pruefen(id+' · '+pose+' '+i)
      if(i===20)pruefePolster(haut,id,pose)
      naht()
      const a=g.position.array
      assert(haende.every(j=>a[j]===stand[j]&&a[j+1]===stand[j+1]&&a[j+2]===stand[j+2]),
        id+' · Hand außerhalb der Gelenkkette verformt '+pose+' '+i)
      for(const [fuss,matrix] of sohlen){
        assert(fuss.matrixWorld.elements.every((x,j)=>Math.abs(x-matrix.elements[j])<1e-6),id+' · Fuß verschoben '+pose)
      }
      assert(g.normal.array.every(Number.isFinite))
      yield [pose,i/20]
    }
  }
  } // Ende Grundteil
  for(const pose of auswahl)for(const s of [1,-1]){
    let text=null,abdruck=null,vorher=null
    if(speicher){
      text=speicher.textschluessel(pose,s)
      let alt=speicher.lesen(text,pose,s)
      // Nur suchen, wenn es zu diesen Modulen schon Ergebnisse gibt.
      if(!alt&&speicher.bestand){
        const probe=speicher.abdruck(figurteile,pose,s)
        for(let i=0;i<=20;i++)probe.stellung(form.stellen(pose,i/20,s))
        alt=speicher.lesen(probe.ende(),pose,s)
        if(alt)speicher.schreiben(text,pose,s,{stellungen:alt.stellungen,unterarm:alt.unterarm,volumen:alt.volumen})
      }
      if(alt){
        einrechnen(gespeichert,alt)
        zaehler.speicher+=alt.stellungen
        continue
      }
      abdruck=speicher.abdruck(figurteile,pose,s)
      vorher=beitragBeginn(bericht)
    }
    let anfang
    for(let i=0;i<=20;i++){
      const stellung=form.stellen(pose,i/20,s)
      const ort=id+' · '+pose+' '+s+' '+i
      abdruck?.stellung(stellung)
      assert(stellung&&stellung.fehler<.0005,ort+' · Reichweite um '+stellung?.fehler+' verfehlt')
      naht()
      const schuhe=boden(pose,i/20,kontur(pose,i/20,s),s)
      pruefeKniedruck(pose,s,stellung,ort,i/20)
      // Bei einem Umlauf muss die äußere Form in Weltkoordinaten
      // schließen, auch wenn beide Endstellungen einzeln plausibel sind.
      if(posen[pose].umlauf&&(i===0||i===20)){
        const punkt=j=>haut.getVertexPosition(j,new Vector3()).applyMatrix4(haut.matrixWorld)
        if(i===0)anfang=Array.from({length:g.position.count},(_,j)=>punkt(j))
        else for(const [j,p] of anfang.entries()){
          assert(p.distanceTo(punkt(j))<.00001,ort+' · offene Schleife an Punkt '+j)
        }
      }
      if(i%4===0)innen.pruefen(ort)
      if(pose==='vierfuss'&&i===20)innen.einschalten(ort)
      if(i%10===0)pruefePolster(haut,id,pose,s)
      assert(g.normal.array.every(Number.isFinite),ort+' · Normalen')
      if(['handstand_grat','handstand_frei','handstand_ferse','handstand_zehe'].includes(pose)||liegeAuflage.includes(pose)||pose==='sitz_bizeps'||lageAuflage.includes(pose)||vierAuflage.includes(pose)||auflageEintrag(pose)||['hueftbruecke','crunch','crunch_fersen','liegestuetz','vierfuss','schere','graetsche'].includes(pose)){
        const gewicht=stellung.boden.filter(o=>o.beruehrt)
        if(pose==='hueftbruecke'||pose==='crunch'&&i===0||['kh_becken_ein','kh_becken_paar','kh_becken_quer','kh_becken_frosch','bruecke_tuch','boden_ueberkopf','tischlage','kh_blatt_boden','kh_boden_ein','kh_balance_boden','kh_bruecke_ein','kh_boden_presse','kh_boden_fliegend','kh_bruecke_presse','bruecke_standbein'].includes(pose)){
          const kopf=haut.skeleton.getBoneByName('head').getObjectByName('Kopfdetails').children.find(o=>o.isMesh)
          const punkt=new Vector3()
          let abstand=Infinity
          for(let j=0;j<kopf.geometry.attributes.position.count;j++)
            abstand=Math.min(abstand,kopf.getVertexPosition(j,punkt).applyMatrix4(kopf.matrixWorld).y)
          assert(abstand>=0&&abstand<.0001,ort+' · Auflage des Hinterkopfs fehlt')
          assert(gewicht.some(o=>o.id.startsWith('rumpf')),ort+' · Rückenauflage fehlt')
          if(pose==='kh_balance_boden'||pose==='kh_bruecke_ein'){
            assert(gewicht.some(o=>o.id==='hand'+(-s)),ort+' · freie Hand liegt nicht auf')
          }
        }
        if(['handstand_grat','handstand_frei','handstand_ferse','handstand_zehe'].includes(pose)){
          assert.equal(gewicht.length,2,ort+' · zwei tragende Handflächen erwartet')
          for(const s of [-1,1])assert(gewicht.some(o=>o.id==='hand'+s&&o.tiefe>0),ort+' · Handdruck '+s)
        }
        druckorte(pose,i/20,gewicht,ort,s,schuhe)
        for(const druck of gewicht){
          assert(druck.tiefe<.03,ort+' · Kontakt '+druck.id)
          for(const ebene of [druck.muskel,druck.gesamt]){
            assert(Math.abs(ebene.rest)<.0000002,ort+' · verschobenes Volumen '+druck.id+' '+ebene.rest)
          }
        }
        if(pose==='graetsche')assert(stellung.boden.kopf.polster.length,ort+' · Kontakt an der Schläfe fehlt')
      }
      yield [pose+(s>0?' L':' R'),i/20]
    }
    // Erst nach der geprüften Stellung 20 ablegen. Fällt eine Stellung
    // durch, bricht die Prüfung vorher ab und nichts wird gespeichert.
    if(speicher){
      const daten={stellungen:21,...beitragEnde(bericht,vorher)}
      for(const k of [abdruck.ende(),text])speicher.schreiben(k,pose,s,daten)
    }
  }
  einrechnen(bericht,gespeichert,true)
  if(!abschluss){
    form.stellen('stand')
    innen.entfernen()
    assert.deepEqual(g.position.array,stand,id+' · Rückkehr in den Stand im Posenfaden')
    return
  }
  form.stellen('stand')
  boden('stand',0,kontur('stand',0))
  innen.pruefen(id+' · Stand')
  innen.entfernen()
  pruefePolster(haut,id,'stand')
  if(spruenge)pruefeRueckspruenge(haut,form,id,[...grundhaltungen,...studien])
  assert.deepEqual(g.position.array,stand)
  naht()
  yield ['stand',0]
  if(melden)console.log(messwerte(id,bericht))
}

// ---- Phase B: Posenfäden und Ergebnisspeicher ----
// Beiträge einer Studie zu den Messwerten über alle Posen. Die Werte
// sind Minima und Maxima und lassen sich daher getrennt bilden und zusammenführen.
function beitragBeginn(bericht){
  const u=bericht.unterarmFlaechenverhaeltnis,v=bericht.volumenMaxProzent
  const alt={u:{min:u.min,max:u.max},v:v?{...v}:null}
  u.min=1;u.max=1
  if(v)for(const k of Object.keys(v))v[k]=0
  return alt
}
function beitragEnde(bericht,alt){
  const u=bericht.unterarmFlaechenverhaeltnis,v=bericht.volumenMaxProzent
  const beitrag={unterarm:{min:u.min,max:u.max},volumen:v?{...v}:null}
  u.min=Math.min(u.min,alt.u.min);u.max=Math.max(u.max,alt.u.max)
  if(v&&alt.v)for(const k of Object.keys(alt.v))v[k]=Math.max(v[k]??0,alt.v[k])
  return beitrag
}
// ziel ist ein Bericht (am Ende) oder die Sammlung übernommener Beiträge.
function einrechnen(ziel,b,istBericht=false){
  const u=istBericht?ziel.unterarmFlaechenverhaeltnis:ziel.unterarm
  u.min=Math.min(u.min,b.unterarm.min);u.max=Math.max(u.max,b.unterarm.max)
  if(!b.volumen)return
  const schluessel=istBericht?'volumenMaxProzent':'volumen'
  if(!ziel[schluessel])ziel[schluessel]={...b.volumen}
  else for(const [k,w] of Object.entries(b.volumen))ziel[schluessel][k]=Math.max(ziel[schluessel][k]??0,w)
}
// Fingerabdruck einer Stellung: alle Netze der Figur (Haut, Kopf, Schuhe)
// mit sämtlichen Attributen und Lagen sowie alle Knochen.
function figurnetze(haut){
  let wurzel=haut
  while(wurzel.parent)wurzel=wurzel.parent
  const teile=[]
  wurzel.traverse(o=>{if(o.isMesh||o.isBone)teile.push(o)})
  assert(teile.includes(haut)&&teile.filter(o=>o.isBone).length===66,'Figur für den Fingerabdruck unvollständig')
  return teile
}
function fingerabdruck(figurteile,h){
  for(const o of figurteile){
    o.updateWorldMatrix(true,false)
    h.update(o.name+'|'+o.visible+'|'+o.matrixWorld.elements.join()+'|'+(o.morphTargetInfluences?.join()??''))
    if(!o.isMesh)continue
    for(const [name,a] of Object.entries(o.geometry.attributes))h.update(name).update((a.data??a).array)
    if(o.geometry.index)h.update(o.geometry.index.array)
  }
}
// Rückgabe von form.stellen vollständig als Text: auch Maps, Mengen,
// Zahlenfelder und Listen mit benannten Zusatzwerten (stellung.boden.kopf).
// Zahlen auf 1e-12 gerundet: Rechenreste nahe null schwanken je nach
// Vorgeschichte um 1e-25, die engste Grenze liegt bei 2e-7. Die Netze
// der Figur gehen dagegen bitgenau in den Fingerabdruck ein.
function stellungstext(wert,gesehen=new Map()){
  if(typeof wert==='number'&&Math.abs(wert)<1e3)return 'number:'+(Math.round(wert*1e12)/1e12||0)
  if(wert===null||typeof wert!=='object')return typeof wert==='function'?'f':typeof wert+':'+String(Object.is(wert,-0)?'-0':wert)
  if(gesehen.has(wert))return '#'+gesehen.get(wert)
  gesehen.set(wert,gesehen.size)
  if(wert.isObject3D||wert.isBufferGeometry||wert.isMaterial)return 'Objekt:'+(wert.name??'')
  if(ArrayBuffer.isView(wert))return 'Feld:'+createHash('sha256').update(wert).digest('hex')
  const w=x=>stellungstext(x,gesehen)
  if(wert instanceof Map)return 'Map{'+[...wert].map(([k,x])=>w(k)+'='+w(x)).join()+'}'
  if(wert instanceof Set)return 'Set{'+[...wert].map(w).join()+'}'
  return (Array.isArray(wert)?'Liste':'')+'{'+Object.keys(wert).map(k=>k+'='+w(wert[k])).join()+'}'
}
// Fester Teil des Schlüssels: alle von pruefung.mjs geladenen Module, three,
// Node, Atlanten und Muskelliste. Ausgenommen sind nur mobilitaet.mjs und
// posen.mjs. Ihre Wirkung auf eine Studie erfassen Fingerabdruck und
// Poseneintrag, Übungsszenen benutzen sie nicht. Lädt später ein weiteres
// Modul eine der beiden Dateien, zählen sie vorsichtshalber wieder mit.
function festerSchluessel(...dateien){
  if(!festerSchluessel.module){
    const gesehen=new Map(),offen=['pruefung.mjs']
    while(offen.length){
      const f=offen.pop()
      if(gesehen.has(f))continue
      const text=readFileSync(f,'utf8'),laedt=[...text.matchAll(/(?:from|import)\s*\(?\s*['"]\.\/([^'"]+)['"]/g)].map(m=>m[1])
      gesehen.set(f,laedt)
      offen.push(...laedt)
    }
    const nutzer=n=>[...gesehen].filter(([,l])=>l.includes(n)).map(([f])=>f)
    const bekannt=nutzer('mobilitaet.mjs').every(f=>f==='haltung.mjs')&&nutzer('haltung.mjs').every(f=>f==='pruefung.mjs')&&
      nutzer('posen.mjs').every(f=>['pruefung.mjs','bewegungstest.mjs','haltung.mjs','mobilitaet.mjs','bankauflage.mjs','stuetzen.mjs','tritt.mjs','lastwechsel.mjs'].includes(f))
    const h=createHash('sha256').update('phaseB-2|'+process.version+'|')
    h.update(readFileSync('node_modules/three/package.json'))
    // Von verbindungen.mjs zählt nur der Code. Die Tabelle der Montageprüfsummen gilt je Gerät, jedes Gerät wird in jedem Lauf
    // neu damit verglichen, und die Paare selbst stehen im Schlüssel der Szenen. Ein neues Gerät entwertet so keine alten Ergebnisse.
    const ohneTabelle=text=>{const n=text.replace(/\r\n/g,'\n').replace(/^const abnahme=\{\n(?:  "\w+": "[0-9a-f]{24}",?\n)+\}\n/m,'const abnahme={}\n');assert(n.includes('const abnahme={}\n'),'Tabelle in verbindungen.mjs nicht erkannt');return n}
    for(const f of [...gesehen.keys()].filter(f=>!bekannt||f!=='mobilitaet.mjs'&&f!=='posen.mjs').sort())h.update(f+'\n').update(f==='verbindungen.mjs'?ohneTabelle(readFileSync(f,'utf8')):readFileSync(f))
    for(const f of ['knochen.bin','muskelatlas.bin','muskeln.js'])h.update(f+'\n').update(readFileSync(basis+f))
    festerSchluessel.module=h.digest('hex')
  }
  const h=createHash('sha256').update(festerSchluessel.module)
  for(const f of dateien)h.update(f+'\n').update(readFileSync(basis+f))
  return h.digest('hex')
}
// Ergebnisspeicher nur mit PRUEF_SPEICHER=<Ordner außerhalb der Nextcloud>.
// Abgelegt wird nur, was vollständig bestanden hat. kennung schützt davor,
// dass ein vertauschter Eintrag gelesen wird.
function ablage(){
  const ordner=process.env.PRUEF_SPEICHER
  if(!ordner)return null
  assert(!/nextcloud/i.test(ordner),'Ergebnisspeicher nicht in der Nextcloud anlegen')
  mkdirSync(ordner,{recursive:true})
  return {
    lesen(k,kennung){
      const f=ordner+'/'+k+'.json'
      if(!existsSync(f))return null
      const daten=JSON.parse(readFileSync(f,'utf8'))
      assert.equal(daten.kennung,kennung,'Ergebnisspeicher · falscher Eintrag '+k)
      return daten
    },
    schreiben(k,kennung,daten){
      const f=ordner+'/'+k+'.json',tmp=f+'.'+process.pid+'-'+threadId+'.tmp'
      writeFileSync(tmp,JSON.stringify({kennung,...daten,zeit:new Date().toISOString()}))
      renameSync(tmp,f)
    }
  }
}
// Bahnen aus mobilitaet.mjs, die in einer eigenen Klammer stehen, können
// andere Bahnen nicht beeinflussen. Ihr Text gehört nur zum Schlüssel der
// eigenen Pose. Alles Übrige aus mobilitaet.mjs und posen.mjs zählt für jede
// Pose, ebenso Klammern, die von außen benutzt werden oder globale Werte setzen.
function bahnquelle(){
  if(bahnquelle.daten)return bahnquelle.daten
  const lies=f=>readFileSync(f,'utf8').replace(/\r\n/g,'\n'),klammern=new Map(),verteiler=new Map()
  const rest=lies('mobilitaet.mjs')
    .replace(/^  const (bahn_\w+)=\(\(\)=>\{\n[\s\S]*?\n  return \1\n  \}\)\(\)\n/gm,(text,name)=>{
      assert(!klammern.has(name),'Bahn doppelt '+name)
      klammern.set(name,text)
      return ''
    })
    .replace(/^    if\(id==='(\w+)'\)return (bahn_\w+)\(t,s\)\n/gm,(text,pose,name)=>{
      if(!klammern.has(name))return text
      assert(!verteiler.has(pose),'Pose doppelt verteilt '+pose)
      verteiler.set(pose,name)
      return ''
    })
  const genannt=text=>[...new Set(text.match(/\bbahn_\w+/g))].filter(n=>klammern.has(n))
  // Mit allen Klammern, die eine Klammer nennt.
  const huelle=namen=>{
    const alle=new Set(namen)
    for(const n of alle)for(const m of genannt(klammern.get(n)))alle.add(m)
    return [...alle].sort().map(n=>klammern.get(n)).join('')
  }
  const global=[...klammern].filter(([,t])=>/globalThis(\.\w+|\[[^\]]+\])\s*(\|\||\?\?|&&|[-+*/])?=(?!=)/.test(t)).map(([n])=>n)
  const h=createHash('sha256').update(rest).update(huelle([...genannt(rest),...global]))
  h.update(lies('posen.mjs').replace(/^  \{[^\n]*\bid\b[^\n]*\},?\n/gm,'')).update(JSON.stringify(grundhaltungen.map(p=>posen[p])))
  const gemeinsam=h.digest('hex')
  return bahnquelle.daten={gemeinsam,eigen:pose=>verteiler.has(pose)?pose+'>'+huelle([verteiler.get(pose)]):''}
}
// Ein Eintrag gilt für genau eine Studie, Figur und Seite. Er liegt unter zwei
// Schlüsseln: Der Text der Bahn ist schnell geprüft. Passt er nicht, etwa nach
// einer Änderung im gemeinsamen Teil, entscheidet der Fingerabdruck der Figur.
function posenSpeicher(id){
  const ort=ablage()
  if(!ort)return null
  const fest=festerSchluessel('Modelle/'+id+'.glb')
  // Bei Bankübungen zählt auch das Bankmodell, der Aufbau steht im Poseneintrag.
  const kopf=(pose,s)=>createHash('sha256').update(posen[pose].bank?festerSchluessel('Modelle/'+id+'.glb','Modelle/'+(posen[pose].bank.pult?'bank_aufsatz':'bank')+'.glb'):fest).update(JSON.stringify([id,pose,s,posen[pose]]))
  return {
    // Der Hauptfaden stellt vor dem Start fest, ob es Ergebnisse zu diesen Modulen gibt.
    bestand:workerData?.figurTeil?!!workerData.figurTeil.bestand:!!ort.lesen('fest_'+fest,'Bestand '+id),
    merken:()=>ort.schreiben('fest_'+fest,'Bestand '+id,{}),
    textschluessel(pose,s){
      const {gemeinsam,eigen}=bahnquelle()
      return kopf(pose,s).update('Text|'+gemeinsam+'|'+eigen(pose)).digest('hex')
    },
    abdruck(figurteile,pose,s){
      const h=kopf(pose,s)
      let n=0
      return {
        stellung(ergebnis){
          const text=stellungstext(ergebnis)
          fingerabdruck(figurteile,h)
          h.update(text)
          n++
        },
        ende(){
          assert.equal(n,21,'Fingerabdruck unvollständig '+pose)
          return h.digest('hex')
        }
      }
    },
    lesen:(k,pose,s)=>ort.lesen(k,id+' '+pose+' '+s),
    schreiben:(k,pose,s,daten)=>ort.schreiben(k,id+' '+pose+' '+s,daten)
  }
}
// Eine Übungsszene hängt nur von ihrer GLB, dem Übungseintrag, den geprüften
// Montageverbindungen und den Modulen ab. Gespeichert wird auch ihr Protokoll.
// Es zählen nur Verbindungen von Geräten, deren Bauteile in der Szene stehen.
function geraeteDerSzene(datei){
  const b=readFileSync(basis+datei),n=b.readUInt32LE(12)
  assert(b.toString('latin1',16,20)==='JSON','GLB ohne JSON-Teil '+datei)
  return new Set([...b.toString('utf8',20,20+n).matchAll(/"bauteil":"([^"\/]+)\//g)].map(m=>m[1]))
}
function szenenSchluessel(szene){
  const drin=geraeteDerSzene('Modelle/'+szene.id+'.glb')
  return createHash('sha256').update(festerSchluessel('Modelle/'+szene.id+'.glb'))
    .update(JSON.stringify([szene,[...anschluesse].filter(p=>drin.has(p.split('/')[0])).sort(),...posen[szene.id]?.bank?[posen[szene.id].bank]:[]])).digest('hex')
}
// Anzahl der Posenfäden: POSEN_FAEDEN, sonst nach Kernen und freiem RAM
// (1,4 GB je Faden, gemessen bis 1,3), höchstens 12. 1 bedeutet: wie bisher in einem Faden.
function posenFaeden(){
  return posenFaeden.zahl??=posenFaedenBestimmen()
}
function posenFaedenBestimmen(){
  const wunsch=process.env.POSEN_FAEDEN
  if(wunsch!==undefined){
    const n=Number(wunsch)
    assert(Number.isInteger(n)&&n>=1&&n<=32,'POSEN_FAEDEN muss zwischen 1 und 32 liegen')
    return n
  }
  return Math.max(1,Math.min(12,availableParallelism()-2,Math.floor(freemem()/(1.4*1024**3))))
}
// Führt pruefen aus, hält die Zeile mit der Stellungszahl zurück und gibt die
// Zahl zurück. pruefeGeometrie meldet sie erst ab zwei Stellungen.
function mitZaehlung(id,pruefen){
  let schritte=0
  const log=console.log
  console.log=(...a)=>{
    const m=typeof a[0]==='string'&&a[0].match(/^(.+) · (\d+) Stellungen geprüft$/)
    if(m&&m[1]===id)schritte=Number(m[2])
    else log(...a)
  }
  try{pruefen()}finally{console.log=log}
  return schritte
}
// Im Posenfaden: entweder der Grundteil mit Abschluss (grund) oder nur die
// zugeteilten Studien. Die Stellungszahl wird zurückgemeldet, damit das Protokoll wie bisher eine Gesamtzahl je Figur zeigt.
function posenTeil(scene,koerper,id,naht,teil){
  if(teil.gelenke||teil.sprung){
    const form=haltungen(koerper,id==='weiblich')
    if(teil.gelenke)return {gelenke:teil.gelenke.length,gelenkbahn:pruefeGelenkbahnen(koerper,form,id,teil.gelenke)}
    pruefeRueckspruenge(koerper,form,id,[...grundhaltungen,...studien],teil.sprung)
    return {sprung:teil.sprung}
  }
  const bericht={},zaehler={speicher:0},speicher=teil.grund?null:posenSpeicher(id)
  const wahl=teil.grund?{auswahl:[],melden:false,gelenke:false,spruenge:false}:{grund:false,auswahl:teil.auswahl,abschluss:false}
  const schritte=mitZaehlung(id,()=>pruefeGeometrie(scene,[],id,undefined,workerData.montage,freiePosen(koerper,id,naht,{...wahl,bericht,speicher,zaehler})))
  return {grund:!!teil.grund,schritte,speicher:zaehler.speicher,bericht,unterarm:bericht.unterarmFlaechenverhaeltnis,volumen:bericht.volumenMaxProzent??null}
}
// Im Hauptfaden: Grundteil, Gelenkbahnen, Rücksprünge und Studien auf Fäden
// verteilen, danach Messwerte zusammenführen. Studien mit gleichem Text
// kommen direkt aus dem Speicher. Gibt die Protokollzeilen zurück: Messwerte
// und Zahl der geprüften Stellungen je Figur.
async function imFaden(id,teil){
  // Als Eigenschaft, weil die Modellschleife oben vor allen Konstanten hier läuft.
  const fadenplatz=imFaden.platz??={belegt:0,wartend:[]}
  if(fadenplatz.belegt>=posenFaeden())await new Promise(r=>fadenplatz.wartend.push(r))
  else fadenplatz.belegt++
  try{
    return await new Promise((resolve,reject)=>{
      let antwort=null
      const job=new Worker(new URL(import.meta.url),{workerData:{figurTeil:{id,...teil},montage:anschluesse}})
      job.once('message',m=>antwort=m)
      job.once('error',reject)
      job.once('exit',code=>code===0&&antwort?resolve(antwort):reject(Error('Posenfaden fehlgeschlagen: '+id+' · '+(teil.auswahl?.join(',')??Object.keys(teil)[0]))))
    })
  }finally{
    // Den Platz direkt weitergeben, sonst freigeben.
    const naechster=fadenplatz.wartend.shift()
    if(naechster)naechster();else fadenplatz.belegt--
  }
}
function inTeile(liste,n){
  n=Math.min(n,liste.length)
  return Array.from({length:n},(_,i)=>liste.slice(Math.floor(i*liste.length/n),Math.floor((i+1)*liste.length/n)))
}
async function freiePosenVerteilt(id){
  const faeden=posenFaeden(),speicher=posenSpeicher(id),fertig={unterarm:{min:1,max:1},volumen:null},offen=[]
  let schritte=0,gespeichert=0
  for(const pose of studien){
    const alt=speicher?[1,-1].map(s=>speicher.lesen(speicher.textschluessel(pose,s),pose,s)):[]
    if(alt.length===2&&alt.every(Boolean))for(const e of alt){einrechnen(fertig,e);gespeichert+=e.stellungen}
    else offen.push(pose)
  }
  const L=grundhaltungen.length+studien.length,mitte=Math.max(2,Math.ceil(faeden*2/3))
  const spruenge=inTeile(Array.from({length:4*L},(_,i)=>L+i),mitte).map(t=>[t[0],t.at(-1)+1])
  const auftraege=[{grund:true},...spruenge.map(sprung=>({sprung})),...inTeile(bewegungen,mitte).map(gelenke=>({gelenke})),
    ...inTeile(offen,faeden*3).map(auswahl=>({auswahl,bestand:!!speicher?.bestand}))]
  const ergebnisse=await Promise.all(auftraege.map(teil=>imFaden(id,teil)))
  // Kein Teil darf fehlen, auch wenn sich die Aufteilung einmal ändert.
  assert.equal(ergebnisse.reduce((n,e)=>n+(e.gelenke??0),0),bewegungen.length,id+' · Gelenkbahnen unvollständig')
  assert.equal(ergebnisse.reduce((n,e)=>n+(e.sprung?e.sprung[1]-e.sprung[0]:0),0),4*L,id+' · Rücksprünge unvollständig')
  const bericht=ergebnisse.find(e=>e.grund).bericht,bahnen=ergebnisse.filter(e=>e.gelenkbahn).map(e=>e.gelenkbahn)
  Object.assign(bericht.gelenkbahn,{schritte:bahnen.reduce((n,e)=>n+e.schritte,0),
    startversatzMm:Math.max(...bahnen.map(e=>e.startversatzMm)),gradProSekunde:Math.max(...bahnen.map(e=>e.gradProSekunde))})
  einrechnen(bericht,fertig,true)
  for(const e of ergebnisse){
    if(e.gelenkbahn||e.sprung)continue
    if(!e.grund)einrechnen(bericht,e,true)
    schritte+=e.schritte
    gespeichert+=e.speicher
  }
  speicher?.merken()
  return [messwerte(id,bericht),id+' · '+(schritte+gespeichert)+' Stellungen geprüft',
    ...gespeichert?[id+' · '+gespeichert+' Stellungen aus dem Ergebnisspeicher übernommen']:[],
    id+' · Posenfäden '+faeden+', Abschnitte '+auftraege.length]
}

// Vom Ellbogenzentrum zur Ellenbeuge und beidseits daneben messen.
// Der erste Treffer misst die Dicke bis zur Oberfläche in Beugerichtung. Ein einzelner Messpunkt auf dem Bizeps übersieht die Kerbe.
function beugenprobe(haut,e,klein){
  const g=haut.geometry,{position}=g.attributes,ix=g.index.array
  const p=new Vector3(),punkte=[],dreiecke=[]
  for(let i=0;i<position.count;i++){
    if(p.fromBufferAttribute(position,i).distanceTo(e)<.153)punkte[i]=new Vector3()
  }
  for(let j=0;j<ix.length;j+=3){
    const a=punkte[ix[j]],b=punkte[ix[j+1]],c=punkte[ix[j+2]]
    if(a&&b&&c)dreiecke.push([a,b,c])
  }
  const paare=Object.entries(punkte).map(([i,q])=>[Number(i),q])
  const ray=new Ray(),k=klein?.89:1
  return (gelenk,a,b)=>{
    const quer=new Vector3().crossVectors(a,b).normalize()
    ray.direction.subVectors(b,a).normalize()
    for(const [i,q] of paare)haut.getVertexPosition(i,q).applyMatrix4(haut.matrixWorld)
    const laengs=a.clone().add(b).normalize()
    return [-.022,0,.022].map(z=>{
      // Bei Hautkontakt liegt der Faltengrund leicht versetzt. Ein
      // mittiger Strahl kann dann bis zur anderen Armseite durchlaufen.
      // In jedem Messstreifen zählt der kürzeste Abstand zum Gelenk.
      let tiefe=Infinity
      for(let j=-5;j<=5;j++){
        ray.origin.copy(gelenk).addScaledVector(quer,z*k).addScaledVector(laengs,j*.002*k)
        for(const [a,b,c] of dreiecke){
          if(ray.intersectTriangle(a,b,c,false,p))tiefe=Math.min(tiefe,p.distanceTo(ray.origin))
        }
      }
      return tiefe/k
    })
  }
}

// Grenzen sind Regressionstoleranzen dieser zwei Figuren im Latzug.
// Die orange Fläche in drei Abschnitte längs des Oberarms teilen. Dieselben
// Hautpunkte über den ganzen Clip verfolgen, auch bei gedrehter Schulter.
// Die Höhen sind Abstände zur Oberarmachse, keine isolierten Muskeldicken.
function bizepsprobe(haut,id,seite,s,e){
  const {position,skinIndex,_muskel}=haut.geometry.attributes
  const achse=s.clone().sub(e).normalize(),laenge=s.distanceTo(e)
  const gruppen=[[],[],[]],p=new Vector3()
  for(let i=0;i<position.count;i++){
    const name=haut.skeleton.bones[skinIndex.getX(i)].name
    if(!name.startsWith('upperarm')||!name.endsWith('_'+seite)||_muskel.getZ(i)<.52)continue
    const u=p.fromBufferAttribute(position,i).sub(e).dot(achse)/laenge
    for(const [j,mitte] of [.29,.50,.71].entries()){
      if(Math.abs(u-mitte)<.035)gruppen[j].push(i)
    }
  }
  assert(gruppen.every(g=>g.length>0),id+' · Bizepskontur fehlt '+seite)
  const falte=beugenprobe(haut,e,id.endsWith('weiblich'))
  let start
  return (ellbogen,arm,unterarm)=>{
    const a=arm.clone().normalize(),winkel=a.angleTo(unterarm)
    const vorn=unterarm.clone().addScaledVector(a,-a.dot(unterarm)).normalize()
    const [unten,mitte,oben]=gruppen.map(g=>{
      let max=-Infinity
      for(const i of g){
        haut.getVertexPosition(i,p).applyMatrix4(haut.matrixWorld)
        max=Math.max(max,p.sub(ellbogen).dot(vorn))
      }
      return max
    })
    start??=mitte
    const text=id+' · Bizeps '+seite+' bei '+Math.round(winkel*180/Math.PI)+'°'
    assert(mitte>=start-.002,text+' fällt nach innen')
    if(winkel>70*Math.PI/180){
      assert(mitte>(unten+oben)/2+.003,text+' ohne Wölbung')
      assert(mitte>start+.004,text+' ohne Zunahme')
    }
    if(winkel>110*Math.PI/180){
      assert(mitte>start+.01,text+' wölbt sich bei tiefer Beugung zu wenig')
      const [links,boden,rechts]=falte(ellbogen,a,unterarm.clone().normalize())
      assert(boden>.051&&boden<.09&&Math.min(links,rechts)>.043&&Math.max(links,rechts)<.09,
        text+' · Form der Ellenbeuge '+[links,boden,rechts].join('/'))
    }
    return (mitte-start)*1000
  }
}

function armprobe(haut,id,bericht){
  const {bones,boneInverses}=haut.skeleton
  const v=()=>new Vector3()
  const arme=['L','R'].map(seite=>{
    const gelenke=['upperarm01','lowerarm01','wrist'].map(name=>bones.find(b=>b.name===name+'_'+seite))
    const [s,e,h]=gelenke.map(b=>v().setFromMatrixPosition(boneInverses[bones.indexOf(b)].clone().invert()))
    const reihen=haut.userData.unterarm[seite]
    assert.equal(reihen.length,10)
    return {seite,gelenke,reihen,oben:s.distanceTo(e),unten:e.distanceTo(h),bizeps:bizepsprobe(haut,id,seite,s,e)}
  })
  const formen=haut.geometry.morphAttributes
  assert(formen.position.length>=3)
  assert.equal(formen.normal.length,formen.position.length)
  return ()=>{
    const gewichte=haut.morphTargetInfluences
    pruefe(gewichte.reduce((a,b)=>a+b,0),1,'Gewichte der Armform')
    assert(gewichte.every(w=>w>=0&&w<=1.00001))
    for(const {seite,gelenke,reihen,oben,unten,bizeps} of arme){
      const [s,e,h]=gelenke.map(b=>b.getWorldPosition(v()))
      const a=e.clone().sub(s),b=h.clone().sub(e)
      pruefe(a.length(),oben,id+' · Oberarmlänge')
      pruefe(b.length(),unten,id+' · Unterarmlänge')
      assert(a.angleTo(b)<140*Math.PI/180,id+' · zu enge Armbeuge')
      const zunahme=bizeps(e,a,b)
      bericht.bizepsMaxMm[seite]=Math.max(bericht.bizepsMaxMm[seite],zunahme)
      b.normalize()
      let vorher
      for(const [nr,reihe] of reihen.entries()){
        const [links,vorn,rechts,hinten]=reihe.map(i=>haut.getVertexPosition(i,v()).applyMatrix4(haut.matrixWorld))
        const mitte=links.clone().lerp(rechts,.5),d=mitte.clone().sub(e)
        const breite=links.distanceTo(rechts),dicke=vorn.distanceTo(hinten)
        assert(breite>.043&&breite<.063&&dicke>.026&&dicke<.062,id+' · Unterarmquerschnitt')
        assert(d.addScaledVector(b,-d.dot(b)).length()<(nr<7?.025:.031),id+' · seitlicher Versatz am Handgelenk')
        if(vorher){
          const schritt=vorher.distanceTo(mitte)
          assert(schritt>.004&&schritt<.019,id+' · ungleichmäßiger Verlauf am Handgelenk')
        }
        vorher=mitte
      }
    }
  }
}

// Farbgrenzen sind geteilte Kanten mit getrennten Attributen. Jede Seite
// der Naht muss auch unter kombinierter Rotation auf der Gegenseite bleiben.
function nahtprobe(haut,id){
  const g=haut.geometry.attributes
  const farbe=g._grundfarbe||g.color
  assert(!g.uv,id+' · Körperfarben ohne projizierte Textur')
  const indizes=new Map(),paare=[]
  const a=new Vector3(),b=new Vector3()
  for(let i=0;i<g.position.count;i++){
    const key=a.fromBufferAttribute(g.position,i).toArray().join('/')
    const j=indizes.get(key)
    if(j===undefined)indizes.set(key,i)
    else if(!a.fromBufferAttribute(farbe,i).equals(b.fromBufferAttribute(farbe,j)))paare.push([i,j])
  }
  assert(paare.length>150,id+' · fehlende Nähte')
  let max=0
  function pruefen(){
    for(const [i,j] of paare){
      haut.getVertexPosition(i,a)
      haut.getVertexPosition(j,b)
      max=Math.max(max,a.distanceTo(b))
    }
    assert(max<.00001,id+' · offene Naht in mm '+max*1000)
  }
  if(!id.startsWith('latzug_')){
    const knochen=name=>haut.skeleton.bones.find(b=>b.name===name)
    const vorher=haut.skeleton.bones.map(b=>b.quaternion.clone())
    pruefen()
    // Überkopf, vorwärts, Stütz, seitlich, einarmig und Rumpfbeuge.
    for(const [heben,vor,schulter,beuge] of [[1.51,0,.49,0],[1.12,0,.47,0],[.28,-1.44,.05,.22],
      [-.38,.6,-.04,.13],[.94,0,.02,0],[1.21,-.35,.35,-.24],[.14,-.96,.21,.53]]){
      for(const [s,k] of [[1,'L'],[-1,'R']]){
        const f=beuge<0&&s===1?-.22:1
        knochen('upperarm01_'+k).rotation.set(vor,0,s*f*heben)
        knochen('clavicle_'+k).rotation.z=s*f*schulter
        knochen('shoulder01_'+k).rotation.z=heben===1.51?0:s*f*schulter
        knochen('upperleg01_'+k).rotation.x=-1.85*Math.abs(beuge)
      }
      knochen('spine03').rotation.set(beuge,beuge*.46,0)
      knochen('root').updateMatrixWorld(true)
      pruefen()
      if(heben===1.51||heben===1.12)schulterprobe(haut,id)
    }
    haut.skeleton.bones.forEach((b,i)=>b.quaternion.copy(vorher[i]))
    knochen('root').updateMatrixWorld(true)
  }
  return pruefen
}

// Vom Freiraum zwischen Kopf und gehobenem Arm aus die sichtbare
// Schulterkontur abtasten. Eine nach innen umklappende Ecke erzeugt
// auf beiden Seiten des Scheitels einen abrupten Richtungswechsel.
function schulterprobe(haut,id){
  const klein=id.endsWith('weiblich')
  const hals=haut.skeleton.bones.find(b=>b.name==='neck01').getWorldPosition(new Vector3())
  const {position}=haut.geometry.attributes
  const ix=haut.geometry.index.array
  const punkte=[]
  for(let i=0;i<position.count;i++){
    const p=haut.getVertexPosition(i,new Vector3())
    if(Math.abs(p.y-hals.y)<.2&&Math.abs(p.x-hals.x)<.30)punkte[i]=p
  }
  for(const s of [-1,1]){
    const x=hals.x+s*(klein?.077:.094),y=hals.y+(klein?.095:.068)
    const bogen=[]
    for(let grad=0;grad<=88;grad+=2){
      const dx=s*Math.sin(grad*Math.PI/180),dy=-Math.cos(grad*Math.PI/180)
      let radius=Infinity
      for(let j=0;j<ix.length;j++){
        const a=punkte[ix[j]],b=punkte[ix[j%3===2?j-2:j+1]]
        if(!a||!b)continue
        const u=b.x-a.x,v=b.y-a.y,det=dx*v-dy*u
        if(Math.abs(det)<1e-10)continue
        const t=(dx*(y-a.y)-dy*(x-a.x))/det
        const r=((a.x-x)*v-(a.y-y)*u)/det
        if(t>=0&&t<=1&&r>0)radius=Math.min(radius,r)
      }
      assert(radius<.205,id+' · unterbrochene Schulterkontur')
      bogen.push(new Vector3(radius*dx,radius*dy,0))
    }
    let winkel=0
    for(const [i,p] of bogen.entries()){
      const a=bogen.slice(0,i).reverse().find(q=>p.distanceTo(q)>.009)
      const b=bogen.slice(i+1).find(q=>p.distanceTo(q)>.009)
      if(a&&b)winkel=Math.max(winkel,p.clone().sub(a).angleTo(b.clone().sub(p))*180/Math.PI)
    }
    assert(winkel<45,id+' · Schulterknick bei '+winkel.toFixed(1)+'°')
  }
}

function pruefeLeiter(szene,decke){
  const teil=decke?'Decken':'Wand'
  const holme=szene.getObjectByName(teil+'holme')
  const ort=o=>o.getWorldPosition(new Vector3())
  const groesse=o=>o.geometry.boundingBox.getSize(new Vector3())
  const winkel=[],staebe=[]
  holme.traverse(o=>{
    if(o.name.startsWith(teil+'winkel_'))winkel.push(o)
    if(o.name.startsWith(teil+'sprosse_'))staebe.push(o)
  })
  for(let seite of ['Links','Rechts'])for(let n of [23,113,203])assert(holme.getObjectByName(teil+'oese_'+seite+'_'+n))
  assert.equal(winkel.length,decke?12:8)
  assert.equal(staebe.length,15)
  const links=holme.getObjectByName(teil+'wange_Links')
  const rechts=holme.getObjectByName(teil+'wange_Rechts')
  pruefe(rechts.position.x-links.position.x+groesse(links.children[0]).x,.90,'Wangenbreite')
  pruefe(groesse(rechts.children[0]).z,.06,'Profil')
  const doppel=holme.getObjectByName(teil+'doppelgriff')
  assert.equal(doppel.children.length,2)
  pruefe(doppel.position.y+.03,2.30,'Länge')
  for(let n=1;n<=15;n++){
    const stab=holme.getObjectByName(teil+'sprosse_'+n)
    assert.equal(stab.material.name,'Buche')
    const profil=groesse(stab)
    pruefe(profil.x,.82,'Griffbreite')
    pruefe(profil.y,.040,'Ovalachse 1')
    pruefe(profil.z,.030,'Ovalachse 2')
    if(n<=13)pruefe(stab.position.y,.23+.15*(n-1),'Sprossenmitte')
    else assert.equal(stab.parent,doppel)
  }
  const v=ort(doppel.children[1]).sub(ort(doppel.children[0]))
  pruefe(decke?-v.y:v.z,.15,'Versatz Doppelgriff')
}

function pruefeBank(scene,clips,id){
  const teil=name=>scene.getObjectByName(name)
  assert.equal(!!teil('Curlpult'),id==='bank_aufsatz')
  for(const name of ['Sitzpolster','Rueckenpolster','Beinstrecker','Steckaufnahme','Scheibenaufnahme'])assert(teil(name))
  const stufen=teil(id).userData.stufen
  // Die gepolsterten Flächen selbst prüfen. Ein richtig gesetzter Hilfspunkt
  // allein erkennt weder ein gespiegeltes Sitzkissen noch eine lose Naht.
  const polster=['Rueckenpolster','Sitzpolster'].map(n=>teil(n).children[0])
  const [r,s]=polster.map(p=>new Box3().setFromObject(p,true))
  pruefe(r.max.z-r.min.z,.840,'Länge der Lehne')
  pruefe(s.max.z-s.min.z,.370,'Länge des Sitzes')
  pruefe(s.max.y-s.min.y,.05,'Sitzdicke')
  pruefe(r.max.y,s.max.y,'Ebene beider Polster')
  assert(r.max.z<s.min.z&&s.min.z-r.max.z<.07,'Reihenfolge der Polster')
  assert(s.max.z<teil('Steckaufnahme').getWorldPosition(new Vector3()).z-.035)
  for(const [j,objekt] of polster.entries()){
    const bezug=teil(j?'Sitzflaeche':'LatzugSitzflaeche').getWorldPosition(new Vector3())
    const treffer=new Raycaster(bezug.clone().add(new Vector3(0,.1,0)),new Vector3(0,-1,0)).intersectObject(objekt)
    assert(treffer.length)
    pruefe(treffer[0].distance,.1,'Polster und Bezugspunkt')
  }
  assert.deepEqual(stufen.map(s=>s.stufe),[0,1,2,3,4,5,6])
  assert.equal(stufen[0].neigung,0)
  assert.equal(stufen[0].sitz,0)
  pruefe(teil('Rueckenlehne').rotation.x,0,'Start flach')
  pruefe(teil('Sitzflaeche').getWorldPosition(new Vector3()).y,teil('LatzugSitzflaeche').getWorldPosition(new Vector3()).y,'Flache Polster')
  assert.deepEqual(clips.map(c=>c.name),['Bankstufen','Fusstrainer'])
  const mixer=new AnimationMixer(scene)
  const [lehne,bein]=clips.map(c=>{
    const a=mixer.clipAction(c).play()
    a.paused=true
    return a
  })
  let alt=1
  for(const {stufe,neigung,sitz} of stufen){
    lehne.time=stufe
    for(const t of [0,.5,1]){
      bein.time=t
      mixer.update(0)
      scene.updateMatrixWorld(true)
      for(const [j,polsterteil] of polster.entries()){
        const z=polsterteil.getWorldPosition(new Vector3()).z
        const mitte=new Box3().setFromObject(polsterteil,true).getCenter(new Vector3())
        assert(j?mitte.z>z:mitte.z<z,'Polsterausrichtung '+stufe)
      }
      pruefe(teil('Rueckenlehne').rotation.x,neigung*Math.PI/180,'Neigung '+stufe)
      pruefe(teil('Sitz').rotation.x,-sitz*Math.PI/180,'Sitz '+stufe)
      // Unter dem Curlpult hält der Weg bei 40 Grad an, der Beinstrecker stößt sonst an das Armpolster.
      pruefe(teil('Beinstrecker').rotation.x,-Math.min(65*t,id==='bank_aufsatz'?40:65)*Math.PI/180,'Fußtrainer')
      const a=teil('Rueckenlehne').localToWorld(new Vector3(0,-.013,-.349))
      const b=teil('Lehnenstuetze').localToWorld(new Vector3(0,0,.435))
      pruefe(a.distanceTo(b),0,'Lehnenstütze '+stufe)
      pruefe(new Box3().setFromObject(scene,true).min.y,0,'Standfüße')
    }
    const z=teil('SchlittenBank').position.z
    assert(z<alt)
    alt=z
  }
  mixer.stopAllAction()
}

// Beide Bügel müssen am Träger sitzen, in der Mitte aber offen bleiben.
// Auch in eingebetteten Szenen die Schweißstellen im Weltmaßstab prüfen.
function pruefeKlimmzugrahmen(scene,id){
  const rahmen=scene.getObjectByName('Klimmzugstange')
  const traeger=new Netz(rahmen.getObjectByName('Klimmzugtraeger'))
  // Quer zum Rahmen gemessen, damit die Öffnung auch bei gedrehter Station gilt (772, 773). Ohne Drehung sind die Werte dieselben wie entlang der Weltachse x
  const ort=rahmen.getWorldPosition(new Vector3()),quer=new Vector3(1,0,0).applyQuaternion(rahmen.getWorldQuaternion(new Quaternion())).normalize(),p=new Vector3()
  const spanne=o=>{let a=Infinity,b=-Infinity;o.traverse(m=>{if(!m.isMesh)return;const q=m.geometry.attributes.position;for(let i=0;i<q.count;i++){const x=p.fromBufferAttribute(q,i).applyMatrix4(m.matrixWorld).sub(ort).dot(quer);a=Math.min(a,x);b=Math.max(b,x)}});return [a,b]}
  for(const seite of ['L','R']){
    const buegel=rahmen.getObjectByName('Klimmzugbuegel_'+seite)
    const [innen,aussen]=spanne(buegel)
    assert((seite==='L'?-aussen:innen)>.06,id+' · Mittelöffnung')
    const netz=name=>new Netz(buegel.getObjectByName(name+'_'+seite))
    const bogen=netz('Innenbogen'),griff=netz('Breitgriff'),kappe=netz('Endkappe')
    assert(bogen.schneidet(traeger)&&bogen.schneidet(griff)&&griff.schneidet(kappe))
    assert(kappe.box.Y<traeger.box.y,id+' · Neigung der Außenenden')
    for(const strebe of [netz('Aussensteg'),netz('Diagonale')]){
      assert(strebe.schneidet(traeger)&&strebe.schneidet(bogen),id+' · Strebe '+seite)
    }
  }
}
