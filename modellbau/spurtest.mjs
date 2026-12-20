import {BoxGeometry,BufferGeometry,Float32BufferAttribute,Mesh,Vector3} from 'three'
import {faltenprobe,auflegen} from './faltenprobe.mjs'
import {netzprobe} from './netzprobe.mjs'
import {Netz} from './kollision.mjs'
import {gleitwege} from './gleitwege.mjs'
import {zwischenkontakt} from './gleitspur.mjs'
import {zeitnetz,pruefeZeitnetz} from './zeitnetz.mjs'
import assert from 'node:assert/strict'
import {schreiben,kontaktspeicher} from './spurwerk.mjs'
import {mkdtempDisposableSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spurLesen,flaechenplan} from './spur.mjs'
import {gunzipSync} from 'node:zlib'
for(const n of [32,64,128]){
  const a=Array.from({length:n},(_,i)=>Float32Array.from({length:36},(_,j)=>j>28?0:.3+Math.sin(j*.1+2*Math.PI*i/n)))
  const f=schreiben({id:'s',dauer:4.5,zugEnde:2,halteEnde:2.5,groessen:[6,15,15]},a)
  const buffer=Uint8Array.from(gunzipSync(f)).buffer
  assert.throws(()=>spurLesen(buffer,'andere'))
  assert.throws(()=>spurLesen(buffer.slice(0,-1),'s'))
  const s=spurLesen(buffer,'s')
  function pruefe(t,i){
    const w=[6,15,15].map(n=>({geometry:{attributes:{position:{array:new Float32Array(n)}},computeVertexNormals(){}}}))
    s.stellen(t,{mesh:w[0]},{seiten:w.slice(1)})
    const z=w.flatMap(e=>[...e.geometry.attributes.position.array])
    assert(z.every((v,j)=>Math.abs(a[i][j]-v)<=.000181))
  }
  for(let i=0;i<n;i++)pruefe(4*i/n+(i>n/2?.5:0),i)
  pruefe(2.2,n/2)
  pruefe(2.5,n/2)
  pruefe(4.5,0)
}

// Dieselben Stützstellen wie oben, einschließlich des Kontaktplans,
// der Haltephase und der Naht zwischen zwei Wiederholungen.
{
  const n=64,groessen=[6,15,15],kopf={id:'paar',dauer:4.5,zugEnde:2,halteEnde:2.5,groessen,flaechen:192}
  const a=Array.from({length:n},(_,i)=>new Float32Array(36).fill(Math.sin(2*Math.PI*i/n)))
  const f=schreiben(kopf,a,.00016,.00018,felder=>felder.map((_,i)=>[0,i*3]))
  const bytes=Uint8Array.from(gunzipSync(f))
  const s=spurLesen(bytes.buffer,'paar')
  assert.equal(s.kopf.version,2)
  const [mesh,...seiten]=groessen.map(n=>({geometry:{attributes:{position:{array:new Float32Array(n)}},computeVertexNormals(){}}}))
  let paar=null
  const m={seiten,gewebe:{index:new Uint32Array(192)},feinkontakt(x){paar=[...x]}}
  for(const [t,i] of [[0,0],[.09375,1],[2,32],[2.25,32],[2.5,32],[2.55,32],[2.57,33],[4.5,63]]){
    paar=null
    s.stellen(t,{mesh},m)
    assert.deepEqual(paar,[0,i*3])
    if(t===0||t===2||t===4.5)assert.equal(mesh.geometry.attributes.position.array[0],0)
  }
  paar=null
  s.stellen(.29,{mesh},null)
  assert.equal(paar,null)
  assert.throws(()=>s.stellen(0,{mesh},{...m,gewebe:{index:[]}}),/Kontaktmodell/)
  assert.throws(()=>spurLesen(bytes.slice(0,-1).buffer,'paar'))
  for(const [offset,v] of [[-10,3],[-3,192],[-3,4]]){
    const fremd=bytes.slice()
    fremd[bytes.length+offset]=v
    assert.throws(()=>spurLesen(fremd.buffer,'paar'),/Kontaktbereich|Flächenindex/)
  }
  const falsch=Buffer.from(Buffer.from(bytes).toString('latin1').replace('"version":2','"version":7'),'latin1')
  assert.throws(()=>spurLesen(Uint8Array.from(falsch).buffer,'paar'))
}
console.log('Gewebespuren · Stützstellen, Haltephase, Kontaktpaare und fehlerhafte Daten geprüft.')

