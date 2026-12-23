import {Vector3} from 'three'
const v=()=>new Vector3()

// Ebene durch das wirkliche, bereits geformte Netz legen. Die Orientierung
// der Kanten ergibt den Flächeninhalt eines geschlossenen Schnittpolygons.
// Auch ein versetzter oder schief stehender Querschnitt wird so erfasst.
export function schnitte(haut,auswahl){
  const g=haut.geometry,{position,skinIndex}=g.attributes
  // Die inneren Muskelnetze sind bereits geformt und haben kein eigenes
  // Skelett. In diesem Fall über den Punktindex auswählen.
  const bones=haut.skeleton?.bones
  const punkte=[],nachID=[]
  for(let i=0;i<position.count;i++){
    if(!auswahl(bones?bones[skinIndex.getX(i)].name:null,i))continue
    punkte.push(nachID[i]={i,p:v(),x:0,y:0,t:0})
  }
  const flaechen=[],ix=g.index.array
  for(let j=0;j<ix.length;j+=3){
    const a=nachID[ix[j]],b=nachID[ix[j+1]],c=nachID[ix[j+2]]
    if(a&&b&&c)flaechen.push([a,b,c])
  }
  function lesen(){
    for(const a of punkte)haut.getVertexPosition(a.i,a.p)
  }
  function messen(start,n,x,y,orte){
    const schnitt=orte.map(t=>({t,x:Infinity,y:Infinity,X:-Infinity,Y:-Infinity,
      innen:-Infinity,aussen:Infinity,doppelt:0,umfang:0,dx:0,dy:0}))
    const d=v()
    for(const a of punkte){
      d.subVectors(a.p,start)
      a.t=d.dot(n);a.x=d.dot(x);a.y=d.dot(y)
    }
    for(const f of flaechen){
      const min=Math.min(f[0].t,f[1].t,f[2].t),max=Math.max(f[0].t,f[1].t,f[2].t)
      if(max<orte[0]||min>=orte.at(-1))continue
      for(const z of schnitt){
        const t=z.t
        if(t<=min)continue
        if(t>max)break
        let ax,ay,bx,by
        for(let i=0;i<3;i++){
          const a=f[i],b=f[(i+1)%3]
          if((a.t<t)===(b.t<t))continue
          const u=(t-a.t)/(b.t-a.t)
          const px=a.x+u*(b.x-a.x),py=a.y+u*(b.y-a.y)
          if(a.t<t){ax=px;ay=py}else{bx=px;by=py}
        }
        z.x=Math.min(z.x,ax,bx);z.X=Math.max(z.X,ax,bx)
        z.y=Math.min(z.y,ay,by);z.Y=Math.max(z.Y,ay,by)
        if((ax<0)!==(bx<0)){
          const h=ay+(by-ay)*ax/(ax-bx)
          z.innen=Math.max(z.innen,h)
          z.aussen=Math.min(z.aussen,h)
        }
        z.doppelt+=ax*by-bx*ay
        z.umfang+=Math.hypot(ax-bx,ay-by)
        z.dx+=ax-bx;z.dy+=ay-by
      }
    }
    for(const z of schnitt){
      z.breite=z.X-z.x
      z.hoehe=z.Y-z.y
      z.flaeche=.5*Math.abs(z.doppelt)
      z.luecke=Math.hypot(z.dx,z.dy)
      z.versatz=Math.hypot((z.x+z.X)*.5,(z.y+z.Y)*.5)
    }
    return schnitt
  }
  return {lesen,messen,punkte,flaechen}
}

// Fläche der Projektion auf den Boden. Nur den Teil jedes Dreiecks
// berücksichtigen, der bis auf einen halben Millimeter aufliegt.
export function handabdruck(flaechen,arm,k){
  const {W,handX,handY}=arm
  const grenze=.0005*k,p=v(),q=v()
  const feld={kleinfinger:0,daumen:0,wurzel:0,finger:0}
  const ebene=(a,b,z)=>z.lerpVectors(a,b,(grenze-a.y)/(b.y-a.y))
  function flaeche(a,b,c){
    return Math.abs((b.x-a.x)*(c.z-a.z)-(c.x-a.x)*(b.z-a.z))*.5
  }
  const mitte=v()
  for(const f of flaechen){
    let a=f[0].p,b=f[1].p,c=f[2].p
    const tief=Math.min(a.y,b.y,c.y)
    if(tief>grenze)continue
    mitte.copy(a).add(b).add(c).multiplyScalar(1/3).sub(W)
    const x=mitte.dot(handX)/k,t=mitte.dot(handY)/k
    if(t<-.021)continue
    const teil=t<.031?'wurzel':(t>.116||x>.065)?'finger':x<-.011?'kleinfinger':x>.011?'daumen':null
    if(!teil)continue
    if(Math.max(a.y,b.y,c.y)<=grenze){feld[teil]+=flaeche(a,b,c);continue}
    // Ein Punkt allein liegt auf einer Seite der Schnittebene.
    if((a.y>grenze)===(b.y>grenze))[a,c]=[c,a]
    else if((a.y>grenze)===(c.y>grenze))[a,b]=[b,a]
    const kappe=flaeche(a,ebene(a,b,p),ebene(a,c,q))
    feld[teil]+=a.y>grenze?flaeche(a,b,c)-kappe:kappe
  }
  return feld
}

