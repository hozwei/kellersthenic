import {AnimationMixer,BoxGeometry,BufferGeometry,Mesh,Vector3} from 'three'
import assert from 'node:assert/strict'
import {Netz} from './kollision.mjs'
import {ringe} from './innentest.mjs'
import {bewegungen,posen,studien} from './posen.mjs'
import {flaechenabstand,rastbolzenprobe} from './abstand.mjs'
import {verbindung,anschluesse,abgleichen} from './verbindungen.mjs'

// Zwischen zwei Reglerstellungen kann eine Beugeachse springen, obwohl
// die Einzellagen, Knochenlängen und der Schleifenübergang stimmen.
// Deshalb jede Gelenkbahn im Zeitverlauf des 5-s-Exports prüfen.
// Die Tempogrenzen beziehen sich nur auf diese Bewegungsstudien.
// Ohne namen alle Bewegungen. Posenfäden prüfen je einen Teil davon.
export function pruefeGelenkbahnen(haut,form,id,namen=bewegungen){
  const knochen=haut.skeleton.bones,fps=120
  const vorher=knochen.map(b=>b.quaternion.clone())
  const start=knochen.map(()=>new Vector3()),p=new Vector3()
  let schritte=0,spitze=0,amAnfang=0
  for(const name of namen){
    const {umlauf}=posen[name]
    const n=(umlauf?5:2)*fps
    for(const s of studien.includes(name)?[1,-1]:[1]){
      const wo=id+' · '+name+' '+s
      form.achsenStellen(name,0,s)
      knochen.forEach((b,j)=>{
        b.getWorldPosition(start[j])
        vorher[j].copy(b.quaternion)
      })
      // Schon ein verschwindend kleiner Weg darf die Kette nicht
      // vom tatsächlichen Stand zurück in die Bindeform setzen.
      form.achsenStellen(name,1e-8,s)
      for(const [j,b] of knochen.entries()){
        const mm=b.getWorldPosition(p).distanceTo(start[j])*1000
        amAnfang=Math.max(amAnfang,mm)
        assert(mm<.01&&b.quaternion.angleTo(vorher[j])<.0001,wo+' · Startsprung '+b.name+' '+mm+' mm')
      }
      for(let i=1;i<=n;i++){
        const u=i/n,weg=umlauf?u:u*u*(3-2*u)
        const lage=form.achsenStellen(name,weg,s)
        assert((lage.fehler??0)<.0005,wo+' · Ziel verfehlt bei '+weg)
        for(const [j,b] of knochen.entries()){
          const tempo=vorher[j].angleTo(b.quaternion)*180/Math.PI*fps
          spitze=Math.max(spitze,tempo)
          const grenze=name==='ausfall'?225:['links','rechts'].includes(name)?24:360
          assert(tempo<grenze,wo+' · '+b.name+' bei '+i/fps+' s · '+tempo+' Grad/s')
          vorher[j].copy(b.quaternion)
        }
        schritte++
      }
    }
  }
  form.achsenStellen('stand')
  return {schritte,startversatzMm:amAnfang,gradProSekunde:spitze}
}

