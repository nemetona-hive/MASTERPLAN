# Layout, spacing and the mobile split

*Part of the [MASTERPLAN developer guide](../MASTERPLAN_DEVELOPER_GUIDE.md).*

## Shared layout vocabulary

MONEYFLOW grew out of this app, so the page-shell classes are the same on both
sides: `.ts-page`, `.ts-body`, `.calc-main-stack`, `.layout-split`, `.section`,
`.section-head`, `.section-body`, `.result-card`, `.u-sticky`. 172 class
selectors exist in both repos.

**A shared name is a place where a fix can land on one side and not the
other.** Everything that can be forced wider needs a floor stated, because the
CSS defaults do not give it one:

- a flex child's `min-width` defaults to `auto`, so wide content pushes the
  column wider instead of being clipped or scrolled — `.ts-body` takes
  `min-width: 0` and `overflow-x: hidden`, matching the `min-height: 0` it
  already had on the other axis
- a `1fr` grid track floors at its content's min-content width, so it is
  `minmax(0, 1fr)` on `.layout-split`
- a control's `height` is not a floor: a crowded flex or grid row compresses it
  below its step, so `.ctl-sm` states `min-height`/`min-width`, and `.ts-btn`
  takes `min-height` rather than a fixed `height` so a label that needs the room
  grows the box instead of overflowing it

Deliberately **not** matched to MONEYFLOW, so don't "fix" these:

| | Why |
|---|---|
| `.section-head` uses `--mono` | this app is mono-first; MONEYFLOW moved to `--font-ui` |
| `.section-body` draws a border, not a ring | MONEYFLOW's `--ring-soft` does not exist here |
| `.result-card` | a stripped inline row here, a glass card there — different roles |
| `.layout-split` result column is `340px` | MONEYFLOW clamps to 260–300px, tuned to its money grids |

**The `.result-card` mobile contract.** Below 1024px the `.layout-split` result
column stops being a sidebar and becomes a fixed bottom bar, so everything in it
competes for one 360px-wide row. Build cards out of the shared vocabulary rather
than inline styles, or the bar's rules cannot reach them:

| Class | Role | In the bar |
|---|---|---|
| `.result-card-title` / `-value` | the headline stat | kept, shrunk |
| `.result-card-footer-item` | a label/value detail pair | hidden |
| `.result-card-note` | a secondary reading of the headline | hidden |
| `.result-card-split` | a second stat under a rule | rule turns vertical, sits beside |

Inline styles are the trap: a `style` attribute outranks any rule, so a card
built with them keeps its desktop spacing in the bar and pushes the row wide.
Concrete's card did exactly that — its Global Reset was clipped off the right
edge at 360px — while Timesheet's, built from these classes, was fine.

**Timesheet rows and the card footer follow MONEYFLOW's look.** A row is marked
by a tint (`--row-hl-bg`, `--row-hl-radius`, `--row-hl-fade` in 00-base.css) on
hover, focus and the active row — never an outline, which collided with the
first input and the remove button. `.ts-grid-hd` and `.ts-grid-row` carry the
same inline padding so headings stay over their columns. Below 390px the insets
round the grid shrink instead of the fields: a five-character time at 16px did
not fit its cell on a 360px phone. The footer pair is
styled under `.ts-page` only (uppercase subtle label left, figure right); the
shared `.result-card-footer-*` names are still unstyled elsewhere.

Destructive actions arm before they fire. Concrete's Global Reset clears every
field, so the first click swaps its label to "Confirm reset?" and gives it the
danger treatment; the second does the work. It disarms on a timeout and on focus
leaving, both via `useTimedState`, which is how this codebase already holds
transient UI state. No modal — a button that changes its own label needs no focus
trap and keeps working from the keyboard.

Put in the column only what belongs to the *result*. Everything there lands in
the bar, so it must be worth the width and safe to tap above the thumb.
Timesheet's Copy button qualifies. Concrete's Global Reset did not — it clears
every field without confirming — and now closes the form column instead, as
`.form-action`.

The money-grid `--mg-*` system is **not** used here and should not be adopted:
it parameterises `lead | N repeating same-kind columns | total | action` across
six grids, and this app has two data grids whose columns are each a different
quantity. Its invariants — derived `min-width`, no-scrollbar fit, column role
classes — solve problems these grids do not have, since they reflow on mobile
rather than scroll.

## Layout systems

| ID | Name | Controls |
|---|---|---|
| s0 | Symmetric Layout | roomWidth, panelWidth, oneFullEdge, customFirstPieceWidth (in SheetSymmetricLayout) |
| s1 | Straight Layout | none |
| s2 | Shifted Layout | offset slider (0.1–0.9 × panel length) via RangeSlider |
| s3 | Stepped Layout | none |
| s4 | Long/Short | s4Long (the long piece; the short one is what is left) |

LAYOUT_REGISTRY in Controls.jsx maps s1–s4 to their compute functions and control components.
Best layout = fewest stock panels to buy among valid results.

