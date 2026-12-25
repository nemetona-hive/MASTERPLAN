---
name: page-analysis
description: Analyse any MASTERPLAN page's code (new, finished or changed since its last report) for bugs and efficiency, on desktop and phone, and report measured, ranked findings; apply them only after the user says go. Use when the user invokes /page-analysis, asks for a deeper analysis, names a page to analyse or check again, says a page is finished, asks for the shared code or the mobile view to be analysed, or says to apply the findings.
---

# Page analysis

The argument is a page id (`home`, `pattern-layout`, `symmetric-layout`,
`concrete`, `gypsum`, `pipe-wrap`, `golden-ratio`, `guider`, `timesheet`, or a
newer one in `PAGES` in `config.js`), `shared` for the code every page uses, or
`mobile` for the phone layout across all pages. With none, ask which.

<goal>
Find what is wrong on this page, then make it do the least work with the least
code for the same behaviour, on a desktop and on a phone.

The user does not read this code: Claude maintains it. So human readability is
not a reason to keep or reject anything. Dense expressions, inlined one-use
helpers, merged state and long functions are all fine. What still matters is
that the next Claude session can change the page safely, which is why tests,
data contracts and the reason behind a non-obvious rule stay.

This is a small calculator app served as static files. A job is a few dozen
rows, but a layout drawing can hold thousands of segments, and a phone is far
slower than this machine. So measure before you claim a gain, and measure the
phone layout too. On MONEYFLOW, where this method comes from, the bugs were
worth far more than the speed. "This page is already efficient, here is the
little that is left" is a good result.

MASTERPLAN is the only one of the three apps with a phone layout. A page is not
analysed until it has been analysed there as well.
</goal>

<start>
Reports live in `_temp_masterplan/page-analysis/`. That folder is gitignored, so
it may be empty; carry on without it if so.

- **Unfinished page.** If the user or project memory says the page is still
  being built, say so and stop, unless this request says it is finished or asks
  anyway. Trimming a page that is about to change is wasted work, and what looks
  unused may be waiting for its other half.
- **First time.** Search the other reports for the page's name: they may have
  left leads for it. `docs/ui-critique-2026-09-27.md` may too; check each point
  against today's code.
- **Checked before.** Read its report first. Take what changed from
  `git log <last commit in the report>..HEAD` on its files, analyse that and
  whatever it touches, and leave the Skip list closed unless its reason no
  longer holds. Add a dated section to the same report.
- **`shared`.** `shared.jsx`, `App.jsx`, `Nav.jsx`, `useProjects.js`,
  `Visualization.jsx`, `Controls.jsx`, `components/` and `utils/` used by more
  than one page, `simulation.js`, `config.js`, `themes.js`, `index.html`, the
  base and shell styles, and `scripts/`. Start from the "Shared-layer
  candidates" of every report. A change here can break any page, so each one
  names the pages it reaches and is tested on them.
- **`mobile`.** `80-mobile.css`, every other `@media` and `@container` rule, the
  callers of `isMobileViewport`, `canHover` and `isKeyboardFocus`, the drawer,
  the fixed result bar and the dialogs. Run the phone section below on every
  page.
</start>

<scope>
In scope: the page component, its dialogs and hooks, its `src/utils` helpers,
its part of `simulation.js` and `config.js`, its CSS, its validator and route in
`scripts/local-dev-server.js`, its printed sheet, and its tests. Follow the
page's imports, and find each file's owning topic in the table of
`MASTERPLAN_DEVELOPER_GUIDE.md`.

Read all of the page's own code before judging any of it. In shared modules,
read only the functions this page calls.

Read what `scripts/layout.mjs`, `scripts/journeys.mjs`,
`scripts/check-style-contract.js` and `scripts/audit-ui.js` say about the page
too: they and the tests hold class names and ids a clean-up could remove.
</scope>

<look_for>
- Runtime: what one keystroke, one slider drag, one fold, one hover or tap, one
  page switch, one resize or rotation and one idle minute each cause. Count
  renders, effects, `matchMedia` calls, layout recalculations, project saves and
  repeated derivations. Costs seen in this family of apps: `matchMedia` asked
  once per drawn segment, building an `Intl` formatter for every value, and an
  endless animation that repaints even when invisible (the menu's
  hidden ring did, on every page).
- State: values stored that could be derived, effects that only copy state,
  effects that trigger another render, memos whose inputs change every time.
- Code: dead branches, unused exports, props and CSS; the same logic written
  twice; handling for a case an earlier layer already rules out. Compatibility
  for an old project shape goes only if no file under `_personal/projects/`,
  `.trash/` included, still has it, and `docs/` does not promise it.
- CSS: rules that never match at any width, are always overridden, or repeat a
  token recipe. A rule that looks overridden at 1440px may be the only one at
  390px.
