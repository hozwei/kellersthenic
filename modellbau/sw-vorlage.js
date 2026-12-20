// Service Worker der App (Vorlage, webfassung.mjs setzt KERN und VERSION ein).
// Der Kern kommt beim Einrichten aus dem HTTP-Cache (force-cache), also ohne
// zweiten Download.
// Seite (index.html): erst das Netz (höchstens 4 s), sonst der Cache.
// Alle anderen Dateien tragen die Prüfsumme im Namen: erst der Cache, sonst
// das Netz mit bis zu drei Wiederholungen, danach bleiben sie im Cache.
// So bleibt Geladenes auf dem Handy und die App läuft auch offline.
//
const KERN='@KERN@'
const VERSION='@VERSION@'
const SEITE='kern-'+VERSION,DATEN='daten-1'

self.addEventListener('install',e=>{
  e.waitUntil(caches.open(SEITE).then(c=>c.addAll(KERN.map(u=>new Request(u,{cache:'force-cache'})))).then(()=>self.skipWaiting()))
})
self.addEventListener('activate',e=>{
  e.waitUntil(caches.keys().then(namen=>Promise.all(namen.filter(n=>n.startsWith('kern-')&&n!==SEITE).map(n=>caches.delete(n)))).then(()=>self.clients.claim()))
})

async function holen(anfrage,versuche=4){
  for(let i=0;;i++){
    try{
      const antwort=await fetch(anfrage)
      if(antwort.ok||i>=versuche-1||![408,429,500,502,503,504].includes(antwort.status))return antwort
    }catch(e){if(i>=versuche-1)throw e}
    await new Promise(a=>setTimeout(a,500*2**i))
  }
}
async function seite(anfrage){
  const cache=await caches.open(SEITE)
  try{
    const antwort=await Promise.race([fetch(anfrage),new Promise((_,f)=>setTimeout(()=>f(Error('langsam')),4000))])
    if(antwort.ok){cache.put('./',antwort.clone());return antwort}
    throw Error('HTTP '+antwort.status)
  }catch(e){
    return (await cache.match('./'))||(await caches.match(anfrage))||Response.error()
  }
}
async function datei(anfrage){
  const treffer=await caches.match(anfrage)
  if(treffer)return treffer
  const antwort=await holen(anfrage)
  if(antwort.ok&&/\.[0-9a-f]{12}\./.test(new URL(anfrage.url).pathname)){
    const kopie=antwort.clone()
    caches.open(DATEN).then(c=>c.put(anfrage,kopie))
  }
  return antwort
}
self.addEventListener('fetch',e=>{
  const anfrage=e.request,url=new URL(anfrage.url)
  if(anfrage.method!=='GET'||url.origin!==location.origin)return
  if(anfrage.mode==='navigate'||url.pathname.endsWith('/index.html'))e.respondWith(seite(anfrage))
  else if(!url.pathname.endsWith('/sw.js'))e.respondWith(datei(anfrage))
})
