import { React, ReactDOM } from "../react-globals.js";
import { DocHead } from "./DocHead.jsx";
import { LayoutVisualization } from "../Visualization.jsx";

/* The drawing's page turns landscape when the drawing is wider than this.
   It is where the two fit the same: the printable box is about 172 × 250 mm
   upright and 259 × 164 mm on its side (99-print.css, .cut-drawing), and
   164 × r passes 172 at r ≈ 1.05. Past it, landscape draws it larger. */
const LANDSCAPE_RATIO = 1.05;

/**
 * The cut list as a printed document.
 *
 * There is no PDF library here and there should not be one: the browser's own
 * "Save as PDF" is the print dialog, so a PDF export IS a print stylesheet plus
 * `window.print()`. A bundled writer would cost more than the whole app —
 * jsPDF alone is over the 250 KiB budget `components.js` is held to — to
 * reproduce something every platform already does, with worse font handling.
 * MONEYFLOW reached the same conclusion and ships no PDF dependency either.
 *
 * PORTALLED TO <body>, and that is what makes the print rule simple: the sheet
 * becomes a sibling of the app shell rather than a descendant, so print can
 * hide everything else with `body > *:not(.doc-sheet)` — by position rather
 * than by name, which keeps working when the shell gains another wrapper.
 *
 * Hidden on screen at all times. The page behind the dialog stays exactly as it
 * was; nothing about asking for a document should rearrange what you were
 * looking at.
 *
 * It renders from the model in `utils/cut-list.js` and derives nothing of its
 * own — every figure here was computed once, so a second renderer cannot
 * disagree with this one. Formatting is the exception, and belongs here: the
 * model holds numbers.
 */

const KIND_LABEL = {
  full: "Full",
  cut: "Cut",
  offcut: "Offcut",
  edge: "Edge",
  gap: "Gap"
};

/* The model has already rounded to a tenth, so `String` is the whole of the
   formatting: 800 prints as "800" and 800.5 as "800.5". Written as a named
   helper rather than inlined because it is the seam where a unit or a locale
   would go, and there are a dozen call sites below. */
const mm = value => String(value);

function PieceRun({ pieces }) {
  return (
    <span className="cut-run">
      {pieces.map((piece, i) => (
        <span key={i} className={`cut-piece cut-piece--${piece.kind}`}>
          {mm(piece.width)}
          {piece.panel && <span className="cut-ref">{piece.panel}</span>}
          {piece.kind === "gap" && <span className="cut-ref">gap</span>}
        </span>
      ))}
    </span>
  );
}

