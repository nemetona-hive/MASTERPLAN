const symEdge = (total, step) => {
  if (!Number.isFinite(total) || !Number.isFinite(step) || step <= 0 || total <= 0) return { edgeWidth: 0, finalFullCount: 0 };
  if (total < step) return { edgeWidth: total / 2, finalFullCount: 0 };
  let fullCount = Math.floor(total / step);
  let remainder = total - fullCount * step;
  // If edge pieces would be less than 20% of a plank,
  // reduce full count to make edges larger/more stable.
  const useSimpleSplit = (remainder / 2) >= (step * 0.2);
  return {
	edgeWidth: useSimpleSplit ? remainder / 2 : (remainder + step) / 2,
	finalFullCount: useSimpleSplit ? fullCount : Math.max(0, fullCount - 1)
  };
};

function getSourceId(index) {
  let id = "";
  let i = index;
  while (i >= 0) {
    id = String.fromCharCode(65 + (i % 26)) + id;
    i = Math.floor(i / 26) - 1;
  }
  return id;
}

// Safety cap: prevent runaway loops with extreme values. The compute*
// wrappers check it before laying anything, so the UI can tell "capped" apart
// from "legitimately empty".
const MAX_SIM_STEPS = 2000;
const MAX_LAYOUT_SEGMENTS = 5000;
const exceedsSimCap = (span, step) => !Number.isFinite(span) || !Number.isFinite(step) || !(step > 0) || span / step > MAX_SIM_STEPS;
// Include leading/trailing cuts in the budget before allocating any rows.
const exceedsLayoutBudget = (width, height, length, pitch) =>
  exceedsSimCap(width, length) || exceedsSimCap(height, pitch) ||
  (Math.ceil(width / length) + 2) * (Math.ceil(height / pitch) + 2) > MAX_LAYOUT_SEGMENTS;

/* One row of a straight, shifted or stepped layout, as the pieces laid
   along it, with or without joints.

   A row opens on what is left of the previous row's last panel (`carry`),
   less the row's pattern offset `off`; once the offset eats the carry, the
   first stock panel starts that much short. Stock panels follow, each `gap`
   apart, and the last is cut to the row's end. Its leftover is the next
   row's carry, kept only when at least `minJ` long.

   `minJ`, the minimum usable length, is also the shortest piece the row
   lays (decided 2026-12-06, after Gypsum's MIN_END_PIECE rule). A row that
   would end on a shorter piece has the difference trimmed off its FIRST
   piece, so every whole panel after it stays whole; every joint in the row
   moves by that much. When the first piece cannot give that much and stay
   at the minimum, the trim comes off the piece before the last instead. A
   row that would open on a sliver opens at the minimum and is laid again
   from there. A row of one piece, or one with nothing that can give, is laid
   as it comes: the rule never makes a piece shorter than the minimum, or
   leaves a hole. A minimum longer than a panel limits no piece. */
const MIN_PIECE_EPS = 1e-7;

