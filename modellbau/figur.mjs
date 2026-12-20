import * as T from 'three'
import {v,node,mesh,tube,save,pi,rad} from './bauen.mjs'
import {schnittmuster,passform} from './kleidung.mjs'
import {fingerbindung} from './finger.mjs'
import {source} from './source.mjs'

const clay=0xbfc6cc, mint=0x5bddb1, white=0xf2f5ef
const smooth=(a,b,x)=>T.MathUtils.smoothstep(x,a,b)
for(let sex of ['male','female']){
 const f=sex==='female', {vertices,faces,joints,w}=source(sex)
 const id=f?'weiblich':'maennlich',scene=new T.Scene()
 const h=Math.max(...vertices.map(a=>a.y)),s=h/1.73
 // Drehzentren in der Ruheform an die Längen der Armpräparate
 // anpassen, bevor die Inversmatrizen und Kleidung erzeugt werden.
 // Zwischenknoten bleiben auf der jeweiligen Schaftachse.
 for(const zeichen of [-1,1]){
   const teil=id=>joints[id+(zeichen>0?'.L':'.R')]
   const setzen=(id,p)=>{
     const j=teil(id)
     j.p.copy(p)
     joints[j.parent].end.copy(p)
   }
   const arm=teil('upperarm01').p,ellbogen=teil('lowerarm01').p
   const hand=teil('wrist').p
   const teilung=teil('upperarm02').p.distanceTo(arm)/ellbogen.distanceTo(arm)
   setzen('upperarm01',arm.clone().add(v(zeichen*(f?-.003:-.008),f?.002:.005,0)))
   const k=f?.865:.966
   // Das Schlüsselbein reicht vom Brustbein zum Schulterdach.
   // Das Schulterblatt dreht sich im AC-Gelenk und führt die Pfanne.
   teil('clavicle').p.set(.022*zeichen,arm.y-(f?.023:.019),arm.z+.049)
   setzen('shoulder01',arm.clone().add(v(-zeichen*.0265,.0195,-.0025).multiplyScalar(k)))
   if(!f)setzen('lowerarm01',ellbogen.clone().add(v(.011*zeichen,-.011,.009)))
   if(f){
     // Einmalige Registrierung der Referenzfigur. Das kurze Ausgangsnetz
     // wird im Schaftbereich angepasst. Hand, Gelenkenden und ihre
     // Querschnitte werden dabei als Ganzes versetzt.
     const a=ellbogen.clone().sub(arm),b=hand.clone().sub(ellbogen)
     const oa=a.clone().normalize(),ua=b.clone().normalize()
     const oben=.263-a.length(),unten=.243-b.length(),e0=ellbogen.clone()
     function anpassen(p){
       const x=zeichen*p.x
       if(x<=.156)return
       const t=p.clone().sub(arm).dot(oa),h=p.clone().sub(e0).dot(ua)
       p.addScaledVector(oa,oben*smooth(.156,.228,x)*smooth(.036,a.length()-.018,t))
       p.addScaledVector(ua,unten*smooth(.275,.35,x)*smooth(.021,b.length()-.021,h))
     }
     vertices.forEach(anpassen)
     for(const [name,j] of Object.entries(joints)){
       if(name.endsWith(zeichen>0?'.L':'.R')&&/^(lowerarm|wrist|finger|metacarpal)/.test(name)){
         anpassen(j.p);anpassen(j.end)
       }
     }
     teil('upperarm02').end.copy(ellbogen)
   }
   setzen('upperarm02',arm.clone().lerp(ellbogen,teilung))
   setzen('lowerarm02',ellbogen.clone().lerp(hand,.5))
 }
 // Die Steuergelenke liegen auf der Lastachse der Wirbelkörper.
 // Die Kette geht vom Lumbosakralwinkel bis zum oberen Kopfgelenk.
 // Die Höhen werden relativ zum Abstand Hüfte–Schulter registriert.
 const huefte=joints['upperleg01.L'].p
 const r=joints['upperarm01.L'].p.y-huefte.y
 for(const [name,y,tiefe] of [
   ['spine05',.211,f?.015:.009],['spine04',.307,f?.029:.019],
   ['spine03',.473,f?.032:.009],['spine02',.645,f?.012:-.017],
   ['spine01',.847,f?.001:-.026],
   ['neck01',1.148,f?.024:.026],['neck02',1.241,f?.033:.033],
   ['neck03',1.331,f?.037:.037],['head',1.408,f?.038:.038]]){
   const j=joints[name]
   j.p.set(0,huefte.y+r*y,tiefe)
   if(name!=='spine05')joints[j.parent].end.copy(j.p)
 }
 const finger=fingerbindung(joints,s)
 const bones={},names=Object.keys(joints).filter(n=>/^(root|spine|neck|head|clavicle|shoulder|upper|lower|wrist|finger|foot|pelvis)/.test(n))
 names.unshift(...names.splice(names.indexOf('root'),1))
 function mapBone(b){
   while(!names.includes(b)) b=joints[b].parent
   return b
 }
 for(let name of names){
   let o=bones[name]=new T.Bone()
   o.name=name.replaceAll('.','_')
 }
 for(let name of names){
   let o=bones[name],pa=joints[name].parent
   o.position.copy(joints[name].p)
   if(pa){pa=mapBone(pa);o.position.sub(joints[pa].p);bones[pa].add(o)}
   else scene.add(o)
 }
 // Die Extremitäten behalten die Referenzgeometrie des Skeletts.
 // Insbesondere an der Hand liegt jedes Gelenk im zugehörigen Hautring.
 const nearest=vertices.map(()=>new Set())
 for(let face of faces)for(let [j,i] of face.entries())for(let d of [1,face.length-1])nearest[i].add(face[(j+d)%face.length])
 // Stoff spannt leicht über die Brust und die Hüfte.
 
 for(let pass=0;pass<10;pass++){
   let next=vertices.map((q,i)=>{
     let x=Math.abs(q.x)/s,y=q.y/s,z=q.z/s
     let m=(1-smooth(.16,.21,x))*Math.max(smooth(.61,.79,y)*(1-smooth(.812,.92,y))*.54,(f?1:.68)*smooth(1.18,1.23,y)*(1-smooth(1.30,1.38,y)))
     if(!m)return q
     let avg=v()
     for(let j of nearest[i])avg.add(vertices[j])
     avg.multiplyScalar(1/nearest[i].size)
     return q.clone().lerp(avg,m*(z>0&&y>1.17?.68:.48))
   })
   for(let i=0;i<vertices.length;i++)vertices[i]=next[i]
 }
 for(let [i,p] of vertices.entries()){
   let y=p.y/s,x=Math.abs(p.x)/s,z=p.z/s
   let pos=Math.sign(p.x)
   const bump=(u,w)=>Math.exp(-((u/w)**2))
   // Die getrennten Konturen von Wade, Oberschenkel und Gesäß bleiben
   // in den Körperdaten verankert. Den Stoff über dem Becken stetig
   // auftragen, auch dort, wo die Vorderseite in die Flanke übergeht.
   // Der hintere Rand der Elle verläuft unter der Haut noch einige
   // Zentimeter vom Ellbogen in Richtung Hand.
   const elle=joints['lowerarm01.L'].p
   if(!f&&Math.abs(p.y-elle.y)<.13&&Math.abs(p.x)>.17){
     const u=v(Math.abs(p.x),p.y,p.z).sub(elle)
     const achse=joints['wrist.L'].p.clone().sub(elle).normalize()
     const t=u.dot(achse),rand=u.clone().addScaledVector(achse,-t)
     const dorsal=v(0,0,-1).addScaledVector(achse,achse.z).normalize()
     const hinten=smooth(.008,.028,-u.z)*bump(u.y+.008,.048)*bump(u.x,.046)
     const randdruck=smooth(.008,.026,dorsal.dot(rand))*bump(t-.041,.047)
     p.z-=.0061*hinten
     p.addScaledVector(rand.normalize().multiply(v(pos,1,1)),.00295*randdruck)
   }
   // Weichteilmantel über Patella, Kondylen und Wadenbeinköpfchen.
   const kn=joints['lowerleg01.L'].p
   const seit=(Math.abs(p.x)-kn.x)/s,hoehe=(p.y-kn.y)/s,tiefe=(p.z-kn.z)/s
   if(Math.abs(hoehe)<.21&&Math.abs(seit)<.099){
     const nah=1-smooth(.067,.098,Math.abs(seit))
     const patella=bump(hoehe-.017,.051)*bump((seit-.005),.044)
     p.z+=s*nah*smooth(.0,.034,tiefe)*(f?.0056:.0167)*patella
     const kopf=bump(hoehe+.058,.065)*(1-smooth(.008,.064,tiefe))
     if(!f)p.x-=s*pos*.0051*nah*(1-smooth(-.027,-.001,seit))*bump(hoehe+.043,.055)
     const kondyle=bump(hoehe-.009,.057)
     p.x+=s*pos*nah*smooth(.002,.032,seit)*((f?.0079:.005)*kopf+(f?.001:.005)*kondyle)
   }
   const becken=smooth(.70,.837,y)*(1-smooth(.97,1.086,y))*(1-smooth(.206,.272,x))
   p.x+=s*pos*.005*becken*smooth(.063,.15,x)
   const hinten=1-smooth(-.065,.044,z)
   p.z-=s*hinten*becken*(.008+.004*bump(x,.041)*bump(y-.853,.073))
   if(y>1.0&&x<.168&&y<1.438){
     let chest=smooth(1.134,1.24,y)*(1-smooth(1.32,1.413,y))
     if(f&&z>.063){
       let a=smooth(.063,.107,z)*(1-smooth(.111,.148,x))*chest
       p.z=s*T.MathUtils.lerp(z,.17-3.4*x*x-4.1*(y-1.268)**2,a)
     }
     if(!f&&z>.083){
       let a=smooth(.083,.12,z)*(1-smooth(.103,.14,x))*chest
       p.z=s*T.MathUtils.lerp(z,.141-2.6*(x-.044)**2-2.15*(y-1.31)**2,a*.95)
     }
     let m=smooth(.98,1.08,y)*(1-smooth(1.213,1.32,y))
     if(z>.073)p.z+=m*s*(.009+.003*bump(x,.02))
     if(z<-.01)p.z-=m*s*.011
     p.x*=1+m*.036
   }
   if(y>1.465&&y<1.53){
     p.x*=1-.14*smooth(1.465,1.49,y);p.z-=smooth(1.455,1.50,y)*.008
   }
 }
 // Unterteilung mit gemeinsamen Kanten vor dem Anlegen der Textilränder.
 {
    const edges=new Map(),finest=[],adj=vertices.map(()=>new Set())
    function average(ids){
      let point=v(),weights={}
      for(let i of ids){
       point.add(vertices[i])
       for(let [b,k] of w[i])weights[b]=(weights[b]||0)+k/ids.length
      }
      w.push(Object.entries(weights));adj.push(new Set());return vertices.push(point.divideScalar(ids.length))-1
    }
    function mid(a,b){
      let key=Math.min(a,b)*1000000+Math.max(a,b)
      if(!edges.has(key))edges.set(key,average([a,b]))
      return edges.get(key)
    }
    for(let ids of faces){
      let {x,y}=vertices[ids[0]]
      if(y/s>1.62||y/s<.03){finest.push(ids);continue}
      let m=average(ids)
      for(let [j,i] of ids.entries())finest.push([i,mid(i,ids[(j+1)%ids.length]),m,mid(i,ids[(j+ids.length-1)%ids.length])])
    }
    for(let ids of finest)for(let [j,i] of ids.entries())for(let d of [1,ids.length-1])adj[i].add(ids[(j+d)%ids.length])
    for(let pass=0;pass<2;pass++){
      let next=vertices.map((p,i)=>{
        if(p.y/s>1.535||Math.abs(p.x/s)>.585||p.y/s<.073)return p
        let avg=v()
        for(let j of adj[i])avg.add(vertices[j])
        return p.clone().lerp(avg.divideScalar(adj[i].size),.43)
      })
      for(let i=0;i<vertices.length;i++)vertices[i]=next[i]
    }
    faces.length=0
    for(let face of finest)faces.push(face)
 }
 // Die beiden horizontalen Stoffränder am Knöchel teilen sich ihre
 // Schnittpunkte mit dem Schaft. Liegt ein Stützpunkt bereits am
 // Saum, wird er auf die Naht gelegt. Dadurch entstehen beim Zuschnitt
 // keine winzigen umklappenden Dreiecke zwischen zwei Farbbereichen.
 for(const p of vertices)if(p.y<.161*s){
   for(const y of [.089,.142,.15])if(Math.abs(p.y-y*s)<.00042*s)p.y=y*s
 }
 const geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.Float32BufferAttribute(vertices.flatMap(q=>q.toArray()),3))
 let tris=faces.flatMap(([a,b,c,d])=>d===undefined?[a,b,c]:[a,b,c,a,c,d])
 geo.setIndex(tris);geo.computeVertexNormals()
 let origVert=vertices.map((p,i)=>{
   let weights={}
   for(let [b,val] of finger(p,w[i])){
    let bi=names.indexOf(mapBone(b));weights[bi]=(weights[bi]||0)+val
   }
   return {p,n:v().fromBufferAttribute(geo.attributes.normal,i),weights}
 })
 function mix(a,b,t){
   let weights={}
   for(let k of new Set([...Object.keys(a.weights),...Object.keys(b.weights)]))weights[k]=(1-t)*(a.weights[k]||0)+t*(b.weights[k]||0)
   return {p:a.p.clone().lerp(b.p,t),n:a.n.clone().lerp(b.n,t).normalize(),weights}
 }
 const cuts=schnittmuster(joints,s,f)
 let colors=new Map(), indices=[],positions=[],normals=[],bi=[],bw=[],col=[],visited=new Map()
 function push({p,n,weights},c){
   let key=c+':'+p.toArray().map(a=>Math.round(a*1e6)).join(',')
   if(visited.has(key))return visited.get(key)
   let k=positions.length/3;visited.set(key,k)
   positions.push(...p.toArray());normals.push(...n.toArray())
   let arr=Object.entries(weights).sort((a,b)=>b[1]-a[1]).slice(0,4)
   while(arr.length<4)arr.push([0,0])
   let sum=arr.reduce((t,e)=>t+e[1],0)
   for(let [b,val] of arr){bi.push(+b);bw.push(val/sum)}
   if(!colors.has(c))colors.set(c,new T.Color(c))
   let rgb=colors.get(c).clone()
   col.push(...rgb.toArray())
   return k
 }
 function split(poly,steps){
   for(let [cut,c] of steps){
    let inside=[],outside=[]
    for(let [j,a] of poly.entries()){
      let b=poly[(j+1)%poly.length],u=cut(a.p),r=cut(b.p)
      if(u<=0)inside.push(a)
      else outside.push(a)
      if((u<=0)!=(r<=0)){
        let q=mix(a,b,u/(u-r));inside.push(q);outside.push(q)
      }
    }
    if(c!=null&&inside.length>2){
     let ids=inside.map(a=>push(a,c))
     for(let i=1;i<ids.length-1;i++)if(new Set([ids[0],ids[i],ids[i+1]]).size===3)indices.push(ids[0],ids[i],ids[i+1])
    }
    if(outside.length<3)break
    poly=outside
   }
 }
 for(let i=0;i<tris.length;i+=3){
   let poly=tris.slice(i,i+3).map(a=>origVert[a]),center=poly[0].p
   split(poly,Math.abs(center.x)>.343*s?[[()=>-1,clay]]:cuts)
 }
 
 // Auf den Halsring folgt ein weicher Übergang unter den Kopf.
 let ring=[]
 for(let [i,y] of positions.entries()){
   if(i%3!==1||Math.abs(y/s-1.487)>.00001)continue
   let x=positions[i-1],z=positions[i+1]
   if(Math.abs(x)<.1)ring.push({idx:(i-1)/3,a:Math.atan2(x,z-.029*s)})
 }
 ring.sort((a,b)=>a.a-b.a)
 let last=ring.map(o=>o.idx)
 for(let [step,y] of [1.50,1.522,1.548,1.573,1.594].entries()){
   let next=ring.map(({a,idx})=>{
    let x=Math.sin(a),z=Math.cos(a),r=(f?.0435:.048)+[.002,0,.001,.002,.001][step]
    let p=v(r*x,y,.029+.004*step+r*1.03*z).multiplyScalar(s)
    let n=v(x,0,z).normalize()
    if(step===0){
      p.x=p.x*.48+.52*positions[3*idx];p.z=p.z*.48+.52*positions[3*idx+2]
      n.lerp(v(...normals.slice(3*idx,3*idx+3)),.35).normalize()
    }
    let b=names.indexOf(['neck01','neck02','neck02','neck03','head'][step])
    return push({p,n,weights:{[b]:1}},clay)
   })
   for(let j=0;j<last.length;j++){
    let k=(j+1)%ring.length
    indices.push(last[j],last[k],next[j],last[k],next[k],next[j])
   }
   last=next
 }
 let g=new T.BufferGeometry()
 for(let [key,data,size] of [['position',positions,3],['normal',normals,3],['skinIndex',bi,4],['skinWeight',bw,4],['color',col,3]])
   g.setAttribute(key,key==='skinIndex'?new T.Uint16BufferAttribute(data,size):new T.Float32BufferAttribute(data,size))
 g.setIndex(indices)
 const skinned=new T.SkinnedMesh(g,new T.MeshStandardMaterial({vertexColors:true,roughness:.84}))
 skinned.name='Koerper';scene.add(skinned);scene.updateMatrixWorld(true)
 skinned.bind(new T.Skeleton(Object.values(bones)))
 const skull=node(bones.head,'Kopfdetails')
 skull.position.copy(joints.head.p).negate()
 // Die glatte Kopfform läuft von der Kinnkante bis zum Scheitel.
 const profile=[[.003,1.499,.103,.109],[.026,1.504,.062,.131],[.049,1.520,.016,.143],[.06,1.55,-.019,.148],[.068,1.583,-.035,.145],[.073,1.62,-.048,.148],[.074,1.653,-.046,.145],[.07,1.677,-.037,.137],[.057,1.702,-.019,.12],[.037,1.717,.004,.098],[.018,1.723,.025,.077],[.0001,1.725,.049,.051]]
 const curve=new T.CatmullRomCurve3(profile.map(([r,y,b,z])=>v(r,y,(z-b)/2)))
 const centers=new T.CatmullRomCurve3(profile.map(([r,y,b,z])=>v(0,y,(z+b)/2)))
 let points=[],idx=[]
 for(let j=0;j<=44;j++){
   let {x:r,y,z:d}=curve.getPoint(j/44),cz=centers.getPoint(j/44).z
   for(let i=0;i<48;i++){
    let a=i*pi/24,k=j*48+i,l=j*48+(i+1)%48
    const e=1
    const shape=t=>Math.sign(t)*Math.pow(Math.abs(t),e)
    points.push(s*r*shape(Math.sin(a))*(f?1.06:1.085),s*(y+.002+.008*smooth(1.52,1.72,y)),s*(cz+d*shape(Math.cos(a))-(f?.007:.004)))
    if(j)idx.push(k-48,l-48,k,l-48,l,k)
   }
 }
 for(let i=1;i<47;i++)idx.push(0,i+1,i,2112,2112+i,2112+i+1)
 let cap=new T.BufferGeometry();cap.setAttribute('position',new T.Float32BufferAttribute(points,3));cap.setIndex(idx);cap.computeVertexNormals()
 mesh(skull,cap,clay)
 for(let side of ['.L','.R']){
    let sign=side==='.L'?1:-1
    let foot=node(bones['foot'+side],'Schuh'+side.slice(1))
    foot.scale.setScalar(s)
    const shoe=0x263540
    let rings=[[-.071,.009,.054,.03],[-.063,.033,.081,.017],[-.044,.043,.099,.011],[-.022,.046,.115,.008],[.024,.045,.112,.009],[.055,.046,.092,.008],[.104,.052,.066,.008],[.149,.054,.055,.011],[.178,.048,.048,.017],[.199,.035,.041,.023],[.205,.008,.035,.032]]
    function shoePart(part,color){
      let pt=[],ix=[]
      for(let [j,[z,r,top,bot]] of rings.entries()){
        let floor=bot-.012-joints['foot'+side].p.y/s
        for(let i=0;i<24;i++){
          let a=i*pi/12,c=Math.cos(a),t=Math.sin(a)
          let h=part===0?.025:Math.max(.003,top-bot-.011)
          let y=floor+(part?.022:0)+h*(.5+.5*Math.sign(c)*Math.pow(Math.abs(c),part?.81:.38))
          // Die sichtbare Seitenwand der Sohle reicht über die Einlage.
          // Fersenmulde und Vorfuß teilen sich das tiefere Fußbett.
          const innen=(part?-c:c)
          y-=.014*smooth(.0,.68,innen)*smooth(-.071,-.034,z)*(1-smooth(.171,.205,z))
          if(part)y+=.0064*smooth(.04,.77,c)*smooth(.113,.17,z)*(1-smooth(.19,.205,z))
          pt.push(r*Math.sign(t)*Math.pow(Math.abs(t),.66)*(part?.97:1.04)+.005*sign,y,z)
          let k=j*24+i,l=j*24+(i+1)%24
          if(j)ix.push(k-24,k,l,l,l-24,k-24)
        }
      }
      for(let i=1;i<23;i++)ix.push(0,i,i+1,240,241+i,240+i)
      let geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pt,3));geo.setIndex(ix);geo.computeVertexNormals()
      mesh(foot,geo,color)
    }
    shoePart(0,white);shoePart(1,shoe)
    for(let i=0;i<5;i++){
      let y=.031-i*.0085,z=.035+i*.016
      tube(foot,0x7d9196,.0023,[[-.024,y-.006,z],[0,y,z+.004],[.025,y-.006,z]],10)
    }
    for(let r of [-1,1])tube(foot,mint,.003,[[r*.042+.005*sign,-.018,.009],[r*.046+.005*sign,-.025,.046],[r*.049+.005*sign,-.031,.066]],14)
    // Neutrale Grundhaltung mit leicht gebeugten Ellbogen.
    let upper='upperarm01'+side,lower='lowerarm01'+side
    let down=v((f?.273:.226)*sign,-1,-.056).normalize(),fore=v((f?.082:.057)*sign,-1,sign>0?.24:.163).normalize()
    let q1=new T.Quaternion().setFromUnitVectors(joints[lower].p.clone().sub(joints[upper].p).normalize(),down)
    bones[upper].quaternion.copy(q1)
    let before=joints['wrist'+side].p.clone().sub(joints[lower].p).normalize().applyQuaternion(q1)
    let q2=new T.Quaternion().setFromUnitVectors(before,fore).multiply(q1)
    bones[lower].quaternion.copy(q1.clone().invert().multiply(q2))
    let wrist='wrist'+side
    let hand=joints['finger3-1'+side].p.clone().sub(joints[wrist].p).normalize().applyQuaternion(q2)
    let q3=new T.Quaternion().setFromUnitVectors(hand,v(-sign*.087,-1,.082).normalize()).multiply(q2)
    bones[wrist].quaternion.copy(q2.clone().invert().multiply(q3))
    const across=joints['finger2-1'+side].p.clone().sub(joints['finger5-1'+side].p).normalize()
    for(let i=2;i<=5;i++)for(let j=1;j<=3;j++){
      bones['finger'+i+'-'+j+side].quaternion.setFromAxisAngle(across,-sign*rad*(j===1?8:j===2?17:12))
    }
    bones[wrist].quaternion.premultiply(new T.Quaternion().setFromAxisAngle(fore,-.27*sign))
 }
 // Beide Füße tragen das Gewicht. Damit sind die Sprunggelenke für
 // jede freie Haltung auf gleicher Höhe und in derselben Frontalebene.
 const root=bones.root
 bones.spine03.rotation.x=.022
 bones.spine01.rotation.x=.006
 bones.neck01.rotation.x=-.024
 bones.head.rotation.x=.017
 scene.updateMatrixWorld(true)
 const lengths=side=>{
   let up='upperleg01'+side,low='lowerleg01'+side,foot='foot'+side
   let a=joints[low].p.clone().sub(joints[up].p),b=joints[foot].p.clone().sub(joints[low].p)
   let h=bones[up].getWorldPosition(v()),sg=side==='.L'?1:-1
   let ankle=v(s*sg*.165,joints[foot].p.y+s*.004,s*.008)
   return {a,b,h,ankle,up,low,foot,sg}
 }
 const leg=lengths('.R')
 let dy=Math.sqrt((leg.a.length()+leg.b.length()-.0018*s)**2-(leg.h.x-leg.ankle.x)**2-(leg.h.z-leg.ankle.z)**2)
 root.position.y+=leg.ankle.y+dy-leg.h.y
 scene.updateMatrixWorld(true)
 for(let side of ['.L','.R']){
    const {a,b,h,ankle,up,low,foot,sg}=lengths(side)
    let d=ankle.clone().sub(h),l=d.length(),e=d.normalize()
    let pole=v(sg*.21,0,1);pole.addScaledVector(e,-e.dot(pole)).normalize()
    let proj=(l*l+a.lengthSq()-b.lengthSq())/(2*l)
    let thigh=e.clone().multiplyScalar(proj).addScaledVector(pole,Math.sqrt(Math.max(0,a.lengthSq()-proj**2)))
    let shin=ankle.clone().sub(h).sub(thigh)
    let q1=new T.Quaternion().setFromUnitVectors(a.normalize(),thigh.normalize())
    let q2=new T.Quaternion().setFromUnitVectors(b.normalize(),shin.normalize())
    bones[up].quaternion.copy(root.quaternion).invert().multiply(q1)
    bones[low].quaternion.copy(q1).invert().multiply(q2)
    bones[foot].quaternion.copy(q2).invert().multiply(new T.Quaternion().setFromAxisAngle(v(0,1,0),sg*.208))
 }
 scene.updateMatrixWorld(true)
 const bounds=new T.Box3().setFromObject(scene,true),height=f?1.69:1.80
 const factorFinal=height/(bounds.max.y-bounds.min.y)
 // Skelett, Inversmatrizen und Netz werden gemeinsam kalibriert.
 bones.root.position.y-=bounds.min.y
 for(let b of Object.values(bones))b.position.multiplyScalar(factorFinal)
 for(let b of [skull,...['.L','.R'].map(side=>bones['foot'+side].children.find(o=>o.isGroup))]){
   b.position.multiplyScalar(factorFinal);b.scale.multiplyScalar(factorFinal)
 }
 g.scale(factorFinal,factorFinal,factorFinal)
 for(let m of skinned.skeleton.boneInverses)m.setPosition(v().setFromMatrixPosition(m).multiplyScalar(factorFinal))
 passform(skinned,f)
 skinned.userData={hoehe_m:height,kleidung:'Sportshirt mit Rundhals und kurzen Ärmeln'}
 await save(scene,id)
}
