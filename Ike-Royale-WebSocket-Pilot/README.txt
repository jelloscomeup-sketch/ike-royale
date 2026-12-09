IKE ROYALE — WEBSOCKET PILOT
Based on Ike-Royale-Usernames-and-Decks.zip. No new student names or portraits
are sent to the Render backend. Existing roster and card data are unchanged.
Use only on authorized networks, for your approved audience. Keep backups.

1. Extract the ZIP. Upload ONLY the render-server folder to your existing
GitHub repository (or a separate private repository). It contains server.js,
engine.js, cards.json, package.json, test.js. The cards.json has gameplay
stats only, not portraits or student names. Do NOT commit apps-script files,
Google Sheets data, profile credentials or the private shared secret.

2. Render: create a Web Service, not a Static Site. Use the GitHub repo and
main branch. Language Node, Ohio, Root Directory render-server (if uploaded
as that subfolder), Build Command npm install, Start Command npm start,
Free instance for testing. Under Environment Variables set IKE_WS_SECRET
using Render's Generate button (or a private random value >=32 characters).
Keep that value private and copy it locally for step 3. Deploy. Visit the
HTTPS service URL: it should show {"ok":true,...}. This is a backend, not a
playable website. No need to install Node on your laptop.

3. In your EXISTING Apps Script project, open Project Settings > Script
Properties. Add IKE_WS_SECRET with exactly the same value as Render. Keep
IKE_DB_V2 and other existing properties unchanged. Do NOT run setup again.

4. Replace (do not append to) Code.gs and Index.html using the apps-script
folder. Keep the original Cards.gs. A copy is provided for recovery only;
there should be just one CARD_STATS declaration across all .gs files.
In Index.html search for YOUR-RENDER-SERVICE. Replace the whole URL with
wss://YOUR-ACTUAL-SERVICE.onrender.com/ws using your actual Render hostname.
Never paste the shared secret into Index.html or send it in chat.

5. Save. Deploy > Manage deployments > edit existing web app > New version
> Deploy. Keep access limited to the approved audience. Keep your existing
Google Sites embed and URL. Test the existing Apps Script URL directly first.

6. Test in two authorized browsers/devices with distinct profiles. Start with
Friendly 1v1. Then test Find Ranked Match, deploying cards, finishing a match
and verifying the leaderboard. Test refresh and saved decks. Check the ping
indicator. If the connection fails, inspect Render logs and normal browser
console errors. Network permissions must allow the service and WebSockets.

WHAT CHANGED
Persistent WebSocket connection; 20 Hz target simulation and 10 Hz target
snapshot pushes; immediate placement marker; movement interpolation; ping;
queue and private rooms; reconnect attempt with 30s disconnect grace.
Apps Script still owns the existing profile IDs, deck data and leaderboard.
A short-lived signed ticket authenticates a connection, and signed match
receipts are submitted by either client to Apps Script. Duplicate receipts
are idempotent. Ranked games are queue-only; private rooms are friendly.

LIMITATIONS
This is a development pilot. The simulation and fake-socket integration
were tested locally, not on live Render, Google Sites, or two physical
phones. Actual WebSocket latency is unmeasured. Render's free service can
sleep and in-memory matches/undelivered receipts are lost on restart. A
ranked result may not save if neither client relays the signed receipt
before the server restarts or the receipt expires. Receipt retries are
best-effort. Existing saved profiles depend on the same browser credentials;
no cross-device recovery. This is not production-grade anti-cheat; alternate
accounts and match fixing remain possible. The server's target update rate
is not a guaranteed network or rendering frame rate. Input prediction here
is an immediate visual placement marker, not full speculative simulation.
No school filter circumvention is implemented.
