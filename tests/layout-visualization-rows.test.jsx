// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { React } from "../src/react-globals.js";
import { LayoutVisualization } from "../src/Visualization.jsx";
import { layoutSurface } from "../src/utils/gypsum-take-off.js";

/* The row checkboxes `onRowToggle` puts along a drawing's edge. jsdom has no
   layout, but the positions are SVG attributes worked out from the drawing's
   own units, so whether two pairs overlap can be read straight off them. */
const drawn = layout => ({ ...layout, stats: { full: layout.full, cut: layout.cut } });
const spans = (axis, size) => [...document.querySelectorAll(".layout-svg-row-hit")]
  .map(r => [Number(r.getAttribute(axis)), Number(r.getAttribute(axis)) + Number(r.getAttribute(size))])
  .sort((a, b) => a[0] - b[0]);

describe("row checkboxes", () => {
  it("keeps a narrow last column's pair clear of the one before it", () => {
    // 250 columns with a 30 last one, far narrower than its label: kept inside
    // the drawing, the last pair used to sit against the one before it. (jsdom
    // cannot measure screen pixels, so labels take their drawing-unit size;
    // narrow columns make that crowd the way 15 px does on a 5130 wall.)
    const layout = layoutSurface({ w: 1030, h: 2600, sheetW: 250, sheetL: 2600, orientation: "V" });
    render(<LayoutVisualization result={drawn(layout)} rowStart={layout.meta.rowStart} onRowToggle={() => {}} />);
    const pairs = spans("x", "width");
    expect(pairs).toHaveLength(5);
    // At least a label's height between pairs, not merely no overlap.
    const fs = Number(document.querySelector(".layout-svg-row-toggle text").getAttribute("font-size"));
    for (let i = 1; i < pairs.length; i++) expect(pairs[i][0] - pairs[i - 1][1]).toBeGreaterThanOrEqual(fs * 0.6);
    const width = Number(document.querySelector(".viz-svg").getAttribute("viewBox").split(" ")[2]);
    expect(pairs[pairs.length - 1][1]).toBeLessThanOrEqual(width);
    expect(pairs[0][0]).toBeGreaterThanOrEqual(0);
  });

  it("keeps a thin edge row's pair inside the drawing and clear of the next", () => {
    // 2600 high in 1250 rows: a 100 strip on top.
    const layout = layoutSurface({ w: 5800, h: 2600, sheetW: 1250, sheetL: 2500, orientation: "H" });
    render(<LayoutVisualization result={drawn(layout)} rowStart={layout.meta.rowStart} onRowToggle={() => {}} />);
    const pairs = spans("y", "height");
    for (let i = 1; i < pairs.length; i++) expect(pairs[i][0]).toBeGreaterThan(pairs[i - 1][1]);
    expect(pairs[0][0]).toBeGreaterThanOrEqual(0);
  });
});

/* Long-short (S4) draws and highlights a piece by its length. When the
   stock allocation retyped every piece cut from longer stock as "cut", long
   and short drew alike and "Short pieces" lit all of them. */
describe("long-short layout", () => {
  const sh = { ...DEFAULT_SH, W: 3000, H: 1000, PPi: 2400, PLa: 200, minJ: 0, direction: "H" };
  const hoverOf = (result, label) => result.summaryRows.find(row => row.label === label).hoverType;
  const segs = () => [...document.querySelectorAll(".layout-svg-seg")];

  it("tells long from short when the long piece is shorter than the stock", () => {
    const result = computeS4({ ...sh, s4Long: 1200 });
    // A long piece stays "full" though it comes out of longer stock.
    expect(result.rows.flatMap(row => row.segs).every(seg => seg.type === (seg.long ? "full" : "cut"))).toBe(true);
    const { rerender } = render(<LayoutVisualization result={result} hoveredType={hoverOf(result, "Long pieces")} setHoveredType={() => {}} />);
    const lit = () => segs().filter(el => el.classList.contains("is-highlighted"));
    expect(lit()).toHaveLength(result.summaryRows.find(row => row.label === "Long pieces").value);
    expect(lit().every(el => el.classList.contains("color-s4l"))).toBe(true);
    rerender(<LayoutVisualization result={result} hoveredType={hoverOf(result, "Short pieces")} setHoveredType={() => {}} />);
    expect(lit()).toHaveLength(result.summaryRows.find(row => row.label === "Short pieces").value);
    expect(lit().every(el => el.classList.contains("color-cut"))).toBe(true);
    expect(document.querySelector(".viz-svg").getAttribute("aria-label")).toContain("10 long and 5 short pieces");
  });

  it("keeps the straight colours when the long piece is the whole stock", () => {
    const result = computeS4({ ...sh, s4Long: 2400 });
    render(<LayoutVisualization result={result} hoveredType={hoverOf(result, "Long pieces")} setHoveredType={() => {}} />);
    const lit = segs().filter(el => el.classList.contains("is-highlighted"));
    expect(lit.length).toBeGreaterThan(0);
    expect(lit.every(el => el.classList.contains("color-s1"))).toBe(true);
  });
});

