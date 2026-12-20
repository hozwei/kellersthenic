import * as T from 'three'
import fs from 'node:fs'
const file=f=>fs.readFileSync('mh/'+f,'utf8')
export function source(sex){
const vertices=[],faces=[],w=[]
let body
for(let line of file('base.obj').split('\n')){
 if(line.startsWith('v ')) vertices.push(new T.Vector3(...line.trim().split(/\s+/).slice(1).map(Number)))
 if(line.startsWith('g '))body=line.trim()==='g body'
 if(body && line.startsWith('f '))faces.push(line.trim().split(/\s+/).slice(1).map(x=>parseInt(x)-1))
}
for(let group of ['african','asian','caucasian','universal']){
 for(let line of file(group+'-'+sex+'-young'+(group==='universal'?'-maxmuscle-averageweight':'')+'.target').trim().split('\n')){
 if(line.startsWith('#'))continue
 let [i,x,y,z]=line.trim().split(/\s+/).map(Number)
 vertices[i].addScaledVector(new T.Vector3(x,y,z),group==='universal'?(sex==='male'?0.78:0.43):1/3)
 }
}
let count=Math.max(...faces.flat())+1
let b=new T.Box3().setFromPoints(vertices.slice(0,count))
for(let v of vertices){v.y-=b.min.y;v.multiplyScalar(.1)}
const rig=JSON.parse(file('default.mhskel')),weights=JSON.parse(file('default_weights.mhw')).weights
function point(ids){return ids.reduce((v,i)=>v.add(vertices[i]),new T.Vector3()).divideScalar(ids.length)}
const joints=Object.fromEntries(Object.entries(rig.bones).map(([name,{head,tail,parent}])=>[name,{p:point(rig.joints[head]),end:point(rig.joints[tail]),parent}]))
for(let [bone,group] of Object.entries(weights))for(let [i,value] of group)(w[i]??=[]).push([bone,value])
return {joints,vertices:vertices.slice(0,count),faces,w:w.slice(0,count)}
}
