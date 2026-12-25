import { describe, expect, it } from "vitest";

// simulation.js is a classic script, not a module: it exports nothing and is
// loaded by index.html as its own <script>. tests/setup.js evaluates it and
// publishes its top-level names, so they are read off globalThis here rather
// than imported.
const { symEdge, rowHeights, layStandardRows, buildStockPlan, getSourceId, computeRows,
        countSegs, computeS0, computeS1, computeS2, computeS3, computeS4 } = globalThis;

/* The rows of one system as laid across a W × H surface, before their pieces
   are taken from stock: PP is the row pitch (material width), PL the piece
   length along the row. Nothing, for sizes computeRows refuses. */
const simulate = (W, H, PP, PL, offset, minJ, sys, startOff = 0, mirror = false) =>
  computeRows({ W, H, PLa: PP, PPi: PL, minJ, startOff, direction: "H" }, sys, offset).valid
    ? layStandardRows(W, rowHeights(H, PP, 0), PL, offset, minJ, sys, 0, startOff, mirror) : [];
const simulateS4 = (W, H, PP, PLong, gap = 0) =>
  computeS4({ W, H, PLa: PP, PPi: PLong, s4Long: PLong, minJ: 100, gap, direction: "H" }).rows;

const widthsOf = row => row.segs.map(s => s.w);
const totalWidth = row => row.segs.reduce((a, s) => a + s.w, 0);

describe("symEdge", () => {
  it("splits the remainder evenly between the two edges", () => {
    // 3200: 6 whole planks and 200 left, so 100 at each edge.
    expect(symEdge(3200, 500)).toEqual({ edgeWidth: 100, finalFullCount: 6 });
  });

  it("gives an exact fit two half-plank edges rather than no edge at all", () => {
    // 3000 over 500 divides exactly, so the remainder is 0 — and 0 is below the
    // 20%-of-a-plank threshold, so the same branch that rescues a thin sliver
    // fires here too: one plank is given up and split, producing 5 full planks
    // between two 250mm edges instead of 6 full planks and no cuts.
    //
    // Only this helper's answer: computeS0 lays an exact fit as whole panels
    // and never asks.
    expect(symEdge(3000, 500)).toEqual({ edgeWidth: 250, finalFullCount: 5 });
  });

  it("gives up a whole plank rather than leave a sliver at the edge", () => {
    // 3100 would leave 50 a side — a tenth of a plank, too thin to lay well.
    // Dropping to 5 full planks makes each edge 300 instead.
    expect(symEdge(3100, 500)).toEqual({ edgeWidth: 300, finalFullCount: 5 });
  });

  it("keeps the simple split exactly at the 20% threshold", () => {
    // Remainder 200 → 100 a side, which is exactly 20% of 500: still simple.
    const { edgeWidth, finalFullCount } = symEdge(3200, 500);
    expect(edgeWidth).toBe(100);
    expect(finalFullCount).toBe(6);
  });

  it("never returns a negative full count on a surface narrower than one plank", () => {
    expect(symEdge(300, 500).finalFullCount).toBe(0);
  });

  it("treats a non-positive step as nothing to lay", () => {
    expect(symEdge(3000, 0)).toEqual({ edgeWidth: 0, finalFullCount: 0 });
    expect(symEdge(3000, -5)).toEqual({ edgeWidth: 0, finalFullCount: 0 });
  });
});

describe("rowHeights", () => {
  const heights = (...args) => rowHeights(...args).map(row => row.h);

  it("fills the height, with the part row last", () => {
    expect(heights(1000, 300, 0)).toEqual([300, 300, 300, 100]);
    expect(rowHeights(1000, 300, 10).map(row => row.jointAfter)).toEqual([10, 10, 10, 0]);
    expect(heights(1000, 300, 10).at(-1)).toBe(70);
  });

  it("adds no row for what floating point leaves over", () => {
    // 300.3 / 100.1 is 3.0000000000000004, which rounded up laid a fourth row
    // 0.00000000000006 mm wide and bought a board for it.
    for (const [total, pitch, count] of [[300.3, 100.1, 3], [999.9, 333.3, 3], [1801.8, 200.2, 9]]) {
      expect(heights(total, pitch, 0)).toHaveLength(count);
    }
  });
});

describe("getSourceId", () => {
  it("labels offcuts A..Z then AA, the spreadsheet way", () => {
    expect(getSourceId(0)).toBe("A");
    expect(getSourceId(25)).toBe("Z");
    expect(getSourceId(26)).toBe("AA");
    expect(getSourceId(27)).toBe("AB");
    expect(getSourceId(51)).toBe("AZ");
    expect(getSourceId(52)).toBe("BA");
  });
});

