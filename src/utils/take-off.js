import { parseMeasurement } from "./measurements.cjs";

/*
 * What a concrete pour needs, described once.
 *
 * A "take-off" is the trade term: you take quantities off a drawing and turn
 * them into a list of what to buy. This is that list — the volume, the mass of
 * mix, and the order line.
 *
 * SAME RULE AS `cut-list.js`, and a second document is what makes the rule
 * worth having rather than a claim: one model, many renderers, and a new
 * derivation goes in the model, never in a renderer.
 *
 * This one goes further than the cut list did, deliberately. It takes the RAW
 * FIELDS and does the arithmetic, and `Concrete.jsx` reads its own on-screen
 * figures back out of it. The alternative — the page computing for the screen
 * and this reshaping the results for paper — leaves two places that can round.
 * That matters here more than anywhere else in the app:
 *
 *   `bagsExact` is 12.4 and `bagsToBuy` is 13.
 *
 * Both are real answers to different questions, and a screen showing one while
 * a printout showed the other is exactly the failure the rule exists to
 * prevent — with the answer being how much concrete somebody buys.
 *
 * EVERYTHING NUMERIC IS A NUMBER. The sheet formats on the way to the page.
 */

/*
 * A field is a string from an input, and blank is not zero.
 *
 * `toNumber` in shared.jsx already coerces; this is not a second copy of it,
 * because the question here is different — the model has to tell "the user has
 * not filled this in" apart from "the user typed 0", and a coercion that
 * answers 0 for both cannot. `ready` below depends on the distinction.
 */
const num = value => {
  const n = parseMeasurement(value);
  return Number.isFinite(n) && n >= 0 ? n : 0;
};
const given = value => parseMeasurement(value) !== null;
const supplied = value => {
  const parsed = parseMeasurement(value);
  return Number.isFinite(parsed) && parsed >= 0;
};

/* Rounded where a figure is read rather than carried. Volume keeps three
   decimals because a cubic metre is a big unit and the third decimal is a
   litre; mass and money keep two. Done here so every renderer prints the same
   number rather than each rounding its own way. */
/* Floating-point slack: 10 m² × 10 mm × 2.2 kg is 220.00000000000003 kg, and
   a plain ceiling turned the 11 bags it fills into 12. */
const EPS = 1e-6;
const round = (value, places) => {
  const f = 10 ** places;
  // With the same slack: 92.75 held as 92.74999999999999 is 92.8.
  return Math.round(value * f + EPS) / f;
};

/**
 * Builds the take-off from the page's raw fields.
 *
 * Returns a model even when the fields are half-filled — `ready` says whether
 * there is enough to print. The page renders from it either way, so a partially
 * filled form still shows the figures it can.
 */
export function buildTakeOff(fields) {
  const {
    areaMode, areaManual, lenMm, widMm,
    thickMode, avgH, ca, cb, cc, cd,
    rate, bagKg, bagPrice, product
  } = fields;

  /* Area, from a figure or from dimensions. `fromDims` is kept whichever mode
     is on, because the page shows it as a running total while somebody types
     the two dimensions — a number you can watch is what makes the mode worth
     having. */
  const fromDims = (num(lenMm) * num(widMm)) / 1_000_000;
  const area = areaMode === "dims" ? fromDims : num(areaManual);

  /* Thickness, averaged or from four corners. The DIFFERENCE is the reason the
     corner mode exists and is carried separately: a slab averaging 100mm across
     corners of 80/80/120/120 is a very different pour from a flat 100mm one,
     and the average alone cannot say so. */
  const cornerFields = [ca, cb, cc, cd];
  const cornersComplete = cornerFields.every(supplied);
  const corners = cornerFields.map(value => supplied(value) ? num(value) : null);
  const average = thickMode === "avg" ? num(avgH) : (cornersComplete ? corners.reduce((a, b) => a + b, 0) / 4 : 0);
  const difference = thickMode === "avg" || !cornersComplete ? null : Math.max(...corners) - Math.min(...corners);

  const volume = area * (average / 1000);
  // Consumption is stated per m² per mm, so the thickness goes in as mm here
  // rather than as the metres the volume used.
  const mass = area * average * num(rate);

  const weight = num(bagKg);
  const exact = weight > 0 ? mass / weight : 0;
  /* Ceiling, because you cannot buy 0.4 of a bag. The two figures are both
     printed: `exact` is what the pour needs and `toBuy` is what leaves the
     merchant, and the gap between them is the offcut of this page. */
  const toBuy = exact > 0 ? Math.ceil(exact - EPS) : 0;

  const price = num(bagPrice);
  const total = toBuy > 0 && price > 0 ? toBuy * price : null;

  const areaReady = areaMode === "dims" ? supplied(lenMm) && supplied(widMm) : supplied(areaManual);
  const thicknessReady = thickMode === "avg" ? supplied(avgH) : cornersComplete;
  const productValid = [rate, bagKg, bagPrice].every(value => !given(value) || supplied(value)) &&
    (!given(bagKg) || num(bagKg) > 0);
  const ready = areaReady && thicknessReady && productValid && area > 0 && average > 0 &&
    [area, average, volume, mass, exact, toBuy].every(Number.isFinite) && (total === null || Number.isFinite(total));

  return {
    issue: ready ? null : thickMode === "corners" && !cornersComplete
      ? "Enter all four corner measurements. Enter 0 explicitly for a zero-thickness corner."
      : !productValid ? "Correct the product measurements before printing."
      : "Enter a valid area and thickness to finish the estimate.",
    /* Enough to be worth printing. Area and thickness alone give a volume,
       which is a real answer even with no product chosen — somebody ordering
       ready-mix wants the m³ and nothing else on this page. */
    ready,
    /* Which figures the fields are enough for, so the page can show a dash
       rather than a 0 nobody worked out. */
    known: {
      area: areaReady,
      thickness: thicknessReady,
      volume: volume > 0,
      mass: mass > 0,
      bags: exact > 0
    },

    area: {
      value: round(area, 2),
      mode: areaMode === "dims" ? "dims" : "direct",
      length: given(lenMm) ? num(lenMm) : null,
      width: given(widMm) ? num(widMm) : null,
      fromDims: round(fromDims, 2)
    },
    thickness: {
      average: round(average, 1),
      mode: thickMode === "avg" ? "avg" : "corners",
      corners: thickMode === "avg" ? null : corners,
      difference: difference === null ? null : round(difference, 1)
    },
    volume: round(volume, 3),
    mass: round(mass, 1),
    bags: {
      exact: round(exact, 2),
      toBuy,
      weight: weight || null,
      price: price || null,
      total: total === null ? null : round(total, 2)
    },
    product: {
      name: given(product) ? product : null,
      rate: given(rate) ? num(rate) : null
    }
  };
}
