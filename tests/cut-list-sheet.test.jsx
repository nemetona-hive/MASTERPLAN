// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, within } from "@testing-library/react";
import { React } from "../src/react-globals.js";
import { CutListSheet } from "../src/components/CutListSheet.jsx";
import { buildCutList } from "../src/utils/cut-list.js";

/* A surface that does not divide evenly, so every row ends in a cut whose
   remainder carries into the next — the relationship the sheet exists to
   state. PPi is the LENGTH that gets cut; PLa is the WIDTH. */
const sh = { W: 3000, H: 2400, PPi: 800, PLa: 600,
  offset: 0.5, direction: "H", minJ: 100, startOff: 0, rowStart: "top" };
const layout = { id: "s1", title: "Straight layout" };
const list = () => buildCutList(computeS1(sh), sh, layout);

describe("the printed cut list", () => {
  it("renders nothing at all without a list", () => {
    const { container } = render(<CutListSheet list={null} />);
    expect(container.querySelector(".doc-sheet")).toBeNull();
    expect(document.querySelector(".doc-sheet")).toBeNull();
  });

  it("portals to body, so print can hide the app by position", () => {
    /* `body > *:not(.doc-sheet)` is what hides the shell, and it only works
       because the sheet is a sibling of it rather than a descendant. */
    render(<CutListSheet list={list()} />);
    const sheet = document.querySelector(".doc-sheet");
    expect(sheet.parentElement).toBe(document.body);
  });

  it("states the job and the figure somebody orders against", () => {
    render(<CutListSheet list={list()} />);
    const sheet = document.querySelector(".doc-sheet");
    expect(sheet.textContent).toContain("Straight layout");
    expect(sheet.textContent).toContain("3000 × 2400 mm");
    // 12 whole + 3 cut. Not 18: an offcut is the other half of a panel already
    // counted, and counting it again over-orders.
    const buy = within(sheet).getByText("Panels to buy").parentElement;
    expect(buy.textContent).toContain("15");
  });

  it("pairs each cut with the row its remainder goes to", () => {
    render(<CutListSheet list={list()} />);
    const cuts = document.querySelectorAll(".doc-sheet-table tbody")[0];
    const first = cuts.querySelectorAll("tr")[0];
    // Panel A: cut to 600 for row 1, the 200 left goes to row 2.
    expect([...first.querySelectorAll("td")].map(td => td.textContent))
      .toEqual(["A", "600 mm → Row 1200 mm → Row 2", "—"]);
  });

  it("marks both long tables as pageable print sections", () => {
    render(<CutListSheet list={list()} />);
    const sections = document.querySelectorAll(".doc-sheet-block--table");
    expect(sections).toHaveLength(2);
    expect([...sections].map(section => section.querySelector(".doc-sheet-h2").textContent))
      .toEqual(["Cuts", "Rows"]);
  });

  it("marks a piece with the panel it was cut from", () => {
    render(<CutListSheet list={list()} />);
    const rows = document.querySelectorAll(".cut-table--rows tbody tr");
    // Row 1 ends in the cut piece; row 2 opens with its remainder, same letter.
    expect(rows[0].textContent).toContain("600A");
    expect(rows[1].textContent).toContain("200A");
    expect(rows[1].querySelector(".cut-piece--offcut").textContent).toContain("200");
  });

  it("prints a piece too short to reuse the offcut of as a plain cut", () => {
    // A long minimum usable length wastes the offcuts; it never leaves a hole.
    const short = { ...sh, minJ: 700 };
    render(<CutListSheet list={buildCutList(computeS1(short), short, layout)} />);
    expect(document.querySelector(".doc-sheet-warn")).toBeNull();
    expect(document.querySelectorAll(".cut-table--rows .cut-piece--offcut")).toHaveLength(0);
    expect(document.querySelectorAll(".cut-table--rows .cut-piece--cut").length).toBeGreaterThan(0);
  });

  it("draws the layout with the viz-card the page uses", () => {
    /* The same component as the screen, so paper and page cannot show two
       different drawings of one job. */
    render(<CutListSheet list={list()} />);
    const drawing = document.querySelector(".doc-sheet .cut-drawing");
    expect(drawing.querySelector(".doc-sheet-h2").textContent).toBe("Layout");
    expect(drawing.querySelector(".viz-card svg.viz-svg")).not.toBeNull();
    expect(drawing.querySelectorAll(".layout-svg-row-label")[0].textContent).toBe("R1");
    expect(drawing.querySelector(".viz-expand-btn")).toBeNull();
  });

  it("puts the drawing last, on a page turned to suit its shape", () => {
    // 3000 × 2400 in rows: wider than tall, so the page turns landscape.
    render(<CutListSheet list={list()} />);
    const sections = [...document.querySelectorAll(".doc-sheet > section")];
    expect(sections.at(-1).classList.contains("cut-drawing")).toBe(true);
    expect(sections.at(-1).classList.contains("cut-drawing--landscape")).toBe(true);
  });

  it("keeps the page upright for a drawing taller than wide", () => {
    const tall = { ...sh, W: 1080, H: 4700 };
    render(<CutListSheet list={buildCutList(computeS1(tall), tall, layout)} />);
    const drawing = document.querySelector(".cut-drawing");
    expect(drawing.classList.contains("cut-drawing--landscape")).toBe(false);
  });

  it("tells the saw to rip a row narrower than the material", () => {
    const narrow = { ...sh, H: 2100 };
    render(<CutListSheet list={buildCutList(computeS1(narrow), narrow, layout)} />);
    expect(document.querySelector(".doc-sheet-rip").textContent)
      .toMatch(/Row 4 is 300 mm wide.*rip its 4 pieces to 300 mm \(300 mm off each\)/);
    const rows = document.querySelectorAll(".cut-table--rows tbody tr");
    expect(rows[3].querySelector(".cut-rip-note").textContent).toContain("300 mm");
    expect(rows[0].querySelector(".cut-rip-note")).toBeNull();
  });

  it("lists each row under the name its own drawing gives it, laid from either side", () => {
    // Laid from the bottom, the 300 row is the drawing's R4 at the top.
    const from = { ...sh, H: 2100, rowStart: "bottom" };
    render(<CutListSheet list={buildCutList(computeS1(from), from, layout)} />);
    const labels = [...document.querySelectorAll(".doc-sheet .layout-svg-row-label")]
      .map(t => [Number(t.getAttribute("y")), t.textContent]).sort((a, b) => a[0] - b[0]);
    expect(labels[0][1]).toBe("R4");
    expect(document.querySelector(".doc-sheet-rip").textContent).toContain("Row 4 is 300 mm wide");
  });

  it("describes a vertical layout as columns, and each size on its own side", () => {
    const down = { ...sh, direction: "V" };
    render(<CutListSheet list={buildCutList(computeS1(down), down, layout)} />);
    const sheet = document.querySelector(".doc-sheet");
    expect(sheet.textContent).toContain("top to bottom");
    expect(sheet.textContent).not.toMatch(/left to right|Row \d/);
    expect(sheet.querySelector(".viz-legend-h").textContent).toBe("3000 mm — column 600 mm");
    expect(sheet.querySelector(".viz-legend-v").textContent).toBe("2400 mm — panel 800 mm");
  });

  it("offers no kind in its legend that the list cannot hold", () => {
    render(<CutListSheet list={list()} />);
    expect(document.querySelector(".doc-sheet-legend").textContent).toBe("FullCutOffcut");
  });

  it("carries no warning when the layout is sound", () => {
    render(<CutListSheet list={list()} />);
    expect(document.querySelector(".doc-sheet-warn")).toBeNull();
  });

  it("derives nothing the model did not already state", () => {
    /* Every figure on the page comes from the model, so a second renderer
       cannot disagree with this one. If a number appears here that is not in
       the model, it was computed twice. */
    const model = list();
    render(<CutListSheet list={model} />);
    const printed = document.querySelector(".doc-sheet").textContent;
    for (const panel of model.panels) {
      expect(printed).toContain(String(panel.cut.width));
      if (panel.offcut) expect(printed).toContain(String(panel.offcut.width));
    }
    expect(printed).toContain(String(model.totals.panelsToBuy));
  });
});
