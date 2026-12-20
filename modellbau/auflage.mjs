import {Vector3,Matrix4,Quaternion,MathUtils} from 'three'
import {schichten} from './schichten.mjs'
import {querschnitt} from './unterarm.mjs'
import {kopfkontakt} from './beruehrung.mjs'
import {verdraengen,hautspannung} from './polster.mjs'

const v=(...a)=>new Vector3(...a),q=()=>new Quaternion()
const weich=MathUtils.smoothstep
const rand=.000018
const gleiten=(x,b)=>x>=b?x:Math.max(0,x+b)**2/(4*b)

// Hautpunkte an den Materialgrenzen zusammenfassen. Die Bezugslage
// bleibt beim Wechsel von Stützseite oder Bewegungsphase erhalten.
function material(haut){
  const {position,normal,skinWeight,skinIndex}=haut.geometry.attributes
  const {bones}=haut.skeleton
  const alle=[],liste=[],karte=new Map(),flaechen=[]
  for(let i=0;i<position.count;i++){
    const bind=v().fromBufferAttribute(position,i),key=bind.toArray().join('/')
    let p=karte.get(key)
    if(!p){
      const name=bones[skinIndex.getX(i)].name
      const region=name.replace(/\d.*/,'').replace(/_[LR]$/,'')
      const s=bind.x<0?-1:1
      const gewichte=[]
      for(let j=0;j<4;j++)if(skinWeight.getComponent(i,j))
        gewichte.push([skinIndex.getComponent(i,j),skinWeight.getComponent(i,j)])
      p={i,name,region,s,bind,gewichte,ids:[],flaeche:0,ruhe:v().fromBufferAttribute(normal,i),glatt:v(),ort:v(),alt:v(),n:v(),sum:v(),m:new Matrix4()}
      karte.set(key,p)
      liste.push(p)
    }
    p.ids.push(i);alle.push(p)
  }
  const ix=haut.geometry.index.array
  for(let i=0;i<ix.length;i+=3)flaechen.push([alle[ix[i]],alle[ix[i+1]],alle[ix[i+2]]])
  const d=v(),e=v()
  for(const [a,b,c] of flaechen){
    const doppelt=d.subVectors(b.bind,a.bind).cross(e.subVectors(c.bind,a.bind)).length()
    a.flaeche+=doppelt;b.flaeche+=doppelt;c.flaeche+=doppelt
  }
  const schmal=i=>/^finger/.test(bones[i].name)&&!bones[i].name.startsWith('finger1-1')
  for(const p of liste){
    p.finger=p.gewichte.reduce((a,[i,w])=>a+(schmal(i)?w:0),0)
  }
  return {liste,flaechen}
}
function einlesen(liste,delta,mat){
  for(const p of liste){
    const e=p.m.elements
    e.fill(0)
    for(const [id,w] of p.gewichte){
      const a=mat[id].elements
      for(let i=0;i<16;i++)e[i]+=w*a[i]
    }
    p.ort.copy(p.bind).add(p.alt.fromArray(delta,3*p.i)).applyMatrix4(p.m)
    p.alt.copy(p.ort)
    p.w=0
  }
}
function normalen(liste,flaechen){
  const a=v(),b=v()
  for(const p of liste)p.n.setScalar(0)
  for(const [p,q,r] of flaechen){
    a.subVectors(q.ort,p.ort).cross(b.subVectors(r.ort,p.ort))
    p.n.add(a);q.n.add(a);r.n.add(a)
  }
  for(const p of liste)p.n.normalize()
}
function schreiben({geometry},liste,flaechen,delta,n){
  const a=v(),b=v(),c=v()
  for(const p of liste)if(p.ort.distanceToSquared(p.alt)>1e-14)p.w=1
  for(const p of liste)p.sum.setScalar(0)
  for(const [p,q,r] of flaechen){
    if(Math.max(p.w,q.w,r.w)===1){
      for(const i of [p,q,r])i.w=Math.max(.56,i.w)
    }
  }
  normalen(liste,flaechen)
  for(const [p,q,r] of flaechen){
    a.addVectors(q.n,r.n).add(p.n)
    p.sum.add(a);q.sum.add(a);r.sum.add(a)
  }
  const {normal}=geometry.attributes
  for(const p of liste){
    if(!p.w)continue
    const m=p.m.invert()
    const d=a.copy(p.ort).applyMatrix4(m).sub(p.bind)
    const neu=p.n.lerp(p.sum.normalize(),.31).transformDirection(m)
    for(const i of p.ids){
      d.toArray(delta,i*3)
      b.fromBufferAttribute(normal,i)
      c.fromArray(n,3*i).add(b).lerp(neu,p.w).normalize().sub(b).toArray(n,i*3)
    }
  }
}

