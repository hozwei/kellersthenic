import {Matrix4,Quaternion,Vector3,MathUtils,Euler} from 'three'
const v=(...a)=>new Vector3(...a)
const q=()=>new Quaternion()
const weich=MathUtils.smoothstep
const quer=(a,b)=>a.clone().addScaledVector(b,-a.dot(b)).normalize()

// Gelenkzentren und bewegte Bezugssysteme in Metern im Raum der Figur.
// Dreipunktketten bestimmen das Scharnier. Das dritte Freiheitsmaß am
// Unterarm ist die Drehung der Speiche um die radioulnare Achse.
export function bewegungsapparat(haut){
  const {bones,boneInverses}=haut.skeleton
  const nr=Object.fromEntries(bones.map((b,i)=>[b.name,i]))
  const bind=name=>v().setFromMatrixPosition(boneInverses[nr[name]].clone().invert())
  const raum=new Matrix4()
  const matrize=name=>raum.clone().multiply(bones[nr[name]].matrixWorld)
  const klein=haut.userData.hoehe_m<1.75
  const k=klein?.91:1
  const paare=[1,-1].map(s=>{
    const seite=s===1?'L':'R',name=a=>a+'_'+seite
    const ursprung=a=>bind(name(a))
    const daumen=ursprung('finger2-1').sub(ursprung('finger5-1'))
    const laengs=ursprung('finger3-1').sub(ursprung('wrist')).normalize()
    const handbreite=quer(daumen,laengs)
    const a=ursprung('lowerarm01').sub(ursprung('upperarm01'))
    const b=ursprung('wrist').sub(ursprung('lowerarm01'))
    const knochen=a.clone().cross(b).normalize().multiplyScalar(-s)
    return {s,seite,name,ursprung,laengs,handbreite,knochen}
  })

  return (ruhe=false)=>{
    const ort=ruhe?bind:name=>v().setFromMatrixPosition(matrize(name))
    const dreh=ruhe?q:name=>q().setFromRotationMatrix(new Matrix4().extractRotation(matrize(name)))
    raum.copy(haut.matrixWorld).invert()
    const unten=v(0,-1,0).applyQuaternion(dreh('root'))
    const rechts=v(1,0,0).applyQuaternion(dreh('root'))
    const vorne=v(0,0,1).applyQuaternion(dreh('root'))
    const brust=dreh('spine01'),ruecken=v(0,1,0).applyQuaternion(brust)
    const seiten=paare.map(({s,seite,name,ursprung,laengs,handbreite,knochen})=>{
      const punkt=a=>ort(name(a))
      const [S,E,W,H,K,F]=['upperarm01','lowerarm01','wrist','upperleg01','lowerleg01','foot'].map(punkt)
      const oa=E.clone().sub(S).normalize(),ua=W.clone().sub(E).normalize()
      const beugung=oa.angleTo(ua)
      const hand=dreh(name('wrist')),fuss=dreh(name('foot'))
      const handX=handbreite.clone().applyQuaternion(hand)
      const handY=laengs.clone().applyQuaternion(hand)
      const handZ=handY.clone().cross(handX).multiplyScalar(s)
      // Die Rotationsachse bleibt bei fast gestrecktem Arm definiert.
      const pol=knochen.clone().applyQuaternion(dreh(name('upperarm01')))
      const lateral=pol.lerp(ua.clone().cross(oa).normalize().multiplyScalar(s),weich(beugung,.02,.15)).normalize()
      const vorn=oa.clone().cross(lateral).multiplyScalar(s).normalize()
      const bauch=ua.clone().cross(lateral).multiplyScalar(s).normalize()
      const ulna=E.clone().addScaledVector(lateral,-.007*k)
      const kopf=E.clone().addScaledVector(lateral,.013*k).addScaledVector(ua,.0156*k)
      // Die Hand folgt dem Radius. Der Handwurzelpunkt liegt zwischen
      // den beiden distalen Enden, auch wenn sie ihre Seiten tauschen.
      const distal=W.clone().addScaledVector(ua,-.004*k)
      const achse=distal.clone().sub(kopf).normalize()
      const radial=quer(handX,achse)
      const uEnde=distal.clone().addScaledVector(radial,-.0107*k)
      achse.subVectors(uEnde,kopf).normalize()
      radial.copy(quer(handX,achse))
      const ende=distal.clone().addScaledVector(radial,.0106*k)
      const laenge=W.distanceTo(E)
      uEnde.sub(ulna).setLength(laenge-.0092*k).add(ulna)
      ende.sub(kopf).setLength(laenge-.0156*k).add(kopf)
      const rotation=Math.atan2(achse.dot(quer(lateral,achse).cross(radial)),lateral.dot(radial))
      const arm={S,E,W,oa,ua,lateral,vorn,bauch,beugung,handX,handY,handZ,hand,
        ulna,uEnde,kopf,ende,radial,achse,rotation,heben:oa.angleTo(ruecken.clone().negate())}

      const ob=K.clone().sub(H).normalize(),un=F.clone().sub(K).normalize()
      const winkel=ob.angleTo(un)
      const fussVorn=v(0,0,1).applyQuaternion(fuss)
      const seitenachse=quer(v(s,0,0).applyQuaternion(fuss),ob)
      const scharnier=ob.clone().cross(un).normalize().multiplyScalar(s)
      if(seitenachse.dot(scharnier)<0&&winkel<.14)scharnier.negate()
      const aussen=seitenachse.lerp(scharnier,weich(winkel,.035,.205)).normalize()
      const obVorn=ob.clone().cross(aussen).normalize().multiplyScalar(s)
      const unVorn=un.clone().cross(aussen).normalize().multiplyScalar(s)
      const lot=ob.clone().add(un).normalize()
      const front=lot.clone().cross(aussen).normalize().multiplyScalar(s)
      // Gleitlager vor dem Knie. Bei Beugung wandert die Kniescheibe
      // um die Oberschenkelrolle, die Patellasehne zieht zur Tibia.
      const femurX=aussen.clone().applyAxisAngle(ob,-s*.162*weich(winkel,.08,2.25))
      // Mittlerer Verlauf nach DeFrate et al. (2007), auf die
      // Referenzmaße übertragen. Der Abstand von Patellaspitze und
      // Tuberositas begrenzt die Winkelposition auf der Gleitrinne.
      const sehne=.0499+.0061*weich(winkel,0,Math.PI/6)
      const tiefe=klein?.022:.025,hoehe=.050
      const radius=(klein?.0448:.0453)-(klein?.0084:.0106)*weich(winkel,.42,1.875)
        +(klein?.00125:0)*Math.exp(-(((winkel-1.42)/.385)**2))
      const spitze=klein?.0156:.016
      const a2=tiefe*tiefe+hoehe*hoehe,b2=radius*radius+spitze*spitze
      const alpha=Math.acos(MathUtils.clamp((a2+b2-sehne*sehne)/(2*Math.sqrt(a2*b2)),-1,1))
        +Math.atan2(tiefe,hoehe)-Math.atan2(radius,spitze)
      const gleiten=un.clone().multiplyScalar(Math.cos(alpha)).addScaledVector(unVorn,Math.sin(alpha))
      const knieschild=gleiten.clone().cross(aussen).multiplyScalar(s)
      const patella=K.clone().addScaledVector(knieschild,k*radius)
      const spitzenpunkt=patella.clone().addScaledVector(gleiten,k*spitze)
      const ansatz=K.clone().addScaledVector(un,hoehe*k).addScaledVector(unVorn,tiefe*k)
      const bein={H,K,F,ob,un,obVorn,unVorn,fuss,fussVorn,winkel,aussen,lot,front,femurX,
        patella,ansatz,gleiten,knieschild,spitzenpunkt}
      return {s,seite,name,punkt,ursprung,arm,bein}
    })
    return {seiten,k,klein,unten,rechts,vorne,brust,ruecken,ort,dreh,bind,matrize}
  }
}

