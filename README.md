# Pen Fight 3D

Flick your pen, knock the other pen off the desk. React Three Fiber + Rapier physics, online play over Firebase Realtime Database.

## Run locally (no Firebase account needed)

```bash
npm install
npm run emulators   # terminal 1: local Firebase auth + database
npm run dev         # terminal 2: the game
```

Open the game in two browser tabs → "Play online" → create a room in one, join with the code in the other.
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

- The shooter sends only their **move** (grab point, direction, power).
- Both screens simulate that move; when the pens settle, the shooter sends the **result** (final pen positions + who fell) and the other screen snaps to it, so the screens can't drift apart.
- `control/{match, round}` keeps both screens on the same round; either player can press *Next round* / *Rematch*.

Code: `src/net/online.ts` (rooms + sync), `src/net/firebase.ts` (init), `database.rules.json` (security).
