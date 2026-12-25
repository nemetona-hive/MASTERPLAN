// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { act, render, fireEvent, screen, within } from "@testing-library/react";
import { React } from "../src/react-globals.js";
import { SheetSurfaceLayout } from "../src/components/SurfaceLayout.jsx";
import { LayoutPanel } from "../src/Visualization.jsx";
import { docUndoState, undoDocStep } from "../src/utils/doc-undo.js";

/* The page's state lives in App, so the harness owns it the way App does —
   which is what makes the per-direction save answerable at all. DEFAULT_SH
   arrives as a global from config.js, published by tests/setup.js. */
const VALID_SH = { ...DEFAULT_SH, W: 1390, H: 2200, PPi: 2600, PLa: 1200 };

function Page({ over = {}, empty = false }) {
  const [sh, setSh] = React.useState({ ...(empty ? DEFAULT_SH : VALID_SH), ...over });
  const [panelOpen, setPanelOpen] = React.useState({ s1: false, s2: false, s3: false, s4: false });
  return <SheetSurfaceLayout sh={sh} setSh={setSh} panelOpen={panelOpen} setPanelOpen={setPanelOpen} />;
}

const dirButton = which => within(document.getElementById("ctrl-direction")).getByText(which);
const openSettings = () => {
  // The Settings panel starts open; this is here so a change to that default
  // does not silently turn every assertion below into a no-op.
  if (!document.getElementById("ctrl-direction")) {
    fireEvent.click(screen.getByText("Settings"));
  }
  expect(document.getElementById("ctrl-direction")).toBeTruthy();
};
const orderButtons = () => [...document.querySelectorAll(".ctrl-dir")]
  .filter(b => /^R1 /.test(b.textContent));
const activeOrder = () => orderButtons().find(b => b.className.includes("on"))?.textContent.trim();

