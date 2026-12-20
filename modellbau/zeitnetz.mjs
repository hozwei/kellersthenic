import assert from 'node:assert/strict'

// Ein Sprung eines Punktes kann an der Silhouette unsichtbar bleiben.
// Die Länge einer Netzstrecke bleibt unter einer starren Drehung und
// Verschiebung gleich. Hier wird die Änderung der Längen am tatsächlich
// wiedergegebenen Netz gemessen, auch wenn gerade ein Kontakt einsetzt.
function beobachter(index,position){
  const ring=Array.from({length:8},()=>new Float32Array(index.length))
  const schritt={mm:0},fenster={mm:0}
  const x=position
  function pruefen(n,t,teil,seite,erster,ende,volumen){
    const neu=ring[n%8],alt=ring[(n+7)%8]
    const o=index[erster]*3,px=x[o],py=x[o+1],pz=x[o+2]
    let summe=0
    for(let i=erster;i<ende;i+=3){
      const a=3*index[i],b=3*index[i+1],c=3*index[i+2]
      if(volumen){
        const ax=x[a]-px,ay=x[a+1]-py,az=x[a+2]-pz
        const bx=x[b]-px,by=x[b+1]-py,bz=x[b+2]-pz
        const cx=x[c]-px,cy=x[c+1]-py,cz=x[c+2]-pz
        summe+=ax*(by*cz-bz*cy)+ay*(bz*cx-bx*cz)+az*(bx*cy-by*cx)
      }
      for(let j=0;j<3;j++){
        const u=j===0?a:j===1?b:c,v=j===0?b:j===1?c:a
        // Jede Kante einer geschlossenen Muskelhülle kommt in beiden
        // Richtungen vor. Bei offenen Sehnen auch die Randkanten prüfen.
        if(volumen&&u>v)continue
        const k=i+j
        const l=Math.fround(1000*Math.sqrt((x[u]-x[v])**2+(x[u+1]-x[v+1])**2+(x[u+2]-x[v+2])**2))
        if(!Number.isFinite(l))assert.fail(teil+' · ungültige Netzstrecke bei '+t)
        if(n&&Math.abs(l-alt[k])>schritt.mm)
          Object.assign(schritt,{mm:Math.abs(l-alt[k]),teil,seite,t,von:u/3,bis:v/3})
        if(n>=8&&Math.abs(l-neu[k])>fenster.mm)
          Object.assign(fenster,{mm:Math.abs(l-neu[k]),teil,seite,t,von:u/3,bis:v/3})
        neu[k]=l
      }
    }
    return summe/6
  }
  return {pruefen,schritt,fenster}
}

export function sehnenverlauf(sehnen){
  const g=sehnen.mesh.geometry,ix=g.index.array
  const sehne=beobachter(ix,g.attributes.position.array)
  let k=0
  const zuege=[]
  for(const {id,anfang,n} of sehnen.tabelle.values()){
    const erster=k
    while(k<ix.length&&ix[k]<anfang+n){
      assert(ix[k]>=anfang&&ix[k+1]>=anfang&&ix[k+1]<anfang+n&&ix[k+2]>=anfang&&ix[k+2]<anfang+n,id)
      k+=3
    }
    assert(k>erster,id+' · leeres Sehnennetz')
    zuege.push({id,erster,ende:k})
  }
  assert.equal(k,ix.length)
  let n=0
  function pruefen(t){
    for(const {id,erster,ende} of zuege)sehne.pruefen(n,t,id,null,erster,ende,false)
    n++
  }
  return {pruefen,schritt:sehne.schritt,fenster:sehne.fenster}
}

