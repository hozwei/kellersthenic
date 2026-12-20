import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import fs from 'node:fs/promises'
import {mkdirSync,readFileSync,writeFileSync,renameSync} from 'node:fs'
import {join} from 'node:path'
import {gzipSync,gunzipSync} from 'node:zlib'
import {umfeld,reihenfolge,spurLesen} from './spur.mjs'

const basis='../Ansichten/'
const quellen=['achsen','ansatz','baender','bahnen','eigenkontakt','feinkontakt','faserlage','kollision','gleitlager','gleitflaechen','gleitspur','gewebe','hartgewebe','knorpel','lamellen','muskeldruck','muskulatur',
  'ruempfe','schichten','sehnen','skelett','unterhaut','zugwege','zwischenraum','verband','zusammenhalt','spur','spurwerk','muskelspur','aufnahmen','zeitkontakt','gleitwege']

export async function pruefsumme(id){
  const hash=createHash('sha256')
  for(const name of [...quellen.map(p=>p+'.mjs'),basis+'Modelle/'+id+'.glb',basis+'knochen.bin',basis+'muskelatlas.bin']){
    hash.update(await fs.readFile(name))
  }
  return hash.digest('hex')
}
export async function spurPruefen(id,uebung){
  const daten=await fs.readFile(basis+'Bewegungen/'+id+'.spur.gz')
  const b=gunzipSync(daten)
  const {kopf}=spurLesen(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),id)
  assert.equal(kopf.hash,await pruefsumme(id),'Gewebespur veraltet. Bitte npm run spuren ausführen.')
  for(const key of ['zugEnde','halteEnde','dauer'])assert.equal(kopf[key],uebung[key],id)
  return kopf
}

// Je Intervall ein kleiner Prüfstand. Er enthält nur die Kontaktindizes.
// Die Prüfsumme schließt auch die bereits quantisierten Koordinaten ein.
// Nach einem Abbruch werden ausschließlich abgeschlossene Intervalle
// mit exakt denselben Eingaben verwendet.
export function kontaktspeicher(ordner){
  if(!ordner)return
  return (kopf,felder)=>{
    const h=createHash('sha256').update(JSON.stringify(kopf))
    for(const feld of felder)h.update(feld)
    const summe=h.digest('hex')
    const ziel=join(ordner,'kontakte-'+summe)
    mkdirSync(ziel,{recursive:true})
    return (i,berechnen)=>{
      const datei=join(ziel,i+'.json')
      const pruefe=inhalt=>createHash('sha256').update(summe+'/'+i+'/').update(inhalt).digest('hex')
      let alt
      try{alt=readFileSync(datei,'utf8')}catch(e){if(e.code!=='ENOENT')throw e}
      if(alt){
        const inhalt=alt.slice(65)
        if(alt[64]==='\n'&&alt.slice(0,64)===pruefe(inhalt)){
          return JSON.parse(inhalt).map(liste=>new Set(liste))
        }
        console.warn('Unvollständiger Kontaktabschnitt, berechne erneut',kopf.id,i)
      }
      const daten=berechnen(i)
      const inhalt=JSON.stringify(daten.map(menge=>[...menge]))
      const tmp=datei+'.'+process.pid+'.neu'
      writeFileSync(tmp,pruefe(inhalt)+'\n'+inhalt)
      renameSync(tmp,datei)
      return daten
    }
  }
}

// Ein Ganzzahlprädiktor aus bereits rekonstruierten Nachbarn vermeidet
// aufsummierte Rundungsfehler. Bei dichtem Raster bleiben fast nur Nullen.
export function schreiben(kopf,proben,raster=.00016,toleranz=.00018,kontaktprobe=null){
  const anzahl=proben.length,breite=proben[0].length
  const felder=Array.from({length:anzahl},()=>new Int16Array(breite))
  const teile=[]
  let maximum=0,summe=0
  for(const {i,schritt} of reihenfolge(anzahl)){
    const z=felder[i],pose=proben[i]
    const b=Buffer.allocUnsafe(breite*4+8)
    let p=0,nullen=0
    function zahl(w){
      while(w>=128){b[p++]=(w&127)|128;w>>>=7}
      b[p++]=w
    }
    function ende(){
      if(nullen){
        b[p++]=0
        zahl(nullen-1)
        nullen=0
      }
    }
    if(!i){
      for(let j=0;j<breite;j++){
        z[j]=Math.round(pose[j]/raster)
        b[j]=z[j]&255
        b[breite+j]=z[j]>>8
      }
      p=2*breite
    }else{
      const [u,v,w,x]=umfeld(felder,i,schritt)
      for(let j=0;j<breite;j++){
        const vor=(9*(v[j]+w[j])-u[j]-x[j]+8)>>4
        const d=pose[j]-vor*raster
        const r=Math.abs(d)<toleranz?0:Math.round(d/raster)
        z[j]=vor+r
        if(!r)nullen++
        else{
          ende()
          zahl((r<<1)^(r>>31))
        }
      }
      ende()
    }
    for(let j=0;j<breite;j+=3){
      const d=(pose[j]-z[j]*raster)**2+(pose[j+1]-z[j+1]*raster)**2+(pose[j+2]-z[j+2]*raster)**2
      maximum=Math.max(maximum,d)
      summe+=d
    }
    teile.push(b.subarray(0,p))
  }
  const fehler=Math.sqrt(maximum),rms=Math.sqrt(summe*3/(anzahl*breite))
  assert(fehler<Math.sqrt(3)*Math.max(toleranz,raster/2)+1e-8,'Gewebespur außerhalb des Wertebereichs')
  let version=1
  if(kontaktprobe){
    version=2
    const probe=kontaktprobe(felder,{...kopf,raster})
    const plaene=probe.paare??probe
    assert.equal(plaene.length,anzahl)
    const b=Buffer.alloc(4*anzahl+plaene.reduce((sum,a)=>sum+3*a.length,0))
    let i=0
    for(const plan of plaene){
      assert(plan.length%2===0&&plan.length<1000000)
      i=b.writeUInt32LE(plan.length,i)
      for(const nr of plan)i=b.writeUIntLE(nr,i,3)
    }
    teile.push(b)
    if(probe.auflagen){
      version=3
      assert.equal(probe.auflagen.length,anzahl)
      for(const liste of probe.auflagen){
        const p=Buffer.alloc(4+3*liste.length)
        p.writeUInt32LE(liste.length,0)
        let j=4
        for(const nr of liste){
          assert(Number.isSafeInteger(nr)&&nr>=0&&3*nr<breite)
          j=p.writeUIntLE(nr,j,3)
        }
        teile.push(p)
      }
      if(probe.nachbarn){
        version=4
        assert.equal(probe.nachbarn.length,anzahl)
        assert(Number.isSafeInteger(kopf.muskeln)&&kopf.muskeln>0)
        for(const liste of probe.nachbarn){
          const p=Buffer.alloc(4+4*liste.length)
          p.writeUInt32LE(liste.length,0)
          let j=4
          for(const nr of liste){
            assert(Number.isSafeInteger(nr)&&nr>=0&&3*nr<kopf.muskeln*kopf.groessen[1])
            j=p.writeUInt32LE(nr,j)
          }
          teile.push(p)
        }
      }
    }
  }
  teile.unshift(Buffer.from(JSON.stringify({...kopf,version,raster,anzahl,fehler,rms})+'\n'))
  return gzipSync(Buffer.concat(teile),{level:6})
}
