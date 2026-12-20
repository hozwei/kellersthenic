import {Vector3} from 'three'
import {hartgewebe} from './hartgewebe.mjs'
import {unterhaut} from './unterhaut.mjs'
import {zwischenkontakt} from './gleitspur.mjs'

// Fixe Materialpunkte je Schicht. Die Positionen stammen aus dem gleichen
// Kontaktmodell wie in der freien Pose. Beim Abspielen entfällt die iterative
// Neuberechnung des Kontaktfelds. Einheit der gespeicherten Werte ist raster.
export function* reihenfolge(n){
  yield {i:0,schritt:n}
  for(let schritt=n/2;schritt>=1;schritt/=2){
    for(let i=schritt;i<n;i+=schritt*2)yield {i,schritt}
  }
}

// Die beiden Umkehrpunkte haben horizontale Tangenten. Dazu spiegeln wir
// den Nachbarn auf derselben Seite der Pause. Kein Vorgriff auf den Rückweg.
function nachbar(j,n){
  return (j<0?-j:j>=n?2*n-j:j)%n
}
export function umfeld(p,i,h){
  const n=p.length,m=n/2
  if(h===m)return [p[0],p[0],p[0],p[0]]
  const a=i-h,b=i+h
  return [p[nachbar(a===m?b:a-2*h,n)],p[a],p[b%n],p[nachbar(b===m?a:b+2*h,n)]]
}

export function interpolieren(felder,t,kopf,ausgaben){
  const {dauer,zugEnde,halteEnde,raster}=kopf
  const n=felder.length,m=n/2
  // Ab Fassung 3 muss auch die Kontaktkorrektur am Übergang zur
  // nächsten Wiederholung bitgenau der Startstellung entsprechen.
  const x=t>=dauer&&kopf.version>=3?0:t<=zugEnde?m*Math.max(0,t)/zugEnde:
    t<=halteEnde?m:m+m*Math.min(1,(t-halteEnde)/(dauer-halteEnde))
  const i=Math.min(n-1,Math.floor(x)),f=x-i
  const a=felder[i===0||i===m?i+1:i-1],b=felder[i],c=felder[(i+1)%n]
  const d=felder[i+1===m||i+1===n?i:(i+2)%n]
  const h=f*f*(3-2*f),l=.5*f*(1-f)**2,r=.5*f*f*(1-f)
  const k0=-l*raster,k1=(1-h+r)*raster,k2=(h+l)*raster,k3=-r*raster
  let j=0
  for(const z of ausgaben){
    for(let s=0;s<z.length;s++,j++)z[s]=k0*a[j]+k1*b[j]+k2*c[j]+k3*d[j]
  }
  return i
}

// Eine Falte kann im selben Flächenpaar beim Zug und beim Rückweg
// in verschiedenen Zeitspannen auftreten. Über alle Phasen sammeln,
// dann am aktuellen, bereits um Knochen- und Muskeldruck korrigierten
// Zwischenbild mit den wirklichen Koordinaten prüfen. Dabei werden nur
// Paare ausgewählt, keine Korrektur aus einer anderen Pose übernommen.
export function flaechenplan(listen){
  const paare=new Set()
  for(const a of listen)for(let j=0;j<a.length;j+=2){
    const l=a[j],r=a[j+1]
    if(l!==r)paare.add(Math.min(l,r)*4194304+Math.max(l,r))
  }
  const plan=new Uint32Array(2*paare.size)
  let i=0
  for(const k of paare){
    plan[i++]=Math.floor(k/4194304)
    plan[i++]=k%4194304
  }
  return plan
}