// In Fassung 3 besitzt jede Zeitspanne zusätzlich eine sortierte Liste
// veränderlicher Knochenkontakte. Der Sehnenmodus liest nur seinen Teil.
{
  const kopf={id:'abstand',dauer:4.5,zugEnde:2,halteEnde:2.5,groessen:[6,15,15],flaechen:192}
  const a=Array.from({length:64},()=>new Float32Array(36))
  function daten(liste){
    const f=schreiben(kopf,a,.000072,.000081,()=>({paare:a.map(()=>[0,3]),auflagen:a.map(()=>liste)}))
    return Uint8Array.from(gunzipSync(f)).buffer
  }
  const b=daten([0,2,9]),s=spurLesen(b,'abstand',{})
  assert.equal(s.kopf.version,3)
  const [mesh,...seiten]=kopf.groessen.map(n=>({geometry:{attributes:{position:{array:new Float32Array(n)}},computeVertexNormals(){}}}))
  s.stellen(.04,{mesh},null)
  s.stellen(3.2,{mesh},{seiten,gewebe:{index:new Uint32Array(192)},feinkontakt(x){assert.deepEqual([...x],[0,3])}})
  assert.throws(()=>spurLesen(b,'abstand').stellen(1,{mesh},null),/Knochen/)
  for(const reihe of [[1,1],[9,0],[12]])assert.throws(()=>spurLesen(daten(reihe),'abstand'))
  assert.throws(()=>spurLesen(b.slice(0,-1),'abstand'))
}
console.log('Bewegliche Knochenkontakte und getrennter Sehnenmodus geprüft.')

// Viertes Format. Zu jedem Materialpunkt wird nur die Nummer des
// jeweils anderen Muskels kodiert. Kandidaten sind streng aufsteigend.
{
  const kopf={id:'lagen',dauer:4.5,zugEnde:2,halteEnde:2.5,groessen:[6,15,15],flaechen:192,muskeln:2}
  const a=Array.from({length:64},()=>new Float32Array(36))
  function daten(liste){
    const f=schreiben(kopf,a,.000072,.000081,()=>({
      paare:a.map(()=>[0,3]),auflagen:a.map(()=>[1,3]),nachbarn:a.map(()=>liste)
    }))
    return Uint8Array.from(gunzipSync(f)).buffer
  }
  const b=daten([0,2,9]),s=spurLesen(b,'lagen',{})
  assert.equal(s.kopf.version,4)
  assert.equal(s.kopf.muskeln,2)
  assert.throws(()=>spurLesen(b.slice(0,-1),'lagen'))
  assert.throws(()=>spurLesen(daten([4,3]),'lagen'),/Muskelpaarung/)
  assert.throws(()=>spurLesen(daten([4,4]),'lagen'),/Muskelpaarung/)
  const neu=b.slice(0)
  new DataView(neu).setUint32(neu.byteLength-4,10,true)
  assert.throws(()=>spurLesen(neu,'lagen'),/Muskelpaarung/)
}

// Vergleich mit dem allgemeinen Dreieckstest. Verschieben, Drehen
// und Durchstoßen aktualisieren die Suchgrenzen ohne einen Neubau.
{
  const quader=new BoxGeometry(.02,.02,.02)
  const probe=netzprobe(quader)
  const test=p=>probe.eindringen({punkte:p.toArray(),von:0,bis:3})
  const p=new Vector3(.003,-.002,.001)
  assert(Math.abs(test(p)-.007)<1e-8)
  for(const z of [.01,.013])assert.equal(test(new Vector3(0,0,z)),0)
  for(let i=1;i<=12;i++){
    quader.rotateX(.21).rotateY(-.3).translate(.02,-.01,.003)
    p.applyAxisAngle(new Vector3(1,0,0),.21).applyAxisAngle(new Vector3(0,1,0),-.3)
    p.add(new Vector3(.02,-.01,.003))
    probe.update()
    assert(Math.abs(test(p)-.007)<1e-7)
    assert.equal(test(new Vector3()),0)
    probe.selbst(()=>assert.fail('Unverformter Quader mit Selbstschnitt'))
  }
  const beide=new BufferGeometry()
  const ort=new Float32BufferAttribute([-1,-1,0, 1,-1,0, 0,1,0, 0,0,-1, 0,-.5,1, 0,.5,1],3)
  beide.setAttribute('position',ort)
  beide.setIndex([0,1,2,3,4,5])
  const a=netzprobe(beide),b=new Netz(new Mesh(beide))
  for(const z of [-1,0,1,-1]){
    ort.setZ(3,z)
    a.update();b.update()
    const schnitte=n=>{let k=0;n.selbst(()=>{k++});return k}
    assert.equal(schnitte(a),z<0?1:0)
    assert.equal(schnitte(a),schnitte(b))
  }
}
console.log('Dichte Gewebeprüfung · Abstände, Randkontakt, Richtungswechsel und Selbstschnitt geprüft.')

