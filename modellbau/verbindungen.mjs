import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'

// SHA-256 (96 Bit) der sortierten Paare von Bauteil-IDs, die in der
// geprüften Grundstellung ineinandergreifen (Schweißnähte, Verschraubungen,
// Lager, Gummierung, Beschriftungen). Nur nach Sichtung der geänderten
// Verbindungen anpassen. Eine Übung darf hier keine Paare hinzufügen.
const abnahme={
  "backboard": "37675ad644e76705e073b0e1",
  "baender": "e3b0c44298fc1c149afbf4c8",
  "bank": "0005ae2930a13d2295076bb8",
  "bank_aufsatz": "1100754158fc585d8173e06d",
  "crosstrainer": "cef4013a6c8f706ffb0f8821",
  "deckensprossen": "749668ef07fc0d838ff1cbbb",
  "dips": "d41ffe8bd9a01d72712ca595",
  "garten_kurzhanteln": "5bff95cdd006621e24a0c756",
  "garten_langhantel": "c8efd19fe974492aa2d211ea",
  "garten_sz": "b73b280765dd06e4c1cd2421",
  "giboard": "662b15241bc9f5f8cc9d9d2d",
  "griffe": "97f74fafdf99442c17ac66f2",
  "hangboard": "5702a93ef095c2b61cadfb25",
  "kabelgriffe": "21b25da087ff2007c94aea86",
  "kettlebell": "bcf5fe441378f2e7b0b32718",
  "klimmzugstange": "53837295747124723dcbac5c",
  "kurzhanteln": "43d72b9af44dfe47b75f443a",
  "langhantel": "271f7c06d8121e9d3299fea0",
  "leisten": "f0799a86cd3b16bdbbfdb639",
  "multipresse": "e8d08147fac6604aae43755b",
  "parallettes": "4fef5b52be2638ef7413d4e1",
  "pockets": "d7b1f5005e41fe7eaa6985cb",
  "ringe": "2803ede2b212ddd1406f6f4b",
  "rudergeraet": "bda516f47e2b3defb7372f9d",
  "rudergriff": "8705e49e0dab17d07bf95200",
  "scheiben": "0d3da0e7d35a94622ce1aaaf",
  "sloper": "d91afc99a38c038008e71e35",
  "sportpark": "696cd4ce79fdb5f6e14cfaa9",
  "sprossen_l": "3682cbf8426ca2368d6fa28b",
  "sprossen_zubehoer": "7226aa63ea71cebc83438fbd",
  "sprossenwand": "3c613bd383273a093ebfd9a2",
  "sz": "47f562b33426bfc9abb9460e",
  "tolymp_cross": "d74798f70457dd4336697d34"
}
export const anschluesse=new Set()
export function abgleichen(id,paare){
  const wert=createHash('sha256').update([...paare].sort().join(',')).digest('hex').slice(0,24)
  assert.equal(wert,abnahme[id],id+' · Montage geändert. Kontakte prüfen: '+[...paare].join(' '))
  for(const p of paare)anschluesse.add(p)
}
export function verbindung(a,b){
  const pa=a.userData.bauteil,pb=b.userData.bauteil
  if(!pa||!pb||pa===pb)return
  const geraet=pa.split('/')[0]
  if(geraet!==pb.split('/')[0])return
  const wurzel=m=>{
    for(let o=m;o;o=o.parent)if(o.name===geraet)return o
  }
  const g=wurzel(a)
  if(g&&g===wurzel(b))return [pa,pb].sort().join('+')
}

