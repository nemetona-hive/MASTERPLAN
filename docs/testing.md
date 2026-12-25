# Checks, and what each one can see

*Part of the [MASTERPLAN developer guide](../MASTERPLAN_DEVELOPER_GUIDE.md).*

## Checks

`npm test` runs the vitest suite (`tests/`), covering the layout maths in
`simulation.js`, the timesheet parsers, the number coercions, the shared
primitives and the nav. `npm run verify` runs everything, in order: tests, build, bundle budgets, the
style contract, theme contrast, the code inventory, the UI audit, lint, the
browser layout gate and the browser journeys.

| Command | What it guards |
|---|---|
| `npm test` | behaviour — parsers, layout maths, primitives, nav interaction |
| `npm run audit:ui` | hardcoded colour, a literal font family or weight, a word painted in an edge token, text dimmed with opacity, control edges/heights/hover recipes, dead CSS classes (`-- --unused` to list them), markup naming a class no stylesheet defines (`-- --undefined` to re-read the reviewed ones), JS/CSS breakpoint drift |
| `npm run lint` | stale hook dependencies, hooks called conditionally, names that stopped existing |
| `npm run layout` | where a box actually landed, what a word was actually painted in, which face drew it, whether a dialog keeps the keyboard — in a real browser |
| `npm run theme:check` | contrast ratios across all three themes |
| `npm run fonts:check` | `vendor/fonts/fonts.css` against the binaries: weights each file can draw, subsets, duplicate files, required letters ([type faces](theme.md#type-faces)) |
| `npm run perf:check` | download budgets for the two committed bundles |
| `npm run build` | rebuilds `components.js`, `app.css`, the icon subset and `version.js` |
| `npm run icon` | regenerates `masterplan.ico` and the installable app's PNGs — by hand, not part of the build |
| `npm run style:check` | load-bearing selectors still exist in `app.css` |
| `npm run analyze:code` | unreachable modules, unreferenced exports, unrouted pages |
| `npm run test:browser` | whole-app journeys in Chromium: presets, comma decimals, navigation, print stock, all pages at seven widths |
| `npm run dev` / `npm run watch` | local server on port 3005 / rebuild on save |
| `npm run deploy:check` | whether the live site is serving the build you have (network; not part of `verify`) |

### Minimum checks by change

| Change | Run before calling it done |
|---|---|
| Source logic, calculations or shared behaviour | `npm test`, then `npm run build` |
| CSS, theme, layout, controls or printed sheets | `npm run build`, `npm run audit:ui`, `npm run theme:check`, `npm run layout` |
| A font file, a face or a weight token | `npm run fonts:check`, `npm run build`, `npm run layout` |
| A page, route or user journey | `npm run build`, `npm run test:browser`, plus relevant unit tests |
| Deployment | `npm run verify`, then `npm run deploy:check` after pushing |

These are the minimum targeted checks. `npm run verify` remains the full local
gate whenever its runtime is proportionate to the change.

UI interaction is covered in four places, all jsdom. `tests/nav.test.jsx`
drives `AppNav` — roving focus, the collapsed strip, the portalled tooltip, the
mobile/desktop split. `tests/home.test.jsx` covers `SheetHome`'s cards and build
stamp. `tests/timesheet-grid.test.jsx` drives `SheetTimesheet` for the arrow-key
grid, and `tests/preset-dropdown.test.jsx` drives `SheetSymmetricLayout` and
`SheetSurfaceLayout` for the preset list — opening it, walking it, applying from
it, and the click paths that used to need two clicks.
`tests/field-undo.test.jsx` drives a real `NumInput` through keydown/input
pairs rather than `fireEvent.change`, because the module hangs on the order a
real edit arrives in — a test written with `change` would pass against a module
that could not work. `tests/doc-undo.test.jsx` drives `SheetTimesheet` through
its own buttons for the same reason: it asserts what a person gets back, not
what the store recorded. `tests/undo-buttons.test.jsx` renders the header pair
over a real page and covers the states it spends most of its life in — dead,
and dead again once the page is gone.

Every calculator page now has one. `tests/concrete.test.jsx` drives the two
area modes, the four-corner average, the armed reset and the take-off button;
`tests/golden-ratio.test.jsx` drives the phi series and the per-card save and
reset; `tests/pipe-wrap.test.jsx` drives the wrap length, the adjustments and
the slider lock; `tests/surface-layout.test.jsx` covers the three behaviours
that were named as uncovered — direction switching with its per-direction state
save, panel collapse, and `LayoutPanel`'s controlled / uncontrolled toggle.

They assert what somebody using the page would notice, not how it is built. The
arithmetic each page depends on is tested separately and pure; these check that
the page asks the right question and shows what comes back. Where a figure is
worked by hand in the test — the pipe wrap's circumference, the concrete bag
count — that is deliberate: a change to the formula fails here rather than
shipping a wrong cut.

`verify` going green still does not mean every page looks right. jsdom has no
layout engine, so anything that depends on a real box is asserted structurally
here and checked for real by `npm run layout`.

There is a skill for the UI half of this —
`.claude/skills/masterplan-ui-audit/` — which is the one to read when a check
fires and you are deciding whether it is right. It carries the exemptions and
their reasons, and the one failure mode that removes working styling: a dead
class is not the same as a dead rule.

`npm run lint` is ESLint, ported from MONEYFLOW and kept deliberately narrow:
the rules that catch a defect, none that have an opinion about style.
`eslint.config.mjs` explains each block, including why the four root classic
scripts are linted here and are not there. It is in `verify`, **not** in
`pre-commit` — that hook is about a second and stays that way.

Two rules are the reason it exists, and both are invisible in a diff.
`react-hooks/rules-of-hooks` found a real crash on its first run:
`LayoutVisualization` called three hooks before its early returns and six
after, so any layout the simulation could not use — an empty field, a surface
over the step cap — took the component from six hooks to three and back, and
React threw over the page. `react-hooks/exhaustive-deps` is a **warning**, not
an error: some stale deps here are deliberate, and a gate that fails on a
considered decision gets switched off rather than read. Lint currently reports
none; keep it that way, and fix the cause rather than silencing a warning.

`npm run layout` (`scripts/layout.mjs`) is the browser gate, and it exists
because **jsdom has no layout engine**: `getBoundingClientRect` returns zeroes,
a cascade conflict is invisible because nothing is painted, and `@media print`
never applies. It asserts what only a browser knows — where a box landed, what
colour a word was actually painted, whether a Tab press stayed inside a dialog —
across every page and both themes.

Every page is judged at three sizes: desktop (1440×900), phone (360×800) and
phone landscape (844×390), the last two with touch. Text in a disabled control
is not judged for contrast. What it still does not see: pages are visited empty,
the phone's menu drawer is never opened, and the dialog and print checks run at
desktop size only.

It is in `verify` and deliberately **not** in `pre-commit`: that hook is about a
second, and a browser launch does not belong between finishing a thought and
saving it. Run it directly after any change to layout, positioning, the control
scale, a theme, or the print sheet.

**Playwright is pinned to an exact version** (`1.65.0`), not a range, and that
is load-bearing: the browser build it drives must already be in
`~/.cache/ms-playwright`. Bump it and the next run fails with *"Executable
doesn't exist at chromium_headless_shell-…"* until `npx playwright install
chromium` downloads that build. The cache is shared with MONEYFLOW and
VLOGBOOK, and all three pin the same version (`chromium_headless_shell-1254`
since 2026-11-10), so one download serves them all. Move them together.

**It serves the app itself, statically, on an OS-assigned port** — it does *not*
use `scripts/local-dev-server.js`. That server exposes `/api/save-defaults`,
which can write explicitly saved preset libraries into `config.js`. The static
server answers that endpoint with a no-op so a browser gate can never mutate
tracked source. It also matches production, since Pages has no API either.

The contrast half is the part `theme:check` structurally cannot do. That one
compares token pairs out of `themes.js` — fast, portable, and blind to a colour
painted over a ground that is not a token, or to what `opacity` did on the way
to the screen. This walks real text nodes, composites the authored colour and
every inherited opacity over the nearest opaque ancestor background, and
measures *that*. On its first run it found `--text-subtle` painting the
navigation's inactive labels at 4.43:1 on graphite and 4.05:1 on verdant, and
`--accent` — gated as a 3:1 mark — drawing unit labels as words.

Its blind spot is **SVG text**. It reads a text node's CSS `color`, and SVG
text is painted by `fill`, so a diagram's words (Pipe Wrap's sum, the Guider
schematics, the layout labels) are sampled at a colour they are not drawn in.
Their contrast is unmeasured, before and after any change; keep their fills on
text tokens (`--text`, `--text-muted`) and check a new one by eye in both themes.

Test files run in parallel, so **no test may write a tracked file**, even to put
it back afterwards. `version.test.js` once rewrote the real `app.css` to prove
the build hash moves, and `css-integrity.test.js`, reading it at the same moment,
failed at random. `buildId(root)` takes a root for exactly this: probe a copy.

Git hooks live in `githooks/` and are wired by `core.hooksPath`, which
`npm install` sets via `prepare`. `pre-commit` fires on a staged change to `src/`, the classic scripts,
`index.html`, the manifest, `assets/`, `vendor/fonts/`, `scripts/`, `tests/`, `githooks/` or the
package and lint config. It rebuilds, refuses the commit if the rebuild moved a
committed output that is not staged (stage it and commit again), then blocks on
a UI audit error or a test failure. `pre-push` matters more here than in most repos:
GitHub Pages serves this tree directly, so a push **is** the deploy — the hook
refuses if the committed `components.js` or `app.css` no longer matches `src/`,
which is a staleness only visitors would ever see. Bypass either with
`--no-verify`.

Hooks first resolve the Git root and require Linux-native `node` and `npm`.
When a non-interactive WSL shell has neither, or resolves either under `/mnt/`,
they load `$HOME/.nvm/nvm.sh`; failure to select Linux tooling stops the hook
with a diagnostic. Windows npm must not run these WSL hooks because it can hand
`cmd.exe` a UNC worktree and make npm search from `C:\Windows` instead.

`undefined-class` is the mirror of the dead-CSS check and the half that finds
bugs rather than untidiness: an element whose class no stylesheet defines gets
none of the styling its name implies, and nothing else in `verify` looks that
way — tests assert structure, `theme:check` reads tokens, and neither reads
markup against CSS. It is a WARN, and two exemptions are automatic: a name the
suite selects on (a deliberate hook, and reading `tests/` for it keeps the
exemption honest) and a BEM anchor. Anything else goes in
`scripts/undefined-class-baseline.json`, which is an object of name → reason —
an exemption whose reason lives somewhere else is one nobody re-reads, and one
nobody re-reads just hides the check. A baselined name that later gets styled
or deleted is reported as `stale-baseline`, so the list cannot outlive what it
excused. Its *reason* can, though: nothing checks that a rule a reason cites
still exists (`result-card-val-sub` was excused by a selector long gone), so
read the reasons when touching what they describe.

Two of the audit's checks exist because **`theme:check` structurally cannot
make them**. It compares the token pairs somebody thought to list, and neither
of these is a pair anyone would think to list:

- **`text-in-edge-token`** — a word painted in `--border`, `--edge`, `--divider`
  or an alias onto one. A border token is tuned to be *just* visible as a line,
  so it is fine as a border and far under 4.5:1 as text; a pair test cannot tell
  the two apart, because what is wrong is which property the token is in. It
  resolves one level of aliasing first, which is what catches
  `--color-gray-light` — a name that says "grey" and *is* `--border`. A token
  mixed toward `transparent` is reported for the same reason: the thinned value
  is one the palette never cleared.
- **`text-dimmed-with-opacity`** — `opacity` thins text as well as its
  background, and the result is a colour no gate measured. There is no useful
  alpha between "no dim" and "unreadable", so the check has no threshold. Three
  things are exempt automatically — `:disabled` (WCAG exempts inactive
  controls), `opacity: 0` (hiding is not dimming), and `@keyframes` (a start
  state is not a resting state). Anything else says so at the site with
  `audit-ui: decorative` (paints no words) or `audit-ui: contrast-ok` **with the
  measured ratio**, and the marker has to sit on the declaration or the two
  lines above it — the window is tight so a marker cannot reach past its own
  rule. Inline `style={{ opacity }}` in JSX is checked too, since nothing else
  in `verify` can see it.

Both are ERROR. Dim text by choosing a lighter token, not by thinning the one
you have.

Colour comes from theme tokens, never a literal — `--danger`, `--success`,
`--warning`, `--brand`, `--accent`, or the `--color-*` aliases onto them. The
audit blocks on a hex or a tinted `rgba()` anywhere in `src/`, and
`theme:check` gates the palette itself: **4.5:1** for a colour a word is drawn
in, **3:1** for one that only draws a mark. It reads `themes.js` directly, so
there is no second copy to drift.


## Full-App browser journeys

`npm run test:browser` runs `scripts/journeys.mjs` and is part of `verify`.
It uses the same read-only fixture server as `layout`; default-save requests are
no-ops. It checks keyboard presets, comma decimals, incomplete measurements,
screen/print stock agreement, invalid times, draft navigation, offline feedback,
and all nine pages at 320, 360, 390, 768, 844 landscape, 1024 and 1440 pixels.
Phone result text is checked across every theme. On a phone it also opens the
menu (every page listed when held sideways, the button's tap area, Back closing
it), tabs down Concrete to see that the result bar covers no field, and holds
Home's cards to one screen. Concrete and multipage cut-list
PDFs and a phone screenshot are written to the reported temporary artifact folder.
These are Chromium checks, not physical iOS/Android or screen-reader certification.

The fixture server has no project routes (it answers 204, so the app runs as
Pages does). A journey that needs a project open stubs `/api/projects` with
`page.route` in its own browser context, as the result-bar check does: nothing
touches disk and the fixture stays read-only. Two traps when writing one:

- `document.getAnimations()` never settles: the wordmark's wave runs forever,
  and a paused ring never finishes.
  Wait on the element you care about (`el.getAnimations({ subtree: true })`).
- A `keepalive` request sent while the page unloads is not reliably reported
  by `page.on("request")`. To count saves across a reload, count them in the
  server's handler instead.

`tests/setup.js` makes an unstubbed `fetch` reject with the URL it was called
with, so a test cannot quietly reach the network; stub it with `vi.stubGlobal`.

Regression tests cover geometry bounds, stock capacity and allocation totals,
measurement parsing, serialized default saves, and local-server validation,
containment, and replacement failures using disposable roots.
