# Administration

[Übersicht](../../README.md) · [Installation](installation.md) · [Betrieb](betrieb.md) · Administration · [Handbuch](handbuch.md) · [Schnittstelle](schnittstelle.md) · [Entwickeln](entwickeln.md)

Admins finden ihre Bereiche in der App unter **Mehr** im Abschnitt **Verwaltung**: Eingereichte Übungen, Gerätebestand, Katalog, Benutzer, Verbindungen, Sicherungen. Die Seite **Lizenzen und Nennungen** steht dort für alle Personen; sie kommt mit dem Image und braucht keine Pflege.

## Rollen

- Es gibt zwei Rollen: **Admin** und **Benutzer**. Admins verwalten die Installation und sehen Profil, Fortschritt und Trainingsdaten aller Personen. Das steht für jede Person sichtbar im Profil; jeder Blick eines Admins in fremde Daten und jeder fremde Export steht im Protokoll.
- Jeder Admin kann Benutzer zu Admins ernennen und Admins wieder zu Benutzern machen. Der **erste Admin** (aus `KS_ADMIN_NAME`) kann nie herabgestuft, abgeschaltet oder gelöscht werden; das sichert die Datenbank selbst ab. So gibt es immer mindestens einen Admin.
- Admin-Rechte vergibt man nur in Kellersthenic, nie über eine Gruppe beim OpenID-Connect-Anbieter.

## Benutzer

Es gibt kein Registrierungsformular. Konten entstehen auf zwei Wegen:

1. **Lokal:** Unter **Benutzer** → „Neuer Benutzer“ Name, Anzeigename und optional E-Mail eintragen. Die App zeigt ein **Einmalpasswort**; gib es der Person auf sicherem Weg. Beim ersten Anmelden legt sie ein eigenes Passwort fest (mindestens 10 Zeichen, kein häufiges Passwort).
2. **Über Nextcloud oder einen anderen OpenID-Connect-Anbieter:** Wer in der festgelegten Gruppe ist, bekommt beim ersten Anmelden automatisch ein Konto mit der Rolle Benutzer ([Anleitung](oidc-nextcloud.md)). Wer die Gruppe verlässt, kommt nicht mehr hinein; das Konto bleibt, bis ein Admin es löscht. Ein vorhandenes lokales Konto wird nie automatisch mit einem OIDC-Konto verknüpft.

Ein Tipp auf ein Konto zeigt: **Zum Admin** oder **Zum Benutzer**, **Deaktivieren** (die Person kommt nicht mehr hinein, ihre Daten bleiben), **Neues Passwort** (ein Einmalpasswort, nur lokale Konten) und **Löschen** (mit allen Daten der Person; ihre für alle freigegebenen Übungen bleiben und gehören danach dem Admin, der das Konto löscht). Unter **Profil und Training ansehen** sehen Admins Profil und letzte Einheiten.

**Anmeldung und Sperren:** Nach fünf falschen Passwörtern für denselben Namen sperrt die App die Anmeldung für diesen Namen eine Weile (1, 5, dann 15 Minuten); zusätzlich gilt eine Grenze je Adresse. Browser, in denen sich die Person schon einmal angemeldet hat, sind davon ausgenommen (Gerätekennung): Wer den Namen von außen sperrt, sperrt nicht die bekannten Geräte. Eine Sitzung gilt 30 Tage ab der letzten Nutzung, höchstens 90 Tage (über OIDC höchstens `KS_OIDC_SITZUNG_TAGE`). Ändert jemand sein Passwort oder seine Rolle, enden seine anderen Sitzungen. **Überall abmelden** beendet alle Sitzungen einer Person sofort, z. B. bei einem verlorenen Handy. Einmalpasswörter gelten 72 Stunden. Einzelheiten: [Sicherheit im Betrieb](sicherheit.md).

