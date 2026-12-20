// Separate Messung an den Koordinaten, die der Betrachter tatsächlich
// verwendet. Die freie Figur benutzt den Positionslöser, die Übung die
// dekomprimierte Spur mit denselben Zwischenwerten wie im Browser.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import {gunzipSync} from 'node:zlib'
import {AnimationMixer,BufferAttribute,BufferGeometry,Mesh,Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {haltungen} from './haltung.mjs'
import {posen,grundhaltungen,studien} from './posen.mjs'
import {atlasLesen,skelett} from './skelett.mjs'
import {sehnen} from './sehnen.mjs'
import {muskulatur} from './muskelansicht.mjs'
import {zwischenraum} from './zwischenraum.mjs'
import {Netz} from './kollision.mjs'
import {netzprobe} from './netzprobe.mjs'
import {spurLesen} from './spur.mjs'
import {spurPruefen} from './spurwerk.mjs'
import {schnitte} from './querschnitt.mjs'
import {zeitnetz,pruefeZeitnetz} from './zeitnetz.mjs'

const lese=async id=>Uint8Array.from(await fs.readFile('../Ansichten/'+id)).buffer
const basis=async id=>JSON.parse((await fs.readFile('../Ansichten/'+id+'.js','utf8')).split('=').slice(1).join('=').trim().replace(/;$/,''))
const mm=x=>+(x*1000).toFixed(3)
const ml=x=>+(x*1e6).toFixed(3)

// Unabhängige Dreiecksbäume je Struktur. Indexdrehsinn links und rechts
// beachten. Beim eigenen Netz unterscheiden wir Durchtritte von Berührung.
function teilnetze({index,teile},dicht){
  const netze=new Map()
  for(const {von,bis,erster,ende,id} of teile){
    const g=new BufferGeometry()
    const position=new BufferAttribute(new Float32Array(3*(bis-von)),3)
    g.setAttribute('position',position)
    g.setIndex(new BufferAttribute(Uint32Array.from(index.subarray(erster,ende),i=>i-von),1))
    netze.set(id,{g,position,von,bis})
  }
  function stellen(x){
    for(const t of netze.values()){
      t.position.array=x.subarray(t.von*3,t.bis*3)
      if(!t.netz)t.netz=dicht?netzprobe(t.g):new Netz(new Mesh(t.g))
      else t.netz.update()
    }
  }
  return {stellen,netze}
}

function volumen(g,s){
  const o=new Vector3(),a=new Vector3(),b=new Vector3(),c=new Vector3()
  const v=g.attributes.position,ix=g.index.array
  o.fromBufferAttribute(v,0)
  let summe=0
  for(let i=0;i<ix.length;i+=3){
    a.fromBufferAttribute(v,ix[i]).sub(o)
    b.fromBufferAttribute(v,ix[i+1]).sub(o)
    c.fromBufferAttribute(v,ix[i+2]).sub(o)
    summe+=a.dot(b.cross(c))
  }
  return s*summe/6
}

// Prüfung aller Teile beider Körperseiten. Für jeden Zielmuskel werden
// auch die Punkte der gegenüberliegenden Seite betrachtet. Den ersten
// schnellen Strahl entlang Z bei einer Kantenberührung als unbestimmt
// behandeln. Nur eindeutige Außenpunkte überspringen. Netz.enthaelt
// bestätigt einen Eintritt danach mit drei unabhängigen Schrägstrahlen.
function schnittzahl(p,b){
  if(p.x<b.x||p.x>b.X||p.y<b.y||p.y>b.Y||p.z>b.Z)return 0
  if(b.kinder){
    let n=0
    for(const k of b.kinder)n+=schnittzahl(p,k)
    return n
  }
  const a=b.a,q=b.b,r=b.c
  const dx=p.x-a.x,dy=p.y-a.y
  const ux=q.x-a.x,uy=q.y-a.y,vx=r.x-a.x,vy=r.y-a.y
  const det=ux*vy-vx*uy
  if(Math.abs(det)<1e-16)return 1e6
  const u=(dx*vy-dy*vx)/det,v=(dy*ux-dx*uy)/det
  if(u< -1e-8||v< -1e-8||u+v>1+1e-8)return 0
  if(u<1e-8||v<1e-8||u+v>1-1e-8)return 1e6
  return a.z+u*(q.z-a.z)+v*(r.z-a.z)>=p.z?1:0
}

function bereiche(objekt,teile){
  const x=objekt.geometry.attributes.position.array
  return teile.map(({id,von,bis})=>{
    let l=Infinity,b=Infinity,h=Infinity,r=-Infinity,t=-Infinity,v=-Infinity
    for(let i=3*von;i<3*bis;i+=3){
      l=Math.min(l,x[i]);b=Math.min(b,x[i+1]);h=Math.min(h,x[i+2])
      r=Math.max(r,x[i]);t=Math.max(t,x[i+1]);v=Math.max(v,x[i+2])
    }
    return {punkte:x,id,von:von*3,bis:bis*3,x:l,y:b,z:h,X:r,Y:t,Z:v}
  })
}

function eindringen(a,ziel,p,bisher){
  const r=ziel.box
  if(a.x>r.X||a.X<r.x||a.y>r.Y||a.Y<r.y||a.z>r.Z||a.Z<r.z)return 0
  if(ziel.eindringen)return ziel.eindringen(a,bisher)
  let wert=0
  const x=a.punkte
  for(let i=a.von;i<a.bis;i+=3){
    if(x[i]<r.x||x[i]>r.X||x[i+1]<r.y||x[i+1]>r.Y||x[i+2]<r.z||x[i+2]>r.Z)continue
    p.fromArray(x,i)
    const n=schnittzahl(p,r)
    if((n>=1e6||n%2)&&ziel.enthaelt(p))wert=Math.max(wert,Math.abs(ziel.naechste(p).d))
  }
  return wert
}

function messung(muskeln,sehnen,kn,haut,dicht){
  const {stellen,netze}=teilnetze(muskeln.gewebe,dicht)
  const {teile}=muskeln.gewebe
  const anfang=[[],[]]
  const normal=new Vector3()
  const punkt=new Vector3()
  assert.equal(netze.size,186)
  assert.equal(muskeln.seiten.length,2)
  return d=>{
    const {fest,aussen}=zwischenraum(haut,kn,d)
    let eigen=0,fehler=0,gesamt=0,abweichung=0,anteil=0
    const maximal={}
    function merke(k,v,wo){
      if(!maximal[k]||maximal[k][0]<v)maximal[k]=[v,wo]
    }
    function pruefe(x,von,bis,gebiet,ort,id){
      let knochen=0,haut=0
      for(let i=3*von;i<3*bis;i+=3){
        const a=x[i],b=x[i+1],c=x[i+2]
        assert(Number.isFinite(a+b+c),id+' · Koordinaten')
        knochen=Math.max(knochen,fest.druck(a,b,c,0,normal))
        haut=Math.max(haut,aussen.druck(a,b,c,0,normal,ort))
      }
      merke(gebiet+'Knochen',knochen,id)
      merke(gebiet+'Haut',haut,id)
    }
    for(const {id,anfang,n} of sehnen.tabelle.values()){
      const fuss=/^Sehne_(waden|schienbein)_/.test(id)?(id.endsWith('_0_0')?1:-1):0
      pruefe(sehnen.mesh.geometry.attributes.position.array,anfang,anfang+n,'Sehne',fuss,id)
    }
    const quellen=muskeln.seiten.map(m=>bereiche(m,teile))
    for(const [j,objekt] of muskeln.seiten.entries()){
      const x=objekt.geometry.attributes.position.array,s=j?-1:1
      stellen(x)
      for(const [i,{von,bis,gebiet,id}] of teile.entries()){
        const ort=['wade','fuss'].includes(gebiet)?s:gebiet==='hals'?2:0
        pruefe(x,von,bis,'Muskel',ort,id)
        const {netz,g}=netze.get(id)
        let n=0
        netz.selbst(()=>{n++})
        eigen+=n
        merke('Falten',n,id)
        const v=volumen(g,s)
        assert(v>0&&Number.isFinite(v),id+' · Nicht positives Volumen')
        anfang[j][i]??=v
        const bezug=d.profil?.[s]?.kontakte?.ziel?.[i]??anfang[j][i]
        const diff=Math.abs(v-bezug)
        gesamt+=bezug
        fehler+=diff
        abweichung=Math.max(abweichung,diff)
        // Sehr kleine Bandansätze separat über den absoluten Fehler
        // erfassen. Der relative Fehler ist unterhalb von 10 ml instabil.
        if(bezug>=1e-5)anteil=Math.max(anteil,diff/bezug)
        merke('Volumen',diff,id)
      }
      for(const [id,ziel] of netze){
        for(const [k,liste] of quellen.entries()){
          for(const quelle of liste){
            if(j===k&&quelle.id===id)continue
            const art=j===k?'Nachbar':'Gegenseite'
            const t=eindringen(quelle,ziel.netz,punkt,maximal[art]?.[0]??0)
            merke(art,t,quelle.id+'/'+id)
          }
        }
      }
    }
    const werte={eigen,ml:ml(abweichung),anteil:+(anteil*100).toFixed(3),betrag:+(fehler*100/gesamt).toFixed(3)}
    for(const [k,[wert,id]] of Object.entries(maximal)){
      if(!['Falten','Volumen'].includes(k))werte[k]=mm(wert)
      werte[k+'Ort']=id
    }
    return werte
  }
}

// Eine einzelne Beobachtung oder ein dichteres Raster wiederholen.
// Für den Clip das erste Bild als Volumenbezug auch dann laden, wenn
// die angeforderte Zeit weiter hinten im Zug liegt.
function messplan(clip,[modus,...argumente]){
  if(modus==='--mitten'||modus==='--frei'){
    assert(!clip&&!argumente.length,'Für das Raster eine freie Figur angeben')
    const plan=[]
    for(const [id,p] of Object.entries(posen)){
      if(id==='stand')continue
      for(const seite of p.einseitig?[1,-1]:[1]){
        const raster=modus==='--frei'?[0,.25,.5,.75,1]:
          p.umlauf?[.125,.375,.5,.625,.875]:[.5]
        for(const t of raster)plan.push([id,t,seite])
      }
    }
    return plan
  }
  const raster=modus==='--raster'
  const [pose,wert,seite]=clip?[null,argumente[0]]:argumente
  assert(clip?argumente.length===1:argumente.length===3,
    clip?'Clip · ID und Zeit bzw. Intervallzahl angeben':'Figur · ID, Pose, Weg bzw. Intervallzahl und Seite L oder R angeben')
  if(!clip){
    assert(Object.hasOwn(posen,pose),'Unbekannte Haltung · '+pose)
    assert(seite==='L'||seite==='R','Seite L oder R angeben')
  }
  const n=Number(wert),ende=clip?clip.dauer:1
  assert(wert.trim()&&Number.isFinite(n),'Endliche Zahl mit Dezimalpunkt erwartet')
  let werte
  if(raster){
    assert(Number.isSafeInteger(n)&&n>=1,'Anzahl der Intervalle muss eine positive ganze Zahl sein')
    werte=Array.from({length:n+1},(_,i)=>i/n*ende)
  }else{
    assert(n>=0&&n<=ende,'Stellung außerhalb des Bereichs 0 bis '+ende)
    werte=clip&&n>0?[0,n]:[n]
  }
  return werte.map(t=>clip?[t]:[pose,t,seite==='L'?1:-1])
}

// Außen kann sich ein Ärmel aufwölben, obwohl das innere Gewebe
// kollabiert. Deshalb beide Köpfe im tatsächlich abgespielten Netz
// schneiden. Die Messebenen drehen sich mit jedem Oberarm mit.
function bizepsverlauf(muskeln,clip){
  const koepfe=muskeln.gewebe.teile.filter(t=>t.id===1478||t.id===1512)
  assert.equal(koepfe.length,2,'Beide Köpfe des Bizeps werden benötigt')
  const netze=muskeln.seiten.map(m=>schnitte(m,(_,i)=>koepfe.some(t=>i>=t.von&&i<t.bis)))
  const bericht={L:{},R:{}}
  const stationen=[30,35,40,45,50,55,60,65,70]
  function pruefen(d,t){
    for(const [j,netz] of netze.entries()){
      const {S,E,oa,vorn}=d.seiten[j].arm
      const seite=j?'R':'L',b=bericht[seite]
      const laenge=S.distanceTo(E)
      const quer=new Vector3().crossVectors(oa,vorn).normalize()
      netz.lesen()
      const a=netz.messen(S,oa,vorn,quer,stationen.map(p=>p*.01*laenge))
      assert(a.every(z=>z.luecke<1e-6&&z.flaeche>0),'Bizeps · Schnitt fehlt oder ist offen · '+seite+' · '+t)
      const z=a[4],flaeche=z.flaeche*1e6
      const index=a.reduce((i,wert,k)=>wert.flaeche>a[i].flaeche?k:i,0)
      const punkt={t,mm2:flaeche,vornMm:z.X*1e3,breiteMm:z.hoehe*1e3,
        station:stationen[index],profilMm2:a.map(q=>q.flaeche*1e6)}
      b.start??=punkt
      if(t>=clip.zugEnde&&t<=clip.halteEnde)b.halten??=punkt
      if(!b.minimum||flaeche<b.minimum.mm2)b.minimum=punkt
      if(!b.maximum||flaeche>b.maximum.mm2)b.maximum=punkt
    }
  }
  return {pruefen,bericht}
}

function pruefeBizeps(bericht){
  for(const [seite,b] of Object.entries(bericht)){
    assert(b.halten,'Keine Messung in der Haltephase · '+seite)
    assert(b.halten.mm2>b.start.mm2&&b.halten.vornMm>b.start.vornMm,
      'Bizeps bei gebeugtem Arm ohne Zunahme von Querschnitt und vorderer Ausdehnung · '+seite)
  }
}

async function modell(id,clip,atlas,fasern,kurz,auswahl){
  const dicht=auswahl?.[0]==='--dicht'
  const verlauf=dicht||auswahl?.[0]==='--verlauf'
  if(verlauf)assert(clip&&auswahl.length<=2,'Für den Zeitverlauf einen Latzugclip und optional eine Muskel-ID angeben')
  const teilId=verlauf&&auswahl.length===2?Number(auswahl[1]):null
  if(teilId!==null)assert(Number.isSafeInteger(teilId)&&teilId>0&&Object.hasOwn(fasern,teilId),
    'Unbekannte Muskelteilform · '+auswahl[1])
  const schritte=verlauf?Math.ceil(clip.dauer*120):0
  const plan=verlauf?Array.from({length:schritte+1},(_,i)=>[i/schritte*clip.dauer]):auswahl&&messplan(clip,auswahl)
  const {scene,animations}=await new GLTFLoader().parseAsync(await lese('Modelle/'+id+'.glb'),'')
  const haut=scene.getObjectByName('Koerper')
  const s=skelett(haut,atlas)
  let form,mixer,spur,proben
  if(clip){
    await spurPruefen(id,clip)
    const b=gunzipSync(await lese('Bewegungen/'+id+'.spur.gz'))
    spur=spurLesen(Uint8Array.from(b).buffer,id,s.knochen,haut)
    assert.equal(spur.kopf.version,4)
    mixer=new AnimationMixer(scene)
    mixer.clipAction(animations[0]).play()
    const {dauer,zugEnde,halteEnde}=clip
    const zug=t=>t*zugEnde,zurueck=t=>halteEnde+(dauer-halteEnde)*t
    // Darunter sind Werte zwischen den Stützstellen und außerhalb
    // der Zeiten, an denen die Kontaktkandidaten bestimmt wurden.
    proben=plan??(kurz?[0,zug(.591),zugEnde,zurueck(.433)]:
      [0,zug(.112),zug(.3),zug(.591),zug(.866),zugEnde,(zugEnde+halteEnde)*.5,
        zurueck(.108),zurueck(.433),zurueck(.828),dauer]).map(t=>[t])
  }else{
    form=haltungen(haut,id==='weiblich')
    proben=plan??(kurz?[['kniebeuge',1],['vierfuss',1,-1],['graetsche',1]]:
      [...grundhaltungen.map(p=>[p,p==='stand'?0:1]),
       ...studien.flatMap(p=>[[p,posen[p].umlauf?.26:1,1],[p,posen[p].umlauf?.77:1,-1]])])
  }
  scene.updateMatrixWorld(true)
  const m=muskulatur(haut,fasern,s.knochen,Boolean(clip)),a=sehnen(haut,s.knochen)
  const bahn=verlauf?zeitnetz(m,a,teilId):null
  const bizeps=verlauf?bizepsverlauf(m,clip):null
  const messen=verlauf&&!dicht?null:messung(m,a,s.knochen,haut,dicht)
  const resultate=[]
  // Am Wiederholungspunkt müssen auch nach Knochen- und Hautkontakt
  // die einzelnen Materialpunkte wieder an ihrem Ausgangsort sein.
  // Nur gleiche Volumina oder gleiche Formschwerpunkte genügen nicht.
  const felder=[a.mesh,...m.seiten].map(t=>t.geometry.attributes.position.array)
  let start
  for(const z of proben){
    if(clip)mixer.setTime(z[0])
    else form.stellen(...z)
    scene.updateMatrixWorld(true)
    const d=s.stellen()
    if(clip){
      spur.stellen(z[0],a,m)
      m.stellen(d)
      if(!z[0])start=felder.map(p=>p.slice())
      if(z[0]===clip.dauer){
        let max=0
        for(const [j,p] of felder.entries()){
          const b=start[j]
          for(let k=0;k<p.length;k+=3){
            max=Math.max(max,(p[k]-b[k])**2+(p[k+1]-b[k+1])**2+(p[k+2]-b[k+2])**2)
          }
        }
        assert(max<1e-10,id+' · Sprung bei Wiederholung '+mm(Math.sqrt(max))+' mm')
      }
    }else {a.stellen(d);m.stellen(d)}
    if(bahn){
      bahn.pruefen(z[0])
      bizeps.pruefen(d,z[0])
      if(!dicht)continue
    }
    const werte=messen(d)
    const wo=id+' '+z.join('/')
    console.log(wo,JSON.stringify(werte))
    resultate.push({wo,...werte})
  }
  a.entfernen();m.entfernen();s.entfernen()
  if(bahn){
    const werte={...bahn.ergebnis(),bizeps:bizeps.bericht}
    console.log(id+' Zeitverlauf',JSON.stringify(werte))
    pruefeZeitnetz(werte)
    pruefeBizeps(werte.bizeps)
    if(!dicht)return [{wo:id,...werte}]
    assert.equal(resultate.length,werte.bilder)
    console.log(werte.bilder,'Gewebestellungen im Zeitverlauf geprüft')
  }
  return resultate
}

export async function pruefeGewebe(ids=[],kurz=false,auswahl=null){
  if(auswahl?.[0]==='--mitten'||auswahl?.[0]==='--frei'){
    assert(auswahl.length===1,auswahl[0]+' ohne weitere Positionsangaben verwenden')
    if(!ids.length)ids=['maennlich','weiblich']
  }else if(auswahl)assert(ids.length===1&&['--punkt','--raster','--verlauf','--dicht'].includes(auswahl[0]),'Genau ein Modell für die gewählte Probe angeben')
  globalThis.self=globalThis
  globalThis.createImageBitmap=async blob=>{
    const png=Buffer.from(await blob.arrayBuffer())
    return {width:png.readUInt32BE(16),height:png.readUInt32BE(20)}
  }
  const clips=await basis('uebungen')
  const atlas=atlasLesen(await lese('knochen.bin')),fasern=atlasLesen(await lese('muskelatlas.bin'))
  const faelle=new Map([['maennlich',null],['weiblich',null]])
  for(const u of Object.values(clips))if(u.familie==='latzug'){
    for(const f of ['maennlich','weiblich'])faelle.set(u.id+'_'+f,u)
  }
  const ergebnisse=[]
  for(const id of ids.length?ids:faelle.keys()){
    assert(faelle.has(id),'Unbekannte Figur oder Übung '+id)
    ergebnisse.push(...await modell(id,faelle.get(id),atlas,fasern,kurz,auswahl))
  }
  // Pro Referenzfigur sechs Grundstellungen und jede Studie in zwei
  // Richtungen. Die Übungsclips werden in elf Stellungen abgetastet.
  if(!ids.length){
    const frei=kurz?3:grundhaltungen.length+2*studien.length
    assert.equal(ergebnisse.length,2*frei+(faelle.size-2)*(kurz?4:11))
  }
  return ergebnisse
}

// Regressionstoleranzen für die beiden Trainingsfiguren in der
// Modellauflösung. Das sind keine physiologischen Grenzwerte.
// Die Kurzformen der Prüfgrößen stehen bei der Berechnung oben.
export function grenzwerte(ergebnisse){
  const grenzen={
    eigen:0,ml:4,anteil:5,betrag:.15,
    MuskelKnochen:.25,MuskelHaut:.25,SehneKnochen:.25,SehneHaut:.25,
    Nachbar:2,Gegenseite:.5
  }
  assert(ergebnisse.length,'Keine Gewebestellungen geprüft')
  const ausreisser=[]
  for(const r of ergebnisse){
    for(const [k,grenze] of Object.entries(grenzen)){
      if(Number.isFinite(r[k])&&r[k]>=0&&r[k]<=grenze)continue
      const teil=r[k+'Ort']??(k==='ml'?r.VolumenOrt:k==='eigen'?r.FaltenOrt:null)
      ausreisser.push([r.wo,k,teil,r[k]+' (Toleranz '+grenze+')'].filter(Boolean).join(' · '))
    }
  }
  assert.equal(ausreisser.length,0,ausreisser.join('\n'))
  return Object.fromEntries(Object.keys(grenzen).map(k=>[k,Math.max(...ergebnisse.map(r=>r[k]))]))
}

if(import.meta.main){
  const args=process.argv.slice(2)
  const einzeln=['--punkt','--raster','--verlauf','--dicht'].includes(args[0])
  const ergebnisse=['--mitten','--frei'].includes(args[0])?await pruefeGewebe(args.slice(1),false,[args[0]]):
    einzeln?await pruefeGewebe([args[1]],false,[args[0],...args.slice(2)]):await pruefeGewebe(args)
  if(args[0]==='--verlauf'){
    console.log(ergebnisse[0].bilder,'Gewebestellungen im Zeitverlauf geprüft')
  }else{
    const spitzen=grenzwerte(ergebnisse)
    console.log(ergebnisse.length,'Gewebestellungen geprüft · Höchstwerte',JSON.stringify(spitzen))
  }
}
