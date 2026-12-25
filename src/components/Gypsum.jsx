import { SessionDraftContext, useSessionState } from "../utils/session-state.js";
import { React } from "../react-globals.js";
import { ControlPanel, Icon, NumInput, Row, SegGroup, Stack, useDocHistory, useTimedState } from "../shared.jsx";
import { LIBRARIES, ManagePresetsButton, PresetField, PresetManager, libraryFields, presetHeader, usePresetLibrary } from "./GypsumPresets.jsx";
import { presetApplied } from "./PresetLibrary.jsx";
import { LayoutVisualization } from "../Visualization.jsx";
import { GypsumProjectSheet, GypsumTakeOffSheet, boardLabel } from "./GypsumTakeOffSheet.jsx";
import { GypsumRoom3D } from "./GypsumRoom3D.jsx";
import { buildGypsumProjectTakeOff, buildGypsumTakeOff, jointFillerRate, WALLS } from "../utils/gypsum-take-off.js";
import { eur } from "../utils/format.js";
import { ProjectSection } from "./ProjectMenu.jsx";

// ── Gypsum board estimator ────────────────────────────────────────────────────

const KEY = name => `Gypsum.jsx:${name}`;
/* Every product field, across the board, filler and adhesive libraries. */
const PRODUCT_FIELDS = Object.values(LIBRARIES).flatMap(libraryFields);
/* The fields that describe the surface itself, by mode. A room added from
   another keeps everything else — board, fixing, filler — and starts
   these empty, since two rooms are rarely one size but are usually one order. */
const DIMS = { room: ["lenMm", "widMm", "heightMm"], wall: ["wallW", "wallH"] };
const SURFACE_FIELDS = [...DIMS.room, ...DIMS.wall];

/* Fields that begin empty. Opening sizes are standard enough to prefill (below);
   job dimensions never are. */
const EMPTY = [...SURFACE_FIELDS, "skimMm", "firstOffset", "firstRow", ...PRODUCT_FIELDS];
/* A new opening starts at a common size; its position starts empty, and an
   opening with no position still comes off the area — it is just not drawn. */
const NEW_OPENING = {
  door: { kind: "door", wall: "A", x: "", w: "900", h: "2100" },
  window: { kind: "window", wall: "A", x: "", w: "1200", h: "1200", sill: "900" }
};

/* A room or wall's own settings, beside its `job` of typed fields. */
const SETTINGS = { mode: "room", ceiling: false, orientation: "V", layers: "1", fixing: "screw", fullBoards: false, rowStart: "top", trimFirst: false, offcutsPerSurface: false,
  /* Wall start. Stored as `trimFirst`, not the model's `fullStart`: rooms
     saved while Trim first was the default hold `fullStart: false` whether or
     not anyone chose it, and have no `trimFirst`, so they open on Full panel
     like a new room (the user's call, 2026-11-09). Their `fullStart` is never
     read. */
  /* Room walls left out of the job, by letter: none to start. */
  excludedWalls: [],
  /* Rows left out of the job: surface id → { key, lanes }, `key` being the
     layout's `laneKey` they were picked on (see layoutSurface). */
  excluded: {} };
/* Which preset each library has applied: per room (see usePresetLibrary). */
const ACTIVE = Object.values(LIBRARIES).map(lib => lib.activeKey);

const blankJob = () => ({ ...Object.fromEntries(EMPTY.map(name => [name, ""])), openings: [] });
export const newRoom = (id, mode = "room") =>
  ({ id, name: "", ...SETTINGS, mode, job: blankJob(), ...Object.fromEntries(ACTIVE.map(key => [key, null])) });
export const roomFrom = (source, id, mode) => ({
  ...newRoom(id, mode),
  orientation: source.orientation, layers: source.layers, fixing: source.fixing, fullBoards: Boolean(source.fullBoards),
  rowStart: source.rowStart === "bottom" ? "bottom" : "top", trimFirst: Boolean(source.trimFirst),
  offcutsPerSurface: Boolean(source.offcutsPerSurface),
  ...Object.fromEntries(ACTIVE.map(key => [key, source[key] ?? null])),
  job: { ...source.job, ...Object.fromEntries(SURFACE_FIELDS.map(name => [name, ""])), openings: [] }
});

/* An unnamed entry is called by its kind and its place among that kind —
   "Room 2", "Wall 1" — worked out rather than stored, so switching an entry
   between room and wall renames it too. */
export const roomLabel = (room, index, rooms) => room.name.trim() ||
  `${room.mode === "wall" ? "Wall" : "Room"} ${rooms.slice(0, index + 1).filter(r => r.mode === room.mode).length}`;

/* Before the page held a list it kept one room under these keys. A project
   saved then opens as a list of one, and the old keys are dropped from the
   drafts so they are not saved again beside it. */
const LEGACY = [...Object.keys(SETTINGS), "job", ...ACTIVE];
function legacyRoom(drafts) {
  if (!drafts || !LEGACY.some(name => drafts.has(KEY(name)))) return null;
  const room = newRoom(1);
  for (const name of [...Object.keys(SETTINGS), ...ACTIVE]) if (drafts.has(KEY(name))) room[name] = drafts.get(KEY(name));
  if (drafts.has(KEY("job"))) room.job = { ...blankJob(), ...drafts.get(KEY("job")) };
  return room;
}
const validRooms = list => Array.isArray(list) && list.length > 0 && list.every(r => r && r.job);
const presetName = ({ lib, presets }, r) => (presetApplied(lib, presets, r[lib.activeKey], r.job) ? presets[r[lib.activeKey]].name : "");

// ── Pieces of the page ────────────────────────────────────────────────────────

/* The job's rooms and walls. The list shows once there is a second entry;
   until then the card is the name and the ways to add one. */
