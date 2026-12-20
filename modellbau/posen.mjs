// Gemeinsame Angaben für Betrachter, Prüfungen und Clip-Export.
// Auf den Eintrag folgt die passende Gelenkbahn in mobilitaet.mjs.
// blick = Azimut (Grad), Blickhöhe (Radiant), Ziel x/y/z, Breite, Höhe.
// Die Abmessungen gelten in Metern bei 1,80 m. Blick und Ziel werden
// bei einseitigen Bewegungen gespiegelt. Ein Umlauf endet am Start.
const grund=[
  {id:'stand',titel:'Stand',blick:[-19,.078,.015,.895,.018,.59,1.81]},
  {id:'zug',titel:'Zug · hoher Curl',blick:[6,.113,-.007,.905,.13,1.68,1.84]},
  {id:'druck',titel:'Druck nach vorn',blick:[47,.126,0,.91,.33,.97,1.84]},
  {id:'kniebeuge',titel:'Kniebeuge',blick:[55,.128,0,.91,.36,1.14,1.84]},
  {id:'links',titel:'Drehung links',blick:[38,.15,.067,.91,.207,.96,1.84]},
  {id:'rechts',titel:'Drehung rechts',blick:[-38,.15,-.067,.91,.207,.96,1.84]}
]
const mobil=[
  {id:'kreise',titel:'Armkreisen',umlauf:true,blick:[11,.09,.04,.90,.166,1.86,1.84]},
  {id:'seitheben',titel:'Beinheben seitlich',einseitig:true,blick:[3,.09,-.082,.90,.12,1.74,1.83]},
  {id:'ausfall',titel:'Seitlicher Ausfallschritt',einseitig:true,blick:[22,.18,.278,.91,.226,1.31,1.85]},
  {id:'kosake',titel:'Kosakenkniebeuge',einseitig:true,blick:[19,.16,.036,.82,.04,1.52,1.75]},
  {id:'vierfuss',titel:'Vierfüßlerstand',einseitig:true,blick:[66,.22,0,.284,-.15,1.59,.85]},
  {id:'graetsche',titel:'Drehung im Grätschsitz',einseitig:true,blick:[20,.34,-.08,.42,.17,1.42,1.26]},
  {id:'schere',titel:'Schere in Seitenlage',einseitig:true,blick:[13,.25,.068,.377,.11,1.88,.89]},
  {id:'ausfallschritt',titel:'Schrittkniebeuge',einseitig:true,blick:[68,.10,0,.86,0,1.45,1.86]},
  {id:'knieheben',titel:'Knieheben im Stand',einseitig:true,blick:[50,.10,-.06,.90,.12,1.20,1.84]},
  {id:'frontheben',titel:'Frontheben ohne Gerät',blick:[60,.10,0,1.10,.2,1.50,1.84]},
  {id:'kh_frontheben',titel:'Frontheben mit Kurzhanteln',blick:[60,.10,0,1.10,.2,1.50,1.84]},
  {id:'kh_seitheben',titel:'Seitheben mit Kurzhanteln',blick:[10,.10,0,1.10,0,1.60,1.84]},
  {id:'kh_curl',titel:'Bizepscurl mit Kurzhanteln',blick:[60,.10,0,1.10,.2,1.20,1.84]},
  {id:'kh_rudern',titel:'Rudern vorgebeugt mit Kurzhanteln',blick:[70,.10,0,.95,0,1.50,1.84]},
  {id:'armseitheben',titel:'Seitheben ohne Gerät',blick:[10,.10,0,1.10,0,1.60,1.84]},
  {id:'hueftbeuge',titel:'Hüftbeuge',blick:[75,.10,0,.95,0,1.40,1.84]},
  {id:'rueckseitheben',titel:'Rückwärtiges Seitheben',blick:[40,.10,0,.95,0,1.60,1.84]},
  {id:'standwaage',titel:'Standwaage',einseitig:true,blick:[70,.10,0,.90,0,1.80,1.84]},
  {id:'rumpfdrehung',titel:'Rumpfdrehung im Stand',umlauf:true,blick:[20,.10,0,1.10,0,1.30,1.84]},
  {id:'rumpfseitbeuge',titel:'Seitbeuge im Stand',einseitig:true,blick:[5,.10,0,1.0,0,1.40,1.84]}
]
const karte=Object.create(null)
for(const eintrag of [...grund,...mobil]){
  const {id,titel,blick}=eintrag
  if(!/^[a-z][a-z0-9_]*$/.test(id)||karte[id])throw Error('Ungültige oder doppelte Bewegungs-ID · '+id)
  if(!titel.trim()||blick.length!==7||!blick.every(Number.isFinite)||blick[5]<=0||blick[6]<=0)
    throw Error('Name oder Kamera prüfen · '+id)
  Object.freeze(blick)
  karte[id]=Object.freeze({einseitig:false,umlauf:false,...eintrag})
}
export const posen=Object.freeze(karte)
export const grundhaltungen=Object.freeze(grund.map(p=>p.id))
export const studien=Object.freeze(mobil.map(p=>p.id))
export const bewegungen=Object.freeze(Object.keys(posen).filter(id=>id!=='stand'))