// Eine enge Falte allein ist noch kein Durchtritt. Erst die dritte
// Fläche schneidet die erste. Nach dem Lösen darf kein Paar bleiben.
{
  const index=Uint32Array.from([0,1,2, 1,0,3, 3,4,5])
  const pruefen=faltenprobe({index,anzahl:6})
  const x=Float32Array.from([-1,0,0, 1,0,0, 0,2,0, 0,1,.1, -.4,.5,.5, .4,.5,.5])
  const ruhe=x.slice()
  assert.equal(pruefen(x),undefined)
  x[14]=x[17]=-.5
  const druck=x.slice()
  assert.deepEqual([...pruefen(x)],[0,6])
  assert.deepEqual(x,druck)
  x.set(ruhe)
  assert.equal(pruefen(x),undefined)
}
console.log('Zwischenbild · reine Falte, Durchtritt und Ablösen geprüft.')

// Eine bekannte Paarung kann am Knochen erneut in Kontakt kommen,
// obwohl keine stark zurückgebogene gemeinsame Kante vorhanden ist.
{
  const index=Uint32Array.from([0,1,2,3,4,5,6,7,8,9,10,11])
  const plan=Uint32Array.from([0,3,6,9])
  const pruefen=faltenprobe({index,anzahl:12})
  const x=Float32Array.from([
    -1,0,0, 1,0,0, 0,1,0, 0,0,-1, 0,.5,1, 0,1,1,
    2,1,0, 3,1,0, 2,2,0, 3,2,0, 4,2,0, 4,1,0])
  assert.equal(pruefen(x),undefined)
  assert.deepEqual([...pruefen(x,plan)],[0,3])
  x[11]=0
  assert.equal(pruefen(x,plan),undefined)
  // Nur eine Ecke liegt unter der Ebene. Beide beteiligten Dreiecke
  // gemeinsam anheben. Ein räumlich getrenntes Paar bleibt unbewegt.
  x[1]=-.0002
  const vorher=x.slice()
  const wand={loesen(a,b,c,rand,out){
    if(b>=rand)return false
    out.set(a,rand,c)
    return true
  }}
  auflegen(x,index,plan,wand)
  assert(x[1]>=0)
  for(let i=0;i<18;i++)assert(Math.abs(x[i]-vorher[i]-(i%3===1?.000234:0))<1e-7)
  assert.deepEqual(x.slice(18),vorher.slice(18))
  const lage=x.slice()
  auflegen(x,index,plan,wand)
  assert.deepEqual(x,lage)
}
console.log('Kontakt nach der Knochenauflage und gemeinsames Gleiten benachbarter Dreiecke geprüft.')

