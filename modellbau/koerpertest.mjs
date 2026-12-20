import assert from 'node:assert/strict'
import {MathUtils,Quaternion,Vector3} from 'three'
import {bewegungsapparat} from './achsen.mjs'
import {armumfang,gliedmassen} from './querschnitt.mjs'
import {volumenprobe} from './volumentest.mjs'

// Querschnitt absolut, im zeitlichen Verlauf und im Vergleich zur
// nächsten Scheibe. Die Position nahe der Hüfte wird beim Ausfallschritt
// schräg durch das verschobene Gewebe geschnitten. Den Materialverlust
// prüfen wir unabhängig davon mit der geschlossenen Volumenmessung.
const grenzen={
  Wade:{breite:.046,hoehe:.066,flaeche:.00264,min:.825,max:1.15,versatz:.043},
  Oberschenkel:{breite:.107,hoehe:.112,flaeche:.0107,min:.68,max:1.21,versatz:.047},
  Oberarm:{breite:.071,hoehe:.065,flaeche:.00405,min:.78,max:1.29,versatz:.023}
}
function konturen(werte,anfang,k,wo){
  for(const [name,liste] of Object.entries(werte)){
    const g=grenzen[name]
    for(const [i,z] of liste.entries()){
      const ort=wo+' · '+name+' · '+Math.round(1000*z.t)+' mm'
      assert(z.luecke<.00003&&z.umfang>0,ort+' · offener Querschnitt')
      assert(z.breite>g.breite*k&&z.hoehe>g.hoehe*k&&z.flaeche>g.flaeche*k*k,ort+' · Einschnürung')
      assert(z.versatz<g.versatz*k,ort+' · versetzte Achse')
      const anteil=z.flaeche/anfang[name][i].flaeche
      assert(anteil>g.min&&anteil<g.max,ort+' · Flächenverhältnis '+anteil)
      if(!i)continue
      const sprung=z.flaeche/liste[i-1].flaeche
      assert(sprung>.79&&sprung<1.22,ort+' · Flächensprung '+sprung)
    }
  }
}

// Die Grenzen sind Regressionswerte für diese beiden Körper und ihre
// Auflösung. Keine Grenzwerte für einzelne Menschen oder Beweglichkeit.
export function konturprobe(haut,id,bericht={}){
  const unterarmwerte=bericht.unterarmFlaechenverhaeltnis={min:1,max:1}
  const lesen=bewegungsapparat(haut)
  const volumen=volumenprobe(haut),beginn=new Map()
  const abschnitte={L:gliedmassen(haut,'L'),R:gliedmassen(haut,'R')}
  const messung={L:armumfang(haut,'L'),R:armumfang(haut,'R')}
  const start=new Map(),achse=new Map(),ruhe=lesen(true)
  return (pose,t,richtung=1)=>{
    const d=lesen(),k=d.k
    const key=pose+'/'+richtung
    const wo=id+' · '+key+' · '+t
    achse.set(key,gelenke(d,ruhe,wo,achse.get(key),pose==='latzug'))
    bericht.volumenMaxProzent=volumen(wo)
    for(const teil of d.seiten){
      const {arm,s,seite}=teil
      const stuetz=pose==='vierfuss'||pose==='schere'&&s===richtung
      const {unterarm,handwurzel,kontakt}=messung[seite](arm,k,stuetz)
      const schluessel=pose+'/'+richtung+'/'+seite
      const wo=id+' · '+schluessel+' · '+t
      const z=abschnitte[seite](teil)
      if(!beginn.has(schluessel))beginn.set(schluessel,z)
      konturen(z,beginn.get(schluessel),k,wo)
      if(!start.has(schluessel))start.set(schluessel,unterarm)
      const anfang=start.get(schluessel)
      for(const [i,z] of unterarm.entries()){
        const mm=Math.round(z.t*1000)
        const ort=wo+' · '+mm+' mm vom Ellbogen'
        assert(z.luecke<.00003&&z.umfang>.093*k,ort+' · offener Querschnitt')
        assert(z.breite>.042*k&&z.hoehe>.030*k&&z.flaeche>.00120*k*k,ort+' · Einschnürung')
        const anteil=z.flaeche/anfang[i].flaeche
        assert(anteil>.86&&anteil<1.16,ort+' · Flächenverhältnis '+anteil)
        unterarmwerte.min=Math.min(unterarmwerte.min,anteil)
        unterarmwerte.max=Math.max(unterarmwerte.max,anteil)
        assert(z.versatz<(pose==='stand'?.008:.0068)*k,ort+' · versetzte Unterarmachse')
        if(!i)continue
        const sprung=z.flaeche/unterarm[i-1].flaeche
        assert(sprung>.73&&sprung<(stuetz?1.25:1.13),ort+' · Flächensprung '+sprung)
      }
      if(!stuetz)continue
      // Glatter, hinreichend gefüllter Handrücken auch im Knick.
      // Die Ferse des Handballens hat Raum zum Abrollen.
      for(const [i,z] of handwurzel.entries()){
        const ort=wo+' · Handwurzel '+Math.round(z.t*1000)+' mm'
        assert(z.luecke<.00003&&z.hoehe>.046*k&&z.breite>.050*k,ort+' · Umfang')
        assert(z.innen>.027*k&&Number.isFinite(z.innen),ort+' · Kerbe auf dem Handrücken')
        if(i===8)assert(z.aussen<-.020*k&&Number.isFinite(z.aussen),ort+' · abgeflachter Handballen')
        if(i===0)continue
        const delta=z.innen-handwurzel[i-1].innen
        assert(Math.abs(delta)<.0054*k,ort+' · Kontursprung')
        if(i>1)assert(Math.abs(delta-handwurzel[i-1].innen+handwurzel[i-2].innen)<.00275*k,
          ort+' · Knick')
      }
      for(const [teil,flaeche] of Object.entries(kontakt)){
        assert(flaeche>.00042*k*k,wo+' · Handauflage '+teil+' zu klein')
      }
    }
    return d
  }
}

