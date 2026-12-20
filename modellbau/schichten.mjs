import {MathUtils,Vector3,Uint8BufferAttribute} from 'three'

const v=()=>new Vector3()
const {smoothstep:weich,lerp,clamp}=MathUtils
const zustaende=new WeakMap()

// Materialkoordinaten der beiden Trainingsfiguren. Die Dicken sind
// regionale Modellannahmen in mm. Eine Schicht umfasst Epidermis und
// Dermis, die zweite das verschiebliche subkutane Polster. Der Leisten
// des Schuhs und die textile Hülle haben keinen eigenen Fettanteil.
function verteilung(haut){
  const {bones,boneInverses}=haut.skeleton
  const {skinIndex,position}=haut.geometry.attributes
  const ort=n=>v().setFromMatrixPosition(boneInverses[bones.findIndex(b=>b.name===n+'_L')].clone().invert())
  const [S,E,W,H,K,F]=['upperarm01','lowerarm01','wrist','upperleg01','lowerleg01','foot'].map(ort)
  const klein=haut.userData.hoehe_m<1.75
  const k=klein?.91:1
  const p=v(),delta=v()
  const achse=(a,b)=>{const u=b.clone().sub(a).normalize();return ()=>delta.subVectors(p,a).dot(u)/k}
  const oberarm=achse(E,S),unterarm=achse(W,E),bein=achse(K,H),unterschenkel=achse(F,K)
  const glocke=(t,d)=>Math.exp(-((t/d)**2))
  return i=>{
    p.fromBufferAttribute(position,i)
    p.x=Math.abs(p.x)
    const name=bones[skinIndex.getX(i)].name
    const hoehe=(p.y-H.y)/(S.y-H.y)
    const seit=p.x/k,vor=p.z/k
    let h,f,ruhe=false
    if(/^(finger|metacarpal|wrist)/.test(name)){
      const finger=name.startsWith('finger')
      h=finger?1.26:1.55
      f=finger?1.61:4.29
      ruhe=true
    }else if(/^(lowerarm|upperarm)/.test(name)){
      const t=unterarm(),o=oberarm()
      const band=weich(t,-.013,.16)
      const hinten=1-weich(vor,-.013,.051)
      const ober=weich(o,-.021,.106)
      h=lerp(1.43,1.67,band)
      f=lerp(2.1,klein?4.8:3.3,band)
      f=lerp(f,(klein?6.4:3.7)+hinten*(klein?3.4:1.88),ober)
      ruhe=t<.074
    }else if(/^(lowerleg|upperleg|foot)/.test(name)&&p.y<H.y+.024){
      const o=bein(),u=unterschenkel()
      const wade=glocke(u-.251,.123)
      const mitte=weich(o,.009,.246)
      const hinten=1-weich(vor,-.014,.04)
      h=lerp(1.39,1.72,Math.max(wade,mitte))
      f=2.8+wade*(klein?4.9:2.6)*(.62+.38*hinten)
      f=lerp(f,(klein?11.2:7.3)+hinten*(klein?4.43:2.65),mitte)
      f+=weich(o,.274,.434)*hinten*(klein?5.8:5.1)
    }else{
      const hinten=1-weich(vor,-.051,.015)
      const bauch=glocke(hoehe-.258,.263)*(1-hinten)
      const becken=glocke(hoehe-.013,.228)
      const rumpf=1-weich(hoehe,.771,1.057)
      const sitz=hinten*becken*glocke(seit-.084,.144)
      h=1.44+.71*hinten*glocke(hoehe-.717,.453)
      f=(klein?4.9:3.4)+(klein?3.3:2.3)*rumpf+(klein?5.6:4.1)*bauch
        +(klein?4.1:2.2)*becken+(klein?10.3:7.3)*sitz
      f=lerp(f,2.4,weich(hoehe,.954,1.197))
    }
    return {h,f,ruhe}
  }
}

