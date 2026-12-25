// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { React } from "../src/react-globals.js";
import { SheetTimesheet } from "../src/components/Timesheet.jsx";
import { docUndoState, registerDocHistory, undoDocStep } from "../src/utils/doc-undo.js";
import { DraftStore, SessionDraftContext } from "../src/utils/session-state.js";

/*
 * useGridNav where it is actually used: real inputs, real focus.
 *
 * The rules it applies are unit-tested in grid-nav.test.js. What can only be
 * checked here is that the ids line up with the grid's coordinates — the whole
 * mechanism is `document.getElementById(cellId(row, col))`, so a renamed input
 * breaks the arrows silently and nothing else notices.
 *
 * The page starts with three rows and three typed columns: Start, End, Lunch.
 */

const cell = (column, rowId) => document.getElementById(`ts-${column}-${rowId}`);

describe("timesheet arrow-key navigation", () => {
  it("moves down a column and back up, staying in the same column", async () => {
    const user = userEvent.setup();
    render(<SheetTimesheet />);

    await user.click(cell("end", 1));
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(cell("end", 2));

    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(cell("end", 3));

    await user.keyboard("{ArrowUp}{ArrowUp}");
    expect(document.activeElement).toBe(cell("end", 1));
  });

  it("crosses columns once the caret runs out of field", async () => {
    const user = userEvent.setup();
    render(<SheetTimesheet />);

    // An empty cell has nowhere for the caret to go, so Right leaves at once.
    await user.click(cell("start", 2));
    await user.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(cell("end", 2));

    await user.keyboard("{ArrowLeft}");
    expect(document.activeElement).toBe(cell("start", 2));
  });

  it("keeps the caret inside a part-typed time", async () => {
    const user = userEvent.setup();
    render(<SheetTimesheet />);

    const start = cell("start", 1);
    await user.click(start);
    await user.type(start, "08:30");

    // Caret at the end: Left has field to cross, so it moves the caret.
    await user.keyboard("{ArrowLeft}");
    expect(document.activeElement).toBe(start);
    expect(start.selectionStart).toBe(4);

    // Right from the end of the value does leave.
    await user.keyboard("{ArrowRight}{ArrowRight}");
    expect(document.activeElement).toBe(cell("end", 1));
  });

  it("stops at the edges instead of wrapping to another row", async () => {
    const user = userEvent.setup();
    render(<SheetTimesheet />);

    await user.click(cell("lunch", 1));
    await user.keyboard("{ArrowRight}");   // past the last column
    expect(document.activeElement).toBe(cell("lunch", 1));

    await user.keyboard("{ArrowUp}");      // above the first row
    expect(document.activeElement).toBe(cell("lunch", 1));

    await user.click(cell("start", 3));
    await user.keyboard("{ArrowDown}");    // below the last row
    expect(document.activeElement).toBe(cell("start", 3));
  });

  it("leaves the Tab chain alone", async () => {
    /* The reason the roving tabindex was not ported. Tab still walks the three
       columns and rolls into the next row, and off a filled last row it adds
       one — which a grid that is one tab stop could not do. */
    const user = userEvent.setup();
    render(<SheetTimesheet />);

    await user.click(cell("start", 1));
    await user.tab();
    expect(document.activeElement).toBe(cell("end", 1));
    await user.tab();
    expect(document.activeElement).toBe(cell("lunch", 1));
    await user.tab();
    expect(document.activeElement).toBe(cell("start", 2));

    await user.click(cell("start", 3));
    await user.keyboard("8:00");
    await user.click(cell("lunch", 3));
    await user.tab();
    // The new row's field is focused from a timeout, once React has rendered it.
    await waitFor(() => expect(cell("start", 4)).not.toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(cell("start", 4)));
  });

  it("lets Tab leave the grid from an empty last row instead of adding another", async () => {
    // Adding a row on every Tab was a trap: a keyboard could never reach the
    // presets, Add row or Copy past the grid.
    const user = userEvent.setup();
    render(<SheetTimesheet />);
    await user.click(cell("lunch", 3));
    await user.tab();
    expect(cell("start", 4)).toBeNull();
    // On to the row's own remove button, the next thing in the page's order.
    expect(document.activeElement.getAttribute("aria-label")).toBe("Remove row 3");
    await user.tab();
    expect(document.activeElement.textContent).toBe("15 min");
  });

  it("names each row's fields and remove button by its place on screen", async () => {
    // By position, not the row's hidden id: after removing row 1 the first
    // row is row 1 again, not "Start time 2".
    const user = userEvent.setup();
    render(<SheetTimesheet />);
    await user.click(screen.getByLabelText("Remove row 1"));
    expect(screen.getByLabelText("Start time, row 1")).toBe(cell("start", 2));
    expect(screen.getByLabelText("Lunch duration, row 2")).toBe(cell("lunch", 3));
    expect(screen.getAllByRole("button", { name: /^Remove row \d$/ }).map(b => b.getAttribute("aria-label")))
      .toEqual(["Remove row 1", "Remove row 2"]);
  });

  it("still moves after a row is added or removed", async () => {
    // rowCount is read on every render, so the grid grows and shrinks with the
    // page rather than holding the shape it had when the hook first ran.
    const user = userEvent.setup();
    render(<SheetTimesheet />);

    await user.click(screen.getByText("+ Add row"));
    await user.click(cell("start", 3));
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(cell("start", 4));

    await user.click(screen.getByLabelText("Remove row 4"));
    await user.click(cell("start", 3));
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(cell("start", 3));
  });
});