function layStandardRow(W, PL, gap, off, carry, minJ) {
  const carryVisible = Math.max(0, carry - off);
  const consumed = Math.max(0, off - carry);
  const opensOnCarry = carryVisible > MIN_PIECE_EPS;
  // How long the opening piece can be: what is left of the carried panel, or
  // a fresh panel. `natural` is its length with nothing moved.
  const natural = opensOnCarry ? carryVisible : PL - consumed;
  const cap = opensOnCarry ? carry : PL;

  const lay = first => {
    const pieces = [{ w: Math.min(first, W), opening: true }];
    let x = pieces[0].w;
    while (x < W - MIN_PIECE_EPS) {
      if (gap > 0) {
        if (W - x <= gap + MIN_PIECE_EPS) break;
        x += gap;
      }
      const w = Math.min(PL, W - x);
      pieces.push({ w });
      x += w;
    }
    return pieces;
  };

  let pieces = lay(natural);
  // A minimum no panel can meet is no rule at all for the pieces; it still
  // decides which leftovers are reused.
  const minPiece = minJ > 0 && minJ <= PL + MIN_PIECE_EPS ? minJ : 0;
  let openingMoved = false;
  if (minPiece > 0 && pieces.length > 1 && pieces[0].w < minPiece - MIN_PIECE_EPS) {
    pieces = lay(Math.min(minPiece, cap));
    openingMoved = true;
  }
  const last = pieces.at(-1);
  if (minPiece > 0 && pieces.length > 1 && last.w < minPiece - MIN_PIECE_EPS) {
    const need = minPiece - last.w;
    if (!openingMoved && pieces[0].w - need >= minPiece - MIN_PIECE_EPS) {
      pieces = lay(pieces[0].w - need);
    } else if (pieces.length > 2 && pieces.at(-2).w - need >= minPiece - MIN_PIECE_EPS) {
      pieces.at(-2).w -= need;
      last.w += need;
    }
  }

  // What each piece is, and what is left of the panel the last one came from.
  const openingStock = Math.max(natural, pieces[0].w);
  pieces.forEach((piece, index) => {
    if (index === 0 && opensOnCarry) piece.type = "offcut";
    else piece.type = piece.w >= PL - MIN_PIECE_EPS ? "full" : "cut";
    piece.stock = index === 0 ? openingStock : PL;
  });
  const end = pieces.at(-1);
  const leftover = end.stock - end.w;
  return { pieces, leftover: leftover > MIN_PIECE_EPS && leftover >= minJ ? leftover : 0 };
}

/* Rows of a straight (sys 1), shifted (2) or stepped (3) layout. `rowDefs`
   are { h, jointAfter }; `gap` is the joint between pieces along a row. */
function layStandardRows(W, rowDefs, PL, offset, minJ, sys, gap, startOff, mirror) {
  let cutIndex = 0;
  let carry = startOff > 0 ? Math.min(startOff, PL) : 0;
  let carrySource = carry > 0 ? getSourceId(cutIndex++) : null;
  return rowDefs.map((rowDef, i) => {
    const off = sys === 1 ? 0 : sys === 2 ? (i % 2 === 1 ? offset * PL : 0) : (i % 3) * (PL / 3);
    const { pieces, leftover } = layStandardRow(W, PL, gap, off, carry, minJ);
    const segs = [];
    let x = 0, pid = 0;
    pieces.forEach((piece, index) => {
      if (index > 0 && gap > 0) {
        segs.push({ x, w: gap, type: "joint" });
        x += gap;
      }
      const sourceId = piece.type === "offcut" ? carrySource
        : piece.type === "cut" ? getSourceId(cutIndex++) : undefined;
      segs.push({ x, w: piece.w, type: piece.type, pid: piece.type === "full" ? pid++ : undefined, sourceId });
      x += piece.w;
    });
    carry = leftover;
    carrySource = leftover > 0 ? segs.at(-1).sourceId ?? null : null;
    if (mirror) {
      segs.forEach(s => { s.x = W - s.x - s.w; });
      segs.reverse();
    }
    return { segs, h: rowDef.h, jointAfter: rowDef.jointAfter };
  });
}

/* How a long-short row divides: `count` whole long pieces and the one short
   piece that fills what is left, each `gap` apart. A space no wider than the
   gap takes no piece (`short` 0). Worked out once, so the drawing, the summary
   and the cut list state the same short piece. */
function longShortRow(W, PLong, gap) {
  const count = Math.floor((W + gap) / (PLong + gap) + MIN_PIECE_EPS);
  const short = W - count * (PLong + gap);
  return { count, short: short > MIN_PIECE_EPS ? short : 0 };
}

/* Rows of a long-short layout: the short piece closes even rows and opens odd
   ones. */
