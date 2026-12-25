# Documents the app produces

*Part of the [MASTERPLAN developer guide](../MASTERPLAN_DEVELOPER_GUIDE.md).*

## Export — the printed documents

**Printing is the only export, and that is a decision.** A CSV was proposed and
declined: a cut list is read at a saw and a take-off is read down the phone to a
merchant, and neither is a place anybody opens a spreadsheet. The same test the
timesheet failed — an export has to beat what is already there, and for these
two documents paper or a phone screen already wins. Do not add a second format
without a workflow that a printed sheet cannot serve.

`downloadFile` went with it. It was exported, never called, and kept alive only
by its own test — a shape worth recognising, because `analyze:code` reports no
unreferenced exports for exactly that reason: a test that exists because the
function does will hold dead code up indefinitely. If a download is ever wanted,
it is eight lines, and the one non-obvious part is written down here: revoke the
object URL a tick after `click()`, never in the same turn, or Firefox and Safari
cancel the save before it starts.

**There is no PDF library, and there should not be one.** The browser's own
"Save as PDF" *is* the print dialog, so a PDF export is a print stylesheet plus
`window.print()`. A bundled writer would cost more than the whole app — jsPDF
alone is over the 250 KiB budget `components.js` is held to — to reproduce what
every platform already does, with worse font handling. MONEYFLOW ships no PDF
dependency either.

Three documents ship: the **cut list** (`utils/cut-list.js` →
`components/CutListSheet.jsx`, from the pattern-layout page), the **concrete
take-off** (`utils/take-off.js` → `components/TakeOffSheet.jsx`) and the
**gypsum take-off** (`utils/gypsum-take-off.js` →
`components/GypsumTakeOffSheet.jsx`). A "take-off"
is the trade term — you take quantities off a drawing and turn them into a list
of what to buy.

They share one stylesheet. `.doc-sheet*` is the chrome every document uses; a
prefix of its own (`.cut-*`) is for what only one has, because the cut list's
piece chips mean nothing on a take-off. A second print stylesheet would drift
from the first within a change or two.

**One model, one renderer — and the model still earns its keep.** With no second
format coming, the rule is not "something else will reuse this". What it buys is
that a figure is derived once, and the second place that can round is *the page
itself*. Put a new
derivation **in the model, never in a renderer** — written per format it becomes
two lines that agree today and disagree after the next change, and what you get
is a printout and a spreadsheet of one job with different totals. Everything
numeric in the model is a **number**; the sheet formats on the way to the page.

What the sheet is for is the `panels` table, not the row list. The simulation reuses
what is left of a cut panel, at the start of the next row or in any row that
saves a panel. The pieces share a `sourceId`, so one stock panel yields two or
more placed pieces, often in different rows. A list that only said "row 3
needs a 340" would have you cut a fresh panel and bin the 910 already in your
hand.

The take-off takes this further than the cut list did, and deliberately: it
takes the **raw fields** and does the arithmetic, and `Concrete.jsx` reads its
own on-screen figures back out of it. The page used to compute for the screen,
which would have left a printed sheet redoing the same maths — two places that
can round, over the one number where that matters most:

> `bagsExact` is 413.33 and `bagsToBuy` is 414.

Both are real answers to different questions, and a screen showing one while a
printout showed the other is how somebody buys the wrong amount of concrete. The
sheet prints both, and prices the one you buy. **A page whose figures a document
also states should read them from the model, not beside it.**

Figures print through `utils/format.js` (`nf`, `mm`, `eur`), shared by every
sheet and by the pages' own euro figures, so a screen and its paper cannot
format one number two ways. Millimetres print through `mm()`:
no thousands separator (`5000`, not `5,000`), a decimal comma only when there is
a fraction (`12,5`), and no `,0` on a whole number (`80`).

Three things that are easy to get wrong here:

- **`PPi` is the material LENGTH and is what gets cut; `PLa` is the WIDTH and
  sets the row height.** The simulation's own parameter names invite the
  opposite reading: inside it `PL` is `PPi`. Swap them and every waste figure is computed
  against the wrong stock, and still looks plausible.
- **Printing happens in an effect, not in the click.** `window.print()` is
  synchronous and blocks on the dialog, so calling it from the handler opens a
  dialog over a sheet React has not committed — a blank page. The effect waits
  a frame after the commit.
- **The sheet portals to `<body>`.** That is what lets print hide the app with
  `body > *:not(.cut-sheet)` — by position rather than by name, so it keeps
  working when the shell gains a wrapper.

`src/styles/99-print.css` is the only stylesheet exempt from the hardcoded-colour
audit, and the reason is that **there is no theme on paper**: `--bg` printed is a
black rectangle the size of the page, and any token would make the document
depend on which theme was active when somebody pressed print. It is registered
last in `build-styles.js` — a new stylesheet must be added to `STYLE_SOURCES` or
it is silently absent, which `npm run analyze:code` reports as an unregistered
style.

**A row is called what the drawing calls it.** The list numbers rows R1 first,
whichever side R1 is laid from, because the drawing on the same sheet labels
them that way; numbering from the top of the drawing made its R4 the list's
Row 1. In a vertical layout the model says "Column" and "top to bottom".