// Längen und Winkel im Koordinatensystem des Körpers. Die Prüfung
// arbeitet auch in Seitenlage und im Stütz, unabhängig von der Kamera.
function gelenke(d,ruhe,wo,vorher,latzug){
  const grad=MathUtils.radToDeg
  const proj=n=>grad(Math.asin(MathUtils.clamp(n,-1,1)))
  const achsen=[]
  for(const [j,{arm:a,bein:b,s,seite}] of d.seiten.entries()){
    const ort=wo+' · '+seite
    const test=(wert,min,max,name)=>{
      assert(wert>=min&&wert<=max,ort+' · '+name+' '+wert)
    }
    const {arm:r,bein:u}=ruhe.seiten[j]
    for(const [x,y,ref,lage] of [
      ['S','E',r,a],['E','W',r,a],['ulna','uEnde',r,a],['kopf','ende',r,a],
      ['H','K',u,b],['K','F',u,b]
    ]){
      const diff=lage[x].distanceTo(lage[y])-ref[x].distanceTo(ref[y])
      test(Math.abs(diff),0,.000018,'Längenfehler '+x+'–'+y)
    }
    const daumen=a.handX.clone().applyQuaternion(new Quaternion().setFromUnitVectors(a.handY,a.ua))
    const flex=proj(a.handY.dot(a.ua.clone().cross(daumen))*s)
    const abw=proj(a.handY.dot(daumen))
    test(flex,latzug?-32:-82,latzug?33:70,'Handbeugung')
    test(abw,-29,29,'Seitabweichung des Handgelenks')
    test(grad(a.rotation)*s,-6,177,'Unterarmdrehung')
    test(grad(a.beugung),0,146,'Ellenbeugung')
    test(grad(a.heben),0,177,'Armhebung')
    test(grad(b.winkel),0,147,'Kniebeugung')
    test(b.spitzenpunkt.distanceTo(b.ansatz)/d.k,.0498,.0561,'Patellasehne')
    const femur=b.ob.clone().applyQuaternion(d.dreh('root').invert())
    test(grad(Math.atan2(femur.z,-femur.y)),-26,129,'Hüftbeugung')
    test(proj(femur.x*s),-32,68,'Hüftabspreizen')
    const bein=b.un.clone().negate().applyQuaternion(b.fuss.clone().invert())
    test(grad(Math.atan2(bein.z,bein.y)),-53,43,'Sprunggelenk')
    test(grad(Math.atan2(bein.x,bein.y))*s,-25,19,'Fußneigung')
    achsen.push(a.handX,a.handY,a.lateral,a.vorn,a.radial,b.obVorn,b.aussen,b.gleiten)
  }
  if(vorher)for(const [i,v] of achsen.entries()){
    const a=grad(v.angleTo(vorher[i]))
    assert(a<(latzug?2.45:16),wo+' · sprunghafter Achswechsel '+i+' um '+a+'°')
  }
  return achsen
}