// Zwei Würfel mit je einem eindringenden Eckpunkt. Beide Flächen
// müssen nachgeben. Nach dem Lösen dürfen die alten Kandidaten
// selbst bei identischer x- oder y-Lage keine Anziehung erzeugen.
{
  const dreiecke=[0,2,1,1,2,3,4,5,6,5,7,6,0,1,4,1,5,4,2,6,3,3,6,7,0,4,2,4,6,2,1,3,5,3,7,5]
  const index=Uint32Array.from([...dreiecke,...dreiecke.map(i=>i+8)])
  const teile=[0,1].map(i=>({von:8*i,bis:8*i+8,erster:36*i,ende:36*i+36}))
  const koerper=zwischenkontakt({teile,index,anzahl:16},true)
  const wuerfel=d=>Float32Array.from({length:48},(_,k)=>{
    const nr=Math.floor(k/3)
    return ((nr>>(k%3))&1)*.02+(nr>=8?d:0)
  })
  const x=wuerfel(.018),vor=x.slice()
  // Ein Punkt im eigenen Körper zählt nicht als Fremdkontakt.
  // Beim Versetzen der zweiten Hülle muss die Probe darauf reagieren.
  const test=(i,d)=>({x:d,y:d,z:d,i,druck:0})
  const werte=[test(0,.01),test(24,.01),test(0,.022),test(0,.0184)]
  koerper.hindernisse(x,werte)
  for(const [j,w] of [0,9.35**2,3.35**2,0].entries())
    assert(Math.abs(werte[j].druck-w)<.0001)
  assert.deepEqual(x,vor)
  const weiter=test(0,.022)
  koerper.hindernisse(wuerfel(.03),[weiter])
  assert.equal(weiter.druck,0)
  const paare=new Set()
  koerper.erfassen(x,paare)
  assert.deepEqual([...paare].sort((a,b)=>a-b),[8,23])
  const plan=Uint32Array.from(paare).sort()
  const fest={loesen:()=>false},aussen={druck:()=>0}
  koerper.trennen(x,1,fest,aussen,plan)
  for(const i of [21,24]){
    assert(Math.hypot(...x.slice(i,i+3).map((w,j)=>w-vor[i+j]))>.00025)
  }
  assert.deepEqual(x.slice(0,3),vor.slice(0,3))
  // Eine tiefere Berührung verteilt den Gegendruck auf mehr als die
  // eine nächstgelegene Ecke. Beide Volumen bleiben in Kontakt.
  const tief=wuerfel(.014),basis=tief.slice()
  koerper.trennen(tief,1,fest,aussen,[8])
  const delta=i=>Math.hypot(...tief.slice(i,i+3).map((w,j)=>w-basis[i+j]))
  assert([0,3,6,9,12,15,18,21].filter(j=>delta(j)>.0005).length>=3)
  assert(delta(24)>.001&&delta(24)<.0035)
  // Vier Punkte eines schmalen Quaders drücken gleichzeitig 6 mm
  // in die Mitte derselben Fläche. Früher haben sich die Gegenwege
  // an zwei Ecken auf über 5 mm addiert. Beide Partner sollen weichen.
  const feld=wuerfel(0)
  for(let i=8;i<16;i++){
    feld.set([.010+(i&1)*.002,.010+(i&2)*.001,i<12?.014:.026],3*i)
  }
  const vorher=feld.slice()
  const einruecken=()=>{
    koerper.trennen(feld,1,fest,aussen,[8,9,10,11])
    const weg=i=>feld[3*i+2]-vorher[3*i+2]
    for(const i of [5,6])assert(weg(i)<-.002&&weg(i)>-.0038)
    for(const i of [8,9,10,11])assert(weg(i)>.0014&&weg(i)<.003)
    // Der Mittelpunkt der Diagonalen und die erste Ecke liegen
    // danach noch aneinander. Kein Abstoßen über die Kontaktstelle.
    const rest=(feld[17]+feld[20])*.5-feld[26]
    assert(rest>=0&&rest<.001)
  }
  einruecken()
  const ergebnis=feld.slice()
  feld.set(vorher)
  einruecken()
  assert.deepEqual(feld,ergebnis)
  // Zwei benachbarte Punkte liegen auf verschiedenen Seiten der
  // Mittelebene. Die nächstgelegenen Austritte weisen entgegengesetzt.
  // Nur die Differenz der Kontaktwege an ihre Umgebung weitergeben.
  // Die symmetrische Belastung entlang z verschiebt den Schwerpunkt
  // keines Quaders in dieser Richtung. Seitlich weichen Punkte entlang
  // der nach dem ersten Schritt bereits geneigten Flächen aus.
  const steg=wuerfel(0)
  for(let i=0;i<8;i++){
    steg[3*i+2]*=.5
    steg.set([.009+(i&1)*.002,.009+(i&2)*.001,i<4?.004:.006],3*(i+8))
  }
  const ruhe=steg.slice()
  koerper.trennen(steg,1,fest,aussen,[8,12])
  assert(steg[26]<.003&&steg[38]>.007)
  assert(steg[38]-steg[26]<.0045)
  assert(steg[29]<ruhe[29]&&steg[41]>ruhe[41])
  for(const start of [0,24]){
    let d=0
    for(let j=start+2;j<start+24;j+=3)d+=steg[j]-ruhe[j]
    assert(Math.abs(d)<1e-7)
  }
  steg.set(ruhe)
  koerper.trennen(steg,1,fest,aussen,[])
  assert.deepEqual(steg,ruhe)
  console.log('Gegensätzliche Kontaktwege und Weitergabe an benachbarte Fasern geprüft.')
  const frei=wuerfel(.020)
  koerper.trennen(frei,1,fest,aussen,plan)
  assert.deepEqual(frei,wuerfel(.020))
  paare.clear()
  koerper.erfassen(frei,paare)
  assert.equal(paare.size,0)
}
console.log('Wechselseitige Verdrängung, gleichzeitiger Druck, Ablösen und Kontaktlisten geprüft.')

