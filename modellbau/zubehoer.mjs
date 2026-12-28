// Zubehör (gekauft 24.12.2026), nach Produktbildern ausgearbeitet: Steppbrett, Medizinball, Zugstangen,
// Einhandgriff, Fußschlaufe, Fersenkeile, Gleitscheiben, Gymnastikstab, Sprungkasten.
// Bauteile greifen deutlich ineinander oder haben Luft. Bei bloßer Berührung entschiede sonst die Rundung über die Montageprüfung.
// Hauptmaße nach Händlerangaben, Kleinteile nach den Bildern geschätzt. Flächen, auf denen Füße oder Hände aufliegen,
// sind eben und liegen genau auf dem genannten Maß. Oberflächen kommen über den Materialnamen aus boden.mjs (stoffbild).
import * as T from 'three'
import {toCreasedNormals,mergeVertices,mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {v,node,mesh,pi,rad} from './bauen.mjs'

const sides=[-1,1]
// Kachel: Kantenlänge eines Texturbilds in m. Die Farbe gilt auch ohne Bild, das Bild tönt sie nur ab.
const stoffe=new Map()
function stoff(name,farbe,rau=.8,metall=0,kachel=.05){
  const k=name+farbe
  if(!stoffe.has(k)){
    const m=new T.MeshStandardMaterial({name,color:farbe,roughness:rau,metalness:metall})
    stoffe.set(k,Object.assign(m,{kachel}))
  }
  return stoffe.get(k)
}
const BILD=new Set(['Kork','Birke','Sperrkante','Noppen','Neopren','Webgurt','Filz','Feingummi','Narbung','Narbung schwarz','Narbung hell','Gumminarbung','Griffraster','Gewicht 3','Gewicht 5','Etikett Gorilla'])
const S={
  haube:()=>stoff('Narbung',0x74767a,.62,0,.03),schwarz:()=>stoff('Narbung schwarz',0x1b1c1f,.6,0,.03),
  noppen:()=>stoff('Noppen',0x2a2b2e,.8,0,.075),kork:()=>stoff('Kork',0x9a7450,.93,0,.075),
  birke:()=>stoff('Birke',0xe6d2ab,.62,0,.5),kante:()=>stoff('Sperrkante',0xd9bd8e,.75,0,.015),
  neopren:()=>stoff('Neopren',0x202327,.95,0,.02),gurt:()=>stoff('Webgurt',0x17191c,.82,0,.016),
  filz:()=>stoff('Filz',0x191a1d,.97,0,.03),gummi:()=>stoff('Feingummi',0x1e2023,.85,0,.02),
  chrom:()=>stoff('Chrom blank',0xe4e7ea,.16,.95),stahl:()=>stoff('Stahl schwarz',0x24272b,.38,.55),
  silber:()=>stoff('Silberdruck',0xc3c8cc,.45,.3),weiss:()=>stoff('Druck weiß',0xe8eaeb,.6),dunkel:()=>stoff('Druck schwarz',0x17181a,.6)
}
// Texturkoordinaten in Kacheln: je Dreieck auf die Ebene gelegt, zu der es am ehesten zeigt.
function kacheln(g,kachel,dreh=false){
  const q=g.index?g.toNonIndexed():g,p=q.attributes.position,n=new T.Vector3(),a=v(),b=v(),c=v(),uv=new Float32Array(p.count*2)
  for(let i=0;i<p.count;i+=3){
    a.fromBufferAttribute(p,i);b.fromBufferAttribute(p,i+1);c.fromBufferAttribute(p,i+2)
    n.crossVectors(b.clone().sub(a),c.clone().sub(a))
    const x=Math.abs(n.x),y=Math.abs(n.y),z=Math.abs(n.z),[s,t]=y>=x&&y>=z?['x','z']:x>=z?['z','y']:['x','y']
    for(const [k,e] of [a,b,c].entries()){const w=[e[s]/kachel,e[t]/kachel];uv.set(dreh?[w[1],w[0]]:w,2*(i+k))}
  }
  q.setAttribute('uv',new T.BufferAttribute(uv,2))
  return q
}
function teil(parent,g,m,name,{knick=32,dreh=false,matrix}={}){
  if(matrix)g.applyMatrix4(matrix)
  // Rohre und Ringe bringen glatte Normalen schon mit
  if(/Tube|Torus/.test(g.type)&&!BILD.has(m.name)){g.deleteAttribute('uv');const o=mesh(parent,g,m);o.name=name;return o}
  let q=toCreasedNormals(kacheln(g,m.kachel,dreh),knick*rad)
  if(!BILD.has(m.name))q.deleteAttribute('uv') // ohne Bild braucht es keine Koordinaten
  const o=mesh(parent,mergeVertices(q,1e-5),m)
  o.name=name
  return o
}
const rund=(b,h,r,x=0,y=0,p=new T.Shape())=>{
  const l=x-b/2,u=y-h/2,k=r*.5523
  p.moveTo(l+r,u);p.lineTo(l+b-r,u);p.bezierCurveTo(l+b-r+k,u,l+b,u+r-k,l+b,u+r);p.lineTo(l+b,u+h-r);p.bezierCurveTo(l+b,u+h-r+k,l+b-r+k,u+h,l+b-r,u+h)
  p.lineTo(l+r,u+h);p.bezierCurveTo(l+r-k,u+h,l,u+h-r+k,l,u+h-r);p.lineTo(l,u+r);p.bezierCurveTo(l,u+r-k,l+r-k,u,l+r,u)
  return p
}
// Ausgezogene Form mit gerundeter Kante. Umriss und Dicke bleiben genau.
const ziehen=(form,dicke,fase=0,feld=8,stufen=3)=>{
  const g=new T.ExtrudeGeometry(form,{depth:dicke-2*fase,bevelEnabled:fase>0,bevelThickness:fase,bevelSize:fase,bevelOffset:-fase,bevelSegments:stufen,curveSegments:feld})
  return g.translate(0,0,fase-dicke/2)
}
const flach=new T.Matrix4().makeRotationX(-pi/2)
// Pyramidenstumpf mit gerundeten Ecken: unten und oben je [x0,x1,z0,z1].
function stumpf(parent,m,unten,oben,y0,y1,r,fase,name){
  const seg=7,ringe=[[0,fase],[.35,fase*.35],[1,0]].map(([h,e])=>[y0+h*fase,e]).concat([[1,0],[.35,fase*.35],[0,fase]].map(([h,e])=>[y1-h*fase,e]))
  const punkte=ringe.map(([y,e])=>{
    const t=(y-y0)/(y1-y0),[a,b,c,d]=unten.map((w,i)=>w+(oben[i]-w)*t),x0=a+e,x1=b-e,z0=c+e,z1=d-e,q=Math.max(.0005,r-e),L=[]
    for(const [x,z,w] of [[x1-q,z1-q,0],[x0+q,z1-q,90],[x0+q,z0+q,180],[x1-q,z0+q,270]])for(let k=0;k<=seg;k++){const f=(w+90*k/seg)*rad;L.push([x+q*Math.cos(f),y,z+q*Math.sin(f)])}
    return L
  }),xyz=[],n=punkte[0].length
  for(let j=0;j<punkte.length-1;j++)for(let k=0;k<n;k++){const a=punkte[j][k],b=punkte[j][(k+1)%n],c=punkte[j+1][(k+1)%n],d=punkte[j+1][k];xyz.push(...a,...c,...b,...a,...d,...c)}
  for(const [L,s] of [[punkte[0],1],[punkte.at(-1),-1]]){const m=[L.reduce((q,p)=>q+p[0],0)/n,L[0][1],L.reduce((q,p)=>q+p[2],0)/n];for(let k=0;k<n;k++){const a=L[k],b=L[(k+1)%n];xyz.push(...m,...(s>0?a:b),...(s>0?b:a))}}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  return teil(parent,g,m,name)
}
// Aufgesetzte Platte auf einer geneigten Fläche: Mitte, Richtung quer, Richtung aufwärts.
function platte(parent,m,mitte,quer,auf,b,h,dicke,r,name){
  const x=quer.clone().normalize(),y=auf.clone().addScaledVector(x,-auf.dot(x)).normalize(),z=x.clone().cross(y)
  return teil(parent,ziehen(rund(b,h,r),dicke,Math.min(.0008,dicke*.4),4,2),m,name,{matrix:new T.Matrix4().makeBasis(x,y,z).setPosition(mitte)})
}
// Rohr mit geschlossenen Enden. Offene Rohre machen die Innenprobe der Montageprüfung mehrdeutig.
function vollrohr(kurve,schritte,r,rundum){
  const deckel=(u,um)=>{const p=kurve.getPointAt(u),q=kurve.getTangentAt(u).multiplyScalar(um),g=new T.CircleGeometry(r,rundum);return g.applyMatrix4(new T.Matrix4().makeRotationFromQuaternion(new T.Quaternion().setFromUnitVectors(v(0,0,1),q)).setPosition(p)).toNonIndexed()}
  return mergeGeometries([new T.TubeGeometry(kurve,schritte,r,rundum).toNonIndexed(),deckel(0,-1),deckel(1,1)])
}
// Drehteil um x aus [x, Radius], mit weichem Übergang zwischen flachen Winkeln.
function dreher(parent,m,profil,name,seg=72,knick=28){
  const g=new T.LatheGeometry(profil.map(([x,r])=>new T.Vector2(r,x)),seg).rotateZ(-pi/2)
  return teil(parent,g,m,name,{knick})
}
// Kleine Strichschrift für Firmenzüge, Feld 5 × 7.
export const zeichen={
  A:'00 0 0 2.5 7 5 0|1.1 2.6 3.9 2.6',C:'00 5 5.8 3.9 7 1.2 7 0 5.6 0 1.4 1.2 0 3.9 0 5 1.2',E:'00 5 7 0 7 0 0 5 0|0 3.6 4 3.6',F:'00 5 7 0 7 0 0|0 3.6 4 3.6',
  G:'00 5 5.8 3.9 7 1.2 7 0 5.6 0 1.4 1.2 0 3.9 0 5 1.2 5 3.2 2.9 3.2',I:'00 1 0 1 7',K:'00 0 0 0 7|5 7 0 2.6|1.7 4.1 5 0',L:'00 0 7 0 0 5 0',M:'00 0 0 0 7 2.5 2.6 5 7 5 0',
  O:'00 1.2 0 3.8 0 5 1.4 5 5.6 3.8 7 1.2 7 0 5.6 0 1.4 1.2 0',P:'00 0 0 0 7 3.8 7 5 5.9 5 4.4 3.8 3.2 0 3.2',R:'00 0 0 0 7 3.8 7 5 5.9 5 4.4 3.8 3.2 0 3.2|2.6 3.2 5 0',
  S:'00 5 5.9 3.8 7 1.2 7 0 5.9 0 4.6 1.2 3.7 3.8 3.3 5 2.4 5 1.1 3.8 0 1.2 0 0 1.1',T:'00 0 7 5 7|2.5 7 2.5 0',V:'00 0 7 2.5 0 5 7',
  0:'00 1.2 0 3.8 0 5 1.4 5 5.6 3.8 7 1.2 7 0 5.6 0 1.4 1.2 0',3:'00 0 6 1.2 7 3.8 7 5 5.8 5 4.6 3.8 3.7 1.6 3.7|3.8 3.7 5 2.7 5 1.2 3.8 0 1.2 0 0 1',4:'00 3.7 0 3.7 7 0 2.2 5 2.2',5:'00 5 7 .4 7 .1 3.9 3.7 4.3 5 3.1 5 1.3 3.8 0 1.2 0 0 1.1'
}
function schriftzug(text,hoehe,staerke,schraeg=0){
  const e=hoehe/7,w=staerke/2/e,xyz=[],z=(x,y)=>[(x+schraeg*y)*e,(y-3.5)*e,0]
  let x0=0
  for(const c of text){
    for(const zug of (zeichen[c]??'').split('|').filter(Boolean)){
      const q=zug.replace(/^00 /,'').trim().split(/\s+/).map(Number),p=[];for(let i=0;i<q.length;i+=2)p.push([q[i]+x0,q[i+1]])
      for(let i=0;i<p.length;i++){
        for(let k=0;k<10;k++){const a=k*pi/5,b=(k+1)*pi/5;xyz.push(...z(...p[i]),...z(p[i][0]+w*Math.cos(a),p[i][1]+w*Math.sin(a)),...z(p[i][0]+w*Math.cos(b),p[i][1]+w*Math.sin(b)))}
        if(!i)continue
        const [a,b]=[p[i-1],p[i]],l=Math.hypot(b[0]-a[0],b[1]-a[1]),nx=-(b[1]-a[1])/l*w,ny=(b[0]-a[0])/l*w
        const A=z(a[0]+nx,a[1]+ny),B=z(a[0]-nx,a[1]-ny),C=z(b[0]-nx,b[1]-ny),D=z(b[0]+nx,b[1]+ny)
        xyz.push(...A,...B,...C,...A,...C,...D)
      }
    }
    x0+=c===' '?3.4:c==='I'?4.4:7
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  return g.translate(-(x0-2)*e/2,0,0)
}
const beschriften=(parent,m,text,hoehe,staerke,matrix,schraeg=0)=>teil(parent,schriftzug(text,hoehe,staerke,schraeg),m,'Aufdruck',{matrix})

// ---------------------------------------------------------------- Steppbrett
// Graue Haube, 15 cm hoch, mit offenen Beinen. Bei 15 cm stecken die schwarzen Blöcke innen neben den Beinen, bei 20 cm schauen sie
// 5 cm, bei 25 cm ganz unter der Haube hervor (drei Shopbilder von 24.12.2026).
// Maßzeichnung des Shops: oben 28 cm tief, 95 cm lang am Fuß der Blöcke, 15 cm Haube und zweimal 5 cm.
// 38 cm Tiefe nennt der Shop als Außenmaß, sie gilt am Fuß der Blöcke. Länge oben (83 cm) und Matte (79 × 25 cm) nach den Bildern geschätzt.
export function steppbrett(g,hoehe){
  const H=.15,u=hoehe-H,o=node(g,'Steppbrett',0,u,0),schwarz=S.schwarz()
  const form=new T.Shape();form.moveTo(-.4625,0);form.lineTo(-.427,.1262);form.quadraticCurveTo(-.4215,.1482,-.4025,.1482);form.lineTo(.4025,.1482);form.quadraticCurveTo(.4215,.1482,.427,.1262);form.lineTo(.4625,0)
  form.lineTo(.296,0);form.lineTo(.291,.079);form.quadraticCurveTo(.29,.094,.275,.094);form.lineTo(-.275,.094);form.quadraticCurveTo(-.29,.094,-.291,.079);form.lineTo(-.296,0);form.closePath()
  const f=.013,haube=ziehen(form,.36,f,14,5),p=haube.attributes.position
  // Die Rundung gilt nur oben und an den Seiten, unten stehen die Beine gerade auf. Nach oben wird die Haube schmaler.
  for(let i=0;i<p.count;i++){let y=p.getY(i);const vorn=Math.abs(p.getZ(i))>.18-f+1e-6;if(y<f+.0006&&vorn&&Math.abs(p.getX(i))>.29)y=Math.max(0,(y-f)*0);p.setY(i,y);p.setZ(i,p.getZ(i)*(1-.2222*y/.1482))}
  teil(o,haube,S.haube(),'Haube',{knick:40})
  const flaeche=node(o,'Trittflaeche',0,H,0)
  teil(flaeche,ziehen(rund(.79,.25,.018),.0036,.0009,8,2).applyMatrix4(flach).translate(0,-.0018-.0002,0),S.noppen(),'Noppenmatte')
  teil(flaeche,ziehen(rund(.172,.034,.004),.003,.0004,5,1).applyMatrix4(flach).translate(0,-.0015-.0001,0),stoff('Logoplatte',0x5d6064,.5),'Logoplatte')
  beschriften(flaeche,S.weiss(),'GORILLA SPORTS',.0118,.0021,flach.clone())
  const steig=Math.atan2(.0355,.1262)
  for(const i of sides){
    const s=i>0?'L':'R'
    // Vertiefte Griffplatte an der Stirnseite
    platte(o,stoff('Narbung hell',0x808287,.6,0,.03),v(i*(.4625-.0355*.106/.1262+.0004),.106,0),v(0,0,-i),v(-i*Math.sin(steig),Math.cos(steig),0),.23,.046,.0016,.003,'Stirnplatte'+s)
    const b=node(g,'Block'+s)
    const X=(a,c)=>i>0?[a,c]:[-c,-a]
    if(u<.01){
      // innen verstaut: Rippen quer, eine Stufe oben
      stumpf(b,schwarz,[...X(.102,.2885),-.157,.157],[...X(.113,.281),-.149,.149],0,.087,.006,.003,'Klotz')
      for(const z of sides){for(const x of [.151,.24])platte(b,schwarz,v(i*x,.034,z*(.157-.008*.034/.087+.0008)),v(z,0,0),v(0,1,-z*.09),.082,.05,.0026,.002,'Rippe')
        platte(b,schwarz,v(i*.1975,.074,z*(.157-.008*.074/.087+.0008)),v(z,0,0),v(0,1,-z*.09),.172,.019,.0026,.002,'Rippe')}
    }else if(u<.07){
      stumpf(b,schwarz,[...X(.282,.469),-.1835,.1835],[...X(.293,.459),-.177,.177],0,.0502,.012,.003,'Klotz')
      stumpf(b,schwarz,[...X(.252,.288),-.142,.142],[...X(.258,.282),-.138,.138],.012,.132,.006,.003,'KlotzInnen')
      for(const z of [-.072,.072])platte(b,schwarz,v(i*(.252-.0008+.006*.4),.07,z),v(0,0,i),v(i*.047,1,0),.128,.09,.0026,.003,'Rippe')
    }else{
      stumpf(b,schwarz,[...X(.27,.475),-.19,.19],[...X(.293,.459),-.177,.177],0,.1002,.012,.003,'Klotz')
      // Stirnseite: vier Felder mit Nuten, darunter ein glatter Sockel
      const xa=y=>.475-.016*y/.1,za=y=>.19-.013*y/.1
      for(const z of [-.13,-.0433,.0433,.13])platte(b,schwarz,v(i*(xa(.064)+.001),.064,z*.985),v(0,0,-i),v(-i*.16,1,0),.074,.06,.0055,.0025,'Rippe')
      for(const z of sides)for(const x of [.332,.416])platte(b,schwarz,v(i*x,.064,z*(za(.064)+.001)),v(z,0,0),v(0,1,-z*.13),.071,.06,.0055,.0025,'Rippe')
      for(const z of [-.086,.086])platte(b,schwarz,v(i*(.27+.023*.64-.001),.064,z),v(0,0,i),v(i*.23,1,0),.155,.058,.0034,.0025,'Rippe')
    }
  }
}

// ---------------------------------------------------------------- Medizinball
// GORILLA SPORTS Schwarz/Silber, Ø 23 cm, nach dem Shopbild (24.12.2026): zwei gegenüberliegende Griffflächen mit feinem Raster in
// Knochenform, eingefasst von einer silbernen Linie, dazwischen genarbter Gummi mit der Gewichtszahl. Der Durchmesser gilt über den Linien.
// Winkel a läuft um den Ball, b quer dazu. Mitte der Griffflächen bei a = 0 und 180 Grad, die Zahlen stehen bei 90 und 270 Grad.
export function medizinball(g,kilo=3){
  const R=.115,o=node(g,'Medizinball',0,R,0),ort=(a,b,r)=>v(r*Math.cos(b*rad)*Math.sin(a*rad),r*Math.sin(b*rad),r*Math.cos(b*rad)*Math.cos(a*rad))
  teil(o,new T.SphereGeometry(R-.0014,96,64),stoff('Gumminarbung',0x232426,.9,0,.034),'Gummi',{knick:60})
  // Halber Umriss der Grifffläche, aus dem Bild gemessen: Taille 13 Grad, breiteste Stelle 41 Grad, Ende bei 76 Grad
  const viertel=[[0,13],[9,14.2],[18,19.5],[27,28],[36,36.2],[45,40.6],[53,40.4],[61,35.8],[68,27],[73.4,14.5],[76,0]]
  const ecke=[...viertel,...viertel.slice(0,-1).reverse().map(([a,b])=>[a,-b]),...viertel.slice(1).map(([a,b])=>[-a,-b]),...viertel.slice(1,-1).reverse().map(([a,b])=>[-a,b])]
  const rand=new T.CatmullRomCurve3(ecke.map(([a,b])=>v(a,b,0)),true,'centripetal').getSpacedPoints(240).slice(0,-1).map(p=>[p.x,p.y])
  // Fläche als dünne geschlossene Schale zwischen zwei Radien, Streifen quer über die Knochenform
  const breite=new T.CatmullRomCurve3(viertel.map(([a,b])=>v(a,b,0)),false,'centripetal').getSpacedPoints(400)
  const halb=a=>{const x=Math.abs(a);for(let i=1;i<breite.length;i++)if(breite[i].x>=x){const [p,q]=[breite[i-1],breite[i]];return p.y+(q.y-p.y)*(x-p.x)/Math.max(1e-9,q.x-p.x)}return 0}
  const schale=(dreh,m,name,weite,hoehe,kachel,aussen,innen,na,nb)=>{
    const xyz=[],uv=[],P=(i,j,r)=>{const a=weite*Math.sin((2*i/na-1)*pi/2),b=hoehe(a)*(2*j/nb-1);return [ort(a+dreh,b,r),kachel(a,b)]}
    const drei=(...L)=>{for(const [p,q] of L){xyz.push(p.x,p.y,p.z);uv.push(...q)}}
    for(let i=0;i<na;i++)for(let j=0;j<nb;j++){const [A,B,C,D]=[P(i,j,aussen),P(i+1,j,aussen),P(i+1,j+1,aussen),P(i,j+1,aussen)],[E,F,G,H]=[P(i,j,innen),P(i+1,j,innen),P(i+1,j+1,innen),P(i,j+1,innen)];drei(A,B,C);drei(A,C,D);drei(E,G,F);drei(E,H,G)}
    for(let i=0;i<na;i++)for(const [j,u] of [[0,1],[nb,0]]){const [A,B,E,F]=[P(i,j,aussen),P(i+1,j,aussen),P(i,j,innen),P(i+1,j,innen)];if(u){drei(A,E,F);drei(A,F,B)}else{drei(A,F,E);drei(A,B,F)}}
    if(hoehe(weite)>.5)for(let j=0;j<nb;j++)for(const [i,u] of [[0,0],[na,1]]){const [A,D,E,H]=[P(i,j,aussen),P(i,j+1,aussen),P(i,j,innen),P(i,j+1,innen)];if(u){drei(A,E,H);drei(A,H,D)}else{drei(A,H,E);drei(A,D,H)}}
    const q=new T.BufferGeometry();q.setAttribute('position',new T.Float32BufferAttribute(xyz,3));q.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    const c=mesh(o,mergeVertices(toCreasedNormals(q,40*rad),1e-6),m);c.name=name
  }
  const bogenmass=(a,b)=>[a*rad*R/.0132,b*rad*R/.0132]
  for(const dreh of [0,180]){
    schale(dreh,stoff('Griffraster',0x222325,.8),'Griffflaeche',75.4,halb,bogenmass,R-.0007,R-.0034,64,30)
    const linie=new T.CatmullRomCurve3(rand.map(([a,b])=>ort(a+dreh,b,R-.0019)),true)
    teil(o,new T.TubeGeometry(linie,480,.0019,10,true),S.silber(),'Silberlinie')
    const n=ort(dreh+1,0,1),h=new T.CylinderGeometry(.0021,.0021,.0016,24).applyMatrix4(new T.Matrix4().makeRotationFromQuaternion(new T.Quaternion().setFromUnitVectors(v(0,1,0),n)).setPosition(n.clone().multiplyScalar(R-.0012)))
    teil(o,h,stoff('Ventil',0x050506,.9),'Ventil')
    // Gewichtszahl als gebogenes Feld 26 × 56 mm mit eigenem Bild
    const w=6.4,l=14
    schale(dreh+90,stoff('Gewicht '+kilo,0xffffff,.8),'Gewichtszahl',w,()=>l,(a,b)=>[(a/w+1)/2,(1-b/l)/2],R-.0011,R-.003,14,20)
  }
}

// ---------------------------------------------------------------- Kabelgriffe
// Lasche, Bolzen und Drehwirbel mit Öse. Die Öse trägt den Karabiner, Seilanschluss ist ihr oberster Punkt.
function wirbel(o,m,y){
  const form=new T.Shape();form.moveTo(-.017,0);form.lineTo(.017,0);form.lineTo(.0115,.03);form.quadraticCurveTo(0,.041,-.0115,.03);form.closePath()
  teil(o,ziehen(form,.008,.0012,10,2).translate(0,y,0),m,'Lasche')
  const d=node(o,'Drehgelenk',0,y+.032,0),hoch=(p,q)=>{const x=dreher(d,q,p,'Wirbel',44);x.rotation.z=pi/2;return x}
  hoch([[0,0],[0,.0105],[.0012,.0118],[.013,.0118],[.0142,.0105],[.0142,.0085],[.0165,.0085],[.0165,.0102],[.0175,.0112],[.0235,.0112],[.0255,.0095],[.0265,.006],[.0265,0]],m)
  teil(d,new T.TorusGeometry(.0128,.0041,18,56).translate(0,.0405,0),S.chrom(),'Oese',{knick:50})
  node(d,'Seilanschluss',0,.0533,0)
}
// Gerändelte Hülse: echte Kreuzrillen mit flachen Rauten.
function raendel(parent,m,r,l,name,umfang=32){
  const teilung=2*pi*r/umfang,reihen=Math.round(l/teilung),xyz=[],P=(j,k,R)=>[l*(k/reihen-.5),R*Math.sin(j*2*pi/umfang),R*Math.cos(j*2*pi/umfang)]
  for(let j=0;j<umfang;j++)for(let k=0;k<=reihen;k++){
    const x=j+(k%2)/2,grenze=w=>Math.min(reihen,Math.max(0,w)),s=P(x,k,r),ecken=[[x-.5,k],[x,k+1],[x+.5,k],[x,k-1]].map(([u,w])=>P(u,grenze(w),r-.0005))
    for(let i=0;i<4;i++)if(!(k===0&&i>1||k===reihen&&i<2))xyz.push(...s,...ecken[i],...ecken[(i+1)%4])
  }
  // Stirnseiten schließen, damit die Hülse ein fester Körper ist
  for(const k of [0,reihen])for(let j=0;j<umfang;j++){const R=r-.0005,A=P(j-.5,k,R),B=P(j+.5,k,R),C=[l*(k/reihen-.5),0,0];xyz.push(...C,...(k?B:A),...(k?A:B))}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));g.computeVertexNormals()
  const q=mesh(parent,mergeVertices(g,1e-5),m);q.name=name;return q
}
// Kurze Stange, 50 cm, Griff Ø 2,5 cm, Chrom.
export function zugstangeKurz(g){
  const o=node(g,'ZugstangeKurz'),c=S.chrom(),R=.0125
  dreher(o,c,[[-.25,0],[-.25,.0098],[-.2488,.0114],[-.2468,.0121],[-.243,.0121],[-.2422,.0112],[-.2405,.0112],[-.2397,.0122],[-.046,.0122],[-.0452,.0112],[-.0436,.0112],[-.0428,.0121],[.0428,.0121],[.0436,.0112],[.0452,.0112],[.046,.0122],[.2397,.0122],[.2405,.0112],[.2422,.0112],[.243,.0121],[.2468,.0121],[.2488,.0114],[.25,.0098],[.25,0]],'Schaft',64)
  for(const i of sides){const k=node(o,'Griff'+(i>0?'L':'R'),i*.143,0,0);raendel(k,stoff('Rändel',0xb9bec3,.34,.85),R,.19,'Raendelung')}
  dreher(o,c,[[-.0245,0],[-.0245,.0138],[-.0225,.0158],[.0225,.0158],[.0245,.0138],[.0245,0]],'Nabe',56)
  wirbel(o,c,.0135)
}
// Lange Stange, 85 cm, dreiteilig, nach dem Produktbild ausgemessen (1 Bildpunkt = 0,79 mm, vergrößert): Mittelhülse 13,5 cm, daran zwei gummierte Arme.
// Die Arme laufen bis 27 cm neben der Mitte gerade und fallen dann um 20 Grad. Griffdicke laut Händler 3,2 cm mit weichem Belag, unter der Hand 3 cm.
export function zugstangeLang(g){
  const o=node(g,'ZugstangeLang'),m=S.stahl(),w=20*rad,mitte=.262,R=.075/Math.sin(w)*.5,ende=.1275,r=.015
  dreher(o,m,[[-.078,0],[-.078,.0118],[-.0772,.0125],[.0772,.0125],[.078,.0118],[.078,0]],'Mittelhuelse',56)
  const P=(i,q)=>v(i*(mitte+R*Math.sin(q)),-R*(1-Math.cos(q)),0),E=(i,q)=>P(i,w).add(v(i*Math.cos(w)*q,-Math.sin(w)*q,0))
  for(const i of sides){
    const s=i>0?'L':'R',arm=[v(i*.0665,0,0),v(i*.12,0,0),v(i*.19,0,0),...Array.from({length:7},(_,k)=>P(i,w*k/6)),E(i,ende*.5),E(i,ende)]
    teil(o,vollrohr(new T.CatmullRomCurve3(arm,false,'centripetal'),140,r,32),S.gummi(),'Arm'+s,{knick:40})
    // Abschlussring an der Hülse, Kappe am Ende, Rastbolzen
    const k=node(o,'Kappe'+s);k.position.copy(E(i,ende));k.rotation.z=-i*w;const p=[[-.021,0],[-.021,.0156],[-.0195,.0168],[-.0015,.0168],[.0005,.0156],[.0012,.011],[.0012,0]];dreher(k,S.gummi(),i>0?p:p.map(([x,q])=>[-x,q]).reverse(),'Kappe',56)
    const h=node(o,'Ring'+s,i*.0675,0,0);dreher(h,S.gummi(),[[-.004,0],[-.004,.0152],[-.003,.0162],[.003,.0162],[.004,.0152],[.004,0]],'Ring',56)
    teil(o,new T.CylinderGeometry(.0028,.0028,.006,20).translate(i*.054,.0135,0),S.chrom(),'Rastbolzen')
  }
  dreher(o,m,[[-.021,0],[-.021,.0146],[-.0195,.0162],[.0195,.0162],[.021,.0146],[.021,0]],'Nabe',56)
  wirbel(o,m,.0135)
}
// Einhandgriff, 15,5 × 14,2 cm: Bügel aus Rundstahl, dessen Enden als Ösen um die Achse liegen, angeschweißte Dreieckslasche, drehbare Rändelrolle.
export function einhandgriff(g){
  const o=node(g,'Einhandgriff'),c=S.chrom(),b=.0655,h=.0975,r=.026,q=.0055
  const rolle=node(o,'Griffrolle')
  dreher(rolle,c,[[-.0575,0],[-.0575,.0122],[-.0562,.0139],[-.0545,.0145],[-.0505,.0145],[-.0497,.0142],[.0497,.0142],[.0505,.0145],[.0545,.0145],[.0562,.0139],[.0575,.0122],[.0575,0]],'Rolle',64)
  raendel(rolle,stoff('Rändel',0xb9bec3,.34,.85),.0145,.099,'Raendelung',36)
  dreher(o,c,[[-.072,0],[-.072,.0046],[-.0712,.0062],[-.0693,.0062],[-.0693,.0043],[.0693,.0043],[.0693,.0062],[.0712,.0062],[.072,.0046],[.072,0]],'Achse',36)
  const bogen=(x,y,a)=>Array.from({length:7},(_,k)=>v(x+r*Math.cos((a+15*k)*rad),y+r*Math.sin((a+15*k)*rad),0))
  teil(o,new T.TubeGeometry(new T.CatmullRomCurve3([v(b,.0015,0),v(b,.03,0),v(b,.052,0),...bogen(b-r,h-r,0),v(.018,h,0),v(-.018,h,0),...bogen(-b+r,h-r,90),v(-b,.052,0),v(-b,.03,0),v(-b,.0015,0)],false,'centripetal'),200,q,28),c,'Buegel',{knick:40})
  for(const i of sides)teil(o,new T.TorusGeometry(.0088,.0034,16,44).rotateY(pi/2).translate(i*b,0,0),c,'Buegeloese',{knick:50})
  const form=new T.Shape();form.moveTo(-.0295,0);form.lineTo(.0295,0);form.lineTo(.0235,.0125);form.lineTo(.0125,.036);form.bezierCurveTo(.0085,.0435,-.0085,.0435,-.0125,.036);form.lineTo(-.0235,.0125);form.closePath()
  const loch=new T.Path();loch.absarc(0,.0275,.0068,0,2*pi,true);form.holes.push(loch)
  teil(o,ziehen(form,.0066,.0009,16,3).translate(0,h+.001,0),c,'Lasche')
  // Schweißnaht als kleine Raupe zu beiden Seiten
  for(const z of sides)teil(o,new T.TubeGeometry(new T.CatmullRomCurve3(Array.from({length:23},(_,k)=>v(-.0275+.0025*k,h+.0048+(k%2?.0004:-.0002),z*.0034))),66,.0014,8),c,'Schweissnaht',{knick:60})
  node(o,'Seilanschluss',0,h+.0285,0)
}
// Fußschlaufe nach dem Produktbild (24.12.2026): Neoprenpolster mit breiter Einfassung, Nylonband mit Webkanten, Schild, großer D-Ring.
// Achse z, Ring oben. Bandbreiten aus dem Bild im Verhältnis geschätzt.
export function fussschlaufe(g){
  const o=node(g,'Fussschlaufe'),ax=.064,ay=.047
  const punkt=(a,e)=>{const n=v(Math.cos(a)/ax,Math.sin(a)/ay,0).normalize();return v(ax*Math.cos(a),ay*Math.sin(a),0).addScaledVector(n,e)}
  // Band längs der Ellipse von Winkel a0 bis a1, innen e0, außen e1 über der Innenfläche, Breite b
  const band=(m,a0,a1,e0,e1,b,name,rundEnde=0)=>{
    const n=Math.max(8,Math.round((a1-a0)*28)),zu=a1-a0>2*pi-.001,xyz=[],f=Math.min(.0012,(e1-e0)*.35)
    const Q=k=>{const a=a0+(a1-a0)*k/n,s=rundEnde&&(a1-a)*.056<rundEnde?Math.sqrt(Math.max(.02,1-(1-(a1-a)*.056/rundEnde)**2)):1,h=b/2*s,O=(e,z)=>{const p=punkt(a,e);return [p.x,p.y,z]};return [O(e0,-h),O(e1-f,-h),O(e1,-h+f),O(e1,h-f),O(e1-f,h),O(e0,h)]}
    for(let k=0;k<n;k++){const A=Q(k),B=Q(k+1);for(let j=0;j<6;j++){const l=(j+1)%6;xyz.push(...A[j],...B[l],...B[j],...A[j],...A[l],...B[l])}}
    if(!zu)for(const [k,s] of [[0,1],[n,-1]]){const A=Q(k);for(let j=1;j<5;j++)xyz.push(...A[0],...(s>0?A[j+1]:A[j]),...(s>0?A[j]:A[j+1]))}
    const q=new T.BufferGeometry();q.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
    return teil(o,q,m,name,{knick:35})
  }
  const B=.09,N=.06 // Breite von Polster und Nylonband, nach dem Bild im Verhältnis 3 : 2
  band(S.neopren(),0,2*pi,0,.0068,B,'Polster')
  // Breite, gewebte Einfassung an beiden Rändern
  for(const z of sides){const kurve=new T.CatmullRomCurve3(Array.from({length:72},(_,k)=>punkt(k*pi/36,.0034).setZ(z*(B/2-.0008))),true);teil(o,new T.TubeGeometry(kurve,216,.0046,12,true),S.gurt(),'Einfassung',{knick:60})}
  band(S.gurt(),0,2*pi,.0062,.0088,N,'Nylonband')
  band(S.gurt(),104*rad,322*rad,.0084,.0106,N,'Klettende',.012)
  // Feste Webkanten des Bands, je drei schmale Rippen
  const rippe=(a0,a1,z,e)=>{const n=Math.round((a1-a0)*30),zu=a1-a0>2*pi-.01,P=Array.from({length:zu?n:n+1},(_,k)=>punkt(a0+(a1-a0)*k/n,e).setZ(z));teil(o,new T.TubeGeometry(new T.CatmullRomCurve3(P,zu),n*2,.0008,6,zu),S.gurt(),'Webkante',{knick:60})}
  for(const z of sides)for(const d of [.0025,.0055,.0085]){rippe(-34*rad,82*rad,z*(N/2-d),.0088);rippe(112*rad,300*rad,z*(N/2-d),.0106)}
  // Aufgenähtes Schild mit Firmenzug, außen gegenüber dem Klettende
  {
    const a0=-26*rad,a1=66*rad,n=40,h=.0165,e0=.0086,e1=.0101,xyz=[],uv=[],P=(k,z,e)=>{const p=punkt(a0+(a1-a0)*k/n,e);return [[p.x,p.y,z],[k/n,(h-z)/(2*h)]]},drei=(...L)=>{for(const [p,q] of L){xyz.push(...p);uv.push(...q)}}
    for(let k=0;k<n;k++){const [A,B2,C,D]=[P(k,h,e1),P(k,-h,e1),P(k+1,-h,e1),P(k+1,h,e1)],[E,F,G,H]=[P(k,h,e0),P(k,-h,e0),P(k+1,-h,e0),P(k+1,h,e0)];drei(A,B2,C);drei(A,C,D);drei(E,G,F);drei(E,H,G);drei(A,H,E);drei(A,D,H);drei(B2,F,G);drei(B2,G,C);if(!k){drei(A,E,F);drei(A,F,B2)}if(k===n-1){drei(D,G,H);drei(D,C,G)}}
    const q=new T.BufferGeometry();q.setAttribute('position',new T.Float32BufferAttribute(xyz,3));q.setAttribute('uv',new T.Float32BufferAttribute(uv,2));const c=mesh(o,mergeVertices(toCreasedNormals(q,40*rad),1e-6),stoff('Etikett Gorilla',0xffffff,.85));c.name='Schild'
  }
  // Bandende um den Bügel des Rings gelegt
  band(S.gurt(),72*rad,108*rad,.0104,.0152,N*.94,'Ringhalter')
  // Großer D-Ring: gerader Bügel quer über die Bandbreite, der Bogen steht nach außen
  const y=ay+.0128,w=.026,ring=[v(0,y,-w*.9),v(0,y,0),v(0,y,w*.9),v(0,y+.0025,w+.0008),v(0,y+.0105,w*1.02),v(0,y+.0225,w*.86),v(0,y+.0325,w*.5),v(0,y+.0365,0),v(0,y+.0325,-w*.5),v(0,y+.0225,-w*.86),v(0,y+.0105,-w*1.02),v(0,y+.0025,-w-.0008)]
  teil(o,new T.TubeGeometry(new T.CatmullRomCurve3(ring,true,'centripetal'),180,.0027,18,true),S.chrom(),'Zugring',{knick:50})
  node(o,'Seilanschluss',0,y+.0365,0)
}

