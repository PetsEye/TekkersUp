# TEKKERSUP

Soccer training tracker. The player props up a phone, the app tracks their body with pose detection, measures technique for each drill, and gives coaching pointers.

## Run

```bash
npm install
npm run dev     # open the printed URL on a laptop or phone (camera needs HTTPS or localhost)
npm run build   # type-check and production build
```

## How it works

- `src/lib/pose.ts` loads MediaPipe PoseLandmarker in the browser (runs fully on-device).
- `src/lib/analyzer.ts` turns landmarks into metrics (kicking knee angle, plant knee angle, torso lean, arm spread), detects strike cycles (cock, then extend), scores each rep, and builds the session report with pointers.
- `src/lib/drills.ts` holds the drill definitions and target ranges. Add a drill here and it shows up in Focus, Library and Reports.
- `src/lib/storage.ts` saves sessions and settings in localStorage for now.

## Notes

- Metrics are 2D estimates from a single phone camera. The side-on camera angle matters.
- Target ranges are first-pass coaching numbers and should be validated with a coach before they go to players.
- The iOS app should reuse the same drill and analyzer logic (port `src/lib` to Swift, or wrap it in a web view with Capacitor).

## AI coach

After each set the report asks `POST /api/coach` for a short coaching note from Claude. Only the set's numbers
are sent (scores, metric averages, recent history of the same drill): no video, no email, no names. The note is
saved with the session, so each set is only sent once. If the coach is unavailable, the rule-based pointers
still show.

- Code: `server/coach.ts` (handler), `src/lib/coach.ts` (web client), `ios/TekkerSup/Store/CoachClient.swift`.
- **Local dev:** copy `.env.example` to `.env.local` and set `ANTHROPIC_API_KEY`, then `npm run dev`.
  The Vite dev server serves `/api/coach`. The iOS Simulator uses `http://localhost:5173/api/coach`
  (`CoachAPIURL` in `ios/project.yml`; run `xcodegen generate` after changing it).
- **Deploy:** `cd server && npx wrangler deploy`, then `npx wrangler secret put ANTHROPIC_API_KEY`.
  Point the web app at it with `VITE_COACH_URL` and the iOS app with `CoachAPIURL`.
- Model defaults to `claude-opus-5-5`; set `COACH_MODEL` (e.g. `claude-haiku-5-5`) to trade quality for cost.
- Before going public: put the endpoint behind real user accounts. The built-in per-IP limit only stops casual abuse.

## Spoken cues

During a set the app speaks the countdown, a short cue after each rep ("Rep 3. 62. Check plant knee."), and
"Set complete". Toggle it in Settings or with the speaker button on the session screen. On iOS the cues play
with the silent switch on and duck the player's music instead of stopping it.