// Die Streckung verteilt sich über beide Handwurzelreihen. Beim
// Abstützen darf die lineare Knochenmischung den Handrücken nicht
// in den Radius drücken. Um das Gelenkzentrum rotieren und die
// Polster über den Endgliedern mit ihren Ansatzpunkten mitnehmen.
function handwurzel(liste,profil,mat,k,nr,huelle=false){
  for(const s of [-1,1]){
    const {arm,ursprung,punkt,name}=profil[s].seite
    const streckung=weich(arm.handY.angleTo(arm.ua),.41,1.14)
    if(!streckung)continue
    const W=ursprung('wrist')
    const achse=W.clone().sub(ursprung('lowerarm01')).normalize()
    const radial=ursprung('finger2-1').sub(ursprung('finger5-1')).normalize()
    const lang=ursprung('finger3-1').sub(W).normalize()
    const dreh=id=>q().setFromRotationMatrix(mat[nr(name(id))])
    const unter=dreh('lowerarm02'),hand=dreh('wrist')
    const uID=nr(name('lowerarm02')),wID=nr(name('wrist'))
    const innen=arm.handY.clone().sub(arm.ua).normalize()
    const falte=arm.handY.clone().add(arm.ua).normalize()
    const quer=v().crossVectors(falte,innen).normalize()
    if(quer.dot(arm.handX)<0)quer.negate()
    const halb=arm.handY.angleTo(arm.ua)*.5
    const cs=Math.cos(halb),sn=Math.sin(halb),tg=sn/cs
    const laenge=arm.W.distanceTo(arm.E)/k
    const stuetz=weich(halb,.319,.566)*weich(arm.handZ.dot(arm.ua),.53,.91)
    const offen=weich(dreh('finger1-1').angleTo(hand),.175,.628)
    const a=punkt('finger1-2'),b=punkt('finger1-3')
    const daumen=b.clone().sub(a).normalize(),u=v(),d=v(),rot=q()
    for(const p of liste){
      if(p.s!==s)continue
      if(p.region==='wrist'||p.region==='lowerarm'){
        d.subVectors(p.bind,W)
        const x=d.dot(achse)
        const daumen=weich(d.dot(radial)/k,.013,.031)*weich(d.dot(lang)/k,-.005,.028)
        const feld=(1-weich(Math.abs(x),.082,.146))*streckung
        if(!feld)continue
        const w=p.gewichte.find(([j])=>j===wID)?.[1]||0
        const l=p.gewichte.find(([j])=>j===uID)?.[1]||0
        if(!huelle&&w&&l){
          rot.copy(unter).slerp(hand,w/(l+w))
          u.copy(d).applyQuaternion(rot).multiplyScalar(w+l)
          u.addScaledVector(d.clone().applyQuaternion(hand),-w)
          u.addScaledVector(d.applyQuaternion(unter),-l)
          p.ort.addScaledVector(u,feld*(1-daumen))
        }
        if(!huelle)continue
        // Im Schnitt quer zur Winkelhalbierenden läuft die volare
        // Kontur als Kreisbogen tangential in beide Segmente. Die
        // Strecksehnen legen sich dorsal in einen weicheren Bogen.
        d.subVectors(p.ort,arm.W).divideScalar(k)
        const seit=d.dot(quer),t=d.dot(falte),h=d.dot(innen)
        const a=Math.abs(t)
        const f=stuetz*weich(t,-.074,-.039)*(1-weich(t,.014,.042))
        if(f){
          const [breite,dicke]=querschnitt(1+Math.min(t+.018,0)/(cs*laenge),1)
          const palm=weich(t,-.018,.046)
          const volar=dicke+.0005+.006*palm
          const unten=a<volar*sn?-Math.sqrt(volar**2-t*t):a*tg-volar/cs
          const oben=(dicke-.0012*palm)/cs+Math.hypot(t,.010)*tg
          const mitte=(oben+unten)*.5
          const querachse=breite+.0145*palm
          const hachse=(oben-unten)*.5
          const r=seit-.0012
          const hoehe=h-mitte
          const rho=Math.hypot(r/querachse,hoehe/hachse)
          const rand=1-weich(seit,.026,.046)*weich(t,.002,.025)
          const diff=(1/Math.max(.23,rho)-1)*f*rand*k
          p.ort.addScaledVector(innen,diff*hoehe).addScaledVector(quer,diff*r)
        }
      }
      if(huelle&&stuetz&&(p.region==='wrist'||p.region==='finger')){
        // Längsgewölbe zwischen den Ballen frei lassen. Der
        // Kleinfingerballen stützt die ulnare Flanke der Mittelhand.
        d.subVectors(p.ort,arm.W).divideScalar(k)
        const x=d.dot(arm.handX),y=d.dot(arm.handY),z=d.dot(arm.handZ)
        const ulnar=.00345*Math.exp(-(((x+.028)/.018)**2+((y-.062)/.036)**2))
        const grund=.00248*Math.exp(-(((x+.014)/.044)**4+((y-.097)/.013)**2))
        const fuss=.00147*Math.exp(-(((x+.010)/.024)**2+((y-.012)/.021)**2))
        p.ort.addScaledVector(arm.handZ,(ulnar+grund+fuss)*k*stuetz*weich(z,.005,.015))
      }
      if(!huelle&&p.name.startsWith('finger1')){
        const t=d.subVectors(p.ort,b).dot(daumen)
        const ende=weich(t,-.024,-.004)*(1-weich(t,.014,.025))
        if(!ende)continue
        d.addScaledVector(daumen,-t)
        d.addScaledVector(arm.handZ,-Math.max(0,d.dot(arm.handZ)))
        p.ort.addScaledVector(d,.234*ende*Math.max(streckung,offen))
      }
    }
  }
}

