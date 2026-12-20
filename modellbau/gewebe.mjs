import {Vector3, MathUtils, Color} from 'three'
import {schichten} from './schichten.mjs'

const v=(...a)=>new Vector3(...a)
const weich=MathUtils.smoothstep
const begrenzen=x=>MathUtils.clamp(x,0,1)
const bogen=x=>Math.max(0,1-x*x)**2
const vor=(d,x)=>weich(d,-.18*x,.85*x)

// Relative Formgewichte für die Darstellung. Zug und Druck sind Angaben
// der Übung. Aus einem ruhenden Gelenk kann man keine Last ablesen.
export function spannung({zug=0,druck=0,griff=0,stuetz=0,drehung=0,seite=1,arm=0,knie=0,heben=0,beugen=0}){
  const r=Math.abs(drehung),a=weich(arm,.29,2.38),k=weich(knie,.12,1.98)
  const h=weich(heben,.35,2.86),last=Math.max(zug,druck,stuetz,r)
  const diagonal=.5+.5*seite*Math.sign(drehung)
  return {
    hals:.24*last+.33*r, trapez:.43*zug+.48*h+.16*druck,
    schulter_vorn:.8*druck+.33*h, schulter_mitte:.63*h+.2*last,
    schulter_hinten:.74*zug+.23*r*(1-diagonal),
    brust:.94*druck+.13*zug, bizeps:zug*(.32+.68*a)+.11*druck,
    brachialis:.69*a+.22*zug, trizeps:druck*(1-.39*a)+.17*zug,
    unterarmbeuger:.82*griff+.12*zug, unterarmstrecker:.41*griff+.36*druck,
    oberarmspeiche:.38*griff+.52*zug*a,
    saegemuskel:.64*druck+.42*h, latissimus:zug*(1-.43*h)+.14*r,
    rotatoren:.39*last+.24*h, rueckenstrecker:.28*last+.63*beugen+.18*r,
    bauch:.39*last+.3*beugen, bauch_seite:.25*last+r*(.34+.48*diagonal),
    gesaess:stuetz*(.37+.61*k), abduktoren:stuetz*.48+r*.24*diagonal,
    adduktoren:stuetz*(.24+.32*k), quadrizeps:stuetz*(.41+.56*k),
    beinbeuger:stuetz*(.29+.21*k), waden:stuetz*(.59+.14*k),
    schienbein:stuetz*(.19+.45*k)
  }
}

function abschnitt(p,a,b,orientierung){
  const achse=b.clone().sub(a),l=achse.length()
  achse.normalize()
  const radial=p.clone().sub(a),t=radial.dot(achse)/l
  radial.addScaledVector(achse,-l*t)
  const r=radial.length()
  const vorn=orientierung.clone().addScaledVector(achse,-orientierung.dot(achse)).normalize()
  const quer=achse.clone().cross(vorn).normalize()
  radial.normalize()
  return {t,r,radial,vorn:radial.dot(vorn),quer:radial.dot(quer),achse}
}

