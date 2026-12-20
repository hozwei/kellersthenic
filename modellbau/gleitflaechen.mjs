import {MathUtils,Triangle,Vector3} from 'three'

// Gleitkontakt zwischen zwei verschiedenen beweglichen Muskeln.
// Die Näherung im Ausgangsatlas erkennt benachbarte Faszien, aber
// keine neuen Nachbarn im Verlauf einer Beugung. Deshalb zusätzlich
// im aktuellen Bild die kürzeste Verbindung Punkt – Dreieck bestimmen.
// Alle Rechnungen in Metern. Ein Blatt umfasst bis zu fünf Dreiecke.
export function baum(teile,index,x){
  const liste=[],dreiecke=[],felder=[],nummer=[]
  const zentren=new Float32Array(index.length)
  for(let i=0;i<index.length;i+=3){
    for(let j=0;j<3;j++)zentren[i+j]=x[3*index[i]+j]+x[3*index[i+1]+j]+x[3*index[i+2]+j]
  }
  function teilen(ids){
    const ort=liste.length
    liste.push(0,0,0,0,0,0,0,0)
    if(ids.length<=5){
      liste[ort+6]=-dreiecke.length-1
      for(const i of ids){
        dreiecke.push(index[i]*3,index[i+1]*3,index[i+2]*3)
        nummer.push(i)
      }
      liste[ort+7]=dreiecke.length
      return ort
    }
    let achse=0,weit=0
    for(let j=0;j<3;j++){
      let min=Infinity,max=-Infinity
      for(const i of ids){
        const p=zentren[i+j]
        min=Math.min(min,p)
        max=Math.max(max,p)
      }
      if(max-min>weit){achse=j;weit=max-min}
    }
    ids.sort((a,b)=>zentren[a+achse]-zentren[b+achse])
    const m=ids.length>>1
    teilen(ids.slice(0,m))
    liste[ort+6]=teilen(ids.slice(m))
    liste[ort+7]=liste.length
    return ort
  }
  for(const {erster,ende,von,bis} of teile){
    const k=teilen(Array.from({length:(ende-erster)/3},(_,j)=>erster+3*j))
    felder.push({k,bis:bis*3,von:von*3,ende:liste.length,erster,letzter:ende})
  }
  return {felder,nummer:Uint32Array.from(nummer),baum:new Float32Array(liste),ix:new Uint32Array(dreiecke)}
}

export function einpassen(b,ix,x){
  for(let i=b.length-8;i>=0;i-=8){
    const j=b[i+6],k=i+8
    if(j>=0){
      b[i]=Math.min(b[k],b[j]);b[i+1]=Math.min(b[k+1],b[j+1]);b[i+2]=Math.min(b[k+2],b[j+2])
      b[i+3]=Math.max(b[k+3],b[j+3]);b[i+4]=Math.max(b[k+4],b[j+4]);b[i+5]=Math.max(b[k+5],b[j+5])
    }else{
      let l=Infinity,m=Infinity,n=Infinity,u=-Infinity,v=-Infinity,w=-Infinity
      for(let t=-j-1;t<b[i+7];t++){
        const a=ix[t],px=x[a],py=x[a+1],pz=x[a+2]
        l=Math.min(l,px);u=Math.max(u,px)
        m=Math.min(m,py);v=Math.max(v,py)
        n=Math.min(n,pz);w=Math.max(w,pz)
      }
      b[i]=l;b[i+1]=m;b[i+2]=n;b[i+3]=u;b[i+4]=v;b[i+5]=w
    }
  }
}

const weich=MathUtils.smoothstep
const v=()=>new Vector3()

