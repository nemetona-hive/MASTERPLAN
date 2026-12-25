// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { act, render, fireEvent, screen } from "@testing-library/react";
import { React } from "../src/react-globals.js";
import { GRAPH_B, GuiderToruPolv70 } from "../src/components/guider/ToruPolv70.jsx";
import {
  MESSAGES, lengthFromOffset, offsetFromLength, solveOffset
} from "../src/utils/downpipe-offset.js";
import { docUndoState, registerDocHistory, undoDocStep } from "../src/utils/doc-undo.js";

/* The manufacturer chart's check values at α 70°, C 152. The source prompt
   listed 1232.7 for L 1150; the formula gives 1232.646…, so 1232.6 is right
   and the prompt's figure was a rounding slip. */
const REFERENCE = [[100, 246.0], [300, 433.9], [500, 621.8], [800, 903.8], [1000, 1091.7], [1150, 1232.6]];

describe("the downpipe offset formula", () => {
  it.each(REFERENCE)("L %d mm gives B %d mm and back", (L, B) => {
    expect(offsetFromLength(L)).toBeCloseTo(B, 1);
    expect(lengthFromOffset(offsetFromLength(L))).toBeCloseTo(L, 9);
  });

  it("refuses an offset shorter than the two elbows alone", () => {
    expect(solveOffset({ source: "B", value: 100, angle: 70, C: 152 }))
      .toMatchObject({ L: null, B: null, error: MESSAGES.tooShort });
  });

  it("answers outside the chart but says it is extrapolated", () => {
    const r = solveOffset({ source: "L", value: 1200, angle: 70, C: 152 });
    expect(r.B).toBeCloseTo(1279.6, 1);
    expect(r.warning).toBe(MESSAGES.extrapolated);
    expect(solveOffset({ source: "L", value: 500, angle: 70, C: 152 }).warning).toBeNull();
  });

  it("asks for a value rather than calculating from nothing", () => {
    expect(solveOffset({ source: "L", value: null, angle: 70, C: 152 }).error).toBe(MESSAGES.empty);
  });

  it("will not divide by sin 0", () => {
    expect(solveOffset({ source: "B", value: 500, angle: 0, C: 152 }).error).toBe(MESSAGES.params);
    expect(solveOffset({ source: "B", value: 500, angle: null, C: 152 }).error).toBe(MESSAGES.params);
  });
});

const field = id => document.getElementById(id);
const entered = () => document.querySelector(".guider-strip-cell[data-field]:not(.guider-strip-cell--derived)").dataset.field;
const type = (id, value) => fireEvent.change(field(id), { target: { value: String(value) } });

