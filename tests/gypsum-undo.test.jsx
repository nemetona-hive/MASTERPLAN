// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, render, fireEvent, screen } from "@testing-library/react";
import { React } from "../src/react-globals.js";
import { SheetGypsum } from "../src/components/Gypsum.jsx";
import { docUndoState, redoDocStep, registerDocHistory, undoDocStep } from "../src/utils/doc-undo.js";

/* What a button did on the Gypsum page can be taken back: the list of rooms is
   the document, and each press is one step. Typing is field undo's. */
const undo = () => act(() => { undoDocStep(); });
const redo = () => act(() => { redoDocStep(); });
const type = (id, value) => {
  const el = document.getElementById(id);
  fireEvent.change(el, { target: { value: String(value) } });
  fireEvent.blur(el);
};
const value = id => document.getElementById(id)?.value;
const inRooms = name => screen.getByText(name, { selector: "#control-gyp-rooms button" });
const names = () => [...document.querySelectorAll(".gyp-room-name")].map(e => e.textContent);
const press = name => fireEvent.click(screen.getByText(name));

beforeEach(() => registerDocHistory(null));
afterEach(() => registerDocHistory(null));

describe("undo on the gypsum page", () => {
  it("brings back a deleted room with what it held, on screen again", () => {
    render(<SheetGypsum />);
    type("input-gyp-lenMm", 4000);
    fireEvent.click(inRooms("Room"));
    type("input-gyp-lenMm", 5000);
    press("Delete");
    press("Delete?");
    expect(names()).toEqual([]);
    undo();
    expect(names()).toEqual(["Room 1", "Room 2"]);
    expect(value("input-gyp-lenMm")).toBe("5000");
    redo();
    expect(value("input-gyp-lenMm")).toBe("4000");
  });

  it("brings back a removed door, with its size and place", () => {
    render(<SheetGypsum />);
    press("Door");
    type("gyp-open-1-x", 750);
    fireEvent.click(screen.getByLabelText("Remove D1"));
    expect(screen.queryByLabelText("Remove D1")).toBe(null);
    undo();
    expect(value("gyp-open-1-x")).toBe("750");
    undo();
    expect(screen.queryByLabelText("Remove D1")).toBe(null);
  });

  it("brings back a reset room, and the job's waste with it", () => {
    render(<SheetGypsum />);
    type("input-gyp-lenMm", 4000);
    type("input-gyp-waste", 7);
    press("Global Reset");
    press("Confirm reset?");
    expect(value("input-gyp-waste")).toBe("0");
    undo();
    expect(value("input-gyp-lenMm")).toBe("4000");
    expect(value("input-gyp-waste")).toBe("7");
  });

  it("puts typed product values back over an applied preset", () => {
    render(<SheetGypsum />);
    type("input-gyp-sheetW", 999);
    fireEvent.click(screen.getAllByTitle("Presets")[0]);
    fireEvent.pointerDown(document.querySelector(".rate-preset-item"));
    expect(value("input-gyp-sheetW")).not.toBe("999");
    expect(document.querySelector("#control-gyp-board .panel-preset-meta")).toBeTruthy();
    undo();
    expect(value("input-gyp-sheetW")).toBe("999");
    expect(document.querySelector("#control-gyp-board .panel-preset-meta")).toBe(null);
  });

  it("steps back over a switch, and takes no step for typing", () => {
    render(<SheetGypsum />);
    type("input-gyp-lenMm", 4000);
    type("input-gyp-room-name", "Hall");
    expect(docUndoState().canUndo).toBe(false);
    press("Glued");
    expect(document.getElementById("control-gyp-adhesive")).toBeTruthy();
    undo();
    expect(document.getElementById("control-gyp-adhesive")).toBe(null);
    expect(docUndoState().canUndo).toBe(false);
  });
});