describe("the surface layout page", () => {
  it("starts empty and guides without marking untouched fields as errors", () => {
    render(<Page empty />);

    for (const id of ["input-PLa", "input-PPi", "input-W", "input-H"]) {
      expect(document.getElementById(id)).toHaveDisplayValue("");
      expect(document.getElementById(id)).not.toHaveClass("num-input--req");
    }
    expect(screen.getByText("Build your layout preview")).toBeInTheDocument();
    expect(document.querySelector(".sys-block")).toBeNull();
    expect(document.querySelectorAll(".layout-empty-mosaic .layout-empty-tile")).toHaveLength(16);
  });

  it("names the preset and apply actions beside each required dimension", () => {
    render(<Page empty />);
    for (const id of ["input-PLa", "input-PPi", "input-W", "input-H"]) {
      const row = document.getElementById(id).closest(".num-row");
      expect(row).toHaveClass("num-row--labeled");
      expect(within(row).getByText("Presets").closest("button")).toHaveClass("ctl-ghost");
      expect(within(row).getByText("Apply").closest("button")).toHaveClass("num-btn");
    }
  });

  it("guides partial input and renders when the last required field is complete", () => {
    render(<Page empty />);
    const enter = (id, value) => {
      fireEvent.change(document.getElementById(id), { target: { value: String(value) } });
      fireEvent.blur(document.getElementById(id));
    };

    enter("input-PLa", 1200);
    expect(document.getElementById("input-PPi")).toHaveClass("num-input--req");
    expect(screen.getByText("Complete the material width and length.")).toBeInTheDocument();

    enter("input-PPi", 2600);
    expect(screen.getByText("Choose an input preset or enter the surface width and length.")).toBeInTheDocument();
    enter("input-W", 1390);
    enter("input-H", 2200);

    expect(screen.queryByText("Build your layout preview")).toBeNull();
    expect(document.querySelectorAll(".sys-block")).toHaveLength(4);
    const firstBestPanel = document.querySelector(".sys-head-best").closest(".sys-block");
    expect(firstBestPanel).toHaveClass("sys-block-open");
    expect(firstBestPanel.querySelector(".panel-body")).toBeTruthy();
  });

  it("does not reopen the best layout after the user closes it", () => {
    render(<Page />);
    const firstBestPanel = document.querySelector(".sys-head-best").closest(".sys-block");

    fireEvent.click(firstBestPanel.querySelector(".sys-disclosure"));
    expect(firstBestPanel).not.toHaveClass("sys-block-open");

    const width = document.getElementById("input-W");
    fireEvent.change(width, { target: { value: "1400" } });
    fireEvent.blur(width);
    expect(document.querySelectorAll(".sys-block-open")).toHaveLength(0);
  });

  it("returns to guidance when a required dimension is cleared", () => {
    render(<Page />);
    const width = document.getElementById("input-W");
    fireEvent.change(width, { target: { value: "" } });
    fireEvent.blur(width);

    expect(width).toHaveDisplayValue("");
    expect(screen.getByText("Choose an input preset or enter the surface width and length.")).toBeInTheDocument();
    expect(document.querySelector(".sys-block")).toBeNull();
  });

  it("starts with settings closed on a phone and offers a route to the layouts", () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 });
    const scrollIntoView = vi.spyOn(Element.prototype, "scrollIntoView");
    try {
      render(<Page />);
      expect(document.getElementById("ctrl-direction")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "View layouts" }));
      expect(scrollIntoView).toHaveBeenCalledWith({ block: "start" });
      expect(document.activeElement).toBe(screen.getByRole("region", { name: "Pattern layout results" }));
      fireEvent.click(screen.getByText("Settings"));
      expect(document.getElementById("ctrl-direction")).toBeTruthy();
    } finally {
      scrollIntoView.mockRestore();
      Object.defineProperty(window, "innerWidth", { configurable: true, value: originalWidth });
    }
  });

  describe("switching direction", () => {
    it("changes which axis the pattern runs along", () => {
      render(<Page over={{ direction: "H" }} />);
      openSettings();
      expect(dirButton("H").className).toContain("on");

      fireEvent.click(dirButton("V"));
      expect(dirButton("V").className).toContain("on");
      expect(dirButton("H").className).not.toContain("on");
    });

    it("keeps each direction's row order, and hands it back on return", () => {
      /* The switch saves the order you were using under the direction you are
         leaving, and restores the one belonging to the direction you arrive
         at. Without that, setting H to bottom and flipping to V and back gives
         you V's default — silently re-laying a pattern somebody had set. */
      render(<Page over={{ direction: "H", rowStart: "top" }} />);
      openSettings();

      // Give H an order that is not its default.
      fireEvent.click(orderButtons().find(b => /bottom/.test(b.textContent)));
      const inH = activeOrder();
      expect(inH).toMatch(/bottom/);

      fireEvent.click(dirButton("V"));
      // V has its own, and it is not the one just set on H.
      const inV = activeOrder();
      expect(inV).not.toBe(inH);

      fireEvent.click(dirButton("H"));
      expect(activeOrder()).toBe(inH);
    });

    it("labels the order by what it means in that direction", () => {
      // "R1 top" and "R1 Left" are the same control saying the right thing:
      // rows run down in H and columns run across in V.
      render(<Page over={{ direction: "H" }} />);
      openSettings();
      expect(orderButtons().map(b => b.textContent).join(" ")).toMatch(/top/);

      fireEvent.click(dirButton("V"));
      expect(orderButtons().map(b => b.textContent).join(" ")).toMatch(/Left/);
    });
  });

  describe("collapsing the settings panel", () => {
    it("hides its controls and brings them back", () => {
      render(<Page />);
      openSettings();
      fireEvent.click(screen.getByText("Settings"));
      expect(document.getElementById("ctrl-direction")).toBeNull();

      fireEvent.click(screen.getByText("Settings"));
      expect(document.getElementById("ctrl-direction")).toBeTruthy();
    });

    it("does not lose what was set while it was shut", () => {
      render(<Page over={{ direction: "H" }} />);
      openSettings();
      fireEvent.click(dirButton("V"));
      fireEvent.click(screen.getByText("Settings"));
      fireEvent.click(screen.getByText("Settings"));
      expect(dirButton("V").className).toContain("on");
    });
  });

  describe("gap direction", () => {
    it("keeps one shared gap until separate directional gaps are requested", () => {
      render(<Page />);
      openSettings();
      expect(document.getElementById("input-horizontal-gap")).toBeNull();
      expect(document.getElementById("input-vertical-gap")).toBeNull();

      fireEvent.click(within(document.getElementById("ctrl-gap-direction")).getByText("Separate"));
      expect(document.getElementById("input-horizontal-gap")).toBeTruthy();
      expect(document.getElementById("input-vertical-gap")).toBeTruthy();

      fireEvent.click(within(document.getElementById("ctrl-gap-direction")).getByText("Shared"));
      expect(document.getElementById("input-horizontal-gap")).toBeNull();
      expect(document.getElementById("input-vertical-gap")).toBeNull();
    });
  });

  it("keeps a preview hover inside the layout being hovered", () => {
    render(<Page />);
    const first = document.getElementById("panel-s1");
    const second = document.getElementById("panel-s2");
    for (const panel of [first, second]) {
      if (!panel.classList.contains("sys-block-open")) {
        fireEvent.click(panel.querySelector(".sys-disclosure"));
      }
    }

    fireEvent.mouseEnter(first.querySelector(".layout-svg-seg"));
    expect(first.querySelector(".layout-svg-seg.is-highlighted")).toBeTruthy();
    expect(second.querySelector(".layout-svg-seg.is-highlighted")).toBeNull();
  });
});

