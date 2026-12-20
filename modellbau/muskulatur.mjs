import {eigenkontakt} from './eigenkontakt.mjs'
import {MathUtils,Vector3,Color,BufferGeometry,Float32BufferAttribute,Mesh,MeshStandardMaterial,DynamicDrawUsage,Group,DoubleSide} from 'three'
import {zwischenrippen} from './sehnen.mjs'
import {muskeldruck,nachbarschaft} from './muskeldruck.mjs'
import {ruhelage} from './skelett.mjs'
import {registrierung} from './faserlage.mjs'
import {lageplan} from './ansatz.mjs'
import {faserzuege} from './zugwege.mjs'

const v=(...a)=>new Vector3(...a),weich=MathUtils.smoothstep
const elfenbein=new Color(0xece1c8)
const fleisch=[0xab5142,0xa54a3e,0xbb5c47,0xa34b47,0xb85b53,0xb65543].map(h=>new Color(h))

// Die Atlasdatei enthält zum Teil Sehne und Muskel in einer gemeinsamen
// Fläche. Der Verlauf der Übergangszone wird deshalb rekonstruiert.
function farbe(id,p,g,gruppe,hoehe){
  const [a,b]=hoehe,t=(p.y-a)/(b-a||1)
  let sehnig=.84*(1-weich(Math.min(t,1-t),.015,.109))
  if(g==='unterarm')sehnig=.93*(1-weich(p.y,id===1487?856:889,id===1487?930:991))
  if(g==='wade')sehnig=.93*(1-weich(p.y,85,227))
  if(g==='fuss'||g==='hand')sehnig*=.53
  if(g==='rumpf'||g==='brust'||g==='becken'||g==='blatt'||g==='kappe'||g==='hals')sehnig*=.5
  if(gruppe==='quadrizeps')sehnig=.96*(1-weich(p.y,411,497))
  if(gruppe==='beinbeuger')sehnig=Math.max(.35*sehnig,.92*(1-weich(p.y,398,474)))
  if(id===1478)sehnig=.98*(1-weich(p.y,1062,1118)+weich(p.y,1250,1302))
  if(id===1512)sehnig=.84*(1-weich(p.y,1060,1090)+weich(p.y,1283,1316))
  if(gruppe==='trizeps')sehnig=.91*(1-weich(p.y,1060,1144))
  if([1405,1423,1424,1471].includes(id))sehnig=.978
  if(id===9001)sehnig=.84*Math.max(1-weich(p.x,7,92-weich(p.y,938,1162)*52),weich(p.y,1230,1261))
  if(id===9002){
    const y=p.y-.082*p.x
    sehnig=.88*(1-weich(Math.min(p.x*3,Math.abs(y-982),Math.abs(y-1059),Math.abs(y-1118)),1.6,6))
  }
  if(id===9004||id===9005)sehnig=.8*(1-weich(p.x,38,74))
  if(id===9003)sehnig=.79*weich(p.y,1144,1189)
  return fleisch[id%fleisch.length].clone().lerp(elfenbein,sehnig)
}

// Oberflächliche Bündelrichtungen im anatomischen Ausgangsraum.
// Die farbigen Markierungen und die Struktur folgen denselben
// Materialpunkten. Einzelne Myofibrillen sind hier nicht aufgelöst.
function struktur(id,p,g,gruppe){
  const {x,y,z}=p
  if(id===9001)return [112*Math.atan2(1279-y,199-x),.14*y-z*.4]
  if(gruppe==='trapez')return [(y-1326)*(1+.0039*x),.33*z+.21*(y-1350)]
  if(gruppe==='brust')return [129*Math.atan2(y-(id===1447?1248:1229),216-x),.44*y+.14*z]
  if(gruppe==='saegemuskel')return [y+.35*z,x*.68]
  if(id===1452)return [x+.32*z-.64*y,z-.22*x]
  if(id===9004)return [x-.29*z+.71*y,z-.2*x]
  if(id===9005)return [y,.38*(z+x)]
  if(id===1418)return [y+.68*x-.31*z,.48*z+.22*x]
  if(id===1419||id===1420)return [77*Math.atan2(x-129,y-733),.68*z]
  if(g==='kappe')return [(x+.23*y-469)*.74,z-.035*y]
  if(g==='oberarm')return [x+.188*y+.08*z,z-.035*y-.09*x]
  if(g==='unterarm')return [x+.146*y+.05*z,z+.19*y]
  if(g==='fuss')return [x-.03*z,y]
  if(g==='blatt')return [y-.27*x,z+.34*x]
  if(g==='schenkel')return [x-.046*y+.12*z,z+.009*y]
  return [x+.085*z,z-.087*x]
}

