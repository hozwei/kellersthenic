import {Triangle,Vector3} from 'three'
import {baum,einpassen,raster} from './gleitflaechen.mjs'

// Die Zwischenstellung zweier Kontaktflächen folgt im Allgemeinen
// keiner kubischen Bahn. Offline nur die möglichen Kontaktpartner
// eingrenzen. Lage, Seite und Druckrichtung werden bei der Wiedergabe
// auf der gerade sichtbaren Geometrie neu bestimmt.
export function zwischenkontakt({teile,index,anzahl},wiedergabe=false,referenz=null){
  let netz
  const lokal=[]
  // Beim Abspielen sind die möglichen Zielmuskeln bekannt. Nur ihre
  // Teilbäume nachführen, unabhängig von der Anzahl der übrigen Fasern.
  function teilbaum(nr,x){
    if(!lokal[nr]){
      const t=teile[nr],ix=index.subarray(t.erster,t.ende)
      // Die Reihenfolge bei gleich weit entfernten Flächen darf nicht
      // vom ersten angezeigten Zeitpunkt oder einem Neustart abhängen.
      // Die erste Probe bestimmt nur die Aufteilung des Suchbaums.
      // einpassen() setzt die Grenzen stets auf die aktuellen Koordinaten.
      const n=baum([{...t,erster:0,ende:ix.length}],ix,referenz??x)
      n.felder[0].erster=t.erster
      n.felder[0].letzter=t.ende
      for(let j=0;j<n.nummer.length;j++)n.nummer[j]+=t.erster
      lokal[nr]=n
    }
    const b=lokal[nr]
    einpassen(b.baum,b.ix,x)
    return b
  }
  const bewegt={1:new Set(),'-1':new Set()}
  const frei=raster(index),ort=new Uint8Array(anzahl)
  for(const {gebiet,von,bis} of teile){
    if(gebiet==='wade'||gebiet==='fuss')ort.fill(1,von,bis)
    else if(gebiet==='hals')ort.fill(2,von,bis)
  }
  const norm=new Vector3(),position=new Vector3(),p=new Vector3(),q=new Vector3()
  const tmp=new Vector3(),tri=new Triangle(),g=new Vector3(),weg=new Vector3()

  function rand(x,i,s,fest,aussen,sammeln=false){
    const teil=ort[i/3]===1?s:ort[i/3]
    position.fromArray(x,i)
    if(sammeln&&!fest.druck(position.x,position.y,position.z,.00018,norm)&&
       !aussen.druck(position.x,position.y,position.z,.00023,norm,teil))return false
    if(fest.loesen(position.x,position.y,position.z,.000045,norm))position.copy(norm)
    for(let j=0;j<4;j++){
      const t=aussen.druck(position.x,position.y,position.z,.00010,norm,teil)
      if(t<.000008)break
      position.addScaledVector(norm,t)
      if(fest.loesen(position.x,position.y,position.z,.000034,norm))position.copy(norm)
    }
    const a=position.x-x[i],b=position.y-x[i+1],c=position.z-x[i+2]
    position.toArray(x,i)
    const geaendert=a*a+b*b+c*c>4e-10
    if(geaendert&&wiedergabe)bewegt[s].add(i/3)
    return sammeln||geaendert
  }

  // Senkrechter Abstand zur Hülle, einschließlich Dreieckskanten.
  // Der z-Strahl im Raster dient nur als Innenprobe und obere Schranke.
  function naechste(x,i,{k,ende},grenze,baum=netz,position=x){
    const {baum:b,ix}=baum
    p.fromArray(position,i)
    let ort=-1,d2=grenze*grenze+1e-12
    for(let t=k;t<ende;){
      const j=b[t+6]
      const dx=Math.max(0,b[t]-p.x,p.x-b[t+3])
      const dy=Math.max(0,b[t+1]-p.y,p.y-b[t+4])
      const dz=Math.max(0,b[t+2]-p.z,p.z-b[t+5])
      if(dx*dx+dy*dy+dz*dz>d2){t=j>=0?b[t+7]:t+8;continue}
      if(j<0){
        for(let l=-j-1;l<b[t+7];l+=3){
          tri.a.fromArray(x,ix[l]);tri.b.fromArray(x,ix[l+1]);tri.c.fromArray(x,ix[l+2])
          tri.closestPointToPoint(p,tmp)
          const r=p.distanceToSquared(tmp)
          if(r<d2){d2=r;ort=l;q.copy(tmp)}
          if(d2<.00048**2)return -1
        }
      }
      t+=8
    }
    return ort
  }

  // Durch Rundung haben viele Kanten exakt dieselbe x- oder y-Lage.
  // Ein Strahl direkt durch einen Scheitel kann beide Dreiecke zählen.
  // Zwei gegensinnige Versätze weit unter der Rasterauflösung prüfen.
  function innen(x,i){
    const a=x[i],h=x[i+1],w=x[i+2]
    const d=frei.moeglich(a+8.13e-8,h+5.73e-8,w)
    if(d<=.0006)return 0
    return Math.min(d,frei.moeglich(a-6.47e-8,h-8.61e-8,w))
  }
  function anlegen(x,z,baum=netz){
    const {baum:b}=baum
    const {k,erster,letzter}=z
    frei.anlegen(x,erster,letzter,b[k]-.00045,b[k+1]-.00045,b[k+3]+.00045,b[k+4]+.00045)
  }
  function aufbauen(x){
    netz??=baum(teile,index,referenz??x)
    einpassen(netz.baum,netz.ix,x)
  }

  // Räumliche Suche nur beim Erstellen der Spur. Je Zeitpunkt genügt
  // die Nummer der Gegenfläche und des eindringenden Materialpunkts,
  // kein festgeschriebener Druck und keine angenommene Kontaktrichtung.
  function erfassen(x,kandidaten){
    aufbauen(x)
    const {felder,baum:b}=netz
    for(let nr=0;nr<felder.length;nr++){
      const z=felder[nr],k=z.k
      const x0=b[k],y0=b[k+1],z0=b[k+2],x1=b[k+3],y1=b[k+4],z1=b[k+5]
      anlegen(x,z)
      for(const {k:j,von,bis} of felder){
        if(j===k||b[j]>x1||b[j+3]<x0||b[j+1]>y1||b[j+4]<y0||b[j+2]>z1||b[j+5]<z0)continue
        for(let i=von;i<bis;i+=3){
          if(x[i]<x0||x[i]>x1||x[i+1]<y0||x[i+1]>y1||x[i+2]<z0||x[i+2]>z1)continue
          const code=nr*anzahl+i/3
          if(kandidaten.has(code))continue
          const d=innen(x,i)
          if(d>.00060&&naechste(x,i,z,d)>=0)kandidaten.add(code)
        }
      }
    }
  }

  // Andere Muskelhüllen am selben Zeitpunkt als bewegliche Hindernisse
  // bewerten. Die Probe ändert die gemeinsame Ausgangslage nicht. Die
  // eigentliche Verdrängung beider Seiten erfolgt später in trennen().
  function hindernisse(x,versuche){
    if(!versuche.length||teile.length<2)return
    aufbauen(x)
    const {felder,baum:b}=netz
    const ort=new Float64Array(3)
    for(const z of felder){
      const k=z.k,x0=b[k],y0=b[k+1],z0=b[k+2],x1=b[k+3],y1=b[k+4],z1=b[k+5]
      let aktiv=false
      for(const v of versuche){
        if(v.x<x0||v.x>x1||v.y<y0||v.y>y1||v.z<z0||v.i>=z.von&&v.i<z.bis)continue
        if(!aktiv){anlegen(x,z);aktiv=true}
        ort[0]=v.x;ort[1]=v.y;ort[2]=v.z
        const d=innen(ort,0)
        if(d<=.00065||naechste(x,0,z,d+.00025,netz,ort)<0)continue
        const r=p.distanceTo(q)*1000-.65
        if(r>0)v.druck+=r*r
      }
    }
  }

  // Einen Punkt und das gegenüberliegende Dreieck paarweise bewegen.
  // Baryzentrische Gewichte teilen den Gegenimpuls auf die drei Ecken.
  // Kein tangentialer Zwang. Beliebige Punkte außerhalb bleiben frei.
  // Mehrere Fasern dürfen dieselbe Gegenfläche gleichzeitig belasten.
  // Ihre Impulse treffen oft genau dieselbe Ecke. Mit wachsender
  // Auslenkung nimmt die Nachgiebigkeit in Druckrichtung ab. Die
  // unbelastete Seite übernimmt den frei werdenden Weg. Beim Ablösen
  // gibt es keinen Widerstand und keinen Zustand aus dem letzten Bild.
  let ruhe
  function trennen(x,s,fest,aussen,plan){
    if(!plan.length)return
    const beruehrt=new Set()
    ruhe??=new Float32Array(3*anzahl)
    const belastet=new Set()
    function weich(j,richtung){
      if(!belastet.has(j)){
        ruhe[j]=x[j];ruhe[j+1]=x[j+1];ruhe[j+2]=x[j+2]
        belastet.add(j)
        return 1
      }
      const d=(x[j]-ruhe[j])*weg.x+(x[j+1]-ruhe[j+1])*weg.y+(x[j+2]-ruhe[j+2])*weg.z
      const t=Math.max(0,richtung*d-0.00115)/0.0005
      return 1/(1+t*t)
    }
    function verschiebe(j,u){
      x[j]+=u*weg.x;x[j+1]+=u*weg.y;x[j+2]+=u*weg.z
      beruehrt.add(j)
      if(wiedergabe&&u*u*weg.lengthSq()>4e-10)bewegt[s].add(j/3)
    }
    for(let durchlauf=0;durchlauf<3;durchlauf++){
      let nr=-1,z,k,n,b,ix
      for(const code of plan){
        const ziel=Math.floor(code/anzahl),i=3*(code-ziel*anzahl)
        if(ziel!==nr){
          nr=ziel;n=teilbaum(nr,x);z=n.felder[0];k=z.k
          b=n.baum;ix=n.ix
          anlegen(x,z,n)
        }
        if(x[i]<b[k]||x[i]>b[k+3]||x[i+1]<b[k+1]||x[i+1]>b[k+4]||x[i+2]<b[k+2]||x[i+2]>b[k+5])continue
        const d=innen(x,i)
        if(d<=.00060)continue
        const l=naechste(x,i,z,d+.00025,n)
        if(l<0)continue
        weg.subVectors(q,p)
        const tiefe=weg.length()
        if(tiefe<.00091)continue
        const a=ix[l],h=ix[l+1],c=ix[l+2]
        tri.a.fromArray(x,a);tri.b.fromArray(x,h);tri.c.fromArray(x,c)
        if(!tri.getBarycoord(q,g))continue
        // Bei tiefem Kontakt weicht auch die Gegenfläche großflächig
        // aus. Die Aufteilung gleitet von der kleinsten quadratischen
        // Verschiebung zu einer flächigeren Lastverteilung. Am Fußpunkt
        // ergibt die baryzentrische Summe weiterhin den ganzen Gegenweg.
        const norm2=g.lengthSq()
        let w=Math.min(1,Math.max(0,(tiefe-.00125)/.00155))
        w=w*w*(3-2*w)
        const anteil=(1-w)/(1+norm2)+w*.405
        const punkt=(1-anteil)*(1-.6*w)/norm2,flaeche=(1-anteil)*.6*w
        weg.multiplyScalar(.82*(1-.00060/tiefe))
        const richtung=1/weg.length()
        const u=anteil*weich(i,richtung)
        const v=(g.x*punkt+flaeche)*weich(a,-richtung)
        const r=(g.y*punkt+flaeche)*weich(h,-richtung)
        const e=(g.z*punkt+flaeche)*weich(c,-richtung)
        // Bei beidseitiger Vorspannung nur einen Teil neu verteilen.
        const last=u+g.x*v+g.y*r+g.z*e
        const skala=1/(.2+.8*last)
        verschiebe(i,u*skala)
        verschiebe(a,-v*skala)
        verschiebe(h,-r*skala)
        verschiebe(c,-e*skala)
      }
      if(!beruehrt.size)break
      for(const i of beruehrt)rand(x,i,s,fest,aussen)
      beruehrt.clear()
    }
    // An der Mittelfläche zwischen zwei Seiten eines Muskels kann
    // der nächstgelegene Austritt wechseln. Benachbarte Fasern sind
    // miteinander verbunden. Sie folgen gegensätzlichen Impulsen nur
    // begrenzt. An jeder gemeinsamen Kante den übermäßigen Unterschied
    // der Verschiebungen auf beide Enden verteilen. Die ursprüngliche
    // Kante bleibt erhalten, eine gemeinsame Bewegung bleibt frei.
    if(!belastet.size)return
    nachbarschaft()
    const paare=[]
    const anzahlPaare=new Map()
    const delta=new Vector3(),vorher=new Vector3()
    for(const i of belastet){
      const u=i/3
      for(let k=start[u];k>=0;k=weiter[k]){
        const j=index[k%3===2?k-2:k+1]*3
        const auch=belastet.has(j)
        if(auch&&j<i)continue
        vorher.fromArray(ruhe,i).sub(tmp.fromArray(auch?ruhe:x,j))
        delta.fromArray(x,i).sub(tmp.fromArray(x,j)).sub(vorher)
        const grenze=Math.max(.0008,.26*vorher.length()),d=delta.length()
        if(d<=grenze)continue
        paare.push([i,j,delta.clone().multiplyScalar(1-grenze/d)])
        anzahlPaare.set(i,(anzahlPaare.get(i)||0)+1)
        anzahlPaare.set(j,(anzahlPaare.get(j)||0)+1)
      }
    }
    for(const [i,j,d] of paare){
      weg.copy(d)
      const w=Math.min(.11,.48/Math.max(anzahlPaare.get(i),anzahlPaare.get(j)))
      verschiebe(i,-w)
      verschiebe(j,w)
    }
    for(const i of beruehrt)rand(x,i,s,fest,aussen)
  }
  // Wenn der Kontakt erst zwischen zwei Abtastzeitpunkten zustande
  // kommt, können an der verschobenen Stelle neue Falten entstehen.
  // Nur die Dreiecke dieser Punkte gegen den eigenen Muskel prüfen.
  let start,weiter,muskel
  function nachbarschaft(){
    if(!start){
      start=new Int32Array(anzahl).fill(-1)
      weiter=new Int32Array(index.length)
      muskel=new Uint16Array(anzahl)
      for(let j=0;j<index.length;j++){
        const i=index[j]
        weiter[j]=start[i];start[i]=j
      }
      for(const [j,z] of teile.entries())muskel.fill(j,z.von,z.bis)
    }
  }
  function grenzen(x,s,auswahl){
    const neu=bewegt[s]
    if(!neu.size)return
    nachbarschaft()
    const geprueft=new Set(),aktuell=new Map()
    for(const i of neu){
      const nr=muskel[i]
      if(!aktuell.has(nr))aktuell.set(nr,teilbaum(nr,x))
      const {felder,baum:b,ix,nummer}=aktuell.get(nr)
      const {k,ende}=felder[0]
      for(let u=start[i];u>=0;u=weiter[u]){
        const f=u-u%3
        if(geprueft.has(f))continue
        geprueft.add(f)
        const a=index[f]*3,l=index[f+1]*3,r=index[f+2]*3
        const x0=Math.min(x[a],x[l],x[r])-.00018,x1=Math.max(x[a],x[l],x[r])+.00018
        const y0=Math.min(x[a+1],x[l+1],x[r+1])-.00018,y1=Math.max(x[a+1],x[l+1],x[r+1])+.00018
        const z0=Math.min(x[a+2],x[l+2],x[r+2])-.00018,z1=Math.max(x[a+2],x[l+2],x[r+2])+.00018
        for(let t=k;t<ende;){
          const j=b[t+6]
          if(x0>b[t+3]||x1<b[t]||y0>b[t+4]||y1<b[t+1]||z0>b[t+5]||z1<b[t+2]){
            t=j>=0?b[t+7]:t+8
            continue
          }
          if(j<0)for(let w=-j-1;w<b[t+7];w+=3){
            const h=nummer[w/3]
            if(f===h)continue
            const d=ix[w],e=ix[w+1],g=ix[w+2]
            if(x0>Math.max(x[d],x[e],x[g])||x1<Math.min(x[d],x[e],x[g])||
               y0>Math.max(x[d+1],x[e+1],x[g+1])||y1<Math.min(x[d+1],x[e+1],x[g+1])||
               z0>Math.max(x[d+2],x[e+2],x[g+2])||z1<Math.min(x[d+2],x[e+2],x[g+2]))continue
            const gemeinsam=(a===d||a===e||a===g)+(l===d||l===e||l===g)+(r===d||r===e||r===g)
            if(gemeinsam<2)auswahl.add(Math.min(f,h)*1048576+Math.max(f,h))
          }
          t+=8
        }
      }
    }
    neu.clear()
  }
  function ergaenzen(ausgaben,plan){
    const extra=new Set()
    for(let i=1;i<ausgaben.length;i++)grenzen(ausgaben[i],i===1?1:-1,extra)
    if(!extra.size)return plan
    for(let j=0;j<plan.length;j+=2)extra.delete(plan[j]*1048576+plan[j+1])
    const lang=new Uint32Array(plan.length+2*extra.size)
    lang.set(plan)
    let p=plan.length
    for(const k of extra){lang[p++]=Math.floor(k/1048576);lang[p++]=k%1048576}
    return lang
  }
  function leeren(){bewegt[1].clear();bewegt[-1].clear()}
  return {rand,erfassen,hindernisse,trennen,ergaenzen,leeren}
}