function RoomsPanel({ rooms, entries, room, roomIndex, onSelect, onRename, onAdd, onDuplicate, onMove, onDelete, deleteArmed, disarmDelete, waste, onWaste, wasteKey, fold }) {
  const name = entries[roomIndex].name;
  return (
    <ControlPanel id="control-gyp-rooms" title="Rooms" className="form-section-card" {...fold("control-gyp-rooms")}>
      <Stack gap={3} className="ctrl-list">
        {rooms.length > 1 && (
          <div className="gyp-room-list" role="group" aria-label="Rooms and walls">
            {entries.map(e => (
              <button key={e.id} type="button" className={"ctrl-dir gyp-room-btn" + (e.id === room.id ? " on" : "")}
                aria-pressed={e.id === room.id} onClick={() => onSelect(e.id)}>
                <span className="gyp-room-name">{e.name}</span>
                <span className="gyp-room-meta">{e.takeOff.ready ? `${e.takeOff.sheets.toBuy} pcs` : "—"}</span>
              </button>
            ))}
          </div>
        )}
        <div className="num-wrap">
          <label htmlFor="input-gyp-room-name" className="num-lbl">Name</label>
          {/* Keyed by the room, like the fields: undo must not put one room's
              old name on another. */}
          <input key={room.id} id="input-gyp-room-name" className="num-input" type="text" autoComplete="off" maxLength={60}
            placeholder={roomLabel({ ...room, name: "" }, roomIndex, rooms)} value={room.name}
            onChange={e => onRename(e.target.value)} />
        </div>
        <div className="gyp-room-actions">
          <button type="button" className="ctrl-dir" onClick={() => onAdd("room")}><Icon name="plus" /> Room</button>
          <button type="button" className="ctrl-dir" onClick={() => onAdd("wall")}><Icon name="plus" /> Wall</button>
          <button type="button" className="ctrl-dir" onClick={onDuplicate} aria-label={`Duplicate ${name}`}>Duplicate</button>
          {/* Disabled at the ends rather than hidden, so the pair keeps its
              place in the row whichever room is on screen. */}
          {rooms.length > 1 && (
            <>
              <button type="button" className="ctrl-dir ctl-icon" onClick={() => onMove(-1)} disabled={roomIndex === 0}
                aria-label={`Move ${name} up`} title="Move up"><Icon name="arrow-up" /></button>
              <button type="button" className="ctrl-dir ctl-icon" onClick={() => onMove(1)} disabled={roomIndex === rooms.length - 1}
                aria-label={`Move ${name} down`} title="Move down"><Icon name="arrow-down" /></button>
            </>
          )}
          {rooms.length > 1 && (
            <button type="button" className={"ctrl-dir ctl-danger" + (deleteArmed ? " is-armed" : "")}
              onClick={onDelete} onBlur={disarmDelete}
              aria-label={deleteArmed ? `Confirm delete ${name}` : `Delete ${name}`}>
              {deleteArmed ? "Delete?" : "Delete"}
            </button>
          )}
        </div>
        {/* The job's, not the room's: one figure added to every room. */}
        <NumInput key={wasteKey} id="input-gyp-waste" label={rooms.length > 1 ? "Waste, all rooms (%)" : "Waste (%)"}
          value={waste} min={0} max={100} onChange={onWaste} />
      </Stack>
    </ControlPanel>
  );
}

/* Doors and windows. Labels (D1, W1…) and each one's status are the model's
   (`readOpenings`), in the list's own order. */
function OpeningsPanel({ openings, read, onWall, onAdd, onUpdate, onRemove, fold }) {
  return (
    <ControlPanel id="control-gyp-openings" title="Openings (mm)" className="form-section-card" {...fold("control-gyp-openings")}>
      <Stack gap={3} className="ctrl-list">
        {openings.map((o, i) => {
          const { label, status } = read[i] || {};
          const field = (key, text) => (
            <div className="gyp-open-field">
              <label className="gyp-open-lbl" htmlFor={`gyp-open-${o.id}-${key}`}>{text}</label>
              <input id={`gyp-open-${o.id}-${key}`} type="text" inputMode="decimal" autoComplete="off"
                className="num-input" value={o[key] ?? ""}
                aria-invalid={status === "misfit" || status === "invalid" ? true : undefined}
                onChange={e => onUpdate(o.id, key, e.target.value)} />
            </div>
          );
          return (
            <div key={o.id} className="gyp-open-row">
              <span className="gyp-open-tag">{label}</span>
              {onWall && (
                <SegGroup inline label={`${label} wall`} value={o.wall} onChange={v => onUpdate(o.id, "wall", v)}
                  options={WALLS.map(w => [w, w])} />
              )}
              <button type="button" className="num-btn ctl-ghost ctl-sm ctl-icon ctl-danger gyp-open-del"
                aria-label={`Remove ${label}`} title={`Remove ${label}`} onClick={() => onRemove(o.id)}>
                <Icon name="close" />
              </button>
              <div className="gyp-open-fields">
                {field("x", "From left")}
                {field("w", "Width")}
                {field("h", "Height")}
                {o.kind === "window" ? field("sill", "Sill") : <div className="gyp-open-field" />}
              </div>
            </div>
          );
        })}
        <Stack direction="row" gap={2}>
          <button type="button" className="ctrl-dir" onClick={() => onAdd("door")}><Icon name="plus" /> Door</button>
          <button type="button" className="ctrl-dir" onClick={() => onAdd("window")}><Icon name="plus" /> Window</button>
        </Stack>
      </Stack>
    </ControlPanel>
  );
}

/* A selected board, as its surface's head shows it: lane, kind, and its size
   across × up the surface, whichever way the lanes run. */