// Eine Teilform getrennt beobachten, auch wenn anderswo ein höherer
// Spitzenwert auftritt. Der Abstand zum Mittel der Nachbarbilder erfasst
// auch ein gemeinsames Versetzen mehrerer Punkte bei gleichen Kantenlängen.
// Diese Messung enthält die echte Beschleunigung der Körperbewegung.
function teilverlauf(index,x,{id,erster,ende,von,bis},seite){
  const ix=index.subarray(erster,ende),kante=beobachter(ix,x)
  const punkte=x.subarray(3*von,3*bis)
  const vorher=[new Float32Array(punkte.length),new Float32Array(punkte.length)]
  const mitte={mm:0},volumen={minMl:Infinity,maxMl:-Infinity}
  let zeit
  function pruefen(n,t){
    const ml=kante.pruefen(n,t,id,seite,0,ix.length,true)*(seite==='L'?1:-1)*1e6
    if(!n)volumen.startMl=ml
    volumen.minMl=Math.min(volumen.minMl,ml)
    volumen.maxMl=Math.max(volumen.maxMl,ml)
    const a=vorher[n%2],b=vorher[(n+1)%2]
    if(n>=2)for(let k=0;k<punkte.length;k+=3){
      const dx=a[k]-2*b[k]+punkte[k],dy=a[k+1]-2*b[k+1]+punkte[k+1],dz=a[k+2]-2*b[k+2]+punkte[k+2]
      const mm=500*Math.hypot(dx,dy,dz)
      if(mm>mitte.mm)Object.assign(mitte,{mm,t:zeit,punkt:von+k/3})
    }
    a.set(punkte)
    zeit=t
  }
  return {pruefen,ergebnis:{kante:kante.schritt,kante8:kante.fenster,mitte,volumen}}
}

export function zeitnetz(muskeln,sehnen,teilId=null){
  const {teile,index}=muskeln.gewebe
  let fokussiert
  if(teilId!==null){
    const teil=teile.find(t=>t.id===teilId)
    assert(teil,'Unbekannte Muskelteilform · '+teilId)
    fokussiert=muskeln.seiten.map((m,j)=>teilverlauf(index,m.geometry.attributes.position.array,teil,j?'R':'L'))
  }
  const beobachte=muskeln.seiten.map(m=>beobachter(index,m.geometry.attributes.position.array))
  const sehne=sehnenverlauf(sehnen)
  const bezug=[[],[]],absolut={ml:0},relativ={prozent:0},bilanz={prozent:0}
  let n=0
  function pruefen(t){
    let gesamt=0,fehler=0
    for(const [j,lauf] of beobachte.entries()){
      const seite=j?'R':'L'
      for(const [i,{id,erster,ende}] of teile.entries()){
        const v=lauf.pruefen(n,t,id,seite,erster,ende,true)*(j?-1:1)
        if(!(v>0))assert.fail(id+' · nicht positives Volumen bei '+t)
        const referenz=bezug[j][i]??=v,diff=Math.abs(v-referenz)
        gesamt+=referenz
        fehler+=diff
        if(diff*1e6>absolut.ml)Object.assign(absolut,{ml:diff*1e6,id,seite,t})
        if(referenz>=1e-5&&100*diff/referenz>relativ.prozent)
          Object.assign(relativ,{prozent:100*diff/referenz,id,seite,t})
      }
    }
    if(100*fehler/gesamt>bilanz.prozent)Object.assign(bilanz,{prozent:100*fehler/gesamt,t})
    if(fokussiert)for(const teil of fokussiert)teil.pruefen(n,t)
    sehne.pruefen(t)
    n++
  }
  function ergebnis(){
    const groesste=name=>beobachte[0][name].mm>beobachte[1][name].mm?beobachte[0][name]:beobachte[1][name]
    const werte={bilder:n,muskel:groesste('schritt'),muskel8:groesste('fenster'),sehne:sehne.schritt,
      sehne8:sehne.fenster,absolut,relativ,bilanz}
    if(fokussiert)werte.detail={teil:teilId,L:fokussiert[0].ergebnis,R:fokussiert[1].ergebnis}
    return werte
  }
  return {pruefen,ergebnis}
}

// Diese Grenzen beschreiben die zeitliche Auflösung unserer sechs
// Übungen. Sie sind keine Grenzwerte für menschliche Gewebeeigenschaften.
export function pruefeZeitnetz(r){
  assert(r.bilder>8)
  for(const k of ['muskel','sehne'])for(const [suffix,grenze] of [['',4],['8',12]]){
    const z=r[k+suffix]
    assert(z.mm<=grenze,k+' · Längenänderung über '+(suffix||'1')+' Schritte · '+JSON.stringify(z))
  }
  assert(r.absolut.ml<=4&&r.relativ.prozent<=5&&r.bilanz.prozent<=.15,'Volumenabweichung · '+JSON.stringify(r))
}
