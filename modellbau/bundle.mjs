export {spurLesen} from './spur.mjs'
export {sehnen} from './sehnen.mjs'
export {muskulatur} from './muskelansicht.mjs'
export {skelett,atlasLesen} from './skelett.mjs'
export {posen,grundhaltungen,studien,bewegungen} from './posen.mjs'
export {haltungen} from './haltung.mjs'
export {AnimationMixer,WebGLRenderer,NeutralToneMapping,DirectionalLight,HemisphereLight,AmbientLight,Color,Vector3,Box3,Scene,PerspectiveCamera,Mesh,PlaneGeometry,MeshBasicMaterial,CanvasTexture,EquirectangularReflectionMapping,SRGBColorSpace,PCFShadowMap,VSMShadowMap,ShadowMaterial,MathUtils,Group,Sphere,Matrix4} from 'three'
export {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
export {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js'
export {uebungAufbauen,dateiLesen,flaechenLesen,flaechenEinsetzen} from './uebungsdatei.mjs'
export {OrbitControls} from 'three/addons/controls/OrbitControls.js'

import {positionsdienst} from './positionsdienst.mjs'
if(typeof WorkerGlobalScope!=='undefined'&&self instanceof WorkerGlobalScope)positionsdienst()