function layLongShortRows(W, rowDefs, PLong, gap, mirror) {
  const { count, short } = longShortRow(W, PLong, gap);
  const long = Array(count).fill(PLong);
  return rowDefs.map((rowDef, i) => {
    const widths = !short ? long : i % 2 === 1 ? [short, ...long] : [...long, short];
    const segs = [];
    let x = 0;
    widths.forEach((w, index) => {
      if (index > 0 && gap > 0) {
        segs.push({ x, w: gap, type: "joint" });
        x += gap;
      }
      segs.push({ x, w, type: w === PLong ? "full" : "cut", long: w === PLong });
      x += w;
    });
    if (mirror) {
      segs.forEach(s => { s.x = W - s.x - s.w; });
      segs.reverse();
    }
    return { segs, ...rowDef };
  });
}

const countSegs = (rows, type) =>
  rows.reduce((n, row) => n + row.segs.filter(seg => seg.type === type).length, 0);

function effectiveJointGaps(state) {
  const base = state.gap === "" || state.gap == null ? 0 : Number(state.gap);
  // Directional values only apply when their mode is selected. The fallback
  // keeps pre-mode saved documents working as they did before this switch.
  const separate = state.separateGaps ?? (state.horizontalGap !== "" || state.verticalGap !== "");
  const horizontal = separate && state.horizontalGap !== "" && state.horizontalGap != null ? Number(state.horizontalGap) : base;
  const vertical = separate && state.verticalGap !== "" && state.verticalGap != null ? Number(state.verticalGap) : base;
  return { horizontal, vertical };
}

/* The rows across the surface, `verticalGap` apart. The last is what is left,
   and a remainder under the tolerance is not a row: 300.3 in 100.1s is three. */
function rowHeights(total, pitch, verticalGap) {
  const rows = [];
  let remaining = total;
  while (remaining > 1e-7) {
    const h = Math.min(pitch, remaining);
    rows.push({ h, jointAfter: 0 });
    remaining -= h;
    if (remaining > verticalGap + 1e-7) {
      rows[rows.length - 1].jointAfter = verticalGap;
      remaining -= verticalGap;
    } else break;
  }
  return rows;
}

function emptyLayoutResult() {
  return { status: "empty", valid: false, rows: [], stats: { full: 0, cut: 0, total: 0, stockPanels: 0 }, summaryRows: [], meta: {} };
}

// Same shape as emptyLayoutResult, but carries a summary row so the user sees
// why the visualization is blank rather than a silent "0 panels".
function cappedLayoutResult() {
  return {
    ...emptyLayoutResult(),
    status: "limited",
    capped: true,
    summaryRows: [
      { label: `Layout exceeds ${MAX_SIM_STEPS} pieces per axis or ${MAX_LAYOUT_SEGMENTS} segments \u2014 increase the material size or reduce the surface.`, value: "Too large", unit: "", hi: true, danger: true }
    ]
  };
}

function invalidLayoutResult(reason) {
  return { ...emptyLayoutResult(), status: "invalid", reason,
    summaryRows: [{ label: reason, value: "Invalid", unit: "", danger: true, hi: true }] };
}

// One procurement model shared by the page and the cut list. Simulation row
// indices are stable; a renderer may reorder them but must not recount stock.
function buildStockPlan(rows, stockLength) {
  const panels = new Map();
  let whole = 0;
  rows.forEach((row, rowIndex) => row.segs.forEach((seg, segmentIndex) => {
    if (seg.type === "joint") return;
    if (seg.type === "full" && !seg.sourceId) { whole++; return; }
    const id = seg.sourceId || `R${rowIndex + 1}-${segmentIndex + 1}`;
    seg.sourceId = id;
    if (!panels.has(id)) panels.set(id, { id, stock: stockLength, pieces: [] });
    panels.get(id).pieces.push({ row: rowIndex, segment: segmentIndex, width: seg.w, kind: seg.type });
  }));
  const cuts = [...panels.values()].map(panel => ({ ...panel,
    waste: Math.max(0, stockLength - panel.pieces.reduce((n, piece) => n + piece.width, 0))
  }));
  return { whole, panels: cuts, panelsToBuy: whole + cuts.length };
}

/* First-fit decreasing: every piece that is not a whole panel goes into the
   first cut panel with room for it, longest first. A feasible cutting plan,
   not a claim of global optimality. A panel with less than `minLeftover` left
   is finished: that remainder is waste. */
