// Lokaler Formabgleich in überlappenden Gewebevolumina. Bei starker
// Gelenkbeuge können sich die Skelettgewichte auf den beiden Seiten
// eines flachen Muskelstücks umkehren. Die beste lokale Drehung führt
// alle Punkte einschließlich der Rückseite im selben Drehsinn mit.
// Aus der Kreuzkovarianz wird eine echte Drehung (det R = +1) bestimmt.
// Horn-Matrix, symmetrisches Jacobi-Verfahren. Ränge nahe zwei sind bei
// dünnen Muskelschichten häufig. Die Spiegelung gehört zur Vorlage,
// nicht zur lokal erlaubten Verformung.
export function drehung(){
  const m=new Float64Array(16),q=new Float64Array(16),r=new Float64Array(9)
  return function rotation(a,b,c,d,e,f,g,h,i){
    m[0]=a-e-i;m[5]=e-a-i;m[10]=i-a-e;m[15]=a+e+i
    m[1]=m[4]=b+d;m[2]=m[8]=c+g;m[3]=m[12]=h-f
    m[6]=m[9]=f+h;m[7]=m[13]=c-g;m[11]=m[14]=d-b
    q.fill(0);q[0]=q[5]=q[10]=q[15]=1
    const eps=(Math.abs(a)+Math.abs(b)+Math.abs(c)+Math.abs(d)+Math.abs(e)+
      Math.abs(f)+Math.abs(g)+Math.abs(h)+Math.abs(i))*1e-10
    for(let s=0;s<6;s++){
      let schritt=false
      for(let j=0;j<3;j++)for(let k=j+1;k<4;k++){
        const w=m[4*j+k]
        if(Math.abs(w)<=eps)continue
        const l=(m[5*k]-m[5*j])/(2*w)
        const t=(l>=0?1:-1)/(Math.abs(l)+Math.sqrt(1+l*l))
        const x=1/Math.sqrt(1+t*t),y=t*x
        m[4*j+k]=m[4*k+j]=0
        m[5*j]-=t*w;m[5*k]+=t*w
        for(let l=0;l<16;l+=4){
          if(l!==j*4&&l!==k*4){
            const u=m[l+j],v=m[l+k]
            m[l+j]=m[4*j+l/4]=x*u-y*v
            m[l+k]=m[4*k+l/4]=y*u+x*v
          }
          const u=q[l+j],v=q[l+k]
          q[l+j]=x*u-y*v;q[l+k]=y*u+x*v
        }
        schritt=true
      }
      if(!schritt)break
    }
    let j=0
    for(let k=1;k<4;k++)if(m[5*k]>m[5*j])j=k
    const x=q[j],y=q[j+4],z=q[j+8],w=q[j+12]
    r[0]=1-2*(y*y+z*z);r[1]=2*(x*y-z*w);r[2]=2*(x*z+y*w)
    r[3]=2*(x*y+z*w);r[4]=1-2*(x*x+z*z);r[5]=2*(y*z-x*w)
    r[6]=2*(x*z-y*w);r[7]=2*(y*z+x*w);r[8]=1-2*(x*x+y*y)
    return r
  }
}

export function verband({teile,anzahl},daten){
  const blenden=new Float32Array(anzahl)
  const felder=[]
  for(const {id,gebiet,von,bis} of teile){
    const raster=(gebiet==='hand'||gebiet==='fuss')?7:gebiet==='unterarm'||gebiet==='hals'?10:15
    const p=daten[id].punkte,feld=new Map()
    for(let i=0;i<bis-von;i++){
      const u=p[i],x=u.x/raster,y=u.y/raster,z=u.z/raster
      for(let a=Math.ceil(x-1.6);a<=x+1.6;a++)for(let b=Math.ceil(y-1.6);b<=y+1.6;b++)
        for(let c=Math.ceil(z-1.6);c<=z+1.6;c++){
          const d=1-((x-a)**2+(y-b)**2+(z-c)**2)/2.56
          if(d<=.01)continue
          const k=a+256*b+65536*c
          let gruppe=feld.get(k)
          if(!gruppe)feld.set(k,gruppe=[])
          gruppe.push(i,d*d*d)
        }
    }
    for(const gruppe of feld.values()){
      if(gruppe.length<8)continue
      let x=0,y=0,z=0,w=0
      for(let j=0;j<gruppe.length;j+=2){
        const u=p[gruppe[j]],k=gruppe[j+1]
        x+=k*u.x;y+=k*u.y;z+=k*u.z;w+=k
      }
      x/=w;y/=w;z/=w
      const teil=new Float32Array(gruppe.length/2*5)
      let norm=0
      for(let j=0,k=0;j<gruppe.length;j+=2,k+=5){
        const i=gruppe[j],u=p[i],f=gruppe[j+1]
        teil[k]=3*(von+i);teil[k+1]=f
        const a=teil[k+2]=.001*(u.x-x)
        const b=teil[k+3]=.001*(u.y-y)
        const c=teil[k+4]=.001*(u.z-z)
        norm+=f*(a*a+b*b+c*c)
      }
      if(norm<1e-7)continue
      for(let j=0;j<gruppe.length;j+=2)blenden[von+gruppe[j]]+=gruppe[j+1]
      felder.push({teil,w:1/w,norm:1/norm})
    }
  }
  const ziel=new Float32Array(3*anzahl)
  const rotation=drehung()
  return function formen(p,s,stufe=1){
    ziel.fill(0)
    for(const {teil,w,norm} of felder){
      let x=0,y=0,z=0,a=0,b=0,c=0,d=0,e=0,f=0,g=0,h=0,i=0
      const o=teil[0],ox=p[o],oy=p[o+1],oz=p[o+2]
      for(let k=0;k<teil.length;k+=5){
        const j=teil[k],l=teil[k+1]
        const u=(p[j]-ox)*l,v=(p[j+1]-oy)*l,r=(p[j+2]-oz)*l
        const A=teil[k+2]*s,B=teil[k+3],C=teil[k+4]
        x+=u;y+=v;z+=r
        a+=u*A;b+=u*B;c+=u*C;d+=v*A;e+=v*B;f+=v*C;g+=r*A;h+=r*B;i+=r*C
      }
      x=x*w+ox;y=y*w+oy;z=z*w+oz
      const r=rotation(a,b,c,d,e,f,g,h,i)
      const l=Math.max(.76,Math.min(1.19,
        norm*(r[0]*a+r[1]*b+r[2]*c+r[3]*d+r[4]*e+r[5]*f+r[6]*g+r[7]*h+r[8]*i)))
      for(let k=0;k<teil.length;k+=5){
        const j=teil[k],w=teil[k+1]
        const u=teil[k+2]*s,v=teil[k+3],t=teil[k+4]
        ziel[j]+=w*(x-p[j]+l*(r[0]*u+r[1]*v+r[2]*t))
        ziel[j+1]+=w*(y-p[j+1]+l*(r[3]*u+r[4]*v+r[5]*t))
        ziel[j+2]+=w*(z-p[j+2]+l*(r[6]*u+r[7]*v+r[8]*t))
      }
    }
    for(let i=0,j=0;i<p.length;i+=3,j++){
      if(blenden[j]===0)continue
      const f=stufe/blenden[j]
      p[i]+=f*ziel[i];p[i+1]+=f*ziel[i+1];p[i+2]+=f*ziel[i+2]
    }
  }
}