describe("simulate", () => {
  it("lays every row across the full width", () => {
    const rows = simulate(3000, 2000, 300, 1200, 0.5, 100, 2);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(totalWidth(row)).toBeCloseTo(3000, 6);
  });

  it("reuses the offcut from one row at the start of the next", () => {
    // Even with no stagger (system 1), rows alternate: a row ending in a 600
    // cut hands that piece to the next row, which opens with it as an offcut.
    // That is the point — it is the same plank, not a second one.
    const rows = simulate(3000, 2000, 300, 1200, 0.5, 100, 1);
    expect(widthsOf(rows[0])).toEqual([1200, 1200, 600]);
    expect(rows[0].segs[2].type).toBe("cut");
    expect(widthsOf(rows[1])).toEqual([600, 1200, 1200]);
    expect(rows[1].segs[0].type).toBe("offcut");
    // And the offcut carries the id of the cut it came from.
    expect(rows[1].segs[0].sourceId).toBe(rows[0].segs[2].sourceId);
  });

  it("staggers alternate rows under systems 2 and 3", () => {
    // System 2 offsets odd rows by `offset * plank`, system 3 by a third.
    const s2 = simulate(3000, 2000, 300, 1200, 0.33, 100, 2);
    expect(widthsOf(s2[1])).not.toEqual(widthsOf(s2[0]));
    const s3 = simulate(3000, 2000, 300, 1200, 0, 100, 3);
    expect(widthsOf(s3[1])).not.toEqual(widthsOf(s3[0]));
  });

  it("repeats system 3's offset every third row", () => {
    // The stagger is (i % 3) * (plank / 3), so rows 0 and 3 sit at the same
    // offset and rows 1 and 2 sit a third and two thirds along. That cycle is
    // the whole difference between system 3 and system 2, and the alternating
    // test above cannot see it — a plain odd/even stagger passes that one too.
    //
    // minJ is set past the surface width so no offcut is ever carried into the
    // next row: with the carry in play each row's start depends on the row
    // before it, which hides the offset being tested. Pieces that would have
    // been cuts read as gaps here for the same reason, which is why this
    // asserts on widths rather than on validity.
    const rows = simulate(3000, 4000, 1000, 1200, 0, 99999, 3);
    expect(rows).toHaveLength(4);
    expect(widthsOf(rows[3])).toEqual(widthsOf(rows[0]));
    expect(widthsOf(rows[1])).not.toEqual(widthsOf(rows[0]));
    expect(widthsOf(rows[2])).not.toEqual(widthsOf(rows[0]));
    expect(widthsOf(rows[2])).not.toEqual(widthsOf(rows[1]));
    // Offset 400 leaves 1200 - 400 of the first plank showing, offset 800
    // leaves 400. Read off the leading piece, this is the cycle itself.
    expect(rows[0].segs[0].w).toBe(1200);
    expect(rows[1].segs[0].w).toBe(800);
    expect(rows[2].segs[0].w).toBe(400);
  });

  it("a half offset that matches the offcut leaves the row widths unchanged", () => {
    // 3000 wide over 1200 planks leaves 600, and a 0.5 offset is also 600, so
    // the stagger lands exactly where the reused offcut already ends: rows 0
    // and 1 come out the same width-for-width. Only the piece types differ.
    // Worth pinning, because it looks like the stagger failing to apply.
    const rows = simulate(3000, 2000, 300, 1200, 0.5, 100, 2);
    expect(widthsOf(rows[1])).toEqual(widthsOf(rows[0]));
    expect(rows[2].segs[0].type).toBe("offcut");
  });

  it("refuses degenerate input rather than returning half a layout", () => {
    expect(simulate(0, 2000, 300, 1200, 0.5, 100, 1)).toEqual([]);
    expect(simulate(3000, 0, 300, 1200, 0.5, 100, 1)).toEqual([]);
    expect(simulate(3000, 2000, 0, 1200, 0.5, 100, 1)).toEqual([]);
    expect(simulate(3000, 2000, 300, 0, 0.5, 100, 1)).toEqual([]);
  });

  it("caps runaway geometry instead of looping", () => {
    // A 1mm plank across a 10m wall is 10,000 pieces — a typo, not a layout.
    expect(simulate(10000, 2000, 300, 1, 0.5, 100, 1)).toEqual([]);
    expect(simulate(3000, 10000, 1, 1200, 0.5, 100, 1)).toEqual([]);
  });

  it("caps runaway geometry in the S4 simulator too", () => {
    // s4Long is unclamped in the UI, so a 1mm long piece is reachable by typo.
    expect(simulateS4(10000, 2000, 300, 1)).toEqual([]);
    expect(simulateS4(3000, 10000, 1, 1200)).toEqual([]);
  });

  it("mirrors a layout without changing what it is made of", () => {
    const plain = simulate(3000, 2000, 300, 1200, 0.5, 100, 2, 0, false);
    const mirrored = simulate(3000, 2000, 300, 1200, 0.5, 100, 2, 0, true);
    for (let i = 0; i < plain.length; i++) {
      expect(widthsOf(mirrored[i])).toEqual(widthsOf(plain[i]).reverse());
      expect(totalWidth(mirrored[i])).toBeCloseTo(totalWidth(plain[i]), 6);
    }
  });

  it("trims the first piece so a row never ends shorter than the minimum", () => {
    // 2500 in 1200s would end row 1 on 100, under minJ 200. The 100 comes off
    // the first piece instead (the Gypsum rule), so the whole panel after it
    // stays whole: 1100 · 1200 · 200. It used to be an uncovered "gap" that
    // failed the layout.
    const rows = simulate(2500, 600, 300, 1200, 0, 200, 1);
    for (const row of rows) {
      expect(row.segs.some(s => s.type === "gap")).toBe(false);
      expect(totalWidth(row)).toBeCloseTo(2500, 6);
    }
    expect(widthsOf(rows[0])).toEqual([1100, 1200, 200]);
    expect(rows[0].segs.map(s => s.type)).toEqual(["cut", "full", "cut"]);
    // The 1000 left of the 200's panel opens row 2.
    expect(rows[1].segs[0]).toMatchObject({ w: 1000, type: "offcut", sourceId: rows[0].segs.at(-1).sourceId });
  });

  it("trims the piece before the last when the first cannot spare it", () => {
    // A 450 start offcut, a panel, then 150. Taking 250 off the 450 would
    // leave 200, under minJ 400, so the panel gives it: 450 · 950 · 400.
    const rows = simulate(1800, 300, 300, 1200, 0, 400, 1, 450);
    expect(widthsOf(rows[0])).toEqual([450, 950, 400]);
    expect(rows[0].segs.map(s => s.type)).toEqual(["offcut", "cut", "cut"]);
  });

  it("opens a row at the minimum rather than on a sliver", () => {
    // Stepped, 4700 in 1845s: row 2 is offset 615 into an 835 offcut, which
    // would show 220 of it. Under minJ 300 it opens on 300 of that offcut.
    const sliver = simulate(4700, 376, 188, 1845, 0, 100, 3);
    const opened = simulate(4700, 376, 188, 1845, 0, 300, 3);
    expect(sliver[1].segs[0]).toMatchObject({ w: 220, type: "offcut" });
    expect(opened[1].segs[0]).toMatchObject({ w: 300, type: "offcut" });
    expect(totalWidth(opened[1])).toBeCloseTo(4700, 6);
  });

  it("throws away an offcut shorter than the minimum usable length", () => {
    // The same 1100 leftover under minJ 1150 is waste, so row 2 starts on a
    // fresh panel.
    const rows = simulate(2500, 600, 300, 1200, 0, 1150, 1);
    expect(rows[1].segs[0].type).toBe("full");
    expect(rows[1].segs.some(s => s.type === "offcut")).toBe(false);
  });
});

