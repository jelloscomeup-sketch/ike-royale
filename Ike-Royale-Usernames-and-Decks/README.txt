IKE ROYALE — USERNAMES & SAVED DECKS

UPDATE
Replace Code.gs and Index.html in the existing Apps Script project.
Cards.gs is unchanged; included for completeness. Do not reset your database.
Save, then Deploy > Manage deployments > Edit > New version > Deploy.
Keep the existing approved access settings and same deployment URL.
No need to run setup again if your database already exists.

USAGE
Online 1v1 prompts for a game nickname on first entry; Edit username
changes it later. Use a fictional nickname, not personal information.
Names are case-insensitively unique and 3–18 letters/digits/underscores.
Changing a username keeps the same profile ID and existing ranked results.
Named profiles appear on the leaderboard even before the first ranked win.
Collection has Deck 1, 2 and 3. Select a slot, choose eight distinct cards,
then Save & Done. The selected slot is used for practice and online play.
Completed drafts are retained locally when switching slots; incomplete
drafts are discarded. The selected slot and all saved decks sync to the
existing private Players sheet. If online saving fails, the game reports
the failure; retry or return to the menu using the local save.
The server validates deck slots and names. Existing profiles are extended
in place; no sheet schema change or reset is needed.

LIMITATIONS
Profile identity still depends on the existing browser-stored credential.
A different browser/device, private browsing, clearing storage, or an
embedded browser that blocks storage may lose access to that profile.
There is no cross-device login or account recovery. Cloud deck storage
is restored only when the same profile credential is available.
Live Apps Script deployment and Google Sites iframe persistence are not
verified. Syntax checks and simulated server and local-save tests passed.
Original roster and Cards.gs are byte-for-byte unchanged.
