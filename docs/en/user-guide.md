# User guide

[Overview](../../README.en.md) · [Installation](installation.md) · [Operations](operations.md) · [Administration](administration.md) · User guide · [API](api.md) · [Development](development.md)

Kellersthenic runs in the browser, on the phone as on the computer. On the phone, you can put the page on your home screen like an app via "Add to Home Screen".

**Layout of the app:** At the bottom on the phone (at the top on a large screen) are **Heute** ("Today"), **Training**, **Übungen** ("Exercises"), **Geräte** ("Equipment") and **Mehr** ("More", "⋯"). Under Mehr you find **Ziele** ("Goals"), **Profil** ("Profile"), **Auswertung und Export** ("Evaluation and export"), **Konto** ("Account") and, if you are an admin, the [administration](administration.md).

## First steps

1. **Sign in** with the name and one-time password from the admin (or through Nextcloud), set a password of your own and set up the **second factor**: scan the QR code with an authenticator app (e.g. your phone's password app, Aegis, 2FAS, Google or Microsoft Authenticator), confirm with a code and keep the 10 recovery codes in a safe place (print them or store them in a password manager). From then on the app asks for the 6-digit code after the password. With sign-in through Nextcloud this step does not apply.
2. **Choose equipment** (see below). Without a selection, the app shows only exercises without equipment.
3. **Set a goal** under Ziele. One main goal is enough.
4. Optional: fill in the **profile** and do the **baseline test** ("Grundtest").
5. Under **Heute**, look at the coach's suggestion and start the session.

## Equipment

Under **Geräte** are all places and equipment that the admin has entered, with manufacturer, model and link to the product. For each piece of equipment, choose the functions you want to train with (e.g. on the power station only the upper cable pull and the bench, not the guided bar). „Alle hier wählen“ ("Select all here") and „Keine hier“ ("None here") apply to a whole place.

Exercises and suggestions show only what works with your selection at the chosen place. Each exercise shows its status at the place, e.g. „verfügbar“ ("available"), „Aufbau prüfen“ ("check setup"; works if the setup on site fits) or „Gerät fehlt“ ("equipment missing"). A piece of equipment that the admin has blocked appears as „derzeit nicht verfügbar“ ("currently not available").

Which equipment the project itself uses and where to get it: [Equipment](equipment.md).

## Profile

All information in the profile is **optional**. It helps you see your progress and helps the coach choose suitable exercises. At the top of the profile it says who sees your information: the admins of the installation and, if set up, connections to other apps.

- **Basic data:** year of birth, height, experience (new, some, regular, experienced), whether you boulder.
- **Das soll ich berücksichtigen** ("Things to take into account"):
  - **Complaints** (e.g. shoulder, elbow, wrist, finger, back, knee, dizziness): exercises that are excluded for this complaint or only possible after clarification are no longer suggested by the coach. You can still look at them yourself.
  - **Confirmed conditions:** Some exercises apply only under a condition, e.g. "only with a load you can put down safely at any time" or "only if you safely master an easier variant". The coach asks you once before suggesting such an exercise for the first time. Here you see what you have confirmed and can withdraw it if it is no longer true.
  - **Protect body areas:** muscles that the coach should spare.
- **Measurements:** weight, circumferences (waist, hips, chest, upper arm, thigh), body fat and resting heart rate as separate series with a curve. Every value has a date; older values are kept.

For complaints: have them looked at. The app does not replace advice.

## Goals, sport days and tests

- **Goals:** strength, weight, balancing a weakness, endurance, flexibility, balance, bouldering or a goal of your own, optionally with a specific muscle. The first goal is your main goal; the order expresses importance. Goals can be paused.
- **Sport days:** Enter your other sport days (default bouldering, any other sport works too), fixed or spontaneous. The coach plans the supplementary training around them: before a bouldering day it spares fingers, pulling and shoulders. If you bouldered spontaneously, tap **Heute gebouldert** ("Bouldered today") under Heute.
- **Baseline test:** optional, takes a few minutes and is the same for everyone (knee to wall, wall push-up, standing up in 30 seconds). Later it shows what has changed. Additional tests fit your goals.
- **Returning after a break:** After a longer break, a new comparison period begins; earlier results are kept.

## Coach

Under **Heute**, the coach suggests today's session. It goes by your goals, sport days, equipment at the chosen place, your history and the time you state. Every suggestion gives its reason. Sometimes it also advises a day off or first asks about time or goal.

**Levels:** Every exercise has up to three dosage levels: **leicht** ("light"), **regulär** ("regular") and **hoch** ("high") (sets, repetitions or hold time, rest).

- A **new exercise** always begins with the level light and at most one set.
- After that, the coach takes over what you last confirmed.
- **Next steps are optional:** one more repetition up to the upper end of the level, later the change from light to regular. The level high exists only for familiar heavy work with experience and the goal strength or bouldering.
- After „Zu schwer“ ("Too hard") at a higher level, or more than 14 days without the exercise, it starts again with light.

**Feedback:** After every exercise „Erledigt“ ("Done"), „Zu einfach“ ("Too easy") or „Zu schwer“ ("Too hard"). The coach learns from this.

**Geprüft, mit Belegen** ("Reviewed, with evidence"): The coach automatically suggests only exercises that have passed the technical review; exercises with a condition only once you have confirmed the condition. Exercises that are not approved (advanced skills with high risk) you can look at and log yourself; the coach does not plan them. On every exercise page, the box **Fachliche Prüfung** ("Technical review") says what was reviewed: result, conditions, dosage per level, who the exercise is meant for, exclusions, warning signs and evidence. How the review works: [How the exercises are reviewed](exercise-review.md).

Without a network, the app plans with the same rules on the device.

## Exercises

Under **Übungen** you find the whole catalog with search and filters: place, muscle and equipment („Mit meinen Geräten“ "With my equipment", „Mit weiteren Geräten aus dem Bestand“ "With further equipment from the inventory", „Alle Übungen“ "All exercises"). Every exercise has instructions with starting position, phases of the movement including breathing and tempo, dos and don'ts, levels, signs to stop and space required.

For selected exercises there is a **3D view** with two figures and the equipment at the same scale. The timeline shows the phases; a cue says in every phase when you breathe in and when you breathe out. The muscle map highlights the muscles involved.

## Training

- **Session from the coach:** under Heute „Einheit starten“ ("Start session").
- **Meine Einheiten** ("My sessions"): create and start your own templates with exercises, rests and notes.
- **Freies Training** ("Free training"): start without a template and add exercises as needed, including free activities with a name of your own.

During the session you enter repetitions, load, duration or distance per set and give feedback per exercise. **Mein Verlauf** ("My progress") on every exercise page shows your values so far as a curve.

### Grip training with timer

For hangs and interval sequences on the fingerboard, create a template of type **Grifftraining** ("Grip training") under **Meine Einheiten**. For each exercise you enter sets, hang time, hangs per set, rest between hangs and rest between sets. The app does not suggest a hang time: only enter times you know to be safe for that grip. Without a hang time it shows „Dauer offen“ ("duration open"). If the coach plans a finger exercise with intervals, it gets the same timer.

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

Only you see a custom exercise. With **Zur Freigabe einreichen** ("Submit for approval") you send it to an admin. They approve it for everyone in this installation or reject it with a reason; you can then change it and resubmit it. The coach does not suggest custom exercises on its own; you add them to your sessions or to free training.

## Evaluation and export

Under **Auswertung und Export**:

- **Rückblick** ("Look back") for a period: sessions, training days, confirmed exercises, sets, bouldering days, goals reached, change in the tests.
- **Progress curves** for tests, exercises and, if you want, body data. Every curve can be expanded as a table.
- **Export:** choose a period and areas (profile and measurements, training history, progress per exercise, tests, goals and sport days, custom exercises).
  - **CSV** as a ZIP with one file per area. The files open directly in Excel (semicolon, German number format, UTF-8).
  - **PDF report** with overview, look back, progress curves and tables. Body data is included only if you choose so.

The export needs a network. Admins can export for any person; this is in the log.

## Account

Under **Konto** ("Account"): change your own password (local accounts only), see your role, sign out. **Zweiter Faktor** ("Second factor") shows how many recovery codes are left; with your password you set it up again for a new phone or get new codes (the old ones expire). Phone not at hand: at sign-in choose „Handy nicht da? Wiederherstellungscode“ ("Phone not at hand? Recovery code"); each code works once. Phone and codes gone: an admin resets the second factor. **Angemeldete Geräte** ("Signed-in devices") shows where you are signed in; sign out a lost phone there. A one-time password created by an admin is valid for 72 hours. If you want your data deleted, contact an admin; when the account is deleted, all of the person's data goes with it.