// Gekoppelte Rotation am Brustbein und am Schulterdach. Die Stellung
// des Schulterblatts bezieht sich auf den Brustkorb. Der Oberarm wird
// anschließend relativ zur bewegten Gelenkpfanne ausgerichtet.
export function schulterguertel(teil,s,hub,vor,drehung=hub*1.65,kippung=0,klein=false){
  const clavicula=teil('clavicle'),ac=teil('shoulder01')
  clavicula.rotation.set(-.19*hub,-s*vor,s*hub,'YZX')
  const oben=weich(drehung,.21,.797)
  const achse=v(-.728,0,s*.686)
  const blatt=q().setFromAxisAngle(achse,drehung+.04*oben)
    .premultiply(q().setFromAxisAngle(v(1),kippung-.115*oben))
    .premultiply(q().setFromAxisAngle(v(0,1),-s*vor*.78))
  // Die untere Spitze und der mediale Rand laufen auf dem gekrümmten
  // Brustkorb. Gegen Ende der Aufwärtsrotation flacht die Kippung ab.
  // Die Übergänge beziehen sich auf den jeweiligen Thoraxquerschnitt.
  const e=new Euler().setFromQuaternion(blatt,'YXZ')
  const grenze=(klein?.599:.441)-.214
  if(e.x<-.214)e.x=-.214-grenze*Math.tanh((-e.x-.214)/grenze)
  const obenrum=weich(drehung,.31,.89)
  e.z*=1-(klein?.099:.235)*obenrum
  e.y+=s*(klein?-.008:.035)*obenrum
  ac.quaternion.copy(clavicula.quaternion).invert().multiply(blatt.setFromEuler(e))
}
