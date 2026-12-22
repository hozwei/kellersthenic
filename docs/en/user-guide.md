# User guide

[Overview](../../README.en.md) · [Installation](installation.md) · [Operations](operations.md) · [Administration](administration.md) · User guide · [API](api.md) · [Development](development.md)

Kellersthenic runs in the browser, on the phone as on the computer. On the phone, you can put the page on your home screen like an app via "Add to Home Screen".

**Layout of the app:** At the bottom on the phone (at the top on a large screen) are **Heute** ("Today"), **Training**, **Übungen** ("Exercises"), **Geräte** ("Equipment") and **Mehr** ("More", "⋯"). Under Mehr you find **Ziele** ("Goals"), **Profil** ("Profile"), **Tests**, **Auswertung und Export** ("Evaluation and export"), **Ausgeblendet** ("Hidden"), **Konto** ("Account"), **Lizenzen und Nennungen** ("Licenses and credits") and, if you are an admin, the [administration](administration.md).

## First steps

1. **Sign in** with the name and one-time password from the admin (or through Nextcloud), set a password of your own and set up the **second factor**: scan the QR code with an authenticator app (e.g. your phone's password app, Aegis, 2FAS, Google or Microsoft Authenticator), confirm with a code and keep the 10 recovery codes in a safe place (print them or store them in a password manager). From then on the app asks for the 6-digit code after the password. With sign-in through Nextcloud this step does not apply.
2. **Choose equipment** (see below). Without a selection, the app shows only exercises without equipment.
3. **Set a goal** under Ziele. One main goal is enough.
4. Under **Heute** the app asks once: **Direkt starten** ("Start right away") or **Eingangstest machen** ("Take the entry test"). Both are optional; "Direkt starten" only briefly asks what you have done regularly lately. You can catch up on the entry test at any time under **Tests**.
5. Under **Heute**, look at the coach's suggestion and start the session.

## Equipment

Under **Geräte** you find, for each place, all equipment that exercises exist for, grouped by area (weights, power station, hanging and pulling …). Tick what you can and want to train with; nothing is ticked at first. If a piece of equipment has several functions, you choose them individually (e.g. on the power station only the upper cable pull, not the guided bar). If the admin enters manufacturer, model and link, you see them next to the equipment. „Alle hier wählen“ ("Select all here") and „Keine hier“ ("None here") apply to a whole place.

Without equipment: **Nur mit dem eigenen Körper und Alltagshilfen** ("Only with your own body and everyday aids") selects wall, step and a sturdy edge and nothing else.

If a piece of equipment is unusable only today (in use, lent out), open **Heute nicht verfügbar** ("Not available today") at the end of the place and tap it. This applies only to you and only until the end of the day; the coach then plans without it.

Exercises and suggestions show only what works with your selection at the chosen place. The page of an exercise and the list **Alle Übungen** ("All exercises") show its status at the place, e.g. „verfügbar“ ("available"), „Aufbau prüfen“ ("check setup"; works if the setup on site fits) or „Gerät fehlt“ ("equipment missing"). A piece of equipment that the admin has blocked appears as „derzeit nicht verfügbar“ ("currently not available").

Which equipment the project itself uses and where to get it: [Equipment](equipment.md).

## Profile

All information in the profile is **optional**. It helps you see your progress and helps the coach choose suitable exercises. At the top of the profile it says who sees your information: the admins of the installation and, if set up, connections to other apps.

- **Basic data:** year of birth, height, experience (new, some, regular, experienced), whether you boulder.
- **Das soll ich berücksichtigen** ("Things to take into account"):
  - **Complaints** (e.g. shoulder, elbow, wrist, finger, back, knee, dizziness): exercises that are excluded for this complaint or only possible after clarification are no longer suggested by the coach. You can still look at them yourself.
  - **Confirmed conditions:** Some exercises apply only under a condition, e.g. "only with a load you can put down safely at any time" or "only if you safely master an easier variant". The coach asks you once before suggesting such an exercise for the first time. Here you see what you have confirmed and can withdraw it if it is no longer true. The recommendation of an instructed second person (e.g. for pressing with dumbbells on the bench) is only a safety note: the coach also suggests such exercises when you train alone, and shows the note with them.
  - **Protect body areas:** muscles that the coach should spare.
- **Measurements:** hidden by default. Switch on only what you want to record: **Gewicht** ("Weight"), **Umfang** ("Circumference") or **Weitere** ("More": body fat, resting heart rate). You enter a circumference with its own measuring site (e.g. "upper arm, flexed"), side and measuring condition (e.g. "in the morning, fasted"); only the same site on the same side is compared. If there is only one measurement, it is shown as the starting value. You can correct each value individually, hide it (it stays stored; the list **Ausgeblendet** brings it back) or delete it. If you switch a group off, its values stay stored.
- **Links:** from here you reach the **Tests** and the page **Ausgeblendet** (exercises you have hidden for yourself).

For complaints: have them looked at. The app does not replace advice.

## Goals, sport days and tests

- **Goals:** strength, weight, balancing a weakness, endurance, flexibility, balance, bouldering or a goal of your own, optionally with a specific muscle. The first goal is your main goal; the order expresses importance. Goals can be paused. Optionally you write how you will know you have reached it („Erreicht, wenn …“, "Reached when …") and where you stand today (starting value).
- **Goal reached:** Tap **Ziel erreicht** ("Goal reached") and choose **Abschließen** ("Complete"), **Beibehalten** ("Keep") or **Weiterentwickeln** ("Develop further", with a new criterion). Every success stays in the look back with its date. After completing the main goal you choose a new one; reached goals are in a list of their own.
- **Not working yet:** If you train for a goal appropriately for a longer time without progress, the coach offers: **Andere Vorbereitung versuchen** ("Try a different preparation"), **Ziel präzisieren** ("Refine the goal") or **So weitermachen** ("Carry on like this").
- **Preferred days and time window:** optional. Preferred days, a usual time window and how often you want to train per week. Within the current time window the app suggests the minutes; „Diese Woche 2 von 3“ ("This week 2 of 3") shows where you stand. It is not a limit.
- **Sport days:** Enter your other sport days (bouldering or another activity with a name of your own), fixed, spontaneous or afterwards. For another activity you give the intensity (light, regular, very demanding) and the areas it loads; the coach counts it as load. The coach plans the supplementary training around them: before a bouldering day it spares fingers, pulling and shoulders. If you bouldered spontaneously, tap **Heute gebouldert** ("Bouldered today") under Heute; a second tap opens the entry, where you add the end time and intensity. If a bouldering date was unclear and blocks something today, the app asks once: „Warst du gestern wie geplant bouldern?“ ("Did you go bouldering yesterday as planned?")
- **Personal intervals:** If you need longer recovery than the coach assumes for a familiar exercise, set your own interval under Ziele (60 to 120 hours). The app shows until when it applies; you can withdraw it at any time.
- **Returning after a break:** After a longer break, a new comparison period begins; earlier results are kept.

## Tests

Under **Mehr → Tests**. Without a result it says **Eingangstest nachholen** ("Catch up on the entry test"), afterwards **Test wiederholen** ("Repeat test", all or only selected tasks), plus the additional tests and a preview of all tasks with duration.

- **Baseline test (Grundtest):** optional, takes a few minutes and is the same for everyone (knee to wall, wall push-up, standing up in 30 seconds). Beforehand the app asks „Wie fühlst du dich heute?“ ("How do you feel today?"). With „Ich bin unsicher“ ("I am unsure") it shows only the preview. If an aid is missing (wall, chair, tape measure), you skip the task. Each task gets a status: completed, partial, unsure, skipped or aborted. You can correct stored values. For standing up in 30 seconds there is a 5-second lead-in before the start tone.
- **Warning signs:** **Beschwerden: aufhören** ("Complaints: stop") ends the run. For the rest of the day all physical tests are blocked and the coach plans no training. For chest pain, chest pressure or acute shortness of breath: call 112.
- **Additional tests A1–A7 and B1–B7:** „Was möchtest du heute wissen?“ ("What would you like to know today?") suggests cards by your goals and equipment; „Andere Bereiche entdecken“ ("Discover other areas") shows the rest. For physical cards the same daily rules apply as for training (bouldering day, recovery, next bouldering date). The observations B1–B4 run without this check.
- **Pulling strength (A2):** guided. First the question what you want to achieve, then the setup and the load: the app shows the last comparable set of five with its date and asks whether it still fits today. Up to three practice pulls help you get started; they do not count as a measurement. After the set there is about 2 minutes of rest without an automatic start. „Ohne Zusatzscheiben“ ("Without extra plates") is a value of its own.
- **Dein Stand** ("Your status"): per task „zuletzt geprüft“ ("last checked") or „noch nicht geprüft“ ("not checked yet"), plus the values since the start, since the return and since the last test. Different variants of a card (e.g. lat pulldown in kg and pull-ups in repetitions) are separate series. If two dates on different days show a clear difference between left and right, the app suggests it as a secondary goal; you decide.

## Coach

Under **Heute**, the coach suggests today's session. It goes by your goals, sport days, equipment at the chosen place, your history and the time you state. Every suggestion gives its reason. Sometimes it also advises a day off or first asks about time or goal.

- **Heute frei** ("Free today"): a switch on the start page. It applies only to today, withdraws an open suggestion and can be undone.
- **Heute ist etwas anders** ("Today is different"): tiredness (general or in one area), acute complaints (with a note on 112), equipment not available today or a free entry. The coach plans more carefully accordingly.
- **Session in progress:** If a session started today is still open, the coach suggests nothing new and links to it.
- **Look back at the last 7 days:** confirmed working sets and training days per area, bouldering and other activities.
- **Gap between bouldering days too short:** If no demanding session fits between two bouldering days, the coach explains this instead of just reporting "no block".

**Levels:** Every exercise has up to three dosage levels: **leicht** ("light"), **regulär** ("regular") and **hoch** ("high") (sets, repetitions or hold time, rest).

- A **new exercise** always begins with the level light and at most one set.
- After that, the coach takes over what you last confirmed.
- **Next steps are optional:** one more repetition up to the upper end of the level, later the change from light to regular. The level high exists only for familiar heavy work with experience and the goal strength or bouldering.
- After „Zu schwer“ ("Too hard") at a higher level, or more than 14 days without the exercise, it starts again with light; the block then shows „Zuletzt am …“ ("Last on …").
- You accept an offer for more with **Übernehmen** ("Accept") or **Bei der bisherigen Stufe bleiben** ("Stay at the current level"). If you stay, a level offer comes back only after two new confirmed dates on different days.
- After „Zu schwer“ twice, the coach sets a variant aside. Under Ziele, **Zurückgestellte Übungen** ("Exercises set aside"), you release it for **Neubewertung** ("Reassessment"); it then starts again with light.

**Feedback:** After every exercise „Erledigt“ ("Done"), „Zu einfach“ ("Too easy") or „Zu schwer“ ("Too hard"). The coach learns from this.

**Geprüft, mit Belegen** ("Reviewed, with evidence"): The coach automatically suggests only exercises that have passed the technical review; exercises with a condition only once you have confirmed the condition (the recommendation of a second person is only a note, see Profile). Exercises that are not approved (advanced skills with high risk) you can look at and log yourself; the coach does not plan them. On every exercise page, the box **Fachliche Prüfung** ("Technical review") says what was reviewed: result, conditions, dosage per level, who the exercise is meant for, exclusions, warning signs and evidence. How the review works: [How the exercises are reviewed](exercise-review.md).

Without a network, the app plans with the same rules on the device.

## Exercises

Under **Übungen** you find the whole catalog. At the top you search by name; next to it, **Filter** opens all options:

- **Zeigen** ("Show"): „Mit meinen Geräten“ ("With my equipment"), „Mit weiteren Geräten“ ("With further equipment", i.e. from the inventory but not ticked by you) or „Alle Übungen“ ("All exercises")
- **Schwierigkeit** ("Difficulty"): level 1 (easy) to 5 (very hard), several possible
- **Technik** ("Technique"): 1 (simple) to 5 (demanding), several possible
- **Animation:** only exercises with a 3D animation
- **Bereich, Gerät, Muskel** ("Area, equipment, muscle") and, with several places, **Ort** ("Place")

Below the search you see how many exercises match. To the right you choose the order: „Nach Katalog“ ("By catalog"), „Leichteste zuerst“ ("Easiest first"), „Schwerste zuerst“ ("Hardest first"), „Einfache Technik zuerst“ ("Simple technique first"), „Schwere Technik zuerst“ ("Demanding technique first"), „Name A–Z“ or „Name Z–A“. Active filters appear as tags above the list, a tap removes them; their number is shown on the „Filter“ button. Search, filters and order also work without a network.

Every exercise has instructions with starting position, phases of the movement including breathing and tempo, dos and don'ts, levels, signs to stop and space required.

If a single variant comes from a specific work (e.g. a learning step), the exercise page names the source with work, author and place; generally known basic exercises and mere variants have no individual source. With **Für mich ausblenden** ("Hide for me") the coach no longer suggests an exercise; the page **Ausgeblendet** under Mehr brings it back.

For selected exercises there is a **3D view** with two figures and the equipment at the same scale. The timeline shows the phases; a cue says in every phase when you breathe in and when you breathe out. The muscle map highlights the muscles involved.

## Training

- **Session from the coach:** under Heute „Einheit starten“ ("Start session").
- **Meine Einheiten** ("My sessions"): create and start your own templates with exercises, rests and notes.
- **Freies Training** ("Free training"): start without a template and add exercises as needed, including free activities with a name of your own.

During the session you enter repetitions, load, duration or distance per set and give feedback per exercise. **Mein Verlauf** ("My progress") on every exercise page shows your values so far as a curve.

### Own sessions

- **Preview in the editor:** equipment needed, body areas loaded and the duration of the whole session (with changes and rests; if a value is missing it says „Dauer offen“, "duration open"). Contradictory blocks (e.g. 0 repetitions, or hangs without hang time) are marked. Optionally you assign the template to a goal.
- **Versions:** Every change to the blocks creates a new version („Fassung 3“, "Version 3"). Earlier sessions keep their plan.
- **Heute verwenden** ("Use today"): Before the start the app checks the template like a suggestion from the coach: daily decision (e.g. warning signs, bouldering day), recovery, equipment at the place, complaints and suitability per exercise. What does not fit for safety reasons is blocked; „ungeprüft“ ("unreviewed"), „ausgeblendet“ ("hidden") or a condition are only notes. You start the suitable parts or, if time is short, a short version, both only after a preview.
- **Repeat:** „Wie zuletzt geplant“ ("As planned last time") or „Mit meinen bestätigten Änderungen“ ("With my confirmed changes"; takes over confirmed values and swapped exercises of the last session of this template; „Zu schwer“ and skipped items change nothing).
- **In the running session** every exercise has **Heute tauschen** ("Swap today"; first variants of the same basic exercise, only those suitable today), **Heute auslassen** ("Skip today") and **Ausblenden** ("Hide"; this variant or explicitly the whole basic exercise).
- **Too hard:** The app marks the remaining open exercises that load the same areas and offers to skip them for today.
- **Als neue Version speichern** ("Save as new version"): takes the open rest of the running session as a new version of the template, only after confirmation.
- **End:** a short summary (confirmed, too hard, skipped), then back to the history.
- **Another device:** If you open a running session on a second device, the app syncs first and shows the status with the time. A set confirmed on both devices counts once.

### Grip training with timer

For hangs and interval sequences on the fingerboard, create a template of type **Grifftraining** ("Grip training") under **Meine Einheiten**. For each exercise you enter sets, hang time, hangs per set, rest between hangs and rest between sets. The app does not suggest a hang time: only enter times you know to be safe for that grip. Without a hang time it shows „Dauer offen“ ("duration open"). If the coach plans a finger exercise with intervals, it gets the same timer.

In the editor, for the MonkeyTail you choose the **side** (1–4), the **grip** and the **angle**; the timer shows them during preparation.

In the session, **Timer** opens a large display:

1. **Vorbereiten** ("Prepare"): **Ton prüfen** ("Test sound") plays the four tone sequences (hang high and long, release low and double, rest descending, done ascending). The timer can only be started after you have confirmed them.
2. **Bereit** ("Ready"): a 10-second lead-in, the last three are counted. Then **Halten** ("Hang") and **Entlasten** ("Release") alternate by themselves; the phase is always shown as a large word, colour only supplements it. Releases and rests can be extended by 15 seconds, **Stopp** works at any time. The rest between sets replaces the release after the last hang of a set; every new set starts with a 5-second lead-in. For exercises per side the timer waits for **Bereit** after the first side.
3. **Interruptions:** if you lock the screen, switch apps, the sound fails or the page reloads, the timer stops and shows „Unterbrochen · sicher entlasten“ ("Interrupted · release safely"). It does not replay missed signals. A hang in progress counts as interrupted and is not made up; you continue from a safe position with a new lead-in before the next hang. Where the browser supports it, the screen stays on while the timer runs.
4. **Fertig** ("Done"): the timer alone confirms nothing. You see the hangs played per set, can correct them and then give one piece of feedback for the whole exercise. **Erledigt** ("Done") and **Zu einfach** ("Too easy") write the sets (hangs and hang time) to your history, **Zu schwer** ("Too hard") stores no number. Without feedback nothing is added to the history.

The timer works without a network. Only one timer can be open on a device at a time.

### Training without a network

There is often no reception in the basement. That is why training works entirely without a network:

1. With a network, start the session or, in a planned session, tap **Für Training ohne Netz laden** ("Load for training without network"). The app stores the catalog, the plan and the 3D files of the planned exercises on the device.
2. Train without a network and record everything. At the top it says „Ohne Netz“ ("Offline") and the number of changes not yet transferred.
3. As soon as there is a network again, the app syncs by itself. If you changed the same thing on two devices at the same time, the later change wins; the other version is not lost but appears in the history.

When you sign out, the app deletes your data from the device; if changes have not yet been transferred, it warns you first.

## Custom exercises

If an exercise is missing, create it under **Übungen** among the custom exercises with **Neue eigene Übung** ("New custom exercise"): name, type, execution, level, starting position, phases with movement, breathing and tempo, dos and don'ts, main muscles and further muscles (the muscle map shows them), equipment needed, indoors or outdoors. There is no animation for custom exercises.

You set the language of the exercise texts (default German). Only you see a custom exercise. With **Zur Freigabe einreichen** ("Submit for approval") you send it to an admin. They approve it for everyone in this installation or reject it with a reason; you can then change it and resubmit it. The coach does not suggest custom exercises on its own; you add them to your sessions or to free training.

## Evaluation and export

Under **Auswertung und Export**:

- **Rückblick** ("Look back") for a period: sessions, training days, confirmed exercises, sets, bouldering days (only if you boulder), goals reached and successes, return after a break, change in the tests with the value since the start, progress in words („eine Wiederholung mehr bei gleicher Last“, "one more repetition at the same load", only from comparable, confirmed dates) and active goals with their status. Each year you choose a **Höhepunkt** ("highlight") of your own.
- **Progress curves** for tests, exercises and, if you want, body data. Every curve can be expanded as a table.
- **Export:** choose a period and areas (profile and measurements, training history, progress per exercise, tests, goals and sport days, custom exercises).
  - **CSV** as a ZIP with one file per area. The files open directly in Excel (semicolon, German number format, UTF-8).
  - **PDF report** with overview, look back, progress curves and tables. Body data is included only if you choose so.

The export needs a network. Admins can export for any person; this is in the log.

## Licenses and credits

Under **Mehr → Lizenzen und Nennungen** are the license of the platform, the credits (e.g. CC BY, font under OFL) and the licenses of the bundled libraries, also without a network.

## Account

Under **Konto** ("Account"): change your own password (local accounts only), see your role, sign out. **Zweiter Faktor** ("Second factor") shows how many recovery codes are left; with your password you set it up again for a new phone or get new codes (the old ones expire). Phone not at hand: at sign-in choose „Handy nicht da? Wiederherstellungscode“ ("Phone not at hand? Recovery code"); each code works once. Phone and codes gone: an admin resets the second factor. **Angemeldete Geräte** ("Signed-in devices") shows where you are signed in; sign out a lost phone there. A one-time password created by an admin is valid for 72 hours. If you want your data deleted, contact an admin; when the account is deleted, all of the person's data goes with it.