describe("the Toru põlv 70° calculator", () => {
  it("fills B while L is being typed, without waiting for a commit", () => {
    render(<GuiderToruPolv70 />);
    type("input-toru-L", 500);
    expect(field("input-toru-B").value).toBe("621.8");
  });

  it("fills L from B the other way round", () => {
    render(<GuiderToruPolv70 />);
    type("input-toru-B", 621.8);
    expect(Number(field("input-toru-L").value)).toBeCloseTo(500, 0);
  });

  it("keeps a trailing decimal point the user is still typing", () => {
    render(<GuiderToruPolv70 />);
    type("input-toru-L", "500.");
    expect(field("input-toru-L").value).toBe("500.");
    expect(field("input-toru-B").value).toBe("621.8");
  });

  it("keeps the entered field fixed when α changes", () => {
    render(<GuiderToruPolv70 />);
    type("input-toru-L", 500);
    fireEvent.click(screen.getByRole("button", { name: "Muuda" }));
    type("input-toru-angle", 60);
    expect(field("input-toru-L").value).toBe("500");
    expect(field("input-toru-B").value).toBe(String(Math.round((500 * Math.sin(Math.PI / 3) + 152) * 10) / 10));
    fireEvent.click(screen.getByText("Taasta tabeli väärtused"));
    expect(field("input-toru-B").value).toBe("621.8");
  });

  it("keeps α and C folded away, and says when they are no longer the chart's", () => {
    render(<GuiderToruPolv70 />);
    expect(field("input-toru-angle")).toBeNull();
    expect(screen.getByText("α 70° · C 152 mm")).toBeTruthy();
    expect(screen.getByText("tootja tabel")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Muuda" }));
    type("input-toru-C", 160);
    fireEvent.click(screen.getByRole("button", { name: "Peida" }));
    expect(field("input-toru-C")).toBeNull();
    expect(screen.getByText("α 70° · C 160 mm")).toBeTruthy();
    expect(screen.getByText("muudetud")).toBeTruthy();
  });

  it("does not swap the fixed field when focus only passes through the other", () => {
    render(<GuiderToruPolv70 />);
    type("input-toru-L", 500);
    fireEvent.blur(field("input-toru-L"));
    fireEvent.blur(field("input-toru-B"));
    expect(entered()).toBe("L");
  });

  it("explains an impossible offset instead of showing a negative length", () => {
    render(<GuiderToruPolv70 />);
    type("input-toru-B", 100);
    expect(field("input-toru-L").value).toBe("");
    expect(screen.getByText(MESSAGES.tooShort)).toBeTruthy();
  });

  it("warns outside the manufacturer chart", () => {
    render(<GuiderToruPolv70 />);
    type("input-toru-L", 50);
    expect(screen.getByText(MESSAGES.extrapolated)).toBeTruthy();
  });

  it("says nothing before anything is entered", () => {
    render(<GuiderToruPolv70 />);
    expect(screen.queryByText(MESSAGES.empty)).toBeNull();
    expect(document.querySelector(".guider-msg")).toBeNull();
  });

  /* jsdom has no layout and no PointerEvent: give the graph a 640px box and
     a pointer event that carries clientX, so a press lands where it would. */
  const onGraph = (event, B, extra) => {
    if (!window.PointerEvent) window.PointerEvent = class extends MouseEvent {
      constructor(type, init = {}) { super(type, init); Object.defineProperty(this, "pointerType", { value: init.pointerType || "" }); }
    };
    const svg = document.querySelector(".guider-graph-svg");
    svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: 640, height: 397 });
    const plotW = 640 - 52 - 14;
    fireEvent[event](svg, { clientX: 52 + (B - GRAPH_B[0]) / (GRAPH_B[1] - GRAPH_B[0]) * plotW, clientY: 200, ...extra });
  };
  const pressGraph = (B, extra) => onGraph("pointerDown", B, extra);

  it("puts B first and treats it as the entered field until L is typed", () => {
    render(<GuiderToruPolv70 />);
    const cells = [...document.querySelectorAll(".guider-strip-cell[data-field]")].map(c => c.dataset.field);
    expect(cells).toEqual(["B", "L"]);
    expect(entered()).toBe("B");
  });

  it("sets L from a press on the graph, keeping L as the entered field", () => {
    render(<GuiderToruPolv70 />);
    type("input-toru-L", 300);
    pressGraph(622);
    expect(Number(field("input-toru-L").value)).toBeCloseTo(500.2, 1);
    expect(field("input-toru-B").value).toBe("622");
    expect(entered()).toBe("L");
  });

  it("sets B from a press when B is the entered field", () => {
    render(<GuiderToruPolv70 />);
    type("input-toru-B", 400);
    pressGraph(700);
    expect(field("input-toru-B").value).toBe("700");
    expect(entered()).toBe("B");
  });

  it("takes no value from a press of another button", () => {
    render(<GuiderToruPolv70 />);
    type("input-toru-B", 400);
    pressGraph(700, { button: 2 });
    expect(field("input-toru-B").value).toBe("400");
  });

  /* A finger on the graph may be scrolling the page: the browser then cancels
     the pointer, and nothing may have been set by the landing alone. */
  it("leaves the value alone when a finger lands on the graph to scroll", () => {
    const touch = { pointerType: "touch" };
    render(<GuiderToruPolv70 />);
    type("input-toru-B", 400);
    pressGraph(700, touch);
    onGraph("pointerMove", 705, { ...touch, clientY: 230 });
    onGraph("pointerCancel", 705, touch);
    expect(field("input-toru-B").value).toBe("400");
    // A vertical swipe the page had no room to scroll for ends in a lift.
    pressGraph(700, touch);
    onGraph("pointerUp", 700, { ...touch, clientY: 60 });
    expect(field("input-toru-B").value).toBe("400");
  });

  it("sets the value from a tap, and from a finger moving sideways", () => {
    const touch = { pointerType: "touch" };
    render(<GuiderToruPolv70 />);
    type("input-toru-B", 400);
    pressGraph(700, touch);
    onGraph("pointerUp", 700, touch);
    expect(field("input-toru-B").value).toBe("700");
    pressGraph(500, touch);
    onGraph("pointerMove", 900, touch);
    expect(field("input-toru-B").value).toBe("900");
  });

  it("makes one undo step of a whole drag on the graph", () => {
    registerDocHistory(null);
    render(<GuiderToruPolv70 />);
    type("input-toru-B", 400);
    pressGraph(500);
    onGraph("pointerMove", 600);
    onGraph("pointerMove", 700);
    onGraph("pointerUp", 700);
    expect(field("input-toru-B").value).toBe("700");
    act(() => { undoDocStep(); });
    expect(field("input-toru-B").value).toBe("400");
    expect(docUndoState().canUndo).toBe(false);
  });

  it("gives α and C back on undo after the chart's values were restored", () => {
    render(<GuiderToruPolv70 />);
    fireEvent.click(screen.getByRole("button", { name: "Muuda" }));
    type("input-toru-angle", 60);
    fireEvent.click(screen.getByText("Taasta tabeli väärtused"));
    act(() => { undoDocStep(); });
    expect(field("input-toru-angle").value).toBe("60");
  });

  it("refuses a minus B as typed, with one message that names no angle", () => {
    render(<GuiderToruPolv70 />);
    type("input-toru-B", "-5");
    fireEvent.blur(field("input-toru-B"));
    expect(field("input-toru-B").value).toBe("-5");
    expect(document.querySelector(".input-error")).toBeNull();
    expect(screen.getByText(MESSAGES.tooShort).textContent).not.toMatch(/70/);
  });

  it("marks the current value on the graph", () => {
    render(<GuiderToruPolv70 />);
    expect(document.querySelector(".guider-graph-dot")).toBeNull();
    type("input-toru-L", 500);
    expect(document.querySelector(".guider-graph-dot")).not.toBeNull();
    expect(document.querySelector(".guider-graph-svg").getAttribute("aria-label")).toContain("B 621.8 mm");
  });

  it("labels the drawing with the current figures once there is a result", () => {
    render(<GuiderToruPolv70 />);
    const labels = () => [...document.querySelectorAll(".guider-pipe-lbl")].map(t => t.textContent.trim());
    expect(labels()).toEqual(["B", "L"]);
    type("input-toru-L", 500);
    expect(labels()).toEqual(["B = 621.8", "L = 500"]);
  });
});
