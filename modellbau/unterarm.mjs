import {MathUtils} from 'three'

// Gemeinsames Profil von der Ellenbeuge bis in den Handballen.
// Werte in Millimetern für das größere Referenznetz. Die letzte Spalte
// jedes Paares ist die lokale Steigung je relativer Unterarmlänge.
// Die Hermite-Polynome haben an jedem Übergang dieselbe Tangente.
const profil=[
  [0,36,16,34,10],
  [.145,39.6,32,37.9,27],
  [.298,42.7,0,40.5,0],
  [.41,41.7,-19,39.7,-16],
  [.59,36.4,-32,33.2,-43],
  [.80,30.1,-19,24.8,-30],
  [.935,28.25,-3,21.2,-14],
  [.97,28.2,0,20.78,-10],
  [1,28.36,10,20.56,-6],
  [1.046,29.3,36,20.05,-14],
  [1.12,34.8,98,18.48,-18],
  [1.21,40.6,13,17.90,-2]
]
export function querschnitt(u,k){
  u=MathUtils.clamp(u,0,1.21)
  let i=1
  while(u>profil[i][0])i++
  const a=profil[i-1],b=profil[i],l=b[0]-a[0],t=(u-a[0])/l,f=t*t*(3-2*t)
  const wert=j=>.001*k*((1-f)*a[j]+f*b[j]+t*(t-1)*l*((t-1)*a[j+1]+t*b[j+1]))
  // Zum Übergang von den Muskelbäuchen zu den Sehnen wird
  // die Ellipse zunächst etwas runder. Der Flächeninhalt bleibt gleich.
  const form=1-.035*MathUtils.smoothstep(u,.42,.71)*(1-MathUtils.smoothstep(u,.71,.972))
  return [wert(1)*form,wert(3)/form]
}

// Die radiale Seite folgt dem Daumen. Beim Drehen der Hand läuft die
// Abflachung am Handgelenk kontinuierlich in den runden Muskelbauch aus.
export function schaft(radius,achsenrichtung,u,k){
  const [a,b]=querschnitt(u,k)
  const x=radius.dot(achsenrichtung)
  return 1/Math.sqrt(x*x/(a*a)+Math.max(0,1-x*x)/(b*b))
}
