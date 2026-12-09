IKE ROYALE — Room and Card Update
Based on Credit Update. Keeps existing roster, portraits, IDs, Angelo 7-elixir and Julius Royal Hogs.
Nolan: Lumberjack-inspired, Legendary, 4 elixir, 1000 HP, 256 scoring, .8s, Very Fast, no Rage or perk.
Dimitri: Mega Knight-inspired, Legendary, 7 elixir, 3993 HP, 268 scoring, 1.7s, Medium, no perk; area scoring, arrival 430 and leap 537.
Jayden: Mini P.E.K.K.A.-inspired, Rare, 4 elixir, 1390 HP, 755 scoring, 1.6s, Fast, no perk. Range/speed adapted to existing game.
Online mode initiates authentication as soon as profile loads, reuses socket, shows pending feedback, and waits longer for cold startup. Create retry returns existing waiting room. No guarantee of eliminating cold starts.
INSTALL: finish active matches first; back up files. Replace Code.gs, Cards.gs, Index.html in existing Apps Script project. Replace cards.json, engine.js, server.js in existing Render source directory; retain package.json and existing secrets. Do not publish Apps Script files or this ZIP to public GitHub. Deploy both services before playing. Keep Google Sites URL and script properties unchanged. Test on approved network.
TESTS: syntax validation, 961 matching stats, only 3 card records changed, raw roster preserved, simulated room creation retry/join, card HP and area scoring on arrival. Live browser and two-device latency not measured.
