import {ShapeUtils,Vector2,Vector3} from 'three'

// Flächen für die Bewegung aufbereiten. Eine unverformte, ebene Faszie
// lässt sich mit sehr wenigen langen Dreiecken darstellen. Über einem
// Gelenk würden sie aber die Sehne abschneiden. Die maximale Kantenlänge
// folgt deshalb der Ausdehnung und der Lage des jeweiligen Gewebes.
const v=()=>new Vector3()
const {min,max,sqrt}=Math
const n1=v(),n2=v(),k1=v(),k2=v()
const normal=(a,b,c,n)=>n.crossVectors(k1.subVectors(b,a),k2.subVectors(c,a))
const schluessel=(a,b)=>a<b?a*1e6+b:b*1e6+a

// Der Atlas enthält sehr kleine, abgetrennte Segmentierungsreste.
// Anatomische Bündel mit mehreren Köpfen werden gemeinsam verarbeitet.
export function bereinigen(x,ix){
  const wurzel=Uint32Array.from({length:x.length/3},(_,i)=>i)
  const unten=i=>{
    while(wurzel[i]!==i)i=wurzel[i]=wurzel[wurzel[i]]
    return i
  }
  for(let i=0;i<ix.length;i+=3){
    const j=unten(ix[i])
    wurzel[unten(ix[i+1])]=j;wurzel[unten(ix[i+2])]=j
  }
  const masse=new Float64Array(wurzel.length)
  const a=v(),b=v(),c=v()
  for(let i=0;i<ix.length;i+=3){
    a.fromArray(x,3*ix[i]);b.fromArray(x,3*ix[i+1]);c.fromArray(x,3*ix[i+2])
    masse[unten(ix[i])]+=a.dot(b.cross(c))/6
  }
  // Außenflächen der einzelnen Segmente haben dieselbe Orientierung.
  // Kleine eingeschlossene Hohlräume erschweren das Kontaktvorzeichen.
  let gross=0
  for(const z of masse)if(Math.abs(z)>Math.abs(gross))gross=z
  const aus=[]
  for(let i=0;i<ix.length;i+=3){
    if(masse[unten(ix[i])]*Math.sign(gross)>min(3,Math.abs(gross)*.009))aus.push(ix[i],ix[i+1],ix[i+2])
  }
  return Uint32Array.from(aus)
}

function netz(p,ix){
  const kanten=new Map(),liste=p.map(()=>[])
  for(let i=0;i<ix.length;i+=3){
    for(let j=0;j<3;j++){
      const l=i+j,a=ix[l],b=ix[i+(j+1)%3]
      liste[a].push(l)
      const id=schluessel(a,b)
      const k=kanten.get(id)
      if(!k)kanten.set(id,{a,b,l,m:-1,w:p[a].distanceToSquared(p[b])})
      else k.m=k.m===-1&&a===k.b?l:-2
    }
  }
  return {kanten,liste}
}
const fort=l=>l%3===2?l-2:l+1
const davor=l=>l%3===0?l+2:l-1
// Zuerst die längste Kante halbieren. Die beiden Nachbarflächen
// erhalten immer denselben neuen Punkt, auch an dünnen Rändern.
function teilen(p,ix,grenze){
  for(let r=0;r<32;r++){
    const lang=new Map()
    for(let i=0;i<ix.length;i++){
      const a=ix[i],b=ix[fort(i)],w=p[a].distanceToSquared(p[b])
      if(w>grenze){
        const id=schluessel(a,b)
        let k=lang.get(id)
        if(!k){k={w,l:[]};lang.set(id,k)}
        k.l.push(i)
      }
    }
    if(!lang.size)break
    const belegt=new Uint8Array(ix.length/3)
    for(const {l} of [...lang.values()].sort((a,b)=>b.w-a.w)){
      if(l.some(j=>belegt[Math.floor(j/3)]))continue
      const m=p.length
      p.push(p[ix[l[0]]].clone().lerp(p[ix[fort(l[0])]],.5))
      for(const j of l){
        belegt[Math.floor(j/3)]=1
        ix.push(m,ix[fort(j)],ix[davor(j)])
        ix[fort(j)]=m
      }
    }
  }
}
function drehen(p,ix,breite){
  const {kanten}=netz(p,ix)
  const gefasst=new Uint8Array(ix.length/3)
  const grenze=(breite*1.52)**2
  for(const {a,b,l,m,w} of kanten.values()){
    const u=Math.floor(l/3),r=Math.floor(m/3)
    if(m<0||gefasst[u]||gefasst[r])continue
    const c=ix[davor(l)],d=ix[davor(m)]
    const x=p[a],y=p[b],z=p[c],q=p[d],w1=z.distanceToSquared(q)
    if(w1>=grenze||w1>=w*1.14||kanten.has(schluessel(c,d)))continue
    const links=x.distanceToSquared(z)+y.distanceToSquared(z)
    const rechts=x.distanceToSquared(q)+y.distanceToSquared(q)
    const l1=normal(x,y,z,n1).length(),l2=normal(y,x,q,n2).length()
    if(n1.dot(n2)<l1*l2*.957)continue
    if(Math.abs(k1.subVectors(q,x).dot(n1))>breite*.078*l1)continue
    const vorher=min(l1/(w+links),l2/(w+rechts))
    const g=n1.add(n2)
    const neu1=normal(z,q,y,n2).length()
    if(n2.dot(g)<=0)continue
    const neu2=normal(q,z,x,n2).length()
    if(n2.dot(g)<=0)continue
    const nachher=min(neu1/(w1+z.distanceToSquared(y)+q.distanceToSquared(y)),
      neu2/(w1+z.distanceToSquared(x)+q.distanceToSquared(x)))
    if(nachher<vorher*1.041)continue
    ix[l]=c;ix[fort(l)]=d;ix[davor(l)]=b
    ix[m]=d;ix[fort(m)]=c;ix[davor(m)]=a
    kanten.set(schluessel(c,d),{m:-1})
    gefasst[u]=gefasst[r]=1
  }
}