// Die letzte Probe wird explizit gesetzt, damit der Mixer nicht auf
// den Schleifenanfang zurückspringt. Auch versetzte Schlüssel mitzählen.
export function zeitpunkte(clip){
  assert(Number.isFinite(clip.duration)&&clip.duration>0)
  const keys=new Set([0,clip.duration])
  for(const spur of clip.tracks){
    assert(spur.validate()&&spur.values.every(Number.isFinite),spur.name)
    for(const t of spur.times){
      assert(Number.isFinite(t)&&t>=0&&t<=clip.duration)
      keys.add(t)
    }
  }
  const zeiten=[0]
  for(const bis of [...keys].sort((a,b)=>a-b).slice(1)){
    const von=zeiten.at(-1),n=Math.max(2,Math.ceil((bis-von)*60-.0001))
    for(let i=1;i<n;i++)zeiten.push(von+(bis-von)*i/n)
    zeiten.push(bis)
  }
  return zeiten
}
function teil(m){
  for(let o=m;o;o=o.parent)if(/^(Schuh[LR]|Kopfdetails)$/.test(o.name))return o.name
}
function anschluss(haut,zubehoer){
  const name=teil(zubehoer.mesh)
  if(!name||!haut.mesh.isSkinnedMesh)return false
  const {skeleton,geometry}=haut.mesh
  const knochen=i=>skeleton.bones[geometry.attributes.skinIndex.getX(i)].name
  const passend=name==='Kopfdetails'?/^(neck|head)/:new RegExp('^(foot|lowerleg).*_'+name.slice(-1)+'$')
  // Nur der eigene Fuß im Schuh bzw. der Halsansatz im Kopf.
  let lokal=false
  const fremd=haut.kontakte(zubehoer,t=>{
    lokal=true
    return t.ids.some(i=>!passend.test(knochen(i)))
  })
  return lokal&&!fremd
}
function beschreibe(m){
  const pfad=[]
  for(let o=m;o;o=o.parent)if(o.name)pfad.unshift(o.name)
  return pfad.join('/')+' ['+(m.userData.bauteil||'Figur')+']'
}
// Referenzfiguren stehen bei den übrigen Geräten mit horizontalem Abstand
// neben dem Hüllquader. Bei einem Standpunkt in der Anlage direkt prüfen.
export function pruefeStandpunkt(anlage,figur,id){
  const ort=anlage.getObjectByName('Standpunkt').getWorldPosition(new Vector3())
  figur.position.copy(ort)
  figur.updateMatrixWorld(true)
  const teile=[]
  anlage.traverse(m=>{if(m.isMesh)teile.push(new Netz(m))})
  figur.traverse(m=>{
    if(!m.isMesh)return
    const a=new Netz(m)
    for(const b of teile)assert(!a.schneidet(b),id+' · Vergleichsfigur trifft '+beschreibe(b.mesh))
  })
}
// Zwei Nachbardreiecke können fast Rücken an Rücken stehen, ohne
// einander zu durchstoßen. Ein solcher Umschlag kehrt die Druckrichtung
// der Haut um. An UV-Nähten zunächst die Materialpunkte der Ausgangsform
// bis auf 1 µm zusammenfassen. Für die Orientierung dann ausschließlich
// die tatsächlich animierten Weltkoordinaten verwenden.
export function drehsinnprobe(netz){
  const {attributes:{position:p},index}=netz.mesh.geometry
  const stellen=new Map()
  const ecke=Uint32Array.from({length:p.count},(_,i)=>{
    const key=[p.getX(i),p.getY(i),p.getZ(i)].map(x=>Math.round(x*1e6)).join('/')
    if(!stellen.has(key))stellen.set(key,3*stellen.size)
    return stellen.get(key)
  })
  const ix=index?.array??Uint32Array.from({length:p.count},(_,i)=>i)
  const flaeche=new Float64Array(ix.length)
  const summe=new Float64Array(3*stellen.size)
  const naht=Uint32Array.from(ix,i=>ecke[i])
  const q=netz.punkte
  return fehler=>{
    summe.fill(0)
    for(let i=0;i<ix.length;i+=3){
      const a=q[ix[i]],b=q[ix[i+1]],c=q[ix[i+2]]
      const u=b.x-a.x,v=b.y-a.y,w=b.z-a.z
      const d=c.x-a.x,e=c.y-a.y,f=c.z-a.z
      const x=v*f-w*e,y=w*d-u*f,z=u*e-v*d
      flaeche[i]=x;flaeche[i+1]=y;flaeche[i+2]=z
      for(let j=i;j<i+3;j++){
        const s=naht[j]
        summe[s]+=x;summe[s+1]+=y;summe[s+2]+=z
      }
    }
    for(let i=0;i<ix.length;i+=3){
      const x=flaeche[i],y=flaeche[i+1],z=flaeche[i+2]
      const a=naht[i],b=naht[i+1],c=naht[i+2]
      // Eigene Fläche an allen drei Ecken herausrechnen. Dadurch
      // beeinflusst ein großes Dreieck seinen Vergleichswert nicht.
      const u=summe[a]+summe[b]+summe[c]-3*x
      const v=summe[a+1]+summe[b+1]+summe[c+1]-3*y
      const w=summe[a+2]+summe[b+2]+summe[c+2]-3*z
      const skalar=x*u+y*v+z*w
      if(skalar>=0)continue
      const norm=x*x+y*y+z*z,nachbarn=u*u+v*v+w*w
      if(nachbarn>1e-24&&skalar*skalar>.94*.94*norm*nachbarn)
        fehler('Haut umgeklappt · Dreieck '+i/3+' · '+(Math.sqrt(norm)*5e5).toFixed(3)+' mm²')
    }
  }
}