// Material bleibt fest an den Hautpunkten. Auch getrennte Normalen
// an den Rändern der Kleidung müssen denselben Kontakt anzeigen.
// x,y sind die Ruhewerte. z trägt die momentane Belastungsrichtung.
// w speichert den verformten Dickenanteil bei freien Posen.
export function schichten(haut){
  const alt=zustaende.get(haut)
  if(alt)return alt
  const g=haut.geometry,{count}=g.attributes.position,lesen=verteilung(haut)
  const feld=new Uint8BufferAttribute(new Uint8Array(count*4),4,true)
  const a=feld.array
  const werte=new Array(count),orte=new Map(),position=g.attributes.position
  const p=v()
  for(let i=0;i<count;i++){
    const key=p.fromBufferAttribute(position,i).toArray().join('/')
    if(!orte.has(key))orte.set(key,{...lesen(i),umfeld:new Set()})
    werte[i]=orte.get(key)
  }
  // An der Grenzlinie zweier Regionen gibt es keinen Dickenversatz.
  // Glätten nur entlang benachbarter Dreiecke in der Bindepose.
  const ix=g.index.array
  for(let i=0;i<ix.length;i+=3)for(let j=0;j<3;j++){
    const a=werte[ix[i+j]],b=werte[ix[i+(j+1)%3]]
    a.umfeld.add(b);b.umfeld.add(a)
  }
  for(let pass=0;pass<5;pass++){
    for(const w of orte.values()){
      let h=0,f=0
      for(const q of w.umfeld){h+=q.h;f+=q.f}
      const t=w.umfeld.size?.58/w.umfeld.size:0
      w.haut=.42*w.h+h*t
      w.fett=.42*w.f+f*t
    }
    for(const w of orte.values()){w.f=w.fett;w.h=w.haut}
  }
  for(const w of orte.values()){
    w.dicke=(w.h+w.f)*.001
    w.haut=w.h*.001;w.fett=w.f*.001
    w.umfeld=null
  }
  for(let i=0;i<count;i++){
    const {h,f}=werte[i]
    a[4*i]=Math.round(255*h/3)
    a[4*i+1]=Math.round(255*f/26)
  }
  g.setAttribute('_unterhaut',feld)
  const druck=new Float32Array(count),versatz=new Float32Array(count)
  function binden(punkte){
    for(const p of punkte)p.schicht=api
  }
  function eintragen(p,kern,druckweg,seitlich,polsterweg){
    const material=werte[p.i]
    // Positive Wege tragen Material zum Rand, negative zeigen
    // lokale Kompression. Die Verkürzung des ganzen Muskelkörpers
    // zählt nicht als Kontakt zwischen zwei Oberflächen.
    const d=material.fett
    const anteil=Math.max(0,druckweg-kern)
    const last=druckweg/(.0026+material.dicke*.34)
    const breit=seitlich/(.00074+.14*d)
    const signal=Math.tanh(breit)-Math.tanh(last)
    const delta=polsterweg-anteil
    for(const i of p.ids){
      if(Math.abs(signal)>Math.abs(druck[i]))druck[i]=signal
      versatz[i]+=delta
    }
  }
  function anfang(){
    druck.fill(0);versatz.fill(0)
    for(let i=0;i<count;i++){a[4*i+2]=128;a[4*i+3]=128}
    feld.needsUpdate=true
  }
  function ende(){
    for(let i=0;i<count;i++){
      a[4*i+2]=Math.round(128+127*druck[i])
      a[4*i+3]=Math.round(128+127*clamp(versatz[i]/werte[i].fett,-.68,1))
    }
    feld.needsUpdate=true
  }
  function ablegen(nr){
    for(const [art,k] of [['_kontakt',2],['_polster',3]]){
      const name=art+Math.floor(nr/4)
      if(!g.attributes[name])g.setAttribute(name,new Uint8BufferAttribute(new Uint8Array(count*4).fill(128),4,true))
      const e=g.attributes[name].array
      for(let i=0;i<count;i++)e[4*i+nr%4]=a[4*i+k]
    }
  }
  const api={binden,eintragen,anfang,ende,ablegen,werte,feld}
  zustaende.set(haut,api)
  anfang()
  return api
}

// In die Nähe der Oberfläche tretende Muskelfasern berücksichtigen
// dasselbe Polster wie die Kontaktauflage. Auch beim Abspielen folgt
// die wirksame Dicke der Interpolation der zehn Oberflächenformen.
export function polsterdicken(haut){
  const g=haut.geometry,{_unterhaut:feld}=g.attributes
  if(!feld)return
  const aus=new Float32Array(feld.count),a=feld.array
  const ziele=haut.userData.hub?.map((_,i)=>g.attributes['_polster'+(i>>2)].array)
  return ()=>{
    if(ziele){
      aus.fill(0)
      for(const [j,z] of ziele.entries()){
        const w=haut.morphTargetInfluences[j]
        if(!w)continue
        for(let i=0;i<aus.length;i++)aus[i]+=(z[4*i+(j&3)]-128)*w
      }
    }
    for(let i=0;i<aus.length;i++){
      const delta=ziele?aus[i]:a[4*i+3]-128
      aus[i]=(.003*a[4*i]+.026*a[4*i+1]*(1+delta/127))/255
    }
    return aus
  }
}
