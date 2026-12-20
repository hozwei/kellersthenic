// Nur für den Neubau der Figuren. Die Vorschau arbeitet vollständig offline.
import fs from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {basename} from 'node:path'
const basis='https://raw.githubusercontent.com/makehumancommunity/makehuman/a8bc2d54ff0ac92e78ff71431b1023eda42bf482/makehuman/data/'
const quellen = {
  "3dobjs/base.obj": "8e761e6624b8f54536409135d1636da63b32486a90d4897f84e121d144f6fb4c",
  "rigs/default.mhskel": "99f179bce0aa850b45d4191a1d0d234c5851f881c057439470ded3bddf729a24",
  "rigs/default_weights.mhw": "0f3641d651ae3d00ad6b4ccee43142edb109d3bd909d27d9e4139ef1beed8625",
  "targets/macrodetails/african-female-young.target": "92d61eeb3c164b421fd5a7c3537ee45e7e1a51de4d49bf312e19c3df2be1d8fc",
  "targets/macrodetails/african-male-young.target": "894abc1fbb3d28543a51fef16f89d5d4bdf9aa2e1534413339811a3d47818b7d",
  "targets/macrodetails/asian-female-young.target": "095fe79694fa19e1fe98d93009ec116199bd524e081c640351a10eccf2cca1eb",
  "targets/macrodetails/asian-male-young.target": "ed2e8c191cb6b87b4a2d97c80486acb2604fa549316c7aa2a738a5d5a14334dc",
  "targets/macrodetails/caucasian-female-young.target": "118379f6e8ba9266247fdb8788a20e1df40a239f97ced0b9905bcbcc74f6e820",
  "targets/macrodetails/caucasian-male-young.target": "70e228ba7164737dae664454394536fc5935fa48d333c1a97d77e2dc6eacc5f5",
  "targets/macrodetails/universal-female-young-maxmuscle-averageweight.target": "2e56b09b44a8497b927585447fdaac5ea7293521d1f3a3df1059495873c53f4e",
  "targets/macrodetails/universal-male-young-maxmuscle-averageweight.target": "c171ff9cc95e96273beb3e3b1969a01988c2d4982ebc6fe04bf81cf72ee3b295"
}
const sha=daten=>createHash('sha256').update(daten).digest('hex')
await fs.mkdir('mh',{recursive:true})
for(const [pfad,hash] of Object.entries(quellen)){
  const ziel='mh/'+basename(pfad)
  let vorher=await fs.readFile(ziel).catch(e=>{if(e.code!=='ENOENT')throw e})
  if(vorher && sha(vorher)===hash)continue
  if(vorher)throw Error('Abweichende lokale Datei bleibt unverändert · '+ziel)
  const antwort=await fetch(basis+pfad)
  if(!antwort.ok)throw Error(pfad+' · HTTP '+antwort.status)
  const daten=Buffer.from(await antwort.arrayBuffer())
  if(sha(daten)!==hash)throw Error('Prüfsumme stimmt nicht · '+pfad)
  await fs.writeFile(ziel,daten,{flag:'wx'})
}