export function pruefeGeometrie(scene,clips,id,uebung,montage=anschluesse,haltungen=null){
  const mx=new AnimationMixer(scene)
  const aktionen=clips.map(c=>{
    const a=mx.clipAction(c).play()
    a.paused=true
    return a
  })
  let schritte=0
  const netze=[]
  scene.traverse(m=>{
    if(!m.isMesh)return
    assert(!m.isInstancedMesh,id+' · Instanzen vor Prüfung auflösen')
    const n=new Netz(m)
    n.matrix=m.matrixWorld.clone()
    if(m.isSkinnedMesh&&m.name==='Koerper'){
      n.drehsinn=drehsinnprobe(n)
      n.schliessen=ringe(n)
      n.schliessen()
    }
    n.formbar=m.isSkinnedMesh||m.morphTargetInfluences?.length
    netze.push(n)
  })
  const bolzen=uebung?.familie==='latzug'?rastbolzenprobe(netze):null
  const probleme=new Set(),paare=new Set()
  const geraet=!uebung&&!['maennlich','weiblich'].includes(id)
  const walze=id==='backboard'&&scene.getObjectByName('Walze')
  const drehteile=new Set()
  if(walze)walze.traverse(m=>drehteile.add(m))
  function probe(zeiten){
    aktionen.forEach((a,i)=>a.time=zeiten[i])
    mx.update(0)
    scene.updateMatrixWorld(true)
    const fehler=text=>probleme.add(text+' bei '+zeiten.map(t=>typeof t==='number'?t.toFixed(5):t).join(' / '))
    const bewegt=[]
    for(const n of netze){
      const version=n.mesh.geometry.attributes.position.version
      n.neu=n.formbar||n.version!==version||!n.mesh.matrixWorld.equals(n.matrix)
      n.version=version
      if(n.neu){
        n.update()
        n.schliessen?.()
        n.matrix.copy(n.mesh.matrixWorld)
      }
      if(!schritte||n.neu)bewegt.push(n)
      if(!schritte||n.formbar||n.neu&&teil(n.mesh)==='Kopfdetails'){
        if(!Number.isFinite(n.box.x+n.box.X+n.box.y+n.box.Y+n.box.z+n.box.Z))fehler('Ungültige Koordinaten')
        n.drehsinn?.(fehler)
        n.selbst((a,b)=>{
          fehler('Selbstschnitt '+beschreibe(n.mesh)+' Dreiecke '+a.i+' und '+b.i)
          return true
        })
      }
      if(n.box.y<-.0001)fehler('Unter dem Boden '+beschreibe(n.mesh))
    }
    bolzen?.stellen(zeiten[0])
    for(const a of bewegt)for(const b of netze){
      if(a===b||((!schritte||b.neu)&&a.mesh.id<b.mesh.id))continue
      const aa=a.mesh,bb=b.mesh
      if(!a.ueberlappt(b))continue
      // Starre Bauteile einer gemeinsam gedrehten Walze ändern ihren
      // Abstand nicht. Gegen Wandhalterungen wird jeder Winkel geprüft.
      if(schritte&&walze&&drehteile.has(aa)&&drehteile.has(bb))continue
      const paar=verbindung(aa,bb)
      if((schritte||uebung)&&paar&&montage.has(paar))continue
      if(teil(aa)&&teil(aa)===teil(bb))continue
      if(!a.schneidet(b))continue
      if(geraet&&!schritte&&paar){paare.add(paar);continue}
      if(anschluss(a,b)||anschluss(b,a))continue
      fehler(beschreibe(aa)+' mit '+beschreibe(bb))
    }
    if(!schritte&&geraet)abgleichen(id,paare)
    schritte++
    if(probleme.size)throw Error(id+' · '+[...probleme].slice(0,12).join('\n'))
  }
  if(haltungen){
    for(const [pose,t] of haltungen)probe([pose,t])
  }else if(uebung){
    assert.equal(clips.length,1,id+' · genau ein kompletter Ablauf erforderlich')
    assert(Math.abs(clips[0].duration-uebung.dauer)<.0001,id+' · Dauer')
    const koerper=scene.getObjectByName('Koerper')
    assert(koerper?.isSkinnedMesh&&koerper.userData.hoehe_m===uebung.hoehe,id+' · falsche Figur')
    const knochen=new Set(koerper.skeleton.bones.map(b=>b.name))
    assert(clips[0].tracks.some(t=>knochen.has(t.name.split('.')[0])&&t.values.some((a,i)=>a!==t.values[i%t.getValueSize()])),id+' · Bewegung fehlt')
    for(const t of zeitpunkte(clips[0]))probe([t])
  }else if(id==='rudergeraet'){
    const regler=scene.getObjectByName('Luftregler')
    const stufen=regler.userData.stufen
    assert.equal(stufen.length,9)
    assert.equal(new Set(stufen).size,9)
    for(const winkel of stufen){
      assert(Number.isFinite(winkel))
      regler.rotation.z=winkel
      probe([])
    }
    regler.rotation.z=stufen[0]
  }else if(id==='bank'||id==='bank_aufsatz'){
    for(let stufe=0;stufe<=6;stufe++)for(let grad=0;grad<=65;grad++)probe([stufe,grad/65])
  }else if(id==='backboard'){
    // Die Wandmontage lässt Platz unter der rotierenden Walze.
    probe([])
    scene.position.y+=.25
    for(let grad=1;grad<360;grad++){
      walze.rotation.x=grad*Math.PI/180
      probe([])
    }
    scene.position.y-=.25
    walze.rotation.x=0
  }else probe([])
  mx.stopAllAction()
  scene.updateMatrixWorld(true)
  if(schritte>1)console.log(id+' · '+schritte+' Stellungen geprüft')
  return bolzen?.ergebnis
}
// Der Test erfasst auch einen Treffer ausschließlich zwischen zwei Schlüsseln.
const wuerfel=x=>{
  const m=new Mesh(new BoxGeometry(1,1,1))
  m.position.x=x
  m.updateMatrixWorld(true)
  return new Netz(m)
}
const mitte=wuerfel(0)
assert(Math.abs(flaechenabstand(mitte,wuerfel(1.007))-.007)<1e-10)
assert.equal(flaechenabstand(mitte,wuerfel(1)),0)
assert.equal(flaechenabstand(mitte,wuerfel(.999)),0)
// Zwei sich in der Projektion kreuzende Kanten. Keine der sechs
// Dreiecksecken realisiert den kleinsten Abstand.
const dreieck=punkte=>new Netz(new Mesh(new BufferGeometry().setFromPoints(punkte)))
const quer=dreieck([new Vector3(-1,0,0),new Vector3(1,0,0),new Vector3(0,0,-1)])
const hoch=z=>dreieck([new Vector3(0,-1,z),new Vector3(0,1,z),new Vector3(0,0,1)])
assert(Math.abs(flaechenabstand(quer,hoch(.008))-.008)<1e-8)
assert.equal(flaechenabstand(quer,hoch(.008),.005),.005)
assert.equal(flaechenabstand(quer,hoch(-.006)),0)
assert(!mitte.schneidet(wuerfel(1)))
assert(mitte.schneidet(wuerfel(.999)))
assert(mitte.schneidet(wuerfel(0)))

// Dieselben Materialpunkte an der Diagonale, aber getrennte UV-Inseln.
// Eine Umkehr wird bereits erkannt, bevor die Flächen sich schneiden.
{
  const a=()=>new Vector3(0,0,0),b=()=>new Vector3(1,0,0),c=()=>new Vector3(0,1,0)
  const flaeche=dreieck([a(),b(),c(),c(),b(),new Vector3(1,1,0)])
  const testen=drehsinnprobe(flaeche)
  testen(meldung=>assert.fail(meldung))
  flaeche.punkte[5].set(.1,.1,.02)
  const fehler=[]
  testen(meldung=>fehler.push(meldung))
  assert.equal(fehler.length,2)
}

assert(zeitpunkte({tracks:[],duration:.01}).some(t=>mitte.schneidet(wuerfel(-2+400*t))))
