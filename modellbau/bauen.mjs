import * as T from 'three'
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import fs from 'node:fs'
globalThis.FileReader=class { async readAsArrayBuffer(blob){ this.result=await blob.arrayBuffer(); this.onloadend() } }
export const v=(...a)=>new T.Vector3(...a),pi=Math.PI,rad=pi/180
const mats=new Map()
export function mat(color,metal=0){
 if(color.isMaterial)return color
 let key=color+'_'+metal
 if(!mats.has(key))mats.set(key,new T.MeshStandardMaterial({color,roughness:.72-metal*.52,metalness:metal}))
 return mats.get(key)
}
export function node(parent,name,x=0,y=0,z=0){
 const o=new T.Group();o.name=name;o.position.set(x,y,z);parent?.add(o);return o
}
export function mesh(parent,g,color,x=0,y=0,z=0){
 let m=new T.Mesh(g,mat(color));m.position.set(x,y,z);parent.add(m);return m
}
export function box(p,c,w,h,d,x,y,z,r=0){
 return mesh(p,r?new RoundedBoxGeometry(w,h,d,1,r):new T.BoxGeometry(w,h,d),c,x,y,z)
}
export function ball(p,c,x,y,z,a,b=a,d=a,n=24){
 return mesh(p,new T.SphereGeometry(1,n,Math.ceil(n*2/3)).scale(a,b,d),c,x,y,z)
}
export function tube(p,c,r,pts,segments=32,closed=false){
 let path=new T.CatmullRomCurve3(pts.map(a=>v(...a)),closed)
 return mesh(p,new T.TubeGeometry(path,segments,r,8,closed),c)
}
export async function save(scene,id,animations=[],nachbearbeiten=null){
 scene.traverse(o=>{
   if(!o.isSkinnedMesh)return
   const {skinIndex,skinWeight}=o.geometry.attributes
   for(let i=0;i<skinWeight.array.length;i++)if(!skinWeight.array[i])skinIndex.array[i]=0
 })
 let buff=await new GLTFExporter().parseAsync(scene,{binary:true,trs:true,onlyVisible:false,animations})
 if(nachbearbeiten)buff=nachbearbeiten(buff)
 fs.writeFileSync('../Ansichten/Modelle/'+id+'.glb',new Uint8Array(buff))
 console.log(id,Math.round(buff.byteLength/1024)+' KiB')
}
