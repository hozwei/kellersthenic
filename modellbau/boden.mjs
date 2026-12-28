import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {mergeGeometries,mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js'
import {deflateSync,crc32} from 'node:zlib'
import {v,node,box,mesh} from './bauen.mjs'
import {zeichen} from './zubehoer.mjs'

// Die Außenmaße des Kiesbetts sind aus den beiden Fotos geschätzt.
const breite=5.20,tiefe=4.40,rand=.16
const kiesY=.067
function zufall(seed){
  return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
}
function relief(x,z){
  return kiesY+.0021*Math.sin(x*11+z*4.2)*Math.cos(14*z-1.6*x)+.0016*Math.sin(x*26-14*z)
}
function stein(name,hell){
  return new T.MeshStandardMaterial({name,color:hell,roughness:.91,vertexColors:true})
}
export function aussenanlage(g,aufbau){
  const rng=zufall(12689)
  const rohre=node(g,'tolymp_cross',1.125,kiesY-.012,-.196)
  aufbau(rohre)
  const boden=node(g,'Kiesplatz')
  node(g,'Standpunkt',-1.77,kiesY+.0086,1.655)
  box(boden,0x646263,breite-.009,.048,tiefe-.009,0,.024,0,.004)
  box(boden,0x928a7f,breite-2*rand,.059,tiefe-2*rand,0,.0295,0,.003)
  const granit=node(boden,'Granitumrandung')
  const steine=[]
  for(const s of [-1,1]){
    for(const quer of [true,false]){
      const lang=quer?breite:tiefe-2*rand
      const anzahl=quer?29:23
      let von=-lang/2
      for(let j=0;j<anzahl;j++){
        const bis=lang*((j+1)/anzahl-.5)+(j===anzahl-1?0:(rng()-.5)*.021)
        const m=(von+bis)/2,b=bis-von-.004
        const h=.085+.006*(rng()-.5)
        const x=quer?m:s*(breite-rand)/2,z=quer?s*(tiefe-rand)/2:m
        const stein=new RoundedBoxGeometry(quer?b:rand,h,quer?rand:b,1,.008+.005*rng())
        const {position,uv}=stein.attributes
        const farbwert=.66+.32*rng(),tint=.945+.09*rng(),farben=[]
        const du=rng(),dv=rng()
        for(let i=0;i<position.count;i++){
          const px=position.getX(i),py=position.getY(i),pz=position.getZ(i)
          const u=uv.getX(i),w=uv.getY(i)
          uv.setXY(i,du+.63*u,dv+.63*w)
          const f=farbwert*(.92+.08*Math.sin((px+x)*30+pz*10+z))*(.74+.26*T.MathUtils.smoothstep(py,0,.036))
          farben.push(Math.min(1,f*tint),f,Math.min(1,f/tint))
        }
        stein.setAttribute('color',new T.Float32BufferAttribute(farben,3))
        stein.rotateY(.009*(rng()-.5)).translate(x,h/2,z)
        steine.push(stein)
        von=bis
      }
    }
  }
  const kanten=mergeVertices(mergeGeometries(steine),.00001)
  kanten.computeTangents()
  mesh(granit,kanten,stein('Granit',0xffffff)).name='Randsteine'
  const w=breite-2*rand+.009,d=tiefe-2*rand+.009
  const flaeche=new T.PlaneGeometry(w,d,132,109).rotateX(-Math.PI/2)
  const {position,uv}=flaeche.attributes
  const punkte=[]
  rohre.traverse(o=>{
    if(o.name.includes('pfosten'))punkte.push([rohre.position.x+o.position.x,rohre.position.z+o.position.z])
    if(o.name.startsWith('Barren_'))punkte.push([rohre.position.x+o.position.x,rohre.position.z+o.position.z-1.5])
  })
  const farben=[]
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),z=position.getZ(i)
    position.setY(i,relief(x,z)+.0038*(rng()-.5))
    uv.setXY(i,x/.58+.018*Math.sin(z*12+x),z/.58+.014*Math.sin(x*15-z*3))
    const randabstand=Math.min(w/2-Math.abs(x),d/2-Math.abs(z))
    const abstand=Math.min(...punkte.map(([a,b])=>Math.hypot(a-x,b-z)))
    const schatten=(.51+.49*T.MathUtils.smoothstep(randabstand,0,.059))*
      (.33+.67*T.MathUtils.smoothstep(abstand,.019,.147))
    const ton=schatten*(.90+.035*Math.sin(x*8-2.6*z)+.115*(rng()-.5))
    farben.push(ton,ton,ton)
  }
  flaeche.setAttribute('color',new T.Float32BufferAttribute(farben,3))
  flaeche.computeVertexNormals()
  flaeche.computeTangents()
  mesh(boden,flaeche,stein('Kies',0xffffff)).name='Kiesschuettung'
  // Größere Steine als echte Geometrie, in einer gemeinsamen Geometrie gebündelt.
  const kiesel=mergeVertices(new T.IcosahedronGeometry(1,0).deleteAttribute('uv').deleteAttribute('normal'))
  const coords=[],palette=[],index=[]
  const farbton=new T.Color()
  const belegt=[]
  for(let j=0;j<2500;){
    const x=(rng()-.5)*(w-.044),z=(rng()-.5)*(d-.044),r=.004+rng()*.007
    // Einschließlich Streckung und unregelmäßiger Oberfläche Platz lassen.
    const radius=1.35*r
    if(punkte.some(([u,v])=>Math.abs(x-u)<.05+radius&&Math.abs(z-v)<.05+radius))continue
    if(belegt.some(([u,v,s])=>(x-u)**2+(z-v)**2<(s+radius)**2))continue
    belegt.push([x,z,radius])
    j++
    const a=pi2*rng(),p=v(),albedo=[0xb8a993,0xd4cdc0,0x998e80,0xa39e94,0x7d7772,0xdfd7c7,0xb8b0a1]
    farbton.setHex(albedo[Math.floor(albedo.length*rng())])
    const offset=coords.length/3,ratio=.67+rng()*.52
    for(let i=0;i<kiesel.attributes.position.count;i++){
      p.fromBufferAttribute(kiesel.attributes.position,i).multiplyScalar(r*(.8+.33*rng()))
      p.y*=.63;p.x*=ratio
      p.applyAxisAngle(v(0,1,0),a)
      coords.push(x+p.x,relief(x,z)+p.y-.001,z+p.z)
      const licht=p.y>0?.94:.57
      palette.push(farbton.r*licht,farbton.g*licht,farbton.b*licht)
    }
    for(let n of kiesel.index.array)index.push(n+offset)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(coords,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(palette,3))
  geo.setIndex(index);geo.computeVertexNormals()
  mesh(boden,geo,stein('Kiesel',0xffffff)).name='Kieselsteine'
}

