import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {Color} from 'three'
import {lageplan} from './ansatz.mjs'
import {muskulatur} from './muskelansicht.mjs'
import {atlasLesen} from './skelett.mjs'

export function pruefeAuswahl(html){
  const wahl=html.match(/<select\s+id="schicht"[^>]*>([\s\S]*?)<\/select>/)?.[1]
  assert(wahl,'Auswahl der Körperschichten fehlt')
  const werte=[...wahl.matchAll(/<option\s+value="([^"]+)"([^>]*)>([^<]*)/g)]
  assert.deepEqual(werte.filter(m=>/\bselected\b/.test(m[2])).map(m=>[m[1],m[3]]),[['haut','Oberfläche']])
  assert.equal(new Set(werte.map(m=>m[1])).size,werte.length,'Doppelte Ebene')
  for(const id of ['haut','polster','durchsicht','knochen','sehnen','muskeln','schichten']){
    assert(werte.some(m=>m[1]===id&&m[3].trim()&&!m[2].includes('disabled')),'Ebene fehlt · '+id)
  }
}

// Prüft die tatsächlichen Farbpuffer beider Körperhälften. Das äußere
// Hautfeld allein erkennt weder eine fehlende noch eine falsche Markierung
// auf dem Muskelbauch. Benachbarte Teile müssen unverändert bleiben.
export function pruefeMuskelfarben(haut,daten,gruppen,spur){
  const atlas=atlasLesen(Uint8Array.from(daten).buffer)
  const m=muskulatur(haut,atlas,null,spur)
  const {farben,teile}=m.gewebe
  const rot=new Color(0xf21b32),orange=new Color(0xff9337)
  const maske=new Map()
  assert.deepEqual(new Set([...lageplan.values()].map(g=>g.auswahl).filter(Boolean)),new Set(Object.keys(gruppen)))
  const pruefen=()=>{
    m.markieren(maske)
    for(const netz of m.seiten){
      const c=netz.geometry.attributes.color.array
      const markiert=new Set()
      assert.notEqual(c,farben)
      for(const {id,von,bis} of teile){
        const gruppe=lageplan.get(id).auswahl,ziel=maske.get(gruppe)
        let sichtbar=false
        for(let i=3*von;i<3*bis;i+=3){
          if(c[i]===farben[i]&&c[i+1]===farben[i+1]&&c[i+2]===farben[i+2])continue
          assert(ziel,'Fremdmarkierung · '+netz.name+' · '+id)
          if(!sichtbar&&Math.abs(c[i]-farben[i])>.08){
            // Sehnenzonen bleiben hell. Mindestens eine Faser muss in
            // der gewählten Farbe erscheinen, auch nach einem Wechsel.
            const p=new Color().fromArray(c,i)
            sichtbar=Math.abs(p.r-ziel.r)+Math.abs(p.g-ziel.g)+Math.abs(p.b-ziel.b)<.24
          }
        }
        if(sichtbar)markiert.add(gruppe)
      }
      assert.deepEqual(markiert,new Set(maske.keys()),'Muskelkennzeichnung · '+netz.name)
    }
  }
  for(const name of Object.keys(gruppen)){
    maske.clear()
    maske.set(name,rot)
    pruefen()
  }
  maske.clear()
  maske.set('latissimus',rot).set('bizeps',orange).set('schulter_hinten',orange)
  pruefen()
  // Derselbe Color wird beim Abspielen fortlaufend verändert.
  orange.setHex(0xf9ca60)
  pruefen()
  maske.clear()
  pruefen()
  m.entfernen()
}