**Zweiter Faktor:** Jedes Konto mit Passwort richtet bei der ersten Anmeldung einen zweiten Faktor ein (Authenticator-App); fehlt er noch, steht beim Konto „ohne zweiten Faktor“. Hat jemand Handy und Wiederherstellungscodes verloren, setzt **Zweiten Faktor zurücksetzen** ihn zurück. Vorher sicherstellen, dass die Person selbst fragt (persönlich oder am Telefon, nicht nur per Mail): Wer zurücksetzt, öffnet das Konto für jeden, der das Passwort kennt. Die Person wird überall abgemeldet und richtet den zweiten Faktor bei der nächsten Anmeldung neu ein. **Neues Passwort** lässt den zweiten Faktor stehen. Den ersten Admin und sich selbst setzt man hier nicht zurück: für den ersten Admin `kellersthenic totp-zuruecksetzen <name>` im Container, für sich selbst **Mehr → Konto → Zweiter Faktor → Neu einrichten**.

**Passwort des ersten Admins vergessen:** `docker compose exec kellersthenic kellersthenic admin-passwort <name>` ([Betrieb](betrieb.md#befehle-im-container)).

## Gerätebestand

Jede Person wählt aus dem Bestand, womit sie trainiert; Übungen und Vorschläge zeigen nur, was mit ihrer Auswahl am gewählten Ort geht.

**Von Anfang an vollständig:** Beim ersten Start legt die App die Orte „Zuhause“ (drinnen) und „Im Freien“ (draußen) mit allen Geräten an, zu denen der Katalog Übungen hat. Ausgewählt ist nichts. Installationen, die von einer Version vor 0.11.4 kommen, behalten ihre Orte und Geräte; dort trägt die App beim ersten Start mit der neuen Version einmal die Geräte nach, die an einem Ort noch fehlen. Was du danach löschst, bleibt gelöscht; **Fehlende Geräte ergänzen** holt es zurück. Ein Tipp auf ein Gerät öffnet seine Angaben, dazu **Sperren** und **Löschen**.

1. **Orte anlegen:** z. B. „Keller“ (drinnen) und „Garten“ (draußen), auf Wunsch gleich mit allen Geräten zur Auswahl. Ein Ort kann den Ortsstatus des Katalogs übernehmen (`Keller` oder `Garten`); dann gelten die Angaben des Katalogs, ob eine Übung dort grundsätzlich möglich ist. „Gerät fehlt“ aus dem Katalog gilt nicht für Geräte, die im Bestand des Orts stehen.
2. **Geräte eintragen oder ergänzen:** Art des Geräts (z. B. Kurzhanteln, Kraftstation, Sprossenwand, Turnringe, Hangboard, Widerstandsbänder), Name, Hersteller, Modell, Link zum Produkt (nur `https://`) und Beschreibung. Hersteller, Modell und Link sehen alle; so kann sich jemand dasselbe Gerät besorgen.
3. **Funktionen:** Ein Gerät hat eine oder mehrere Funktionen, z. B. hat eine Kraftstation geführte Stange, Butterfly, oberen und unteren Kabelzug, Klimmzugrahmen und Bank. Jede Person wählt Funktionen einzeln. Neue Geräte sind für alle zuerst abgewählt.
4. **Sperren:** Ein Gerät oder eine Funktion lässt sich für alle sperren (z. B. defekt), mit einem Grund, den nur Admins sehen. Ist ein Gerät nur heute für eine Person nicht nutzbar, stellt sie das selbst ein (**Heute ist etwas anders → Ein Gerät ist heute nicht da**, gilt nur für sie und nur bis Tagesende).

Wird ein Ort oder Gerät gelöscht, bleiben Einheiten und Vorlagen erhalten; der Bezug wird leer.

## Katalog

Der Übungskatalog kommt mit dem Image. Unter **Katalog** stehen sein Stand und offene Konflikte. Anpassen und Ausblenden geht auf der Seite einer Übung über **Für diese Installation anpassen**. Der Admin kann:

- **Übungen ausblenden**, die in dieser Installation nicht vorkommen sollen. Ausgeblendete Übungen erscheinen in keiner Liste und keinem Vorschlag.
- **Übungen anpassen:** einzelne Felder ändern (z. B. Hinweise an die eigenen Geräte anpassen). Gespeichert wird nur, was sich ändert, zusammen mit dem Stand, auf dem die Anpassung beruht.
- **Konflikte lösen:** Ändert ein Update eine Übung, die angepasst ist, zeigt die App beide Fassungen. Der Admin wählt **Meine Anpassung behalten** oder **Neue Fassung übernehmen**.

Ein Update übernimmt neue und geänderte Übungen; Ausblendungen und Anpassungen bleiben ([Betrieb](betrieb.md#update)). Streicht der neue Katalog eine Übung, verschwindet sie aus der App: aus Liste, Suche, Auswahl und Coach, auch ohne Netz. In alten Einheiten bleibt sie mit Namen und Werten lesbar. Eigene Einheiten markieren ihren Block und starten ohne ihn.

## Eingereichte Übungen

Jede Person kann eigene Übungen anlegen; zuerst sieht nur sie die Übung. Schickt sie sie zur Freigabe, erscheint sie unter **Eingereichte Übungen**.

- **Freigeben:** Die Übung steht danach allen in dieser Installation zur Verfügung (ohne Animation). Vor dem Freigeben kann der Admin Felder ändern, z. B. Rechtschreibung oder Sicherheitshinweise.
- **Ablehnen:** immer mit einer Begründung, die nur die Person sieht. Sie kann die Übung ändern und neu einreichen.
- **Freigabe zurückziehen** nimmt eine Freigabe später zurück, auch das mit Begründung.
- Jede Entscheidung steht mit geänderten Feldern und Begründung im Protokoll der Übung.

Der Coach schlägt eigene Übungen nie von sich aus vor; die Person wählt sie selbst in ihren Einheiten.

## Verbindungen

Unter **Verbindungen** verbindest du Kellersthenic mit einer anderen App, zum Beispiel einer Ernährungs- und Gesundheits-App, damit Gewicht, Körpermaße und gemachter Sport nicht doppelt gepflegt werden. Ab Werk gibt es keine Verbindung.

1. „Neue Verbindung“: Name, Richtung (lesen und schreiben, nur lesen, nur schreiben) und die **Personen**, deren Daten die Verbindung sehen darf.
2. Die App zeigt das **Token genau einmal**. Kopiere es in die andere App. Gespeichert ist nur ein Prüfwert; ein verlorenes Token lässt sich nicht wieder anzeigen, nur durch ein neues ersetzen.
3. Die neue Verbindung ist **ausgeschaltet**. Schalte sie ein, sobald die andere App das Token kennt.
4. Später: Personen und Richtung ändern, aus- und einschalten, „Neues Token“ (das alte gilt sofort nicht mehr), löschen (Daten, die die andere App geschrieben hat, bleiben). Das **Protokoll** zeigt Einrichtung, Änderungen und jeden Abgleich mit Anzahl der Einträge, ohne Inhalte.
5. Bei jeder Verbindung steht, wer ihr Token erzeugt hat. Wer das Token kennt, kommt damit auch dann noch an die Daten, wenn sein Konto keine Admin-Rechte mehr hat: Nach dem Entzug von Admin-Rechten die Tokens dieser Person mit „Neues Token“ ersetzen.

Jede betroffene Person sieht im Profil, welche eingeschalteten Verbindungen ihre Daten abgleichen. Was eine Verbindung lesen und schreiben darf, steht in der [Schnittstelle](schnittstelle.md#verbindungen).

## Sicherungen

Unter **Sicherungen** sehen Admins alle Sicherungen, laden sie herunter und legen mit „Jetzt sichern“ eine Handsicherung an. Zurückspielen geht nur mit einem Befehl am Server ([Betrieb](betrieb.md#wiederherstellen)), damit niemand versehentlich aus der App heraus alle Daten ersetzt.

## Protokoll

Die App protokolliert ohne Inhalte: Anmeldungen (erfolgreich und, bei bekannten Namen, fehlgeschlagen, mit Adresse) und Abmeldungen, Anlegen des ersten Admins, Benutzer angelegt, geändert und gelöscht, Rollenwechsel, Passwort zurückgesetzt, zweiter Faktor eingerichtet, neue Wiederherstellungscodes, zweiter Faktor zurückgesetzt (mit Admin), Sicherungen angelegt und heruntergeladen, Blicke von Admins in fremde Daten, fremde Exporte, Entscheidungen zu eigenen Übungen, Änderungen am Gerätebestand und am Katalog, Verbindungen und ihre Abgleiche. Das Protokoll liegt in der Datenbank (Tabelle `protokoll`) und ist Teil jeder Sicherung.
