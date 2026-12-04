# Pen Fight 3D

Flick your pen, knock the other pens off the desk — 2 to 6 players, last pen standing wins the round. React Three Fiber + Rapier physics, online play over Firebase Realtime Database.

## Run locally (no Firebase account needed)

```bash
npm install
npm run emulators   # terminal 1: local Firebase auth + database
npm run dev         # terminal 2: the game
```

Open the game in a few browser tabs → **Host a room** (pick 2–6 players) in one, then **Join** it from the room list (or by its 5-letter code) in the others. Everyone presses Ready; a full room starts by itself, or the host can start early with 2+.

**Local play** needs no Firebase at all: 2–6 seats on one screen, each a person (pass the device) or a CPU.

If ports 9099/9000 are taken, run the emulators on other ports and set `VITE_EMULATOR_AUTH_PORT` / `VITE_EMULATOR_DB_PORT` for `npm run dev` (and `AUTH_PORT` / `DB_PORT` for `npm run test:rules`).
`npm run test:rules` checks the security rules against the running emulator.

## Use a real Firebase project

1. Firebase console → create a project.
2. **Build → Authentication** → Get started → enable **Anonymous** sign-in.
3. **Build → Realtime Database** → Create database (any region, start in *locked mode*).
4. **Project settings → Your apps** → add a **Web app**; copy its config.
5. `cp .env.example .env.local` and fill in the values (`databaseURL` is shown on the Realtime Database page).
6. `firebase login`, then `firebase use --add` and pick the project.
7. `npm run deploy`: builds, uploads `database.rules.json` and hosts the game on Firebase Hosting.

## How online sync works

- Rooms have numbered **seats** (`rooms/{code}/seats/{slot}`); joining claims a free seat in one atomic write, and the rules reject a seat someone else already took.
- The host keeps the room's entry in **`lobbies/{code}`** (the public room list) fresh; it disappears when the host leaves or drops.
- The shooter sends only their **move** (grab point, direction, power).
- Every screen simulates that move; when the pens settle, the shooter sends the **result** (final pen positions + who fell) and the others snap to it, so screens can't drift apart.
- `control/{match, round}` keeps every screen on the same round; anyone can press *Next round* / *Rematch*; the host can go *Back to room* so new players can join.
- If someone leaves mid-match their pen is out and the rest play on.
- You can join a room mid-game: you get a seat right away (`joinAt`) and wait, picking a pen, until the next round starts. `control` carries the scores and last winner so you catch up.
- When everyone in the room (2+) is ready, a 5-second countdown starts the match; the host picks how many round wins take it (`winsNeeded`).

Code: `src/net/online.ts` (rooms + sync), `src/net/lobby.ts` (room list), `src/net/firebase.ts` (init), `database.rules.json` (security).