describe("a row narrower than the material", () => {
  /* 2100 high in 600 rows: a 300 last row, so 300 is ripped off each piece. */
  const sh = { W: 3000, H: 2100, PPi: 800, PLa: 600, offset: 0.5, minJ: 100, startOff: 0 };
  const strip = () => document.querySelector(".layout-svg-rip");
  const num = (el, name) => Number(el.getAttribute(name));

  it("draws the strip ripped off it past the surface edge, rows from the top", () => {
    render(<LayoutVisualization result={computeS1({ ...sh, direction: "H" })} rowStart="top" />);
    // Three full rows end at 1800 and the narrow row's pieces at 2100; the
    // strip is the 300 under them, behind a rip line at 2100.
    const y = num(strip(), "y"), line = document.querySelector(".layout-svg-rip-line");
    expect(num(strip(), "height")).toBe(300);
    expect(num(line, "y1")).toBe(y);
    expect(y - num(document.querySelectorAll(".layout-svg-row-bg")[3], "y")).toBe(300);
    // Short form: the text sits in one panel's share of the strip, not the row's.
    expect(document.querySelector(".layout-svg-rip-label").textContent).toMatch(/^rip off 300/);
    expect(document.querySelector(".viz-svg").getAttribute("aria-label")).toContain("row 4 ripped to 300 mm");
  });

  it("puts the strip on the other side when rows start from the bottom", () => {
    render(<LayoutVisualization result={computeS1({ ...sh, direction: "H" })} rowStart="bottom" />);
    // The narrow row is drawn first; its pieces sit at the lane's end, so the
    // strip is at the very top and the rip line under it.
    const lane = document.querySelectorAll(".layout-svg-row-bg")[0];
    expect(num(strip(), "y")).toBe(num(lane, "y"));
    expect(num(document.querySelector(".layout-svg-rip-line"), "y1")).toBe(num(lane, "y") + 300);
  });

  it("widens a narrow column to the material in a vertical layout", () => {
    // Vertical: the 2100 runs across, so the last column is 300 of 600.
    render(<LayoutVisualization result={computeS1({ ...sh, W: 2100, H: 3000, direction: "V" })} rowStart="top" />);
    expect(num(strip(), "width")).toBe(300);
    const lanes = [...document.querySelectorAll(".layout-svg-row-bg")];
    expect(lanes.every(lane => num(lane, "width") === 600)).toBe(true);
  });

  it("draws no strip when the rows fill the surface exactly", () => {
    render(<LayoutVisualization result={computeS1({ ...sh, H: 2400, direction: "H" })} rowStart="top" />);
    expect(strip()).toBeNull();
  });
});

describe("a ripped row's panels", () => {
  it("outlines each piece across the full material width", () => {
    const sh = { W: 3000, H: 2100, PPi: 800, PLa: 600, offset: 0.5, minJ: 100, startOff: 0, direction: "H" };
    const result = computeS1(sh);
    render(<LayoutVisualization result={result} rowStart="top" />);
    const panels = [...document.querySelectorAll(".layout-svg-rip-panel")];
    expect(panels).toHaveLength(result.ripped[0].pieces);
    expect(panels.every(p => Number(p.getAttribute("height")) === 600)).toBe(true);
    // Side by side, they cover the row's whole length.
    expect(panels.reduce((sum, p) => sum + Number(p.getAttribute("width")), 0)).toBeCloseTo(3000);
  });
});
