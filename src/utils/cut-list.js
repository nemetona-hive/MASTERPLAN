/*
 * What a layout contains, described once, for anything that has to render it
 * as a document.
 *
 * ONE MODEL, ONE RENDERER — and the model still earns its keep.
 *
 * `CutListSheet` prints this and nothing else consumes it. Printing is the only
 * export this app has, deliberately: a cut list is read at a saw and a take-off
 * is read down the phone to a merchant, and neither is a place anybody opens a
 * spreadsheet. So the rule is NOT "a second format will reuse this" — no second
 * format is coming.
 *
 * What it buys is that a figure is derived once. `take-off.js` shows the shape
 * at its clearest: the Concrete page reads its own on-screen numbers out of the
 * model, so the screen and the printed sheet cannot disagree about how many
 * bags somebody buys. Two places that can round is the failure, and a renderer
 * is one of the places. **Put a new derivation in the model, never in a
 * renderer** — including when the "other renderer" is the page itself.
 *
 * EVERYTHING NUMERIC IS A NUMBER, not a formatted string. The sheet formats on
 * the way to the page. Format here and the next renderer has to parse its own
 * strings back — which is how a millimetre figure reaches a spreadsheet as text
 * that cannot be summed.
 *
 * ── What a cut list is for ────────────────────────────────────────────────
 *
 * The sheet does carry the layout picture (`drawing`, the viz-card drawn as it
 * is on screen), but that is orientation, not the point. The point is the two
 * questions somebody standing at a saw actually has.
 *
 *   Which pieces go in which row, in order?      -> `rows`
 *   Where does each cut piece come from?         -> `panels`
 *
 * The second is the one worth printing. `simulate()` runs the remainder of a
 * cut panel into the START of the next row — the `cut` segment and the
 * following row's leading `offcut` share a `sourceId` — so one stock panel
 * yields two placed pieces in two different rows. A list that only said "row 3
 * needs a 340" would have you cut a fresh panel for it and throw away the 910
 * you were already holding. `panels` says: this panel, cut once, both halves
 * used, here and here.
 *
 * ── Which dimension is which ──────────────────────────────────────────────
 *
 * Worth stating, because the two are easy to swap and the simulation's own
 * parameter names invite it: `simulate(W, H, PP, PL, …)` is called as
 * `simulate(sW, sH, PLa, PPi, …)`, so inside it **PL is PPi and PP is PLa**.
 *
 * In the UI's terms, and the ones used here:
 *
 *   PPi  material LENGTH  — steps along a row, and so is the piece that gets
 *                           cut. This is the stock a panel entry describes.
 *   PLa  material WIDTH   — the row's height. Never cut by this simulation.
 *
 * Read them the other way round and every panel's waste is computed against
 * the wrong stock, which still produces plausible figures.
 */

/* Rounded to a tenth of a millimetre. The simulation works in floats and a
   width lands on 339.99999999999994 often enough to matter; a saw does not
   care past a tenth, and neither does a printed sheet. Done in the MODEL so
   every renderer gets the same number, rather than each rounding its own way
   and the totals disagreeing between two formats. */
const mm = value => Math.round(Number(value) * 10) / 10;

/*
 * The rows in the order the screen shows them.
 *
 * `rowStart: "bottom"` reverses the drawing, and the printed list has to
 * follow: a sheet that numbers row 1 at the top while the preview numbers it at
 * the bottom is worse than no sheet, because both look right on their own. The
 * ordering rule lives here so the two cannot drift — `LayoutVisualization` does
 * the same thing to draw, and the day it stops, this is where the answer is.
 */
function orderRows(rows, rowStart) {
  const indexed = (rows || []).map((row, idx) => ({ row, idx }));
  return rowStart === "bottom" ? indexed.reverse() : indexed;
}

const KINDS = {
  full: "full",
  cut: "cut",
  offcut: "offcut",
  gap: "gap",
  edge: "edge"
};

/**
 * Builds the cut list for one computed layout, or null if there is nothing to
 * print.
 *
 * Null rather than an empty document, deliberately: a sheet with a header and
 * no pieces is a thing somebody carries to a saw and then discovers is blank.
 * The caller uses the null to keep the button disabled.
 */