- Correctness: wrong results, lost edits, races, stale closures, rounding. Bugs
  outrank every efficiency finding, and a wrong quantity to buy outranks every
  other bug.
- Tests: behaviour a proposed change touches that no test would catch.

Try each of these that can apply, in a browser or a test, instead of judging it
from the code:

- Screen, printed sheet and Copy disagree about a figure, or a renderer derives
  one the report model should own.
- A half-typed value acts at once, clicking into a field and out counts as an
  edit, or a comma decimal, a minus sign, 0 or a blank is read wrongly.
- Floating point buys one bag or board too many, or rounding happens twice.
- A preset stays named after the fields stopped holding its values, or a saved
  preset list loses fields.
- Undo reaches another page, room or project, or a button that adds, removes or
  replaces something has no Undo.
- An edit made just before leaving the page, switching room or closing a
  project is lost, or saved into the wrong project.
- Leaving a page and coming back drops a value that should be a draft.
- A half-filled form shows zero, or a result, for something not yet known.
- A very large figure overflows its card, or a huge dimension stalls the
  simulation.
</look_for>

<phone>
The mobile layout is width ≤ 768px, or height ≤ 500px at width ≤ 950px
(`MOBILE_MEDIA_QUERY`). The columns already stack at ≤ 1024px, and the sidebar
collapses at ≤ 1280px. `docs/layout.md` holds the rules; read it first.

**The gates see only part of it.** `npm run layout` judges every page at
desktop, 360×800 and 844×390, but empty, with the menu drawer shut, and its
dialog and print checks are desktop only. `npm run test:browser` visits seven
widths but checks only page overflow, header collision, unnamed inputs and a few
journeys. So a green run is not evidence about a filled page, the drawer or a
dialog on a phone: probe those.

Probe in a context with `isMobile: true` and `hasTouch: true`, at 320×740,
360×800, 390×844, 844×390 (landscape) and 390×500 (keyboard open), plus 800 and
1024 for tablets, in both themes. Try:

- Anything wider than the screen, clipped text, or a box scrolling sideways,
  with very large figures and long names typed in.
- The fixed result bar covering the last field, button or the focused input,
  and `--result-bar-height` staying right after a remount, rotation or project
  switch. Inline styles outrank the bar's rules.
- A tap that leaves hover, a tooltip or a highlight stuck, or a thing that can
  only be reached by hover.
- A vertical swipe that moves a slider, chart, drawing or 3D view instead of the
  page, and a drag that scrolls the page instead.
- The soft keyboard: opening it where it was not asked for, the wrong keypad
  (`inputMode`), iOS zoom on a field under 16px, a dropdown or dialog that closes
  or moves when the viewport shrinks.
- The drawer: open across a rotation, breakpoint crossing or page change, taps
  reaching the page behind it, focus left inside it when shut.
- Dialogs: fit in 500px of height, scroll inside, close by scrim and button.
- Touch targets, control heights and painted contrast, which only a probe
  measures here. `docs/layout.md` says which controls take which step on mobile.
- State that must not depend on the width: rotating or resizing must not lose a
  value, fold a section the user opened, or overwrite the desktop sidebar choice.

Chromium with touch is not an iPhone. Say so for anything that turns on Safari
(`dvh`, safe areas, keyboard, focus zoom) and list it for the user to try on the
phone.
</phone>

<keep>
These hold because breaking them costs real data or repeats settled work:

- `_personal/projects/` is real user data. Reading it for shapes and sizes is
  fine. Never write to it, and never send a write to the server on port 3005,
  which may be running from login. Never stop that server either. Do not copy
  real project names or figures into a report.
- `config.js` is tracked, and `/api/save-defaults` rewrites it with no backup.
  Browser probes use `scripts/browser-server.mjs`, which answers it with a no-op.
- Validation, the simulation caps, atomic writes, project autosave ordering,
  undo and the local-request guard are behaviour, not overhead. Simplify one
  only with a test proving the case it covers still works.
- Theme tokens, the control tiers and size scale, type tokens, report models and
  CSS source order.
- Comments are stripped from both bundles, so they cost nothing to download.
  Keep the ones stating a contract or a trap. Delete those that narrate the code
  or its history.
- Pages stay siloed. When another page has the same code, record it under
  "Shared-layer candidates" instead of building an abstraction now. The `shared`
  round is where those are decided.
- The page's design and features. This is a check of the code, so nothing is
  restyled, added or dropped; something worth raising goes in the report as a
  question.
- Settled, so do not propose again: anything a `docs/` topic marks "Kept",
  "decided" or "Deliberately not", the guide's Lighthouse notes, and the
  decisions in project memory. Read what the page's topic and memory say before
  proposing anything.
