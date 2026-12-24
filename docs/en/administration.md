# Administration

[Overview](../../README.en.md) · [Installation](installation.md) · [Operations](operations.md) · Administration · [User guide](user-guide.md) · [API](api.md) · [Development](development.md)

Admins find their areas in the app under **Mehr** ("More") in the section **Verwaltung** ("Administration"): **Eingereichte Übungen** ("Submitted exercises"), **Gerätebestand** ("Equipment inventory"), **Katalog** ("Catalog"), **Benutzer** ("Users"), **Verbindungen** ("Connections"), **Sicherungen** ("Backups"). The page **Lizenzen und Nennungen** ("Licenses and credits") is also there, for everyone; it comes with the image and needs no maintenance.

## Roles

- There are two roles: **Admin** and **Benutzer** (user). Admins manage the installation and see the profile, progress and training data of all people. This is visible to every person in their profile; every look an admin takes at someone else's data and every export of someone else's data is in the log.
- Every admin can promote users to admins and turn admins back into users. The **first admin** (from `KS_ADMIN_NAME`) can never be demoted, disabled or deleted; the database itself enforces this. So there is always at least one admin.
- Admin rights are granted only in Kellersthenic, never through a group at the OpenID Connect provider.

## Users

There is no registration form. Accounts come about in two ways:

1. **Local:** Under **Benutzer** → „Neuer Benutzer“ ("New user") enter a name, a display name and optionally an email address. The app shows a **one-time password**; give it to the person in a secure way. On first sign-in they set a password of their own (at least 10 characters, not a common password).
2. **Through Nextcloud or another OpenID Connect provider:** Anyone in the configured group automatically gets an account with the user role on first sign-in ([guide](oidc-nextcloud.md)). Anyone who leaves the group can no longer get in; the account stays until an admin deletes it. An existing local account is never linked automatically with an OIDC account.

