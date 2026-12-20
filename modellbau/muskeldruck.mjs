import {Vector3,MathUtils} from 'three'
import {eigenkontakt} from './eigenkontakt.mjs'
import {lamellen} from './lamellen.mjs'
import {verband} from './verband.mjs'
import {zusammenhalt} from './zusammenhalt.mjs'
import {gleitflaechen} from './gleitflaechen.mjs'
import {gleitlager} from './gleitlager.mjs'
import {zwischenraum} from './zwischenraum.mjs'

// Die Ableitung des eingeschlossenen Volumens nach einem Eckpunkt ist
// die vektorielle Fläche seines Dreiecksfächers geteilt durch drei.
// Lokaler Ursprung für kleine Strukturen wie Fingersehnen.
function bilanz(x,ix,teil,normal,seite){
  const {von,erster,ende}=teil
  let summe=0
  const p=3*von,x0=x[p],y0=x[p+1],z0=x[p+2]
  for(let i=erster;i<ende;i+=3){
    const a=3*ix[i],b=3*ix[i+1],c=3*ix[i+2]
    const u=x[b]-x[a],v=x[b+1]-x[a+1],w=x[b+2]-x[a+2]
    const j=x[c]-x[a],k=x[c+1]-x[a+1],l=x[c+2]-x[a+2]
    const s=(v*l-w*k)*seite,t=(w*j-u*l)*seite,r=(u*k-v*j)*seite
    summe+=(x[a]-x0)*s+(x[a+1]-y0)*t+(x[a+2]-z0)*r
    if(!normal)continue
    normal[a]+=s;normal[a+1]+=t;normal[a+2]+=r
    normal[b]+=s;normal[b+1]+=t;normal[b+2]+=r
    normal[c]+=s;normal[c+1]+=t;normal[c+2]+=r
  }
  return summe/6
}
function einheit(a){
  for(let i=0;i<a.length;i+=3){
    const d=Math.sqrt(a[i]*a[i]+a[i+1]*a[i+1]+a[i+2]*a[i+2])||1
    a[i]/=d;a[i+1]/=d;a[i+2]/=d
  }
}

// Gegenüberliegende Faszien in der gemeinsamen Atlaslage. Ein Paar
// überträgt ausschließlich Druck, nie Zug. Die tangentialen Richtungen
// sind frei. Bei großem Versatz löst sich der Kontakt.
export function nachbarschaft(gewebe,daten){
  const {teile,anzahl,index}=gewebe
  const x=new Float32Array(3*anzahl),n=new Float32Array(x.length)
  const ids=new Uint16Array(anzahl),feld=new Map()
  const schritt=7
  const liste=[],mittig=[]
  for(const teil of teile){
    const {id,von,bis}=teil
    const p=daten[id].punkte
    for(let i=von;i<bis;i++){
      const ort=p[i-von]
      ort.toArray(x,i*3)
      if(ort.x<29&&ort.y>714)mittig.push(3*i)
    }
    ids.fill(id,von,bis)
    bilanz(x,index,teil,n,1)
  }
  einheit(n)
  const reihe=new Uint16Array(anzahl)
  for(let i=0;i<x.length;i+=3){
    const u=Math.floor(x[i]/schritt),v=Math.floor(x[i+1]/schritt),w=Math.floor(x[i+2]/schritt)
    const schluessel=u+256*v+65536*w
    let am=49,treffer=-1
    for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)for(let c=-1;c<=1;c++){
      const ort=feld.get(schluessel+a+b*256+c*65536)
      if(!ort)continue
      for(const j of ort){
        if(ids[j/3]===ids[i/3])continue
        const dx=x[i]-x[j],dy=x[i+1]-x[j+1],dz=x[i+2]-x[j+2]
        const d=dx*dx+dy*dy+dz*dz
        if(d>am||n[i]*n[j]+n[i+1]*n[j+1]+n[i+2]*n[j+2]>-.32)continue
        am=d;treffer=j
      }
    }
    if(treffer>=0){liste.push(treffer,i);reihe[treffer/3]++;reihe[i/3]++}
    let l=feld.get(schluessel)
    if(!l)feld.set(schluessel,l=[])
    l.push(i)
  }
  return {paare:Uint32Array.from(liste),reihe,mittig:Uint32Array.from(mittig)}
}

