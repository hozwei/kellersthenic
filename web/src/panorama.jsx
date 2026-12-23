// Landschaft unter der Bühne am Rechner: je Bereich eine eigene in seiner Farbe. Sie bekommt nur den Platz, den die linke Spalte übrig lässt,
// und trägt keine Angabe, die nicht auch als Text dasteht. „Heute“ hat seine eigene (seite.jsx, Landschaft).
const ART = {
  // Morgen am breiten Massiv, davor eine Seilbahn
  training: <><circle cx="146" cy="92" r="52" fill="#FFC94A" /><path fill="#8E86DC" d="M0 214L84 150 142 176 236 74 300 128 352 96 452 176 530 132V300H0" /><path fill="#6257BE" d="M0 252L120 184 196 214 300 128 372 176 432 152 530 214V300H0" />
    <path fill="#40379A" d="M0 280L130 232 236 246 352 192 440 228 530 200V300H0" /><path fill="#231C66" d="M0 300L180 270 330 280 530 246V300" />
    <path d="M18 262L300 122" stroke="#F5F6FF" stroke-opacity=".75" stroke-width="2" /><path d="M150 197v13" stroke="#F5F6FF" stroke-width="2" /><rect x="137" y="209" width="26" height="19" rx="5" fill="#FF9F43" /><path fill="#231C66" d="M141 213h7v7h-7zM152 213h7v7h-7z" /></>,
  // Felstürme mit einer gesteckten Route
  uebungen: <><circle cx="118" cy="96" r="46" fill="#FFD79A" /><path fill="#86ABC9" d="M0 220L60 150 92 172 150 60 176 78 206 40 236 110 262 96 300 190 352 118 392 150 430 88 470 128 530 70V300H0" />
    <path fill="#5583A8" d="M0 270L70 196 120 226 196 92 214 104 240 70 262 160 290 148 330 236 400 150 440 186 530 120V300H0" /><path fill="#2F5C86" d="M0 300L90 246 170 262 250 176 300 210 352 256 430 196 530 232V300" /><path fill="#143457" d="M0 300L120 280 250 262 340 284 450 250 530 270V300" />
    <g fill="#FFB347">{[[228, 104], [222, 140], [240, 172], [226, 206], [238, 238]].map(([x, y]) => <circle key={y} cx={x} cy={y} r="5" />)}</g></>,
  // Weg zum Gipfel; der farbige Teil zeigt den Stand
  fortschritt: null,
  // Nacht mit Hütte
  profil: <><g fill="#FAF6FF">{[[60, 40, 2], [150, 16, 1.6], [230, 62, 2.2], [320, 22, 1.6], [478, 30, 2], [110, 96, 1.6], [290, 100, 1.5]].map(([x, y, r]) => <circle key={x} cx={x} cy={y} r={r} />)}</g>
    <path fill="#F4EBC8" d="M398 44a36 36 0 1 0 45 46a32 32 0 0 1-45-46Z" /><path fill="#8F7BC4" d="M0 210L96 140 150 176 238 96 300 160 372 120 440 176 530 128V300H0" /><path fill="#6A54A6" d="M0 250L140 176 214 210 300 142 400 220 530 170V300H0" />
    <path fill="#45338A" d="M0 276L120 226 260 250 400 206 530 236V300H0" /><path fill="#241A5E" d="M0 300L160 262 330 276 530 250V300" /><path fill="#140D3F" d="M344 254l22-18 22 18v22h-44z" /><path fill="#FFE4A3" d="M360 256h12v12h-12z" /></>
}
const PFAD = 'M40 288Q140 262 214 246T338 156T400 132L446 94'
const Gipfel = ({ weg }) => <><circle cx="420" cy="78" r="50" fill="#FFB9A8" /><path fill="#8CC7C2" d="M0 236L120 186 190 200 300 110 356 138 430 60 530 130V300H0" /><path fill="#55A19E" d="M0 266L110 236 200 238 330 142 380 164 448 92 530 150V300H0" />
  <path fill="#2B7579" d="M0 290L150 250 250 252 352 188 420 200 530 150V300H0" /><path fill="#124853" d="M0 300L200 278 330 262 440 236 530 240V300" />
  <path d={PFAD} fill="none" stroke="#E9FFFC" stroke-opacity=".6" stroke-width="3" stroke-dasharray="7 7" />
  {weg > 0 && <path d={PFAD} pathLength="100" fill="none" stroke="#FF8FA3" stroke-width="4.5" stroke-linecap="round" stroke-dasharray={`${(weg * 100).toFixed(1)} 200`} />}
  <path d="M447 94V58l26 9-26 9" fill="#FF8FA3" stroke="#E9FFFC" stroke-width="2.5" stroke-linejoin="round" /></>

/** art: Bereich der Seite; weg: Anteil des Wegs zum Gipfel (nur „Fortschritt“). */
export const Panorama = ({ art, weg = 0 }) => (art in ART ? <svg class="landschaft panorama nur-breit" viewBox="0 0 530 300" preserveAspectRatio="xMidYMax slice" aria-hidden="true" data-panorama={art}>{ART[art] || <Gipfel weg={weg} />}</svg> : null)