describe("what the page does with an edit", () => {
  const field = id => document.getElementById(id);
  const enter = (id, value) => {
    fireEvent.focus(field(id));
    fireEvent.change(field(id), { target: { value: String(value) } });
    fireEvent.blur(field(id));
  };

  it("does not open a layout the user closed when they leave the page and come back", () => {
    function App({ on }) {
      const [sh, setSh] = React.useState(VALID_SH);
      const [panelOpen, setPanelOpen] = React.useState({ s1: false, s2: false, s3: false, s4: false });
      return on ? <SheetSurfaceLayout sh={sh} setSh={setSh} panelOpen={panelOpen} setPanelOpen={setPanelOpen} /> : null;
    }
    const { rerender } = render(<App on />);
    fireEvent.click(document.querySelector(".sys-block-open .sys-disclosure"));
    rerender(<App on={false} />);
    rerender(<App on />);
    expect(document.querySelectorAll(".sys-block-open")).toHaveLength(0);
  });

  it("closes the large preview for good when a size in it is cleared", () => {
    render(<Page />);
    fireEvent.click(document.querySelector(".viz-expand-btn"));
    enter("large-input-W", "");
    expect(document.querySelector(".mp-modal")).toBeNull();
    enter("input-W", 1390);
    expect(document.querySelectorAll(".sys-block")).toHaveLength(4);
    expect(document.querySelector(".mp-modal")).toBeNull();
  });

  it("keeps the staged sheet when a field is entered and left unchanged", () => {
    render(<Page />);
    fireEvent.click(document.querySelector("#panel-s1 [aria-label^=Print]"));
    enter("input-W", 1390);
    expect(document.querySelector(".doc-sheet")).toBeTruthy();
    enter("input-W", 1400);
    expect(document.querySelector(".doc-sheet")).toBeNull();
  });

  it("never shows a start point the layout is not using", () => {
    render(<Page />);
    openSettings();
    for (let i = 0; i < 2; i++) {
      enter("input-startOff", 5000);
      expect(field("input-startOff")).toHaveDisplayValue("2599");
    }
    expect(screen.getByText("Maximum is 2599.")).toBeInTheDocument();
  });

  it.each([["ctrl-row-order", "R1 bottom", "Row order"], ["ctrl-pattern-start", "right", "Layout start"]])(
    "makes %s an undo step", (group, option, label) => {
      render(<Page over={{ direction: "H", rowStart: "top" }} />);
      openSettings();
      const pressed = () => [...field(group).querySelectorAll(".ctrl-dir")].map(b => b.className);
      const before = pressed();
      fireEvent.click(within(field(group)).getByText(option));
      expect(pressed()).not.toEqual(before);
      expect(docUndoState().label).toBe(label);
      act(() => { undoDocStep(); });
      expect(pressed()).toEqual(before);
    });

  it("states the last row's width without float noise", () => {
    render(<Page over={{ PLa: 120.7, W: 4000, H: 1000.4 }} />);
    fireEvent.click(document.querySelector(".viz-expand-btn"));
    expect(field("control-stats-large")).toHaveTextContent("Bottom row width34.8");
    expect(field("control-stats-large").textContent).not.toMatch(/34\.79/);
  });
});