function kontakt(x,n,paare,reihe,weg){
  let sum=0
  for(let k=0;k<paare.length;k+=2){
    const i=paare[k],j=paare[k+1]
    const u=x[j]-x[i],v=x[j+1]-x[i+1],w=x[j+2]-x[i+2]
    const q=n[i]-n[j],r=n[i+1]-n[j+1],s=n[i+2]-n[j+2]
    const a=q*q+r*r+s*s
    if(a<1.21)continue
    const t=q*u+r*v+s*w
    if(t>.0005||t<-.039)continue
    const quer=u*u+v*v+w*w-t*t/a
    if(quer>.00018)continue
    const stark=MathUtils.smoothstep(a,1.21,2.38)*MathUtils.smoothstep(t,-.039,-.017)
    const druck=Math.min(.004,(.0005-t)/a*.55)*(1-quer/.00018)*stark
    const a1=druck/reihe[i/3],a2=druck/reihe[j/3]
    weg[i]-=q*a1;weg[i+1]-=r*a1;weg[i+2]-=s*a1
    weg[j]+=q*a2;weg[j+1]+=r*a2;weg[j+2]+=s*a2
    sum++
  }
  return sum
}

// Nur das Verschiebungsfeld erhält eine elastische Kopplung. Eine
// nachträgliche Glättung der Koordinaten selbst würde Volumen abtragen.
function verteilen(x,weg,feld,ix,grad,eigen=.306){
  feld.fill(0)
  for(let i=0;i<ix.length;i+=3){
    const a=ix[i]*3,b=ix[i+1]*3,c=ix[i+2]*3
    for(let j=0;j<3;j++){
      const u=weg[a+j],v=weg[b+j],w=weg[c+j]
      feld[a+j]+=v+w;feld[b+j]+=u+w;feld[c+j]+=u+v
    }
  }
  for(let i=0;i<weg.length;i+=3){
    const anteil=(1-eigen)*.5/(grad[i/3]||1)
    x[i]+=eigen*weg[i]+anteil*feld[i]
    x[i+1]+=eigen*weg[i+1]+anteil*feld[i+1]
    x[i+2]+=eigen*weg[i+2]+anteil*feld[i+2]
  }
}

function volumen(x,n,ix,teile,s,ziel,block){
  n.fill(0)
  for(let j=0;j<teile.length;j++){
    const teil=teile[j],von=teil.von*3,bis=teil.bis*3
    const ist=bilanz(x,ix,teil,n,s),diff=ziel[j]-ist
    if(ziel[j]<1e-8||Math.abs(diff)<1e-4*ziel[j])continue
    // Tiefliegende Muskelbäuche können rundum in Kontakt stehen.
    // Dann muss ein Teil des Volumendrucks über die Kontaktfläche
    // an den Nachbarn gehen, damit kein eingeschlossenes Bündel
    // dem Volumenausgleich entzogen wird.
    const anteil=.28*MathUtils.smoothstep(diff/ziel[j],.004,.064)
    let a=0
    for(let i=von;i<bis;i+=3){
      const gr=Math.sqrt(n[i]*n[i]+n[i+1]*n[i+1]+n[i+2]*n[i+2])
      if(gr<1e-14)continue
      const w=diff>0?1-(1-anteil)*block[i/3]:1
      a+=gr*w
      n[i]*=w/gr;n[i+1]*=w/gr;n[i+2]*=w/gr
    }
    const l=Math.max(-.0025,Math.min(.004,5.86*diff/(a||1)))
    for(let i=von;i<bis;i++)x[i]+=n[i]*l
  }
}