export function armumfang(haut,seite){
  const netz=schnitte(haut,n=>n.endsWith('_'+seite)&&/^(lowerarm|wrist|finger|metacarpal)/.test(n))
  return (a,k,stuetz=false)=>{
    netz.lesen()
    const {ua,W,handY,handX,E}=a
    const x=handX.clone().addScaledVector(ua,-ua.dot(handX)).normalize()
    const y=v().crossVectors(ua,x)
    const l=E.distanceTo(W)
    const anteile=[.36,.40,.45,.50,.55,.60,.65,.70,.75,.80,.85,.90,.94]
    const unterarm=netz.messen(E,ua,x,y,anteile.map(t=>t*l))
    if(!stuetz)return {unterarm}
    const quer=ua.clone().add(handY).normalize(),oben=handY.clone().sub(ua).normalize()
    const seit=v().crossVectors(quer,oben).normalize()
    if(seit.dot(handX)<0)seit.negate()
    const handwurzel=netz.messen(W,quer,seit,oben,
      Array.from({length:13},(_,i)=>(i-8)*.005*k))
    return {unterarm,handwurzel,kontakt:handabdruck(netz.flaechen,a,k)}
  }
}

// Entlang der Schaftachse in Schritten von fünf Prozent messen.
// Die Randbereiche an Leiste, Achsel, Ellbogen, Knie und Schuh
// sind von einem zweiten Netzteil oder der benachbarten Beuge bedeckt.
function abschnitt(haut,seite,prefix,anfang,ende){
  const netz=schnitte(haut,n=>n.endsWith('_'+seite)&&n.startsWith(prefix))
  const anteile=Array.from({length:ende-anfang+1},(_,i)=>(i+anfang)/20)
  return (a,b,vorne)=>{
    netz.lesen()
    const n=b.clone().sub(a),l=n.length()
    n.normalize()
    const x=n.clone().cross(vorne).normalize(),y=x.clone().cross(n).normalize()
    return netz.messen(a,n,x,y,anteile.map(t=>t*l))
  }
}
export function gliedmassen(haut,seite){
  const wade=abschnitt(haut,seite,'lowerleg',4,17)
  const oberschenkel=abschnitt(haut,seite,'upperleg',6,16)
  const oberarm=abschnitt(haut,seite,'upperarm',7,14)
  return ({arm:a,bein:b})=>({
    Wade:wade(b.K,b.F,b.unVorn),
    Oberschenkel:oberschenkel(b.H,b.K,b.obVorn),
    Oberarm:oberarm(a.S,a.E,a.vorn)
  })
}

// Die Messung arbeitet mit dem fertig verformten Gewebe. Eine
// aufliegende Handfläche kann eine fehlende Fingerspitze nicht ersetzen.
export function fingerprobe(haut,seite){
 const g=haut.geometry.attributes
 const teil=i=>haut.skeleton.bones[g.skinIndex.getX(i)].name
 const netz=schnitte(haut,n=>n.endsWith('_'+seite)&&/^(metacarpal|wrist|finger)/.test(n))
 for(const p of netz.punkte){
   const z=/^finger([1-5])-([123])/.exec(teil(p.i))
   p.f=z?+z[1]:0;p.spitze=!!z&&(+z[2]===3)
 }
 const grenzpunkt=(a,b,h)=>new Vector3().lerpVectors(a,b,(h-a.y)/(b.y-a.y))
 function flaeche(tri,h){
   const poly=[]
   for(let i=0;i<3;i++){
     const a=tri[i].p,b=tri[(i+1)%3].p
     if(a.y<=h)poly.push(a)
     if((a.y<=h)!==(b.y<=h))poly.push(grenzpunkt(a,b,h))
   }
   if(poly.length<3)return 0
   let f=0
   const a=poly[0]
   for(let i=2;i<poly.length;i++){
     const b=poly[i-1],c=poly[i]
     f+=Math.abs((b.x-a.x)*(c.z-a.z)-(c.x-a.x)*(b.z-a.z))*.5
   }
   return f
 }
 return k=>{
   netz.lesen()
   const tief=Array(6).fill(Infinity),druck=Array(6).fill(0),flaechen=Array(6).fill(0)
   let fremd=Infinity,gesamt=0
   for(const a of netz.punkte){
     a.p.applyMatrix4(haut.matrixWorld)
     if(a.f&&!a.spitze){fremd=Math.min(fremd,a.p.y);continue}
     tief[a.f]=Math.min(tief[a.f],a.p.y)
     if(g._unterhaut.array[4*a.i+2]<127)druck[a.f]++
   }
   for(const tri of netz.flaechen){
     if(tri.every(a=>a.p.y>.0005*k))continue
     const f=tri[0].f
     if(!f||!tri.every(a=>a.f===f&&a.spitze))continue
     const delta=flaeche(tri,.0005*k)
     flaechen[f]+=delta;gesamt+=delta
   }
   if(!tief.every(Number.isFinite)||!Number.isFinite(fremd))throw Error('Kuppenmessung unvollständig')
   return {tief,druck,flaechen,gesamt,fremd}
 }
}
export function tragt(p,j){
 return p.tief[j]>=-.0001&&p.tief[j]<=.0002&&p.flaechen[j]>0&&p.druck[j]>0
}