// Für jeden Auflagebereich wird das verdrängte Volumen separat
// verschoben. Der Normalweg endet auf der Bodenebene, die Verschiebung
// der seitlichen Flanken liegt in deren Tangentialebene.
function boden(liste,flaechen,k){
  const felder=new Map(),ergebnis=[]
  // Die Ausweichrichtung folgt dem zusammenhängenden Polster.
  // Einzelne Normalen an den feinen Kanten zwischen den Fingern
  // dürfen benachbarte Punkte nicht gegeneinander schieben.
  const fingerflaechen=flaechen.filter(([a,b,c])=>a.finger||b.finger||c.finger)
  for(const p of liste)p.glatt.copy(p.n)
  const n=v()
  for(let i=0;i<6;i++){
    for(const p of liste)if(p.finger){p.sum.setScalar(0);p.nachbarn=0}
    for(const [a,b,c] of fingerflaechen){
      n.copy(a.glatt).add(b.glatt).add(c.glatt)
      a.sum.add(n);b.sum.add(n);c.sum.add(n)
      a.nachbarn+=3;b.nachbarn+=3;c.nachbarn+=3
    }
    for(const p of liste)if(p.finger&&p.nachbarn)p.glatt.copy(p.sum).divideScalar(p.nachbarn)
  }
  for(const p of liste){
    const hand=p.region==='finger'||p.region==='wrist'
    const knie=p.region==='upperleg'||p.region==='lowerleg'
    const bereich=hand?'hand':knie?'bein':p.region==='upperarm'||p.region==='lowerarm'?'arm':'rumpf'
    const id=bereich+p.s
    p.lager=id
    if(p.ort.y<.001*k&&!felder.has(id))felder.set(id,bereich)
  }
  for(const [id,bereich] of felder){
    const hand=bereich==='hand'
    const radius=k*(hand?.031:bereich==='arm'?.064:.115)
    let tiefe=0,beruehrt=0
    const ergebnisFeld=verdraengen(liste,flaechen,p=>{
      if(id!==p.lager||p.ort.y>=radius)return
      const f=hand?p.finger:0
      const r=MathUtils.lerp(radius,.016*k,f)
      const y=p.ort.y
      const weg=gleiten(rand-y,hand?.0011:.003)
      const normal=p.n.clone().lerp(p.glatt,weich(f,0,.33))
      const flanke=v(normal.x,0,normal.z).multiplyScalar(1-.65*f)
      const frei=weich(y,-.002*k,.38*r)*(1-weich(y,.43*r,r))
      const breit=flanke.clone().multiplyScalar(frei)
      const seitlich=flanke.multiplyScalar(frei*(1-weich(y,.31*r,.87*r)))
      const dicke=k*(hand?.006-.003*f:bereich==='arm'?.007:.011)
      if(y<=rand)beruehrt++
      tiefe=Math.max(tiefe,weg)
      return {normal,druck:v(0,weg,0),dicke,spannung:hand?.68:.51,breit,seitlich}
    })
    if(ergebnisFeld)ergebnis.push({id,tiefe,beruehrt,...ergebnisFeld})
  }
  return ergebnis
}
export function auflage(haut,klein){
  const {liste,flaechen}=material(haut)
  schichten(haut).binden(liste)
  const nr=Object.fromEntries(haut.skeleton.bones.map((b,i)=>[b.name,i]))
  const k=klein?.91:1
  const kopf=kopfkontakt(haut,k)
  let handband
  function entspannen(profil){
    return [1,-1].map(s=>{
      const {ursprung}=profil[s].seite
      const w=ursprung('wrist'),richtung=w.clone().sub(ursprung('lowerarm01')).normalize()
      const punkte=liste.filter(p=>p.s===s&&p.bind.distanceToSquared(w)<.134**2)
      const gruppe=new Set(punkte)
      const flanken=flaechen.filter(f=>f.every(p=>gruppe.has(p)))
      return hautspannung(punkte,flanken,.0085*k,p=>{
        if(p.region!=='wrist'&&p.region!=='lowerarm')return 0
        const l=p.bind.clone().sub(w).dot(richtung)/k
        return weich(l,-.094,-.046)*(1-weich(l,.008,.043))
      },p=>weich(Math.abs(p.clone().sub(w).dot(richtung)/k),.022,.052))
    })
  }
  function druecken(delta,n,mat,profil){
    einlesen(liste,delta,mat)
    handwurzel(liste,profil,mat,k,id=>nr[id])
    handband??=entspannen(profil)
    for(const [i,s] of [1,-1].entries()){
      const {arm}=profil[s].seite
      handband[i](.75*weich(arm.handY.angleTo(arm.ua),.41,1.14))
    }
    handwurzel(liste,profil,mat,k,id=>nr[id],true)
    normalen(liste,flaechen)
    const kontakt=boden(liste,flaechen,k)
    kontakt.kopf=kopf.druecken(liste,flaechen)
    schreiben(haut,liste,flaechen,delta,n)
    return kontakt
  }
  return {druecken,zurueck:kopf.zurueck}
}
