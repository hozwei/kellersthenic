import {hartgewebe} from './hartgewebe.mjs'
import {unterhaut} from './unterhaut.mjs'

// Die Oberflächen zwischen Knochen und Unterhaut verwenden in einem
// Zeitabschnitt dasselbe Kontaktfeld. Auswahl und Kamera ändern es nicht.
const felder=new WeakMap()
export function zwischenraum(haut,knochen,d){
  let feld=felder.get(knochen)
  if(!feld){
    feld={fest:hartgewebe(knochen),aussen:unterhaut(haut)}
    felder.set(knochen,feld)
  }
  if(d!==feld.pose){
    feld.fest.stellen(d.ruhe)
    if(!d.ruhe)feld.aussen.stellen()
    feld.pose=d
  }
  return feld
}
