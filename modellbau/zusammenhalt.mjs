// Verformung zwischen benachbarten Materialpunkten begrenzen. Für
// flache Lamellen zählen auch die kurzen Verbindungen quer durch den
// Muskel. Winkel und Dehnung beziehen sich auf die in der Gelenkstellung
// bereits gedrehte und kontrahierte Schicht, nie auf die Weltachsen.
export function zusammenhalt({anzahl,index,teile},daten){
  const graph=[],gelenk=[]
  for(let i=0;i<index.length;i+=3)for(let k=0;k<3;k++){
    const a=index[i+k],b=index[i+(k+1)%3]
    if(a<b)graph.push(a*3,b*3)
  }
  for(const {id,von,bis} of teile){
    const punkte=daten[id].punkte
    const radius=6
    const feld=new Map()
    for(let i=von;i<bis;i++){
      const p=punkte[i-von]
      const x=Math.floor(p.x/radius),y=Math.floor(p.y/radius),z=Math.floor(p.z/radius)
      const key=x+256*y+65536*z
      for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)for(let c=-1;c<=1;c++){
        const l=feld.get(key+a+b*256+c*65536)
        if(!l)continue
        for(const j of l){
          const d=p.distanceToSquared(punkte[j-von])
          if(d<radius*radius)gelenk.push(i*3,j*3)
        }
      }
      let l=feld.get(key)
      if(!l)feld.set(key,l=[])
      l.push(i)
    }
  }
  const paare=Uint32Array.from([...graph,...gelenk]),nf=graph.length
  const roh=new Float32Array(anzahl*3)
  function halten(x,runden=1,fest=.5){
    for(let s=0;s<runden;s++){
      for(let j=0;j<paare.length;j+=2){
        const a=paare[j],b=paare[j+1]
        const u=roh[b]-roh[a],v=roh[b+1]-roh[a+1],w=roh[b+2]-roh[a+2]
        const r=x[b]-x[a]-u,t=x[b+1]-x[a+1]-v,l=x[b+2]-x[a+2]-w
        const norm=u*u+v*v+w*w,e=r*r+t*t+l*l
        const limit=norm*(j<nf?.133:.113)
        if(e<=limit)continue
        const faktor=fest*(1-Math.sqrt(limit/e))
        const dx=r*faktor,dy=t*faktor,dz=l*faktor
        x[a]+=dx;x[a+1]+=dy;x[a+2]+=dz
        x[b]-=dx;x[b+1]-=dy;x[b+2]-=dz
      }
    }
  }
  halten.bindung=x=>roh.set(x)
  return halten
}
