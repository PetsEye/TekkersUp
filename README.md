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

## Training features

- **Set targets and auto-end.** Pick Open / 5 / 10 / 20 reps before a set. A target set ends itself on the last
  rep; an open set ends about 20 seconds after the last rep, and a set with no reps stops after 60 seconds.
- **Rep replay.** The report plays skeleton replays of the best and weakest rep side by side. Frames are 12 joints
  each (`src/lib/replay.ts`, `ios/TekkerSup/Analysis/Replay.swift`); no video is stored, and only two reps per
  session keep their frames.
- **Weekly goal, streak and personal bests.** The Train screen shows sessions this week (Monday to Sunday) against
  the goal set in Settings. Reports badge a best score, fastest shot, most reps or first perfect set.
- **Share card.** "Share result" on a report or battle result renders a 4:5 image and opens the share sheet
  (the web falls back to a PNG download).
- **Technique trends.** Filter the Log by drill to see each metric's average per set against its target band.

- **Framing check.** Before a set, live chips show whether the whole body is in frame, side-on, and at a good
  distance (`src/lib/framing.ts`, `ios/TekkerSup/Analysis/Framing.swift`).
- **Left and right foot.** Drill rows show the average of the last three scores per foot and the gap between them.
  Best/Last tags and the report's "vs last" compare the same foot.
- **Coach note read aloud.** When a set has just finished and spoken cues are on, the AI coach note is spoken as
  soon as it arrives.

## AI weekly plan

"Build my plan" on the Train screen calls `POST /api/plan` (same server and key as the coach). It sends, per drill,
the session count, last and best score, days since last trained and the latest metric averages, and gets back one
session per weekly-goal slot with a drill, rep target, focus and cue. Sessions tick off as matching drills are
trained, and "Start session N" opens the drill with that rep target. The plan is stored on the device.

## Player Pro and AI coach chat

The Coach tab is the paid tier: $20 per month. It opens a chat with Claude that knows the player's recent scores,
weakest metrics, kicking foot and weekly goal. The reply can include a drill, and the drill arrives as typed data:
pitch size, goals, cone, player and ball positions, zones, arrows, steps and coaching points. The app draws that
data with its own renderer (`src/components/DrillSchematic.tsx` on web, `DrillSchematicView.swift` on iOS). The
model is never asked for SVG, HTML or executable code, so nothing it returns is run.

- Endpoint: `POST /api/chat` in `server/coach.ts`, next to `/api/coach` and `/api/plan`. It uses the same key,
  rate limit and optional Supabase sign-in check.
- Chat history: the last 12 messages. Context: recent drill ids, days ago, scores and the metrics most often out
  of range. No video, email or names are sent.
- Saved drills: "Save drill" stores the blueprint on the device and adds it to My drills in Library. "Train with
  camera" starts the catalog drill that the model set as `trackedDrillId`, so the camera can score technique.
- Billing: set `VITE_STRIPE_PAYMENT_LINK` to a $20/month Stripe Payment Link. iOS reads an optional
  `StripePaymentLink` key in `ios/project.yml`. Without a link, Pro unlocks on the device for preview and the UI
  says so.
- Before charging players, add a Stripe webhook and store the subscription status server-side, then check it before
  serving `/api/chat`. The current entitlement is a local preview flag, not a payment check.

## Accounts and sync (Supabase)

Without configuration the apps use on-device accounts, as before. To turn on cloud accounts and sync:

1. Create a project at supabase.com and run `supabase/schema.sql` in its SQL editor.
2. Web: set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env.local` (see `.env.example`).
3. iOS: set `SupabaseURL` and `SupabaseAnonKey` in `ios/project.yml`, then run `xcodegen generate`.
4. Coach server: set `SUPABASE_URL` and `SUPABASE_ANON_KEY` so only signed-in players can call it.
5. In Supabase > Authentication > URL Configuration, set the Site URL to the web app's address, so
   confirmation and password-reset links land there.

Sessions merge by id across devices (deletes sync too); settings and the weekly plan are last write wins.
Code: `src/lib/sync.ts`, `src/lib/useCloudSync.ts`, `ios/TekkerSup/Store/CloudSync.swift`.
Sessions already on a device are uploaded to the first account that signs in there.