function packPieces(rows, stockLength, minLeftover = 0) {
  const pieces = rows.flatMap(row => row.segs).filter(seg => seg.type !== "joint" && !(seg.type === "full" && seg.w >= stockLength - 1e-7))
    .sort((a, b) => b.w - a.w);
  const bins = [];
  for (const seg of pieces) {
    let bin = bins.find(b => b.left + 1e-7 >= Math.max(seg.w, minLeftover));
    if (!bin) bins.push(bin = { left: stockLength, segs: [] });
    bin.segs.push(seg);
    bin.left -= seg.w;
  }
  return bins;
}

/* Long-short. A piece keeps its type: a long piece is "full" even when it
   comes out of longer stock (the user's call, 2026-11-10). Its sourceId is
   what puts it in a cut panel, so a whole stock panel is still a full piece
   WITHOUT one. */
function allocateS4Stock(rows, stockLength) {
  packPieces(rows, stockLength).forEach((bin, i) => bin.segs.forEach(seg => { seg.sourceId = `S${i + 1}`; }));
  return buildStockPlan(rows, stockLength);
}

/* Straight, shifted and stepped. As laid, a leftover only opens the next row.
   Where reusing leftovers in any row buys fewer panels, the pieces are taken
   from stock that way instead (the user's call, 2026-12-25), so "Best"
   compares the four systems by one rule. The pieces themselves do not move:
   only which panel each is cut from, lettered in laying order, and so which is
   the first cut of a panel ("cut") and which comes from its leftover
   ("offcut"). On a tie the laid order stays. */
function allocateRowStock(rows, stockLength, minJ) {
  const laid = buildStockPlan(rows, stockLength);
  const bins = packPieces(rows, stockLength, minJ);
  if (laid.whole + bins.length >= laid.panelsToBuy) return laid;
  const binOf = new Map(bins.flatMap(bin => bin.segs.map(seg => [seg, bin])));
  let lettered = 0;
  rows.forEach(row => row.segs.forEach(seg => {
    const bin = binOf.get(seg);
    if (!bin) return;
    seg.type = bin.id ? "offcut" : "cut";
    seg.sourceId = bin.id ??= getSourceId(lettered++);
  }));
  return buildStockPlan(rows, stockLength);
}

/* Rows narrower than the material. The surface ends part-way across the
   last row (or column), so every piece in it is ripped along its length to
   the row's width, and the strip ripped off is waste. Found once, here, so
   the summary, the drawing and the printed cut list cannot disagree; each
   row is also marked `ripped` for the drawing to highlight. */
function findRippedRows(rows, materialWidth) {
  const ripped = [];
  rows.forEach((row, index) => {
    if (!(row.h < materialWidth - 1e-6)) return;
    row.ripped = true;
    ripped.push({ row: index, width: roundMm(row.h), off: roundMm(materialWidth - row.h),
      pieces: row.segs.filter(seg => seg.type !== "joint").length });
  });
  return ripped;
}

/* Summary rows for the ripped row: its width, and how many pieces need
   ripping. Hovering either highlights the row in the drawing. */
function rippedSummaryRows(ripped) {
  if (!ripped.length) return [];
  const widths = [...new Set(ripped.map(r => r.width))].map(w => fmt.mm(w)).join(", ");
  return [
    { label: ripped.length === 1 ? "Ripped row width" : "Ripped row widths", value: widths, unit: "mm", hoverType: "ripped" },
    { label: "Pieces to rip", value: ripped.reduce((n, r) => n + r.pieces, 0), unit: "pcs", hoverType: "ripped" }
  ];
}

/* A sum of typed widths, to the 0.01 mm a field accepts: 502.59 summed from
   its pieces is 502.59000000000003, and the row printed every digit. */
const roundMm = value => Math.round(value * 100) / 100;

