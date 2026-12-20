import {faltenprobe,auflegen} from './faltenprobe.mjs'
import {muskulatur as gewebeform} from './muskulatur.mjs'
import {eigenkontakt} from './eigenkontakt.mjs'
import {baum} from './gleitflaechen.mjs'
import {zwischenkontakt} from './gleitspur.mjs'
import {zwischenraum} from './zwischenraum.mjs'

// Die vorberechneten Clips erhalten ihren Feinkontakt bei der Wiedergabe.
// Freie Bewegungen haben keinen gespeicherten Kontaktplan. Nach der
// Volumenkorrektur die tatsächlich benachbarten Flächen beider Hälften
// neu suchen und mit demselben Verfahren gegeneinander verschieben.
export function muskulatur(haut,daten,knochen,vorgabe=false){
  const m=gewebeform(haut,daten,knochen,vorgabe)
  if(!knochen)return m
  if(vorgabe){
    // Auch der Positionsdienst liefert fertige Netze, hat aber keine
    // zeitliche Interpolation. Nur die Clipwiedergabe ruft feinkontakt auf.
    let pruefen,entfalten,spur=false,kandidaten
    function feinkontakt(plan){
      spur=true
      kandidaten=plan
      m.feinkontakt(plan)
    }
    function stellen(d){
      const profil=m.stellen(d)
      if(!spur)return profil
      spur=false
      pruefen??=faltenprobe(m.gewebe)
      for(const [j,objekt] of m.seiten.entries()){
        const x=objekt.geometry.attributes.position
        let veraendert=false
        for(let k=0;k<5;k++){
          const plan=pruefen(x.array,kandidaten)
          if(!plan)break
          entfalten??=eigenkontakt(m.gewebe,daten).ausschnitt
          entfalten(x.array,j===0?1:-1,plan)
          auflegen(x.array,m.gewebe.index,plan,zwischenraum(haut,knochen,d).fest)
          veraendert=true
        }
        if(veraendert){
          x.needsUpdate=true
          objekt.geometry.computeVertexNormals()
        }
      }
      return profil
    }
    return {...m,stellen,feinkontakt}
  }
  const {anzahl,teile}=m.gewebe
  // Feste Unterteilung für gleiche Ergebnisse beim direkten Aufruf,
  // beim Wechsel der Seite und beim ersten Bild im Hintergrundprozess.
  const ruhe=new Float32Array(3*anzahl)
  for(const {von,id} of teile){
    daten[id].punkte.forEach((p,i)=>p.toArray(ruhe,3*(von+i)))
  }
  const gleiten=zwischenkontakt(m.gewebe,false,ruhe)
  const entfalten=eigenkontakt(m.gewebe,daten)
  const netz=baum(teile,m.gewebe.index,ruhe)
  const punkte=m.seiten.map(seite=>seite.geometry.attributes.position.array)
  function stellen(d){
    const profil=m.stellen(d)
    const {fest,aussen}=zwischenraum(haut,knochen,d)
    for(const [j,x] of punkte.entries()){
      const kandidaten=new Set()
      gleiten.erfassen(x,kandidaten)
      if(!kandidaten.size)continue
      const plan=Uint32Array.from(kandidaten).sort()
      gleiten.trennen(x,j===0?1:-1,fest,aussen,plan)
      // In einer freien Pose kann sich auch ein an die Kontaktfläche
      // angrenzendes Dreieck umschlagen. Den ganzen Muskel prüfen,
      // einschließlich der Umlenkung am Knochen.
      entfalten(x,j===0?1:-1,netz,fest)
      m.seiten[j].geometry.computeVertexNormals()
    }
    return profil
  }
  return {...m,stellen}
}