const describePiece = (pick, vertical) => {
  const { seg, rowIndex } = pick;
  const along = Math.round(seg.w), across = Math.round(seg.laneW);
  return `R${rowIndex + 1} · ${seg.type === "full" ? "full board" : "cut"} · ${vertical ? `${across} × ${along}` : `${along} × ${across}`} mm`;
};

/* One surface's drawing. Selecting a board in it names that board in the
   head beside the surface's name; the counts stay on the right. A row label
   leaves its row out of the job, or puts it back (`onRowToggle`). */
function SurfaceDrawing({ surface: s, vertical, onRowToggle }) {
  const [picked, setPicked] = React.useState(null);
  const onSelect = React.useCallback(pick => setPicked(pick ? describePiece(pick, vertical) : null), [vertical]);
  return (
    <Stack gap={2} className="gyp-surface">
      <div className="gyp-surface-head">
        <span className="gyp-surface-name">{s.label}</span>
        <span className="gyp-surface-meta gyp-surface-pick" aria-live="polite">{picked}</span>
        <span className="gyp-surface-meta gyp-surface-count">
          {s.layout.full} full · {s.layout.cut} cut · {s.layout.boards} board{s.layout.boards === 1 ? "" : "s"}{s.count > 1 ? " each" : ""}
        </span>
      </div>
      <LayoutVisualization result={{ ...s.layout, stats: { full: s.layout.full, cut: s.layout.cut } }}
        rowStart={s.layout.meta.rowStart} maxHeight={460} onSelect={onSelect}
        onRowToggle={lane => onRowToggle(s.id, s.layout.laneKey, lane)} />
    </Stack>
  );
}

/* The 2D drawings or the 3D room, of the room on screen. */
function LayoutSection({ takeOff, view3d, setView3d, onRowToggle }) {
  const drawn = takeOff.surfaces.filter(s => s.layout);
  if (!drawn.length) return null;
  return (
    <div className="section unboxed">
      <div className="section-head">
        <span>Layout</span>
        <SegGroup inline label="Layout view" value={view3d ? "3d" : "2d"} onChange={v => setView3d(v === "3d")}
          options={[["2d", "2D"], ["3d", "3D"]]} />
      </div>
      <div className="section-body">
        <Stack className="section-pad" gap={4}>
          {view3d && <GypsumRoom3D room={takeOff.room} surfaces={takeOff.surfaces} />}
          {!view3d && drawn.map(s => <SurfaceDrawing key={s.id} surface={s} vertical={takeOff.orientation === "V"} onRowToggle={onRowToggle} />)}
          {/* The heads count each surface alone; the room shares offcuts, so
              say so when that is why their sum is more than the room's. */}
          {!view3d && !takeOff.sheets.perSurface && takeOff.sheets.separate > takeOff.sheets.layout && (
            <p className="gyp-surface-meta gyp-shared-note">
              {takeOff.surfaces.some(s => s.id === "ceiling") ? "Surfaces" : "Walls"} alone: {takeOff.sheets.separate} boards ·
              shared offcuts save {takeOff.sheets.separate - takeOff.sheets.layout}
            </p>
          )}
        </Stack>
      </div>
    </div>
  );
}

/* The room's figures, every one read from the model. */
function CalculationDetails({ takeOff, room }) {
  const { area, sheets, screws, compound, tape, adhesive } = takeOff;
  const glued = takeOff.fixing === "glue";
  const isRoom = room.mode === "room";
  const fillerRate = compound.rate !== null ? ` (${compound.rate} kg/m)` : "";
  /* No filler rate typed or picked: the joint rows (filler and tape) go. */
  const hasFiller = tape.needed;
  /* A figure still waiting for a field is a dash, as on Concrete. */
  const measured = takeOff.room !== null, ready = takeOff.ready;
  const shown = (known, value) => (known ? value : "—");
  return (
    <div className="section unboxed">
      <div className="section-head"><span>Calculation Details</span></div>
      <div className="section-body">
        <Stack className="section-pad" gap={1}>
          <Row label="Surface area" value={shown(measured, area.gross.toFixed(2))} unit="m²" />
          {area.openings > 0 && <Row label="Openings" value={`−${area.openings.toFixed(2)}`} unit="m²" />}
          {area.excluded > 0 && <Row label="Rows left out" value={`−${area.excluded.toFixed(2)}`} unit="m²" />}
          <Row label="Net area" value={shown(measured, area.net.toFixed(2))} unit="m²" />
          {takeOff.layers > 1 && <Row label="Boarded area (2 layers)" value={shown(measured, area.boarded.toFixed(2))} unit="m²" />}
          <Row label="Sheets from layout" value={shown(ready, sheets.layout)} unit="pcs" />
          <Row label={`With ${sheets.waste}% waste`} value={shown(ready, sheets.exact.toFixed(1))} unit="pcs" />
          {(!glued || screws.area > 0) && <Row label={glued ? "Ceiling screws" : "Screws"} value={shown(ready && screws.rate !== null, screws.count)} unit="pcs" />}
          {adhesive && <Row label="Adhesive" value={shown(ready && adhesive.rate !== null, adhesive.kg.toFixed(1))} unit="kg" />}
          {adhesive?.bagKg && <Row label={`Adhesive bags (${adhesive.bagKg} kg)`} value={shown(ready && adhesive.rate !== null, adhesive.bags)} unit="pcs" />}
          {hasFiller && <>
            <Row label="Joints filled" value={shown(ready, compound.length.toFixed(1))} unit="m" />
            {compound.skim && <>
              <Row label={`Filler for joints${fillerRate}`} value={shown(ready, compound.jointKg.toFixed(1))} unit="kg" />
              <Row label={`Surface skim ${compound.skim.mm} mm (${compound.skim.area.toFixed(2)} m²)`} value={shown(ready, compound.skim.kg.toFixed(1))} unit="kg" />
            </>}
            <Row label={compound.skim ? "Joint filler, total" : `Joint filler${fillerRate}`} value={shown(ready, compound.kg.toFixed(1))} unit="kg" />
            {compound.bagKg && <Row label={`Filler bags (${compound.bagKg} kg)`} value={shown(ready, compound.bags)} unit="pcs" />}
            <Row label="Joint tape" value={shown(ready, tape.total.toFixed(1))} unit="m" />
          </>}

          <div className="pw-formula-wrap pw-formula-wrap--lead">
            <span className="pw-formula-text">
              Sheets are counted from the layout{takeOff.sheets.fullBoards ? ", a full board for every piece, cut or not," : takeOff.sheets.perSurface ? ", offcuts reused on their own wall only," : ", offcuts reused,"} then waste added. Openings reduce screws; a placed one also drops any piece wholly inside it.{hasFiller ? " Joint filler is per metre of joint: every board joint (each layer) plus the corners. A filler given only per 1 mm is counted as 1 mm over a 340 mm strip of joint; a surface skim covers the net area at that thickness." : ""}
            </span>
          </div>
          {hasFiller && (
            <div className="pw-formula-wrap">
              <span className="pw-formula-text">
                Tape covers board joints on the face layer{isRoom ? ", internal corners" : ""}{isRoom && room.ceiling ? " and the ceiling angle" : ""}.
              </span>
            </div>
          )}
          {glued && (
            <div className="pw-formula-wrap">
              <span className="pw-formula-text">
                Glued: boards stuck in dabs straight onto masonry, one layer. Adhesive covers the walls' net area; a ceiling is still screwed. An uneven wall takes more.
              </span>
            </div>
          )}
        </Stack>
      </div>
    </div>
  );
}

