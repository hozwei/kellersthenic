import {Vector3} from 'three'
import {eigenkontakt} from './eigenkontakt.mjs'
import {baum} from './gleitflaechen.mjs'
import {zwischenkontakt} from './gleitspur.mjs'
import {interpolieren} from './spur.mjs'

// Die Kompression verändert jeden Punkt nur wenig, kann aber dünne
// Lamellen aneinander vorbeischieben. An den gespeicherten Stellungen
// und an sieben Zwischenzeiten pro Intervall dieselbe kubische
// Interpolation wie im Browser auswerten.
// Gespeichert werden keine Auslenkungen, nur betroffene Flächenpaare.
// An jedem Zwischenbild entscheidet erst die aktuelle Geometrie.
export function kontaktplan(material,daten,stellen,speicher){
  const {teile,index}=material
  const pruefen=eigenkontakt(material,daten)
  // Ein korrigierter Eckpunkt gehört auch zu seinen Nachbarflächen.
  // Ihre möglichen Paare für die erneute Kontrolle im Browser aufnehmen.
  const nachbarn=Array.from({length:material.anzahl},()=>[])
  for(let i=0;i<index.length;i++)nachbarn[index[i]].push(i-i%3)
  function rand(plan){
    const beteiligt=new Set()
    const paare=new Set()
    const aufnehmen=(i,j)=>{
      if(i===j)return
      const x=Math.min(i,j),y=Math.max(i,j)
      paare.add(x*1048576+y)
    }
    function stern(i,aktion){
      for(let j=0;j<3;j++)for(const p of nachbarn[index[i+j]])aktion(p)
    }
    for(const k of plan){
      const a=Math.floor(k/1048576),b=k%1048576
      aufnehmen(a,b)
      stern(a,p=>{beteiligt.add(p);aufnehmen(b,p)})
      stern(b,p=>{beteiligt.add(p);aufnehmen(a,p)})
    }
    for(const i of beteiligt)stern(i,j=>{if(i<j&&beteiligt.has(j))aufnehmen(i,j)})
    return paare
  }
  return (felder,kopf)=>{
    const n=felder.length,m=n/2,zyklen=[],auflage=[],partner=[]
    const richtung=new Vector3()
    const {dauer,zugEnde,halteEnde}=kopf
    const ausgaben=kopf.groessen.map(a=>new Float32Array(a))
    const [offset,breite]=kopf.groessen
    const basis=felder[0].subarray(offset,offset+breite)
    const gleiten=zwischenkontakt(material,false,basis)
    const netz=baum(teile,index,basis)
    const lade=speicher?.(kopf,felder)
    function abschnitt(i){
      const fund=new Set(),nahe=new Set(),kontakte=new Set()
      for(const f of [0,.125,.25,.375,.5,.625,.75,.875]){
        const u=(i+f)/m
        const zeit=u<=1?zugEnde*u:halteEnde+(u-1)*(dauer-halteEnde)
        interpolieren(felder,zeit,kopf,ausgaben)
        // Bei engen Gelenken können selbst korrekte Schlüsselbilder
        // nach Interpolation durch den Knochen schneiden. Die
        // Gegenfläche der gerade angezeigten Pose ist verbindlich.
        const {fest,aussen}=stellen(zeit)
        let nr=0
        for(const [j,x] of ausgaben.entries()){
          for(let k=0;k<x.length;k+=3,nr++){
            if(j){
              if(gleiten.rand(x,k,j===1?1:-1,fest,aussen,true))nahe.add(nr)
              continue
            }
            if(!fest.druck(x[k],x[k+1],x[k+2],.00012,richtung))continue
            nahe.add(nr)
            if(fest.loesen(x[k],x[k+1],x[k+2],.000045,richtung))richtung.toArray(x,k)
          }
        }
        for(let j=1;j<=2;j++)gleiten.erfassen(ausgaben[j],kontakte)
        const plan=Uint32Array.from(kontakte).sort()
        for(let j=1;j<=2;j++){
          gleiten.trennen(ausgaben[j],j===1?1:-1,fest,aussen,plan)
          pruefen(ausgaben[j],j===1?1:-1,netz,fest,5,fund)
        }
      }
      return [fund,nahe,kontakte]
    }
    for(let i=0;i<n;i++){
      const [fund,nahe,kontakte]=lade?lade(i,abschnitt):abschnitt(i)
      zyklen.push(fund)
      auflage.push(nahe)
      partner.push(kontakte)
      if((i+1)%16===0)console.log(kopf.id,'Kontaktplan',i+1,'von',n)
    }
    const paare=zyklen.map((paare,i)=>{
      const plan=new Set(paare)
      for(const j of [(i+1)%n,(i+n-1)%n])for(const k of zyklen[j])plan.add(k)
      const bereich=rand(plan)
      const folge=new Uint32Array(2*bereich.size)
      let p=0
      for(const k of bereich){
        folge[p++]=Math.floor(k/1048576)
        folge[p++]=k%1048576
      }
      return folge
    })
    const zusammen=listen=>listen.map((set,i)=>{
      const alle=new Set(set)
      for(const j of [(i+1)%n,(i+n-1)%n])for(const k of listen[j])alle.add(k)
      return Uint32Array.from(alle).sort()
    })
    return {paare,auflagen:zusammen(auflage),nachbarn:zusammen(partner)}
  }
}
