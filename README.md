# Classroom Games: Pen Fight 3D + RC Sumo

Two games on the same classroom desk, picked from a launcher (each is its own lazily loaded chunk):

- **Pen Fight**: flick your pen, knock the other pens off the desk. 2 to 6 players, last pen standing wins the round.
- **RC Sumo**: drive small RC cars and ram the others off the desk. 2 to 6 cars, local (keyboard/touch + CPU) or online.

React Three Fiber + Rapier physics, online play over Firebase Realtime Database (Pen Fight) and WebRTC (RC Sumo).

## Run locally

```bash
npm install
npm run dev
```

**Local play** needs no Firebase at all: 2–6 seats on one screen, each a person (pass the device) or a CPU.

**Online play** needs a Firebase project (below) with its config in `.env.local`. Open the game in a few browser tabs → **Host a room** (pick 2–6 players) in one, then **Join** it from the room list (or by its 5-letter code) in the others. Everyone presses Ready; a full room starts by itself, or the host can start early with 2+.

## Set up Firebase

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

## RC Sumo online (WebRTC)

RC Sumo is real-time, so it doesn't send every move through Firebase:

- **The host runs the match.** Its screen simulates every car for real, decides knock-outs and scores, and writes the match state to `rcRooms/{code}/game`.
- **Guests send only their controls** (throttle, steer, a boost counter) ~30 times a second, and get a **snapshot** of every car ~30 times a second.
- Guests simulate too, so their own car reacts instantly. Snapshots pull the other cars toward where the host will have them by the time the guest's keys arrive; your own car is left alone while you drive on your own and gets a gentle position fix only while it's touching another car (eased in and out). Corrections slide on screen instead of jumping.
- **Sync setting** (the host picks it in the room, stored in `rcRooms/{code}/sync`):
  - **Own car** (`own`, the default): each player's screen is the truth for their own car, and nothing pulls it back. Guests send their car's state with their controls; the host passes it on in its snapshots and decides knock-outs from it. Every screen still simulates hits, so they show up instantly, then each car slides toward its owner's version. Smoother for guests, but in a close fight at the edge the owner's screen wins.
  - **Host decides** (`host`): everything above.
  - Needs the `sync` rule in `database.rules.json` deployed (`firebase deploy --only database`); until then the room can't be switched.
- Data goes over a **WebRTC data channel** straight between the two devices (unordered, no retries). Firebase only carries the connection setup (`rcRooms/{code}/signal/{to}/{from}`).
- If a direct link can't be made in 7 s (strict mobile or school networks), that guest falls back to **relaying through Firebase** (`relay/in/{uid}`, `relay/state`, 10 a second). Slower, but no paid relay server is needed.
- Rooms are listed in `rcLobbies/{code}`. Everyone presses Ready and the match starts; the host picks wins needed and CPU cars. Players who join mid-match get a car at the next round; leavers sit out.

Testing tips (dev server only): `?as=Name` makes a page a separate player (so two `<iframe>`s in one tab can play each other), and `?relay` forces the Firebase relay instead of WebRTC.

Code: `src/rc/net/room.ts` (rooms, match mirroring), `src/rc/net/link.ts` (WebRTC + relay), `src/rc/net/sync.ts` (snapshots, smoothing).