const pi2=2*Math.PI
// RGB-PNG ohne externe Bilddateien. Ein reproduzierbares, nahtloses Feld
// erzeugt Grundfarbe und Normalen für die feinen Kiesel und Granitkristalle.
function png(n,bytes){
  function u32(i){const b=Buffer.alloc(4);b.writeUInt32BE(i);return b}
  function block(name,inhalt){
    const daten=Buffer.concat([Buffer.from(name),inhalt])
    return Buffer.concat([u32(inhalt.length),daten,u32(crc32(daten))])
  }
  const raster=Buffer.alloc(n*(1+n*3))
  for(let j=0;j<n;j++)raster.set(bytes.subarray(3*n*j,3*n*(j+1)),j*(1+n*3)+1)
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
    block('IHDR',Buffer.concat([u32(n),u32(n),Buffer.from([8,2,0,0,0])])),
    block('IDAT',deflateSync(raster)),block('IEND',Buffer.alloc(0))])
}
function korn(granit){
  const n=granit?256:512,zahl=granit?94:49,rng=zufall(granit?1976:27351)
  const zellen=Array.from({length:zahl*zahl},()=>[.06+rng()*.88,.06+rng()*.88,rng(),rng(),rng()])
  const werte=new Uint8ClampedArray(n*n*3),hoehen=new Float32Array(n*n)
  for(let iy=0;iy<n;iy++)for(let ix=0;ix<n;ix++){
    const x=ix*zahl/n+.046*(rng()-.5),y=iy*zahl/n+.046*(rng()-.5)
    let d1=9,d2=9,zelle
    for(let a=Math.floor(y)-2;a<=Math.floor(y)+2;a++)for(let b=Math.floor(x)-2;b<=Math.floor(x)+2;b++){
      const teil=zellen[(a+zahl)%zahl*zahl+(b+zahl)%zahl]
      const d=(x-b-teil[0])**2+(y-a-teil[1])**2
      if(d<d1){d2=d1;d1=d;zelle=teil}
      else if(d<d2)d2=d
    }
    const j=iy*n+ix,abstand=Math.sqrt(d2)-Math.sqrt(d1)
    const glanz=T.MathUtils.smoothstep(abstand,.0,.22)
    const ton=zelle[2],variation=rng()-.5
    if(granit){
      const f=ton<.12?48:ton>.91?198:92+70*zelle[3]
      werte[3*j]=f+variation*52
      werte[3*j+1]=f+3+variation*52
      werte[3*j+2]=f+6+variation*52
      hoehen[j]=.12*zelle[4]+.11*variation
    }else{
      const kante=.65+.35*glanz
      const hell=(133+96*Math.sqrt(ton)+variation*21)*kante
      const waerme=(zelle[3]-.24)*31
      werte[j*3]=hell+waerme*.51
      werte[j*3+1]=hell-2
      werte[j*3+2]=hell-8-waerme
      hoehen[j]=.05*variation+(.77+.49*zelle[4])*Math.sqrt(Math.min(1,abstand*2.15))
    }
  }
  const normal=new Uint8ClampedArray(n*n*3)
  const at=(x,y)=>hoehen[(n+y)%n*n+(n+x)%n]
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const q=v(at(x-1,y)-at(x+1,y),at(x,y+1)-at(x,y-1),.85).normalize()
    normal.set(q.multiplyScalar(127).addScalar(128).toArray(),(y*n+x)*3)
  }
  return [png(n,werte),png(n,normal)]
}