A tap on an account shows: **Zum Admin** ("Make admin") or **Zum Benutzer** ("Make user"), **Deaktivieren** ("Disable"; the person can no longer get in, their data stays), **Neues Passwort** ("New password"; a one-time password, local accounts only) and **Löschen** ("Delete"; together with all of the person's data; exercises released for everyone stay and then belong to the admin who deletes the account). Under **Profil und Training ansehen** ("View profile and training") admins see the profile and the latest sessions.

**Sign-in and lockouts:** After five wrong passwords for the same name, the app blocks sign-in for that name for a while (1, then 5, then 15 minutes); a limit per address applies as well. Browsers in which the person has signed in before are exempt (device cookie): whoever locks the name from outside does not lock the known devices. A session lasts 30 days from last use, at most 90 days (via OIDC at most `KS_OIDC_SITZUNG_TAGE`). If someone changes their password or role, their other sessions end. **Überall abmelden** ("Sign out everywhere") ends all sessions of a person immediately, e.g. for a lost phone. One-time passwords are valid for 72 hours. Details: [Security in operation](security.md).

**Second factor:** every account with a password sets up a second factor (authenticator app) at the first sign-in; if it is still missing, the account says „ohne zweiten Faktor“ ("without second factor"). If someone has lost phone and recovery codes, **Zweiten Faktor zurücksetzen** ("Reset second factor") resets it. Make sure first that the person is asking themselves (in person or by phone, not just by e-mail): a reset opens the account to anyone who knows the password. The person is signed out everywhere and sets up the second factor again at the next sign-in. **Neues Passwort** leaves the second factor in place. The first admin and yourself are not reset here: for the first admin `kellersthenic totp-zuruecksetzen <name>` in the container, for yourself **Mehr → Konto → Zweiter Faktor → Neu einrichten** ("More → Account → Second factor → Set up again").

**First admin forgot their password:** `docker compose exec kellersthenic kellersthenic admin-passwort <name>` ([Operations](operations.md#commands-in-the-container)).

## Equipment inventory

Each person chooses from the inventory what they train with; exercises and suggestions show only what works with their selection at the chosen place.

**Complete from the start:** On the first start the app creates the places „Zuhause“ ("At home", indoors) and „Im Freien“ ("Outdoors") with all equipment that the catalog has exercises for. Nothing is selected. Installations coming from a version before 0.11.4 keep their places and equipment; on the first start with the new version the app once adds the equipment still missing at each place. What you delete afterwards stays deleted; **Fehlende Geräte ergänzen** ("Add missing equipment") brings it back. A tap on a piece of equipment opens its details, along with **Sperren** ("Block") and **Löschen** ("Delete").

1. **Create places:** e.g. "Keller" (basement, indoors) and "Garten" (garden, outdoors), if you like with all equipment to choose from right away. A place can adopt the catalog's place status (`Keller` or `Garten`); then the catalog's statements apply as to whether an exercise is possible there in principle. "Equipment missing" from the catalog does not apply to equipment that is in the place's inventory.
2. **Enter or complete equipment:** type of equipment (e.g. dumbbells, power station, wall bars, gymnastic rings, hangboard, resistance bands), name, manufacturer, model, link to the product (`https://` only) and description. Manufacturer, model and link are visible to everyone, so anyone can get the same equipment.
3. **Functions:** A piece of equipment has one or more functions; for example, a power station has a guided bar, butterfly, upper and lower cable pull, pull-up frame and bench. Each person selects functions individually. New equipment is deselected for everyone at first.
4. **Blocking:** A piece of equipment or a function can be blocked for everyone (e.g. when broken), with a reason that only admins see. If a piece of equipment is unusable only today for one person, they set that themselves (**Heute ist etwas anders → Ein Gerät ist heute nicht da**, "Today is different → A piece of equipment is not there today"; applies only to them and only until the end of the day).

If a place or piece of equipment is deleted, sessions and templates are kept; the reference becomes empty.

## Catalog

The exercise catalog comes with the image. **Katalog** ("Catalog") shows its state and open conflicts. Adjusting and hiding is done on the page of an exercise through **Für diese Installation anpassen** ("Adjust for this installation"). The admin can:

- **Hide exercises** that should not appear in this installation. Hidden exercises show up in no list and no suggestion.
- **Adjust exercises:** change individual fields (e.g. adapt notes to your own equipment). Only what changes is stored, together with the state the adjustment is based on.
- **Resolve conflicts:** If an update changes an exercise that has been adjusted, the app shows both versions. The admin chooses **Meine Anpassung behalten** ("Keep my adjustment") or **Neue Fassung übernehmen** ("Take the new version").

An update takes over new and changed exercises; hidden exercises and adjustments stay ([Operations](operations.md#update)). If the new catalog drops an exercise, it disappears from the app: from the list, search, selection and coach, also without a network. In old sessions it stays readable with its name and values. Custom sessions mark its block and start without it.

## Submitted exercises

Every person can create custom exercises; at first only they see the exercise. When they send it for approval, it appears under **Eingereichte Übungen** ("Submitted exercises").

- **Approve:** The exercise is then available to everyone in this installation (without animation). Before approving, the admin can change fields, e.g. spelling or safety notes.
- **Reject:** always with a reason that only the person sees. They can change the exercise and resubmit it.
- **Freigabe zurückziehen** ("Withdraw approval") takes an approval back later, also with a reason.
- Every decision is in the exercise's log, with the changed fields and the reason.

The coach never suggests custom exercises on its own; the person selects them in their own sessions.

## Connections

Under **Verbindungen** ("Connections") you connect Kellersthenic to another app, for example a nutrition and health app, so that weight, body measurements and sport done are not maintained twice. By default there is no connection.

1. „Neue Verbindung“ ("New connection"): name, direction (read and write, read only, write only) and the **people** whose data the connection may see.
2. The app shows the **token exactly once**. Copy it into the other app. Only a check value is stored; a lost token cannot be shown again, only replaced with a new one.
3. The new connection is **switched off**. Switch it on as soon as the other app knows the token.
4. Later: change people and direction, switch off and on, „Neues Token“ ("New token"; the old one stops working immediately), delete (data that the other app wrote stays). The **log** shows setup, changes and every sync with the number of entries, without contents.
5. Every connection shows who created its token. Whoever knows the token can still reach the data with it, even if their account no longer has admin rights: after removing admin rights, replace that person's tokens with „Neues Token“.

Every person concerned sees in their profile which connections that are switched on sync their data. What a connection may read and write is described in the [API](api.md#connections).

## Backups

Under **Sicherungen** ("Backups"), admins see all backups, download them and create a manual backup with „Jetzt sichern“ ("Back up now"). Restoring works only with a command on the server ([Operations](operations.md#restore)), so that nobody accidentally replaces all data from within the app.

## Log

The app logs without contents: sign-ins (successful and, for known names, failed, with address) and sign-outs, creation of the first admin, users created, changed and deleted, role changes, password resets, second factor set up, new recovery codes, second factor reset (with admin), backups created and downloaded, admins' looks at other people's data, exports of other people's data, decisions on custom exercises, changes to the equipment inventory and the catalog, connections and their syncs. The log lives in the database (table `protokoll`) and is part of every backup.