export function buildCutList(result, sh, layout) {
  if (!result || !Array.isArray(result.rows) || !result.rows.length) return null;

  const meta = result.meta || {};
  const ordered = orderRows(result.rows, sh && sh.rowStart);

  /* Row numbers are the printed sheet's own, counting from the top of the
     drawing down — never the simulation's array index, which runs bottom-up
     when the pattern starts there. `sourceRow` keeps the original index so a
     reader comparing against the app can find the same row. */
  /* Rows narrower than the material, as the simulation found them
     (`result.ripped`): each piece in one is ripped along its length to the
     row's width. Keyed by the simulation's row index. */
  const ripBySource = new Map((result.ripped || []).map(r => [r.row, r]));
  const rows = ordered.map(({ row, idx }, position) => ({
    number: position + 1,
    sourceRow: idx,
    height: row.h === undefined ? null : mm(row.h),
    ripTo: ripBySource.has(idx) ? mm(ripBySource.get(idx).width) : null,
    pieces: (row.segs || []).filter(seg => seg.type !== "joint").map(seg => ({
      kind: KINDS[seg.type] || seg.type,
      width: mm(seg.w),
      // Only a cut and its offcut carry one, which is what makes it the join
      // between the two lists below.
      panel: seg.sourceId || null
    }))
  }));

  const stock = mm(meta.PPi || (sh && sh.PPi) || 0);
  const plan = result.stockPlan;
  if (!plan) return null;
  const rowNumbers = new Map(rows.map(row => [row.sourceRow, row.number]));
  const panels = plan.panels.map(panel => {
    const pieces = panel.pieces.map(piece => ({
      width: mm(piece.width), row: rowNumbers.get(piece.row), kind: piece.kind,
      ripTo: ripBySource.has(piece.row) ? mm(ripBySource.get(piece.row).width) : null
    }));
    const cut = pieces.find(piece => piece.kind !== "offcut") || pieces[0];
    return { id: panel.id, stock: mm(panel.stock), pieces, cut,
      offcut: pieces.find(piece => piece.kind === "offcut") || null,
      waste: mm(panel.waste) };
  }).sort((a, b) => a.cut.row - b.cut.row || a.id.localeCompare(b.id));

  const count = kind => rows.reduce(
    (total, row) => total + row.pieces.filter(p => p.kind === kind).length, 0);

  const gaps = rows.flatMap(row => row.pieces.filter(p => p.kind === KINDS.gap));

  return {
    system: {
      id: layout && layout.id ? layout.id : null,
      title: layout && layout.title ? layout.title : null
    },
    surface: {
      width: mm(meta.surfaceW || (sh && sh.W) || 0),
      height: mm(meta.surfaceH || (sh && sh.H) || 0),
      direction: meta.direction || (sh && sh.direction) || null
    },
    material: {
      // Named as the fields are labelled on the page, so a reader can check the
      // sheet against the controls without translating.
      width: mm(meta.PLa || (sh && sh.PLa) || 0),
      length: stock
    },
    totals: {
      full: count(KINDS.full),
      cut: count(KINDS.cut),
      offcut: count(KINDS.offcut),
      edge: count(KINDS.edge),
      /* Stock panels to buy: every full panel placed, plus one per panel that
         had to be cut. An offcut is NOT bought — it is the other half of a
         panel already counted, and adding it is the double-count that turns a
         material order into an over-order. */
      panelsToBuy: plan.panelsToBuy,
      /* Stock panels bought and placed uncut. Not `full`: a long-short long
         piece is a full piece cut from longer stock, and counting it here
         would print more whole panels than are bought. */
      whole: plan.whole
    },
    /* A gap is a hole the layout could not fill, and it prints. A cut list that
       quietly omitted them is a plan that does not fit the surface, carried to
       a saw by somebody who had no way to know. */
    gaps: {
      count: gaps.length,
      width: mm(gaps.reduce((total, piece) => total + piece.width, 0))
    },
    /* Rows narrower than the material, in sheet order: which row, the width
       its pieces are ripped to, what comes off each, and how many pieces. */
    ripped: rows.filter(row => row.ripTo !== null).map(row => {
      const found = ripBySource.get(row.sourceRow);
      return { row: row.number, width: mm(found.width), off: mm(found.off), pieces: found.pieces };
    }),
    rows,
    panels,
    /* The layout as the viz-card draws it, passed through untouched. The sheet
       draws it with the screen's own `LayoutVisualization`, so the printed
       picture is the on-screen one by construction — row order, piece widths
       and carry lines included — rather than a second drawing that could
       disagree with it. Nothing here is derived; it is the result as computed. */
    drawing: { result, rowStart: (sh && sh.rowStart) || "top" }
  };
}
