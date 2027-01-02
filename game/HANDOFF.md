# Biathlon Manager: how to work on this game

For a fresh Claude chat taking over. Read all of it once, then start on what the user asks. Don't re-explore the codebase first; open only the files the request needs. Your memory folder holds a few more notes on single topics. When two things disagree, the user's latest word wins, then the code, then this document.

Written 2027-01-02. Branch `typescript-game`, last pushed commit `6265747`. Nothing was left half-done.

## 1. What it is

A biathlon management simulation in TypeScript that runs in the browser on the user's own computer.

- **Career mode:** coach a nation through seasons: training, scouting juniors, staff, goals, World Cup and IBU Cup races.
- **Ultimate Team:** a club built from cards: packs, trades, loans, auctions, a knockout cup, retired athletes, The Lab.
- **Quick Race:** a single race.

Races are watched in 3D. The user gives orders (Recover, Hold, Attack, Auto) and by default does the shooting; the final sprint and the big climb can be played too.

The user plays it a lot and sends requests from what they see, often with a screenshot and several things in one message. Count the requests and do every one.

## 2. How to work with the user

- **Bugs and things they asked for:** just do them. **New ideas and real design decisions:** ask first, with two to four concrete options and a recommended one. Don't add extras they didn't ask for.
- **"Top 3 suggestions":** give ideas only, built on what is in the game, each with what changes for the player. Wait for their pick.
- **Commit and push only when they say so.** After finishing, ask once whether to push. "Yes, push it" covers that work only.
- Close with a short, plain summary of what they will notice in the game. No file names or code talk unless asked. Say what wasn't checked.
- If they ask "why did X happen", read the code and their save and give the real reason before changing anything.
- If a request would have a side effect they may not expect (balance, existing careers), tell them.
- Test efficiently: they have asked for less and lighter testing.
- Don't start subagents unless they ask. Use they/them for people.

## 3. Taste: what they like and dislike

**Likes**
- Realism with some randomness, a calm and immersive feel, clean and professional looks like a TV broadcast.
- Simple decisions that are easy to understand and matter. Options always one click away.
- Small numbers added to what is already there.
- Full country names where there is room; names never cut off; the little "i" beside athletes wherever it makes sense.

**Dislikes**
- Explaining text on screens, subtitles, labels that state the obvious, athlete quotes on race cards, needless notifications.
- Busy panels with parts, bars and switches; long stat bars; the same flag or label twice.
- Anything gimmicky, arcade-like, too technical or AI-looking. Shooting, sprint and climb are part of the race, never "mini games", and always optional.
- Buttons that look disabled but aren't, or greyed-out options without a reason.
- Nation colours that overwhelm.

## 4. Decisions already made (don't undo)

**Race screen**
- The main 3D race screen is the only view. No map option, no Trackside switch.
- Speeds are Auto, 1× and 15× only. Crowd and shot sounds only at 1×, never sped up.
- Every own athlete has Recover / Hold / Attack / Auto. Picking a pace takes them off Auto.
- After each shooting the panel with targets and shot times shows once, on Auto as well, then goes and doesn't come back.
- Shooting starts within 3 seconds of the athlete being in position on the mat. Coming into the range is a normal part of the race screen, never a skippable clip.
- The view stays on an athlete until 1–2 s past the timing line after shooting, unless another own athlete has to shoot. It never cuts to an athlete on Auto for their shooting, unless the scope is on for them.
- Don't show whole penalty loops in big moments. Misses in the replay are plain flat black circles.
- Live feed: no favourites who are out of it, nobody "dropped", nothing before it is seen in the picture. Live places change slowly.
- Once all own athletes have finished, the race ends after 5–10 s. Time trials don't slow down for the top athletes.
- Misses are written x+y or x+y+z+q without the word "Misses". Race-day condition is −5 to +5, for own athletes only.
- Relays: a miss is a red outline while spare rounds remain, full red only for a penalty.
- Lane 1 is next to the penalty loop. Bibs are white with the flag above the number. People look like a light sports cartoon.
- No skis to choose, no race plan, no debrief.

**Race rules**
- Hold keeps up with the main pack but never attacks or leads. Strong rivals follow attacks. Groups are more common than lone skiers.
- The coach never suggests anything slower than Hold on the last lap. Attack stays on to the finish.
- Shooting by hand must hit about as often as the athlete would alone, at every level and in every wind. It is hard because the rifle shakes, not because of luck. Waiting helps, but not too much; shots under 2 s are clearly risky; at least 0.8 s between shots.
- Wind: zero before the race, arrows to aim into the wind, sights can be changed on the athlete's card. No sights step before each shooting, no "wait for a lull".
- Nerves only show when something is at stake, and depend on experience.
- Relay bibs and favourites follow this season's relay standings, or team strength before the first relay.
- A startlist once seen stays as it is, and selections are kept.

