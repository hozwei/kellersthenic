import {BoxGeometry,Mesh,MeshStandardMaterial} from 'three'

// Koordinaten in Metern. Die Richtung weist von der Figur in die Wand.
// Die Vorderkante eines aufgelegten Tuchs ist die wirksame Kontaktfläche.
const zustand=new WeakMap()
export function wandSetzen(haut,wand,druck){
  if(wand)zustand.set(haut,{...wand,druck})
  else zustand.delete(haut)
}
export const wandLesen=haut=>zustand.get(haut)
export function wandBauen({achse,richtung,ort,tuch}){
  const quer=achse==='x'?'z':'x'
  const box=(name,b,h,t,f)=>{
    const g=new BoxGeometry(achse==='x'?t:b,h,achse==='z'?t:b)
    const m=new Mesh(g,new MeshStandardMaterial({color:f,roughness:.94}))
    m.name=name
    return m
  }
  const wand=box('Wand',2.4,2.6,.08,0xb6cbd2)
  wand.userData.wand={achse,richtung,ort,...(tuch?{tuch}:{})}
  wand.position.y=1.30
  wand.position[achse]=ort+richtung*(.04+(tuch?.dicke||0))
  if(tuch){
    const t=box('Handtuch',tuch.breite,tuch.hoehe,tuch.dicke,0x467c8d)
    t.position[quer]=tuch.mitte
    t.position.y=tuch.y-1.30
    t.position[achse]=-richtung*(.04+tuch.dicke/2)
    wand.add(t)
  }
  wand.updateMatrixWorld(true)
  return wand
}
