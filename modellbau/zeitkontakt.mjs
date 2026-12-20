import {MathUtils,Vector3} from 'three'

// In einem Knochenzwischenraum können zwei Flächen fast gleich nah
// liegen. Jede Aufnahme liefert eine gültige Einzelposition, die Wahl
// der Anlageseite darf aber innerhalb einer Bewegung nicht springen.
// Nur den Korrekturweg der Kontakte koppeln. Die starre Bewegung und
// die aus den Zugwegen folgende Muskelverkürzung bleiben vollständig.
export function zeitkontakt(proben,grund,grenze,stellen){
  const n=proben.length
  const nachbar=(i,j)=>grund[(i+j+n)%n]
  const norm=new Vector3()
  let vor=0,aktiv=0,gesamt=0,quadratisch=0,maximum=0
  for(let i=0;i<n;i++){
    const p=proben[i],a=grund[i]
    for(let j=0;j<a.length;j++)a[j]=p[j]-a[j]
  }
  for(let i=0;i<n;i++){
    const p=proben[i],e=grund[i]
    const b=nachbar(i,-2),c=nachbar(i,-1),f=nachbar(i,1),g=nachbar(i,2)
    const korrektur=(j)=>((b[j]+g[j])+4*(c[j]+f[j])-10*e[j])/16
    let felder
    for(let j=0;j<p.length;j+=3){
      const x=korrektur(j),y=korrektur(j+1),z=korrektur(j+2)
      const l=x*x+y*y+z*z
      vor=Math.max(vor,l)
      gesamt++
      if(l<1e-8)continue
      const w=MathUtils.smoothstep(l,1e-8,1.96e-7)
      let u=w*x,v=w*y,r=w*z
      if(l>1.6e-7){
        felder??=stellen(i)
        // Bei jeder größeren Änderung beide Grenzflächen in der
        // aktuellen Gelenkstellung noch einmal neu abtasten.
        const {fest,aussen}=felder
        for(let k=0;k<2;k++){
          const d=fest.druck(p[j]+u,p[j+1]+v,p[j+2]+r,j<grenze?.00029:.00057,norm)
          if(d){u+=norm.x*d;v+=norm.y*d;r+=norm.z*d}
          const h=aussen.druck(p[j]+u,p[j+1]+v,p[j+2]+r,j<grenze?.00049:.00096,norm)
          if(h){u+=norm.x*h;v+=norm.y*h;r+=norm.z*h}
          if(!d&&!h)break
        }
      }
      // Beim schnellen Wechsel der Auflageseite darf die Zeitglättung
      // eine bereits getrennte Kontaktfläche nicht wieder überfahren.
      // Weg in der Größenordnung der verbleibenden Bindegewebsschicht
      // begrenzen. Die große Gelenkbewegung ist nicht Teil dieser Korrektur.
      const maximal=j<grenze?.00018:.00029
      const faktor=maximal/Math.sqrt(maximal*maximal+u*u+v*v+r*r)
      u*=faktor;v*=faktor;r*=faktor
      const d=u*u+v*v+r*r
      // Wenn die Projektion zur gegenüberliegenden Seite führen
      // würde, bleibt der ursprüngliche Kontakt erhalten.
      if(d>4*l||u*x+v*y+r*z<=0)continue
      p[j]+=u;p[j+1]+=v;p[j+2]+=r
      quadratisch+=d
      maximum=Math.max(maximum,d)
      aktiv++
    }
  }
  return {vor:Math.sqrt(vor),aktiv,gesamt,rms:Math.sqrt(quadratisch/gesamt),maximum:Math.sqrt(maximum)}
}
