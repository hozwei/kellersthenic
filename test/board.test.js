// Zeichnung des Drehboards: Jeder Griff hat seinen Platz, die Zuordnung der Übungen passt zum Katalog, Hände und Tipps landen richtig.
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { GRIFFE } from '../gemeinsam/einheiten.js'
import { PLAETZE, UEBUNG_BOARD, boardAus, griffBei, haendeAm } from '../gemeinsam/board.js'

const KATALOG = new URL('../katalog/Katalog.json', import.meta.url)

test('Jeder wählbare Griff ist gezeichnet und keiner zu viel; alles liegt auf dem Board', () => {
  for (const [seite, griffe] of Object.entries(GRIFFE)) {
    assert.deepEqual([...new Set(PLAETZE[seite].map(p => p.griff))].sort(), [...griffe].sort(), 'Seite ' + seite)
    for (const { griff, kasten: [x1, y1, x2, y2] } of PLAETZE[seite]) assert.ok(x1 >= -330 && x2 <= 330 && y1 >= -113 && y2 <= 113 && x1 < x2 && y1 < y2, griff)
  }
  for (const [id, b] of Object.entries(UEBUNG_BOARD)) for (const g of b.griffe) assert.ok(GRIFFE[b.seite].includes(g), id + ' ' + g)
})

test('Die Übungen am Board stimmen mit dem Katalog überein', { skip: !existsSync(KATALOG) }, () => {
  const merkmal = { wg_rund: /Wood Grips/, wg_schraeg: /Wood Grips/, wg_breit: /tieferer Griff/, bm_leiste_32: /Leistenpaar.*32 mm/, bm_sloper_20: /Sloperpaar.*20°/, bm_pocket3_38: /Dreifinger-Pockets.*38/, bm_pocket3_19: /19 mm/, bm_mitte_51: /Mittelleiste.*51 mm/,
    lb_l_35: /L (· )?35/, lb_m_27: /M (· )?27/, lb_s_19: /S (· )?19/, t10_pocket2: /2-Finger-Pocket/, t10_mono: /Mono/, wg_hochkant: /hochkant/ }
  const am = JSON.parse(readFileSync(KATALOG, 'utf8')).filter(u => u.umgebung?.drehboard)
  assert.deepEqual(am.map(u => u.id).sort(), Object.keys(UEBUNG_BOARD).sort())
  for (const u of am) {
    const b = UEBUNG_BOARD[u.id], k = u.umgebung.drehboard
    assert.equal(Number(String(k.seite)[0]), b.seite, u.id)
    for (const g of b.griffe) assert.match(k.griffelement, merkmal[g], u.id + ' ' + g)
    assert.equal(/^(Eine Hand|Lasthand an der Mittelleiste)/.test(k.kontakt), (b.haende ?? 2) < 2, u.id + ' ' + k.kontakt)
    assert.equal(/Dreifinger|Drag/.test(k.griff) && !/Pocket/.test(k.griff), b.finger === 3, u.id)
  }
})

test('Der geplante Griff geht vor dem Katalog; ohne Board gibt es keine Zeichnung', () => {
  assert.equal(boardAus(null, {}), null)
  assert.equal(boardAus('UEB-000001', { saetze: 3 }), null)
  assert.deepEqual(boardAus('UEB-001053-A1', { saetze: 3 })?.griffe, ['bm_leiste_32'])
  assert.deepEqual(boardAus(null, { board_seite: 4, griff: 'lb_m_27' }), { seite: 4, griffe: ['lb_m_27'] })
  assert.deepEqual(boardAus(null, { board_seite: 2 }), { seite: 2, griffe: [] })
  assert.deepEqual(boardAus('UEB-001061', { board_seite: 4, griff: 'lb_s_19' })?.griffe, ['lb_s_19'])
  assert.deepEqual(boardAus('UEB-001057', { board_seite: 1 })?.haende, 1, 'dieselbe Seite: Angaben des Katalogs bleiben')
  assert.deepEqual(boardAus('UEB-001053', { board_seite: 4, griff: 'lb_l_35' }), { seite: 4, griffe: ['lb_l_35'] }, 'anderer Griff geplant')
  assert.equal(boardAus(null, { board_seite: 9 }), null)
})

test('Hände: Paar mit beiden, einzelner Griff mit einer, je Seite nur die, die dran ist', () => {
  const wie = (b, nur) => haendeAm(b, nur).map(h => h.hand + h.finger + '@' + h.x).join(' ')
  assert.equal(wie({ seite: 1, griffe: ['bm_leiste_32'] }), 'links4@-241 rechts4@241')
  assert.equal(wie({ seite: 1, griffe: ['bm_leiste_32'] }, 'rechts'), 'rechts4@241')
  assert.equal(wie({ seite: 1, griffe: ['bm_mono'] }), 'links1@-180 rechts1@180')
  assert.equal(wie({ seite: 1, griffe: ['bm_pocket2'] }), 'links2@-78 rechts2@78')
  assert.equal(wie({ seite: 1, griffe: ['bm_mitte_51'], haende: 1 }), 'rechts4@0')
  assert.equal(wie({ seite: 1, griffe: ['bm_mitte_51'], haende: 1 }, 'links'), 'links4@0')
  assert.equal(wie({ seite: 4, griffe: ['lb_l_35'], haende: 1 }), 'rechts4@110')
  assert.equal(wie(UEBUNG_BOARD['UEB-001056']), 'links3@-41 rechts3@41')
  assert.equal(wie(UEBUNG_BOARD['UEB-001052']), 'links4@-205 rechts4@-62')
  assert.equal(wie(UEBUNG_BOARD['UEB-001069']), '')
  assert.equal(wie({ seite: 2, griffe: [] }), '')
})

test('Ein Tipp trifft den nächsten Griff, weit daneben keinen', () => {
  assert.equal(griffBei(1, 241, 4), 'bm_leiste_32')
  assert.equal(griffBei(1, 241, 28), 'bm_leiste_13')
  assert.equal(griffBei(1, 0, -95), 'bm_sloper_20')
  assert.equal(griffBei(2, 200, 0), 't10_pocket2')
  assert.equal(griffBei(4, 320, 0), null)
})