export function muskeldruck(haut,knochen,gewebe,daten){
  const sichern=lamellen(gewebe,daten)
  const entfalten=eigenkontakt(gewebe,daten)
  const formen=verband(gewebe,daten)
  const halten=zusammenhalt(gewebe,daten)
  let fest,aussen
  const schieben=gleitflaechen(gewebe)
  const {anzahl,index,teile,paare,reihe}=gewebe
  const grad=new Uint16Array(anzahl)
  for(const i of index)grad[i]++
  const feld=new Float32Array(anzahl*3),weg=new Float32Array(feld.length)
  const block=new Float32Array(anzahl),dicke=new Float32Array(anzahl)
  const ursprung=new Uint16Array(anzahl),ort=new Uint8Array(anzahl)
  for(const {id,von,bis,gebiet} of teile){
    ursprung.fill(id,von,bis)
    if(id===9001)for(let i=von;i<bis;i++)if(daten[id].punkte[i-von].y<1206)ort[i]=3
    if(gebiet==='fuss'||gebiet==='wade')ort.fill(1,von,bis)
    if(gebiet==='hals')ort.fill(2,von,bis)
    const wert=({rumpf:4.7,becken:7,schenkel:5.1,wade:3.3,oberarm:3,brust:4,hals:2.7,
      hand:1.55,fuss:1.6,unterarm:2.1,blatt:3.3,kappe:3.1})[gebiet]
    dicke.fill(wert*.001,von,bis)
  }
  const norm=new Vector3()
  function stellen(d){({fest,aussen}=zwischenraum(haut,knochen,d))}
  function rand(x,offset,glatt,s){
    let anzahl=0
    for(let i=0,j=0;i<x.length;i+=3,j++){
      let a=x[i],b=x[i+1],c=x[i+2]
      const f=fest.druck(a,b,c,offset,norm)
      if(f){
        a+=norm.x*f;b+=norm.y*f;c+=norm.z*f
      }
      const u=aussen.druck(a,b,c,dicke[j]*(glatt?1:.73),norm,ort[j]===1?s:ort[j],glatt?1:.73)
      if(u){
        a+=norm.x*u;b+=norm.y*u;c+=norm.z*u
      }
      if(!f&&!u)continue
      anzahl++
      block[j]=Math.max(block[j],MathUtils.smoothstep(Math.max(f,u),0,.0014))
      if(glatt){
        weg[i]+=a-x[i];weg[i+1]+=b-x[i+1];weg[i+2]+=c-x[i+2]
      }else{
        x[i]=a;x[i+1]=b;x[i+2]=c
      }
    }
    return anzahl
  }
  const schulter={1:gleitlager(knochen.SCAPULA_L,teile),'-1':gleitlager(knochen.SCAPULA_R,teile)}
  const kontakte=[[],[]]
  function referenz(x,s){
    schieben.binden(x)
    schulter[s](x,true)
    const p=new Vector3()
    const liste=kontakte[s===1?0:1]
    for(let i=0;i<x.length;i+=3){
      const fix=fest.lager(p.fromArray(x,i),ursprung[i/3])
      if(fix)liste.push({i,...fix})
    }
    return teile.map(teil=>bilanz(x,index,teil,null,s))
  }
  function auflegen(x,s){
    const richtung=new Vector3(),p=new Vector3(),q=new Vector3()
    for(const {i,knochen,start,richtung:n,abstand} of kontakte[s===1?0:1]){
      const lage=knochen.matrix
      richtung.copy(n).transformDirection(lage)
      p.copy(start).applyMatrix4(lage)
      q.fromArray(x,i).sub(p)
      const normal=q.dot(richtung)
      if(normal>=abstand)continue
      const weg=q.lengthSq()
      const hebung=(abstand-normal)*(1-MathUtils.smoothstep(weg,.000022,.000193))
      x[i]+=richtung.x*hebung
      x[i+1]+=richtung.y*hebung
      x[i+2]+=richtung.z*hebung
    }
  }
  function loesen(x,s,ziel,mitte){
    formen(x,s,.94)
    sichern(x,s,3)
    halten.bindung(x)
    schulter[s](x,false)
    auflegen(x,s)
    halten(x,2)

    feld.fill(0);block.fill(0);weg.fill(0)
    mitte(x,gewebe.mittig,block)
    for(const teil of teile)bilanz(x,index,teil,feld,s)
    einheit(feld)
    const anzahl=kontakt(x,feld,paare,reihe,weg)
    const begrenzt=rand(x,.001,true,s)
    verteilen(x,weg,feld,index,grad)
    halten(x,2)
    volumen(x,feld,index,teile,s,ziel,block)
    rand(x,.00122,false,s)
    halten(x,2)
    mitte(x,gewebe.mittig,block)
    volumen(x,feld,index,teile,s,ziel,block)
    // Die beiden ersten Durchgänge verteilen größere Verschiebungen
    // im Gewebe. Danach Kontaktpartner neu bestimmen, weil Muskeln
    // aneinander vorbeigleiten und frühere Nachbarn verlieren.
    let gleiten=0,rest=0
    for(let i=0;i<2;i++){
      feld.fill(0)
      for(const teil of teile)bilanz(x,index,teil,feld,s)
      einheit(feld)
      gleiten+=schieben(x,feld,weg,block)
      verteilen(x,weg,feld,index,grad,.61)
      for(let j=0;j<3;j++){
        halten(x,2)
        volumen(x,feld,index,teile,s,ziel,block)
        schieben.nachsetzen(x,weg,.88)
        rest=rand(x,.00088,false,s)
        mitte(x,gewebe.mittig,block)
        sichern(x,s)
      }
    }
    halten(x,2)

    volumen(x,feld,index,teile,s,ziel,block)
    schieben.nachsetzen(x,weg,.61)
    // Zum Abschluss lokale Grenzflächen genauer verfolgen und jede
    // Volumenkorrektur an die freien und anliegenden Flächen koppeln.
    for(let i=0;i<2;i++){
      feld.fill(0)
      for(const teil of teile)bilanz(x,index,teil,feld,s)
      einheit(feld)
      gleiten+=schieben(x,feld,weg,block)
      verteilen(x,weg,feld,index,grad,i===0?.73:.88)
      volumen(x,feld,index,teile,s,ziel,block)
      schieben.nachsetzen(x,weg,.89)
      rand(x,i===0?.00063:.00043,false,s)
      mitte(x,gewebe.mittig,block)
      if(!i)sichern(x,s,2)
    }
    mitte(x,gewebe.mittig,block)
    sichern(x,s,4,.14)
    for(let i=0;i<x.length;i+=3){
      for(let j=0;j<3;j++){
        const f=fest.druck(x[i],x[i+1],x[i+2],.00032,norm)
        if(f<.00005)break
        x[i]+=norm.x*f;x[i+1]+=norm.y*f;x[i+2]+=norm.z*f
      }
    }
    mitte(x,gewebe.mittig,block)
    for(let i=0;i<x.length;i+=3)if(fest.loesen(x[i],x[i+1],x[i+2],.00012,norm))norm.toArray(x,i)
    // Wenn zwei Muskeln am Knochen vorbeigleiten, wechseln die
    // Nachbarn. In der bereits berechneten Form nur verbliebene
    // Durchtritte lösen. Die Gegenbewegung wirkt auf den Punkt und
    // die drei Auflagepunkte der gegenüberliegenden Fläche.
    for(let i=0;i<2;i++){
      feld.fill(0)
      for(const teil of teile)bilanz(x,index,teil,feld,s)
      einheit(feld)
      gleiten+=schieben(x,feld,weg,block,true)
      verteilen(x,weg,feld,index,grad,.79)
      volumen(x,feld,index,teile,s,ziel,block)
      schieben.nachsetzen(x,weg,.88)
      rand(x,.00020,false,s)
      mitte(x,gewebe.mittig,block)
    }
    for(let i=0;i<x.length;i+=3)if(fest.loesen(x[i],x[i+1],x[i+2],.00012,norm))norm.toArray(x,i)
    entfalten(x,s,schieben.netz(),fest)
    // Das Lösen einer umgestülpten Falte ändert das eingeschlossene
    // Volumen. Die Volumenbedingung deshalb an der entfalteten Fläche
    // noch einmal lösen. Belastete Punkte und die Berührung selbst
    // schonen. An freien Stellen kann die Grenze in
    // Normalenrichtung zurückweichen oder sich vorwölben. Am Knochen bleibt die Kontaktbedingung vorrangig.
    for(let n=0;n<2;n++){
      let aktiv=false
      feld.fill(0)
      for(const [j,teil] of teile.entries()){
        const diff=ziel[j]-bilanz(x,index,teil,feld,s)
        const betrag=Math.abs(diff)
        if(betrag<.35e-6)continue
        let a=0
        const von=3*teil.von,bis=3*teil.bis
        for(let i=von;i<bis;i+=3){
          const l=Math.hypot(feld[i],feld[i+1],feld[i+2])
          const w=1-block[i/3]
          a+=w*l
          const v=w/(l||1)
          feld[i]*=v;feld[i+1]*=v;feld[i+2]*=v
        }
        if(a<1e-10)continue
        const hub=MathUtils.clamp(5.76*diff/a,-.00042,.00042)*MathUtils.smoothstep(betrag,.35e-6,1.05e-6)
        for(let i=von;i<bis;i+=3){
          const p=x[i]+feld[i]*hub,q=x[i+1]+feld[i+1]*hub,r=x[i+2]+feld[i+2]*hub
          const region=ort[i/3]
          if(aussen.druck(p,q,r,0,norm,region===1?s:region)>0||
            fest.druck(p,q,r,.00012,norm)>0)continue
          x[i]=p;x[i+1]=q;x[i+2]=r
        }
        aktiv=true
      }
      if(!aktiv)break
      entfalten(x,s,schieben.netz(),fest)
    }
    return {anzahl,gleiten,begrenzt,rest,ziel}
  }
  return {stellen,loesen,referenz}
}