Pattern layouts have one shared **Gap** by default. Choosing **Separate** reveals
horizontal and vertical values; hidden directional values do not affect the
calculation. They are named by the surface, not by the run: horizontal is the
space side by side in both directions, so between pieces in a row, and between
columns when the layout is vertical (the user's choice, 2026-12-25). A joint
consumes surface space between adjacent pieces, including between rows or
columns, but is not a material piece.
Straight, Shifted and Stepped retain the source ID of an offcut carried into the
next row when joints are present, so both the preview and the cut list keep that
chain.

### Reusing leftovers

Straight, Shifted and Stepped are *laid* with each leftover opening the next
row; that decides where the joints fall. Which panel each piece is *cut from*
is settled afterwards, in `allocateRowStock`: where reusing leftovers in any
row buys fewer panels, it does (the user's choice, 2026-12-25). Before that
only Long/Short did, so "Best" compared two counting rules, and Shifted and
Stepped ordered about 5 to 6% more panels than their pieces need. No piece
moves. A piece's type follows its panel: the first one lettered is `cut`, any
other is `offcut` ("Reused offcuts" in the summary), so full + cut pieces are the
panels bought. On a tie the laid order stays, so most Straight jobs keep each
offcut in the next row.

Two pieces from one panel may both be row ends. Boards with a factory-shaped
edge on one end only (click flooring) cannot always be cut that way; the count
assumes plain edges, as Long/Short's always has.

### Minimum usable length

**Min usable length** (`sh.minJ`, default 100 mm, labelled "Min remainder"
until 2026-12-06) does two things in Straight, Shifted and Stepped, with and
without joints. Both live in `layStandardRow` in `simulation.js`.

- **No piece is shorter than it.** A row that would end on a shorter piece
  has the difference trimmed off its *first* piece, so the whole panels after
  it stay whole and every joint in the row moves (the user's choice,
  2026-12-06, the same rule as Gypsum's `MIN_END_PIECE`): 835 · 1845 · 1845 ·
  175 at 300 becomes 710 · 1845 · 1845 · 300. When the first piece cannot
  spare that and stay at the minimum, the piece before the last gives it. A
  row that would open on a sliver (an offset showing 220 of an offcut) opens
  at the minimum instead and is laid again from there. A row of one piece, a
  row with nothing that can give, and a minimum longer than a panel are laid
  as they come; the rule never makes a piece shorter, and never leaves a hole.
- **A leftover shorter than it is waste.** A cut panel's leftover at least
  that long opens the next row, or gives a piece to another; a shorter one is
  thrown away.

Before 2026-12-06 a row-end piece under the minimum was drawn as an uncovered
`gap` that made the layout **Invalid** ("Uncovered gaps — increase min
remainder…"). That path, its summary rows, the drawing's hatch and the cut
list's gap warning are gone. Long/Short (S4) does not apply the piece rule:
its short piece is whatever the long pieces and their gaps leave, worked out
once in `longShortRow` for the drawing, the summary and the cut list.

**Count rows and pieces with the tolerance.** Sizes may have decimals, and
300.3 / 100.1 is 3.0000000000000004: a bare `Math.ceil` or `x + piece <= W`
laid an extra row, or dropped a whole long piece, and changed how many panels
are bought. `rowHeights` and `longShortRow` are the two places that count.

When the four required dimensions first become valid, the first valid layout
tied for that best count opens automatically. This is a readiness transition,
not a standing override: closing it, editing already-valid values, or visiting
another page and coming back does not force it open again. App keeps the
transition (`ready`, beside the open panels) and clears it when a project
opens, so a project always opens on its best layout.

On phone-sized viewports, Pattern Layouts starts with advanced Settings closed
so the comparison follows the four required dimensions. A View layouts button
appears once those dimensions are valid; it scrolls to and focuses the result
region. Desktop keeps Settings open at first render, and either viewport lets
the user toggle it afterward.

On screens at or below 360px, Concrete's Consumption value sits above its
labeled Presets and Apply buttons. That control column is narrower than the
main calculator controls, so one row would leave too little width for a
decimal value. At or below 340px every value with those two buttons does.

Every `compute*` returns one of three shapes, and a caller that only looks at
`rows` cannot tell them apart:

| Shape | When | Marker |
|---|---|---|
| A real layout | normal | `valid: true` |
| `emptyLayoutResult()` | a dimension is zero or missing | `valid: false`, no summary rows |
| `cappedLayoutResult()` | geometry exceeds `MAX_SIM_STEPS` (2000) pieces per axis or `MAX_LAYOUT_SEGMENTS` (5000) | `valid: false`, `capped: true`, one danger summary row |

An invalid layout panel says **Unavailable** in its header, shows the reason
there, and disables its cut-list print action. Never show its empty or partial
row count as a purchasable `0 pcs` result.

The cap exists because the layouts are laid piece by piece and `s4Long` is
unclamped in the UI, so a typo is an unbounded loop. `computeRows`, which all
four systems share, checks `exceedsLayoutBudget` up front — do not
infer "capped" from an empty `rows`, because an empty layout once read as a
*valid* zero-panel layout. That was a real bug: the panel showed "Valid" over
nothing.

`SheetSurfaceLayout` runs all four computes inside a `useMemo` keyed on `sh`.
Each lays the whole surface, so unmemoized they re-ran on every hover,
panel collapse and preset flash. `setSh` always replaces `sh` wholesale, which
is what makes the identity key sound — keep it that way.

## Mobile / responsive

- Mobile breakpoint: width ≤ 768px, OR height ≤ 500px on a viewport ≤ 950px wide
- The breakpoint is written once, as `MOBILE_MEDIA_QUERY` in shared.jsx, and the
  `@media` rules in app.css open with the same string. Change one and you must
  change the other — when they drifted (JS 1024px, CSS 768px), tablets in
  between got the nav's mobile props under desktop styling. `npm run audit:ui`
  now blocks on that: the query JS builds must appear verbatim as an `@media`
  prelude, and any prelude testing `max-height` must be that query or its
  landscape half, so one spelling cannot quietly fork into two
- The height arm is bounded by width on purpose: a soft keyboard shrinks a
  landscape tablet below 500px too, and unbounded it collapsed the nav mid-edit
- Two further thresholds sit above the mobile one, because the desktop split is
  a 260px sidebar plus a fixed 384px `.data-control` and the preview column is
  only what is left over:
  - **≤ 1280px** — the nav auto-collapses to its icon strip, handing ~200px back
    to the preview. Covers tablet landscape (an 11" iPad on its side is
    1194–1210px) as well as portrait, and leaves 1366px laptops alone. JS-driven
    (`COMPACT_NAV_MEDIA_QUERY`, read by App.jsx), because collapsed is a state —
    `.nav-collapsed`, icon-only buttons, tooltips instead of labels — not just a
    narrower width. Styling it collapsed from CSS alone recreates the 768/1024
    class of bug. It has no `@media` counterpart on purpose, and `audit:ui`
    exempts named `*_MEDIA_QUERY` constants from its stray-literal warning
  - **≤ 1024px** — the control and preview columns stack (`80-mobile.css`,
    structure only). Even with the nav collapsed the preview is only `W - 444`
    below this, so the split is not worth defending; stacking gives it the full
    width instead. Side by side resumes at 1025px with 581px, which is the
    narrowest the preview gets at any width above the phone breakpoint. Reuses
    the 1024px line rather than adding one, and the mobile block inherits this
    stacking rather than restating it
- Every phone uses one set of small sizes (11, 12, 14px), set in the mobile block:
  the desktop's 9px is too small to read there (the user's choice, 2026-12-25)
- Nav collapses to hamburger on mobile, sidebar on desktop. Its icon is drawn at
  22px and answers a tap over the 44px touch step (`.nav-menu-icon::before`).
  On its side a phone lists the pages in two columns, so all of them show
- `isMobile` state in App.jsx tracks the media query itself (`change`), not
  `resize` — one re-render per real crossing rather than one per URL-bar nudge.
  Back and forward close the drawer too: the page changed underneath it.
  `orientationchange` closes it separately, since a rotate usually stays
  on the same side of the query
- Hover is treated as a capability, not an assumption. Every `:hover` rule sits
  inside `@media (hover: hover)`, so a tap does not leave a button stuck in its
  hover state. Where a selector list mixed `:hover` with a real state
  (`.active`, `.focused`, `.hovered`) the two were split —
  the state half stays unconditional, or touch would lose it
- Collapsed-nav tooltips are gated the same way: `canHover()` for the pointer,
  `isKeyboardFocus()` (i.e. `:focus-visible`) for the keyboard. A tap fires
  `mouseenter` and focus with no `mouseleave`/blur behind them, so an ungated
  tooltip appeared and then stayed over the page the tap navigated to
- The linked highlight (summary row <-> matching layout segments) goes through
  `linkedHighlightProps`. Hover devices get `mouseenter`/`mouseleave` as before;
  touch gets a tap that toggles, since there is no `mouseleave` to clear it.
  Pass `hover` (the `canHover()` answer) when binding many elements in one
  render, as the layout drawing does, rather than asking `matchMedia` per
  element. Pass `toggleOnTap: false` where a tap already means something — the layout
  segments use it, because the `<g>` above them already handles selection
- `RangeSlider` starts locked; distinguishes horizontal drag (slider) from vertical swipe (scroll) on mobile. The browser moves the thumb to the finger before the two can be told apart, so a swipe puts the value back. An empty value is drawn at the low end, where a browser would draw it halfway
- On a phone a layout drawing takes the full width and both its dimensions sit
  under it (the user's choice, 2026-12-25). Printed sheets keep the upright one
- Large Preview modal is optimized for mobile by hiding non-essential controls and prioritizing visualization and statistics.


The mobile header uses separate grid cells for the wordmark and actions. Result
cards group their primary title/value; concrete uses a two-column result grid
with a separate print row. Fixed result bars account for safe-area padding and
report their actual height through ResizeObserver to reserve scroll space. The
page's scroller takes the same height as `scroll-padding-bottom`, so a field
reached with Tab or a keyboard's Next stops above the bar.
The observer is disconnected on route changes. Short landscape bars have a
bounded, scrollable height.