describe("simulateS4", () => {
  it("covers the full width and alternates which end carries the short piece", () => {
    const rows = simulateS4(2900, 1200, 300, 1200);
    for (const row of rows) expect(totalWidth(row)).toBeCloseTo(2900, 6);
    // Odd rows open with the short piece, even rows close with it.
    expect(rows[0].segs[0].w).toBe(1200);
    expect(rows[1].segs[0].w).toBeCloseTo(2900 - 2 * 1200, 6);
  });

  it("produces no short piece when the width divides exactly", () => {
    const rows = simulateS4(3600, 1200, 300, 1200);
    for (const row of rows) expect(row.segs.every(s => s.type === "full")).toBe(true);
  });

  it("keeps its last long piece when the sizes have decimals", () => {
    // x + PLong <= W is false by a rounding error for 100.4 + 3 × 999.9, so row
    // 2 stopped at 2100.1 of 3100 and a whole board was never counted.
    const result = computeS4({ W: 3100, H: 2700, PLa: 900, PPi: 2400, s4Long: 999.9, minJ: 100, direction: "H" });
    for (const row of result.rows) expect(totalWidth(row)).toBeCloseTo(3100, 6);
    // Nine long pieces, two to a 2400 board, and three 100.3 pieces beside them.
    expect(result.stats.stockPanels).toBe(5);
    expect(simulateS4(800.8, 100, 100, 100.1)[0].segs).toHaveLength(8);
  });

  it("allows for the gap in the short piece, so every row is long and short only", () => {
    // 5000 = 2400 · 10 · 2400 · 10 · 180. The short piece was worked out as if
    // there were no gap, 200, and odd rows then ended on a 2380.
    const result = computeS4({ W: 5000, H: 4800, PLa: 1200, PPi: 2400, s4Long: 2400, gap: 10, minJ: 100, direction: "H" });
    const pieces = result.rows.map(row => row.segs.filter(s => s.type !== "joint").map(s => s.w));
    expect(pieces[0]).toEqual([2400, 2400, 180]);
    expect(pieces[1]).toEqual([180, 2400, 2400]);
    expect(result.summaryRows.find(r => r.label === "Short piece").value).toBe("180.0");
  });
});

