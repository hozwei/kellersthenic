// Rekonstruierte Fächer in Atlasachsen (mm). Der breite Rückenmuskel
// zieht von der thorakolumbalen Faszie und dem Beckenkamm über die
// seitliche Thoraxwand zur Vorderseite des Humerus. Der Rectus zieht
// von der Symphyse bis zur 5.–7. Rippe. Die Sehneninschriften sind
// abschnittsweise Einschnürungen des flachen Bauches.
const mischen=(a,b,t)=>a+(b-a)*t
const sanft=(u,a,b)=>{const t=Math.max(0,Math.min(1,(u-a)/(b-a)));return t*t*(3-2*t)}
function inZeile(p,y){
  let j=1
  while(j<p.length-1&&y>p[j][0])j++
  const a=p[j-1],b=p[j],t=(y-a[0])/(b[0]-a[0])
  return a.map((v,i)=>mischen(v,b[i],t))
}
const brustwand=[
 // Höhe, innen, außen, Rücken, Flanke, Dicke
 [890,6,36,1,-1,1.8],[937,5,109,6,24,3],[982,4,125,14,42,5],
 [1034,4,129,1,55,7],[1103,4,139,-9,57,9],[1154,4,148,-14,51,10],
 [1173,7,152,-16,48,10],[1193,55,153,-20,48,9],[1212,98,155,-10,49,10],
 [1234,128,157,22,57,7],[1255,147,160,52,68,4],[1274,166,176,81,84,2]
]
const beckenwand=[
  [793,14,146,5],[828,24,158,9],[891,38,179,12],[942,44,190,13],
  [985,47,197,15],[1043,51,205,15],[1084,58,208,16],[1121,71,205,14],[1156,81,202,9],[1181,79,199,3]
]
function ruecken(u,a){
  const y=mischen(890,1274,u)
  const [,l,r,b,v,d]=inZeile(brustwand,y)
  const t=(1+Math.cos(a))*.5
  const p=.68*t+.32*Math.sin(t*Math.PI*.5)
  const s=mischen(2.84,.93,sanft(y,1160,1240))
  const f=Math.pow(t,s)
  const h=d*Math.sin(a)*(.34+.68*sanft(t,0,.53))*.5
  const z=mischen(b,v,f)
  return [mischen(l,r,p)-h*f*.76,y,z+h*(1-.33*f)]
}
// Rückrechnung der Lage innerhalb des Fächers. Für die Führung an
// der Achsel bleiben Breite und Dicke getrennte Materialkoordinaten,
// auch wenn der Ansatz um die Längsachse des Humerus mitdreht.
export function faserband(x,y,z){
  const [,l,r,b,v]=inZeile(brustwand,Math.min(1274,y))
  const s=mischen(2.84,.93,sanft(y,1160,1240))
  let t=Math.max(0,Math.min(1,(x-l)/(r-l))),f,g
  for(let i=0;i<5;i++){
    const a=t*Math.PI*.5,k=Math.max(.001,t)
    const p=(r-l)*(.68*t+.32*Math.sin(a))+l
    const q=(v-b)*Math.pow(t,s)+b
    const u=(r-l)*(.68+.16*Math.PI*Math.cos(a)),w=(v-b)*s*Math.pow(k,s-1)
    f=((z-q)*u-(x-p)*w)/Math.hypot(u,w)
    g=(u*(x-p)+w*(z-q))/(u*u+w*w)
    t=Math.min(1,Math.max(0,t+g))
  }
  return [t,Math.max(-6,Math.min(6,f))]
}
function bauch(u,a){
  const y=mischen(793,1181,u)
  const [,w,z,d]=inZeile(beckenwand,y)
  const t=.5+.5*Math.cos(a),x=mischen(1.7,w,t)
  const linie=(v)=>Math.exp(-(((y-v-4*t)/5.5)**2))
  const schnitt=1-.46*(linie(982)+linie(1059)+linie(1118))
  return [x,y,z-6*t*t+.5*d*Math.sin(a)*schnitt]
}
// Innere schräge und quere Bauchmuskulatur zwischen Beckenkamm,
// Lumbalfaszie, Rippenbogen und Rektusscheide. Getrennte Schichten
// mit schmaler werdendem, aponeurotischem Vorderrand.
function seite(u,a,quer=false){
  const t=.5+.5*Math.cos(a)
  const rand=sanft(t,.04,.61)
  const tiefe=quer?7.3:0
  const y=mischen(835+101*rand+5*t,1125-49*t+20*Math.sin(t*Math.PI),u)
  const schmal=1-sanft(y,854,971)
  const winkel=mischen(.43-.16*schmal+.11*u,2.50-.10*u,t)
  const s=Math.sin(winkel),c=Math.cos(winkel)
  const breite=122+4*schmal+5*sanft(y,1031,1103)-tiefe
  const z=110-9*schmal
  const radius=75+6*u-13*schmal-tiefe
  const dicke=(quer?2.45:4.83)*Math.sin(a)*(.75+.25*Math.sin(u*Math.PI))
  return [(breite+dicke)*s,y,z+(radius+dicke)*c]
}
function quadratus(u,a){
  // Hintere Bauchwand vor der tiefen Rückenstreckermuskulatur.
  const y=907+170*u
  const x=mischen(73,52,u)+(18+4*u)*Math.cos(a)
  const z=53+4*Math.sin(u*Math.PI)+9*Math.sin(a)-.11*(x-62)
  return [x,y,z]
}
export function flaeche(id){
  const f=({9001:ruecken,9002:bauch,9004:seite,
    9005:(u,a)=>seite(u,a,true),9006:quadratus})[id]
  const xyz=[],ind=[],l=id===9006?20:id>9003?31:44,
    r=id===9002?22:id===9006?16:id>9003?62:34
  for(let i=0;i<=l;i++)for(let j=0;j<r;j++){
    xyz.push(...f(i/l,Math.PI*2*j/r))
    if(i===l)continue
    const a=i*r+j,b=i*r+(j+1)%r
    ind.push(a,b,a+r,a+r,b,b+r)
  }
  // Den gebogenen Querschnitt entlang der Dicke schließen.
  // Ein Fächer um einen Randpunkt würde eine gekrümmte Lamelle schneiden.
  for(let j=0;j<r/2;j++){
    const a=j,b=j+1,c=r-j-1,d=(r-j)%r
    if(a!==d)ind.push(d,b,a,l*r+d,l*r+a,l*r+b)
    if(b!==c)ind.push(d,c,b,l*r+d,l*r+b,l*r+c)
  }
  return {xyz,ind}
}