// ---------------------------------------------------------------- Kleinteile am Boden
// Korkkeile, je 23 × 12 × 6,5 cm. Hohe Seite hinten, z zeigt nach vorn. Kanten 3 mm gerundet, Schriftzug an der Außenseite.
export function fersenkeil(g){
  const form=new T.Shape();form.moveTo(-.115,0);form.lineTo(-.115,.0265);form.lineTo(-.0795,.0632);form.quadraticCurveTo(-.0775,.065,-.0745,.065);form.lineTo(-.037,.065);form.quadraticCurveTo(-.0335,.065,-.031,.064);form.lineTo(.115,.0125);form.lineTo(.115,0);form.closePath()
  for(const i of sides){
    const k=node(g,'Keil'+(i>0?'L':'R'),i*.14,0,0),q=ziehen(form,.12,.003,8,3)
    q.rotateY(-pi/2)
    teil(k,q,S.kork(),'Kork',{knick:30})
    for(const s of sides)beschriften(k,stoff('Brand',0x33231a,.9),'VLFIT',.0095,.0014,new T.Matrix4().makeRotationY(s*pi/2).setPosition(s*.06015,.0375,-.062))
  }
}
// Gleitscheiben Ø 17,8 cm, 7,5 mm dick. Stoff oben mit Firmenzug, Rand und Unterseite aus hellem Kunststoff.
export function gleitscheiben(g){
  for(const i of sides){
    const o=node(g,'Scheibe'+(i>0?'L':'R'),i*.2,0,0),dreh=(p,m,n,k)=>teil(o,new T.LatheGeometry(p.map(([r,y])=>new T.Vector2(r,y)),144),m,n,{knick:k})
    dreh([[0,.0004],[.05,0],[.078,0],[.0845,.0006],[.0878,.0019],[.089,.0038],[.0882,.0056],[.0862,.0067],[.0835,.007],[.0815,.0066]],stoff('Kunststoff hell',0x8b8e92,.45),'Kunststoff',22)
    dreh([[.0822,.006],[.0818,.0071],[.0805,.0075],[0,.0075]],S.filz(),'Stoff',30)
    const m=flach.clone().setPosition(0,.00756,.022),druck=stoff('Druck hell',0xcfd9d6,.7)
    beschriften(o,druck,'CAMPTECK',.0125,.0019,m)
    const zug=(P,b)=>{const xyz=[];for(let k=1;k<P.length;k++){const [a,c]=[P[k-1],P[k]],l=Math.hypot(c[0]-a[0],c[1]-a[1]),nx=-(c[1]-a[1])/l*b,ny=(c[0]-a[0])/l*b,q=[[a[0]+nx,a[1]+ny],[a[0]-nx,a[1]-ny],[c[0]-nx,c[1]-ny],[c[0]+nx,c[1]+ny]].map(([x,y])=>[x,y,0]);xyz.push(...q[0],...q[1],...q[2],...q[0],...q[2],...q[3])}const q=new T.BufferGeometry();q.setAttribute('position',new T.Float32BufferAttribute(xyz,3));return q}
    teil(o,zug([[-.04,0],[-.012,.027],[.012,.004],[.022,.0125]],.0011),druck,'Berg',{matrix:flach.clone().setPosition(0,.00756,.004)})
    teil(o,zug([[.031,0],[.031,.006]],.0009),druck,'Baum',{matrix:flach.clone().setPosition(0,.00756,.004)})
    teil(o,zug([[.0235,.006],[.0385,.006],[.0335,.0125],[.0365,.0125],[.031,.0215],[.0255,.0125],[.0285,.0125],[.0235,.006]],.0007),druck,'Baum',{matrix:flach.clone().setPosition(0,.00756,.004)})
  }
}
// Gymnastikstab 120 cm, Ø 2,5 cm, blauer Kunststoff mit schwarzen Kappen.
export function gymnastikstab(g){
  const o=node(g,'Gymnastikstab')
  dreher(o,stoff('Kunststoff blau',0x1f52b4,.33),[[-.5905,.0119],[-.5897,.0125],[.5897,.0125],[.5905,.0119]],'Stab',56)
  for(const i of sides){const p=[[.5865,0],[.5865,.0112],[.588,.0112],[.588,.0124],[.5888,.0127],[.5965,.0127],[.5985,.0119],[.5997,.0098],[.6,.006],[.6,0]];dreher(o,stoff('Kappe',0x16181b,.7),i>0?p:p.map(([x,r])=>[-x,r]).reverse(),'Kappe'+(i>0?'L':'R'),56)}
}

