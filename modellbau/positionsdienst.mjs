// Wird nur im Worker gestartet. Die drei Netze im Fenster greifen
// weiterhin auf dieselben Materialpunkte und dieselbe Muskelwahl zu.
// Ins Fenster gelangen nur frisch berechnete Koordinaten, keine Kopie
// des Renderers oder der Suchbäume.
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {haltungen} from './haltung.mjs'
import {atlasLesen,skelett} from './skelett.mjs'
import {muskulatur} from './muskelansicht.mjs'

export function positionsdienst(){
  let szene,form,apparat,muskeln
  self.onmessage=async({data})=>{
    try{
      if(data.figur){
        const {scene}=await new GLTFLoader().parseAsync(data.glb,'')
        szene=scene
        szene.updateMatrixWorld(true)
        const haut=szene.getObjectByName('Koerper')
        form=haltungen(haut,data.figur==='weiblich')
        apparat=skelett(haut,atlasLesen(data.atlas))
        muskeln=muskulatur(haut,atlasLesen(data.fasern),apparat.knochen)
        self.postMessage({bereit:true})
        return
      }
      const {lage}=data
      const [pose,weg,seite]=lage.split('/')
      form.stellen(pose,Number(weg)/20,Number(seite))
      szene.updateMatrixWorld(true)
      muskeln.stellen(apparat.stellen())
      const netze=muskeln.seiten.map(m=>m.geometry.attributes.position.array.slice())
      self.postMessage({lage,netze},netze.map(z=>z.buffer))
    }catch(e){
      self.postMessage({fehler:e.message})
    }
  }
}
