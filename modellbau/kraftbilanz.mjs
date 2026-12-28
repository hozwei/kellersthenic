// Stand: 23.12.2026
// Kräftebilanz einer ruhenden Haltung: Gibt es Kontaktkräfte, die Körpergewicht und Last im Gleichgewicht halten?
// Jeder Kontakt drückt längs seiner Normalen und hält quer dazu durch Haftung (Beiwert 0,5 wie an Wand und Boden).
// Ein Gurt (zug) zieht nur längs seiner Richtung, er kann nicht schieben und nicht quer halten.
// Ein umfasster fester Griff hält in jeder Richtung, eine Führung nur waagerecht und begrenzt.
// Kräfte in Vielfachen des Körpergewichts, Längen in m. Gelöst als nichtnegative Ausgleichsrechnung (Lawson und Hanson).
import {Vector3} from 'three'
export const HAFTUNG=.5
const EPS=1e-5

function gleichung(A,b,P){ // kleinste Quadrate über die Spalten in P
  const n=P.length,M=P.map((p,i)=>[...P.map((q,j)=>{let s=i===j?1e-12:0;for(let r=0;r<b.length;r++)s+=A[p][r]*A[q][r];return s}),A[p].reduce((s,x,r)=>s+x*b[r],0)])
  for(let i=0;i<n;i++){let p=i;for(let k=i+1;k<n;k++)if(Math.abs(M[k][i])>Math.abs(M[p][i]))p=k;[M[i],M[p]]=[M[p],M[i]];if(Math.abs(M[i][i])<1e-18)return null
    for(let k=0;k<n;k++)if(k!==i){const f=M[k][i]/M[i][i];for(let c=i;c<=n;c++)M[k][c]-=f*M[i][c]}}
  return M.map((z,i)=>z[n]/z[i])
}
export function nnls(A,b){
  const n=A.length,x=new Float64Array(n),P=[],rest=()=>b.map((v,r)=>v-P.reduce((s,p)=>s+A[p][r]*x[p],0))
  for(let runde=0;runde<4*n+20;runde++){
    const r=rest();if(Math.hypot(...r)<EPS)break
    let j=-1,g=1e-10;for(let i=0;i<n;i++)if(!P.includes(i)){let w=0;for(let k=0;k<b.length;k++)w+=A[i][k]*r[k];if(w>g){g=w;j=i}}
    if(j<0)break
    P.push(j)
    for(;;){
      const z=gleichung(A,b,P);if(!z)return {x,rest:Infinity}
      if(z.every(v=>v>1e-12)){P.forEach((p,i)=>x[p]=z[i]);break}
      let a=1;P.forEach((p,i)=>{if(z[i]<=1e-12)a=Math.min(a,x[p]/(x[p]-z[i]||1e-12))})
      P.forEach((p,i)=>x[p]+=a*(z[i]-x[p]));for(let i=P.length-1;i>=0;i--)if(x[P[i]]<=1e-11){x[P[i]]=0;P.splice(i,1)}
      if(!P.length)break
    }
  }
  return {x,rest:Math.hypot(...rest())}
}
// kontakte: [{ort,normale} | {ort,fest:true} | {ort,schiene:achse,grenze} | {ort,zug:richtung(,grenze)}], lasten: [{ort,gewicht}]
export function bilanz(kontakte,lasten){
  const m=lasten.reduce((s,l)=>s.addScaledVector(l.ort,l.gewicht),new Vector3()).divideScalar(lasten.reduce((s,l)=>s+l.gewicht,0)),A=[],grenzen=[],frei=[],k=new Vector3()
  const spalte=(ort,f,grenze)=>{k.subVectors(ort,m).cross(f);A.push([f.x,f.y,f.z,4*k.x,4*k.y,4*k.z]);grenzen.push(grenze??Infinity)}
  for(const c of kontakte){
    // Ein fester Griff hält in jeder Richtung: Seine Kräfte sind frei und werden vorab aus den Gleichungen herausgerechnet
    if(c.fest)for(const f of [new Vector3(1,0,0),new Vector3(0,1,0),new Vector3(0,0,1)]){k.subVectors(c.ort,m).cross(f);frei.push([f.x,f.y,f.z,4*k.x,4*k.y,4*k.z])}
    else if(c.zug)spalte(c.ort,c.zug,c.grenze)
    else if(c.schiene)for(const s of [1,-1])spalte(c.ort,c.schiene.clone().multiplyScalar(s),c.grenze)
    else{const n=c.normale,a=Math.abs(n.x)<.9?new Vector3(1,0,0):new Vector3(0,0,1),u=a.cross(n).normalize(),w=n.clone().cross(u);for(let i=0;i<8;i++){const q=i*Math.PI/4;spalte(c.ort,n.clone().addScaledVector(u,HAFTUNG*Math.cos(q)).addScaledVector(w,HAFTUNG*Math.sin(q)))}}
  }
  const achsen=[],ohne=s=>{const r=[...s];for(let lauf=0;lauf<2;lauf++)for(const q of achsen){const w=r.reduce((a,x,i)=>a+x*q[i],0);for(let i=0;i<6;i++)r[i]-=w*q[i]}return r}
  for(const s of frei){const r=ohne(s),l=Math.hypot(...r);if(l>1e-6)achsen.push(r.map(x=>x/l))}
  if(achsen.length)for(let i=0;i<A.length;i++)A[i]=ohne(A[i])
  const G=lasten.reduce((s,l)=>s+l.gewicht,0),loese=(dx,dz)=>{
    // Gewicht am gemeinsamen Schwerpunkt, um dx/dz verschoben: Moment -(d × G)
    const b=ohne([0,G,0,4*-dz*G*1,0,4*dx*G])
    const beschraenkt=grenzen.map((g,i)=>g<Infinity?i:-1).filter(i=>i>=0)
    if(!A.length)return Math.hypot(...b)<4e-4
    if(!beschraenkt.length)return nnls(A,b).rest<4e-4
    // Begrenzte Kräfte: Schlupf als eigene Zeile
    const Z=A.map((s,i)=>[...s,...beschraenkt.map(q=>q===i?1:0)]);for(const q of beschraenkt)Z.push([0,0,0,0,0,0,...beschraenkt.map(r=>r===q?1:0)])
    return nnls(Z,[...b,...beschraenkt.map(q=>grenzen[q])]).rest<4e-4
  }
  if(!loese(0,0))return -1
  let min=.3;for(const [x,z] of [[1,0],[-1,0],[0,1],[0,-1]]){let lo=0,hi=min;if(loese(x*hi,z*hi))continue;for(let i=0;i<9;i++){const s=(lo+hi)/2;loese(x*s,z*s)?lo=s:hi=s}min=Math.min(min,lo)}
  return min
}
// Höchstens so viele Punkte je Fläche, wie der Rand braucht: konvexe Hülle in der Ebene quer zur Normalen
export function rand(punkte,normale,anzahl=14){
  if(punkte.length<=anzahl)return punkte
  const a=Math.abs(normale.x)<.9?new Vector3(1,0,0):new Vector3(0,0,1),u=a.cross(normale).normalize(),w=normale.clone().cross(u),r=new Set()
  for(let i=0;i<anzahl;i++){const q=2*Math.PI*i/anzahl,d=u.clone().multiplyScalar(Math.cos(q)).addScaledVector(w,Math.sin(q));let b=null,m=-Infinity;for(const p of punkte){const s=p.dot(d);if(s>m){m=s;b=p}}r.add(b)}
  return [...r]
}