// Dreiecke in einer 2D-Zelltabelle. Vor der Abstandsberechnung
// genügt ein Strahl in z-Richtung. Außenpunkte ohne nahen Kontakt
// überspringen, auch wenn sie in der Hüllbox des Muskels liegen.
export function raster(index){
  const w=329
  let erste=new Int32Array(0),folge=new Int32Array(16384),ox,oy,m,koordinaten
  let nah=new Float32Array(0),fern=new Float32Array(0)
  function anlegen(x,anfang,ende,xmin,ymin,xmax,ymax){
    koordinaten=x
    ox=1-w*xmin;oy=1-w*ymin
    m=Math.ceil((xmax-xmin)*w)+3
    const n=m*(Math.ceil((ymax-ymin)*w)+3)
    if(erste.length<n){
      erste=new Int32Array(n*2);nah=new Float32Array(2*n);fern=new Float32Array(2*n)
    }
    erste.fill(0,0,n);nah.fill(Infinity,0,n);fern.fill(-Infinity,0,n)
    let ort=2
    for(let i=anfang;i<ende;i+=3){
      const a=3*index[i],b=3*index[i+1],c=3*index[i+2]
      const x0=(ox+w*Math.min(x[a],x[b],x[c]))|0
      const x1=(ox+w*Math.max(x[a],x[b],x[c]))|0
      const y0=(oy+w*Math.min(x[a+1],x[b+1],x[c+1]))|0
      const y1=(oy+w*Math.max(x[a+1],x[b+1],x[c+1]))|0
      const z0=Math.min(x[a+2],x[b+2],x[c+2])-.0006,z1=Math.max(x[a+2],x[b+2],x[c+2])+.0006
      const soll=ort+2*(1+x1-x0)*(1+y1-y0)
      if(soll>folge.length){
        const neu=new Int32Array(soll*2)
        neu.set(folge);folge=neu
      }
      for(let y=y0*m;y<=y1*m;y+=m)for(let k=x0+y;k<=x1+y;k++){
        nah[k]=Math.min(nah[k],z0);fern[k]=Math.max(fern[k],z1)
        folge[ort]=i;folge[ort+1]=erste[k];erste[k]=ort
        ort+=2
      }
    }
  }
  function moeglich(px,py,pz){
    const x=koordinaten
    const j=((ox+w*px)|0)+m*((oy+w*py)|0)
    if(pz<nah[j]||pz>fern[j])return 0
    let innen=false,abstand=.015
    for(let k=erste[j];k;k=folge[k+1]){
      const i=folge[k],a=3*index[i],b=3*index[i+1],c=3*index[i+2]
      const dx=px-x[a],dy=py-x[a+1],bx=x[b]-x[a],by=x[b+1]-x[a+1],cx=x[c]-x[a],cy=x[c+1]-x[a+1]
      const det=bx*cy-cx*by
      if(Math.abs(det)<1e-14)continue
      const u=(dx*cy-cx*dy)/det
      if(u<0||u>1)continue
      const v=(bx*dy-dx*by)/det
      if(v<0||u+v>1)continue
      const dz=x[a+2]*(1-u-v)+x[b+2]*u+x[c+2]*v-pz
      abstand=Math.min(abstand,Math.abs(dz))
      if(abstand<.0006)return abstand
      if(dz>0)innen=!innen
    }
    return innen?abstand:0
  }
  return {anlegen,moeglich}
}