describe("countSegs", () => {
  it("counts one type across every row", () => {
    const rows = [
      { segs: [{ type: "full" }, { type: "cut" }, { type: "full" }] },
      { segs: [{ type: "full" }, { type: "gap" }] }
    ];
    expect(countSegs(rows, "full")).toBe(3);
    expect(countSegs(rows, "cut")).toBe(1);
    expect(countSegs(rows, "gap")).toBe(1);
    expect(countSegs(rows, "offcut")).toBe(0);
  });
});

describe("computeS0", () => {
  it("reports an invalid result for unusable dimensions", () => {
    expect(computeS0({ roomWidth: 0, panelWidth: 500 }).valid).toBe(false);
    expect(computeS0({ roomWidth: 3000, panelWidth: 0 }).valid).toBe(false);
  });

  it("lays a symmetric run with an equal edge piece each side", () => {
    const result = computeS0({ roomWidth: 3200, panelWidth: 500, oneFullEdge: false });
    expect(result.valid).toBe(true);
    const segs = result.rows[0].segs;
    expect(segs[0]).toEqual({ w: 100, type: "edge" });
    expect(segs[segs.length - 1]).toEqual({ w: 100, type: "edge" });
    expect(result.stats.cut).toBe(2);
    expect(result.stats.full).toBe(6);
  });

  it("covers the room width to within rounding", () => {
    const result = computeS0({ roomWidth: 3200, panelWidth: 500, oneFullEdge: false });
    const laid = result.rows[0].segs.reduce((a, s) => a + s.w, 0);
    expect(laid).toBeCloseTo(3200, 6);
  });

  it("reserves the configured gap between every adjacent piece", () => {
    const result = computeS0({ roomWidth: 3200, panelWidth: 500, gap: 10, oneFullEdge: false });
    expect(result.valid).toBe(true);
    // The existing 20%-minimum-edge rule keeps five full panels here; the
    // six joints therefore consume 60mm and the balanced edges take 320mm.
    expect(result.rows[0].segs[0]).toMatchObject({ w: 320, type: "edge" });
    expect(result.rows[0].segs.filter(seg => seg.type === "full")).toHaveLength(5);
    expect(result.meta).toMatchObject({ gap: 10, gapCount: 6 });
    expect(result.summaryRows.find(row => row.label === SUMMARY_LABELS.s0.gapTotal)).toMatchObject({ value: "60.0", unit: "mm" });
    expect(result.summaryRows.find(row => row.label === SUMMARY_LABELS.s0.layoutLength)).toMatchObject({ value: 3200, unit: "mm" });
  });

  it("states the layout length without float noise", () => {
    // Summed from its pieces, 502.59 came out as 502.59000000000003.
    for (const oneFullEdge of [false, true]) {
      const result = computeS0({ roomWidth: 502.59, panelWidth: 300, gap: 0.1, oneFullEdge });
      expect(result.summaryRows.find(row => row.label === SUMMARY_LABELS.s0.layoutLength).value).toBe(502.59);
    }
  });

  it("starts flush with one full edge when asked", () => {
    const result = computeS0({ roomWidth: 3200, panelWidth: 500, oneFullEdge: true });
    expect(result.valid).toBe(true);
    // No custom first piece: the run starts on a full panel and any remainder
    // lands at the far end.
    expect(result.rows[0].segs[0].type).toBe("full");
  });

  it("leaves a trailing room gap rather than rejecting an asymmetric run", () => {
    const result = computeS0({ roomWidth: 1500, panelWidth: 100, gap: 50, oneFullEdge: true });
    expect(result.valid).toBe(true);
    expect(result.rows[0].segs).toHaveLength(10);
    expect(result.rows[0].segs.every(seg => seg.type === "full" && seg.w === 100)).toBe(true);
    expect(result.meta).toMatchObject({ gap: 50, gapCount: 9 });
    expect(result.summaryRows.find(row => row.label === SUMMARY_LABELS.s0.roomGap)).toMatchObject({ value: "50.0", unit: "mm" });
  });

  it("keeps a custom first piece distinct from a zero final remainder", () => {
    const result = computeS0({ roomWidth: 2500, panelWidth: 300, oneFullEdge: true, customFirstPieceWidth: 100 });
    expect(result.rows[0].segs[0]).toEqual({ w: 100, type: "edge" });
    expect(result.meta).toMatchObject({ firstPieceWidth: 100, edgeWidth: 0, oneFullEdge: true });
  });
});

