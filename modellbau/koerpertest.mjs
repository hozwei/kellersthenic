import {bankeintrag,bankreserve} from './bankauflage.mjs'
import {lineKontakt} from './linekontakt.mjs'
import {wandprobe} from './wandtest.mjs'
import {inLuft,stuetzeintrag,stuetzreserve,bodenhand,nurHaende,griffbankreserve,einarmig,handab,handort,faustauflage,wandstuetze} from './stuetzen.mjs'
import {trittflaeche,bandauflage,keilnummer,schuheAnWand} from './tritt.mjs'
import {sprungplan,sprunglage,sprungfolge,imFlug,fussflug,imFussflug,fussfluglage,fussflugfolge} from './lastwechsel.mjs'
import {lastart,erfassen,pruefeLage,pruefeFolge,hatDruckfelder,messeDruckfelder} from './lastwechsel.mjs'
import assert from 'node:assert/strict'
import {MathUtils,Matrix4,Quaternion,Triangle,Vector3} from 'three'
import {bewegungsapparat} from './achsen.mjs'
import {armumfang,gliedmassen,fingerprobe,tragt} from './querschnitt.mjs'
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
  const kuppen={}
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
      const stuetz=['handstand_grat','handstand_frei','handstand_ferse','handstand_zehe'].includes(pose)||liegeAuflage.includes(pose)||pose==='liegestuetz'||pose==='vierfuss'||pose==='schere'&&s===richtung||nurHaende(pose)&&bodenhand(pose,s===richtung,t)
      const handauflage=stuetz||bodenhand(pose,s===richtung,t)||pose==='planke_lang'||pose==='liege_fingerspitzen'||pose==='gang_baer'&&!baerschritt(t,s===richtung,true)||['planke_diagonal','planke_tippen'].includes(pose)&&(s===-richtung||t===0)||pose==='stuetz_wippe'||['kobra_haende'].includes(pose)||(['sitz_fersen_weit','sitz_fersen_eng'].includes(pose)||['tisch_hub','rueck_lang'].includes(pose))||pose==='sitz_bizeps'||['bergwechsel','handstand_v','knoechel_stuetz','maultierschub','fussruecken_schub','blatt_liegestuetz','blatt_vierkreis','handlast_vor','katze_kuh','kind_rund','handlast_hinten','knie_seithoch','hueftkreis_stuetz','hund_hoch'].includes(pose)||(['plank_zug','brust_aufdrehen'].includes(pose)&&s===-richtung)||traegt(pose,'hand',s===richtung,t)
      // Eine Hand, die laut Eintrag auf dem Band trägt, hat am Unterarm dieselbe Grenze wie eine tragende Hand am Boden
      const bandhand=!!bandauflage(pose)?.some(([teil,welche,a,b])=>teil==='hand'&&(welche==='beide'||welche===(s===richtung?'akt':'gegen'))&&t>=a&&t<=b)
      const {unterarm,handwurzel,kontakt}=messung[seite](arm,k,handauflage)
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
        assert(sprung>.73&&sprung<(stuetz||bandhand?1.25:1.13),ort+' · Flächensprung '+sprung)
      }
      if(!handauflage)continue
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
      // Die Handfläche schwebt hier. Jede der fünf Kuppen muss selbst tragen.
      if(pose==='planke_lang'||pose==='liege_fingerspitzen'){
        const p=(kuppen[seite]??=fingerprobe(haut,seite))(k)
        pruefeKuppen(p,k,wo)
        assert(kontakt.finger>.00042*k*k,wo+' · Handauflage finger zu klein')
        continue
      }
      for(const [teil,flaeche] of Object.entries(kontakt)){
        // Nr. 100 (27.12.2026): Der Text hebt die Handflächen an, dann tragen nur die Finger
        if(pose==='knoechel_stuetz'&&t>0&&teil!=='finger')continue
        if(lastart(pose,t)==='flug')assert.equal(flaeche,0,wo+' · Restauflage '+teil)
        else assert(flaeche>.00042*k*k,wo+' · Handauflage '+teil+' zu klein')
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
export function schwerpunkt(d,moment){
  const {klein:k,ort}=d
  const anteil=(a,b,t)=>a.clone().lerp(b,t)
  const mitte=n=>anteil(ort(n+'_L'),ort(n+'_R'),.5)
  const summe=new Vector3()
  const add=(p,w)=>{if(moment)moment(p,w);summe.addScaledVector(p,w)}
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
// tritt: Höhe der Standfläche je Ort, wenn ein Fuß auf einer Stufe steht (tritt.mjs).
// Wandhandstand mit wechselnder Hand. Das Paar Schuhspitzen liefert
// eine gemeinsame waagerechte Reaktion. Kein senkrechter Halt an der Wand.
function wandfuesse(haut,d,pose,s,t,wand,sohlen,wo){
  assert(wand&&wand.grund&&sohlen.size===0,wo+' · Wandhandstand ohne Bodenkontakt der Schuhe')
  for(const name of ['SchuhL','SchuhR']){
    assert(wand.anzahl[name]>0&&wand.abstand[name]>=0&&wand.abstand[name]<.001,wo+' · Wandkontakt beider Spitzen fehlt '+name)
    assert(wand.punkte[name].y>1,wo+' · Wandkontakt nicht im Handstand')
  }
  assert(wand.hoehe>1&&Math.abs(wand.punkte.SchuhL.x-wand.punkte.SchuhR.x)>.01,wo+' · Wandkontakte getrennt')
  const a=inLuft(pose,true,t),b=inLuft(pose,false,t)
  assert(!(a&&b),wo+' · Beide Hände frei')
  if(!a&&!b)return null
  const tragend=a?-s:s,seite=tragend===1?'L':'R'
  // Nur die eine tragende Hand darf hier das Stützpolygon aufspannen.
  // Auch eine entlastete, noch bodennahe Hand bleibt unberücksichtigt.
  const punkte=[],p=new Vector3(),{skinIndex,position}=haut.geometry.attributes
  for(let i=0;i<position.count;i++){
    const name=haut.skeleton.bones[skinIndex.getX(i)].name
    if(!name.endsWith('_'+seite)||!/^(wrist|metacarpal|finger)/.test(name))continue
    haut.getVertexPosition(i,p).applyMatrix4(haut.matrixWorld)
    if(p.y<=.001)punkte.push({x:p.x,z:p.z})
  }
  const reaktion={...wand},schwer=schwerpunkt(d).applyMatrix4(haut.matrixWorld)
  const reserve=stuetzabstand(punkte,schwer,reaktion)
  assert(reserve>.004,wo+' · Abstand der tragenden Hand zum Stützrand '+reserve)
  assert(reaktion.kraft>0&&reaktion.kraft<=.5&&reaktion.frei<.004,wo+' · keine tragende Wandreaktion')
  return {tragend,kraft:reaktion.kraft,reserve}
}

// Die Slipmessung erfolgt weiterhin zwischen denselben Auftrittspunkten,
// jetzt im lokalen System des jeweils tragenden Pedals. Zusätzlich wird
// die Lage jedes Schuhs mit der vom Anfang der Umdrehung verglichen.
function pedalkontakt(haut,sohlen,pedale,lage,wo){
  assert(sohlen.size===2,wo+' · Beide Schuhe müssen die Pedale berühren')
  for(const {s,schraeg,nullpunkt} of pedale){
    const l=s===1?'L':'R',name='foot_'+l,sohle=sohlen.get(name)
    assert(sohle&&sohle.hoehe>0&&sohle.ort.x*s>0,wo+' · falsche Pedalseite '+l)
    const invers=new Matrix4().makeRotationX(-schraeg).setPosition(nullpunkt).invert()
    const schuh=haut.skeleton.getBoneByName(name).getObjectByName('Schuh'+l)
    const v=new Vector3()
    let vorn=Infinity,hinten=Infinity
    schuh.traverse(o=>{
      if(!o.isMesh)return
      for(let i=0;i<o.geometry.attributes.position.count;i++){
        o.getVertexPosition(i,v).applyMatrix4(o.matrixWorld).applyMatrix4(invers)
        assert(Math.abs(v.x)<=.0665&&v.z>=-.1985&&v.z<=.1815,wo+' · Schuh außerhalb der Trittfläche '+l)
        assert(v.y>-.0001,wo+' · Schuh durchdringt die Auflage '+l)
        if(v.z>0)vorn=Math.min(vorn,v.y)
        if(v.z<0)hinten=Math.min(hinten,v.y)
      }
    })
    assert(vorn<.0002&&hinten<.0002,wo+' · Vorfuß oder Ferse ohne Auflage '+l)
    sohle.ort.applyMatrix4(invers)
    sohle.matrix.premultiply(invers)
    const ort=lage.get(name)
    if(!ort)lage.set(name,sohle.matrix.clone())
    else {
      const differenz=ort.clone().invert().multiply(sohle.matrix)
      assert(v.setFromMatrixPosition(differenz).length()<.003,wo+' · Schuh verschiebt sich auf dem Pedal '+l)
      assert(new Quaternion().setFromRotationMatrix(differenz).angleTo(new Quaternion())<.003,wo+' · Schuh dreht auf dem Pedal '+l)
    }
  }
}

export function standreserve(haut,d,boden=true,sohlen=null,wand=null,auftritt=null,tritt=null,ohneHand=false){
  const punkte=[],p=new Vector3()
  // Hände, die laut Eintrag erst später tragen, zählen bis dahin nicht zur Stützfläche
  const hand=ohneHand?i=>/^(?:wrist|metacarpal|finger)/.test(haut.skeleton.bones[haut.geometry.attributes.skinIndex.getX(i)].name):null
  function aufsammeln(m,auftritt){
    for(let i=0;i<m.geometry.attributes.position.count;i++){
      if(hand&&m===haut&&hand(i))continue
      m.getVertexPosition(i,p).applyMatrix4(m.matrixWorld)
      const h=tritt?.(p.x,p.z)??0
      if(p.y>h+.001)continue
      if(h)assert(p.y>h-.0001,'Auflage in der Stufe '+(p.y-h))
      punkte.push(h?{x:p.x,y:h,z:p.z}:{x:p.x,z:p.z})
      if(auftritt&&p.y-h<auftritt.ort.y-auftritt.hoehe){auftritt.ort.copy(p);auftritt.hoehe=h}
    }
  }
  for(const b of haut.skeleton.bones)if(b.name.startsWith('foot_')){
    const schuh=b.getObjectByName('Schuh'+b.name.at(-1))
    const auftritt=sohlen?{ort:new Vector3(0,Infinity,0),hoehe:0,matrix:b.matrixWorld.clone()}:null
    schuh.traverse(o=>{if(o.isMesh)aufsammeln(o,auftritt)})
    if(auftritt&&auftritt.ort.y-auftritt.hoehe<.0002)sohlen.set(b.name,auftritt)
  }
  if(boden)aufsammeln(haut)
  const mitte=schwerpunkt(d).applyMatrix4(haut.matrixWorld)
  if(auftritt)auftritt.push(...punkte)
  return stuetzabstand(punkte,mitte,wand)
}
export function stuetzabstand(punkte,mitte,wand=null){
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
  if(wand){
    // Horizontales Kräftepaar Boden / Wand. Die senkrechte Bodenreaktion
    // läuft um Höhe × Normalkraft/Gewicht vom Schwerpunkt weg von der Wand.
    // Auch nach dieser Verschiebung muss sie im unveränderten Polygon liegen.
    // Haftreibwert 0,5 als Annahme. Kein vertikaler Halt an der Wand.
    const {achse,richtung,hoehe}=wand
    const korrigiert=mitte.clone()
    function abstand(kraft){
      korrigiert[achse]=mitte[achse]-richtung*hoehe*kraft
      let min=Infinity
      for(let i=0;i<rand.length;i++){
        const a=rand[i],b=rand[(i+1)%rand.length]
        min=Math.min(min,kreuz(a,b,korrigiert)/Math.hypot(b.x-a.x,b.z-a.z))
      }
      return min
    }
    wand.frei=abstand(0)
    // Minimum affiner Abstände ist konkav. Kleinstmögliche Reaktion
    // mit mindestens 6 mm Reserve anstreben, Pflichtgrenze bleibt 4 mm.
    let lo=0,hi=hoehe>0?.5:0
    for(let i=0;i<36;i++){
      const a=(2*lo+hi)/3,b=(lo+2*hi)/3
      if(abstand(a)<abstand(b))lo=a
      else hi=b
    }
    hi=(hi+lo)/2;lo=0
    if(abstand(hi)>.006)for(let i=0;i<30;i++){
      const m=(lo+hi)/2
      if(abstand(m)>.006)hi=m
      else lo=m
    }
    wand.kraft=hi
    return abstand(hi)
  }
  return Math.min(...rand.map((a,i)=>{
    const b=rand[(i+1)%rand.length]
    return kreuz(a,b,mitte)/Math.hypot(b.x-a.x,b.z-a.z)
  }))
}


// Unabhängige Sollbahn der Auflage. Eine wandernde Schuhspitze genügt
// nicht als Nachweis, jeder Schuh braucht einen Kontakt an der Ferse.
export function pruefeGleittuch(haut,sohlen,id,t,wo,alt){
  const klein=id==='weiblich',obj=haut.parent.getObjectByName('Gleittuch')
  assert(klein||id==='maennlich',wo+' · Figur für Gleitweg fehlt')
  assert(obj?.isMesh&&obj.visible&&obj.parent===haut.parent,wo+' · Gleittuch fehlt')
  assert(sohlen.size===2&&sohlen.has('foot_L')&&sohlen.has('foot_R'),wo+' · Fußkontakt fehlt')
  assert(t===0||alt&&t>alt.t&&t-alt.t<=.050001,wo+' · Lücke in der Gleitfolge')
  const u=Math.max(0,(100*t-51)/49),weg=(klein?.33988:.37074)*(10*u**3-15*u**4+6*u**5)
  const z=(klein?.554:.610)+weg
  const p=new Vector3(),q=new Vector3(),g=obj.geometry.attributes.position
  obj.updateWorldMatrix(true,false)
  assert(g.count===154,wo+' · Tuchfläche unvollständig')
  for(let j=0;j<g.count;j++){
    const x=(j%77-38)*.005,h=Math.abs(x)
    const y=h>.187?.001:h>.182?.004:h>.177?.002:0
    p.fromBufferAttribute(g,j).applyMatrix4(obj.matrixWorld)
    assert(p.distanceTo(q.set(x,y,z+(j<77?-.2:.2)))<.000001,wo+' · Tuchposition')
  }
  for(const [name,{matrix}]of sohlen){
    const schuh=haut.skeleton.getBoneByName(name).getObjectByName('Schuh'+name.at(-1))
    const inv=matrix.clone().invert()
    let ferse=false
    schuh.traverse(m=>{
      if(!m.isMesh)return
      for(let j=0;j<m.geometry.attributes.position.count;j++){
        m.getVertexPosition(j,p).applyMatrix4(m.matrixWorld)
        if(p.y>.0041)continue
        assert(Math.abs(p.x)<.175&&Math.abs(p.z-z)<.2,wo+' · außerhalb der Tuchfläche '+name)
        if(p.y<.0002&&q.copy(p).applyMatrix4(inv).z<-.015)ferse=true
      }
    })
    assert(ferse,wo+' · fehlende Fersenauflage '+name)
  }
  return {t,weg,dz:weg-(alt?.weg??0)}
}
export function bodenprobe(haut,id,protokoll=null){
  const handstand=new Map()
  const pruefeWand=wandprobe(haut),kurbeln=new Map()
  const folgen=new Map()
  const vorher=new Map(),bankorte=new Map(),bandorte=new Map()
  return (pose,t,d,s=1,meldung=null)=>{
    const wo=id+' · '+pose+' '+s+' · '+t
    const lage=['vierfuss','schere','graetsche'].includes(pose)
    const sohlen=new Map()
    // Beim Liegestütz gehören die Handflächen zum Stützpolygon.
    // Den Sohlenweg wie im Stand weiterhin gegen Rutschen prüfen.
    const koerper=vierAuflage.includes(pose)||halbknie.includes(pose)||pose==='kh_knie_auf'
    const plan=sprungplan.get(pose),bank=bankeintrag(pose),stuetze=stuetzeintrag(pose),flaeche=plan||bank||stuetze?[]:null
    const wand=pruefeWand(pose,t,s,d,wo),tritt=trittflaeche(pose,t)
    let reserve=standreserve(haut,d,wand?.grund||lage||['sitz_bizeps','handkreise','liegestuetz','hueftbruecke','crunch','crunch_fersen'].includes(pose)||koerper||lageAuflage.includes(pose)||liegeAuflage.includes(pose)||['handstand_grat','handstand_frei','handstand_ferse','handstand_zehe'].includes(pose)||!!bank?.b.boden||!!stuetze?.boden||!!bandauflage(pose),sohlen,wand,flaeche,tritt,handab(pose,t))
    if(stuetze){
      assert(!plan&&(!wand||stuetze.wand)&&(!bank||stuetze.fest||stuetze.gurt),wo+' · Stütze nur ohne Wand und Sprung, mit Bank nur fester Griff oder Gurt')
      if(stuetze.wand)wandstuetze(haut,wand,wo)
      handort(haut,d,pose,s,t,wo)
      faustauflage(haut,d,pose,s,t,wo)
      if(!bank)reserve=stuetzreserve(haut,d,pose,stuetze,s,t,sohlen,flaeche,schwerpunkt,stuetzabstand,wo)??reserve
    }
    const band=bandauflage(pose)?pruefeBand(haut,d,bandauflage(pose),trittflaeche(pose,t),t,s,bandorte,pose+'/'+s,wo,sohlen):null
    // Ohne Eintrag stuetze ruft pruefung.mjs die Druckprüfung nicht auf, die zwei nötigen Auflagen zählen dann hier
    if(keilnummer(pose))pruefeKeil(haut,trittflaeche(pose,t),keilnummer(pose),wo)
    // Ein Schuh auf dem Band steht in beiden Listen und zählt einmal
    const auflagen=band&&new Set([...band,...[...sohlen.keys()].filter(n=>!band.has('band_'+n))])
    if(band&&!stuetze)assert(auflagen.size>=2,wo+' · Auflagen fehlen')
    if(bank){
      assert(!plan&&!wand,wo+' · Bank nur ohne Wand und Sprung')
      if(t===0)bankorte.delete(pose+'/'+s)
      const auflage=bankreserve(haut,d,bank,s,sohlen,flaeche,schwerpunkt,stuetzabstand,wo,bankorte.get(pose+'/'+s))
      bankorte.set(pose+'/'+s,auflage.orte)
      reserve=stuetze?griffbankreserve(haut,d,pose,stuetze,s,t,auflage.kontakte,flaeche,schwerpunkt,wo):auflage.reserve
      protokoll?.(pose,t,s,auflage)
    }
    if(pose==='handstand_zehe'||pose==='handstand_ferse'){
      assert(wand,wo+' · Wand fehlt')
      const l=wand.abstand.SchuhL,r=wand.abstand.SchuhR
      assert(Number.isFinite(l+r),wo+' · fehlende Schuhmessung')
      if(t===0)assert(l<.001&&r<.001,wo+' · kein Ausgangskontakt')
      if(pose==='handstand_ferse')assert((s===1?r:l)<.001,wo+' · Ferse verliert die Wand')
      if(t===1)assert((pose==='handstand_zehe'?Math.min(l,r):s===1?l:r)>.04,wo+' · Ablösung fehlt')
    }
    if(['handstand_grat','handstand_frei','handstand_ferse','handstand_zehe'].includes(pose)){
      assert.equal(sohlen.size,0,wo+' · Fuß berührt den Boden')
      for(const {seite,arm:{W,S},bein:{F,H}} of d.seiten){
        const id=s+'/'+seite
        const punkt=W.clone().applyMatrix4(haut.matrixWorld)
        if(t===0)handstand.set(id,punkt)
        assert(handstand.has(id)&&handstand.get(id).distanceTo(punkt)<.001,wo+' · Hand gewandert '+seite)
        assert(F.y>H.y&&H.y>S.y&&S.y>W.y,wo+' · Stützlinie '+seite)
      }
    }
    if(pose==='kh_bruecke_ein'){
      assert.equal(sohlen.size,1,wo+' · genau ein Fuß muss aufliegen')
      assert(sohlen.has('foot_'+(s>0?'L':'R')),wo+' · Fuß der Hantelseite fehlt')
    }
    if(pose==='kh_balance_boden')assert.equal(sohlen.size,2,wo+' · beide Schuhe müssen aufliegen')
    if(pose==='kh_presse_sitz'||pose==='kh_presse_knie')assert.equal(sohlen.size,2,wo+' · beide Schuhe müssen aufliegen')
    if(pose==='handkreise')pruefeBodensitz(haut,d,sohlen,wo)
    if(pose==='sitz_bizeps')pruefeSitzstuetz(haut,d,sohlen,wo,t,s)
    if(koerper)pruefeStuetzorte(haut,d,pose,s,t,sohlen,wo)
    if(["g3p1_406", "g3p1_407", "g3p1_412", "g3p1_423", "g3p1_425", "g3p1_426", "g3p1_408", "g3p1_422", "g3p1_424"].includes(pose)){
      const quer=pose==='g3p1_406',m=lineKontakt(haut,d,sohlen,pose==='g3p1_407',quer)
      assert(m.tief>=-.0001&&m.boden>=-.0001,wo+' · Durchtritt Line oder Boden '+m.tief+'/'+m.boden)
      if(pose==='g3p1_422'){
        assert(sohlen.has('foot_'+(s>0?'R':'L')),wo+' · Bodenfuß beim Aufstieg fehlt')
        if(t===0)assert(sohlen.has('foot_'+(s>0?'L':'R')),wo+' · Ausgangsstand fehlt')
      }
      if(pose==='g3p1_408'&&t>=.54)assert(sohlen.has('foot_'+(s>0?'R':'L')),wo+' · Hinterer Ballen ohne Boden')
      if(pose==='g3p1_424')assert(sohlen.size===1,wo+' · Spielbein nicht frei')
      if(pose!=='g3p1_422'||t>=.683)assert(sohlen.has('foot_'+((quer?-s:s)>0?'L':'R')+'_Line'),wo+' · Standsohle fehlt auf der Line')
      if(quer)assert(sohlen.has('foot_'+(s>0?'L':'R')),wo+' · Vorderer Bodenfuß fehlt')
      if(pose==='g3p1_412')assert(sohlen.has('foot_'+(s>0?'R':'L')),wo+' · Fuß neben der Line fehlt')
      if(pose==='g3p1_407')assert(sohlen.has('foot_'+(s>0?'R':'L')+'_Deck'),wo+' · Vorfuß fehlt auf dem Holz')
      reserve=m.rand
    }
    const seitlich=pose==='ausfall'||pose==='kh_ausfall_seit'
    const vor=pose==='ausfall_vor'||pose==='kh_ausfall_vor'||pose==='ausfall_gegenhand'
    const zurueck=pose==='ausfall_rueck'||pose==='kh_ausfall_rueck'
    // Nur der Standfuß trägt während des Schritts. Ab der Landung gilt
    // wieder die statische Reserve, auch bei vorzeitigem Bodenkontakt.
    const standbein='foot_'+((zurueck?s:-s)===1?'L':'R')
    const schritt=seitlich&&t>.20&&t<.50||
      (vor||zurueck)&&t>.05&&t<.70&&sohlen.size===1&&sohlen.has(standbein)
    // Beim Ausfallschritt kommt das zweite Bein in Schwung. In dieser
    // Phase ist die rein statische Projektion kein Gleichgewichtstest.
    const art=lastart(pose,t)
    if(plan){
      const key=pose+'/'+s
      if(t===0)folgen.set(key,new Map())
      const reihe=folgen.get(key)
      assert(reihe&&!reihe.has(t),wo+' · Sprungfolge')
      const q=sprunglage(haut,d,schwerpunkt,sohlen,flaeche,reserve)
      reihe.set(t,q)
      const ergebnis=t===1?sprungfolge(plan,reihe,s,stuetzabstand,wo):null
      if(protokoll)protokoll(pose,t,s,q,ergebnis)
    }else if(art){
      const key=pose+'/'+s
      if(t===0)folgen.set(key,new Map())
      const reihe=folgen.get(key)
      assert(reihe&&!reihe.has(t),wo+' · Phasenfolge')
      const q=erfassen(haut,d,sohlen,schwerpunkt)
      pruefeLage(pose,t,q,wo)
      reihe.set(t,q)
      const ergebnis=t===1?pruefeFolge(pose,reihe,wo):null
      if(protokoll)protokoll(pose,t,s,q,ergebnis)
    }
    if(fussflug.has(pose)){
      const key=pose+'/'+s
      if(t===0)folgen.set(key,new Map())
      const reihe=folgen.get(key)
      assert(reihe&&!reihe.has(t),wo+' · Folge im Fußflug')
      reihe.set(t,fussfluglage(haut,d,schwerpunkt,sohlen,flaeche))
      const ergebnis=t===1?fussflugfolge(pose,reihe,stuetzabstand,wo):null
      if(protokoll)protokoll(pose,t,s,reihe.get(t),ergebnis)
    }
    if(art!=='flug'&&!imFlug(plan,t)&&!imFussflug(pose,t))assert(reserve>(schritt?-.24:.004),wo+' · Abstand zum Stützrand '+reserve)
    if(['sturz_presse', 'sturz_halb','sturz_lang','sturz_raute'].includes(pose)){
      assert.equal(sohlen.size,2,wo+' · Vorfußkontakt fehlt')
      langsitzpunkte(haut,d,0,sohlen,wo)
    }
    if(pose==='knie_druck'){
      langsitzpunkte(haut,d,0,sohlen,wo)
      assert.equal(sohlen.size,2,wo+' · Fußrücken fehlt')
      const {skinIndex,position}=haut.geometry.attributes,p=new Vector3()
      for(const {seite,bein:{K,H}} of d.seiten){
        const knie=K.clone().applyMatrix4(haut.matrixWorld)
        const huefte=H.clone().applyMatrix4(haut.matrixWorld)
        assert(Math.abs(knie.z-huefte.z)<.01,wo+' · Hüfte wandert '+seite)
        let gestuetzt=false
        for(let j=0;j<position.count;j++){
          const n=haut.skeleton.bones[skinIndex.getX(j)].name
          if(!n.startsWith('lowerleg')||!n.endsWith('_'+seite))continue
          haut.getVertexPosition(j,p).applyMatrix4(haut.matrixWorld)
          if(p.y<=.001&&p.distanceTo(knie)<.115){gestuetzt=true;break}
        }
        assert(gestuetzt,wo+' · Knie frei '+seite)
      }
    }
    if((['sitz_fersen_weit','sitz_fersen_eng'].includes(pose)||['tisch_hub','rueck_lang'].includes(pose)))langsitzpunkte(haut,d,0,sohlen,wo)
    if(['tisch_hub','rueck_lang'].includes(pose))assert.equal(sohlen.size,2,wo+' · Fersen verlieren Halt')
    if(pose==='rueck_ell')assert.equal(sohlen.size,2,wo+' · Füße verlieren Halt')
    if(pose==='langsitz_l')langsitzpunkte(haut,d,t,sohlen,wo)
    if(pose==='langsitz_v'){
      if(t===0)assert.equal(sohlen.size,2,wo+' · Fersen am Anfang')
      langsitzpunkte(haut,d,t>=.35?1:0,sohlen,wo)
    }
    if(['flug_halb','flug_ganz','planche_tief'].includes(pose)){
      const beide=pose==='flug_halb'
      const abheben=pose==='flug_ganz'
      const frei=!beide&&(!abheben||t===1||pose==='flug_ganz'&&t>=.05)
      if(beide||abheben&&t===0)assert.equal(sohlen.size,2,wo+' · Zehenkontakt fehlt')
      langsitzpunkte(haut,d,frei?1:0,sohlen,wo)
    }
    if(lage)return
    if(pose==='seitheben'&&t>=.30){
      assert.equal(sohlen.size,1,wo+' · Einbeinstand')
      assert(sohlen.has('foot_'+(s===1?'R':'L')),wo+' · Standbein')
    }
    const key=pose+'/'+s
    if(tritt?.pedale){
      assert(!plan&&!wand&&!bank&&!stuetze&&!band&&!schritt,wo+' · Pedalstand')
      if(t===0)kurbeln.set(key,new Map())
      assert(kurbeln.has(key),wo+' · Tritt ohne Anfangslage')
      pedalkontakt(haut,sohlen,tritt.pedale,kurbeln.get(key),wo)
    }
    const gleiten=pose==='bruecke_tuch'
    if((gleiten||tritt?.pedale)&&t===0)vorher.delete(key)
    const tuch=gleiten?pruefeGleittuch(haut,sohlen,id,t,wo,vorher.get(key)?.tuch):null
    if(tuch)sohlen.tuch=tuch
    // Gleitende Vorfüße (Nr. 928, 27.12.2026): Nur mit "gleitet":true dürfen beide Schuhe auf ihrer gemeinsamen Unterlage zusammen geradeaus gleiten,
    // ohne seitlichen Versatz und ohne gegeneinander zu wandern
    const gleitweg=stuetze?.gleitet?[]:null
    if(gleitweg)assert(sohlen.has('foot_L')&&sohlen.has('foot_R'),wo+' · gleitender Fuß hebt ab')
    for(const [name,{ort,matrix}] of sohlen){
      const alt=vorher.get(key)?.get(name)
      if(!alt)continue
      // Zwei benachbarte Auflagepunkte schließen den augenblicklichen
      // Drehpol ein. Ihre mittlere Verschiebung misst das Rutschen.
      const vor=alt.ort.clone().applyMatrix4(alt.matrix.clone().invert()).applyMatrix4(matrix).sub(alt.ort)
      const nach=ort.clone().applyMatrix4(matrix.clone().invert()).applyMatrix4(alt.matrix).sub(ort)
      const relativ=vor.sub(nach).multiplyScalar(.5).setY(0)
      if(tuch){
        assert(Math.abs(relativ.x)<.00001,wo+' · seitlicher Fersenversatz '+name)
        relativ.z-=tuch.dz
        const summe=(alt.rutschen??0)+relativ.length()
        assert(relativ.length()<.003&&summe<.003,wo+' · Ferse rutscht auf dem Tuch '+name+' · '+summe)
        sohlen.get(name).rutschen=summe
      }
      if(gleitweg){assert(Math.abs(relativ.x)<.001,wo+' · gleitender Fuß wandert seitlich '+name+' '+relativ.x);gleitweg.push(relativ.z);continue}
      const weg=relativ.length()
      if(meldung)meldung(wo,name,weg,reserve)
      else assert(weg<.003,wo+' · rutschende Sohle '+name+' · '+weg)
    }
    if(gleitweg?.length===2)assert(Math.abs(gleitweg[0]-gleitweg[1])<.003,wo+' · Füße gleiten auseinander '+(gleitweg[0]-gleitweg[1]))
    vorher.set(key,sohlen)
    if(pose==='gang_baer'){
      const ort=new Vector3()
      for(const teil of d.seiten){
        const knie=teil.bein.K.clone().applyMatrix4(haut.matrixWorld)
        for(let j=0;j<haut.geometry.attributes.position.count;j++){
          haut.getVertexPosition(j,ort).applyMatrix4(haut.matrixWorld)
          if(ort.distanceToSquared(knie)<.119**2)assert(ort.y>.001,wo+' · Knie nicht frei '+teil.seite)
        }
      }
      return new Set(sohlen.keys())
    }
    if(pose==='kh_becken_frosch')froschkontakt(haut,sohlen,wo)
    if(['planche_vor','kh_becken_ein','kh_becken_paar','kh_becken_quer','kh_becken_frosch'].includes(pose)||gleiten||seitarm.includes(pose)||pose==='boden_ueberkopf'||pose==='planke_lang'||pose==='liege_fingerspitzen'||pose==='planke_tippen'||pose==='planke_diagonal'||pose==='planke_wechsel'||pose==='plank_zug')return new Set(sohlen.keys())
    // Auflage auf dem Band: druckorte zählt sie zusammen mit den Druckstellen am Boden
    if(band)return auflagen
    if(hatDruckfelder(pose)){
      assert(!plan&&!wand&&!bank&&!band&&!tritt&&sohlen.size===0,wo+' · Fremdauflage im Handstand')
      const schuhe=new Set(sohlen.keys())
      messeDruckfelder(haut,d,pose,s,t,wo,schuhe,schwerpunkt,stuetzabstand)
      return schuhe
    }
    if(schuheAnWand(pose)){
      const kontakt=wandfuesse(haut,d,pose,s,t,wand,sohlen,wo)
      const schuhe=new Set(sohlen.keys())
      if(kontakt)schuhe.zehenwand=kontakt
      return schuhe
    }
    // Halber Kniestand: druckorte braucht die wirklich aufstehenden Schuhe
    if(stuetze?.boden==='vier'||stuetze?.boden==='haende'&&stuetze.hand==='beide'&&stuetze.luft||einarmig(pose))return new Set(sohlen.keys())
    if(wand)return {...wand,reserve}
  }
}

// Fersenkeil (Freigabe 25.12.2026): Steht das Feld keil im Eintrag, berührt jeder Schuh in jeder Stellung einen eigenen Keil auf mehr als 5 mm Höhe.
function pruefeKeil(haut,hoehe,nummer,wo){
  const p=new Vector3(),belegt=new Set()
  for(const seite of ['L','R']){
    const treffer=new Set()
    haut.skeleton.bones.find(o=>o.name==='foot_'+seite).getObjectByName('Schuh'+seite).traverse(o=>{
      if(o.isMesh)for(let i=0;i<o.geometry.attributes.position.count;i++){
        o.getVertexPosition(i,p).applyMatrix4(o.matrixWorld)
        const h=hoehe(p.x,p.z);if(h>.005&&Math.abs(p.y-h)<=.001)treffer.add(nummer(p.x,p.z))
      }
    })
    assert(treffer.size===1&&![...treffer].some(n=>belegt.has(n)),wo+' · Schuh steht nicht auf seinem Keil '+seite)
    for(const n of treffer)belegt.add(n)
  }
}

// Auflage auf der Slackline (Freigabe 25.12.2026). Jedes im Eintrag genannte Körperteil muss in seinem Zeitraum die Oberseite des Bandes
// berühren, mit mindestens drei Punkten und 3 cm Ausdehnung, die Hand auch mit dem Handteller. Höchstens 1 mm darüber wie am Boden. Tiefer als 0,1 mm darf in standreserve keine Haut liegen. Hände und Unterarme dürfen nicht wandern.
const BANDTEIL={hand:/^(?:wrist|metacarpal|finger)/,unterarm:/^lowerarm/,knie:/^(?:lowerleg|upperleg)/,unterschenkel:/^lowerleg/,gesaess:/^(?:root|pelvis|upperleg)/,ruecken:/^(?:root|pelvis|spine|shoulder)/}
const BANDWANDERN=.006,BANDPUNKTE=3,BANDWEITE=.03,HANDTELLER=/^(?:wrist|metacarpal)/
function pruefeBand(haut,d,liste,hoehe,t,s,orte,key,wo,sohlen){
  const soll=[],p=new Vector3(),gefunden=new Set(),{skinIndex,position}=haut.geometry.attributes
  if(t===0)orte.delete(key)
  const alt=orte.get(key)??new Map();orte.set(key,alt)
  for(const [teil,seite,a,b] of liste){
    if(t<a-1e-9||t>b+1e-9)continue
    if(['gesaess','ruecken'].includes(teil)){soll.push({name:teil,re:BANDTEIL[teil],punkte:[],teller:true});continue}
    for(const x of d.seiten){
      const akt=(x.seite==='L')===(s>0)
      if(seite!=='beide'&&seite!==(akt?'akt':'gegen'))continue
      // Schuhe misst standreserve. Hier zählt nur, dass der Schuh auf dem Band steht und nicht am Boden
      if(teil==='schuh'){assert(sohlen.get('foot_'+x.seite)?.hoehe>0,wo+' · Schuh steht nicht auf dem Band '+x.seite);gefunden.add('band_foot_'+x.seite);continue}
      const o={name:teil+'_'+x.seite,re:BANDTEIL[teil],seite:'_'+x.seite,punkte:[],teller:teil!=='hand'}
      if(teil==='knie'){o.mitte=x.bein.K.clone().applyMatrix4(haut.matrixWorld);o.r=.119}
      if(teil==='hand'||teil==='unterarm'){
        const ort=(teil==='hand'?x.arm.W.clone().lerp(d.ort('finger3-1_'+x.seite),.5):x.arm.E.clone().lerp(x.arm.W,.5)).applyMatrix4(haut.matrixWorld)
        if(!alt.has(o.name))alt.set(o.name,ort)
        else assert(alt.get(o.name).distanceTo(ort)<BANDWANDERN,wo+' · Auflage wandert auf dem Band '+o.name+' '+alt.get(o.name).distanceTo(ort))
      }
      soll.push(o)
    }
  }
  for(let i=0;i<position.count;i++){
    haut.getVertexPosition(i,p).applyMatrix4(haut.matrixWorld)
    const h=hoehe(p.x,p.z)
    if(!h||p.y>h+.001)continue
    const n=haut.skeleton.bones[skinIndex.getX(i)].name
    for(const o of soll)if(o.re.test(n)&&(!o.seite||n.endsWith(o.seite))&&(!o.mitte||p.distanceTo(o.mitte)<=o.r)){o.punkte.push(p.clone());o.teller||=HANDTELLER.test(n)}
  }
  for(const o of soll){
    assert(o.punkte.length,wo+' · Auflage auf dem Band fehlt '+o.name)
    let weit=0;for(const a of o.punkte)for(const c of o.punkte)weit=Math.max(weit,a.distanceTo(c))
    assert(o.punkte.length>=BANDPUNKTE&&weit>=BANDWEITE&&o.teller,wo+' · Auflage auf dem Band zu klein '+o.name+' · '+o.punkte.length+' Punkte, '+weit+(o.teller?'':', ohne Handteller'))
    gefunden.add('band_'+o.name)
  }
  return gefunden
}

// Zusätzliche Ortsprüfung auf maximal 1 mm Abstand zum Boden.
// Die von standreserve ermittelten Sohlenkontakte müssen zugleich vorliegen.
// Handauflage im Liegestütz. Bei Lastwechseln gilt der jeweilige Phasentest.
// Bei den Bodenübungen trägt der Körper zusätzlich zu den Füßen.
export const liegeAuflage=['planche_vor','liege_breit','liege_schulter','liege_knie','liege_eng','liege_versetzt','liege_feder','langsitz_l','langsitz_v','flug_halb','flug_ganz','planche_tief','sturz_presse','sturz_halb','sturz_lang','sturz_raute','knie_druck']
export const lageAuflage=['kh_becken_ein','kh_becken_paar','kh_becken_quer','kh_becken_frosch','bruecke_tuch','boden_ueberkopf','bauch_schaukel','bauch_waage','superman_hub','schwimmen','kh_kaefer','bein_twist','hohl_schaukeln','kaefer_halb','hohl_halten','kobra_haende','rueck_ell','tisch_hub','rueck_lang','sitz_fersen_eng','klappe_seit','klappe_knie','klappe_lang','sitz_fersen_weit','crunch_querbein','aufsetzen_frei','crunch_handdruck','bein_doppelt','crunch_beinwechsel','crunch_graetsche','becken_lift_l','becken_roll','kh_strecken_boden','kh_strecken_ein','kh_crunch_brust','kh_frontal_boden','kh_blatt_boden','kh_boden_ein','kh_balance_boden','kh_bruecke_ein','kh_presse_sitz','kh_presse_knie','fahrrad_ruecken','handkreise','daumen_hoch','bruecke_standbein','kh_boden_presse','kh_bruecke_presse','kh_boden_fliegend','strandschere','tischlage']
const seitarm=['seite_hantel_bogen','seite_hantel_huefte','seite_beckenhub','seite_halten']
// Tragende Stellen je Bewegung. akt ist die arbeitende Seite.
// Hände, Unterarme, Knie, Becken und Schuhe werden einzeln verlangt.
const immer=()=>true,ruhig=akt=>!akt
const tragend={
  frosch_unterarm:{unterarm:immer,knie:immer,schuh:immer},
  ruecken_oeffnen:{becken:immer,schuh:ruhig},
  liege_bogen:{hand:immer,schuh:immer},
  liege_schreiben:{hand:immer,schuh:immer},
  kh_bauchbogen:{becken:immer,schuh:immer},
  kh_bauchhub:{becken:immer,schuh:immer},
  kh_beinseite:{becken:ruhig,schuh:ruhig}
}
const traegt=(pose,teil,akt,t)=>!!tragend[pose]?.[teil]?.(akt,t)
export const vierAuflage=[...Object.keys(tragend),...seitarm,'planke_lang','liege_fingerspitzen','gang_baer','planke_wechsel','planke_beinhub','planke_tippen','planke_diagonal','planke_anheben','stuetz_wippe','plank_zug','bergwechsel','handstand_v','knoechel_stuetz','maultierschub','fussruecken_schub','blatt_liegestuetz','blatt_vierkreis','handlast_vor','katze_kuh','kind_rund','handlast_hinten','knie_seithoch','hueftkreis_stuetz','diagonale_kontakt','hund_hoch','brust_aufdrehen']
const halbknie=['knie_aufdrehen','rueck_knie','kh_windknie','kh_presse_halb','kniestand_vor','kniestand_federn','wade_knie','kh_wade_knie']
const knieseite=(pose,s)=>(pose==='kh_windknie'||pose==='wade_knie'||pose==='kh_wade_knie')?-s:s
// Drei Auflagen im Halbkniestand. Die Schuhe werden separat in
// pruefeStuetzorte geprüft. Am hinteren Knie kommt Gewebedruck hinzu.
export function pruefeKniedruck(pose,s,stellung,ort,t){
  if(pose==='kh_knie_auf'){
    assert(t>=0&&t<=1,ort+' · Prüfzeit fehlt')
    const druck=stellung.boden.filter(d=>d.beruehrt)
    for(const seite of [s,-s]){
      const vorn=seite===s
      const knie=druck.find(d=>d.id==='bein'+seite)
      if(t<=(vorn?.05:.50))assert(knie&&knie.tiefe>0,ort+' · Kniedruck fehlt '+seite)
      if(t>=(vorn?.10:.55))assert(!knie,ort+' · Knie nicht abgehoben '+seite)
    }
    for(const d of druck){
      assert(d.id==='bein1'||d.id==='bein-1',ort+' · unerwartete Auflage '+d.id)
      assert(d.tiefe>0&&d.tiefe<.03,ort+' · Kontakt '+d.id)
      for(const schicht of [d.muskel,d.gesamt])
        assert(Math.abs(schicht.rest)<.0000002,ort+' · verschobenes Volumen '+d.id)
    }
    return
  }
  if(!halbknie.includes(pose))return
  const druck=stellung.boden.filter(d=>d.beruehrt)
  assert(druck.some(d=>d.id==='bein'+knieseite(pose,s)&&d.tiefe>0),ort+' · Kniedruck fehlt')
  for(const d of druck){
    assert(d.tiefe<.03,ort+' · Kontakt '+d.id)
    for(const ebene of [d.muskel,d.gesamt])
      assert(Math.abs(ebene.rest)<.0000002,ort+' · verschobenes Volumen '+d.id)
  }
}
function pruefeStuetzorte(haut,d,pose,s,t,sohlen,wo){
  const zwei=['bergwechsel','handstand_v','knoechel_stuetz','maultierschub','fussruecken_schub','blatt_liegestuetz','blatt_vierkreis','handlast_vor','katze_kuh','kind_rund','handlast_hinten','knie_seithoch','hueftkreis_stuetz','hund_hoch'].includes(pose)
  const knie=['knoechel_stuetz','fussruecken_schub','blatt_vierkreis','handlast_vor','katze_kuh','kind_rund','handlast_hinten','brust_aufdrehen'].includes(pose)
  const werte=[]
  for(const teil of d.seiten){
    const akt=teil.s===s
    const punkt=(name,p,abstand,re)=>werte.push({name:name+' '+teil.seite,p:p.clone().applyMatrix4(haut.matrixWorld),abstand,re,ok:false})
    if(pose==='kh_knie_auf'){
      // Erst setzt das vordere Bein auf, dann löst sich das hintere Knie.
      if(t<=(akt?.05:.50))punkt('Knie',teil.bein.K,.119,/^(lowerleg|upperleg)/)
      const kontakt=sohlen.has('foot_'+teil.seite)
      if(akt?t<=.05||t>=.50:t<=.65||t>=.95)assert(kontakt,wo+' · Schuhkontakt fehlt '+teil.seite)
      if(akt?t>=.10&&t<=.45:t>=.70&&t<=.90)assert(!kontakt,wo+' · Schritt nicht frei '+teil.seite)
      if(akt&&t>=.50)assert(teil.bein.fuss.angleTo(new Quaternion())<.001,wo+' · vordere Sohle nicht waagerecht')
    }
    if(halbknie.includes(pose)){
      const hinten=teil.s===knieseite(pose,s)
      if(hinten)punkt('Knie',teil.bein.K,.119,/^(lowerleg|upperleg)/)
      assert(sohlen.has('foot_'+teil.seite),wo+' · Schuhkontakt fehlt '+teil.seite)
      if(!hinten)assert(teil.bein.fuss.angleTo(new Quaternion())<.001,wo+' · vordere Sohle nicht waagerecht')
    }
    if(pose==='gang_baer'&&!baerschritt(t,akt,true)||zwei||['plank_zug','brust_aufdrehen'].includes(pose)&&!akt){
      punkt('Hand',teil.arm.W,.190,pose==='knoechel_stuetz'?/^finger/:/^(wrist|finger)/)
    }
    if(seitarm.includes(pose)&&!akt){
      punkt('Unterarm',teil.arm.E,.115,/^lowerarm/)
      assert(sohlen.size===1&&sohlen.has('foot_'+teil.seite),wo+' · seitliche Fußkante fehlt')
    }
    if(pose==='stuetz_wippe'){
      punkt('Hand',teil.arm.W,.190,/^(wrist|finger)/)
      assert(sohlen.has('foot_'+teil.seite),wo+' · Vorfuß fehlt '+teil.seite)
    }
    if(pose==='planke_anheben'){
      punkt('Unterarm',teil.arm.E,.115,/^lowerarm/)
      if(t===0)punkt('Knie',teil.bein.K,.119,/^(lowerleg|upperleg)/)
      assert(sohlen.has('foot_'+teil.seite),wo+' · Vorfuß fehlt '+teil.seite)
    }
    if(pose==='planke_lang'||pose==='liege_fingerspitzen'){
      for(let j=1;j<=5;j++)punkt('Kuppe '+j,teil.arm.W,.205,new RegExp('^finger'+j+'-3_'))
      assert(sohlen.has('foot_'+teil.seite),wo+' · Vorfuß fehlt '+teil.seite)
    }
    if(pose==='planke_tippen'){
      if(!akt||t===0)punkt('Hand',teil.arm.W,.190,/^(wrist|finger)/)
      assert(sohlen.has('foot_'+teil.seite),wo+' · Vorfuß fehlt '+teil.seite)
    }
    if(pose==='planke_diagonal'){
      if(!akt||t===0)punkt('Hand',teil.arm.W,.190,/^(wrist|finger)/)
      if(akt||t===0)assert(sohlen.has('foot_'+teil.seite),wo+' · Vorfuß fehlt '+teil.seite)
    }
    if(pose==='planke_beinhub'){
      punkt('Unterarm',teil.arm.E,.115,/^lowerarm/)
      if(!akt||t===0)assert(sohlen.has('foot_'+teil.seite),wo+' · tragender Vorfuß fehlt '+teil.seite)
    }
    if(pose==='planke_wechsel'){
      if(t===0||!akt&&t<=.4)punkt('Unterarm',teil.arm.E,.115,/^lowerarm/)
      if(t===1||akt&&t>=.4)punkt('Hand',teil.arm.W,.190,/^(wrist|finger)/)
      assert(sohlen.has('foot_'+teil.seite),wo+' · Vorfuß fehlt '+teil.seite)
    }
    if(traegt(pose,'hand',akt,t))punkt('Hand',teil.arm.W,.190,/^(wrist|finger)/)
    if(traegt(pose,'unterarm',akt,t))punkt('Unterarm',teil.arm.E,.115,/^lowerarm/)
    if(traegt(pose,'knie',akt,t))punkt('Knie',teil.bein.K,.119,/^(lowerleg|upperleg)/)
    if(traegt(pose,'becken',akt,t))punkt('Becken',teil.bein.H,.185,/^(root|pelvis|upperleg)/)
    if(traegt(pose,'schuh',akt,t))assert(sohlen.has('foot_'+teil.seite),wo+' · Schuhkontakt fehlt '+teil.seite)
    if(pose==='diagonale_kontakt'&&!akt)punkt('Unterarm',teil.arm.E,.115,/^lowerarm/)
    if(knie||['maultierschub','knie_seithoch','hueftkreis_stuetz'].includes(pose)&&(!akt||t===0)||
       pose==='diagonale_kontakt'&&akt||pose==='hund_hoch'&&t===0)punkt('Knie',teil.bein.K,.119,/^(lowerleg|upperleg)/)
    if(pose==='gang_baer'&&!baerschritt(t,akt,false)||knie||['plank_zug','blatt_liegestuetz','hund_hoch'].includes(pose)||
       ['maultierschub','knie_seithoch','hueftkreis_stuetz','bergwechsel','handstand_v'].includes(pose)&&!akt||pose==='diagonale_kontakt'&&akt)
      assert(sohlen.has('foot_'+teil.seite),wo+' · Schuhkontakt fehlt '+teil.seite)
  }
  const p=new Vector3()
  const {skinIndex,position}=haut.geometry.attributes
  for(let i=0;i<position.count;i++){
    haut.getVertexPosition(i,p).applyMatrix4(haut.matrixWorld)
    if(p.y>.001)continue
    const n=haut.skeleton.bones[skinIndex.getX(i)].name
    for(const f of werte)if(!f.ok&&f.re.test(n)&&p.distanceTo(f.p)<=f.abstand)f.ok=true
  }
  const fehlt=werte.filter(f=>!f.ok).map(f=>f.name)
  assert(!fehlt.length,wo+' · Hautkontakt fehlt '+fehlt.join(', '))
}

// Im Bodensitz tragen beide Gesäßhälften und die Schuhe. Die Arme
// sollen die Oberschenkel berühren, die Hände bleiben vor den Knien frei.
function pruefeBodensitz(haut,d,sohlen,wo){
  assert(sohlen.size===2,wo+' · Beide Füße müssen den Boden berühren')
  const {position,skinIndex}=haut.geometry.attributes
  const p=new Vector3(),ix=haut.geometry.index
  const bein=new Array(position.count)
  const seiten=d.seiten.map(({s,seite,bein:{H,K},arm:{W}})=>{
    assert(W.z>K.z,wo+' · Hand nicht vor dem Knie '+seite)
    return {s,seite,h:H.clone().applyMatrix4(haut.matrixWorld),sitz:false,nah:[],abstand:Infinity}
  })
  for(let i=0;i<position.count;i++){
    const name=haut.skeleton.bones[skinIndex.getX(i)].name
    if(!/^(root|upperleg|lowerarm)/.test(name))continue
    haut.getVertexPosition(i,p).applyMatrix4(haut.matrixWorld)
    for(const f of seiten){
      if(p.y<=.001&&p.x*f.s>.01&&p.distanceTo(f.h)<.185&&/^(root|upperleg)/.test(name))f.sitz=true
      if(!name.endsWith('_'+f.seite))continue
      if(name.startsWith('upperleg'))bein[i]=p.clone()
      if(name.startsWith('lowerarm'))f.nah.push(p.clone())
    }
  }
  const dreieck=new Triangle(),ziel=new Vector3()
  for(const f of seiten){
    assert(f.sitz,wo+' · Sitzkontakt fehlt '+f.seite)
    for(let i=0;i<ix.count&&f.abstand>=.001;i+=3){
      const a=bein[ix.getX(i)],b=bein[ix.getX(i+1)],c=bein[ix.getX(i+2)]
      if(!a||!b||!c||a.x*f.s<0)continue
      const rand=Math.max(a.distanceTo(b),a.distanceTo(c))+.001
      for(const q of f.nah){
        if(q.distanceToSquared(a)>rand*rand)continue
        dreieck.set(a,b,c).closestPointToPoint(q,ziel)
        f.abstand=Math.min(f.abstand,ziel.distanceTo(q))
      }
    }
    assert(f.abstand<.001,wo+' · Unterarmauflage fehlt '+f.seite)
  }
}

// Beim Rückstütz im Sitz tragen beide Sitzhälften, beide Schuhe und
// beide Handflächen. Die Handgelenke bleiben an derselben Stelle.
const sitzpunkte=new WeakMap()
function pruefeSitzstuetz(haut,d,sohlen,wo,t,s){
  assert(sohlen.size===2,wo+' · Beide Füße müssen den Boden berühren')
  const {position,skinIndex}=haut.geometry.attributes
  const p=new Vector3()
  if(!sitzpunkte.has(haut))sitzpunkte.set(haut,new Map())
  const start=sitzpunkte.get(haut)
  for(const f of d.seiten){
    const W=f.arm.W.clone().applyMatrix4(haut.matrixWorld)
    const H=f.bein.H.clone().applyMatrix4(haut.matrixWorld)
    const key=s+'/'+f.seite
    if(t===0)start.set(key,W.clone())
    assert(start.get(key).distanceTo(W)<.0001,wo+' · Hand wandert '+f.seite)
    assert(W.z<H.z&&f.arm.handY.z<-.5,wo+' · Hand zeigt nicht hinter den Körper '+f.seite)
    let sitzt=false
    for(let i=0;i<position.count&&!sitzt;i++){
      const name=haut.skeleton.bones[skinIndex.getX(i)].name
      if(!/^(root|upperleg)/.test(name))continue
      haut.getVertexPosition(i,p).applyMatrix4(haut.matrixWorld)
      if(p.y<=.001&&p.x*f.s>.01&&p.distanceTo(H)<.185)sitzt=true
    }
    assert(sitzt,wo+' · Sitzkontakt fehlt '+f.seite)
  }
}

function langsitzpunkte(haut,d,t,sohlen,wo){
  const p=new Vector3()
  const {skinIndex,position}=haut.geometry.attributes
  const punkte=d.seiten.map(o=>({name:o.seite,W:o.arm.W.clone().applyMatrix4(haut.matrixWorld),ok:false}))
  const frei=t===1
  for(let i=0;i<position.count;i++){
    const n=haut.skeleton.bones[skinIndex.getX(i)].name
    if(frei&&/^(root|upperleg|lowerleg)/.test(n)){
      haut.getVertexPosition(i,p).applyMatrix4(haut.matrixWorld)
      assert(p.y>.001,wo+' · zusätzliche Bodenlage '+n)
    }
    if(!/^(wrist|finger)/.test(n))continue
    haut.getVertexPosition(i,p).applyMatrix4(haut.matrixWorld)
    if(p.y>.001)continue
    for(const hand of punkte)if(n.endsWith('_'+hand.name)&&p.distanceTo(hand.W)<.19)hand.ok=true
  }
  for(const h of punkte)assert(h.ok,wo+' · Handkontakt fehlt '+h.name)
  if(frei)assert.equal(sohlen.size,0,wo+' · Füße nicht frei')
}

function baerschritt(t,aktiv,hand){
  const [a,b]=hand?(aktiv?[.05,.245]:[.51,.705]):(aktiv?[.73,.94]:[.27,.475])
  return t>a&&t<b
}

// Beim Frog Pump liegen die Sohlen einander gegenüber, beide äußeren
// Schuhkanten tragen auf der Matte. Die nächsten Punkte müssen im
// selben Höhen- und Längsbereich der beiden Sohlen liegen.
export function froschkontakt(haut,sohlen,wo){
 const ab=[]
 for(const s of [1,-1]){
   const seite=s===1?'L':'R',fuss=haut.skeleton.getBoneByName('foot_'+seite)
   const ort=sohlen.get(fuss.name)?.ort
   assert(ort&&ort.y>=-.00001&&ort.y<.0002,wo+' · seitlicher Auftritt fehlt')
   const aussen=ort.clone().applyMatrix4(fuss.matrixWorld.clone().invert()).x*s
   assert(aussen>.025,wo+' · Außenkante fehlt')
   const p=new Vector3(),reihe=[]
   fuss.getObjectByName('Schuh'+seite).traverse(o=>{
     if(!o.isMesh)return
     for(let j=0;j<o.geometry.attributes.position.count;j++){
       o.getVertexPosition(j,p).applyMatrix4(o.matrixWorld)
       assert(p.x*s>=0,wo+' · Sohlen überschneiden die Mitte')
       if(p.x*s<=.001)reihe.push(p.clone())
     }
   })
   assert(reihe.length,wo+' · Sohle zu weit von der Mitte')
   ab.push(reihe)
 }
 let d=Infinity
 for(const a of ab[0])for(const b of ab[1])d=Math.min(d,a.distanceTo(b))
 assert(d<=.001,wo+' · Sohlen zu weit auseinander')
 return d
}

export function pruefeKuppen(p,k,wo){
  assert(p.tief[0]>=.005&&p.fremd>.001,wo+' · Handballen oder Mittelglied liegt auf')
  for(let j=1;j<=5;j++)assert(tragt(p,j),wo+' · Kuppendruck fehlt '+j)
  assert(p.gesamt>.00042*k*k,wo+' · Fläche der Fingerkuppen zu klein')
}
