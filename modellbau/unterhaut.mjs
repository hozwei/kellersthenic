import {Matrix4,Vector3,Triangle} from 'three'
import {polsterdicken} from './schichten.mjs'
import {distanzfeld,feldwert} from './hartgewebe.mjs'

// Lokale Stützebenen der verformten Haut. Die Referenz ist immer die
// tatsächlich gezeichnete Fläche inklusive aller Mischformen, der
// Lastverteilung und der Kontakte. Der Index dient nur der Nachbarsuche.
// Bei einer engen Falte bleiben beide Flächen getrennt.
const raster=104
const v=()=>new Vector3()
const hash=x=>(Math.imul(x,0x9e3779b1)>>>12)
const schluessel=(x,y,z)=>x+512*y+262144*z
const ecken=Int32Array.from([0,1,512,513,262144,262145,262656,262657])
// Am Hals und an den Knöcheln endet die Haut innerhalb eines zweiten
// Netzes. Dort begrenzt die äußere Vereinigung das Weichgewebe. Die
// verlegte Öffnung ist keine Trennwand innerhalb der Anatomie.
function huellen(haut){
  const teil=(knoten,name,nr,mm)=>{
    const o=haut.skeleton.bones.find(b=>b.name===knoten).getObjectByName(name).children[nr]
    const t=distanzfeld(o,.016,mm*.001)
    t.lage=new Matrix4()
    t.m=new Matrix4()
    t.inv=new Matrix4()
    const einheit=t.einheit
    t.stellen=()=>{
      o.updateWorldMatrix(true,false)
      t.lage.copy(haut.matrixWorld).invert().multiply(o.matrixWorld)
      t.inv.copy(t.lage).invert()
      t.m.multiplyMatrices(t.lokal,t.inv)
      t.einheit=einheit*t.lage.getMaxScaleOnAxis()
    }
    return t
  }
  const teile={1:teil('foot_L','SchuhL',1,1.35),'-1':teil('foot_R','SchuhR',1,1.35),
    2:teil('head','Kopfdetails',0,1.92)}
  const norm=v(),p=v()
  function stellen(){for(const t of Object.values(teile))t.stellen()}
  function rand(a,b,c,distanz,aus,nr,rumpf){
    const t=teile[nr]
    const d=feldwert(t,a,b,c,norm)
    if(!Number.isFinite(d))return rumpf
    // Nur unter der Knöchelachse und am Vorfuß ist das Fußbett allein
    // maßgeblich. Im überlappenden Schaft genügt eine der beiden Hüllen.
    let erlaubt=rumpf
    if(nr!==2){
      p.set(a,b,c).applyMatrix4(t.inv)
      if(p.y<-.008||p.z>.068&&p.y<.014)erlaubt=Infinity
    }
    if(d+distanz>=erlaubt)return erlaubt
    if(d+distanz<=0)return 0
    aus.copy(norm).negate()
    return d+distanz
  }
  return {stellen,rand}
}

