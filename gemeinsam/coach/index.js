// Coach der Plattform Kellersthenic nach Fachkonzept 1.7 (Trainingsalgorithmus/). Läuft unverändert im Browser (App, auch
// ohne Netz) und im Server (POST /api/v1/coach/vorschlag). Keine Abhängigkeit außer den Regeln in belastungsregeln.json.
export { REGELVERSION, FIX_MINUTEN, WECHSEL_MINUTEN, RUECKKEHR_TAGE, VERLAUF_TAGE, entscheide, eingabeAusZeilen, verlaufAusZeilen, zustandAusZeilen, belastungsereignisse, blockMinuten } from './planung.js'
export { REGELN, STD, BOULDER_BEREICHE, tagesentscheidung, zeitbedarf, bestaetigteMenge, erholungPruefbar, ereignisStunden, terminPasst, zwischenTerminen, pruefzeiten, boulderklasse, endgrenze } from './belastung.js'
export { steigerung, stand, vorgabeListe, rueckblick } from './entwicklung.js'
export { zeitzuordnung, muster, wahl, verlaufAehnlich } from './abstaende.js'
export { naechsteVariante, familienOrdnen } from './abwechslung.js'
export { ZIELARTEN, ZUSATZTESTS, zielnutzen, zieleNachRang } from './ziele.js'
export { coachMerkmale, leichtereStufen, BEREICHE, AUFLAGEN, NUR_HINWEIS, GEPRUEFT, STUFEN, klassenBei, sollAusStufe } from './katalog.js'
export { heuteGebouldert, boulderMeldungFolgen, vorlagePruefen } from './aktionen.js'
export { GRUNDTEST, GRUNDTEST_MINUTEN, STATUS as TESTSTATUS, vergleich, seitenunterschied, a2Freigabe, testHinweis, gueltig,
  VORLAUF_SEKUNDEN, GRUENDE as TESTGRUENDE, HILFSMITTEL, EINSCHAETZUNG, ZUSATZKARTEN, ZUSATZCODES, karte, testBereiche, koerperlich, richtung as testRichtung,
  auswertung as testAuswertung, seitenBefund, befinden, fehlendeHilfsmittel, durchgangGestoppt, testDauer, zusatzVorschlag, a2Vorauswahl, a2NachProbe,
  A2_STOPPGRUENDE, a2Klimmzug, a2Eintrag, einstiegOffen, warnzeichenHeute, reihenMerkmale } from './tests.js'
export { lokal, lokalZuZeit, datumPlus, tagesbeginn, zoneGueltig } from './zeit.js'