describe("timesheet entry feedback", () => {
  const type = async (user, column, rowId, text) => {
    await user.click(cell(column, rowId));
    await user.keyboard(text);
  };

  it("does not treat an equal start and end as a worked day", async () => {
    const user = userEvent.setup();
    render(<SheetTimesheet />);
    await type(user, "start", 1, "8:00");
    await type(user, "end", 1, "8:00");
    await user.tab();
    expect(screen.getByText("start = end")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy decimal" })).toBeDisabled();
  });

  it("says what to do when a lunch preset is pressed with no row chosen", async () => {
    const user = userEvent.setup();
    render(<SheetTimesheet />);
    await user.click(screen.getByRole("button", { name: "30 min" }));
    expect(screen.getByRole("status")).toHaveTextContent(/click a row first/i);
  });

  it("states the quarter-hour rounding where the decimal is shown and copied", () => {
    render(<SheetTimesheet />);
    expect(screen.getByText("Decimal (¼ h)")).toHaveAttribute("title", expect.stringMatching(/quarter hour/));
    expect(screen.getByRole("button", { name: "Copy decimal" })).toHaveAttribute("title", expect.stringMatching(/quarter hour/));
  });

  it("takes no undo step for a button press that changed nothing", async () => {
    registerDocHistory(null);
    const user = userEvent.setup();
    render(<SheetTimesheet />);
    await user.click(screen.getByText("Clear all"));
    expect(docUndoState().canUndo).toBe(false);
    await user.click(cell("lunch", 1));
    await user.click(screen.getByRole("button", { name: "30 min" }));
    await user.click(screen.getByRole("button", { name: "30 min" }));
    act(() => { undoDocStep(); });
    expect(cell("lunch", 1).value).toBe("");
    expect(docUndoState().canUndo).toBe(false);
  });

  it("asks for a row when the one last worked in was undone away", async () => {
    registerDocHistory(null);
    const user = userEvent.setup();
    render(<SheetTimesheet />);
    await user.click(screen.getByText("+ Add row"));
    await user.click(cell("start", 4));
    act(() => { undoDocStep(); });
    await user.click(screen.getByRole("button", { name: "30 min" }));
    expect(screen.getByRole("status")).toHaveTextContent(/click a row first/i);
    expect(docUndoState().canRedo).toBe(true);
  });

  it("does not count clicking into a time and out again as an edit", async () => {
    const user = userEvent.setup();
    const drafts = new DraftStore([["Timesheet.jsx:calcRows", [{ id: 1, start: "8:00", end: "16:00", lunch: "" }]]]);
    render(<SessionDraftContext.Provider value={drafts}><SheetTimesheet /></SessionDraftContext.Provider>);
    await user.click(cell("start", 1));
    await user.click(cell("end", 1));
    await user.click(cell("lunch", 1));
    expect(drafts.hasEdits(() => true)).toBe(false);
  });

  it("shows a dash for the total until a row has a worked time", async () => {
    const user = userEvent.setup();
    render(<SheetTimesheet />);
    const total = () => document.querySelector(".result-card-value").textContent;
    expect(total()).toBe("—");
    await type(user, "start", 1, "8:00");
    expect(total()).toBe("—");
    await type(user, "end", 1, "16:00");
    expect(total()).toBe("8:00h");
  });

  it("asks a phone for its number keys", () => {
    render(<SheetTimesheet />);
    for (const column of ["start", "end", "lunch"]) expect(cell(column, 1).inputMode).toBe("decimal");
  });
});