**Career**
- True hit rates are never shown, only season percentages. Form is a number out of 100, no labels like "Tired".
- Traits exist only for scouted juniors and don't carry over to the team. Juniors' overalls aren't shown right away. Athletes with an unknown overall are listed last, alphabetically.
- Juniors never have exactly a current athlete's name. No Homesick trait. Scouting assessments are about 70% performance, 30% underlying.
- World Cup places follow last season's Nations Cup per gender, and the leader gets 6. Fields fill up to 95, going from 3 to 4 and 4 to 5 first, never to a 6th place.
- Only juniors (23 or younger) rated under 60 are held back from the World Cup; veterans under 60 may race.
- A nation without places can earn one with a top 6 in an individual IBU Cup race, and keeps it with a top 50 in the next two World Cup weekends.
- World Cup athletes stay out of IBU Cup relays. Juniors fill in, except in the week of the Junior Worlds.
- The player picks focus weekends and a down week before week 1 and confirms. After that only resting changes. The plan should keep athletes out of the yellow without resting them by hand.
- Goal bonuses are given but not shown. The gold challenges stay as hard as they are. Sponsor rewards are at most +5.
- Coach labels: Exceptional (1–4 athletes), Very strong (5–6), Good (7–8).
- HQ stays plain: no "Best 1st" line, no training label. Teams to Beat shows countries, points and flags with +/−.
- Dual citizens are never established World Cup athletes, except Lotte Lie and Florent Claude.

**Ultimate Team**
- Real athletes, retired ones of all levels too, rather than made-up ones. No Russians or Belarusians. Real photos where there are any.
- Releasing an athlete costs coins. Five loans a season. Wage limit 1200 in the IBU Cup league, 3600 in the World Cup league. Rival clubs are mainly, not only, from their home country.

**Turned down or shelved: don't build or suggest again unasked**
- The Pro Biathlete mode (kept on branch `pro-biathlete`).
- Large projects ("not interested in the big ideas right now").
- Traits or perks for team athletes, rival coaches commenting, home visits to juniors.
- Season album, venue history, fog delays, an Olympic cycle, training partners, "?" help on each page, an Ultimate short tour, relay specialists, a practice range, head-to-head for the last start spot, shift gears, season finale night.
- Offered and never answered: capping race-day skiing at 99. Leave it unless they bring it up.

## 5. Safety rules

- **The user's saves** are in `C:\Users\charl\BiathlonManager\game_saves\`. Never write, delete or test there. Reading is fine, for example to explain something in their career.
- **Port 8017** is the user's running game. Never stop it. Test on 8019.
- **Old saves must keep working.** When the save format changes, add a step in `src/career/upgrade.ts` (career), and make sure existing Ultimate clubs still load.
- Leave alone: `Webscrape_data.qmd`, `Season_history.R`, the csv files in `data/`, `.claude/settings.local.json`.
- Everything is in OneDrive. Delete nothing you didn't make without asking.
- Downloads need the user's OK. Keep their name, email and project out of requests to outside sites. biathlonresults.com needs a login now; don't try to get around it.
- No `git stash`, no force push, no skipped hooks. Run `git status` before editing and before committing: another chat may be working in the same folder.

## 6. Where things are

All paths from `game/`.

| Place | What |
|---|---|
| `src/race/` | Race rules, no screens. `simulate.ts` the race, `groups.ts` packs, `legs.ts`, `aiming.ts` rifle, `wind.ts`, `climb.ts`, `coaching.ts` orders, `live.ts` what the live screen shows at a moment, `nerves.ts` |
| `src/career/` | Career rules. `blocks.ts` training, `calendar.ts`, `season.ts`, `scouting.ts`, `objectives.ts` and `week_goals.ts`, `standings.ts`, `staff.ts`, `upgrade.ts` old saves |
| `src/ultimate/` | Ultimate Team rules |
| `src/ui/race.ts` | The race screen: athlete cards, shooting panel, live box, buttons |
| `src/ui/trackside/` | The 3D picture: `view.ts` cameras, `scene.ts` surroundings, `figure.ts` and `people.ts` athletes, `paths.ts` who is where |
| `src/ui/range_scene.ts`, `climb_scene.ts`, `sprint_scene.ts`, `zero_scene.ts` | The parts you play yourself |
| `src/ui/career/`, `src/ui/ultimate/` | Their screens |
| `src/core/` | Ratings, data, random numbers, helpers |
| `web/game.css`, `../www/css/app.css` | Styles (both are used) |
| `dist/game.js` | The built game; it is committed |

