// Bündel der App (Webfassung): nur Oberfläche, ohne Innenansicht (Skelett,
// Sehnen, Muskulatur, Gewebespur, Hintergrundprozess). Entscheidung vom // 19.12.2026: „Dann streichen wir alle ebenen bis auf die "normale" für die
// app im model lassen wirs.“ Die Vorschau nutzt weiter bundle.mjs.
export {posen,grundhaltungen,studien} from './posen.mjs'
// Haltungen (Reiter „Körper“) liegen in bundle-koerper.mjs und laden erst
// bei Bedarf. Sie nutzen diese three.js-Klassen aus dem App-Bündel mit.
import {MathUtils,Vector3,Uint8BufferAttribute,Matrix4,Quaternion,Euler,Color,BufferGeometry,Float32BufferAttribute,Mesh,MeshStandardMaterial,DynamicDrawUsage,DoubleSide,NumberKeyframeTrack,Ray,Triangle} from 'three'
export const drei={MathUtils,Vector3,Uint8BufferAttribute,Matrix4,Quaternion,Euler,Color,BufferGeometry,Float32BufferAttribute,Mesh,MeshStandardMaterial,DynamicDrawUsage,DoubleSide,NumberKeyframeTrack,Ray,Triangle}
export {AnimationMixer,WebGLRenderer,NeutralToneMapping,DirectionalLight,HemisphereLight,AmbientLight,Color,Vector3,Box3,Scene,PerspectiveCamera,Mesh,PlaneGeometry,MeshBasicMaterial,CanvasTexture,EquirectangularReflectionMapping,SRGBColorSpace,PCFShadowMap,VSMShadowMap,ShadowMaterial,MathUtils,Group,Sphere,Matrix4} from 'three'
// Geräte kommen in der App kompakt (geraetkompakt.mjs, EXT_meshopt_compression
// ohne Quantisierung); jeder GLTFLoader der App kann sie lesen.
import {GLTFLoader as Lader} from 'three/addons/loaders/GLTFLoader.js'
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js'
export class GLTFLoader extends Lader{constructor(m){super(m);this.setMeshoptDecoder(MeshoptDecoder)}}
export {uebungAufbauen,dateiLesen,hautLesen,hautEinsetzen,latzugKoerperLesen,flaechenLesen,flaechenEinsetzen} from './uebungsdatei.mjs'
export {OrbitControls} from 'three/addons/controls/OrbitControls.js'