export function spurLesen(buffer,id,knochen,haut){
  const bytes=new Uint8Array(buffer)
  const trenner=bytes.indexOf(10)
  if(trenner<1||trenner>4096)throw Error('Kopf der Gewebespur fehlt')
  const kopf=JSON.parse(new TextDecoder().decode(bytes.subarray(0,trenner)))
  const {version,anzahl,groessen,raster}=kopf
  const breite=groessen.reduce((a,b)=>a+b,0)
  if(id!==kopf.id||![1,2,3,4].includes(version)||![32,64,128].includes(anzahl)||groessen.length!==3||
    !groessen.every(n=>Number.isSafeInteger(n)&&n>0&&n%3===0)||breite>900000||
    !(raster>0&&raster<.001))throw Error('Gewebespur passt nicht zu '+id)
  const felder=Array.from({length:anzahl},()=>new Int16Array(breite))
  let p=trenner+1
  function zahl(){
    let z=bytes[p++]
    if(z<128)return z
    const a=bytes[p++]
    z=(z&127)|((a&127)<<7)
    if(a<128)return z
    const b=bytes[p++]
    if(b>=128||p>bytes.length)throw Error('Lesefehler in '+id)
    return z|(b<<14)
  }
  for(const {i,schritt:h} of reihenfolge(anzahl)){
    const z=felder[i]
    if(!i){
      for(let j=0;j<breite;j++)z[j]=bytes[p+j]|(bytes[p+breite+j]<<8)
      p+=breite*2
      continue
    }
    const [a,b,c,d]=umfeld(felder,i,h)
    for(let j=0;j<breite;j++)z[j]=(9*(b[j]+c[j])-a[j]-d[j]+8)>>4
    let j=0
    while(j<breite){
      let r=zahl()
      if(!r)j+=zahl()+1
      else{
        z[j]+=(r>>>1)^-(r&1)
        j++
      }
    }
    if(j!==breite)throw Error('Ungültige Länge in '+id)
  }
  const fuehrung=[]
  if(version>=2){
    const daten=new DataView(buffer)
    if(!Number.isSafeInteger(kopf.flaechen)||kopf.flaechen<3||kopf.flaechen>3000000)throw Error('Ungültiges Kontaktmodell')
    for(let i=0;i<anzahl;i++){
      const n=daten.getUint32(p,true);p+=4
      if(n%2!==0||n>1e6||p+3*n>bytes.length)throw Error('Ungültiger Kontaktbereich')
      const a=new Uint32Array(n)
      for(let j=0;j<n;j++,p+=3){
        const k=bytes[p]|(bytes[p+1]<<8)|(bytes[p+2]<<16)
        if(k%3!==0||k>=kopf.flaechen)throw Error('Ungültiger Flächenindex')
        a[j]=k
      }
      fuehrung.push(a)
    }
  }
  const auflagen=[]
  const norm=new Vector3(),position=new Vector3(),kandidaten=[]
  let fest,aussen,gleiten,gesamt
  if(version>=3){
    const daten=new DataView(buffer)
    for(let i=0;i<anzahl;i++){
      const n=daten.getUint32(p,true);p+=4
      if(n>breite/3||p+3*n>bytes.length)throw Error('Ungültige Knochenkontakte')
      const a=new Uint32Array(n)
      for(let j=0;j<n;j++,p+=3){
        const k=bytes[p]|(bytes[p+1]<<8)|(bytes[p+2]<<16)
        if(3*k>=breite||j&&k<=a[j-1])throw Error('Ungültiger Gewebepunkt')
        a[j]=k
      }
      auflagen.push(a)
    }
  }
  const nachbarn=[]
  if(version===4){
    const daten=new DataView(buffer)
    if(!Number.isSafeInteger(kopf.muskeln)||kopf.muskeln<1||kopf.muskeln>4096||
      groessen[1]!==groessen[2])throw Error('Ungültige Muskelzahl')
    const anzahl=groessen[1]/3,maximum=anzahl*kopf.muskeln
    for(let i=0;i<kopf.anzahl;i++){
      const n=daten.getUint32(p,true);p+=4
      if(n>maximum||p+4*n>bytes.length)throw Error('Ungültige Kontaktliste')
      const a=new Uint32Array(n)
      for(let j=0;j<n;j++,p+=4){
        const k=daten.getUint32(p,true)
        if(k>=maximum||j&&k<=a[j-1])throw Error('Ungültige Muskelpaarung')
        a[j]=k
      }
      nachbarn.push(a)
    }
  }
  if(p!==bytes.length)throw Error('Unvollständige Gewebespur für '+id)
  function stellen(t,sehnen,muskeln){
    const netze=[sehnen.mesh,...(muskeln?.seiten||[])]
    const ausgaben=netze.map(o=>o.geometry.attributes.position.array)
    if(ausgaben.some((a,i)=>a.length!==groessen[i]))throw Error('Abweichendes Muskelnetz für '+id)
    const i=interpolieren(felder,t,kopf,ausgaben)
    if(auflagen.length){
      if(!knochen)throw Error('Knochen für Gewebespur fehlen')
      fest??=hartgewebe(knochen)
      fest.stellen()
      if(haut&&(sehnen.tabelle||version>=4)){
        aussen??=unterhaut(haut)
        aussen.stellen()
      }
      if(version>=4&&muskeln){
        if(!aussen||muskeln.gewebe.teile.length!==kopf.muskeln)throw Error('Haut oder Muskulatur passt nicht zu '+id)
        gleiten??=zwischenkontakt(muskeln.gewebe,true,felder[0].subarray(groessen[0],groessen[0]+groessen[1]))
        gleiten.leeren()
      }
      // Materialpunkte der aktuellen Zeitspanne prüfen. Bei freier
      // Lage bleibt die interpolierte Position unverändert.
      let j=0,anfang=0
      for(const v of auflagen[i]){
        const u=v*3
        while(j<ausgaben.length&&u>=anfang+groessen[j])anfang+=groessen[j++]
        if(j>=ausgaben.length)break
        const x=ausgaben[j],k=u-anfang
        if(j&&gleiten)gleiten.rand(x,k,j===1?1:-1,fest,aussen)
        else if(fest.loesen(x[k],x[k+1],x[k+2],.000045,norm))norm.toArray(x,k)
      }
    }
    // Auch korrekt anliegende Sehnen können in einem Zwischenbild
    // über die Haut geraten. Die äußere Grenze wird an der wirklichen
    // Stellung des Hautnetzes neu bestimmt. Frei gleitende Punkte
    // bleiben unverändert. Ein knöcherner Anschlag hat Vorrang.
    if(fest&&haut&&sehnen.tabelle){
      const x=ausgaben[0]
      for(const {anfang,n,id} of sehnen.tabelle.values()){
        const fuss=/^Sehne_(waden|schienbein)_/.test(id)?(id.endsWith('_0_0')?1:-1):0
        for(let k=3*anfang;k<3*(anfang+n);k+=3){
          position.fromArray(x,k)
          for(let j=0;j<5;j++){
            const l=aussen.druck(position.x,position.y,position.z,.00018,norm,fuss)
            if(l<.000018)break
            position.addScaledVector(norm,l)
            if(fest.loesen(position.x,position.y,position.z,.000034,norm))position.copy(norm)
          }
          position.toArray(x,k)
        }
      }
    }
    if(muskeln&&fuehrung.length){
      if(muskeln.gewebe.index.length!==kopf.flaechen)throw Error('Kontaktmodell passt nicht zu '+id)
      // Beim Trennen einer Falte kann ein benachbarter Punkt erneut
      // am Knochen anliegen. Nur die zum Kontaktbereich gehörenden
      // Punkte nachführen. Eine Korrektur an der Wand kann ihrerseits
      // eine weitere Prüfung der Falte erfordern.
      if(gleiten)for(let l=1;l<ausgaben.length;l++){
        gleiten.trennen(ausgaben[l],l===1?1:-1,fest,aussen,nachbarn[i])
      }
      let plan=gleiten?(gesamt??=flaechenplan(fuehrung)):fuehrung[i]
      for(let j=0;j<5;j++){
        if(gleiten)plan=gleiten.ergaenzen(ausgaben,plan)
        muskeln.feinkontakt(plan)
        if(!fest||!plan.length)break
        if(!kandidaten[i]||gleiten){
          const ids=new Set(),ix=muskeln.gewebe.index
          for(const k of plan)for(let l=k;l<k+3;l++)ids.add(ix[l]*3)
          kandidaten[i]=Uint32Array.from(ids)
        }
        let bewegt=false
        for(let l=1;l<ausgaben.length;l++){
          const x=ausgaben[l]
          for(const k of kandidaten[i]){
            if(gleiten){
              if(gleiten.rand(x,k,l===1?1:-1,fest,aussen))bewegt=true
              continue
            }
            if(!fest.loesen(x[k],x[k+1],x[k+2],.000033,norm))continue
            if(norm.distanceToSquared(position.fromArray(x,k))<4e-10)continue
            norm.toArray(x,k)
            bewegt=true
          }
        }
        if(!bewegt)break
      }
    }
    for(const o of netze){
      o.geometry.attributes.position.needsUpdate=true
      o.geometry.computeVertexNormals()
    }
  }
  return {kopf,stellen}
}