export function unterhaut(haut){
  const huelle=huellen(haut),polster=polsterdicken(haut)
  let dicke
  const g=haut.geometry,p=g.attributes.position
  const punkte=new Float32Array(p.count*3)
  const ix=g.index.array
  // Die Achselfalte hat zwei einander gegenüberliegende Wände.
  // Der Ursprung des Latissimus gehört zur Rumpfseite. Markierung
  // aus den Gewichten der unverformten Hülle, unabhängig vom Winkel.
  const {skinIndex:ids,skinWeight:gewicht}=g.attributes
  const arm=haut.skeleton.bones.map(b=>/^(upperarm|lowerarm|wrist|finger|metacarpal)/.test(b.name)?1:0)
  const armseite=new Uint8Array(ix.length)
  for(let i=0;i<ix.length;i+=3){
    let a=0
    for(let j=0;j<3;j++)for(let k=0;k<4;k++)a+=arm[ids.getComponent(ix[i+j],k)]*gewicht.getComponent(ix[i+j],k)
    if(a>1.8)armseite[i]=1
  }
  const normals=new Float32Array(punkte.length)
  // Bei einer Kante oder gemeinsamen Ecke die Orientierung aller
  // anliegenden Flächen nutzen, auch über getrennte Farbnähte hinweg.
  const gleich=new Map(),normalId=new Uint32Array(p.count)
  for(let i=0;i<p.count;i++){
    const name=[p.getX(i),p.getY(i),p.getZ(i)].map(x=>Math.round(x*1e6)).join('/')
    if(!gleich.has(name))gleich.set(name,3*i)
    normalId[i]=gleich.get(name)
  }
  const id=new Int32Array(1<<20),nummer=new Int32Array(id.length)
  const ab=new Float32Array(id.length),kugel=new Float32Array(ix.length*2)
  const x=v(),tri=new Triangle(),ort=v(),nah=v()
  const kopf=new Int32Array(1<<18)
  let zahlen=new Uint32Array(ix.length*2),weiter=new Int32Array(zahlen.length)
  const grob=1.625
  // Ein sehr schmales, umgeklapptes Hautdreieck hat die umgekehrte
  // Flächennormale. Zwei fast gleich weit entfernte Dreiecke können dann
  // widersprüchliche Seiten liefern. Für vermeintliche Austritte zusätzlich
  // beide Halbstrahlen durch die ganze Haut auszählen. Ein echter Austritt
  // hat auf mindestens einer Seite keine positive Überdeckung.
  const spalten=new Int32Array(65536)
  let folge=new Int32Array(ix.length*2),eintrag=new Int32Array(folge.length),ende=0
  function erfassen(i,x0,x1,y0,y1){
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
      const key=(x+256*y)&65535
      if(++ende===folge.length){
        const a=new Int32Array(ende*2),b=new Int32Array(ende*2)
        a.set(folge);b.set(eintrag);folge=a;eintrag=b
      }
      folge[ende]=spalten[key];spalten[key]=ende;eintrag[ende]=i
    }
  }
  function innen(x,y,z){
    let vorne=0,hinten=0
    // Ein Halböffnungsintervall pro Kante verhindert Doppelzählung
    // auf der gemeinsamen Seite benachbarter Dreiecke.
    const positiv=(f,u,v)=>f>0||f===0&&(v>0||v===0&&u<0)
    const key=(Math.floor(x/grob)+256*Math.floor(y/grob))&65535
    for(let j=spalten[key];j;j=folge[j]){
      const i=eintrag[j],a=ix[i]*3,b=ix[i+1]*3,c=ix[i+2]*3
      const ax=punkte[a]-x,ay=punkte[a+1]-y
      const bx=punkte[b]-x,by=punkte[b+1]-y
      const cx=punkte[c]-x,cy=punkte[c+1]-y
      const u=bx*cy-cx*by,v=cx*ay-ax*cy,w=ax*by-bx*ay
      const d=u+v+w
      if(Math.abs(d)<1e-14)continue
      const s=d>0?1:-1
      if(!positiv(u*s,(cx-bx)*s,(cy-by)*s)||!positiv(v*s,(ax-cx)*s,(ay-cy)*s)||
        !positiv(w*s,(bx-ax)*s,(by-ay)*s))continue
      const h=(punkte[a+2]*u+punkte[b+2]*v+punkte[c+2]*w)/d
      if(h>z)vorne+=s
      else hinten-=s
    }
    return vorne>0&&hinten>0
  }
  function pruefen(a,b,c,distanz,aus,anteil,rumpf=false){
    const l=Math.floor(a/grob),h=Math.floor(b/grob),m=Math.floor(c/grob)
    ort.set(a,b,c)
    let w=16,t=0,s=0
    // Tiefe einer Berührung am Dreieck selbst auswerten. Nur
    // Schwerpunktabstände würden an der Ellenbeuge die feinere
    // Gegenseite gegenüber einem gedehnten Dreieck bevorzugen.
    // Erst die eigene und die angrenzenden Zellen. Bei tieferen
    // Punkten weiter bis der Suchball vollständig eingeschlossen ist.
    for(let r=1;r<=3;r++){
     if(r>1&&(r-1)**2*grob*grob>=w)break
     for(let dz=-r;dz<=r;dz++)for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){
      if(r>1&&Math.max(Math.abs(dx),Math.abs(dy),Math.abs(dz))<r)continue
      const lo=l+dx,y=h+dy,z=m+dz
      const u=Math.max(0,lo*grob-a,a-(lo+1)*grob)
      const hoehe=Math.max(0,y*grob-b,b-(y+1)*grob)
      const p=Math.max(0,z*grob-c,c-(z+1)*grob)
      if(u*u+hoehe*hoehe+p*p>w)continue
      for(let j=kopf[(lo+64*y+4096*z)&262143];j;j=weiter[j]){
        const i=zahlen[j],k=i*2
        if(rumpf&&armseite[i])continue
        const d=(kugel[k]-a)*kugel[k+3]+(kugel[k+1]-b)*kugel[k+4]+(kugel[k+2]-c)*kugel[k+5]
        if(d*d>w)continue
        tri.a.fromArray(punkte,3*ix[i])
        tri.b.fromArray(punkte,3*ix[i+1])
        tri.c.fromArray(punkte,3*ix[i+2])
        tri.closestPointToPoint(ort,nah)
        const z=nah.distanceToSquared(ort)
        if(z>=w)continue
        w=z;t=d;s=k
        aus.subVectors(nah,ort)
      }
     }
    }
    if(w>=15.99)return 0
    const schraeg=t*t<.36*w
    if(schraeg||(anteil&&dicke&&w<(distanz*1.35*raster)**2)){
      const i=s/2
      tri.a.fromArray(punkte,3*ix[i])
      tri.b.fromArray(punkte,3*ix[i+1])
      tri.c.fromArray(punkte,3*ix[i+2])
      nah.addVectors(aus,ort)
      if(tri.getBarycoord(nah,nah)){
        if(schraeg){
          const n=j=>aus.x*normals[j]+aus.y*normals[j+1]+aus.z*normals[j+2]
          t=nah.x*n(normalId[ix[i]])+nah.y*n(normalId[ix[i+1]])+nah.z*n(normalId[ix[i+2]])
        }
        if(anteil&&dicke){
          // Weicher Übergang von der groben regionalen Auflage zur
          // ortsabhängigen Unterhaut. Die Restschicht ist kompressibel.
          const h=nah.x*dicke[ix[i]]+nah.y*dicke[ix[i+1]]+nah.z*dicke[ix[i+2]]
          distanz=Math.max(.71*distanz,Math.min(1.34*distanz,.63*distanz+.222*h*anteil))
        }
      }
    }
    if(t<0&&w>.000003&&innen(a,b,c))t=-t
    const luecke=(t<0?-1:1)*Math.sqrt(w)/raster
    if(luecke>=distanz)return 0
    if(w<.000003)aus.set(-kugel[s+3],-kugel[s+4],-kugel[s+5])
    else aus.multiplyScalar((t<0?1:-1)/Math.sqrt(w))
    return distanz-luecke
  }
  function ablegen(k,x0,y0,z0){
    const l=Math.floor(x0),h=Math.floor(y0),b=Math.floor(z0)
    const basis=schluessel(l,h,b)
    for(let i=0;i<8;i++){
      const m=basis+ecken[i]
      let q=hash(m)
      while(nummer[q]&&id[q]!==m)q=(q+1)&1048575
      const dx=l+(i&1)-kugel[k],dy=h+((i>>1)&1)-kugel[k+1],dz=b+(i>>2)-kugel[k+2]
      const r=dx*dx+dy*dy+dz*dz
      if(!nummer[q]||ab[q]>r){
        nummer[q]=k+1;ab[q]=r;id[q]=m
      }
    }
  }
  function stellen(){
    huelle.stellen()
    dicke=polster?.()
    nummer.fill(0);kopf.fill(0);normals.fill(0)
    spalten.fill(0);ende=0
    let zelle=0
    for(let i=0;i<p.count;i++)haut.getVertexPosition(i,x).multiplyScalar(raster).toArray(punkte,3*i)
    for(let i=0;i<ix.length;i+=3){
      const a=ix[i]*3,b=ix[i+1]*3,c=ix[i+2]*3
      const ax=punkte[a],ay=punkte[a+1],az=punkte[a+2]
      const ux=punkte[b]-ax,uy=punkte[b+1]-ay,uz=punkte[b+2]-az
      const vx=punkte[c]-ax,vy=punkte[c+1]-ay,vz=punkte[c+2]-az
      const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx
      const l=Math.sqrt(nx*nx+ny*ny+nz*nz)
      if(l<1e-8)continue
      for(let j=0;j<3;j++){
        const key=normalId[ix[i+j]]
        normals[key]+=nx;normals[key+1]+=ny;normals[key+2]+=nz
      }
      const x0=Math.floor((ax+Math.min(0,ux,vx))/grob),x1=Math.floor((ax+Math.max(0,ux,vx))/grob)
      const y0=Math.floor((ay+Math.min(0,uy,vy))/grob),y1=Math.floor((ay+Math.max(0,uy,vy))/grob)
      const z0=Math.floor((az+Math.min(0,uz,vz))/grob),z1=Math.floor((az+Math.max(0,uz,vz))/grob)
      erfassen(i,x0,x1,y0,y1)
      for(let mz=z0;mz<=z1;mz++)for(let my=y0;my<=y1;my++)for(let mx=x0;mx<=x1;mx++){
        const key=(mx+64*my+4096*mz)&262143
        if(++zelle===zahlen.length){
          const a=new Uint32Array(zelle*2),b=new Int32Array(zelle*2)
          a.set(zahlen);b.set(weiter);zahlen=a;weiter=b
        }
        zahlen[zelle]=i;weiter[zelle]=kopf[key];kopf[key]=zelle
      }
      const k=2*i
      const x=ax+(ux+vx)/3,y=ay+(uy+vy)/3,z=az+(uz+vz)/3
      const sx=nx/l,sy=ny/l,sz=nz/l
      kugel[k]=x;kugel[k+1]=y;kugel[k+2]=z
      kugel[k+3]=sx;kugel[k+4]=sy;kugel[k+5]=sz
      ablegen(k,x,y,z)
      ablegen(k,x+sx*1.52,y+sy*1.52,z+sz*1.52)
      ablegen(k,x-sx*1.32,y-sy*1.32,z-sz*1.32)
    }
    for(let i=0;i<normals.length;i+=3)if(normals[i]||normals[i+1]||normals[i+2]){
      x.fromArray(normals,i).normalize().toArray(normals,i)
    }
  }
  function koerper(x,y,z,abstand,aus,anteil,rumpf){
    const a=x*raster,b=y*raster,c=z*raster
    const l=Math.floor(a),h=Math.floor(b),m=Math.floor(c),w=schluessel(l,h,m)
    let mindest=10,bester=-1,wert=0
    for(let i=0;i<8;i++){
      const j=w+ecken[i]
      let s=hash(j)
      while(nummer[s]&&id[s]!==j)s=(s+1)&1048575
      const k=nummer[s]-1
      if(k<0)continue
      const dx=kugel[k]-a,dy=kugel[k+1]-b,dz=kugel[k+2]-c
      const p=dx*dx+dy*dy+dz*dz
      if(p>=mindest)continue
      const f=dx*kugel[k+3]+dy*kugel[k+4]+dz*kugel[k+5]
      // Der Fußpunkt muss in der Umgebung des Dreiecks liegen.
      if(p-f*f>5)continue
      mindest=p;bester=k;wert=f
    }
    if(bester<0||(!rumpf||!armseite[bester/2])&&wert>=abstand*raster*(anteil?1.35:1))return 0
    return pruefen(a,b,c,abstand,aus,anteil,rumpf)
  }
  function druck(x,y,z,abstand,aus,teil=0,anteil=0){
    if(teil===3)return koerper(x,y,z,abstand,aus,anteil,true)
    const rest=koerper(x,y,z,abstand,aus,anteil,false)
    return teil?huelle.rand(x,y,z,abstand,aus,teil,rest):rest
  }
  return {stellen,druck}
}