/* Every room, added up (buildGypsumProjectTakeOff). */
function ProjectTotals({ project, onPrint }) {
  const bagged = (g, fallback) => ({
    label: `${g.product || fallback}${g.bagKg ? ` (${g.bagKg} kg bags)` : ""}`,
    value: g.bagKg ? g.bags : g.kg.toFixed(1),
    unit: g.bagKg ? "bags" : "kg"
  });
  return (
    <div className="section unboxed">
      <div className="section-head"><span>All Rooms</span></div>
      <div className="section-body">
        <Stack className="section-pad" gap={4}>
        {/* The room's card, for the whole job: one figure across board
            types, each still its own row below. */}
        <SheetsCard ready={project.ready} onPrint={onPrint}
          sheets={project.boards.reduce((t, b) => t + b.toBuy, 0)}
          note={`${project.readyCount} ${project.readyCount === 1 ? "room" : "rooms"}${project.boards.length > 1 ? ` · ${project.boards.length} board types` : ""}`}
          cost={project.cost ? project.cost.total : null}
          costNote={project.cost && project.cost.partial ? "priced boards only" : null}
          printTitle={project.ready ? "Take-off for every room — opens the print dialog" : "Finish a room first"} />
        <Stack gap={1}>
          {project.rooms.map(r => (
            <Row key={r.id} label={r.name} value={r.ready ? r.sheets : "—"} unit={r.ready ? "sheets" : ""} />
          ))}
          <div className="gyp-total-rule" />
          <Row label="Net area" value={project.area.net.toFixed(2)} unit="m²" />
          {project.boards.map(b => (
            <Row key={`${b.product}|${b.width}|${b.length}|${b.price}`} hi
              label={`Board — ${boardLabel(b.product, b.width, b.length)}`} value={b.toBuy} unit="sheets" />
          ))}
          {project.screws.count > 0 && <Row label="Screws" value={project.screws.count} unit="pcs" />}
          {project.adhesive.map(a => <Row key={`a|${a.product}|${a.bagKg}`} {...bagged(a, "Adhesive")} />)}
          {project.filler.map(f => <Row key={`f|${f.product}|${f.bagKg}`} {...bagged(f, "Joint filler")} />)}
          {project.tape.needed && <Row label="Joint tape" value={project.tape.total.toFixed(1)} unit="m" />}
          {project.readyCount < project.count && (
            <p className="pw-formula-text gyp-total-note">
              {project.count - project.readyCount} of {project.count} not finished and left out of the total.
            </p>
          )}
        </Stack>
        </Stack>
      </div>
    </div>
  );
}

/* Sheets to buy, what they cost, and the take-off: the room's headline and
   the same card again for all rooms. */
function SheetsCard({ sheets, note, cost, costNote = null, ready, onPrint, printTitle }) {
  return (
    <div className="result-card result-card--concrete gyp-result">
      <div className="result-card-primary">
        <span className="result-card-title">Sheets Needed</span>
        <span className="result-card-value">
          {ready ? <>{sheets}<span className="result-card-unit">pcs</span></> : "—"}
        </span>
        <span className="result-card-note">{note}</span>
      </div>
      <div className="result-card-split">
        <span className="result-card-title">Sheet Cost</span>
        <span className="result-card-value">
          {cost !== null ? (<><span className="result-card-currency">€</span><span>{eur(cost)}</span></>) : "—"}
        </span>
        {costNote && <span className="result-card-note">{costNote}</span>}
      </div>
      <button type="button" className="ts-btn ctl-ghost result-card-print" onClick={onPrint} disabled={!ready} title={printTitle}>
        <Icon name="print" /> Take-off
      </button>
    </div>
  );
}

/* The room's card. The phone's bottom bar is this one (it is the
   layout-split's second child). */
function ResultCard({ takeOff, onPrint }) {
  const { sheets, ready } = takeOff;
  return (
    <div className="gyp-result-wrap">
      <SheetsCard ready={ready} onPrint={onPrint} sheets={sheets.toBuy}
        note={ready ? `layout: ${sheets.layout} · +${sheets.waste}% waste` : takeOff.missing} cost={ready ? sheets.total : null}
        printTitle={ready ? "Take-off sheet — opens the print dialog, where Save as PDF is" : "Enter the surface and sheet size first"} />
    </div>
  );
}