export function gleitflaechen({teile,index,anzahl}){
  let netz
  const frei=raster(index)
  const p=v(),q=v(),hilfe=v(),tri=new Triangle(),gew=v(),richtung=v(),normal=v()
  let paare=new Float32Array(32768*12),endePaar=0
  const tangente=v(),anfang=new Float32Array(anzahl*3)
  // Der Abstand zur Gegenseite ist vorzeichenbehaftet. Verhindert
  // Anziehung beim Lösen und lässt längs der Fläche Verschiebung zu.
  function suche(x,n,i,k,ende,ab,eng){
    const {baum:b,ix}=netz
    const a=x[i],h=x[i+1],z=x[i+2]
    p.set(a,h,z)
    let ort=-1,d2=ab*ab+1e-13
    for(let t=k;t<ende;){
      const j=b[t+6]
      const dx=Math.max(0,b[t]-a,a-b[t+3])
      const dy=Math.max(0,b[t+1]-h,h-b[t+4])
      const dz=Math.max(0,b[t+2]-z,z-b[t+5])
      if(dx*dx+dy*dy+dz*dz>d2){t=j>=0?b[t+7]:t+8;continue}
      if(j<0){
        for(let l=-j-1;l<b[t+7];l+=3){
          tri.a.fromArray(x,ix[l]);tri.b.fromArray(x,ix[l+1]);tri.c.fromArray(x,ix[l+2])
          tri.closestPointToPoint(p,hilfe)
          const r=p.distanceToSquared(hilfe)
          if(r<d2){d2=r;ort=l;q.copy(hilfe)}
        }
      }
      t+=8
    }
    if(ort<0)return 0
    const j=ix[ort],l=ix[ort+1],r=ix[ort+2]
    tri.a.fromArray(x,j);tri.b.fromArray(x,l);tri.c.fromArray(x,r)
    if(!tri.getBarycoord(q,gew))return 0
    const g=gew.x,f=gew.y,u=gew.z
    normal.set(n[j]*g+n[l]*f+n[r]*u,n[j+1]*g+n[l+1]*f+n[r+1]*u,n[j+2]*g+n[l+2]*f+n[r+2]*u)
    if(normal.lengthSq()<.04)return 0
    normal.normalize()
    richtung.fromArray(n,i)
    const gegen=-richtung.dot(normal)
    if(gegen<-.54&&ab<=.0006)return 0
    tangente.subVectors(q,p)
    const tiefe=normal.dot(tangente)
    if(tiefe<-.00036)return 0
    const nah=weich(gegen,-.54,.35)
    const anteil=(ab>.0006?(eng?.85+.15*nah:.2+.8*nah):nah)*(1-weich(d2,.010**2,.015**2))
    if(!anteil)return 0
    if(eng&&ab>.0006&&d2>1e-10)normal.lerp(tangente.normalize(),.86).normalize()
    else normal.lerp(richtung.negate(),.18).normalize()
    if(endePaar===paare.length){
      const neu=new Float32Array(2*endePaar)
      neu.set(paare);paare=neu
    }
    const a0=endePaar
    paare[a0]=i;paare[a0+1]=j;paare[a0+2]=l;paare[a0+3]=r
    paare[a0+4]=g;paare[a0+5]=f;paare[a0+6]=u
    normal.toArray(paare,a0+7)
    paare[a0+10]=anteil/(1+g*g+f*f+u*u)
    paare[a0+11]=Math.max(0,Math.min(.008,eng?(ab>.0006?Math.sqrt(d2):tiefe)+.00010:tiefe+.00049))
    endePaar+=12
    return 1
  }
  // Ein aktives Paar behält innerhalb einer Stellung seine
  // Materialkoordinaten auf beiden Seiten. Nach der Reaktion eines
  // Nachbarn nur die noch fehlende Normalverschiebung ausgleichen.
  function ausgleichen(w,block){
    const p=paare
    for(let k=0;k<endePaar;k+=12){
      const i=p[k],a=p[k+1],b=p[k+2],c=p[k+3]
      const u=p[k+4],v=p[k+5],t=p[k+6],x=p[k+7],y=p[k+8],z=p[k+9]
      const nx=w[i]-w[a]*u-w[b]*v-w[c]*t
      const ny=w[i+1]-w[a+1]*u-w[b+1]*v-w[c+1]*t
      const nz=w[i+2]-w[a+2]*u-w[b+2]*v-w[c+2]*t
      const rest=p[k+11]-(nx*x+ny*y+nz*z)
      if(rest<=0)continue
      const h=rest*p[k+10]*.83
      const dx=x*h,dy=y*h,dz=z*h
      w[i]+=dx;w[i+1]+=dy;w[i+2]+=dz
      w[a]-=dx*u;w[a+1]-=dy*u;w[a+2]-=dz*u
      w[b]-=dx*v;w[b+1]-=dy*v;w[b+2]-=dz*v
      w[c]-=dx*t;w[c+1]-=dy*t;w[c+2]-=dz*t
      if(block){
        const q=weich(h,0,.00048)
        block[i/3]=Math.max(block[i/3],q)
        block[a/3]=Math.max(block[a/3],q*Math.min(1,2*u))
        block[b/3]=Math.max(block[b/3],q*Math.min(1,2*v))
        block[c/3]=Math.max(block[c/3],q*Math.min(1,2*t))
      }
    }
  }
  function schieben(x,n,weg,block,eng=false){
    netz??=baum(teile,index,x)
    const {felder,baum:b,ix}=netz
    einpassen(b,ix,x)
    anfang.set(x)
    endePaar=0;weg.fill(0)
    for(const {k,ende,erster,letzter} of felder){
      const xmin=b[k]-.00036,ymin=b[k+1]-.00036,zmin=b[k+2]-.00036
      const xmax=b[k+3]+.00036,ymax=b[k+4]+.00036,zmax=b[k+5]+.00036
      frei.anlegen(x,erster,letzter,xmin,ymin,xmax,ymax)
      for(const {k:j,von,bis} of felder){
        if(j===k||b[j]>xmax||b[j+3]<xmin||b[j+1]>ymax||b[j+4]<ymin||b[j+2]>zmax||b[j+5]<zmin)continue
        for(let i=von;i<bis;i+=3){
          if(x[i]<xmin||x[i]>xmax||x[i+1]<ymin||x[i+1]>ymax||x[i+2]<zmin||x[i+2]>zmax)continue
          const ab=frei.moeglich(x[i],x[i+1],x[i+2])
          if(ab)suche(x,n,i,k,ende,ab,eng)
        }
      }
    }
    ausgleichen(weg,block)
    for(let i=0;i<3;i++)ausgleichen(weg)
    return endePaar/12
  }
  // Bei erneutem Materialausgleich bleiben die Kleinstflächen der
  // Paarung im aktuellen Schritt erhalten. Jede Seite bekommt nur
  // die noch fehlende Reaktion, auch wenn ein Knochen sie schon stützt.
  schieben.nachsetzen=(x,weg,faktor)=>{
    for(let i=0;i<weg.length;i++)weg[i]=x[i]-anfang[i]
    ausgleichen(weg)
    for(let i=0;i<weg.length;i++)x[i]+=faktor*(anfang[i]+weg[i]-x[i])
  }
  // Die Teilungsreihenfolge ist an die Referenz gebunden und damit
  // unabhängig von der zuerst aufgerufenen Stellung im Betrachter.
  schieben.binden=x=>{netz??=baum(teile,index,x)}
  schieben.netz=()=>netz
  return schieben
}