How screens work: functions return HTML text through the `html` tag, and `render()` changes only what differs. A click is `data-do="name"`, handled in `on({ name(...) {} })`, which gets the element's other `data-` attributes. The running race is the object `now` in `src/ui/race_state.ts`.

Code style: short, plain English comments that say why; small functions; no dead code; reuse the helpers in `core/util.ts` and `ui/parts.ts`. American spelling on screen.

## 7. Editing, building, testing

Use the Bash tool, from `game/`. There is no npm or node project: Deno and esbuild come with RStudio.

**Build and check, after code changes (a few seconds)**

```bash
bash tools/test/check.sh
```

Good means the only output is the `dist/game.js` line. CSS changes need no build.

**Several edits at once:** write a small Python script in the scratchpad and run it with `python -B`, using `tools/test/ed.py`. Each old text must occur exactly once, and line endings are kept:

```python
import sys; sys.path.insert(0, "tools/test"); from ed import ed
ed("src/ui/race.ts", [("old text", "new text")])
```

**Try it in the browser**

1. `cp tools/test/launch.json ../.claude/launch.json`, then `preview_start` with the name `dev` (port 8019).
2. It uses its own saves in `C:\Users\charl\BiathlonManager\test_saves\`. Each start puts a fresh copy of a Lithuanian career there, named `zz_test`. In the page, `__now` is the state of the race.
3. Look at 1400×850 and at 1100×680.
4. At the end: `preview_stop`, then `rm -f ../.claude/launch.json`.

Click by script and take one screenshot per view. Define the helpers again after every page load:

```js
window.w=ms=>new Promise(r=>setTimeout(r,ms)); window.q=s=>document.querySelector(s); window.errs=[]; addEventListener('error',e=>errs.push(e.message));
window.b=re=>[...document.querySelectorAll('button,a,label,[role=button]')].filter(x=>x.offsetParent).find(x=>re.test(x.textContent.trim()));
window.till=async s=>{for(let i=0;i<60;i++){if(q(s))return q(s);await w(200)}throw s};
```

- Into the career: `[data-do=home_career]` → `[data-do=career_load]` → `[data-do=career_open][data-name=zz_test]`, wait for `.hq-go`.
- Into a race from there: `.hq-go` → Confirm, if asked → `[data-do=team_race]` → `[data-do=race_go]` → `[data-do=zero_coach]` → `[data-do=start_pause]`.
- One script must finish within 45 s. Navigate in a call of its own. If the pane is hidden its timers are slow, so show it first.
- Also look for "undefined" or "NaN" on screen, cut text, and anything in `errs`.

**Balance checks.** Run these when the rules changed, in parallel, once at the end (about 20 s):

- `tools/play_seasons.ts LTU 3 5 <out.json>`: career, training, scouting
- `tools/check_shooting.ts`: after any change to the rifle, wind or calm; look at the "by wind" lines
- `tools/check_climb.ts`: the big climb
- `tools/play_ultimate.ts 2 3`: Ultimate Team

For a rule, a small script that calls it directly and prints numbers finds more than clicking does. Compare before and after, and give the user the figures when balance changes. How it feels to them outranks a simulation.

**Commit, once told to**

```bash
git add dist/game.js src web/game.css ../www/css/app.css
git commit -F <message file>
git push
```

Add any other file that belongs to the work. The message is one line listing what changed for the player, then a blank line and the co-author line the chat's own instructions give.

## 8. A good round

1. Read the request and the screenshot; list every point.
2. Find the code with a targeted search and read only that part.
3. Fix the cause, not just the one case shown, and look for the same problem on sister screens (relay, Quick Race, Ultimate Team, small window).
4. Build, then try it once in the real game.
5. Clean up what you made for testing, check `git status`, summarise plainly and ask whether to push.

To save context: no whole-file reads of `race.ts`, `view.ts` or the CSS files, cut long lines in search output (`| cut -c1-300`), and batch browser steps. Start a new chat after a few large requests, and update this document when a decision here changes.