describe("computeS3", () => {
  // computeStandard(sh, 3, 0, "s3"). Only ever reached through the simulate
  // stagger test before this block, which exercised the row maths but nothing
  // of the wrapper: the cap check, the summary shape, the direction swap.
  //
  // Note computeStandard passes the sheet through as simulate(sW, sH, PLa,
  // PPi, ...) — PLa is the row pitch and PPi the piece length along the row,
  // the opposite way round to how the names read. Sizes here are chosen to
  // give four rows, so the three-row offset cycle actually occurs.
  const sheet = { W: 3000, H: 4000, PPi: 1200, PLa: 1000, direction: "H", minJ: 100, offset: 0, startOff: 0 };

  it("covers the surface and reports it valid", () => {
    const result = computeS3(sheet);
    expect(result.valid).toBe(true);
    expect(result.rows).toHaveLength(4);
    for (const row of result.rows) expect(totalWidth(row)).toBeCloseTo(3000, 6);
  });

  it("lays a different layout than the straight system on the same sheet", () => {
    // Both are computeStandard with a different sysNum, so a wiring mistake
    // that dropped the offset would leave S3 silently identical to S1. Four
    // rows are needed to see it: at two rows the two systems can agree by
    // coincidence.
    const s3 = computeS3(sheet);
    const s1 = computeS1(sheet);
    expect(s3.rows.map(widthsOf)).not.toEqual(s1.rows.map(widthsOf));
  });

  it("carries the surface and simulation dimensions through to meta", () => {
    const result = computeS3(sheet);
    expect(result.meta.visualization).toBe("rows");
    expect(result.meta.surfaceW).toBe(3000);
    expect(result.meta.surfaceH).toBe(4000);
    expect(result.meta.simW).toBe(3000);
    expect(result.meta.simH).toBe(4000);
    // s1, s2 and s3 deliberately share one segment colour — the systems are
    // told apart by their layout, not by tinting the planks differently.
    expect(result.meta.palClasses).toEqual(["color-s1"]);
  });

  it("swaps the simulated axes in the vertical direction", () => {
    const result = computeS3({ ...sheet, direction: "V" });
    expect(result.meta.simW).toBe(4000);
    expect(result.meta.simH).toBe(3000);
    // The surface itself is unchanged — only the axis the rows run along is.
    expect(result.meta.surfaceW).toBe(3000);
    expect(result.meta.surfaceH).toBe(4000);
  });

  it("returns an empty result for a surface with no size", () => {
    expect(computeS3({ ...sheet, W: 0 }).valid).toBe(false);
    expect(computeS3({ ...sheet, PPi: 0 }).rows).toEqual([]);
  });

  it("renders intentional horizontal and vertical joints separately from invalid gaps", () => {
    const result = computeS1({ ...sheet, W: 2500, H: 1000, PPi: 1000, PLa: 300, gap: 20, horizontalGap: 30, verticalGap: 40 });
    expect(result.valid).toBe(true);
    expect(countSegs(result.rows, "joint")).toBeGreaterThan(0);
    expect(result.rows.some(row => row.jointAfter === 40)).toBe(true);
    expect(result.summaryRows.find(row => row.label === "Horizontal joint gap")).toMatchObject({ value: "30.0", unit: "mm" });
    expect(result.summaryRows.find(row => row.label === "Vertical joint gap")).toMatchObject({ value: "40.0", unit: "mm" });
  });

  it("uses the shared gap until separate gaps are selected", () => {
    const shared = computeS1({ ...sheet, W: 2500, H: 1000, PPi: 1000, PLa: 300,
      gap: 20, horizontalGap: 30, verticalGap: 40, separateGaps: false });
    expect(shared.meta).toMatchObject({ horizontalGap: 20, verticalGap: 20 });

    const separate = computeS1({ ...sheet, W: 2500, H: 1000, PPi: 1000, PLa: 300,
      gap: 20, horizontalGap: 30, verticalGap: 40, separateGaps: true });
    expect(separate.meta).toMatchObject({ horizontalGap: 30, verticalGap: 40 });
  });

  it.each([["straight", computeS1], ["long-short", computeS4]])("puts the horizontal gap side by side in both directions (%s)", (_, compute) => {
    // Named by the wall, not by the run: in vertical the columns stand side by
    // side, so horizontal is the space between columns.
    const job = { ...sheet, W: 2500, H: 2500, PPi: 1000, PLa: 600, s4Long: 1000, separateGaps: true, horizontalGap: 10, verticalGap: 0 };
    const across = compute({ ...job, direction: "H" });
    expect(countSegs(across.rows, "joint")).toBeGreaterThan(0);
    expect(across.rows.some(row => row.jointAfter > 0)).toBe(false);
    const down = compute({ ...job, direction: "V" });
    expect(countSegs(down.rows, "joint")).toBe(0);
    expect(down.rows.slice(0, -1).every(row => row.jointAfter === 10)).toBe(true);
    const total = label => down.summaryRows.find(row => row.label === label).value;
    expect(total("Horizontal joints total")).toBe(`${(down.rows.length - 1) * 10}.0`);
    expect(total("Vertical joints total")).toBe("0.0");
  });

  it("keeps the straight-layout offcut chain when joints are enabled", () => {
    const result = computeS1({ ...sheet, W: 4600, H: 600, PPi: 600, PLa: 300, gap: 2 });
    const [firstRow, secondRow] = result.rows;
    const endCut = firstRow.segs.find(seg => seg.type === "cut");
    const openingOffcut = secondRow.segs.find(seg => seg.type === "offcut");
    expect(endCut).toBeDefined();
    expect(openingOffcut).toMatchObject({ sourceId: endCut.sourceId });
    expect(openingOffcut.w + endCut.w).toBeCloseTo(600, 6);
  });

  it.each([["S2", computeS2], ["S3", computeS3]])("keeps the %s cut chain when joints are enabled", (_, compute) => {
    const result = compute({ ...sheet, W: 4600, H: 900, PPi: 600, PLa: 300, gap: 2 });
    const hasLinkedCarry = result.rows.slice(0, -1).some((row, index) => {
      const cut = row.segs.find(seg => seg.type === "cut" && seg.sourceId);
      const offcut = result.rows[index + 1].segs.find(seg => seg.type === "offcut" && seg.sourceId === cut?.sourceId);
      return !!offcut;
    });
    expect(hasLinkedCarry).toBe(true);
  });

  it("reports capped geometry as invalid rather than a valid empty layout", () => {
    const capped = computeS3({ ...sheet, PLa: 1 });
    expect(capped.valid).toBe(false);
    expect(capped.capped).toBe(true);
    expect(capped.summaryRows).toHaveLength(1);
    expect(capped.summaryRows[0].danger).toBe(true);
  });

  it("stays valid however long the minimum usable length is", () => {
    // minJ above the surface width only means no offcut is ever reused: every
    // part piece comes from a fresh panel, and the surface is still covered.
    const result = computeS3({ ...sheet, minJ: 99999 });
    expect(result.valid).toBe(true);
    expect(countSegs(result.rows, "gap")).toBe(0);
    expect(countSegs(result.rows, "offcut")).toBe(0);
    expect(result.summaryRows.some(r => r.danger)).toBe(false);
    expect(result.summaryRows.some(r => r.value === "Valid" || r.value === "Invalid")).toBe(false);
    expect(result.stats.stockPanels).toBeGreaterThan(computeS3(sheet).stats.stockPanels);
  });

  it("lays no piece under the minimum, with or without joints, for the same stock", () => {
    // A 1080 × 4700 corridor in 188 × 1845 boards, laid vertically, as it was
    // reported: Straight ended column 2 on a 175. At 300 it is 710 · 1845 ·
    // 1845 · 300, and no layout buys a panel more for it.
    const job = { W: 1080, H: 4700, PPi: 1845, PLa: 188, direction: "V", patternStart: "top", offset: 0.5, startOff: 0 };
    for (const gap of [0, 3]) {
      for (const compute of [computeS1, computeS2, computeS3]) {
        const loose = compute({ ...job, gap, minJ: 100 });
        const tight = compute({ ...job, gap, minJ: 300 });
        const pieces = tight.rows.flatMap(row => row.segs.filter(s => s.type !== "joint"));
        expect(Math.min(...pieces.map(s => s.w))).toBeGreaterThanOrEqual(300 - 1e-6);
        for (const row of tight.rows) expect(totalWidth(row)).toBeCloseTo(4700, 6);
        expect(tight.stats.stockPanels).toBe(loose.stats.stockPanels);
      }
    }
    expect(widthsOf(computeS1({ ...job, gap: 0, minJ: 300 }).rows[1])).toEqual([710, 1845, 1845, 300]);
  });

  it("applies the minimum usable length to offcuts when joints are set", () => {
    // 2500 in 1200s with 2 mm joints ends each row on a 96 piece and leaves
    // 1104 of its panel. Reused under minJ 100, waste under minJ 1150.
    const jointed = { W: 2500, H: 600, PPi: 1200, PLa: 300, direction: "H", offset: 0.5, startOff: 0, gap: 2 };
    for (const compute of [computeS1, computeS2, computeS3]) {
      const kept = compute({ ...jointed, minJ: 100 });
      const dropped = compute({ ...jointed, minJ: 1150 });
      expect(kept.valid && dropped.valid).toBe(true);
      expect(countSegs(kept.rows, "offcut")).toBeGreaterThan(0);
      expect(countSegs(dropped.rows, "offcut")).toBe(0);
    }
  });

  it("counts each offcut once in the placed total", () => {
    const result = computeS3(sheet);
    const placed = result.summaryRows.find(r => r.label === SUMMARY_LABELS.s1s2s3.placed);
    const remainder = result.summaryRows.find(r => r.label === SUMMARY_LABELS.s1s2s3.remainder);
    expect(placed.value).toBe(result.stats.full + result.stats.cut + remainder.value);
    expect(remainder.value).toBe(countSegs(result.rows, "offcut"));
  });
});

