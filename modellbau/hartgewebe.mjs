import {Box3,Matrix4,Vector3,MathUtils} from 'three'

// Lokaler Abstand zur Knochenoberfläche. Einmal beim Öffnen der
// Muskelschicht aus dem tatsächlichen Dreiecksnetz berechnet. Die
// Distanzfelder folgen der starren Lage des jeweiligen Knochens.
// Eine größere Auflösung an Fingern und den beiden Unterarmknochen
// erhält dort den schmalen Zwischenraum für Sehnen und Membran.
export function distanzfeld(objekt,rand=0,aufloesung){
  const g=objekt.geometry,ix=g.index.array
  g.computeBoundingBox()
  const box=g.boundingBox.clone(),{min,max}=box
  const l=Math.max(max.x-min.x,max.y-min.y,max.z-min.z)
  const schritt=aufloesung??(/RADIUS|ULNA|FIBULA/.test(objekt.name)?.00156:
    l>.33?.00222:l>.157?.0026:l>.09?.0019:l>.054?.00152:.00112)
  const f=1/schritt
  box.expandByScalar(Math.max(rand,schritt*2.35))
  const von=min.toArray(),n=max.clone().sub(min).toArray().map(a=>Math.ceil(a*f)+1)
  const [nx,ny,nz]=n,k=[1,nx,nx*ny],N=k[2]*nz
  const roh=g.attributes.position.array
  const p=new Float32Array(roh.length)
  for(let i=0;i<roh.length;i++)p[i]=(roh[i]-von[i%3])*f
  const summe=new Int8Array(N),seite=new Uint8Array(N)
  const ab=new Float32Array(N).fill(1000)
  // Drei unabhängige Schnittrichtungen. Auch bei einer offenen
  // Naht oder einer tangentialen Kante entscheidet die Mehrheit.
  for(let w=0;w<3;w++){
    const u=(w+1)%3,v=(w+2)%3,ku=k[u],kv=k[v],kw=k[w],max=n[w]-1
    summe.fill(0)
    for(let i=0;i<ix.length;i+=3){
      const a=3*ix[i],b=3*ix[i+1],c=3*ix[i+2]
      const x=p[a+u],y=p[a+v],z=p[a+w]
      const j=p[b+u]-x,h=p[b+v]-y,d=p[b+w]-z
      const r=p[c+u]-x,s=p[c+v]-y,e=p[c+w]-z
      const det=j*s-h*r
      if(Math.abs(det)<1e-10)continue
      const x0=Math.ceil(x+Math.min(0,j,r)),x1=Math.floor(x+Math.max(0,j,r))
      const y0=Math.ceil(y+Math.min(0,h,s)),y1=Math.floor(y+Math.max(0,h,s))
      const vor=det<0?1:-1
      for(let iy=y0;iy<=y1;iy++)for(let q=x0;q<=x1;q++){
        const l=((q-x)*s-(iy-y)*r)/det,t=((iy-y)*j-(q-x)*h)/det
        if(l<0||t<0||l+t>1)continue
        const ort=z+l*d+t*e,basis=iy*kv+q*ku,z0=Math.floor(ort)
        summe[basis+(z0+1)*kw]+=vor
        const a=basis+z0*kw
        ab[a]=Math.min(ab[a],ort-z0)
        ab[a+kw]=Math.min(ab[a+kw],1+z0-ort)
      }
    }
    for(let y=0;y<n[v];y++)for(let x=0;x<n[u];x++){
      let schicht=0,i=y*kv+x*ku
      for(let z=0;z<=max;z++,i+=kw){
        schicht+=summe[i]
        if(schicht)seite[i]++
      }
    }
  }
  // Eikonalgleichung mit Vorwärts- und Rückwärtssweep. Im Inneren
  // bleibt auch bei starker Überdeckung eine Ausweichrichtung erhalten.
  for(const s of [1,-1]){
    for(let z=1;z<nz-1;z++)for(let y=1;y<ny-1;y++){
      let i=z*k[2]+y*nx+1
      if(s<0)i=N-1-i
      for(let x=1;x<nx-1;x++,i+=s){
        let a=Math.min(ab[i-1],ab[i+1]),b=Math.min(ab[i-nx],ab[i+nx]),c=Math.min(ab[i-k[2]],ab[i+k[2]])
        if(a>b){const v=a;a=b;b=v}
        if(b>c){const v=b;b=c;c=v}
        if(a>b){const v=a;a=b;b=v}
        if(ab[i]<=a+.577)continue
        let d=a+1
        if(d>b)d=(a+b+Math.sqrt(2-(a-b)*(a-b)))*.5
        if(d>c)d=(a+b+c+Math.sqrt(Math.max(0,3-(a-b)**2-(a-c)**2-(b-c)**2)))/3
        ab[i]=Math.min(ab[i],d)
      }
    }
  }
  const feld=new Int8Array(N)
  for(let i=0;i<N;i++)feld[i]=(seite[i]>=2?-1:1)*Math.min(127,Math.round(8*ab[i]))
  const lokal=new Matrix4().makeScale(f,f,f).setPosition(-min.x*f,-min.y*f,-min.z*f)
  return {box,lokal,feld,nx,ny,nz,einheit:schritt/8}
}