describe("a layout panel's open state", () => {
  const layout = { id: "s1", title: "Straight layout", icon: null, description: "" };
  const result = () => computeS1({ ...VALID_SH, direction: "H" });

  it("keeps its own when nothing is passed", () => {
    // Uncontrolled: `open` seeds the first render and nothing more.
    render(<LayoutPanel layout={{ ...layout, defaultOpen: false }} result={result()}
      hoveredType={null} setHoveredType={() => {}} />);
    expect(document.querySelector(".panel-body")).toBeNull();

    fireEvent.click(document.querySelector(".sys-disclosure"));
    expect(document.querySelector(".panel-body")).toBeTruthy();
  });

  it("obeys the caller when both open and setOpen are passed", () => {
    const seen = [];
    const { rerender } = render(
      <LayoutPanel layout={layout} result={result()} hoveredType={null} setHoveredType={() => {}}
        open={false} setOpen={v => seen.push(v)} />);
    expect(document.querySelector(".panel-body")).toBeNull();

    fireEvent.click(document.querySelector(".sys-disclosure"));
    // It asks rather than deciding: still shut until the caller says otherwise.
    expect(seen).toEqual([true]);
    expect(document.querySelector(".panel-body")).toBeNull();

    rerender(<LayoutPanel layout={layout} result={result()} hoveredType={null} setHoveredType={() => {}}
      open={true} setOpen={v => seen.push(v)} />);
    expect(document.querySelector(".panel-body")).toBeTruthy();
  });

  it("stays open and unclickable when it cannot be toggled", () => {
    render(<LayoutPanel layout={layout} result={result()} hoveredType={null}
      setHoveredType={() => {}} noToggle />);
    expect(document.querySelector(".panel-body")).toBeTruthy();
    expect(document.querySelector(".sys-head-toggle")).toBeNull();

    fireEvent.click(document.querySelector(".sys-disclosure"));
    expect(document.querySelector(".panel-body")).toBeTruthy();
  });

  it("shows an impossible layout as unavailable without a purchasable count", () => {
    const impossible = computeS4({ ...VALID_SH, PPi: 600, PLa: 300, s4Long: 2400 });
    render(<LayoutPanel layout={{ ...layout, id: "s4", title: "Long-Short" }} result={impossible}
      hoveredType={null} setHoveredType={() => {}} onPrint={() => {}} />);

    expect(document.querySelector(".sys-head-count")).toHaveTextContent("Unavailable");
    expect(document.querySelector(".sys-head-error")).toHaveTextContent("Long piece cannot exceed the stock length.");
    expect(screen.queryByText("0 pcs")).toBeNull();
    expect(screen.getByRole("button", { name: /Print the cut list/ })).toBeDisabled();
  });
});