**The cut list carries the layout drawing, and it is the viz-card itself.** The
model passes the computed layout through as `drawing` and `CutListSheet` renders
it with `LayoutVisualization`, so the printed picture cannot drift from the
page's. Its **pieces keep the theme's colours** — the user asked for it to look
like the card (2026-12-06) — so they print in whichever theme is on. Its
**ground does not**: the card's dark frame and row bands are paper, and row
labels and dimension legends are ink. The screen's `max-width: 1024px` rule
that hides piece widths also matches an A4 page, so print turns them back on;
piece widths show on every row on paper (`alwaysShowLabels`), unlike the
in-page card, which drops them past ten rows.

The drawing is **last, on a page of its own, as large as the page allows**
(user's call, same day). The section is a CSS size container one printable
page tall, and the frame takes the largest box of the drawing's shape that fits
— `--viz-ratio`, written inline by `LayoutVisualization`, carries the shape to
CSS. A drawing wider than tall (ratio over 1.05, where both orientations fit it
the same) gets a landscape page through a named `@page`; `CutListSheet` reads
the ratio off the drawing's own viewBox rather than recomputing it. The section
heights (272mm upright, 186mm landscape) sit just under the printable box; any
taller and Chrome emits a blank page after it.

**A row narrower than the material is ripped, and every document says so.**
The surface usually ends part-way across the last row (or column):
`H − (count − 1) × PLa`. Each piece in it is ripped along its length to that
width. `findRippedRows` in `simulation.js` finds it once, marks the row
`ripped`, and returns `result.ripped`. The summary's *Ripped row width* and
*Pieces to rip* lines read that list, and hovering either one highlights the row
in the drawing. The cut-list model reads the same list too, for the *Pieces to
rip* figure, the rip note under Material, and "rip to N" on each piece in Cuts
and on the row in Rows. None of them re-measures row heights.

In the drawing (the user's pick of two sketched options, 2026-12-06), a ripped
row keeps a full material-width lane in both directions. Its pieces are drawn
to scale, and the rest of the lane is the strip that comes off them. That strip
is hatched in `--warning` behind a thin dashed rip line, and it lies past the
surface edge. Each piece is outlined across the full material width, piece and
strip together, as the board it starts as (the user's follow-up the same day).
The text "rip off N", or the longer "rip off N — row W of M" when there is room,
sits in the longest panel's share of the strip, so no panel border crosses it.
It is drawn only when legible, at least 1.2% of the drawing. On paper the strip is ink. `exactRows` (the gypsum page)
opts out and keeps drawing its ripped lanes at their real width.

## Installable app (the manifest)

`manifest.webmanifest` makes this installable: its own window, its own taskbar
and home-screen icon, its own identity rather than a tab grouped under the
browser. It matters more here than on a desktop-only tool — this is the one that
gets opened on a phone on a job.

**Every path in it is relative, and has to stay that way.** Pages serves this
from `/MASTERPLAN/`, not a domain root, so a leading slash would scope the app
to the whole `github.io` origin — claiming every other project on it — and 404
every icon. The trap is that it reads correctly either way on `npm run dev`,
which serves from the root; `tests/manifest.test.js` is what actually holds the
line.

The icons come from `node scripts/make-icon.js`, alongside the `.ico`, from the
same Font Awesome glyph — so the taskbar icon and the installed app cannot drift
into two different marks. It is **not** part of `npm run build`: icons change
about once a year and are run by hand.

Two purposes, and they want opposite things, which is why there are three files:

| Icon | Purpose | Shape |
|---|---|---|
| `icon-192`, `icon-512` | `any` | drawn unchanged, so it fills its canvas and stays transparent — the platform supplies the ground, light dock or dark |
| `icon-maskable-512` | `maskable` | cropped to whatever shape the platform likes, with only a circle of 80% of the edge guaranteed. The mark sits at 52% of the canvas so its diagonal clears that circle, on an **opaque** ground — a transparent maskable icon crops to a hole |

The manifest and its icons are hashed into the build id like everything else a
visitor loads, so `npm run deploy:check` cannot report a changed manifest as
already live. `background_color`, `theme_color` and the `theme-color` meta tag
are three copies of graphite's `--bg`; a test keeps all three in step with
`themes.js`.


The simulation now owns stock allocation (`stockPlan`). The cut-list model maps
its row references into document order without reallocating pieces. A panel can
supply more than two cuts, including S4 long and short pieces. An S4 long
piece is `full` even when it comes out of longer stock (the user's call,
2026-11-10); its panel reference is what puts it in the Cuts table. So the
sheet's "Whole panels" is `totals.whole`, the stock plan's uncut panels, not
`totals.full`, which would count those long pieces as panels bought whole. Intentional
`joint` segments are layout spacing, not material, and are omitted from the
table. Quantities exclude saw kerf and fitting allowances, explicitly stated on
the document. Editing calculation inputs invalidates a previously staged print
sheet so a later print cannot silently reuse the previous job.

All four corner measurements must be supplied before a corner-based take-off is
ready; explicit zero is valid. A partial product specification containing an
invalid value also blocks printing.

Long cut-list sections carry `.doc-sheet-block--table`: their heading and note
stay with the first table rows, while the body may begin in the room remaining
on the current page. Table headers repeat after a page break. Do not restore a
position-based exception such as `:last-of-type`; the Cuts table can be long as
well as the final Rows table, and making it indivisible leaves most of the first
page blank.