// Trilineare Distanz und Gradient in der aktuell gedrehten Lage.
export function feldwert(t,x,y,z,aus,grenze=Infinity){
  const m=t.m.elements,n=t.nx,r=n*t.ny
  const a=x*m[0]+y*m[4]+z*m[8]+m[12]
  if(a<0||a>=n-1)return Infinity
  const b=x*m[1]+y*m[5]+z*m[9]+m[13]
  if(b<0||b>=t.ny-1)return Infinity
  const c=x*m[2]+y*m[6]+z*m[10]+m[14]
  if(c<0||c>=t.nz-1)return Infinity
  const u=a|0,v=b|0,w=c|0,du=a-u,dv=b-v,dw=c-w
  const k=w*r+v*n+u,h=t.feld
  const a0=h[k],b0=h[k+n],c0=h[k+r],d0=h[k+n+r]
  const ad=h[k+1]-a0,bd=h[k+n+1]-b0,cd=h[k+r+1]-c0,dd=h[k+n+r+1]-d0
  const A=a0+ad*du,B=b0+bd*du,C=c0+cd*du,D=d0+dd*du
  const f=A+(B-A)*dv,g=C+(D-C)*dv
  const d=(f+(g-f)*dw)*t.einheit
  if(d>=grenze)return d
  const dx=(ad+(bd-ad)*dv)*(1-dw)+(cd+(dd-cd)*dv)*dw
  const dy=(B-A)*(1-dw)+(D-C)*dw,dz=g-f
  const o=t.lage.elements
  aus.set(o[0]*dx+o[4]*dy+o[8]*dz,o[1]*dx+o[5]*dy+o[9]*dz,o[2]*dx+o[6]*dy+o[10]*dz).normalize()
  return d
}

// Führungsseite am Ansatz. In der Mitte eines Knochens hat das
// vorzeichenbehaftete Distanzfeld zwei gleich nahe Oberflächen und
// keine eindeutige Normale. Für tiefe Überdeckungen zuerst die
// anatomische Seite im starren lokalen Knochenraum wiederherstellen.
// Am Knochenrand gilt anschließend wieder die lokale Flächennormale.
function richtungen(name){
  const regeln=new Map()
  function setze(x,y,z,...ids){
    const norm=new Vector3(x,y,z).normalize()
    for(const id of ids)regeln.set(id,norm)
  }
  if(name.startsWith('ULNA_')){
    setze(0,-.18,-1,1477,1479,1480,1485,1472,1517)
    setze(-1,0,.2,1518,1473)
    setze(.24,0,1,1475,1497,1499,1516,1486)
  }else if(name.startsWith('RADIUS_')){
    setze(-1,0,.62,1478,1512)
    setze(.19,0,-1,1485,1490,1489,1492,1494)
    setze(-.2,0,1,1474,1475,1496,1497,1498,1499)
  }else if(name.startsWith('HUMERUS_')){
    setze(.22,0,-1,1477,1479,1480,1485,1500,1508,1513)
    setze(-.14,0,1,1478,1512,1486,1488,1468,1446,1464)
    setze(1,0,.12,1467,1487)
  }else if(name.startsWith('SCAPULA_')){
    setze(0,.1,-1,1500,1508,1507,1513,1520,1521,1554,1536,1537)
    setze(.1,-.28,1,1456,1504,1459,1542)
    setze(0,1,-.28,1506)
  }else if(name.startsWith('CLAVICLE_')){
    setze(0,.97,.45,1468,1467,1521,1554)
    setze(-.86,0,.5,1456,1460,1459,1446)
  }else if(name.startsWith('RIB_')){
    setze(0,0,-1,1520,1521,1536,1537,1542,1459,1462,1463,9001)
    setze(0,0,1,1464,1446,1456,9002)
  }else if(name.startsWith('HIP_')){
    setze(name.endsWith('_L')?1:-1,0,-.34,1418,1419)
  }
  return regeln
}