// Die Verschiebung eines Randpunkts verändert das Volumen um das
// Skalarprodukt mit der vektoriellen Fläche des betroffenen Fächers.
// Am stärksten belasten wir die Abweichung quer zur ursprünglichen
// Tangentialebene. So bleiben die zwei Seiten dünner Bänder getrennt.
function kuerzen(p,ix,t){
  const {liste,kanten}=netz(p,ix)
  const benutzt=new Uint8Array(p.length),oben=(t*1.61)**2
  const x=v(),versch=v()
  const kurz=[...kanten.values()].filter(e=>e.m>=0&&e.w<(.79*t)**2).sort((a,b)=>a.w-b.w)
  let n=0
  for(const {a,b,w} of kurz){
    if(benutzt[a]||benutzt[b])continue
    const nachbar=new Set(liste[a].map(i=>ix[fort(i)]))
    const gemeinsam=liste[b].filter(i=>nachbar.has(ix[fort(i)]))
    if(gemeinsam.length!==2||liste[a].length+liste[b].length<7)continue
    const ring=[...liste[a],...liste[b]]
    const vorher=ring.filter(i=>ix[fort(i)]!==a&&ix[fort(i)]!==b&&ix[davor(i)]!==a&&ix[davor(i)]!==b)
    if(vorher.length!==ring.length-4)continue
    versch.subVectors(p[b],p[a])
    let u=0,v=0,h=0,g=0,gesamt=0
    for(const i of ring){
      const o=p[ix[i]],y=p[ix[fort(i)]],z=p[ix[davor(i)]]
      const f=normal(o,y,z,n1).length()
      if(f<1e-10)continue
      const k=versch.dot(n1)
      if(ix[i]===a){u+=k*k/f;h+=k}else{v+=k*k/f;g+=k}
      gesamt+=f
    }
    const s=.008*w*gesamt
    const f=(v+s)/(u+v+2*s||1)
    if((u*f*f+v*(1-f)**2)>(t*.05)**2*gesamt)continue
    if(Math.abs(h*f-g*(1-f))>t*.009*gesamt)continue
    x.copy(p[a]).addScaledVector(versch,f)
    let ok=true
    for(const i of vorher){
      const o=p[ix[i]],y=p[ix[fort(i)]],z=p[ix[davor(i)]]
      if(x.distanceToSquared(y)>oben){ok=false;break}
      const la=normal(o,y,z,n1).lengthSq()
      const lb=normal(x,y,z,n2).lengthSq()
      if(lb<la*.021||n1.dot(n2)<.68*sqrt(la*lb)){ok=false;break}
    }
    if(!ok)continue
    // Sperre alle Kanten des Fächers für den aktuellen Durchgang.
    for(const i of ring)benutzt[ix[fort(i)]]=1
    for(const i of liste[b])ix[i]=a
    p[a].copy(x)
    n++
  }
  if(n){
    let j=0
    for(let i=0;i<ix.length;i+=3){
      const a=ix[i],b=ix[i+1],c=ix[i+2]
      if(a!==b&&b!==c&&c!==a){ix[j++]=a;ix[j++]=b;ix[j++]=c}
    }
    ix.length=j
  }
  return n
}

export function aufteilen(x,indices,gebiet){
  const p=[],remap=new Map(),ix=[]
  for(const j of indices){
    if(!remap.has(j))remap.set(j,p.push(v().fromArray(x,3*j))-1)
    ix.push(remap.get(j))
  }
  let flaeche=0
  for(let i=0;i<ix.length;i+=3)flaeche+=normal(p[ix[i]],p[ix[i+1]],p[ix[i+2]],n1).length()*.5
  const fein=gebiet==='fuss'||gebiet==='hand'
  const maxBreite=fein?4.6:gebiet==='unterarm'?6:gebiet==='oberarm'?6.8:9.2
  const t=min(maxBreite,max(fein?2.58:3.7,sqrt(flaeche/217)))
  teilen(p,ix,(1.55*t)**2)
  for(let i=0;i<14;i++){
    drehen(p,ix,t)
    if(!kuerzen(p,ix,t)&&i>2)break
  }
  drehen(p,ix,t)
  teilen(p,ix,(t*1.64)**2)
  const werte=new Float32Array(p.length*3)
  for(let i=0;i<p.length;i++)p[i].toArray(werte,i*3)
  return [Uint32Array.from(ix),werte]
}