// ---------------------------------------------------------------- Sprungkasten
// 50 × 40 × 30 cm aus 15 mm Birkensperrholz, sechs verzahnte Platten, innen hohl, Grifflöcher an zwei Seiten. Die Oberseite liegt genau auf der Höhe.
// Jede Platte besteht aus Fläche und Schnittkante, damit an den Zähnen die Lagen des Sperrholzes zu sehen sind.
export function sprungkasten(g,hoehe){
  const d=.015,o=node(g,'Sprungkasten'),[X,Z]=[.5,.4,.3].filter(a=>Math.abs(a-hoehe)>1e-6),Y=hoehe
  // Umriss einer Platte b × h mit Zähnen. zahn[k] sagt für unten, rechts, oben, links: true = eigene Platte läuft an den geraden Feldern durch, false = an den ungeraden.
  const kontur=(b,h,zahn)=>{
    const P=[],F=l=>{const n=2*Math.round((l/.055-1)/2)+1;return n},ecke=[[0,0,1,0,b,0,1],[b,0,0,1,h,-1,0],[b,h,-1,0,b,0,-1],[0,h,0,-1,h,1,0]]
    // An den Ecken endet jede Kante dort, wo die Nachbarkante beginnt
    const tief=(k,i)=>zahn[k]===(i%2===1)?d:0
    for(const [k,[x,y,ux,uy,l,nx,ny]] of ecke.entries()){
      const n=F(l),s=l/n,vor=(k+3)%4,nach=(k+1)%4,von=tief(vor,F(ecke[vor][4])-1),bis=l-tief(nach,0)
      for(let i=0;i<n;i++){const e=tief(k,i),p=i?i*s:von,q=i<n-1?(i+1)*s:bis;P.push([x+ux*p+nx*e,y+uy*p+ny*e],[x+ux*q+nx*e,y+uy*q+ny*e])}
    }
    return P.filter((p,i,A)=>{const q=A[(i+A.length-1)%A.length];return Math.hypot(p[0]-q[0],p[1]-q[1])>1e-6})
  }
  const platteBauen=(name,b,h,zahn,matrix,loch)=>{
    const K=kontur(b,h,zahn),fuge=.0003,P=K.map(([x,y],i)=>{
      const v0=K[(i+K.length-1)%K.length],v1=K[(i+1)%K.length],r=(a,c)=>{const l=Math.hypot(c[0]-a[0],c[1]-a[1]);return [-(c[1]-a[1])/l,(c[0]-a[0])/l]},n0=r(v0,[x,y]),n1=r([x,y],v1),gerade=n0[0]*n1[0]+n0[1]*n1[1]>.9
      return new T.Vector2(x-b/2+fuge*(gerade?n0[0]:n0[0]+n1[0]),y-h/2+fuge*(gerade?n0[1]:n0[1]+n1[1]))
    }),form=new T.Shape(P)
    if(loch)form.holes.push(rund(.1,.034,.0168,0,h/2-.075,new T.Path()))
    // Kern aus Sperrholz und zwei Deckfurniere als geschlossene Körper, dazwischen 0,2 mm Luft
    const k=node(o,name),lage=(dicke,z)=>{const q=new T.ExtrudeGeometry(form,{depth:dicke,bevelEnabled:false,curveSegments:14}).translate(0,0,z);return [...(q.index?q.toNonIndexed():q).attributes.position.array]}
    const flaeche=[...lage(.0005,-.0005),...lage(.0005,-d)],schnitt=lage(d-.0014,-d+.0007)
    const bau=(xyz,m,na)=>{const e=new T.BufferGeometry();e.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
      // Schnittkante: Bildrichtung quer zur Platte zeigt die Lagen
      const uv=new Float32Array(xyz.length/3*2);for(let i=0;i<uv.length/2;i++){const [x,y,z]=xyz.slice(3*i,3*i+3);uv.set(m.name==='Sperrkante'?[(x+y)/.09,-z/d]:b>=h?[x/m.kachel+.13*name.length,y/m.kachel+.31*name.length]:[y/m.kachel+.13*name.length,x/m.kachel+.31*name.length],2*i)}
      e.setAttribute('uv',new T.BufferAttribute(uv,2));e.applyMatrix4(matrix);e.computeVertexNormals();const t=mesh(k,mergeVertices(e,1e-5),m);t.name=na;return t}
    bau(flaeche,S.birke(),'Holz');bau(schnitt,S.kante(),'Schnittkante')
    // Schraubenköpfe, 0,1 mm vor der Platte
    if(name==='Boden')return k // steht auf dem Boden, dort keine vorstehenden Köpfe
    const kopf=[],n1=Math.max(2,Math.round(h/.13));for(const s of sides)for(let i=0;i<n1;i++){const c=new T.CircleGeometry(.0034,18).translate(s*(b/2-d/2),(i-(n1-1)/2)*(h-.09)/Math.max(1,n1-1),.0003).toNonIndexed();kopf.push(...c.attributes.position.array)}
    const e=new T.BufferGeometry();e.setAttribute('position',new T.Float32BufferAttribute(kopf,3));teil(k,e,stoff('Schraube',0x6f6a60,.4,.6),'Schrauben',{matrix})
    return k
  }
  const M=(x,y,z,px,py,pz)=>new T.Matrix4().makeBasis(x,y,z).setPosition(px,py,pz),ex=v(1,0,0),ey=v(0,1,0),ez=v(0,0,1),neg=a=>a.clone().negate()
  const vorn=platteBauen('Vorn',X,Y,[true,true,true,true],M(ex,ey,ez,0,Y/2,Z/2))
  platteBauen('Hinten',X,Y,[true,true,true,true],M(neg(ex),ey,neg(ez),0,Y/2,-Z/2))
  platteBauen('SeiteL',Z,Y,[true,false,true,false],M(neg(ez),ey,ex,X/2,Y/2,0),true)
  platteBauen('SeiteR',Z,Y,[true,false,true,false],M(ez,ey,neg(ex),-X/2,Y/2,0),true)
  platteBauen('Tritt',X,Z,[false,false,false,false],M(ex,neg(ez),ey,0,Y,0))
  platteBauen('Boden',X,Z,[false,false,false,false],M(ex,ez,neg(ey),0,0,0))
  beschriften(vorn,S.dunkel(),'PTCSPORT',X*.068,X*.0165,M(ex,ey,ez,-.01,Y*.5,Z/2+.00015),.24)
  const zahl=(w)=>String(Math.round(w*100)),tritt=o.getObjectByName('Tritt')
  beschriften(tritt,S.dunkel(),zahl(Y),.026,.0042,M(ex,neg(ez),ey,X/2-.06,Y+.00012,Z/2-.045))
  beschriften(o.getObjectByName('SeiteL'),S.dunkel(),zahl(X),.026,.0042,M(neg(ez),ey,ex,X/2+.00015,.05,-Z/2+.06))
}