// Überlappende Felder auf der gemeinsamen Hülle, im Material der Bindepose.
// Der Wirkbereich endet vor der Sehne. Maßstab und Lage folgen der Figur.
// Maße der künstlerischen Korrekturen in mm, keine Gewebemessungen.
export function gewebe(haut,klein){
  const {geometry:g,skeleton:{bones,boneInverses}}=haut
  const {position,normal,color}=g.attributes
  const {werte}=schichten(haut)
  const ort=name=>v().setFromMatrixPosition(boneInverses[bones.findIndex(b=>b.name===name)].clone().invert())
  const [s,e,w,h,k,f]=['upperarm01','lowerarm01','wrist','upperleg01','lowerleg01','foot'].map(n=>ort(n+'_L'))
  const skala=klein?.91:1
  const laenge=s.y-h.y
  const vorne=v(0,0,1), beuge=w.clone().sub(e)
  const gruppen=new Map(),liste=[],zuordnung=[]
  for(let i=0;i<position.count;i++){
    const p=v().fromBufferAttribute(position,i),schluessel=p.toArray().join('/')
    let punkt=gruppen.get(schluessel)
    if(!punkt){
      const seite=p.x<0?-1:1
      p.x=Math.abs(p.x)
      const x=p.x/s.x,y=(p.y-h.y)/laenge,z=(p.z-.023)/(.10*skala)
      const felder=[]
      // Ein dickeres Polster verteilt kleine lokale Formänderungen.
      const uebertragung=1-.08*weich(werte[i].fett,.004,.014)
      punkt={seite,felder,uebertragung,ids:[],n:v(),p:v(p.x*seite,p.y,p.z)}
      const feld=(name,maske,hub,richtung,kontur=maske,lauf)=>{
        if(maske<=0)return
        const d=richtung.clone().normalize()
        d.x*=seite
        if(lauf)lauf.x*=seite
        felder.push({name,kontur,d:d.multiplyScalar(.001*skala*hub*maske),lauf})
      }
      const rumpf=(id,cx,cy,dx,dy,seiteZ,hub,neigung=0)=>{
        const u=(x-cx-neigung*(y-cy))/dx,t=(y-cy)/dy
        const a=seiteZ===0?bogen(z/1.26):vor(z*seiteZ,.91)
        feld(id,bogen(Math.hypot(u,t))*a,hub,v(.5*x,0,seiteZ))
      }
      rumpf('hals',.174,1.144,.17,.112,0,1.8,-.25)
      rumpf('trapez',.36,1.046,.46,.21,-1,5.6,-1.34)
      rumpf('brust',.43,.814,.57,.195,1,7.8,.46)
      rumpf('saegemuskel',.735,.63,.244,.191,0,4,.45)
      rumpf('latissimus',.516,.626,.44,.327,-1,8.2,1.02)
      rumpf('rotatoren',.693,.899,.292,.154,-1,2.9,.61)
      rumpf('rueckenstrecker',.162,.45,.21,.492,-1,4.2,.09)
      rumpf('bauch',.18,.407,.379,.337,1,5.2,.09)
      rumpf('bauch_seite',.602,.401,.336,.326,0,6.1,-.12)
      rumpf('gesaess',.482,-.007,.518,.216,-1,8,.35)
      rumpf('abduktoren',.953,.002,.32,.196,0,4.2)
      const o=abschnitt(p,s,e,beuge),u=abschnitt(p,e,w,s.clone().sub(e))
      const kapsel=(a,r)=>1-weich(a.r/skala,r,r+.035)
      const muskel=(id,a,mitte,halb,seite,mm,r=.085)=>{
        // Die farbige Region wird zum Ansatz hin schmaler als das
        // umliegende Gewebe, das sich mit dem Muskel bewegt.
        const laengs=(a.t-mitte)/halb
        const maske=bogen(laengs)*kapsel(a,r)*seite
        const winkel=Math.acos(MathUtils.clamp(a.vorn,-1,1))
        const vorderseite=['bizeps','unterarmbeuger','quadrizeps','schienbein'].includes(id)
        const rueckseite=['trizeps','unterarmstrecker','beinbeuger','waden'].includes(id)
        const quer=vorderseite?winkel/1.26:rueckseite?(Math.PI-winkel)/1.44:1-seite
        const kontur=bogen(Math.hypot(laengs,quer))*kapsel(a,r)
        // Materielle Punkte gleiten zum Muskelbauch. Der Sehnenbereich
        // und die Materialnaht zum Nachbarsegment bleiben verankert.
        const lauf=a.achse.clone().multiplyScalar(-.011*skala*laengs*maske)
        feld(id,maske,mm,a.radial,kontur,lauf)
      }
      // Die in der Achselfalte überlagerte Fläche liegt zwischen Arm
      // und Rippen. In diesem Bereich hat die Unterlage Vorrang.
      const achsel=weich(Math.hypot((x-.92)/.31,(y-.86)/.21),.34,1)
      const kappe=weich(x,.68,1.08)
      muskel('schulter_vorn',o,.061,.32,vor(o.vorn,1)*kappe,5.6)
      muskel('schulter_mitte',o,.054,.337,vor(-o.quer,1)*kappe,6.1)
      muskel('schulter_hinten',o,.081,.345,vor(-o.vorn,1)*kappe,6)
      muskel('bizeps',o,.491,.263,vor(o.vorn,1),3.6)
      muskel('trizeps',o,.52,.396,vor(-o.vorn,1),7.8)
      muskel('brachialis',o,.708,.256,vor(Math.abs(o.quer),1)*vor(o.vorn+.48,.75),4.6)
      muskel('oberarmspeiche',u,.265,.296,vor(-u.quer+.3*u.vorn,1),3.5,.061)
      muskel('unterarmbeuger',u,.361,.371,vor(u.vorn,1),3.8,.061)
      muskel('unterarmstrecker',u,.372,.393,vor(-u.vorn,1),3.6,.061)
      const ob=abschnitt(p,h,k,vorne),un=abschnitt(p,k,f,vorne)
      const bein=weich(p.x,.006,.052)
      muskel('quadrizeps',ob,.51,.493,bein*vor(ob.vorn+.22,1),9.2,.129)
      muskel('beinbeuger',ob,.448,.46,bein*vor(-ob.vorn,1),7.5,.129)
      muskel('adduktoren',ob,.296,.359,bein*vor(ob.quer,1),5.5,.126)
      muskel('waden',un,.35,.377,bein*vor(-un.vorn+.14,1),6.6,.085)
      muskel('schienbein',un,.416,.45,bein*vor(un.vorn-.26*un.quer,1),3,.085)
      // Torsion verkürzt den Radius bei linear gemischten Rotationen.
      // Die verlorene radiale Strecke nur teilweise zurückgeben.
      for(const feld of felder)feld.d.multiplyScalar(achsel)
      // In der Bindepose liegen Unterarme und Hände auf Taillenhöhe.
      // Bei der Drehung folgen sie allein der Gelenkkette.
      const taille=bogen((y-.452)/.443)*(1-weich(x,.87,1.18))
      if(taille)punkt.taille=v(p.x*seite,0,p.z-.019).multiplyScalar(taille)
      const nah=1-weich(p.distanceTo(k)/skala,.07,.155)
      if(nah){
        const d=p.clone().sub(k)
        punkt.knie=v(d.x*seite,0,d.z).multiplyScalar(nah)
      }
      gruppen.set(schluessel,punkt)
      liste.push(punkt)
    }
    zuordnung.push(punkt)
    punkt.ids.push(i)
  }
  const farben=color.array.slice(),rot=new Color('#de172c').toArray()
  function markieren(auswahl){
    for(const p of liste){
      let anteil=0
      for(const f of p.felder)if(auswahl.has(f.name))anteil=Math.max(anteil,weich(f.kontur,.075,.46))
      for(const i of p.ids)for(let j=0;j<3;j++)
        color.array[i*3+j]=MathUtils.lerp(farben[i*3+j],rot[j],anteil)
    }
    color.needsUpdate=true
  }
  const ix=g.index.array,a=v(),b=v()
  // Nur die Änderung der Flächennormale hinzufügen. So bleiben die
  // geglätteten Normalen der Vorlage und der Armbeuge erhalten.
  function normalen(){
    for(const p of liste)p.n.setScalar(0)
    for(let i=0;i<ix.length;i+=3){
      const p=zuordnung[ix[i]],q=zuordnung[ix[i+1]],r=zuordnung[ix[i+2]]
      a.subVectors(q.p,p.p).cross(b.subVectors(r.p,p.p))
      p.n.add(a);q.n.add(a);r.n.add(a)
    }
    for(const p of liste)p.n.normalize()
  }
  normalen()
  for(const p of liste)p.vorher=p.n.clone()
  function formen(delta,n,profil){
    for(const daten of Object.values(profil)){
      const {werte,ansatz}=daten
      daten.form={}
      for(const [name,w] of Object.entries(werte)){
        const zug=ansatz[name]
        const neben=({quadrizeps:'vasti',waden:'soleus',bizeps:'bizeps_kurz'})[name]
        const r=neben?MathUtils.lerp(zug.radius,ansatz[neben].radius,.52):zug.radius
        const kuerzer=MathUtils.clamp((r-1)/.17,-.55,1)
        const aktiv=begrenzen(w)
        // Die Schicht über der Faszie überträgt die Änderung des
        // Querschnitts nur teilweise an die gemeinsame Außenhaut.
        daten.form[name]={hub:.83*aktiv+(.22+.12*aktiv)*kuerzer,
          schub:.46*aktiv+.54*kuerzer}
      }
    }
    for(const p of liste){
      const {form,beuge,drehung}=profil[p.seite]
      const d=a.setScalar(0)
      for(const f of p.felder){
        const {hub,schub}=form[f.name]
        d.addScaledVector(f.d,hub)
        if(f.lauf)d.addScaledVector(f.lauf,schub)
      }
      d.multiplyScalar(p.uebertragung)
      if(p.taille)d.addScaledVector(p.taille,.12*(1-Math.cos(drehung)))
      if(p.knie){
        // Bei gebeugtem Knie vorn Volumen erhalten. In der Kniekehle
        // verschiebt sich der Querschnitt nach außen statt nach hinten.
        const druck=weich(beuge,.36,2.19),r=p.knie
        d.x+=druck*.124*r.x
        d.z+=druck*(.19* Math.max(0,r.z)-.079*Math.min(0,r.z))
      }
      p.p.fromBufferAttribute(position,p.ids[0]).add(d)
      for(const i of p.ids){
        delta[i*3]+=d.x;delta[i*3+1]+=d.y;delta[i*3+2]+=d.z
      }
    }
    normalen()
    for(const p of liste){
      const unterschied=p.n.subVectors(p.n,p.vorher)
      for(const i of p.ids){
        b.fromBufferAttribute(normal,i)
        const neu=a.fromArray(n,3*i).add(b).add(unterschied).normalize().sub(b)
        neu.toArray(n,3*i)
      }
    }
  }
  return {markieren,formen}
}