// ── The page ──────────────────────────────────────────────────────────────────

export function SheetGypsum({ projectName = "" }) {
  /* Every room and wall of the job. Which one is on screen is `currentId`;
     the controls below read and write that entry only. */
  const drafts = React.useContext(SessionDraftContext);
  const [storedRooms, setRooms] = useSessionState(KEY("rooms"), () => [legacyRoom(drafts) || newRoom(1)]);
  React.useEffect(() => { if (drafts) for (const name of LEGACY) drafts.delete(KEY(name)); }, [drafts]);
  const rooms = validRooms(storedRooms) ? storedRooms : [newRoom(1)];
  const [currentId, setCurrentId] = useSessionState(KEY("room"), null);
  const room = rooms.find(r => r.id === currentId) || rooms[0];
  const roomIndex = rooms.indexOf(room);
  /* Waste is the job's, one figure for every room, and starts at none. It was
     a room's own field (prefilled 5) before; a project saved then opens at 0
     too, by the user's choice. A room's old `job.waste` is never read: the
     job's figure overrides it in the take-off. */
  const [waste, setWaste] = useSessionState(KEY("waste"), "0");

  const updateRoom = (id, change) => setRooms(current => {
    const list = validRooms(current) ? current : rooms;
    const next = list.map(r => {
      if (r.id !== id) return r;
      const changed = change(r);
      return Object.keys(changed).every(key => changed[key] === r[key]) ? r : { ...r, ...changed };
    });
    return next.every((r, i) => r === list[i]) ? list : next;
  });
  /* What a button did is one undo step: the whole list, so a deleted room or
     opening comes back, on the room it happened in. */
  const markStep = useDocHistory({
    key: "gypsum",
    snapshot: () => ({ rooms, id: room.id, waste }),
    apply: s => { setRooms(s.rooms); setCurrentId(s.id); setWaste(s.waste); }
  });
  const stepped = (label, set) => value => { markStep(label); set(value); };
  /* One room field as a [value, setter] pair, so the controls below read as
     they did when each was its own piece of state. */
  const roomState = name => [room[name], value =>
    updateRoom(room.id, r => ({ [name]: typeof value === "function" ? value(r[name]) : value }))];

  const [mode, setMode] = roomState("mode");                 // "room" | "wall"
  const [ceiling, setCeiling] = roomState("ceiling");
  const [orientation, setOrientation] = roomState("orientation");
  const [layers, setLayers] = roomState("layers");
  const [fixing, setFixing] = roomState("fixing");          // "screw" | "glue"
  const [fullBoards, setFullBoards] = roomState("fullBoards");
  const [rowStart, setRowStart] = roomState("rowStart");
  const [trimFirst, setTrimFirst] = roomState("trimFirst");
  const [offcutsPerSurface, setOffcutsPerSurface] = roomState("offcutsPerSurface");
  const [excludedWalls, setExcludedWalls] = roomState("excludedWalls");
  const toggleWall = letter => stepped("Wall on or off", setExcludedWalls)(current => {
    const list = Array.isArray(current) ? current : [];
    return list.includes(letter) ? list.filter(w => w !== letter) : [...list, letter].sort();
  });
  const [, setExcluded] = roomState("excluded");
  /* A choice made on another layout of this surface no longer names the
     same rows, so it is dropped rather than carried over. */
  const toggleRow = (surfaceId, key, lane) => stepped("Row on or off", setExcluded)(current => {
    const held = current && current[surfaceId];
    const lanes = held && held.key === key && Array.isArray(held.lanes) ? held.lanes : [];
    const next = lanes.includes(lane) ? lanes.filter(l => l !== lane) : [...lanes, lane].sort((a, b) => a - b);
    return { ...current, [surfaceId]: { key, lanes: next } };
  });
  const glued = fixing === "glue";
  const [view3d, setView3d] = useSessionState(KEY("view3d"), false);
  /* Which control cards are collapsed, by card id: the page's, not a room's,
     so switching rooms keeps the column as it was. Session state, so a
     project (local mode) saves it with everything else. */
  const [closed, setClosed] = useSessionState(KEY("closed"), {});
  const fold = id => ({
    open: !closed?.[id],
    setOpen: open => setClosed(current => ({ ...current, [id]: !open }))
  });

  /* Every typed field in one object, so reset and the model call do not repeat
     the list. A setter per field is derived from it. */
  const [job, setJob] = roomState("job");
  const val = name => job[name];
  /* A field left as it was is not an edit: the same room, so nothing is laid
     out again and a staged sheet stays. */
  const set = name => value => setJob(current => (current[name] === value ? current : { ...current, [name]: value }));

  /* Three preset libraries, each filling its own fields (GypsumPresets.jsx).
     The lists are the project's; the applied preset is the room's. */
  const merge = values => setJob(current => ({ ...current, ...values }));
  const appliedIn = lib => {
    const [active, setActive] = roomState(lib.activeKey);
    return { onApply: values => { markStep("Apply preset"); merge(values); }, active: active ?? null, setActive, values: job };
  };
  const board = usePresetLibrary(LIBRARIES.board, appliedIn(LIBRARIES.board));
  const filler = usePresetLibrary(LIBRARIES.filler, appliedIn(LIBRARIES.filler));
  const adhesive = usePresetLibrary(LIBRARIES.adhesive, appliedIn(LIBRARIES.adhesive));
  const libraries = [board, filler, adhesive];
  const [resetArmed, armReset, disarmReset] = useTimedState(false, 4000);
  const [deleteArmed, armDelete, disarmDelete] = useTimedState(false, 4000);

  /* Reset clears the room on screen, never the others: with a list, wiping
     every room behind one button would be the one irreversible thing here. */
  /* Counted into the fields' keys: a reset must also clear an entry a field
     could not read, which it reported as "" and so never saw change. */
  const [resets, setResets] = React.useState(0);
  const handleReset = () => {
    if (!resetArmed) { armReset(true); return; }
    disarmReset();
    markStep("Reset");
    setResets(n => n + 1);
    updateRoom(room.id, r => ({ ...newRoom(r.id, r.mode), name: r.name }));
    libraries.forEach(lib => lib.dismiss());
    /* Waste is the job's: only the reset of a job of one room is global. */
    if (rooms.length === 1) setWaste("0");
    setView3d(false);
  };

  // ── The list: add, duplicate, delete, switch ───────────────────────────────
  /* A refused preset's message is about the room it was meant for. */
  const showRoom = id => { libraries.forEach(lib => lib.dismiss()); setCurrentId(id); };
  const nextId = () => rooms.reduce((m, r) => Math.max(m, r.id), 0) + 1;
  const insertRoom = (made, at = rooms.length) => {
    markStep("Add room");
    setRooms([...rooms.slice(0, at), made, ...rooms.slice(at)]);
    showRoom(made.id);
  };
  const addRoom = kind => insertRoom(roomFrom(room, nextId(), kind));
  const duplicateRoom = () => insertRoom({ ...JSON.parse(JSON.stringify(room)), id: nextId(),
    name: room.name.trim() ? `${room.name.trim()} copy` : "" }, roomIndex + 1);
  const deleteRoom = () => {
    if (rooms.length < 2) return;
    if (!deleteArmed) { armDelete(true); return; }
    disarmDelete();
    markStep("Delete room");
    const rest = rooms.filter(r => r.id !== room.id);
    setRooms(rest);
    showRoom(rest[Math.min(roomIndex, rest.length - 1)].id);
  };
  /* A swap with the neighbour: the room on screen moves and stays on screen.
     The order is the All Rooms list's and the printed sheet's, and an unnamed
     entry's number is its place, so "Room 2" moved up becomes "Room 1". */
  const moveRoom = delta => {
    const to = roomIndex + delta;
    if (to < 0 || to >= rooms.length) return;
    disarmDelete();
    markStep("Move room");
    const next = [...rooms];
    next[roomIndex] = rooms[to];
    next[to] = room;
    setRooms(next);
  };
  const selectRoom = id => { disarmDelete(); showRoom(id); };

  /* A hand edit of a product field means the values are no longer the
     preset's, so its name stops showing. */
  const productChange = (lib, name) => v => { if (v !== val(name)) lib.edited(); set(name)(v); };

  // ── Derived values: all of it from the model ───────────────────────────────
  /* Every room's take-off, so the list and the project total read the same
     figures as the room's own card. Remembered per room object and preset
     lists: an edit replaces only its own room's object, so typing in one room
     does not lay every other room out again. */
  const cache = React.useRef(new WeakMap());
  const lists = [board.presets, filler.presets, adhesive.presets, waste];
  const takeOffOf = r => {
    const hit = cache.current.get(r);
    if (hit && hit.lists.every((list, i) => list === lists[i])) return hit.takeOff;
    const takeOff = buildGypsumTakeOff({
      ...r.job, waste, mode: r.mode, ceiling: r.ceiling, orientation: r.orientation, layers: r.layers, fixing: r.fixing, fullBoards: r.fullBoards, rowStart: r.rowStart, fullStart: !r.trimFirst, excluded: r.excluded, offcutsPerSurface: r.offcutsPerSurface,
      excludedWalls: r.excludedWalls,
      product: presetName(board, r),
      fillerProduct: presetName(filler, r),
      adhesiveProduct: presetName(adhesive, r)
    });
    cache.current.set(r, { lists, takeOff });
    return takeOff;
  };
  const entries = rooms.map((r, i) => ({ id: r.id, name: roomLabel(r, i, rooms), takeOff: takeOffOf(r) }));
  const takeOff = entries[roomIndex].takeOff;
  const roomName = entries[roomIndex].name;
  const project = rooms.length > 1 ? buildGypsumProjectTakeOff(entries) : null;
  const derivedJoint = jointFillerRate(val("compoundRate"), val("skimRate"));

  /* One document at a time: the room's sheet or the project's. Both are
     portalled to <body>, and print shows every .doc-sheet it finds. Any edit
     drops what was staged, so a sheet never prints figures since changed. */
  const [printing, setPrinting] = React.useState(null);
  React.useEffect(() => {
    if (!printing) return;
    const frame = requestAnimationFrame(() => window.print());
    return () => cancelAnimationFrame(frame);
  }, [printing]);
  React.useEffect(() => { setPrinting(null); }, [storedRooms, room.id, board.presets, filler.presets, adhesive.presets, waste]);

  const hasAnyInput = [...DIMS[mode === "wall" ? "wall" : "room"], ...PRODUCT_FIELDS].some(name => val(name) !== "");
  const req = name => hasAnyInput && val(name) === "";
  const setOpenings = update => setJob(current => ({ ...current, openings: update(current.openings || []) }));

  const num = (name, label, extra = {}) => (
    <NumInput id={`input-gyp-${name}`} label={label} value={val(name) ?? ""} min={0} onChange={set(name)} req={extra.req ?? false} {...extra} />
  );
  /* A product field outside its library's dropdown: it flashes with the
     library when a preset fills it, and a hand edit stops naming the preset. */
  const productNum = (lib, name, label, extra = {}) => (
    <div className={lib.fieldFlash ? "num-input-flash" : ""}>
      <NumInput id={`input-gyp-${name}`} label={label} value={val(name)} min={0} onChange={productChange(lib, name)} {...extra} />
    </div>
  );
  const libraryError = lib => lib.error && !lib.managing && <p role="alert" className="input-error">{lib.error}</p>;

  /* Pattern Layouts' shape: the inputs in the fixed control column, and the
     results, layout views and reference tables across the rest of the width,
     so the 2D and 3D views get the room. Inside the preview, a layout-split
     with one column keeps the result card's mobile bottom bar (the split's
     second child), which the desktop shows first instead. */
  return (
    <>
      <Stack id="data-control" className="data-control" gap={4}>
        <ProjectSection />
        <RoomsPanel rooms={rooms} entries={entries} room={room} roomIndex={roomIndex}
          onSelect={selectRoom} onRename={name => updateRoom(room.id, () => ({ name }))}
          onAdd={addRoom} onDuplicate={duplicateRoom} onMove={moveRoom} onDelete={deleteRoom}
          deleteArmed={deleteArmed} disarmDelete={disarmDelete} waste={waste} onWaste={setWaste} wasteKey={resets} fold={fold} />

        {/* Keyed by the room, so switching remounts the fields: each reads the
            new room's values, and field undo cannot carry one room's typing
            into another. */}
        <React.Fragment key={`${room.id}-${resets}`}>
        <ControlPanel id="control-gyp-surface" title="Surface" className="form-section-card" {...fold("control-gyp-surface")}>
          <Stack gap={3} className="ctrl-list">
            <SegGroup label="What to board" value={mode} onChange={stepped("Room or wall", setMode)}
              options={[["room", "Room"], ["wall", "Single wall"]]} />
            <div className="pw-grid-2col">
              {mode === "room" ? <>
                {num("lenMm", "Length (mm)", { min: 1, req: req("lenMm") })}
                {num("widMm", "Width (mm)", { min: 1, req: req("widMm") })}
              </> : <>
                {num("wallW", "Width (mm)", { min: 1, req: req("wallW") })}
                {num("wallH", "Height (mm)", { min: 1, req: req("wallH") })}
              </>}
            </div>
            {mode === "room" && <>
              <SegGroup label="Ceiling" value={ceiling ? "on" : "off"} onChange={v => stepped("Ceiling", setCeiling)(v === "on")}
                options={[["off", "Walls only"], ["on", "Walls + ceiling"]]} />
              {num("heightMm", "Wall height (mm)", { min: 1, req: req("heightMm") })}
              {/* Each wall on or off, independently: a lit wall is boarded. */}
              <div className="seg-group" role="group" aria-label="Walls to board">
                {WALLS.map(w => {
                  const on = !(excludedWalls || []).includes(w);
                  return (
                    <button key={w} type="button" className={"ctrl-dir" + (on ? " on" : "")} aria-pressed={on}
                      onClick={() => toggleWall(w)}>Wall {w}</button>
                  );
                })}
              </div>
            </>}
          </Stack>
        </ControlPanel>

        <OpeningsPanel openings={job.openings || []} read={takeOff.openings.list} onWall={mode === "room"}
          onAdd={kind => stepped("Add opening", setOpenings)(list => [...list, { ...NEW_OPENING[kind], id: list.reduce((m, o) => Math.max(m, o.id), 0) + 1 }])}
          onUpdate={(id, key, value) => (key === "wall" ? stepped("Opening's wall", setOpenings) : setOpenings)(list => list.map(o => (o.id === id ? { ...o, [key]: value } : o)))}
          onRemove={id => stepped("Remove opening", setOpenings)(list => list.filter(o => o.id !== id))} fold={fold} />

        <ControlPanel id="control-gyp-board" title="Board" className="form-section-card" {...fold("control-gyp-board")}
          headerDetail={presetHeader(board)}>
          <Stack gap={3} className="ctrl-list">
            <PresetField library={board} field="sheetW" id="input-gyp-sheetW" label="Sheet width (mm)" labelIcon="arrow-h"
              value={val("sheetW")} min={100} onChange={productChange(board, "sheetW")} req={req("sheetW")} />
            <PresetField library={board} field="sheetL" id="input-gyp-sheetL" label="Sheet length (mm)" labelIcon="arrow-v"
              value={val("sheetL")} min={100} onChange={productChange(board, "sheetL")} req={req("sheetL")} />
            <SegGroup label="Fixing direction" value={orientation} onChange={stepped("Fixing direction", setOrientation)}
              options={[["V", "Vertical"], ["H", "Horizontal"]]} />
            {/* Which side lane 1 starts from, as on Pattern Layouts. */}
            <SegGroup label={orientation === "V" ? "Column order" : "Row order"} value={rowStart === "bottom" ? "bottom" : "top"}
              onChange={stepped("Row order", setRowStart)}
              options={orientation === "V"
                ? [["top", "R1 left"], ["bottom", "R1 right"]]
                : [["top", "R1 top"], ["bottom", "R1 bottom"]]} />
            {/* Where a lane's short end is made up: the first board, or the
                last whole one so each wall starts on a full panel. Fixed
                horizontally with an offset, the offset is the first piece and
                is never trimmed, so there is nothing left to choose. */}
            {!(orientation === "H" && takeOff.firstOffset) && (
              /* Full panel unless a wall ends short of MIN_END_PIECE and the
                 first board could give it: only then is there a choice, so
                 only then is Trim first offered. A room that chose it keeps
                 the choice for when it applies again. */
              <SegGroup label="Wall start" value={trimFirst && takeOff.trimApplies ? "trim" : "full"}
                onChange={v => stepped("Wall start", setTrimFirst)(v === "trim")}
                disabled={takeOff.trimApplies ? {} : { trim: "No wall ends in a piece under 300 mm for the first board to make up" }}
                options={[["trim", "Trim first"], ["full", "Full panel"]]} />
            )}
            {/* Vertical: a strip at the corner. Horizontal: each row's first piece. */}
            {num("firstOffset", "First panel offset (mm)", { max: 10000 })}
            {/* R1's height, fixed horizontally (vertically the offset is it). */}
            {orientation === "H" && num("firstRow", "First row height (mm)", { max: 10000 })}
            {/* Full boards: every piece, cut or not, is a board bought. */}
            <SegGroup label="Cut pieces" value={fullBoards ? "full" : "reuse"} onChange={v => stepped("Cut pieces", setFullBoards)(v === "full")}
              options={[["reuse", "Reuse offcuts"], ["full", "Full board each"]]} />
            {/* Where offcuts may go: anywhere in the room, or only their own
                wall. Nothing to share with a full board each. */}
            {!fullBoards && mode === "room" && (
              <SegGroup label="Offcuts" value={offcutsPerSurface ? "surface" : "shared"}
                onChange={v => stepped("Offcuts", setOffcutsPerSurface)(v === "surface")}
                options={[["shared", "Shared"], ["surface", ceiling ? "Per surface" : "Per wall"]]} />
            )}
            {/* Glued is one layer on walls; the model enforces it, so the choice
                is not offered rather than offered and ignored. */}
            <SegGroup label="Fixing method" value={fixing} onChange={stepped("Fixing method", setFixing)}
              options={[["screw", "Screwed"], ["glue", "Glued"]]} />
            {!glued && (
              <SegGroup label="Layers" value={layers} onChange={stepped("Layers", setLayers)}
                options={[["1", "1 layer"], ["2", "2 layers"]]} />
            )}
            {/* Glued walls take no screws; a boarded ceiling still does. */}
            {(!glued || (mode === "room" && ceiling)) &&
              productNum(board, "screwRate", glued ? "Ceiling screws (pcs/m²)" : "Screws (pcs/m²)")}
            {productNum(board, "sheetPrice", "Sheet price (€)")}
            <ManagePresetsButton library={board} />
          </Stack>
        </ControlPanel>
        {libraryError(board)}

        {glued && <>
          <ControlPanel id="control-gyp-adhesive" title="Adhesive" className="form-section-card" {...fold("control-gyp-adhesive")}
            headerDetail={presetHeader(adhesive)}>
            <Stack gap={3} className="ctrl-list">
              <PresetField library={adhesive} field="adhesiveRate" id="input-gyp-adhesiveRate" label="Adhesive (kg/m²)"
                value={val("adhesiveRate")} onChange={productChange(adhesive, "adhesiveRate")} />
              {productNum(adhesive, "adhesiveBagKg", "Adhesive bag (kg)", { min: 0.1 })}
              <ManagePresetsButton library={adhesive} />
            </Stack>
          </ControlPanel>
          {libraryError(adhesive)}
        </>}

        <ControlPanel id="control-gyp-filler" title="Joint Filler" className="form-section-card" {...fold("control-gyp-filler")}
          headerDetail={presetHeader(filler)}>
          <Stack gap={3} className="ctrl-list">
            <PresetField library={filler} field="compoundRate" id="input-gyp-compoundRate" label="Joint filler (kg/m of joint)"
              value={val("compoundRate")} onChange={productChange(filler, "compoundRate")} />
            <div className="pw-grid-2col">
              {productNum(filler, "skimRate", "Per 1 mm (kg/m²)")}
              {productNum(filler, "bagKg", "Filler bag (kg)", { min: 0.1 })}
            </div>
            {/* Worked out, not typed: said once, under the field it stands in for. */}
            {derivedJoint.derived && (
              <p className="gyp-derived" role="status">
                ≈ {derivedJoint.rate} kg per m of joint, from {val("skimRate")} kg/m² per 1 mm
              </p>
            )}
            {num("skimMm", "Surface skim (mm)", { max: 10 })}
            <ManagePresetsButton library={filler} />
          </Stack>
        </ControlPanel>
        {libraryError(filler)}
        </React.Fragment>

        <div className="form-action">
          <button onClick={handleReset} onBlur={disarmReset}
            className={"ts-btn ctl-ghost ctl-danger" + (resetArmed ? " is-armed" : "")}
            aria-label={rooms.length > 1
              ? (resetArmed ? `Confirm reset — clears every field of ${roomName}` : `Reset ${roomName} — clears its fields, asks first`)
              : (resetArmed ? "Confirm global reset — clears every field" : "Global reset — clears every field, asks first")}>
            <Icon name="refresh-cw" /> {resetArmed ? "Confirm reset?" : rooms.length > 1 ? `Reset ${mode === "wall" ? "Wall" : "Room"}` : "Global Reset"}
          </button>
        </div>
      </Stack>

      <div id="data-preview" className="data-preview gyp-preview" role="region" aria-label="Gypsum results">
        <div className="layout-split gyp-split">
          <Stack gap={5}>
            {!takeOff.ready && hasAnyInput && <p role="status" className="input-error">{takeOff.issue}</p>}
            {takeOff.warning && <p role="status" className="input-error">{takeOff.warning}</p>}
            <LayoutSection takeOff={takeOff} view3d={view3d} setView3d={setView3d} onRowToggle={toggleRow} />
            <CalculationDetails takeOff={takeOff} room={room} />
            {project && <ProjectTotals project={project} onPrint={() => setPrinting({ project, entries })} />}
          </Stack>
          <ResultCard takeOff={takeOff} onPrint={() => setPrinting({ takeOff })} />
        </div>
      </div>
      {libraries.map(lib => <PresetManager key={lib.lib.id} library={lib} />)}
      <GypsumTakeOffSheet takeOff={printing?.takeOff || null} title={rooms.length > 1 ? roomName : ""} projectName={projectName} />
      <GypsumProjectSheet project={printing?.project || null} entries={printing?.entries || null} projectName={projectName} />
    </>
  );
}