// In einer Lage ohne Kontakt bleiben die Druckkanäle neutral. In der
// Abstützung müssen Druckfläche und ausgewichenes Gewebe zugleich
// vertreten sein. Getrennte Daten für die Dicke und die Farbanzeige.
export function pruefePolster(haut,id,pose='latzug',seite=1){
  const g=haut.geometry.attributes
  const frei=pose!=='latzug'
  const {count}=g.position
  const lage=g._unterhaut
  const wo=id+' · '+pose+' · Unterhaut'
  assert(lage?.normalized&&lage.itemSize===4&&lage.count===count,wo+' fehlt')
  const namen=haut.skeleton.bones.map(b=>b.name)
  const einzeln=['planke_tippen','planke_diagonal','plank_zug','brust_aufdrehen'].includes(pose)
  const beide=['planke_lang','liege_fingerspitzen','stuetz_wippe','handstand_grat','handstand_frei','handstand_ferse','handstand_zehe'].includes(pose)||['sitz_bizeps','planche_vor','liege_breit','liege_schulter','liege_knie','liege_eng','liege_versetzt','liege_feder','langsitz_l','langsitz_v','flug_halb','flug_ganz','planche_tief','sturz_presse','sturz_halb','sturz_lang','sturz_raute','knie_druck'].includes(pose)||['bergwechsel','gang_baer','handstand_v','knoechel_stuetz','maultierschub','fussruecken_schub','blatt_liegestuetz','blatt_vierkreis','handlast_vor','katze_kuh','kind_rund','handlast_hinten','knie_seithoch','hund_hoch'].includes(pose)
  const akt=(einzeln?-seite:seite)===1?'L':'R'
  const teile=namen.map(name=>({
    arm:/^(upperarm|lowerarm|wrist|finger)/.test(name),
    hand:/^(wrist|finger)/.test(name),sitz:/^(root|upperleg)/.test(name),
    stuetz:name.endsWith('_'+akt)||pose==='vierfuss'||beide
  }))
  const formen=frei?1:haut.userData.hub.length
  for(let n=0;n<formen;n++){
    const kontakt=frei?lage:g['_kontakt'+(n>>2)]
    const dicke=frei?lage:g['_polster'+(n>>2)]
    for(const a of [kontakt,dicke])assert(a?.normalized&&a.itemSize===4&&a.count===count,wo+' · Form '+n)
    let druck=0,breit=0,duenn=0,dick=0,arm=0
    for(let i=0;i<count;i++){
      const b=teile[g.skinIndex.getX(i)]
      const signal=kontakt.array[4*i+(frei?2:n&3)]-128
      const versatz=dicke.array[4*i+(frei?3:n&3)]-128
      if(!n){
        assert(lage.array[4*i]>80&&lage.array[4*i]<220,wo+' · Hülle')
        assert(lage.array[4*i+1]>11&&lage.array[4*i+1]<255,wo+' · Fettpolster')
      }
      if(pose==='stand')assert(signal===0&&versatz===0,wo+' · Restkontakt')
      if(b.arm&&Math.abs(signal)>1)arm++
      if(frei?(!b.hand||!b.stuetz):!b.sitz)continue
      if(signal<-1)druck++
      if(signal>1)breit++
      if(versatz<0)duenn++
      if(versatz>0)dick++
    }
    if(pose==='kniebeuge')assert.equal(arm,0,wo+' · Einfluss der Hüfte auf den Arm')
    if(!frei||pose==='vierfuss'||pose==='schere'||beide||einzeln){
      assert(druck>80&&breit>90&&duenn>25&&dick>70,
        wo+' · Kontakt oder seitlicher Ausgleich fehlt '+[druck,breit,duenn,dick].join('/'))
    }
  }
}

// Im Betrachter müssen gespeicherte Stellungen einschließlich der
// Druckspuren an Kopf, Händen und Beinen bitgleich zur Neuberechnung
// sein. Beim Wechsel der Farbe darf sich die Geometrie nicht ändern.
export function pruefeRueckspruenge(haut,form,id,posen){
  const kopf=haut.skeleton.bones.find(o=>o.name==='head').getObjectByName('Kopfdetails')
    .children.find(o=>o.isMesh).geometry.attributes
  function pruefsumme(){
    haut.updateWorldMatrix(true,true)
    const {position,normal,skinIndex,skinWeight,_unterhaut}=haut.geometry.attributes
    const h=createHash('sha256')
    for(const a of [position,normal,skinIndex,skinWeight,_unterhaut,kopf.position,kopf.normal])h.update(a.array)
    for(const b of haut.skeleton.bones)h.update(JSON.stringify(b.matrixWorld.elements))
    return h.digest('hex')
  }
  const fahrt=posen.map((pose,i)=>[pose,i%3===0?.35:1,i%2===0?1:-1])
  const erwartung=fahrt.map(p=>{form.stellen(...p);return pruefsumme()})
  for(const p of fahrt)form.ansehen(...p)
  for(let n=0;n<4;n++){
    const farben=haut.geometry.attributes.color
    form.markieren(new Set([n%2?'waden':'bizeps']))
    const auswahl=farben.array.slice()
    for(let i=fahrt.length-1;i>=0;i--){
      const k=(i*3+n)%fahrt.length
      form.ansehen(...fahrt[k])
      assert.equal(pruefsumme(),erwartung[k],id+' · Rücksprung zu '+fahrt[k].join(' '))
      assert.deepEqual(farben.array,auswahl,id+' · Markierung beim Stellungswechsel')
    }
  }
  form.markieren(new Set())
  form.stellen('stand')
}