// In der Datei entspricht eine Gittereinheit 0,05 mm. Sehr feine
// Ränder können beim Runden zusammenfallen. In diesem Fall die Lage
// im kleinsten Nachbarwürfel wählen, bei der alle angrenzenden
// Dreiecke Fläche behalten. Weder Kanten auftrennen noch Löcher füllen.
export function runden(p,ix){
  const punkte=Array.from({length:p.length/3},(_,i)=>v().fromArray(p,i*3))
  const liste=punkte.map(()=>[])
  for(let i=0;i<ix.length;i+=3)for(let j=i;j<i+3;j++)liste[ix[j]].push(i)
  const guete=i=>normal(punkte[ix[i]],punkte[ix[i+1]],punkte[ix[i+2]],n1).lengthSq()
  const schritt=v()
  for(let i=0;i<ix.length;i+=3){
    if(guete(i)>0)continue
    for(let r=1;r<=3&&!guete(i);r++)for(let j=i;j<i+3&&!guete(i);j++){
      const l=ix[j],a=punkte[l],alt=a.clone()
      let best=0
      for(let x=-r;x<=r;x++)for(let y=-r;y<=r;y++)for(let z=-r;z<=r;z++){
        a.copy(alt)
        a.x+=x;a.y+=y;a.z+=z
        const w=min(64,...liste[l].map(guete))/(x*x+y*y+z*z||1)
        if(w>best){best=w;schritt.copy(a)}
      }
      a.copy(best?schritt:alt)
      a.toArray(p,l*3)
    }
  }
  const kanten=new Map()
  for(let i=0;i<ix.length;i++){
    if(i%3===0&&!guete(i))throw Error('Eingefallene Muskelfläche')
    const a=ix[i],b=ix[fort(i)]
    if(punkte[a].distanceToSquared(punkte[b])>300**2)throw Error('Ungestützte Muskelfläche')
    const k=schluessel(a,b)
    const richtung=a<b?1:-1
    if(!kanten.has(k))kanten.set(k,richtung)
    else if(kanten.get(k)===-richtung)kanten.set(k,0)
    else throw Error('Verzweigte Muskelfläche')
  }
  for(const z of kanten.values())if(z)throw Error('Offene Muskelfläche')
}

// Im Atlas sind die langen Fingersehnen mit den Muskelbäuchen verbunden.
// Für die Beugung werden diese Anteile ab dem Handgelenk durch eigene
// Züge auf den beweglichen Fingergliedern ersetzt. Jeden der voneinander
// getrennten Querschnitte ein Mal schließen, auch beim vierteiligen Fächer.
export function anschnitt(x,ix,h,achse=1){
  const u=(achse+1)%3,w=(achse+2)%3
  const punkte=Array.from(x),index=[],motiv=new Map(),rand=new Map()
  function schnitt(i,j){
    const k=schluessel(i,j)
    if(motiv.has(k))return motiv.get(k)
    const t=(h-x[3*i+achse])/(x[3*j+achse]-x[3*i+achse])
    const v=a=>x[3*i+a]+t*(x[3*j+a]-x[3*i+a])
    const n=punkte.length/3
    punkte.push(v(0),v(1),v(2))
    punkte[n*3+achse]=h
    motiv.set(k,n)
    return n
  }
  for(let i=0;i<ix.length;i+=3){
    const poly=[]
    let von,bis
    for(let j=i;j<i+3;j++){
      const a=ix[j],b=ix[fort(j)],links=x[3*a+achse]>h,rechts=x[3*b+achse]>h
      if(links)poly.push(a)
      if(links===rechts)continue
      const ort=schnitt(a,b)
      poly.push(ort)
      if(links)von=ort
      else bis=ort
    }
    if(von!==undefined)rand.set(bis,von)
    for(let j=2;j<poly.length;j++)index.push(poly[0],poly[j-1],poly[j])
  }
  while(rand.size){
    const i=rand.keys().next().value
    let j=i
    const spur=[]
    do{
      if(!rand.has(j))throw Error('Unvollständige Schnittkante')
      spur.push(j)
      const folge=rand.get(j)
      rand.delete(j);j=folge
    }while(j!==i)
    const kontur=spur.map(n=>new Vector2(punkte[3*n+u],punkte[3*n+w]))
    const drehen=ShapeUtils.isClockWise(kontur)
    for(const [a,b,c] of ShapeUtils.triangulateShape(kontur,[])){
      index.push(spur[a],spur[drehen?c:b],spur[drehen?b:c])
    }
  }
  return [Float32Array.from(punkte),Uint32Array.from(index)]
}