function faserzeichnung(material){
  material.customProgramCacheKey=()=>'Bündel'
  material.onBeforeCompile=shader=>{
    const f='varying vec2 vBahn;\n'
    shader.vertexShader=f+'attribute vec2 bahn;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\n vBahn=bahn;')
    shader.fragmentShader=f+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 breite=fwidth(vBahn);
      vec2 akt=1.-smoothstep(vec2(.90),vec2(2.45),breite);
      vec2 grund=vBahn+.16*sin(.26*vBahn.yx)+.09*sin(.058*vBahn);
      vec2 muster=sin(grund*2.37+.43*sin(grund*.77))*.081*akt;
      muster+=.059*sin(grund*1.14+.56*sin(grund*.34))*(1.-smoothstep(vec2(1.6),vec2(3.9),breite));
      muster+=.034*cos(grund*.517)*(1.-smoothstep(vec2(3.),vec2(6.7),breite));
      diffuseColor.rgb*=1.+dot(muster,vec2(.78,.53));
    `)
  }
}

// Räumliches Deformationsgitter. Die beiden Figuren teilen sich die
// unveränderten Materialkoordinaten, die Bewegung wird getrennt gelöst.
function material(daten,vorgabe){
  const ecken=[],nr=[],gewichte=[],index=[],farben=[],teile=[],bahnen=[]
  let anzahl=0
  for(const [id,{gebiet,gruppe}] of lageplan){
    const {punkte,index:ix}=daten[id]
    const von=anzahl,erster=index.length
    const ymin=Math.min(...punkte.map(p=>p.y)),ymax=Math.max(...punkte.map(p=>p.y))
    const zellen=new Map()
    const delta=id===1478||id===1512?5:gebiet==='becken'?12:id===9002?11:id===9001?5:gebiet==='hand'||gebiet==='fuss'?11:gebiet==='unterarm'?13:
      ['oberarm','blatt','kappe'].includes(gebiet)?15:22
    const anf=ecken.length
    const medial=Math.max(0,(id===1558?4.6:id===1550?2.45:.47)-Math.min(...punkte.map(p=>p.x)))
    for(const p of punkte){
      const x=(p.x+medial*(1-weich(p.x,-2,24)))/delta,y=p.y/delta,z=p.z/delta
      const a=Math.floor(x),b=Math.floor(y),c=Math.floor(z)
      if(!vorgabe)for(let i=0;i<8;i++){
        const u=a+(i&1),w=b+((i>>1)&1),t=c+(i>>2)
        const key=u+128*(w+256*t)
        if(!zellen.has(key))zellen.set(key,ecken.push([u*delta,w*delta,t*delta])-1)
        nr.push(3*zellen.get(key))
        gewichte.push((1-Math.abs(x-u))*(1-Math.abs(y-w))*(1-Math.abs(z-t)))
      }
      bahnen.push(...struktur(id,p,gebiet,gruppe))
      farben.push(...farbe(id,p,gebiet,gruppe,[ymin,ymax]).toArray())
      anzahl++
    }
    const a=v(),b=v(),c=v()
    let volumen=0
    for(let i=0;i<ix.length;i+=3){
      a.subVectors(punkte[ix[i]],punkte[0])
      b.subVectors(punkte[ix[i+1]],punkte[0])
      c.subVectors(punkte[ix[i+2]],punkte[0])
      volumen+=a.dot(b.cross(c))
    }
    for(let i=0;i<ix.length;i+=3){
      index.push(von+ix[i],von+ix[i+(volumen<0?2:1)],von+ix[i+(volumen<0?1:2)])
    }
    teile.push({id,gebiet,gruppe,von,bis:anzahl,erster,ende:index.length,anf,letzte:ecken.length})
  }
  const netz={ecken,nr:Uint32Array.from(nr),gewichte:Float32Array.from(gewichte),
    index:Uint32Array.from(index),bahnen:Float32Array.from(bahnen),farben:Float32Array.from(farben),teile,anzahl}
  return vorgabe?netz:Object.assign(netz,nachbarschaft(netz,daten))
}

const materialien=[new WeakMap(),new WeakMap()]
function schicht(j,gewebe,material){
  const {anzahl,nr,ecken,gewichte,farben,teile}=gewebe
  const g=new BufferGeometry(),mesh=new Mesh(g,material)
  mesh.frustumCulled=false
  mesh.name=j===0?'Muskel_L':'Muskel_R'
  const pos=new Float32BufferAttribute(new Float32Array(anzahl*3),3)
  pos.setUsage(DynamicDrawUsage)
  g.setAttribute('position',pos)
  const c=new Float32BufferAttribute(farben,3).setUsage(DynamicDrawUsage)
  g.setAttribute('color',c)
  g.setAttribute('bahn',new Float32BufferAttribute(gewebe.bahnen,2))
  const ix=gewebe.index.slice()
  if(j===1)for(let i=0;i<ix.length;i+=3)[ix[i],ix[i+1]]=[ix[i+1],ix[i]]
  g.setIndex(Array.from(ix))
  const ar=new Float32Array(ecken.length*3)
  let referenz
  function stellen(d,profil,druck,ruhe=false){
    const position=pos.array
    const abbilden=registrierung(d,j,profil)
    for(const {id,gebiet,gruppe,anf,letzte} of teile){
      for(let i=anf;i<letzte;i++){
        const [x,y,z]=ecken[i]
        abbilden(id,gebiet,gruppe,x,y,z).toArray(ar,3*i)
      }
    }
    for(let i=0,r=0;i<position.length;i+=3){
      let x=0,y=0,z=0
      for(let s=0;s<8;s++,r++){
        const j=nr[r],w=gewichte[r]
        x+=ar[j]*w;y+=ar[j+1]*w;z+=ar[j+2]*w
      }
      position[i]=x;position[i+1]=y;position[i+2]=z
    }
    if(ruhe){
      referenz=druck.referenz(position,j===0?1:-1)
      return
    }
    d.materialprobe?.(position,j+1)
    if(druck)profil.kontakte=druck.loesen(position,j===0?1:-1,referenz,abbilden.mitte)
    pos.needsUpdate=true
    g.computeVertexNormals()
  }
  // Gleiche Gruppenwahl wie in Karte und äußerer Schicht. Die hellen
  // Sehnenzonen behalten ihre eigene Farbe am Übergang zum Muskelbauch.
  const zuletzt=new Map()
  function markieren(palette){
    const neu=new Map()
    for(const {id,von,bis} of teile){
      const gruppe=lageplan.get(id).auswahl
      if(!gruppe)continue
      const ziel=palette.get(gruppe)
      if(!ziel&&!zuletzt.has(gruppe))continue
      if(ziel){
        neu.set(gruppe,ziel.clone())
        if(zuletzt.get(gruppe)?.equals(ziel))continue
      }
      if(!ziel)c.array.set(farben.subarray(3*von,3*bis),3*von)
      else for(let j=3*von;j<3*bis;j+=3){
        const w=.96*(1-weich(farben[j+1],.13,.69))
        c.array[j]=MathUtils.lerp(farben[j],ziel.r,w)
        c.array[j+1]=MathUtils.lerp(farben[j+1],ziel.g,w)
        c.array[j+2]=MathUtils.lerp(farben[j+2],ziel.b,w)
      }
      c.addUpdateRange(3*von,3*(bis-von))
      c.needsUpdate=true
    }
    zuletzt.clear()
    for(const [id,f] of neu)zuletzt.set(id,f)
  }
  return {mesh,stellen,markieren}
}

export function muskulatur(haut,daten,knochen,vorgabe=false){
  const speicher=materialien[Number(vorgabe)]
  if(!speicher.has(daten))speicher.set(daten,material(daten,vorgabe))
  const gewebe=speicher.get(daten)
  const gruppe=new Group()
  gruppe.name='Muskulatur'
  const materialA=new MeshStandardMaterial({roughness:.72,vertexColors:true,side:DoubleSide})
  faserzeichnung(materialA)
  const seiten=[0,1].map(j=>schicht(j,gewebe,materialA))
  const profil=faserzuege(haut)
  for(const s of seiten)gruppe.add(s.mesh)
  const atmung=knochen&&zwischenrippen(knochen)
  if(atmung)gruppe.add(atmung.mesh)
  const druck=!vorgabe&&knochen&&muskeldruck(haut,knochen,gewebe,daten)
  if(druck){
    const ruhe=ruhelage(knochen),daten=profil(ruhe,{})
    druck.stellen(ruhe)
    for(const [j,s] of seiten.entries())s.stellen(ruhe,daten[j===0?1:-1],druck,true)
  }
  function stellen(d){
    atmung?.stellen(d)
    if(vorgabe)return
    const f=d.profil??=profil(d)
    druck?.stellen(d)
    for(const [j,s] of seiten.entries())s.stellen(d,f[j===0?1:-1],druck)
    return f
  }
  function entfernen(){
    for(const s of seiten)s.mesh.geometry.dispose()
    atmung?.mesh.geometry.dispose();atmung?.mesh.material.dispose()
    gruppe.removeFromParent()
    materialA.dispose()
  }
  let nachfuehren
  function feinkontakt(flaechen){
    nachfuehren??=eigenkontakt(gewebe,daten).ausschnitt
    for(const [j,g] of seiten.entries())nachfuehren(g.mesh.geometry.attributes.position.array,j===0?1:-1,flaechen)
  }
  return {gruppe,stellen,entfernen,gewebe,feinkontakt,seiten:seiten.map(s=>s.mesh),
    markieren:palette=>seiten.forEach(s=>s.markieren(palette))}
}