describe("reusing leftovers in any row", () => {
  /* As laid, a leftover only opens the next row. The pieces are then taken
     from stock wherever that buys fewer panels, as long-short does. */
  const job = { W: 2500, H: 5000, PPi: 2500, PLa: 1250, direction: "H", minJ: 100, offset: 0.5, startOff: 0 };
  const boards = r => r.rows.map(row => row.segs.map(s => `${s.w}${s.sourceId || ""}`).join(" "));

  it("takes both halves of a panel for one row", () => {
    // Rows 2 and 3 are 1250 · 1250. Carried row to row that took 3 panels, 5
    // in all, and threw half of one away.
    const result = computeS2(job);
    expect(boards(result)).toEqual(["2500", "1250A 1250A", "1250B 1250B", "2500"]);
    expect(result.rows[1].segs.map(s => s.type)).toEqual(["cut", "offcut"]);
    expect(result.stats).toMatchObject({ full: 2, cut: 2, stockPanels: 4 });
  });

  it("moves no piece, buys no more, and overfills no panel", () => {
    for (const compute of [[1, computeS1], [2, computeS2], [3, computeS3]]) {
      for (let i = 0; i < 300; i++) {
        const sh = { ...job, W: 1000 + i * 23, H: 600 + i * 11, PPi: 700 + i * 7, PLa: 250, minJ: i, startOff: i % 3 ? 0 : i, gap: i % 4 };
        const result = compute[1](sh);
        const laid = layStandardRows(sh.W, rowHeights(sh.H, sh.PLa, sh.gap), sh.PPi, 0.5, sh.minJ, compute[0], sh.gap, sh.startOff, false);
        expect(result.rows.map(widthsOf)).toEqual(laid.map(widthsOf));
        expect(result.stats.stockPanels).toBeLessThanOrEqual(buildStockPlan(laid, sh.PPi).panelsToBuy);
        for (const panel of result.stockPlan.panels) {
          expect(panel.pieces.reduce((n, p) => n + p.width, 0)).toBeLessThanOrEqual(sh.PPi + 1e-6);
        }
      }
    }
  });

  it("still throws away a leftover under the minimum usable length", () => {
    // A 1500 leaves 1000 of its panel. Row 2's 750 could come from it, but
    // not when nothing under 1100 is kept.
    const sh = { ...job, W: 4000, H: 3750, offset: 0.3 };
    const reused = computeS2(sh), kept = computeS2({ ...sh, minJ: 1100 });
    const shared = r => r.stockPlan.panels.filter(p => p.pieces.length > 1);
    expect(shared(reused).length).toBeGreaterThan(0);
    for (const panel of shared(kept)) expect(panel.stock - Math.max(...panel.pieces.map(p => p.width))).toBeGreaterThanOrEqual(1100 - 1e-6);
  });

  it("uses what is left of the panel the start point was cut from", () => {
    // A 2500 row of 2500 panels started on 500: the 2000 beside it is the rest
    // of the same panel, not a new one.
    const result = computeS1({ ...job, W: 2500, H: 1250, startOff: 500 });
    expect(boards(result)).toEqual(["500A 2000A"]);
    expect(result.stats.stockPanels).toBe(1);
  });
});