</keep>

<measure>
Measure the current page first, so every claim has a before.

- Render and effect counts: a throwaway vitest file. Tests run React's
  development build, so take counts from it, not timings.
- Interaction time: a standalone Playwright probe on the built bundle, served by
  `startBrowserServer()` with outside requests aborted. It has no project routes;
  stub `/api/projects` with `page.route` when a project must be open, as
  `journeys.mjs` does. Report the median of repeated runs, desktop at 1x CPU and
  the phone context at 4x.
- Pure helpers: a throwaway vitest file, or plain node on a copy.
- Idle cost: main-thread time per second with nobody touching the page, against
  another page, on both layouts.
- Unused CSS: `npm run audit:ui -- --unused` for classes. For declarations, in
  every state of the page (every width above, both themes, hover, focus, open
  dialogs and drawer, empty, invalid, very large figures, print), remove each in
  turn and see whether any resolved style moves.
- Code size: the page's minified bytes and CSS bytes, and `npm run perf:check`.

Try the changes in a scratch checkout (`git archive HEAD`, with `node_modules`
linked), so the plan rests on a draft that ran and the user's app stays as it
is. Save it as a patch beside the probes.

Keep each probe to about a minute and run independent parts side by side. Keep
probes in `_temp_masterplan/page-analysis/probes/` and adapt what is there. A
vitest probe must sit in `tests/` to run, so move it out when done, and it must
write no tracked file. Screenshots for the user go in
`_temp_masterplan/page-analysis/`, never `/tmp`.
</measure>

<findings>
While reading, note every candidate, including small and uncertain ones. Then
check each against the code and the measurements, and sort it:

- **Do**: it fixes a bug, removes measurable work, or removes code with
  identical behaviour.
- **Skip**: it adds code for a gain nobody can measure, or its risk outweighs
  the saving. Keep these in the report with the reason, so a later session does
  not find them again.

Every finding names `file:line`, what happens now, the change, the evidence,
which layouts it touches (desktop, phone, both, print) and what could break.
Mark anything you could not confirm as unconfirmed.

<examples>
<example>
Do. `Page.jsx:210` — the take-off is built twice per render, for the card and
the details. Build once and pass down. Both layouts. Evidence: calls per
keystroke halve; less code. Risk: none, the model is pure and tested.
</example>
<example>
Do, bug. `Page.jsx:88` — at 360px the result bar covers the last field while the
keyboard is open. Phone only. Evidence: the probe's field bottom is below the
bar top at 390×500.
</example>
<example>
Skip. Memoise a summary row. Evidence: 0.3 ms per keystroke at 4x CPU. The memo
and its dependency list cost more code than the work they save.
</example>
</examples>
</findings>

<report>
Write `_temp_masterplan/page-analysis/<page>.md`: the baseline table (Today,
Draft, After, desktop and phone apart), Do findings ranked by value, Skip
findings, shared-layer candidates, what still needs a real phone, and an apply
plan that groups the Do findings into commits that can each be reverted alone.
This file is how a later session picks the work up, so it must stand on its own.

Change no source during the analysis. In chat, tell the user in plain language
what is worth doing, what they would notice, and what is not worth doing. They
leave engineering trade-offs to you, so recommend one plan and ask for a single
go-ahead. Only a visible or behavioural change needs its own question.
</report>

<apply>
After the go-ahead, work through the plan one commit at a time on `main`:

1. If the change touches behaviour no test covers, add that test first and see
   it pass on the old code. For a bug, see it fail first. A phone bug that jsdom
   cannot see gets its assertion in `scripts/journeys.mjs`.
2. Make the change. Do not weaken or delete a test or a check to get it through.
   A test that only asserts removed internals may go, and the report says so.
3. Run `npm run build` and `npm test`, plus `npm run audit:ui`,
   `npm run theme:check` and `npm run layout` when markup or CSS changed, and the
   phone probe when anything it covers did. Before a commit that removes CSS,
   compare the resolved cascade at every width, and when markup was rewritten,
   compare the HTML in the same states.
4. Commit the bug fixes first, each small enough to revert without the clean-up,
   each with the rebuilt outputs (`components.js`, `app.css`, `version.js`, the
   font subsets). The pre-commit hook rebuilds from the working tree, so keep
   only the commit being made in the tree. Look for comments and `docs/` lines
   that describe what you removed.

At the end, run `npm run verify`, repeat the baseline measurements, and add the
after column and commit hashes to the report. Revert a runtime change that shows
no gain and did not reduce code. Update the owning `docs/` topic if a rule
changed. **Never push**: a push here publishes the site, and the user decides
when. Say what is unpushed, and list what to click, on the desktop and on the
phone.
</apply>