// Räumlicher Index über die momentan bewegten Volumina. Jede Anfrage
// berührt nur die Knochen aus der eigenen kleinen Raumzelle.
export function hartgewebe(knochen){
  const teile=[],cache=new Map()
  for(const [name,o] of Object.entries(knochen)){
    const paar=cache.get(name.replace(/_R$/,'_L'))
    const ar=o.geometry.attributes.position.array
    const gleich=paar&&paar.ar.length===ar.length&&ar.every((v,i)=>v===paar.ar[i])
    const feld=gleich?paar.feld:distanzfeld(o)
    cache.set(name,{ar,feld})
    teile.push({...feld,o,fuehrung:richtungen(name),b:new Box3(),m:new Matrix4()})
  }
  const zellen=new Int32Array(1<<18)
  let ids=new Uint16Array(32768),weiter=new Int32Array(ids.length)
  const raster=22
  function stellen(ruhe=false){
    zellen.fill(0)
    let n=0
    for(let k=0;k<teile.length;k++){
      const {o,b,box,lokal,m}=teile[k]
      const lage=ruhe?o.ruhelage:o.matrix
      teile[k].lage=lage
      m.copy(lage).invert().premultiply(lokal)
      b.copy(box).applyMatrix4(lage)
      const l=b.min.multiplyScalar(raster).floor(),h=b.max.multiplyScalar(raster).floor()
      for(let z=l.z;z<=h.z;z++)for(let y=l.y;y<=h.y;y++)for(let x=l.x;x<=h.x;x++){
        const a=(x+64*y+4096*z)&262143
        if(++n===ids.length){
          const i=new Uint16Array(n*2),w=new Int32Array(n*2)
          i.set(ids);w.set(weiter);ids=i;weiter=w
        }
        ids[n]=k;weiter[n]=zellen[a];zellen[a]=n
      }
    }
  }
  let naechster
  function druck(x,y,z,abstand,aus,beschraenke){
    const l=(Math.floor(x*raster)+64*Math.floor(y*raster)+4096*Math.floor(z*raster))&262143
    let tiefe=0
    for(let i=zellen[l];i;i=weiter[i]){
      const t=teile[ids[i]]
      if(beschraenke&&beschraenke!==t)continue
      const d=abstand-feldwert(t,x,y,z,aus,abstand-tiefe)
      if(d>tiefe){tiefe=d;naechster=t}
    }
    return tiefe
  }
  // Ein Ansatzpunkt verwendet in jeder Pose dieselbe knöcherne
  // Gegenfläche. Ihre Tangente lässt Bewegung längs der Oberfläche
  // und Ablösen zu. Das verhindert einen Seitenwechsel auch bei
  // parallel zur Knochenoberfläche laufenden Sehnen.
  const norm=new Vector3(),tmp=new Vector3()
  function lager(position,id){
    const d=druck(position.x,position.y,position.z,.0025,norm)
    if(!d)return
    const t=naechster,lage=t.lage,inv=lage.clone().invert()
    const n=norm.clone(),fix=t.fuehrung.get(id)
    if(fix&&d>.0038)n.lerp(tmp.copy(fix).transformDirection(lage),MathUtils.smoothstep(d,.0038,.005)).normalize()
    const p=position.clone()
    if(d<.00312)p.addScaledVector(n,d-.00155)
    else for(let j=0;j<5;j++){
      const f=druck(p.x,p.y,p.z,.00096,norm,t)
      if(!f)break
      p.addScaledVector(n,f)
    }
    return {knochen:t.o,start:position.clone().applyMatrix4(inv),
      richtung:n.transformDirection(inv),abstand:Math.min(.016,p.distanceTo(position))*(d<.00155?-1:1)}
  }
  // In engen Winkeln (zwei Rippen, Schambein, Wirbel) kann die
  // Normale auf die gegenüberliegende Wand zeigen. Nur wenn die
  // reguläre Projektion stecken bleibt, an der Kreuzung beider
  // Tangentialebenen entlang nach der nächsten freien Lage suchen.
  const n1=new Vector3(),n2=new Vector3(),p=new Vector3()
  function loesen(a,b,c,abstand,aus){
    const h=druck(a,b,c,abstand,n1)
    if(!h)return false
    p.set(a,b,c).addScaledVector(n1,h)
    let rest=druck(p.x,p.y,p.z,abstand,n2)
    if(rest<.000015){aus.copy(p);return true}
    let best=Infinity
    aus.copy(p)
    const punkt=new Vector3(),nx=new Vector3()
    function suche(n,x){
      if(n.lengthSq()<1e-8)return
      const groesse=n.length()
      let u=Math.max(h*.7,x)
      for(let j=0;j<7&&u<best&&u<.008;j++){
        punkt.set(a,b,c).addScaledVector(n,u/groesse)
        const r=druck(punkt.x,punkt.y,punkt.z,abstand,nx)
        if(r<.000016){
          if(u<best){best=u;aus.copy(punkt)}
          break
        }
        u+=Math.max(.00005,r/Math.max(.35,nx.dot(n)/groesse))
      }
    }
    suche(n1,h)
    suche(p.addVectors(n1,n2),h)
    if(best>h*1.1){
      for(let i=0;i<32;i++){
        const y=(i+.5)/16-1,t=i*2.39996323,r=Math.sqrt(1-y*y)
        suche(p.set(r*Math.cos(t),y,r*Math.sin(t)),h)
      }
    }
    return true
  }
  return {stellen,druck,lager,loesen}
}