describe("computeS1 / computeS2", () => {
  const sheet = { W: 3000, H: 2000, PPi: 300, PLa: 1200, direction: "H", minJ: 100, offset: 0.5, startOff: 0 };

  it("marks a fully covered surface valid", () => {
    const result = computeS1(sheet);
    expect(result.valid).toBe(true);
    expect(result.stats.total).toBeGreaterThan(0);
  });

  it("carries the surface dimensions through to the visualisation meta", () => {
    const result = computeS2(sheet);
    expect(result.meta.surfaceW).toBe(3000);
    expect(result.meta.surfaceH).toBe(2000);
    expect(result.meta.visualization).toBe("rows");
  });

  it("returns an empty result for a surface with no size", () => {
    expect(computeS1({ ...sheet, W: 0 }).valid).toBe(false);
    expect(computeS1({ ...sheet, PLa: 0 }).rows).toEqual([]);
  });

  it("reports capped geometry as invalid rather than a valid empty layout", () => {
    // Without the cap check in computeStandard, simulate() returns [] here,
    // nGap([]) is 0, and the panel renders "Valid" over zero panels.
    const capped = computeS1({ ...sheet, PLa: 1 });
    expect(capped.valid).toBe(false);
    expect(capped.capped).toBe(true);
    expect(capped.summaryRows).toHaveLength(1);
    expect(capped.summaryRows[0].danger).toBe(true);

    const cappedS4 = computeS4({ ...sheet, s4Long: 1 });
    expect(cappedS4.valid).toBe(false);
    expect(cappedS4.capped).toBe(true);
  });
});