// Begegnung im Rückweg eines beim Zug beobachteten Flächenpaars.
// Auch große Indizes, leere Haltephasen und vertauschte Reihenfolgen.
{
  const alle=flaechenplan([[622863,623151,0,9],[],[9,0,622860,623154],[623151,622863],[3,3]])
  assert.deepEqual([...alle],[622863,623151,0,9,622860,623154])
  assert.equal(flaechenplan([[],[]]).length,0)
}
console.log('Gemeinsamer Kontaktplan für Zug und Rückweg geprüft.')

// Nach einer Unterbrechung müssen fertige Intervalle dieselben Mengen
// in derselben Reihenfolge liefern. Neue Geometrie, geänderte Zeiten und
// benachbarte Intervalle dürfen niemals den alten Plan übernehmen.
{
  assert.equal(kontaktspeicher(''),undefined)
  const tmp=mkdtempDisposableSync(join(tmpdir(),'kontakt-'))
  try{
    const kopf={id:'probe',hash:'a',dauer:4.8}
    const feld=new Int16Array([0,5,8,2,11])
    const plan=(daten=kopf)=>kontaktspeicher(tmp.path)(daten,[feld])
    const laden=()=>assert.fail('Erwarteter Kontaktabschnitt fehlt')
    const original=()=>[new Set([15,4,0]),new Set(),new Set([19,3])]
    const neu=i=>[new Set([i])]
    assert.deepEqual(plan()(14,original),original())
    assert.deepEqual(plan()(14,laden).map(s=>[...s]),[[15,4,0],[],[19,3]])
    assert.deepEqual(plan()(15,neu),neu(15))
    for(const daten of [{...kopf,dauer:5},{...kopf,hash:'b'}])
      assert.deepEqual(plan(daten)(14,neu),neu(14))
    feld[3]++
    assert.deepEqual(plan()(14,neu),neu(14))
    feld[3]--
    assert.deepEqual(plan()(14,laden),original())
  }finally{tmp.remove()}
}
console.log('Wiederaufnahme der Kontaktrechnung und geänderte Eingaben geprüft.')