export function CutListSheet({ list }) {
  const drawingRef = React.useRef(null);
  const [landscape, setLandscape] = React.useState(false);
  const drawing = list && list.drawing;
  /* Read off the drawing's own viewBox rather than worked out again from the
     layout: the label margins are part of its shape, and only the component
     that draws them knows how wide they came out. */
  React.useLayoutEffect(() => {
    const box = drawingRef.current?.querySelector("svg.viz-svg")?.getAttribute("viewBox");
    const [, , w, h] = (box || "").split(/\s+/).map(Number);
    setLandscape(w > 0 && h > 0 && w / h > LANDSCAPE_RATIO);
  }, [drawing]);

  if (!list) return null;

  const { surface, material, system, totals, gaps, panels, rows, ripped = [] } = list;
  const ripPieces = ripped.reduce((n, r) => n + r.pieces, 0);

  return ReactDOM.createPortal(
    <div className="doc-sheet">
      <DocHead title="Cut list">
        {/* SYSTEMS titles already end in "layout" (config.js), so this
            takes them as they are rather than appending the word twice. */}
        {system.title || "Layout"} ·{" "}
        {mm(surface.width)} × {mm(surface.height)} mm ·{" "}
        {surface.direction === "V" ? "vertical" : "horizontal"}
      </DocHead>

      <section className="doc-sheet-block">
        <h2 className="doc-sheet-h2">Material</h2>
        <dl className="doc-sheet-facts">
          <div><dt>Piece</dt><dd>{mm(material.length)} × {mm(material.width)} mm</dd></div>
          <div><dt>Whole panels</dt><dd>{totals.whole}</dd></div>
          <div><dt>Panels to cut</dt><dd>{panels.length}</dd></div>
          {/* The figure somebody orders against. An offcut is deliberately not
              in it: it is the other half of a panel already counted. */}
          {ripPieces > 0 && <div><dt>Pieces to rip</dt><dd>{ripPieces}</dd></div>}
          <div className="doc-sheet-fact--lead">
            <dt>Panels to buy</dt><dd>{totals.panelsToBuy}</dd>
          </div>
        </dl>
        {/* A row narrower than the material: the saw has a second job on it,
            along the length, and nothing else on the sheet would say so. */}
        {ripped.map(r => (
          <p key={r.row} className="doc-sheet-rip">
            Row {r.row} is {mm(r.width)} mm wide, narrower than the {mm(material.width)} mm
            material: rip its {r.pieces} {r.pieces === 1 ? "piece" : "pieces"} to{" "}
            {mm(r.width)} mm ({mm(r.off)} mm off each).
          </p>
        ))}
        {gaps.count > 0 && (
          <p className="doc-sheet-warn">
            This layout leaves {gaps.count} {gaps.count === 1 ? "gap" : "gaps"} totalling{" "}
            {mm(gaps.width)} mm. It does not fill the surface — check the minimum joint
            before cutting to it.
          </p>
        )}
      </section>

      {panels.length > 0 && (
        <section className="doc-sheet-block doc-sheet-block--table">
          <h2 className="doc-sheet-h2">Cuts</h2>
          <p className="doc-sheet-note">
            One row per stock panel. Cut the listed pieces for their numbered rows.
            Saw kerf and fitting allowance are not included; allow for them before cutting.
          </p>
          <table className="doc-sheet-table">
            <thead>
              <tr>
                <th>Panel</th><th>Pieces to cut → row</th><th>Waste</th>
              </tr>
            </thead>
            <tbody>
              {panels.map(panel => (
                <tr key={panel.id}>
                  <td className="cut-ref-cell">{panel.id}</td>
                  <td>{panel.pieces.map((piece, index) => (
                    <div key={index}>
                      {mm(piece.width)} mm → Row {piece.row}
                      {piece.ripTo !== null && <span className="cut-rip-note">, rip to {mm(piece.ripTo)}</span>}
                    </div>
                  ))}</td>
                  <td>{panel.waste > 0 ? mm(panel.waste) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section className="doc-sheet-block doc-sheet-block--table">
        <h2 className="doc-sheet-h2">Rows</h2>
        <p className="doc-sheet-note">
          Pieces in the order they are laid, left to right. A letter marks a piece that
          comes from a cut panel in the table above.
        </p>
        <table className="doc-sheet-table cut-table--rows">
          <thead>
            <tr><th>Row</th><th>Pieces</th></tr>
          </thead>
          <tbody>
            {rows.map(row => (
              <tr key={row.number}>
                <td className="cut-ref-cell">{row.number}</td>
                <td>
                  <PieceRun pieces={row.pieces} />
                  {row.ripTo !== null && (
                    <span className="cut-rip-note">All pieces ripped to {mm(row.ripTo)} mm wide</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="doc-sheet-legend">
          {Object.entries(KIND_LABEL).map(([kind, label]) => (
            <span key={kind} className={`cut-piece cut-piece--${kind}`}>{label}</span>
          ))}
        </p>
      </section>

      {/* The viz-card itself, not a print copy of it: same component, same
          classes, so the page and its paper show one drawing. No hover or
          expand handlers — a printout has nothing to point at. Last, on a
          page of its own, scaled to fill it (99-print.css). */}
      {drawing && drawing.result && (
        <section ref={drawingRef}
          className={`doc-sheet-block cut-drawing${landscape ? " cut-drawing--landscape" : ""}`}>
          <h2 className="doc-sheet-h2">Layout</h2>
          <LayoutVisualization result={drawing.result} rowStart={drawing.rowStart} alwaysShowLabels />
        </section>
      )}
    </div>,
    document.body
  );
}
