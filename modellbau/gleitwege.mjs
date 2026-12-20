import {Vector3} from 'three'
import {zwischenkontakt} from './gleitspur.mjs'

// Gleitbahnen im lokalen Gewebe verfolgen. Ist ein Punkt zwei
// Knochenflächen gleich nah, kann eine reine Abstandsprojektion die
// Anlageseite zwischen zwei Stellungen wechseln. Ein Richtungswechsel
// erfordert dann einen realen Weg um die Kante des Knochens herum.
// Offline und zyklisch lösen. Weder Spielrichtung noch Anzeigefrequenz
// oder der Zeitpunkt des Schichtwechsels dürfen Einfluss nehmen.
export function gleitwege(proben,kopf,{index,anzahl,teile},stellen){
  const {groessen,zugEnde,halteEnde,dauer}=kopf
  const n=proben.length,m=n/2
  const zeit=i=>i<=m?zugEnde*i/m:halteEnde+(dauer-halteEnde)*(i/m-1)
  const stern=Array.from({length:anzahl},()=>[])
  for(let i=0;i<index.length;i++)stern[index[i]].push(index[i%3===2?i-2:i+1])
  const bahnen=[]
  const norm=new Vector3(),p=new Vector3(),q=new Vector3(),r=new Vector3()
  for(let s=0;s<2;s++){
    const offset=groessen[0]+s*groessen[1]
    const ort=i=>offset+3*i
    // Ein relativ zur Umgebung abrupter Wechsel ist selbst unter
    // schneller Rotation sichtbar. Großräumige Verschiebung fällt weg.
    const reihe=new Uint8Array(anzahl)
    for(let i=0;i<n;i++){
      const a=proben[i],b=proben[(i+1)%n]
      for(let j=0;j<anzahl;j++){
        const k=ort(j)
        let x=0,y=0,z=0
        const ring=stern[j]
        for(let l=0;l<ring.length;l++){
          const u=ort(ring[l])
          x+=a[u]-b[u];y+=a[u+1]-b[u+1];z+=a[u+2]-b[u+2]
        }
        x=x/ring.length-a[k]+b[k];y=y/ring.length-a[k+1]+b[k+1];z=z/ring.length-a[k+2]+b[k+2]
        if(x*x+y*y+z*z>.00215**2)reihe[j]=1
      }
    }
    for(const {von,bis,gebiet} of teile){
      const abschnitt=['wade','fuss'].includes(gebiet)?(s?-1:1):gebiet==='hals'?2:0
      for(let j=von;j<bis;j++){
        if(!reihe[j])continue
        const k=ort(j),ring=new Set(stern[j])
        for(const z of stern[j])for(const w of stern[z])ring.add(w)
        ring.delete(j)
        // Innerer und äußerer Ring als bewegtes Bezugssystem. Einzelne
        // andere stark abgelenkte Punkte tragen weniger zur Führung bei.
        const w=Array.from(ring,z=>[ort(z),(reihe[z]?.22:1)*(stern[j].includes(z)?2:1)])
        const summe=w.reduce((a,t)=>a+t[1],0)
        const folge=proben.map(x=>{
          const mitte=new Vector3()
          for(const [u,g] of w)mitte.addScaledVector(p.fromArray(x,u),g/summe)
          const ursprung=new Vector3().fromArray(x,k)
          return {ursprung,rel:ursprung.clone().sub(mitte),wege:[]}
        })
        bahnen.push({k,folge,abschnitt,s,punkt:3*j})
      }
    }
  }
  if(!bahnen.length)return {anzahl:0,anzahlPunkte:0,maximum:0,rms:0}
  const kontakt=zwischenkontakt({index,anzahl,teile})
  const probe=new Float32Array(anzahl*3)
  const seite=(t,s)=>{
    const beginn=groessen[0]+s*groessen[1]
    return proben[t].subarray(beginn,beginn+probe.length)
  }
  const d2=(a,b)=>a.distanceToSquared(b)*1e6
  // Die Bewegung benachbarter Gewebepunkte liefert alternative
  // Ausgangslagen, keine an das Skelett festgehefteten Ziele.
  for(let i=0;i<n;i++){
    const {fest,aussen}=stellen(zeit(i))
    const versuche=[[],[]]
    for(const {folge,abschnitt,s,punkt} of bahnen){
      const {ursprung,rel,wege}=folge[i]
      const anlegen=(u)=>{
        if(u.lengthSq()>.013**2)return
        p.addVectors(ursprung,u)
        for(let j=0;j<3;j++){
          const f=fest.loesen(p.x,p.y,p.z,.00024,norm)
          if(f)p.copy(norm)
          const a=aussen.druck(p.x,p.y,p.z,.00036,norm,abschnitt)
          if(a)p.addScaledVector(norm,a)
          if(!f&&!a)break
        }
        r.subVectors(p,ursprung)
        if(wege.some(a=>d2(a.weg,r)<.16))return
        const verschoben=d2(p,ursprung)
        if(verschoben>169)return
        const kosten=verschoben*.23
        wege.push({weg:r.clone(),bezug:rel.clone().add(r),kosten})
      }
      wege.push({weg:new Vector3(),bezug:rel,kosten:0})
      for(const h of [-1,1,-2,2,-4,4,-8,8,-14,14]){
        const v=folge[(i+h+n)%n].rel
        q.subVectors(v,rel)
        if(q.lengthSq()>.0004**2)anlegen(q.multiplyScalar(.94))
      }
      for(const h of [1,3,7]){
        q.addVectors(folge[(i+h)%n].rel,folge[(i+n-h)%n].rel).multiplyScalar(.5).sub(rel)
        if(q.lengthSq()>.0004**2)anlegen(q)
      }
      for(const v of wege){
        p.addVectors(ursprung,v.weg)
        versuche[s].push({x:p.x,y:p.y,z:p.z,i:punkt,druck:0,v})
      }
    }
    for(let s=0;s<2;s++){
      kontakt.hindernisse(seite(i,s),versuche[s])
      for(const w of versuche[s])w.v.kosten+=10*w.druck
    }
  }
  // Kosten aller Übergänge. Auch bei zulässigen Endpunkten kann
  // der Weg in der Mitte tief in ein knöchernes Hindernis führen.
  for(let i=0;i<n;i++){
    const {fest,aussen}=stellen(zeit(i+.5))
    const vorher=i===0||i===m?i+1:i-1,nachher=i+1===m||i+1===n?i:(i+2)%n
    const versuche=[[],[]]
    for(const {folge,abschnitt,s,punkt} of bahnen){
      const a=folge[i],b=folge[(i+1)%n]
      const mitte=q.addVectors(a.ursprung,b.ursprung).multiplyScalar(.5625)
        .addScaledVector(folge[vorher].ursprung,-.0625).addScaledVector(folge[nachher].ursprung,-.0625)
      const kosten=a.kosten=new Float64Array(a.wege.length*b.wege.length)
      let k=0
      for(const u of a.wege)for(const v of b.wege){
        const d=d2(u.bezug,v.bezug)
        p.copy(mitte).addScaledVector(u.weg,.5).addScaledVector(v.weg,.5)
        const f=fest.druck(p.x,p.y,p.z,0,norm)
        const h=aussen.druck(p.x,p.y,p.z,0,norm,abschnitt)
        kosten[k]=v.kosten+.5*d+4*Math.max(0,Math.sqrt(d)-1.9)**2+150*1e6*(f*f+h*h)
        if(kosten.length>1)versuche[s].push({x:p.x,y:p.y,z:p.z,i:punkt,druck:0,k,kosten})
        k++
      }
    }
    for(let s=0;s<2;s++){
      // Die zweite Hülle bewegt sich selbst. Auch deren Kontaktlage
      // zwischen den Stützstellen aus der kubischen Bahn berechnen.
      const a=seite(i,s),b=seite((i+1)%n,s),l=seite(vorher,s),r=seite(nachher,s)
      for(let j=0;j<probe.length;j++)probe[j]=.5625*(a[j]+b[j])-.0625*(l[j]+r[j])
      kontakt.hindernisse(probe,versuche[s])
      for(const v of versuche[s])v.kosten[v.k]+=18*v.druck
    }
  }
  let anzahlPunkte=0,maximum=0,sum=0
  for(const {k,folge} of bahnen){
    // Kürzester geschlossener Weg im Schichtgraph. Der günstigste
    // Start im Rechenlauf darf nicht die gewählte Auflageseite vorgeben.
    let start=0
    for(let i=1;i<n;i++)if(folge[i].wege.length<folge[start].wege.length)start=i
    const a=folge.slice(start).concat(folge.slice(0,start))
    let ziel=Infinity,beste
    for(let j=0;j<a[0].wege.length;j++){
      let alt=new Float64Array(a[0].wege.length).fill(Infinity)
      alt[j]=0
      const pfad=[]
      for(let i=0;i<n;i++){
        const len=a[(i+1)%n].wege.length
        const neu=new Float64Array(len).fill(Infinity)
        const vorgaenger=new Uint8Array(len)
        const kosten=a[i].kosten
        for(let u=0;u<alt.length;u++)for(let v=0;v<len;v++){
          const wert=alt[u]+kosten[len*u+v]
          if(wert<neu[v]){neu[v]=wert;vorgaenger[v]=u}
        }
        pfad.push(vorgaenger)
        alt=neu
      }
      if(alt[j]>=ziel)continue
      ziel=alt[j]
      beste=new Uint8Array(n)
      let v=j
      for(let i=n-1;i>=0;i--)beste[(i+start)%n]=v=pfad[i][v]
    }
    for(let i=0;i<n;i++)if(beste[i]){
      const {ursprung,wege}=folge[i],d=wege[beste[i]].weg
      p.addVectors(ursprung,d).toArray(proben[i],k)
      const h=d.lengthSq()
      anzahlPunkte++
      maximum=Math.max(maximum,h);sum+=h
    }
  }
  return {anzahl:bahnen.length,anzahlPunkte,maximum:Math.sqrt(maximum),rms:Math.sqrt(sum/(n*anzahl*2))}
}