// Verschieben eines starren Tetraeders darf die Kanten nicht verändern.
// Eine örtliche Deformation muss auch nach der Rückkehr zur Ausgangsform
// erkennbar bleiben. Die Gegenprobe gilt für beide Körperseiten.
{
  const index=Uint32Array.from([0,2,1,0,1,3,0,3,2,1,2,3])
  const teile=[{id:1,von:0,bis:4,erster:0,ende:index.length}]
  const objekt=array=>({geometry:{attributes:{position:{array}},index:{array:index}}})
  const tetra=s=>Float32Array.from([0,0,0,s*.05,0,0,0,.05,0,0,0,.05])
  const links=tetra(1),rechts=tetra(-1),zug=tetra(1)
  const rumpf={gewebe:{teile,index},seiten:[objekt(links),objekt(rechts)]}
  const sehnen={mesh:objekt(zug),tabelle:new Map([[0,{anfang:0,n:4,id:'Sehne'}]])}
  assert.throws(()=>zeitnetz(rumpf,sehnen,2),/Unbekannte Muskelteilform/)
  const lauf=zeitnetz(rumpf,sehnen,1)
  for(let i=0;i<9;i++){
    for(let k=0;k<12;k+=3)links[k]+=.001
    lauf.pruefen(i/120)
  }
  pruefeZeitnetz(lauf.ergebnis())
  assert(lauf.ergebnis().muskel8.mm<.0001)
  assert(lauf.ergebnis().detail.L.mitte.mm<.0001)
  rechts[3]-=.022
  zug[3]+=.015
  lauf.pruefen(9/120)
  rechts.set(tetra(-1))
  zug.set(tetra(1))
  lauf.pruefen(10/120)
  const r=lauf.ergebnis()
  assert.equal(r.muskel.seite,'R')
  assert(Math.abs(r.muskel.mm-22)<.0001)
  assert(Math.abs(r.sehne8.mm-15)<.0001)
  assert.deepEqual(r.detail.R.kante,r.muskel)
  assert(Math.abs(r.detail.R.mitte.mm-22)<.0001)
  assert.equal(r.detail.R.mitte.punkt,1)
  assert.equal(r.detail.R.mitte.t,9/120)
  assert(Math.abs(r.detail.R.volumen.startMl-125/6)<.0001)
  assert(Math.abs(r.detail.R.volumen.maxMl-30)<.0001)
  // Auch eine abrupte Verschiebung des ganzen Teilnetzes bei
  // gleichbleibenden Kantenlängen muss im Detailbericht auffallen.
  const sprunghaft=zeitnetz(rumpf,sehnen,1)
  for(let i=0;i<9;i++){
    links.set(tetra(1))
    if(i===3)for(let k=0;k<12;k+=3)links[k]+=.009
    sprunghaft.pruefen(i/120)
  }
  const sprungrapport=sprunghaft.ergebnis()
  assert(sprungrapport.muskel.mm<.0001)
  assert(Math.abs(sprungrapport.detail.L.mitte.mm-9)<.0001)
  assert.equal(sprungrapport.detail.L.mitte.t,3/120)
  assert.equal(sprungrapport.detail.R.mitte.mm,0)
  assert.throws(()=>pruefeZeitnetz(r),/Längenänderung/)
}
console.log('Starre Verschiebung und örtliche Gewebesprünge geprüft.')

// Dieselbe Stelle auf einer mitbewegten Platte. Ein Keil von 5,6 mm
// wechselt in nur einer Stützstelle hinter die Platte. Beide einzelnen
// Positionen sind frei, der gerade Weg dazwischen geht durch die Platte.
// Auf der Gegenseite dagegen ist alles nur starr verschoben.
{
  const kopf={zugEnde:2,halteEnde:2.5,dauer:5,groessen:[3,12,12]}
  const material={anzahl:4,teile:[{id:1,von:0,bis:4,gebiet:'oberarm'}],
    index:[0,1,2,0,2,3,0,3,1,1,3,2]}
  const reihe=()=>Array.from({length:64},(_,i)=>{
    const x=.14*Math.cos(i*Math.PI/32),y=.11*Math.sin(i*Math.PI/32)
    const lage=[x,y,.0028,x+.003,y,.003,x,y+.002,.003,x-.003,y-.002,.003]
    return new Float32Array([0,0,.001,...lage,...lage])
  })
  let probe=0
  const stellen=()=>({
    fest:{
      druck(x,y,z,abstand,n){
        probe++
        n.set(0,0,z<0?-1:1)
        return Math.max(0,.001+abstand-Math.abs(z))
      },
      loesen(x,y,z,abstand,n){
        if(Math.abs(z)>=.001+abstand)return false
        n.set(x,y,Math.sign(z||1)*(.001+abstand))
        return true
      }
    },
    aussen:{druck:()=>0}
  })
  const roh=reihe(),verlauf=reihe()
  assert.equal(gleitwege(verlauf,kopf,material,stellen).anzahl,0)
  assert.deepEqual(verlauf,roh)
  for(const sprung of [0,32,63]){
    const a=reihe()
    a[sprung][5]=-.0028
    const messung=gleitwege(a,kopf,material,stellen)
    assert(messung.anzahlPunkte>0&&messung.maximum>.004)
    for(const [i,p] of a.entries()){
      assert(p[5]>.001)
      assert.deepEqual(p.subarray(15),roh[i].subarray(15))
      assert.deepEqual(p.subarray(0,3),roh[i].subarray(0,3))
    }
  }
  assert(probe>0)
}
console.log('Durchgehende Gleitbahn am Umkehrpunkt und an der Schleifennaht geprüft.')