// Näherung anhand der Segmentmassen von de Leva (1996). Der Ansatz
// dient der Plausibilitätskontrolle bei langsamem, freiem Stand.
export function schwerpunkt(d){
  const {klein:k,ort}=d
  const anteil=(a,b,t)=>a.clone().lerp(b,t)
  const mitte=n=>anteil(ort(n+'_L'),ort(n+'_R'),.5)
  const summe=new Vector3()
  const add=(p,w)=>summe.addScaledVector(p,w)
  add(ort('head').clone().add(new Vector3(0,.044,.016).applyQuaternion(d.dreh('head'))),k?.0668:.0694)
  add(anteil(mitte('upperleg01'),mitte('upperarm01'),k?.532:.568),k?.4257:.4346)
  for(const {seite,arm:{S,E,W},bein:{H,K,F,fussVorn}} of d.seiten){
    add(anteil(S,E,k?.5754:.5772),k?.0255:.0271)
    add(anteil(E,W,k?.4559:.4574),k?.0138:.0162)
    add(anteil(W,ort('finger3-1_'+seite),.79),k?.0056:.0061)
    add(anteil(H,K,k?.3612:.4095),k?.1478:.1416)
    add(anteil(K,F,k?.4416:.4459),k?.0481:.0433)
    add(F.clone().addScaledVector(fussVorn,.063),k?.0129:.0137)
  }
  return summe
}

// In der Bodenebene ist die konvexe Hülle der Kontaktstellen das
// Stützpolygon. Die Reserve ist der kleinste Abstand zur Kante,
// außerhalb mit negativem Vorzeichen. Hand und Knie zählen im Stütz mit.
export function standreserve(haut,d,boden=true,sohlen=null){
  const punkte=[],p=new Vector3()
  function aufsammeln(m,auftritt){
    for(let i=0;i<m.geometry.attributes.position.count;i++){
      m.getVertexPosition(i,p).applyMatrix4(m.matrixWorld)
      if(p.y>.001)continue
      punkte.push({x:p.x,z:p.z})
      if(auftritt&&p.y<auftritt.ort.y)auftritt.ort.copy(p)
    }
  }
  for(const b of haut.skeleton.bones)if(b.name.startsWith('foot_')){
    const schuh=b.getObjectByName('Schuh'+b.name.at(-1))
    const auftritt=sohlen?{ort:new Vector3(0,Infinity,0),matrix:b.matrixWorld.clone()}:null
    schuh.traverse(o=>{if(o.isMesh)aufsammeln(o,auftritt)})
    if(auftritt&&auftritt.ort.y<.0002)sohlen.set(b.name,auftritt)
  }
  if(boden)aufsammeln(haut)
  const mitte=schwerpunkt(d).applyMatrix4(haut.matrixWorld)
  const kreuz=(a,b,c)=>(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x)
  function kette(liste){
    const teil=[]
    for(const t of liste){
      while(teil.length>1&&kreuz(teil.at(-2),teil.at(-1),t)<=1e-14)teil.pop()
      teil.push(t)
    }
    teil.pop()
    return teil
  }
  punkte.sort((a,b)=>a.x-b.x||a.z-b.z)
  const rand=[...kette(punkte),...kette(punkte.reverse())]
  if(rand.length<3)return -Infinity
  return Math.min(...rand.map((a,i)=>{
    const b=rand[(i+1)%rand.length]
    return kreuz(a,b,mitte)/Math.hypot(b.x-a.x,b.z-a.z)
  }))
}

export function bodenprobe(haut,id){
  const vorher=new Map()
  return (pose,t,d,s=1,meldung=null)=>{
    const wo=id+' · '+pose+' '+s+' · '+t
    const lage=['vierfuss','schere','graetsche'].includes(pose)
    const sohlen=new Map()
    const reserve=standreserve(haut,d,lage,sohlen)
    const schritt=pose==='ausfall'&&t>.20&&t<.50
    // Beim Ausfallschritt kommt das zweite Bein in Schwung. In dieser
    // Phase ist die rein statische Projektion kein Gleichgewichtstest.
    assert(reserve>(schritt?-.24:.004),wo+' · Abstand zum Stützrand '+reserve)
    if(lage)return
    if(pose==='seitheben'&&t>=.30){
      assert.equal(sohlen.size,1,wo+' · Einbeinstand')
      assert(sohlen.has('foot_'+(s===1?'R':'L')),wo+' · Standbein')
    }
    const key=pose+'/'+s
    for(const [name,{ort,matrix}] of sohlen){
      const alt=vorher.get(key)?.get(name)
      if(!alt)continue
      // Zwei benachbarte Auflagepunkte schließen den augenblicklichen
      // Drehpol ein. Ihre mittlere Verschiebung misst das Rutschen.
      const vor=alt.ort.clone().applyMatrix4(alt.matrix.clone().invert()).applyMatrix4(matrix).sub(alt.ort)
      const nach=ort.clone().applyMatrix4(matrix.clone().invert()).applyMatrix4(alt.matrix).sub(ort)
      const weg=vor.sub(nach).multiplyScalar(.5).setY(0).length()
      if(meldung)meldung(wo,name,weg,reserve)
      else assert(weg<.003,wo+' · rutschende Sohle '+name+' · '+weg)
    }
    vorher.set(key,sohlen)
  }
}