// Im Node-Build die prozeduralen Texturen direkt in den GLB-Binärblock
// einbetten, damit sowohl die Vorschau als auch der Download unabhängig sind.
function maserung(){
  const n=512,farbe=new Uint8ClampedArray(n*n*3),rng=zufall(117)
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const u=x/n,v=y+.87*Math.sin(10*u+y*.047)+2.4*Math.cos(4*u-y*.026)
    const f=6*Math.sin(v*.68)+4*Math.cos(v*.19)+5*Math.sin(2.4*v)+15*(rng()-.5)
    farbe.set([237+f,200+1.12*f,160+1.25*f],3*(y*n+x))
  }
  return [png(n,farbe)]
}
// Zweifarbige, stilisierte Play-Motive und die Webstruktur der mittigen Line.
function druck(gewebe){
  const n=gewebe?128:1024,rng=zufall(827),bild=new Uint8ClampedArray(n*n*3)
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    let i=3*(y*n+x)
    if(gewebe){
      const f=7*Math.cos((x+y)*Math.PI/4)+5*Math.sin((x-y)*Math.PI/4)+9*rng()
      bild.set([30+f,34+f,40+f],i)
      continue
    }
    const linie=y+4*Math.sin(x*.008+y*.03)
    const holz=14*(rng()-.5)+4*Math.cos(linie*.25)+6*Math.sin(linie*.76)
    let ton=[210+holz,157+holz,101+holz]
    const col=Math.floor((x-168)/83),reihe=Math.floor(y/205)
    if(col>=0&&col<7&&reihe!==2){
      const art=(col*3+reihe*2)%7
      const u=(y%205-101)/87,v=((x-168)%83-41)/34
      const kreis=(a,b,c,d=c)=>((u-a)/c)**2+((v-b)/d)**2<1
      const augen=kreis(-.23,-.09,.064)||kreis(.23,-.09,.064)
      const punkte=(Math.sin(u*19)*Math.sin(v*18)>.69)
      const beine=Math.abs(Math.abs(u)-.32)<.03&&v>.34&&v<.80
      const rand=Math.abs(u)>.71&&Math.abs(v)>.64&&Math.abs((u+.8)*(v-.76))<.002
      const mund=kreis(0,.12,.19,.12)&&!kreis(0,.08,.19,.12)
      let druck=false
      switch(art){
        case 0: druck=kreis(0,-.05,.74,.72)&&!(v<-.3&&punkte)||beine;break
        case 1: druck=kreis(0,-.17,.92,.6)&&v<.18&&!punkte||Math.abs(u)<.23&&v>.23&&v<.74&&Math.cos(35*v)>-.35;break
        case 2: druck=kreis(0,0,.8)&&!kreis(0,-.43,.68)&&!punkte;break
        case 3: druck=kreis(0,0,.47,.43)||Math.abs(v+.41)<.26&&Math.abs(u)<.94&&Math.abs(u)>.4&&Math.abs(u)<.53-v||beine;break
        case 4: druck=kreis(0,0,.57)||kreis(0,0,.84)&&Math.sin(17*Math.atan2(u,v))>0;break
        case 5: druck=kreis(0,0,.73,.55)&&v>-.3||beine||Math.abs(u)<.035&&v>-.68&&v<0||kreis(0,-.65,.18);break
        case 6: druck=kreis(0,0,.6,.75)&&Math.cos(29*v)>-.28||kreis(.7,-.54,.15)||kreis(-.76,.37,.11)
      }
      if((druck&&!augen&&!mund)||rand)ton=[26,43,59]
    }
    bild.set(ton,i)
  }
  return [png(n,bild)]
}
// Oberflächen des Zubehörs (zubehoer.mjs). Die Bilder sind hell und tönen die Farbe des Materials nur ab, die Höhen ergeben das Relief.
const stoffarten={
  Kork:{n:384,tief:1.1},Birke:{n:512},Sperrkante:{n:128},Noppen:{n:256,tief:5.5},Neopren:{n:128,tief:.5},Webgurt:{n:128,tief:2.6},Filz:{n:192,tief:.9},
  Feingummi:{n:192,tief:1},Narbung:{n:192,tief:.55},'Narbung schwarz':{n:192,tief:.55},'Narbung hell':{n:192,tief:.55},
  Gumminarbung:{n:256,tief:3.2},'Etikett Gorilla':{n:512,tief:.6},Griffraster:{n:128,tief:3.4},'Gewicht 3':{n:256,tief:1.2},'Gewicht 5':{n:256,tief:1.2}
}
function stoffbild(name){
  const {n,tief}=stoffarten[name],rng=zufall(4211+name.length*97),farbe=new Uint8ClampedArray(n*n*3),hoehen=new Float32Array(n*n),w=Math.PI*2/n
  // Nahtloses, weiches Rauschen: zufälliges Gitter mit z Zellen je Seite
  const feld=z=>{const g=Float32Array.from({length:z*z},()=>rng());return (x,y)=>{const u=x/n*z,q=y/n*z,i=Math.floor(u),j=Math.floor(q),a=u-i,b=q-j,f=a*a*(3-2*a),h=b*b*(3-2*b),G=(k,l)=>g[((l%z+z)%z)*z+(k%z+z)%z];return (G(i,j)*(1-f)+G(i+1,j)*f)*(1-h)+(G(i,j+1)*(1-f)+G(i+1,j+1)*f)*h}}
  let zellen=null,zellen_text=null
  if(name==='Kork'){const z=42;zellen={z,p:Array.from({length:z*z},()=>[rng(),rng(),rng(),rng()])}}
  const grob=feld(name==='Birke'?5:9),mittel=feld(name==='Birke'?11:26),fein=feld(Math.floor(n/3))
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    let r=1,g=1,b=1,h=0;const k=rng()-.5
    if(zellen){
      const {z,p}=zellen,u=x/n*z,q=y/n*z;let d1=9,d2=9,t
      for(let j=Math.floor(q)-1;j<=Math.floor(q)+1;j++)for(let i=Math.floor(u)-1;i<=Math.floor(u)+1;i++){const c=p[((j%z+z)%z)*z+(i%z+z)%z],d=Math.hypot(u-i-c[0],q-j-c[1]);if(d<d1){d2=d1;d1=d;t=c}else if(d<d2)d2=d}
      const rand=Math.min(1,(d2-d1)*3.2),ton=t[2]<.12?.5+.18*t[3]:.74+.26*t[3],m=ton*(.82+.18*rand)+.05*k
      r=m;g=m*(t[2]<.12?.9:.985);b=m*(t[2]<.12?.84:.96);h=.55*rand+.35*t[3]-(t[2]<.12?.35:0)
    }else if(name==='Birke'){
      // Fladern und feine Fasern entlang x
      const zug=y+26*grob(x*.35,y*1.6)+7*mittel(x*.5,y*2),ring=.5+.5*Math.sin(zug*w*19),faser=fein(x*.06,y*1.9)
      const m=.93+.05*ring-.06*Math.pow(faser,3)+.018*k+.03*(grob(x,y)-.5);r=m;g=m*.985;b=m*.95
    }else if(name==='Sperrkante'){
      const lage=Math.floor(y/n*9),m=(lage%2?.68:.98)+.1*(fein(x,lage*9)-.5)+.05*k;r=m;g=m*(lage%2?.92:.99);b=m*(lage%2?.82:.95)
    }else if(name==='Noppen'){
      // Fischgrät aus schrägen Stegen, vier Reihen je Kachel
      const reihe=y/n*4,i=Math.floor(reihe),a=reihe-i,s=((x/n*8+(i%2?a:1-a))%1+1)%1,steg=Math.min(1,Math.max(0,(.36-Math.abs(s-.5))*9)),fuge=Math.min(1,Math.min(a,1-a)*16)
      h=steg*fuge;const m=.36+.64*h+.04*k;r=g=b=m;h+=.03*k
    }else if(name==='Webgurt'){
      const i=Math.floor(x/n*8),j=Math.floor(y/n*8),a=x/n*8-i,c=y/n*8-j,oben=(i+j)%2;h=oben?Math.sin(a*Math.PI)*(.75+.25*Math.sin(c*Math.PI)):.7*Math.sin(c*Math.PI)*(.75+.25*Math.sin(a*Math.PI));const m=.6+.4*h+.05*k;r=g=b=m
    }else if(name==='Griffraster'){
      // Feine rechteckige Noppen, 5 × 4 je Kachel
      const a=x/n*5%1,c=y/n*4%1,e=Math.min(1,Math.max(0,(Math.min(a,1-a)-.09)*9))*Math.min(1,Math.max(0,(Math.min(c,1-c)-.09)*9));h=e;const m=.5+.5*e+.05*k;r=g=b=m
    }else if(name.startsWith('Gewicht')){
      // Weiße Zahl über KG auf genarbtem Gummi. Feld 26 × 56 mm
      const u=x/n*26,q=y/n*56,L=name.endsWith('3')?[[7,12.5,8,9.2],[8,9.2,11,7.4],[11,7.4,15,7.4],[15,7.4,18,9.4],[18,9.4,18.4,13],[18.4,13,17,16.4],[17,16.4,13.6,18],[13.6,18,17.4,19.8],[17.4,19.8,18.8,23.4],[18.8,23.4,18.2,27.4],[18.2,27.4,15,29.6],[15,29.6,11,29.6],[11,29.6,7.8,27.6],[7.8,27.6,7,24]]:[[18,7.6,8.6,7.6],[8.6,7.6,8,17],[8,17,11.4,15.4],[11.4,15.4,15.4,15.8],[15.4,15.8,18.2,18.4],[18.2,18.4,18.8,22.6],[18.8,22.6,18,27],[18,27,15,29.6],[15,29.6,11,29.6],[11,29.6,7.8,27.6],[7.8,27.6,7,24.4]],K=[[5.4,37.2,5.4,47.6],[10.8,37.2,5.8,42.8],[7.4,41.4,11,47.6],[21,39.8,19.4,37.6],[19.4,37.6,16.4,37.6],[16.4,37.6,14.6,40],[14.6,40,14.6,44.8],[14.6,44.8,16.4,47.2],[16.4,47.2,19.4,47.2],[19.4,47.2,21,45.4],[21,45.4,21,42.8],[21,42.8,18.4,42.8]]
      const nah=(A,w)=>Math.min(...A.map(([a,c,e,f])=>{const X=e-a,Y=f-c,t=Math.max(0,Math.min(1,((u-a)*X+(q-c)*Y)/(X*X+Y*Y)));return Math.hypot(u-a-t*X,q-c-t*Y)-w})),weiss=Math.max(0,Math.min(1,.5-Math.min(nah(L,2.35),nah(K,1.45))*5)),z=mittel(x,y)*.5+fein(x,y)*.5,m=.142+.05*z
      h=weiss>.5?.6:z;r=m+(.93-m)*weiss;g=m+(.935-m)*weiss;b=m*1.05+(.94-m)*weiss
    }else if(name==='Etikett Gorilla'){
      // Schild 85 × 33 mm, schmale weiße Großbuchstaben auf schwarzem Gewebe
      if(!zellen_text){zellen_text=[];const text='GORILLA SPORTS',breit=[...text].map(c=>c===' '?3.6:c==='I'?3.6:7),summe=breit.reduce((a,c)=>a+c,0)-2,ex=76/summe,ey=20/7;let x0=0;for(const [i,c] of [...text].entries()){for(const zug of (zeichen[c]??'').split('|').filter(Boolean)){const p=zug.replace(/^00 /,'').trim().split(/\s+/).map(Number);for(let j=2;j<p.length;j+=2)zellen_text.push([4.5+(x0+p[j-2])*ex,26.5-p[j-1]*ey,4.5+(x0+p[j])*ex,26.5-p[j+1]*ey])}x0+=breit[i]}}
      const u=x/n*85,q=y/n*33;let e=99;for(const [a,c,f,i] of zellen_text){const X=f-a,Y=i-c,t=Math.max(0,Math.min(1,((u-a)*X+(q-c)*Y)/(X*X+Y*Y)));e=Math.min(e,Math.hypot((u-a-t*X)*1.25,q-c-t*Y))}
      const weiss=Math.max(0,Math.min(1,.5-(e-1.35)*4)),m=.075+.02*Math.sin(x*w*64)*Math.sin(y*w*32)+.02*k;h=weiss*.7;r=g=b=m+(.95-m)*weiss
    }else if(name==='Gumminarbung'){
      const q=.5*mittel(x,y)+.5*fein(x*1.5%n,y*1.5%n);h=q+.35*k;const m=.78+.3*(q-.3)+.06*k;r=g=b=Math.min(1,m)
    }else if(name==='Neopren'||name==='Filz'){
      const q=mittel(x,y)*.4+fein(x,y)*.6;h=q+.5*k;const m=.84+.16*q+.06*k;r=g=b=m
    }else{
      const q=.35*mittel(x,y)+.65*fein(x,y);h=name==='Feingummi'?q+.25*k:q;const m=.95+.05*q;r=g=b=m
    }
    farbe.set([255*r,255*g,255*b],3*(y*n+x));hoehen[y*n+x]=h
  }
  if(!tief)return [png(n,farbe)]
  const normal=new Uint8ClampedArray(n*n*3),at=(x,y)=>hoehen[(n+y)%n*n+(n+x)%n]
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)normal.set(v((at(x-1,y)-at(x+1,y))*tief,(at(x,y+1)-at(x,y-1))*tief,2).normalize().multiplyScalar(127).addScalar(128).toArray(),(y*n+x)*3)
  return [png(n,farbe),png(n,normal)]
}
export function bodentexturen(bytes){
  const glb=Buffer.from(bytes)
  const ende=20+glb.readUInt32LE(12)
  const daten=JSON.parse(glb.toString('utf8',20,ende))
  const teile=[glb.subarray(ende+8)]
  let offset=teile[0].length
  daten.images=[];daten.textures=[]
  daten.samplers=[{magFilter:9729,minFilter:9987,wrapS:10497,wrapT:10497}]
  for(let name of ['Kies','Granit','Rotbuche','Play','Gewebe',...Object.keys(stoffarten)]){
    const material=daten.materials.find(m=>m.name===name)
    if(!material)continue
    const [basis,normal]=(stoffarten[name]?stoffbild(name):name==='Play'||name==='Gewebe'?druck(name==='Gewebe'):name==='Rotbuche'?maserung():korn(name==='Granit')).map(png=>{
      const bufferView=daten.bufferViews.push({buffer:0,byteOffset:offset,byteLength:png.length})-1
      const source=daten.images.push({mimeType:'image/png',bufferView})-1
      const pad=(4-png.length%4)%4
      teile.push(png,Buffer.alloc(pad));offset+=png.length+pad
      return daten.textures.push({sampler:0,source})-1
    })
    material.pbrMetallicRoughness.baseColorTexture={index:basis}
    if(normal!==undefined)material.normalTexture={index:normal,scale:name==='Granit'?.62:.87}
  }
  daten.buffers[0].byteLength=offset
  const json=Buffer.from(JSON.stringify(daten))
  const leer=Buffer.alloc((4-json.length%4)%4,32)
  const kopf=Buffer.from(glb.subarray(0,20))
  kopf.writeUInt32LE(json.length+leer.length,12)
  kopf.writeUInt32LE(28+json.length+leer.length+offset,8)
  const bin=Buffer.from(glb.subarray(ende,ende+8))
  bin.writeUInt32LE(offset,0)
  return Buffer.concat([kopf,json,leer,bin,...teile])
}