describe("computeS0, sizes that used to go wrong", () => {
  const widths = r => r.rows[0].segs.map(s => s.w);
  const run = (roomWidth, panelWidth, gap, more) => computeS0({ roomWidth, panelWidth, gap, ...more });

  it("lays every symmetric run that has room, whatever the gap", () => {
    // 3359 in 188 with 5 mm gaps was refused: 17 panels leave edges just under
    // a fifth, and 16 leave them half a gap over the most the search allowed.
    const r = run(3359, 188, 5);
    expect(r.valid).toBe(true);
    expect(r.stats.full).toBe(16);
    expect(widths(r)[0]).toBeCloseTo(133, 6);
    for (let W = 1000; W <= 6000; W++) {
      const segs = widths(run(W, 300, 10));
      expect(segs.every(w => w > 0 && w <= 300) && segs[0] >= 60).toBe(true);
      expect(segs.reduce((a, w) => a + w, 0) + (segs.length - 1) * 10).toBeCloseTo(W, 6);
    }
  });

  it("still refuses a gap that leaves no room for the edges", () => {
    expect(run(500, 400, 600).reason).toMatch(/Gap is too large/);
  });

  it("fits whole panels exactly when sizes have decimals", () => {
    for (const [W, n, P, gap] of [[300.3, 3, 100.1, 0], [500.5, 5, 100.1, 0], [1202.3, 12, 100.1, 0.1], [508.5, 5, 100.1, 2]]) {
      expect(run(W, P, gap, { oneFullEdge: true }).stats).toMatchObject({ full: n, cut: 0, total: n });
    }
  });

  it("counts a first piece as wide as the panel as a whole panel", () => {
    expect(run(4000, 600, 3, { oneFullEdge: true, customFirstPieceWidth: 600 }).stats).toMatchObject({ full: 6, cut: 1, total: 7 });
  });
});

describe("computeS0, panels to buy", () => {
  const run = (roomWidth, panelWidth, gap, more) => computeS0({ roomWidth, panelWidth, gap, ...more });
  const toBuy = r => r.summaryRows.find(row => row.label === SUMMARY_LABELS.s0.totalToBuy).value;

  it("takes both edge pieces from one panel when they fit in it", () => {
    // Two edges of 619 out of 1250.
    const r = run(5000, 1250, 3);
    expect(r.stats).toMatchObject({ full: 3, cut: 2, total: 5, stockPanels: 4 });
    expect(toBuy(r)).toBe(4);
    // Two of 155.5 do not come out of 300.
    expect(run(3333, 300, 2).stats).toMatchObject({ full: 10, cut: 2, stockPanels: 12 });
  });

  it("does the same for a cut first piece and a last piece", () => {
    const asym = customFirstPieceWidth => run(4000, 600, 3, { oneFullEdge: true, customFirstPieceWidth });
    // 250 and 129 share a panel; 500 and 482 cannot.
    expect(asym(250).stats).toMatchObject({ full: 6, cut: 2, stockPanels: 7 });
    expect(asym(500).stats).toMatchObject({ full: 5, cut: 2, stockPanels: 7 });
  });
});

describe("computeS0, symmetric exact fits", () => {
  it("lays whole panels with nothing cut, gaps and decimals included", () => {
    for (const [W, n, P, gap] of [[3000, 6, 500, 0], [500, 1, 500, 0], [3015, 6, 500, 3], [300.3, 3, 100.1, 0], [508.5, 5, 100.1, 2]]) {
      const r = computeS0({ roomWidth: W, panelWidth: P, gap });
      expect(r.stats).toEqual({ full: n, cut: 0, total: n, stockPanels: n });
      expect(r.rows[0].segs.every(s => s.type === "full" && s.w === P)).toBe(true);
    }
    // A millimetre more is not an exact fit.
    expect(computeS0({ roomWidth: 3001, panelWidth: 500, gap: 0 }).stats).toMatchObject({ full: 5, cut: 2 });
  });
});
