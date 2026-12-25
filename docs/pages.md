# Pages and routing

*Part of the [MASTERPLAN developer guide](../MASTERPLAN_DEVELOPER_GUIDE.md).*

## Pages & routing

Hash-based routing (`#page-id`). Home = no hash.
Page render is handled in `MainPageContent` in App.jsx — add new pages there.
Nav items come from `PAGES` global — add new pages in config (outside src/).
The list is **flat**: there is no nested or grouped nav, and none should be
added without a real grouped page to build it against.

`App.jsx` reads the page from `location.hash` on load (`getHashPage`, which
falls back to `home` for an unknown id), `setPage` calls `history.pushState`,
and a `popstate` listener restores the page on back/forward. In
`MainPageContent` any `PAGES` id without its own branch renders
`SheetSurfaceLayout` (this is how `pattern-layout` is served), so a new page
needs its own branch. `setPage` ignores the page already shown, so it adds no history entry, and an
effect sets `document.title` from `PAGES`. The routed page sits inside
`PageErrorBoundary` (`components/PageErrorBoundary.jsx`), keyed by page: a render
error shows a message with "Try again" and leaves the nav, header and theme
control working. Hash links need no server support, so deep links work
under the `/MASTERPLAN/` base path on Pages.

On a phone a Home card is one line, the icon beside the title, so all of them
fit without scrolling (the user's choice, 2026-12-25).

Current pages: `home`, `pattern-layout`, `symmetric-layout`, `gypsum`, `concrete`,
`golden-ratio`, `pipe-wrap`, `guider`, `timesheet`.

Sidebar interaction (Nav.jsx): Ctrl/Cmd+B toggles collapse globally (App.jsx);
double-clicking any nav button does the same. Arrow keys rove the list on both
axes — Down/Right step forward, Up/Left step back — over `.nav-btn` elements
found in the DOM. Roving
deliberately stops at both ends rather than wrapping.

Collapsed-nav tooltips mount
into `document.body` via a portal on hover/focus rather than sitting inside
`.nav` — that container is `overflow-y: auto`, and a tooltip parked inside it
either clips or forces the sidebar itself into horizontal scroll. Home stays
out of the ordinary list: HIVE is the expanded Home action, while the collapsed
rail renders its own icon-only Home button. This preserves one current-page mark
in either state and keeps the header toggle independent of navigation.

## Page components

All calculators and pages are stored as standalone files inside `src/components/`:

| Page ID | Component | Location | Description |
|---|---|---|---|
| `home` | `SheetHome` | `components/Home.jsx` | Main landing page menu |
| `pattern-layout` | `SheetSurfaceLayout` | `components/SurfaceLayout.jsx` | Compares straight, shifted, stepped, and long-short layout strategies |
| `symmetric-layout` | `SheetSymmetricLayout` | `components/SymmetricLayout.jsx` | Equal edge pieces with full panels in the center |
| `golden-ratio` | `SheetGoldenRatio` | `components/GoldenRatio.jsx` | Calculates Phi sequences |
| `pipe-wrap` | `PipeWrapCalculator` | `components/PipeWrapCalculator.jsx` | Pipe wrap length calculator with SVG diagram |
| `concrete` | `SheetConcrete` | `components/Concrete.jsx` | Concrete consumption estimator |
| `gypsum` | `SheetGypsum` | `components/Gypsum.jsx` | Plasterboard layout and take-off: sheets, screws, joint filler, tape |
| `guider` | `SheetGuider` | `components/Guider.jsx` | Reference/guide pages (e.g. electrical wiring diagrams) with an entry list panel |
| `timesheet` | `SheetTimesheet` | `components/Timesheet.jsx` | Work hours calculator |

## Pattern Layouts tool

The default route (`pattern-layout`, served by the fallback): four row layouts
compared over one surface and one material, from `simulation.js` through
`Controls.jsx`'s `LAYOUT_REGISTRY`. App holds the page's values (`sh`) and the
four panels' open state (`layoutPanelsOpen`).

- **Presets are the shared preset system** (`components/PresetLibrary.jsx`),
  as `MATERIAL_LIBRARY` and `SURFACE_LIBRARY` in `SurfaceLayout.jsx`. The two
  cards (`MaterialCard`, `SurfaceCard`) are one `DimensionCard` over a library
  each. It used to be two hand-written cards, a hand-written Material dialog
  beside a `DimensionPresetManager` for Inputs, and plain component state:
  - the lists and applied presets were lost on leaving the page and never
    reached a project; they are drafts now (`SurfaceLayout.jsx:materialPresets`,
    `:surfacePresets`, `:activeMaterial`, `:activeSurface`);
  - a refused preset's message rendered outside the control column, as an
    extra column in the page's flex row, and hid behind the dialog it came
    from; it now shows under its own card, and in the dialog;
  - the dropdown was given the applied preset's place in the full list but
    shown only the named ones, so an unnamed preset before it moved the
    highlight to the wrong row.
- The save keys (`materialPresets`, `surfacePresets`) and the table's id
  prefixes (`mat-preset-*`, `surface-preset-*`) are the ones the page always
  used; the Material table's width and length ids are now `mat-preset-width-N`
  and `mat-preset-length-N`, like the Inputs table's.
- An applied preset stays named while the fields still hold its sizes
  (`dimensionsMatch`), and an apply is an undo step.

## Axial Alignment tool

`symmetric-layout`: full panels on an axis, edge pieces resolved
(`computeS0` in `simulation.js`). App holds the page's values (`sym`).

- **Symmetric** takes the most whole panels whose two edge pieces are at least
  a fifth of a panel (`symEdge`); a thinner pair gives up a panel. An exact fit
  is laid as whole panels with nothing cut (the user's choice, 2026-12-25).
  With a gap the edges can pass 0.7 of a panel by half a gap. Only a gap with
  no room for edges at all is refused: the search used to want a count that agreed with
  itself, which refused 475 of 11,000 widths for 110 mm boards at 5 mm.
- **Asymmetric** divides once, with `MIN_PIECE_EPS` for decimals, so 300.3 holds
  three panels of 100.1. A first piece as wide as the panel is a whole panel.
- **Panels to buy** counts one panel for both edge pieces when they fit in it
  (`stats.stockPanels`; the user's choice, 2026-12-25), tongue-and-groove
  included: the left piece keeps the panel's right side, the right one its
  left. The saw cut is ignored, as on Pattern Layouts.
- **The strip** never pushes its last piece out: pieces shrink so that each gap
  can keep its one pixel. A length shows only where it fits its piece (CSS
  alone: one that does not wraps to a second line, which is cut off); the
  legend always has the figures, rounded as the summary rounds them.
- **Two preset lists, on the shared preset system** (`AXIAL_PRODUCT_LIBRARY`,
  `AXIAL_AREA_LIBRARY` in `SymmetricLayout.jsx`): products for the panel
  width, inputs for the area width. Only a preset's width is used.
- **Kept apart from Pattern Layouts' lists, by the user's choice (2026-11-04).**
  Both start from the same `config.js` defaults, but an edit made on Pattern
  Layouts stays there, so each page stands on its own. With no Manage dialog
  here, a list is read from its defaults and not kept (`draftKey: null`);
  which preset is applied is kept, with the page's values.
- An applied preset stays named, above the Inputs card, while its field holds
  its width. The page used to clear the product preset on every commit, so a
  blur that re-committed the same value dropped it, and never cleared the area
  preset at all. A preset without a usable width is refused with a message.

## Gypsum tool

Metric plasterboard estimator, modelled on the inputs of layoutdrywall.org
(room or single wall, ceiling, doors and windows, sheet size, fixing
direction, waste, price) and extended with a layout diagram per surface and
a second layer. All figures, and the diagrams, come from
`utils/gypsum-take-off.js`; the page and `GypsumTakeOffSheet` only render it.

- **Pattern Layouts' shell, not the calculator card.** The page is served in
  `main-data`: inputs in the 384px `.data-control` column, and the result card,
  2D/3D layout and calculation details in `.data-preview`, so
  the diagrams get the full remaining width (it was capped by `.page-inner`'s
  1024px). The preview holds a one-column `.layout-split` whose second child is
  the result card: that keeps the phone's bottom results bar, which is keyed to
  `.layout-split > :nth-child(2)`; on a desktop it is moved first and laid out
  in a row. The 3D stage measures itself and scales the room (and its
  perspective) to the shorter side, so it fills the larger stage too.

- **Rooms and walls: a list, one on screen.** The page holds every room and
  single wall of a job (`Gypsum.jsx:rooms`, which one is open in
  `Gypsum.jsx:room`), so a project carries the whole job rather than the last
  room typed. Each entry owns everything about itself: mode, dimensions,
  openings, ceiling, fixing, layers, the job's product fields, and which
  preset each library has applied (`activePreset` / `activeFiller` /
  `activeAdhesive`). A bathroom on glued moisture board and a bedroom on
  screwed standard board are an ordinary job. The preset *lists* stay shared:
  they are the project's catalogue, so `usePresetLibrary` takes `active` and
  `setActive` from the page instead of storing them itself.
  - The Rooms card: the list (once there are two), the name, `+ Room`,
    `+ Wall`, Duplicate, Move up / down, Delete (two clicks, never the last
    one), and the job's waste. An unnamed
    entry is called "Room 2" or "Wall 1" (`roomLabel`), worked out, not
    stored, so switching an entry's mode renames it. An added entry keeps the
    materials of the one on screen and starts its size and openings empty
    (`roomFrom`): rooms are rarely one size and usually one order. Duplicate
    copies everything.
  - Move up / Move down (once there are two) swap the room on screen with its
    neighbour, and it stays on screen; at either end its arrow is disabled, not
    hidden, so the pair keeps its place in the row. The list's order is the
    All Rooms list's and the printed project sheet's. An unnamed entry's
    number is its place among its kind, so moving one renumbers it.
  - The name and the field cards are keyed by the room, so switching remounts
    them. Each
    field reads the new room's value, and field undo cannot carry one room's
    typing into another.
  - **Undo takes back what a button did** (`useDocHistory`, key `gypsum`): a
    room added, copied, moved or deleted, an opening added or removed, a
    preset applied, a switch, a wall or row left out, a reset. A step is the
    whole list, the room on screen and the waste, so a deleted room comes back
    as it was. Folding, 2D/3D and the preset lists are not steps.
  - Reset clears the room on screen only, and says so ("Reset Room") once
    there is a list. Wiping every room behind one button would be the one
    irreversible action on the page. It keeps the kind: a reset wall is an
    empty wall, not a room.
  - A project saved before the list kept one room under `Gypsum.jsx:mode`,
    `:job` and so on. It opens as a list of one (`legacyRoom`), and the old
    keys are dropped from the drafts so they are not saved again beside it.
  - **All Rooms** (once there are two) is `buildGypsumProjectTakeOff`. It
    opens with the room's result card (`SheetsCard`, shared with
    `ResultCard`): Sheets Needed is every board type's to-buy added up, the
    note the finished rooms and how many board types, Sheet Cost the priced
    boards (noted when some are not), and its Take-off the project sheet. It
    sits in the flow, not the phone's bottom bar, which stays the room's.
    Below it, each room's sheets, then the order across them. Boards are grouped by product,
    size and price, filler and adhesive by product and bag. Sheets add the
    rooms' *exact* counts, waste included, and round up once, so the order
    can be less than the rooms' own counts added (13 + 4 rooms, 16 to buy).
    The exact counts and kilograms are the unrounded ones (`takeOff.raw`): the
    rounded figures added up came out a board or a bag off.
    Offcuts are not shared between rooms. An unfinished room is listed and
    left out of the total, with a line saying so. Its Take-off prints the
    project sheet: rooms table and order first, then each finished room's own
    sheet on a page of its own (`GypsumProjectSheet`, `.gyp-print-room`).
    Both sheets carry the open project's name, and both name a board as the
    Board card's header names its preset (`panel-preset-meta-value`): "Board
    — OSB 12mm · 1250 × 2500 mm", in the head, the order and the project's
    rooms table, and the page's All Rooms rows say the same (`boardLabel`). A name ending in the size has it trimmed so it is said once
    (`presetDisplayName` in `shared.jsx`, which the header uses too).
  - **Every room is laid out on every render, but only once per change.**
    Each room's take-off is remembered against the room object and the three
    preset lists (a `WeakMap` in `SheetGypsum`). An edit replaces only its own
    room's object, so typing in one room does not lay the others out again;
    editing a preset list lays them all out, since product names come from it.
    Keep room updates immutable, or the cache serves a stale take-off.
- **Each surface's head counts its boards**: `3 full · 1 cut · 4 boards
  each`. Boards is what one such wall takes on its own, every layer
  (`layout.boards`: its pieces packed with only its own offcuts). The room's
  sheets pack every surface together, so they can be fewer than the heads
  added up (four walls at 4 + 3 each are 14 alone, 12 together). When they
  are, a line under the 2D drawings says so — "Walls alone: 14 boards ·
  shared offcuts save 2" (`sheets.separate`), "Surfaces" with a ceiling — so
  the heads and the card do not look like they disagree.
- **Offcuts: Shared / Per wall** (rooms only, per room, `offcutsPerSurface`;
  "Per surface" once the ceiling is boarded). Shared packs every surface
  together, as above, and never comes to more than the walls alone (the
  packing is a rule of thumb, so the lower count is taken). Per wall keeps each offcut on its own wall: Sheets
  Needed, waste, cost, the order and the project totals use the walls-alone
  count (`sheets.layout` = `sheets.separate`), and the savings line goes. Not
  offered with Full board each, where there is nothing to share. The printed
  Surfaces table has the same figure as a Boards column, times the surface's
  count, and its note says why the column can add up to more than the order.
- **A figure still waiting for a field is a dash**, never 0, as on Concrete.
  The result card says what to enter (`takeOff.missing`, the short form of
  `issue`; its phone bar shows the dash alone), and Calculation Details shows
  the areas once the size is in and the rest once there are boards to count.
- **Walls can be left out** (rooms only, per room, `excludedWalls`, added
  2026-11-05). A Wall A–D toggle row under the wall height; a lit wall is
  boarded, and each one turns off on its own. A wall left out is dropped
  before the walls are grouped, so it is not laid out, drawn (2D, 3D,
  print) or counted anywhere: area, sheets, screws, adhesive, filler, the
  order and the project totals. Its openings stay in the list with status
  `skipped` and come off nothing. An internal corner is still taped while
  either of its walls is boarded (the new board finishes against the one
  left out); the ceiling angle stays the whole perimeter. Every wall out
  with no ceiling says so instead of asking for dimensions. The printed
  facts list them as *Walls left out*. A wall left out is not a row left
  out: those stay drawn, dashed — a wall left out is simply not there.
- **Rows can be left out.** Each row label (R1, R2…) in a surface's 2D drawing
  has a checkbox before it (`LayoutVisualization`'s optional `onRowToggle`):
  ticked while the row counts, empty with the label struck out once left
  out; box and label are one target. Fixed horizontally the boxes are one
  column in the left margin with the labels after them, and the drawing
  gets a strip of space above and below so an edge row's label (a 100 mm
  top strip) clears the frame (fixed vertically, the same strip below the
  boards, under the labels above them); the wall stays to scale — Pattern Layouts'
  full-height bands for thin rows were declined for that reason. Labels are
  15 screen pixels on every drawing (`LayoutVisualization` measures each
  drawing's on-screen scale; drawing units alone made a 5800 wall's labels
  larger than a 5130 wall's), capped by the room between neighbouring
  labels rather than by the thinnest row. The board sizes inside the pieces
  follow the same measured scale at 12 px, and show only where they fit at
  that size (a 100 mm strip's pieces go unlabelled; selecting one names it).
  Door and window names (D1, W1) are 15 px, the row labels' size.
  The checkboxes are spread along the edge so none crowds the next: each
  sits over its row, inside the drawing, and moves aside only as far as it
  must (a 130 mm last column used to push its pair against the one before). Click, Enter or
  Space leaves that
  lane out of the job — already boarded, or someone
  else's — and again puts it back. Kept per room by surface id, with the
  `laneKey` of the layout the rows were picked on (`excluded: { "wall-ac":
  { key, lanes: [3] } }`; key = direction, lane length, every lane's width).
  A lane is only a number — R3 is the top strip fixed horizontally and a
  whole column fixed vertically — so once the key stops matching (direction,
  board width, surface size or offset changed) the choice is dropped, not
  carried onto other rows. A surface whose id changes (a wall split from its
  twin by an opening) also starts with none left out. Leave every row out and
  the page says so instead of asking for dimensions. A left-out lane
  stays in `rows`/`pieces` marked `excluded`, drawn dashed and unfilled (2D,
  print) or not at all (3D), and every count drops it: sheets, its own
  boards, full/cut, end joints. Its long-edge joint stays where it meets a
  lane still in. Its area less any opening in it (`excludedArea`) comes off
  net, so screws, adhesive and skim follow; Calculation Details and the
  printed facts show it as *Rows left out*. **Kept as is:** an opening with
  no position on a wall with rows left out still comes off the whole area —
  the model cannot know whether it sits in a left-out row — so net can come
  out low (never below zero). Place the opening to make it exact.
- **Selecting a board names it.** Clicking a piece in a surface's 2D
  drawing names it in that surface's head, after the surface name: lane,
  full or cut, and its size across × up the surface (`R4 · cut · 400 × 2600
  mm`). The counts stay at the head's right end. Clicking the board again, or
  the empty drawing, clears it. The
  drawing reports the selection through `LayoutVisualization`'s optional
  `onSelect`, again whenever the drawing changes, and drops a selection whose
  piece is no longer drawn.
- **Control cards fold.** Each card in the control column (Rooms, Surface,
  Openings, Board, Adhesive, Joint Filler) collapses from its header. Which
  are closed is the page's, not a room's (`Gypsum.jsx:closed`, card id →
  `true`), so switching rooms keeps the column as it was, and being session
  state a local-mode project autosaves it. A folded card's header keeps its
  preset name. A collapsible form card's header takes the field step
  (`--form-control-h`), so a card is the same height folded or not.
- **The layout is the count.** Each surface is cut into lanes of board width
  (vertical fixing: columns up the wall; horizontal: rows along it), each lane
  into pieces, and the pieces are packed back into stock sheets
  (`packSheets`). Whole pieces are a board each; the cut ones are packed two
  ways and the fewer boards wins. Strips: pieces of one lane width go
  first-fit-decreasing into strips a sheet long, then the strips across the
  sheet's width (two 600s, or a 400 and an 800, from one 1200). Cuts
  (`packCuts`, added 2026-11-05): each piece into the tightest leftover
  rectangle on any board, guillotine-split, so a narrow piece is ripped from
  what a wider one left (1300 × 1200 + 1300 × 600 from one 1200 × 2600;
  strips alone took two; a 4000 × 3000 × 2700 room fixed vertically went 15
  → 14). Taking the fewer means no count rose. Pieces keep their length
  along the board; no kerf is allowed for, so an exact half is a clean cut.
  Waste % goes on
  top for breakage, not cutting, so it defaults to **0**: the layout already
  counts every cut, and the reference site's 10 stood in for cutting it did not
  model. It was 5 until the user set 0 as the default (2026-11-09).
- **Waste is the job's, not a room's** (`Gypsum.jsx:waste`, a field in the
  Rooms card, "Waste, all rooms (%)" once there are two). One figure goes on
  every room's take-off, so it is set once for the project rather than room by
  room; the user asked for it that way. It was each room's `job.waste`; a project
  saved then opens at 0 as well, and its rooms' old figures are ignored. That
  changes an old project's sheet count on opening, deliberately: the user chose
  0 over carrying each project's 5 forward (2026-11-09). Reset Room leaves it; the Global Reset of a
  job of one room sets it back to 0.
- **Cut pieces: Reuse offcuts / Full board each** (per room, `fullBoards`).
  Full board each buys a whole board for every piece in the layout, the cut
  first and last ones included: no offcut reuse, no doubling up of strips
  (`packSheets(…, { fullBoards })`). The drawing is unchanged; only the count
  is. The on-screen and printed notes say which rule the count used.
- **Row order** (per room, `rowStart`, Pattern Layouts' control): R1 top or
  bottom fixed horizontally, R1 left or right fixed vertically. R1 is the first
  full lane; the ripped last lane lands on the other side, and a first panel
  offset strip starts from R1's side. The model places the lanes
  (`layoutSurface({ rowStart })`), so openings, the 3D view and the printed
  drawing follow; the 2D view reads `meta.rowStart`. Same count either way
  unless an opening covers a different piece.
- **Wall start: Full panel / Trim first** (per room, `fullStart`). A lane end
  under `MIN_END_PIECE` is made up from another piece. Full panel (the page's
  default since 2026-11-09, the user's call) keeps the first piece and trims
  the last whole board, so a 5130 wall in 2500 boards is 2500 · 2330 · 300.
  Trim first takes it from the lane's first piece: 2330 · 2500 · 300.
  `lanePieces` and `layoutSurface` still default to trimming the first when
  `fullStart` is not passed; the page always passes it.
  - **Trim first is offered only when it changes something**
    (`takeOff.trimApplies`): some lane still in the job comes out differently
    either way. Otherwise the button is disabled, with its reason as the
    title, and Full panel shows as chosen, which is what the layout is anyway.
    A room that chose Trim first keeps the choice, and it comes back when a
    change of size needs a trim again.
  - **Stored as `trimFirst`, not `fullStart`.** Rooms saved while Trim first
    was the default hold `fullStart: false` whether anyone chose it or not.
    The user wanted those on Full panel too, and an absent `trimFirst` means
    Full panel, so they open on it with no migration step; their old
    `fullStart` is never read. The page passes the model `fullStart:
    !trimFirst`. Staggered lanes still start half a
  board in, and a lane with no whole board to trim falls back to trimming the
  first (`lanePieces(…, fullStart)`). **A first panel offset is never
  trimmed (decided 2026-11-05):** it is a stud measurement, so with one set
  the last whole board always gives (600 on a 3300 run in 2600s is
  600 · 2400 · 300, not 400 · 2600 · 300). Fixed horizontally with an offset
  in effect the toggle has nothing to decide and is hidden; fixed vertically
  the offset is a strip across the wall and the toggle still applies.
- **End joints** only exist where a lane is longer than a sheet. Alternate
  lanes start half a sheet apart; a remainder under `MIN_END_PIECE` (300 mm)
  moves the lane's joint instead of leaving a sliver. The trim comes off the
  first piece unless a first panel offset is set or the trim would take it
  under the minimum, when it comes off the last whole board instead — no
  piece is trimmed below 300, or below nothing. A staggered lane whose start wraps
  past a board (offset 1300 + 1250 in 2500s = 50) starts at 300 instead. An
  offset typed under 300 on an unstaggered lane is kept: it was asked for.
  The rule is along a lane only; across the lanes the last one is ripped to
  what is left, however narrow (a 100 strip at the top of a 2600 wall in
  1250s). **Kept (decided 2026-11-05):** sharing that width with the first
  lane (675 · 1250 · 675) was tried and reverted — it left R1 with no whole
  board and changed every layout. Leave the strip out with its row label
  instead if it is not wanted.
- **Openings** are a list (`+ Door` / `+ Window`): wall A–D, `x` from the
  wall's left end *as seen from inside*, width, height, and a sill for a
  window. Room walls are A back, then clockwise seen from above (B right, C
  front, D left), the order the 3D view folds them in. Labels (D1, W1…) are
  the model's (`readOpenings`). Every opening comes off the *area* (screws).
  Position is optional: an unplaced one only does that. A placed
  one is drawn in 2D, 3D and print, and drops any piece lying **wholly**
  inside it from the drawing and the sheet count; a piece it only crosses is
  hung whole and cut out. One that runs off its wall is left out and named in
  the warning, and so is one whose position or sill is not a plain number
  ("-500", "1,5m"): read as 0, it hung in the corner unsaid.
- **First panel offset (mm)** keeps the first full board off the corner, so
  its edge lands on a stud: with studs at 600 centres, 600 puts it on the
  first stud after the corner stud. Fixed vertically, each wall starts with a
  strip that wide at R1's corner (left with R1 left, as seen from inside). Fixed
  horizontally, every row's first piece is that long, and alternate rows
  still start half a board further on, counted from it (600, then 1900 with
  2600 boards), so end joints stay staggered; the 300 mm sliver rule still
  applies. Walls only (a ceiling's joists are another grid). An offset as
  long as the board side it cuts — the width vertically, the length
  horizontally — is left out with a warning. Strips and short pieces pack
  into boards like any other cut piece (`layoutSurface({ firstLane })`,
  `lanePieces(span, sheetL, lane, start)`).
- **First row height (mm)**, shown fixing horizontally only: R1 is ripped
  to that height wherever R1 sits (a 600 row to put the first joint on a
  noggin or at a dado), the rows after it are full board width, and the last
  takes what is left (2600 in 1250s with 600: 600 · 1250 · 750). Walls only,
  like the offset; one as wide as the board is left out with a warning.
  Fixed vertically the counterpart is the offset strip, so the field is not
  offered (`layoutSurface({ firstRow })`).
- Walls are grouped (drawn once, labelled `Walls A, C`) only while identical:
  same size and the same openings in the same places.
- **Screwed or glued.** Glued ("dot and dab") sticks the boards straight onto
  masonry: walls only, one layer. Walls then take adhesive on their net area
  (`takeOff.adhesive`: kg and bags) and no screws; a boarded ceiling is still
  screwed, so `screws` counts the ceiling only (`screws.area`). The page hides
  the layer choice rather than offer one the model ignores. Joint filler and
  tape do not change. Rates: Knauf Perlfix approx. 5 kg/m², 25 kg bag (Knauf
  data sheet); Gyproc DriWall one 25 kg bag per two 1200×2400 boards (British
  Gypsum) ≈ 4.3 kg/m². Both rise on an uneven wall.
- **A filler given per 1 mm.** Knauf states Fill & Finish Light, Super Finish
  and the like as kg/m² per mm of skim, with no per-metre figure. The filler
  library carries that as `skimRate`; with `compoundRate` blank, the rate per
  metre of joint is worked out as `skimRate × JOINT_FILL_MM_M` (0.34 mm·m:
  a joint filled and finished is worth 1 mm over a 340 mm strip). The 0.34 is
  Knauf's own figure for Fill & Finish Light on the joints of 1250 mm board,
  0.2 + 0.1 kg/m² over about 0.8 m of joint per m² = 0.375 kg/m, divided by
  its 1.1 kg/m² per mm. The page says the worked-out rate under the field.
  A stated per-metre rate always wins (`jointFillerRate`). A rate of 0 is no
  filler: the joint and tape rows stay hidden.
- **Surface skim (mm)** is a job field: a full-surface skim (Knauf's Q4, at
  least 1 mm) over the face layer's net area at `skimRate`. It adds to the
  joint filler, in the same bags. With no `skimRate` there is no skim to order,
  only the warning asking for it. Knauf's quality levels stop at Q4.
- **Joint filler is per metre of joint**, as Knauf states Uniflott (0.25 kg/m),
  not per m² of board: `compound.length` is every board joint on every layer
  (the layer underneath is filled, not taped) plus the corners, and `kg` is
  that times the rate. Openings change it only through the joints of the
  pieces they remove.
- **Two layers** hang every piece twice and double screws and the board
  joints filled. Tape is face layer only. Both layers' pieces are packed
  together, not one layer counted twice, so a half board left from one
  layer finishes the other (3900 × 1200 horizontal in 2600s: 3 sheets, not
  4; changed 2026-11-05). A surface's head and the per-wall count do the
  same.
  **Kept (decided 2026-11-05):** both layers take the same screws per m²,
  though an inner layer often takes fewer in practice.
  Tape = board joints from the layout, plus four internal corners and, with a
  ceiling, the ceiling angle. **Kept (decided 2026-11-05):** joint length is
  taken before openings drop pieces, as a stand-in for taping round an
  opening's own edges; and the corners always count all four at full wall
  height, rows left out or not.
- **No joint filler, no joint figures.** A room with no filler rate (no
  per-metre or per-mm rate typed or picked) shows no filler rows and no tape,
  on screen and on its printed sheet. `tape.needed` in the model is the one
  test; the project's tape adds only rooms where it is true, and its row
  (screen and print) goes when no room has a filler.
- The diagram is `LayoutVisualization`; the model emits rows in the
  `simulation.js` shape with `meta.exactRows`, which draws each lane at its
  real width so a ripped last lane is narrow.
- **3D view** (`components/GypsumRoom3D.jsx`, the 2D/3D switch in the Layout
  header). CSS 3D transforms, no library: each boarded surface is a flat
  panel folded around the room's centre, drawing the model's `layout.pieces`
  in the 2D diagram's classes. Every wall panel faces *into* the room and
  `backface-visibility: hidden` culls the ones facing away, so the near walls
  drop out with no code deciding which. `roomFaces()` is the pure placement
  function the tests read; the model supplies `room` (L, W, H, ceiling).
  - The ceiling is drawn **lifted** (exploded, 0.55 × H) and double-sided,
    seen from above like a reflected ceiling plan. A camera below the floor
    looking up was tried at several angles and always read as a box seen from
    outside — do not bring a "Below" view back.
  - Drag turns it (horizontal on touch: `touch-action: pan-y` keeps vertical
    swipes scrolling the page); arrow keys turn it; Above / Level / Reset ease
    there, a drag does not. End walls and ceiling are shaded with
    `filter: brightness`, not a colour, so depth reads in every theme.
  - Each wall panel carries its letter (bottom centre: the corners are
    overlapped by the neighbouring wall, the top by the lid) and draws its own
    openings, so a door on C is on C only.
- **Printed take-off** = surfaces table, order, then one ink drawing per
  surface (`GypsumTakeOffSheet`). It draws `layout.pieces` — rectangles the
  model places in surface mm — and labels each with the model's `len`, so the
  sheet places nothing itself. All drawings share the widest surface's scale,
  so a short wall prints short. A drawing never splits: one that does not fit
  moves to the next page whole. Colours live in `99-print.css`. A figure
  somebody typed (bag weight, waste, screw rate, skim) prints as typed: a
  12.5 kg bag is not 13.
- **Three preset libraries**, because a board, a joint filler and an
  adhesive are bought separately and mixed freely (a Gyproc board with Knauf
  filler is an ordinary job), and one table carrying all three got too wide
  to manage. Each has its own card, list and Manage dialog:

  | Library | Constant / save key | Fields | Defaults |
  |---|---|---|---|
  | Board | `DEFAULT_GYPSUM_PRESETS` / `gypsumPresets` | sheet W, L, screws/m², € per sheet | Knauf GKB 12.5 (20/m²), Gyproc GN 13 (13/m²) |
  | Joint filler | `DEFAULT_GYPSUM_FILLER_PRESETS` / `gypsumFillerPresets` | kg per m of joint, bag kg | Knauf Uniflott 0.25 kg/m |
  | Adhesive | `DEFAULT_GYPSUM_ADHESIVE_PRESETS` / `gypsumAdhesivePresets` | kg/m², bag kg | Knauf Perlfix 5, Gyproc DriWall 4.3 |

  Gyproc has no filler entry: it publishes its filler per m² of board, not
  per metre of joint, and a converted figure would be a guess. "Joint filler"
  is the taping filler, not adhesive; the data keeps the older name
  `compoundRate` / `compound`, since saved projects carry it. Sources are in
  `config.js`.

  The libraries are data (`LIBRARIES` in `components/GypsumPresets.jsx`), and
  one hook and the components in `components/PresetLibrary.jsx` serve all of
  them, and Concrete's too (below): `usePresetLibrary`
  (presets, the applied one, apply/save), `PresetField` (a field with the
  shared `MaterialPresetDropdown`, which takes a `describe` for presets that
  are not sizes), `ManagePresetsButton` (local mode only, as on Pattern
  Layouts) and `PresetManager` (the table, in a `Modal`). A card header names
  the applied preset through the shared `SelectedPresetDetail`, which takes a
  `detail` string for the same reason. The server keeps each library to its
  own fields (`gypsumLibraryValidator`), so a board preset saved before the
  split drops the filler and adhesive figures it used to carry.
  A preset is applied only while the fields hold its values
  (`presetApplied`, from the `values` a page passes): editing its row stops
  naming it in every room that used it, on screen and on the order, and
  putting the row back names it again.

## Concrete tool

Self-levelling and screed consumption: area (typed, or length × width),
thickness (an average, or four corners averaged), then kilograms and bags from
the product's rate. All figures come from `utils/take-off.js`; the page and
`TakeOffSheet` render it.

- **Product presets are on the shared preset system** (`components/PresetLibrary.jsx`,
  the one Gypsum's three libraries use), as `CONCRETE_LIBRARY` in
  `Concrete.jsx`. The consumption field opens the product list; applying one
  fills consumption, bag weight and bag price, and the product is named above
  the Consumption & Packaging section, and on the printed take-off. A hand
  edit of any of the three stops naming it, and so does an edit to its row in
  Manage Presets, because the calculator still holds the old values. A preset
  missing its rate or bag weight is refused with a message, not applied
  half-way; the next hand edit or a reset clears the message.
- **Manage Presets** opens the table in a dialog, and shows only where Save
  Defaults can write (local mode), as on Gypsum and Pattern Layouts. It
  replaced a collapsible table that sat on the page everywhere, GitHub Pages
  included, where its Save Defaults could not save.
- The keys did not change: `DEFAULT_CONCRETE_PRESETS` / `concretePresets`
  (name, rate, bagKg, bagPrice), and the drafts `Concrete.jsx:presets` and
  `Concrete.jsx:activePreset`, so saved defaults and projects carry over.
- **One `job` object** (`Concrete.jsx:job`) holds both switches and every
  typed field, as Gypsum's does, so reset, the model call and the "anything
  typed yet" check read one list. It replaced thirteen drafts of a field each;
  a project saved with those opens with them gathered into `job`
  (`legacyJob`), and the old keys are dropped. Reset clears the fields and
  leaves the two switches. A field is empty only when nothing is in it: 0 is
  a value, so a 0 mm corner is not marked as missing.
- **The screen shows the model's rounding**, the figures the printed sheet
  states: area to 2 decimals, average thickness and fall to 1. It used to
  round again (20.25 m² read 20.3 on screen, 12.5 mm read 13).
  A figure somebody typed (a length, a corner, the bag weight) prints as
  typed, never rounded: a 12.5 kg bag is not 13.
- **A figure still waiting for a field is a dash**, never 0, and the result
  card says what to enter (its phone bar shows the dash alone). The model says
  which are known (`known`), from the fields and not from the rounded figures:
  0.0036 m² reads 0.00 and still takes a bag.
- **Bags round up with a tolerance** (`EPS` in `take-off.js`), as Gypsum's
  sheets do: 10 m² × 10 mm × 2.2 kg is 220.00000000000003 kg in floating
  point, and a plain ceiling bought 12 bags for a pour that fills 11.
- Gone with the old system: its own copy of the dropdown, the "updated" tag
  that flashed in the section head, `NumInput`'s `note` (the preset's name
  under the field, Concrete's only), and `DetailSection`, which nothing else
  used.

## Pipe Wrap tool

Wrap length round an insulated pipe: π × (pipe Ø + 2 × thickness), plus an
overlap, less a gap. The figures come from `utils/pipe-wrap.js`
(`buildPipeWrap`), which the page and its diagram both read; it takes typed
text or numbers alike, and the page stores numbers only (the sliders included).
No length shows before both sizes are in: a pipe alone gave one that came up
short by 2·π·thickness. The card names the missing one (`wrap.missing`); a
thickness of 0 is an answer and gives the bare circumference.

- **The diagram** (`WrapDiagram` in the page) is drawn only once both
  sizes are in: before that its figures would be ones nobody entered. The
  outer ring always fills the frame and the pipe is drawn in proportion
  inside it, never above 80% of the ring (`PIPE_MAX`), so thin material still
  shows as a band and its gap and overlap are visible. A pipe drawn too small
  for its label inside is labelled under the ring.
- **On a phone the sum goes under the ring.** The ring and the sum are two
  drawings, each half of one 420-unit frame, in a row that wraps below that
  width, so the words are never drawn under their size.
- **The gap and overlap** are wedges of the ring, each its share of the
  circumference, and together never more than one turn (the model clamps
  them): 150 mm of overlap on a 62.8 mm wrap is the full ring, not 2.4 turns
  drawn out of sight.
- **The sum** is monospaced, so its width is known from its
  length; a line too long for the frame is drawn condensed
  (`lengthAdjust="spacingAndGlyphs"`) rather than cut off at the edge.
- **Adjustments** start closed, since most wraps need neither. Closed, the
  heading still says what is applied ("+30 mm overlap · −10 mm gap"), so an
  overlap left from the last pipe cannot apply out of sight. Its number fields
  are named by the labels beside them. The slider's flex basis is the width it
  needs to be usable: where the field leaves less, as on most phones, it takes
  a line of its own.
- **Undo takes back a button** (`useDocHistory`, key `pipe-wrap`): a size
  button or a reset, as one step holding all four values. Slider moves are not
  steps, as on Pattern Layouts.
- **Global Reset** asks first and clears all four fields, as on Concrete. It
  also remounts them (`resets` in their keys, on Concrete and Gypsum too): a
  field that could not read its entry reports "", so clearing the value alone
  changes nothing and left the text and its message behind.
- Colours and type are classes (`.pw-diag-*` in `92-pipe-wrap.css`), not
  inline styles.

## Golden Ratio tool

Seven descending steps, `base / φ^n`, from `utils/golden-ratio.js`
(`buildSeries`; `PHI` is (1 + √5) / 2, shown as 1.6180339887499). The page
reads every figure from it.

- **Entries** are `{ id, value, suffix }` in App's `grItems`, one card each
  (A, B, C: the tone system, `getLinkedCardTone` / `getLinkedCardMarker`).
  The value is a shared `NumInput` labelled "Value A (mm)", so each field and
  its apply button carry the card's letter; the label is "Custom label A".
- **A base under 1 is refused**, a minus included, and not clamped: the field
  keeps what was typed and says why, and no series is drawn for a number nobody entered.
- **The base shows as entered** (12.5), the steps in whole millimetres, since
  they are marked out. The base used to show rounded (13) while its series was
  worked from 12.5.
- **No per-entry Save (2026-11-04).** Each card had a Save that only painted
  a stripe while the entry matched its saved copy; the series always came from
  the typed value, and Save Defaults ignored the copy. With per-page projects
  keeping the values, the user had it removed, and with it the `saved` and
  `savedCommitted` fields (`DEFAULT_GR`, and the server's validator, which
  drops them from a list saved with them). Reset clears a card's value and
  label, text the field could not read included, and is an undo step when there
  was something to clear.
- `useLinkedCardHighlight` lights the preview card of the control card in use,
  pressed or tabbed into.

## Guider tool

Reference/guide page. The left column holds one `ControlPanel` per category,
built from the module-level `CATEGORIES` in `components/Guider.jsx` (each with
its own `panelId` and open state); the right column shows the selected entry.
An entry names the component it opens (`View`), so adding one is one line in
its category's `entries`, and there is no routing branch to forget.

- **The open entry is a draft** (`Guider.page:selected`), so leaving the page
  and coming back, or opening a project, shows the guide its values belong to.
  It used to be plain state: a Guider project opened on "No entry selected",
  its pipe values hidden behind an entry. The entry buttons carry
  `aria-pressed`.
- **Electrism** (`control-guider-list`): `Lihtlüliti`, `Veksellüliti` — inline
  SVG schematics: square dashed switch boxes with open-circle contacts and a
  floating lever, consistent stroke widths (`r=4.5`, `strokeWidth=2`). Both are
  a `WiringGuide`: the page head, the diagram in a "Skeem" card and the
  numbered "Ühendused" list, with the card head the pipe calculator uses
  (`.guider-card-head`). A connection names its `wire` (`phase`, `neutral`,
  `traveller`), which picks its dot's colour, the one the diagram draws it in. Both diagrams
  are drawn from the same parts (`Wire`, `Contact`, `Switch`, `Lamp`,
  `Legend`).
  Diagram text and the list are classes (`.guider-wire-*`, `.guider-conn-*`
  in `50-preview.css`); each SVG is a named `role="img"`.
- The page's frame (title, empty state, the "Electrism" heading) is in
  English and the guides in Estonian: the user's choice, kept as it is.
- **Ruukki** (`control-guider-ruukki`): `Vihmaveesüsteemid` opens
  Toru põlv 70° (`components/guider/ToruPolv70.jsx`), a two-way calculator
  for a pipe offset made of two 70° elbows: `B = L·sin α + C`. B is measured
  from the **wall**, as the manufacturer's chart measures it, so the lower
  pipe's ~30 mm stand-off is inside C and is not added on top. C = 152 mm was
  fitted to that chart (±5 mm); outside L 100–1150 the answer carries an
  extrapolation warning. The maths is in `utils/downpipe-offset.js`.
  - **Entry.** B is first and is the entered field by default (it is what gets
    measured on site); whichever of B or L was typed last stays fixed and the
    other follows as you type (`NumInput live`), shown in `--accent`. α and C
    are folded into a summary cell and open from **Muuda**, because they are
    rarely changed. An empty page shows no prompt — only real errors and the
    extrapolation warning are drawn. A B under the two elbows, a minus
    included, keeps what was typed and says it is too short.
  - **Layout** is a datasheet: the B / L / parameters strip, the schematic and
    the graph side by side at one height, and a footer with the formula and the
    chart's limits. Breakpoints are container queries on `.guider-sheet`,
    because the preview's width depends on the sidebar and the control column,
    not the viewport.
  - **Schematic** is the manufacturer's drawing, deliberately not scaled to the
    input; its B and L labels carry the current values, and the wall line
    stands clear of the pipe.
  - **Graph** of L against B (B 200–1250, L 50–1150, 100 mm grid) draws the
    line for the current α and C and marks the result; pressing or dragging
    sets the value through the entered field, one undo step for the whole
    press. On touch nothing is set until the finger lifts in place or moves
    sideways: a finger landing there is often scrolling the page. It is drawn at its measured pixel
    width (ResizeObserver), not a scaled viewBox, so tick labels stay legible on
    a phone.

## Timesheet tool

Rows of start, end and lunch, each worked out by `rowResult` in
`utils/timesheet.js` beside the parsers it uses (`parseTime`, `parseLunch`):
H:MM, a quarter-hour decimal, and a status (`empty`, `partial`, `ok`, `warn`,
`error`). Only `ok` rows count toward the total, and the total is the summed
minutes, rounded to a quarter hour once.

- **Rounding is the user's open question, and stays as it is until they
  decide.** Each row rounds its own decimal, and the total rounds the summed
  minutes, so two 8:07 days read 8.00 + 8.00 against a 16.25 total (and Copy
  decimal copies 16.25). The other choice is to add the rounded rows.
- **The total is a dash until a row has a worked time**, as on the other
  calculators, not 0:00.
- **A phone opens its number keys** (`inputMode="decimal"`): 830 and 8,30 both
  read as 8:30. Those keys carry a comma in Estonian, so `,30` in Lunch is 30
  minutes, as `.30` is.
- **A day may end at 24:00**, but none starts there.
- **Tab** walks Start, End and Lunch and rolls into the next row; off a
  filled last row it adds one. Off an empty last row it carries on to the
  row's remove button and the presets: adding a row on every Tab was a trap a
  keyboard could never leave. Arrow keys move across the grid
  (`utils/grid-nav.js`).
- **Labels follow the row's place on screen** ("Start time, row 1", "Remove
  row 1"), not its id, which never renumbers after a removal.
- **Clear all** is one click and an undo step, unlike the other pages' two-click
  resets: kept as it is. A press that changes nothing takes no step.
- Copy decimal is a `.ts-copy` on the control scale, laid out across the card
  by `.result-card-print`, like the other pages' Take-off buttons.