function computeS0(state) {
  const roomWidth = Number(state.roomWidth), panelWidth = Number(state.panelWidth);
  const { oneFullEdge } = state;
  if (![roomWidth, panelWidth].every(Number.isFinite)) return invalidLayoutResult("Enter finite dimensions.");
  if (roomWidth <= 0 || panelWidth <= 0) return emptyLayoutResult();
  // Older saved sessions have no gap value; they retain the original flush fit.
  const gap = state.gap === "" || state.gap == null ? 0 : Number(state.gap);
  if (!Number.isFinite(gap) || gap < 0) return invalidLayoutResult("Enter a non-negative gap.");
  
  if (exceedsSimCap(roomWidth, panelWidth)) return cappedLayoutResult();
  const L = SUMMARY_LABELS.s0;
  
  if (oneFullEdge) {
    if (state.customFirstPieceWidth != null && !Number.isFinite(Number(state.customFirstPieceWidth))) return invalidLayoutResult("Enter a finite first-piece width.");
    const hasCustom = state.customFirstPieceWidth !== null && state.customFirstPieceWidth !== undefined && state.customFirstPieceWidth > 0;
    let firstPieceWidth = hasCustom ? Number(state.customFirstPieceWidth) : 0;
    if (!Number.isFinite(firstPieceWidth) || firstPieceWidth > Math.min(roomWidth, panelWidth) || Number(state.customFirstPieceWidth) < 0) {
      return invalidLayoutResult("First piece must fit both the product and the area width.");
    }
    const segs = [];
    let remainingWidth = roomWidth;
    let cutCount = 0;

    if (hasCustom && firstPieceWidth > 0) {
      segs.push({ w: firstPieceWidth, type: "edge" });
      remainingWidth -= firstPieceWidth;
      cutCount = 1;
    } else if (remainingWidth >= panelWidth) {
      // Asymmetric always starts with an uncut full panel when it can.
      segs.push({ w: panelWidth, type: "full", pid: 0 });
      remainingWidth -= panelWidth;
    } else {
      segs.push({ w: remainingWidth, type: "edge" });
      remainingWidth = 0;
      cutCount = 1;
    }

    // Every piece after the first needs one joint before it. Keep adding full
    // panels while the pair fits; a trailing space no wider than a joint stays
    // as room gap rather than manufacturing an impossible last cut.
    while (remainingWidth >= gap + panelWidth) {
      segs.push({ w: panelWidth, type: "full", pid: segs.filter(seg => seg.type === "full").length });
      remainingWidth -= gap + panelWidth;
    }
    if (remainingWidth > gap) {
      const remainder = remainingWidth - gap;
      segs.push({ w: remainder, type: "edge" });
      remainingWidth = 0;
      cutCount += 1;
    }

    const finalFullCount = segs.filter(seg => seg.type === "full").length;
    const remainder = segs.at(-1)?.type === "edge" && segs.length > (hasCustom ? 1 : 0) ? segs.at(-1).w : 0;
    const totalToBuy = segs.length;
    const gapCount = Math.max(0, totalToBuy - 1);
    const gapTotal = gapCount * gap;
    const layoutLength = segs.reduce((total, seg) => total + seg.w, 0) + gapTotal;
    const roomGap = Math.max(0, remainingWidth);
    
    return {
      status: "ready", valid: true,
      rows: [{ segs }],
      stats: { full: Math.max(0, finalFullCount), cut: cutCount, total: totalToBuy },
      summaryRows: [
        ...(hasCustom && firstPieceWidth > 0 ? [{ label: "First piece width", value: fmt.decimal(firstPieceWidth), unit: "mm", hi: true, hoverType: "edge" }] : []),
        { label: L.fullPanels,   value: Math.max(0, finalFullCount),  unit: "pcs", hi: true, hoverType: "full" },
        { label: "Last piece width", value: fmt.decimal(Math.max(0, remainder)), unit: "mm", hi: true, hoverType: "edge" },
        { label: L.cutEdge,      value: cutCount.toString(),          unit: "pcs", hoverType: "edge" },
        { label: L.totalToBuy,   value: totalToBuy,   unit: "pcs", hi: true },
        { label: L.gap,           value: fmt.decimal(gap), unit: "mm" },
        { label: L.gapTotal,      value: fmt.decimal(gapTotal), unit: "mm" },
        { label: L.layoutLength, value: roundMm(layoutLength), unit: "mm" },
        { label: L.roomGap,      value: fmt.decimal(roomGap), unit: "mm" }
      ],
      // A custom opening cut and a closing remainder are independent pieces.
      // Keep both widths in the model so the strip legend cannot describe a
      // real first piece with the (possibly zero) final remainder.
      meta: {
        edgeWidth: remainder,
        firstPieceWidth: hasCustom ? firstPieceWidth : 0,
        panelWidth,
        roomWidth,
        gap,
        gapCount,
        visualization: "strip",
        oneFullEdge: true
      }
    };
  }

  let edgeWidth = 0;
  let finalFullCount = 0;
  let foundFit = false;
  for (let fullCount = Math.floor(roomWidth / panelWidth); fullCount >= 0; fullCount--) {
    const pieceSpan = roomWidth - (fullCount + 1) * gap;
    const candidate = symEdge(pieceSpan, panelWidth);
    if (pieceSpan > 0 && candidate.finalFullCount === fullCount) {
      edgeWidth = candidate.edgeWidth;
      finalFullCount = candidate.finalFullCount;
      foundFit = true;
      break;
    }
  }
  if (!foundFit) return invalidLayoutResult("Gap is too large for the area and selected pieces.");
  const fullPanels = Array.from({ length: Math.max(0, finalFullCount) }, (_, i) => ({ w: panelWidth, type: "full", pid: i }));
  const segs = [{ w: edgeWidth, type: "edge" }, ...fullPanels, { w: edgeWidth, type: "edge" }];
  const totalToBuy = Math.max(0, finalFullCount) + 2;
  const gapCount = Math.max(0, totalToBuy - 1);
  const gapTotal = gapCount * gap;
  const layoutLength = (Math.max(0, finalFullCount) * panelWidth) + (2 * edgeWidth) + gapTotal;
  const roomGap = Math.abs(roomWidth - layoutLength);
  
  return {
	status: "ready", valid: true,
	rows: [{ segs }],
	stats: { full: Math.max(0, finalFullCount), cut: 2, total: totalToBuy },
	summaryRows: [
	  { label: L.fullPanels,   value: Math.max(0, finalFullCount),  unit: "pcs", hi: true, hoverType: "full" },
	  { label: L.edgeWidth,    value: fmt.decimal(Math.max(0, edgeWidth)), unit: "mm", hi: true, hoverType: "edge" },
	  { label: L.cutEdge,      value: "2",          unit: "pcs", hoverType: "edge" },
	  { label: L.totalToBuy,   value: totalToBuy,   unit: "pcs", hi: true },
	  { label: L.gap,          value: fmt.decimal(gap), unit: "mm" },
	  { label: L.gapTotal,     value: fmt.decimal(gapTotal), unit: "mm" },
	  { label: L.layoutLength, value: roundMm(layoutLength), unit: "mm" },
	  { label: L.roomGap,      value: fmt.decimal(roomGap), unit: "mm" }
	],
	meta: { edgeWidth, panelWidth, roomWidth, gap, gapCount, visualization: "strip" }
  };
}

