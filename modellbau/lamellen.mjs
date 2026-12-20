// Die Ober- und Unterseite dünner Muskelplatten dürfen ihre Reihenfolge
// unter Druck nicht tauschen. Aus den benachbarten Punkten jeder Vorlage
// entstehen kurze Tetraeder über die Wanddicke. Das Vorzeichen wird aus
// dem unverformten Atlas übernommen. An der gespiegelten Seite kehrt es
// sich um. Die Volumenregel begrenzt nur die Kompression. Die Faszien
// können entlang der Nachbarfläche gleiten.
export function lamellen({teile,index},daten){
  const liste=[]
  for(const {id,von,bis,erster,ende} of teile){
    const p=daten[id].punkte
    const l=7,feld=new Map()
    const feldnr=({x,y,z})=>Math.floor(x/l)+256*Math.floor(y/l)+65536*Math.floor(z/l)
    for(let i=von;i<bis;i++){
      const key=feldnr(p[i-von])
      let ids=feld.get(key)
      if(!ids)feld.set(key,ids=[])
      ids.push(i)
    }
    const verknuepfen=(a,b,c,h,faktor)=>{
      if(faktor<0)[b,c]=[c,b]
      liste.push(3*a,3*b,3*c,3*h,Math.abs(faktor)*1e-9)
    }
    // Die Projektion eines einzelnen Punktes erfasst keine Kreuzung
    // zweier schräger Kanten. Für diese Fälle halten wir zusätzlich
    // die Seite der im Referenzzustand eng benachbarten Kanten fest.
    const kanten=new Map()
    for(let i=erster;i<ende;i+=3)for(let k=0;k<3;k++){
      const a=index[i+k],b=index[i+(k+1)%3]
      if(a>b)continue
      const o=p[a-von],u=p[b-von]
      const ex=u.x-o.x,ey=u.y-o.y,ez=u.z-o.z
      const ee=ex*ex+ey*ey+ez*ez
      const key=feldnr({x:o.x+ex*.5,y:o.y+ey*.5,z:o.z+ez*.5})
      for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)for(let dz=-1;dz<=1;dz++){
        const ids=kanten.get(key+dx+256*dy+65536*dz)
        if(!ids)continue
        for(let l=0;l<ids.length;l+=2){
          const c=ids[l],h=ids[l+1]
          if(c===a||c===b||h===a||h===b)continue
          const v=p[c-von],w=p[h-von]
          const fx=w.x-v.x,fy=w.y-v.y,fz=w.z-v.z
          const gx=v.x-o.x,gy=v.y-o.y,gz=v.z-o.z
          const ff=fx*fx+fy*fy+fz*fz,ef=ex*fx+ey*fy+ez*fz
          const ge=gx*ex+gy*ey+gz*ez,gf=gx*fx+gy*fy+gz*fz
          const norm=ee*ff-ef*ef
          if(norm<ee*ff*.025)continue
          const t=ge*ff-gf*ef,q=ge*ef-gf*ee
          if(t<0||t>norm||q<0||q>norm)continue
          const s=(ey*fz-ez*fy)*gx+(ez*fx-ex*fz)*gy+(ex*fy-ey*fx)*gz
          if(s*s>norm*18||s*s<norm*.0009)continue
          verknuepfen(a,b,h,c,s)
        }
      }
      let ids=kanten.get(key)
      if(!ids)kanten.set(key,ids=[])
      ids.push(a,b)
    }
    for(let i=erster;i<ende;i+=3){
      const a=index[i],b=index[i+1],c=index[i+2]
      const o=p[a-von],u=p[b-von],w=p[c-von]
      const ex=u.x-o.x,ey=u.y-o.y,ez=u.z-o.z
      const fx=w.x-o.x,fy=w.y-o.y,fz=w.z-o.z
      const nx=ey*fz-ez*fy,ny=ez*fx-ex*fz,nz=ex*fy-ey*fx
      const ee=ex*ex+ey*ey+ez*ez,ff=fx*fx+fy*fy+fz*fz,ef=ex*fx+ey*fy+ez*fz
      const n2=nx*nx+ny*ny+nz*nz
      const k=feldnr({x:o.x+(ex+fx)/3,y:o.y+(ey+fy)/3,z:o.z+(ez+fz)/3})
      for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)for(let dz=-1;dz<=1;dz++){
        const ids=feld.get(k+dx+256*dy+65536*dz)
        if(!ids)continue
        for(const h of ids){
          if(h===a||h===b||h===c)continue
          const v=p[h-von],gx=v.x-o.x,gy=v.y-o.y,gz=v.z-o.z
          const s=gx*nx+gy*ny+gz*nz
          if(s*s>n2*27||s*s<n2*.001)continue
          const ge=gx*ex+gy*ey+gz*ez,gf=gx*fx+gy*fy+gz*fz
          const t=ge*ff-gf*ef,q=gf*ee-ge*ef
          if(t<-.13*n2||q<-.13*n2||t+q>1.13*n2)continue
          verknuepfen(a,b,c,h,s)
        }
      }
    }
  }
  const paare=Float32Array.from(liste)
  return function sichern(x,s,n=1,minimum=.22){
    for(let r=0;r<n;r++){
      for(let i=0;i<paare.length;i+=5){
        const a=paare[i],b=paare[i+1],c=paare[i+2],h=paare[i+3]
        const ex=x[b]-x[a],ey=x[b+1]-x[a+1],ez=x[b+2]-x[a+2]
        const fx=x[c]-x[a],fy=x[c+1]-x[a+1],fz=x[c+2]-x[a+2]
        const gx=x[h]-x[a],gy=x[h+1]-x[a+1],gz=x[h+2]-x[a+2]
        const nx=ey*fz-ez*fy,ny=ez*fx-ex*fz,nz=ex*fy-ey*fx
        const rest=minimum*paare[i+4]-s*(nx*gx+ny*gy+nz*gz)
        if(rest<=0)continue
        const bx=fy*gz-fz*gy,by=fz*gx-fx*gz,bz=fx*gy-fy*gx
        const cx=gy*ez-gz*ey,cy=gz*ex-gx*ez,cz=gx*ey-gy*ex
        const ax=nx+bx+cx,ay=ny+by+cy,az=nz+bz+cz
        const d=nx*nx+ny*ny+nz*nz+ax*ax+ay*ay+az*az+bx*bx+by*by+bz*bz+cx*cx+cy*cy+cz*cz
        const f=s*Math.min(rest/(d+2e-17),.0014/Math.sqrt(d+2e-17))
        x[a]-=ax*f;x[a+1]-=ay*f;x[a+2]-=az*f
        x[b]+=bx*f;x[b+1]+=by*f;x[b+2]+=bz*f
        x[c]+=cx*f;x[c+1]+=cy*f;x[c+2]+=cz*f
        x[h]+=nx*f;x[h+1]+=ny*f;x[h+2]+=nz*f
      }
    }
  }
}