/* Straight (1), shifted (2), stepped (3) and long-short (4): the same surface,
   rows and joints, told apart by how a row is laid and how its pieces are
   taken from stock. */
function computeRows(sh, sys, offset = 0) {
  const { W, H, PPi, PLa, minJ, startOff, s4Long } = sh;
  const longShort = sys === 4;
  const { horizontal, vertical } = effectiveJointGaps(sh);
  if (![W, H, PPi, PLa, minJ, longShort ? s4Long : startOff, offset, horizontal, vertical].every(n => Number.isFinite(Number(n)))) return invalidLayoutResult("Enter finite dimensions, offsets and gaps.");
  if (horizontal < 0 || vertical < 0) return invalidLayoutResult("Enter non-negative gaps.");
  if (W <= 0 || H <= 0 || PPi <= 0 || PLa <= 0 || (longShort && s4Long <= 0)) return emptyLayoutResult();
  if (longShort && s4Long > PPi) return invalidLayoutResult("Long piece cannot exceed the stock length.");
  const isV = sh.direction === "V";
  const [simW, simH] = isV ? [H, W] : [W, H];
  // Named by the surface: horizontal is side by side, whichever way rows run.
  const [along, across] = isV ? [vertical, horizontal] : [horizontal, vertical];
  const step = longShort ? s4Long : PPi;
  if (exceedsLayoutBudget(simW, simH, step, PLa)) return cappedLayoutResult();
  const mirror = (sh.patternStart || (isV ? "bottom" : "left")) === (isV ? "bottom" : "right");
  const rowDefs = rowHeights(simH, PLa, across);
  const rows = longShort
    ? layLongShortRows(simW, rowDefs, s4Long, along, mirror)
    : layStandardRows(simW, rowDefs, PPi, offset, minJ, sys, along, startOff, mirror);
  const stockPlan = longShort ? allocateS4Stock(rows, PPi) : allocateRowStock(rows, PPi, minJ);
  const ripped = findRippedRows(rows, PLa);
  const [full, cut, offcut] = ["full", "cut", "offcut"].map(type => countSegs(rows, type));
  const hasJoints = horizontal > 0 || vertical > 0;
  const alongTotal = countSegs(rows, "joint") * along;
  const acrossTotal = rows.reduce((n, row) => n + row.jointAfter, 0);
  const L = longShort ? SUMMARY_LABELS.s4 : SUMMARY_LABELS.s1s2s3;
  const { short } = longShort ? longShortRow(simW, s4Long, along) : {};
  return {
    status: "ready", valid: true, rows, stockPlan, ripped,
    stats: { full, cut, total: full + cut, stockPanels: stockPlan.panelsToBuy },
    summaryRows: [
      ...(longShort ? [
        { label: "Long piece",  value: fmt.decimal(s4Long), unit: "mm", hi: true },
        { label: "Short piece", value: short > 0 ? fmt.decimal(short) : "none", unit: short > 0 ? "mm" : "", hi: true },
        { label: L.stock,       value: stockPlan.panelsToBuy, unit: "pcs", hi: true },
        // Hover by length, the way the drawing tells the two apart.
        { label: "Long pieces",  value: full, unit: "pcs", hoverType: "long" },
        { label: "Short pieces", value: cut,  unit: "pcs", hoverType: "short" }
      ] : [
        { label: L.total,     value: stockPlan.panelsToBuy, unit: "pcs", hi: true },
        { label: L.placed,    value: full + cut + offcut,   unit: "pcs", hi: true },
        { label: L.full,      value: full,   unit: "pcs", hoverType: "full" },
        { label: L.cut,       value: cut,    unit: "pcs", hoverType: "cut" },
        { label: L.remainder, value: offcut, unit: "pcs", hoverType: "offcut" }
      ]),
      ...rippedSummaryRows(ripped),
      ...(hasJoints ? [
        ["Horizontal joint gap", horizontal],
        ["Horizontal joints total", isV ? acrossTotal : alongTotal],
        ["Vertical joint gap", vertical],
        ["Vertical joints total", isV ? alongTotal : acrossTotal]
      ].map(([label, value]) => ({ label, value: fmt.decimal(value), unit: "mm", hoverType: "joint" })) : [])
    ],
    meta: { visualization: "rows", palClasses: PAL_CLASSES.s1, s4: longShort, useS4Colors: longShort && s4Long !== PPi, s4Long,
      surfaceW: W, surfaceH: H, simW, simH, PPi, PLa, direction: sh.direction, hasJoints, horizontalGap: horizontal, verticalGap: vertical }
  };
}

const computeS1 = sh => computeRows(sh, 1);
const computeS2 = sh => computeRows(sh, 2, sh.offset);
const computeS3 = sh => computeRows(sh, 3);
const computeS4 = sh => computeRows(sh, 4);
