import { React } from "../react-globals.js";
import { ControlPanel, Stack } from "../shared.jsx";
import { useSessionState } from "../utils/session-state.js";
import { GuiderToruPolv70 } from "./guider/ToruPolv70.jsx";
import { ProjectSection } from "./ProjectMenu.jsx";

/* A wiring guide: the page head, the diagram in a "Skeem" card, and the
   numbered connections in an "Ühendused" card. The two switch guides share
   it, and its card head is the one the pipe calculator uses (.guider-card-head).
   A connection's `wire` picks its dot's colour, the same one the diagram and
   its legend draw that wire in. */
function WiringGuide({ title, desc, connections, viewBox, name, children }) {
  return (
    <Stack gap={4}>
      <div className="preview-head">
        <div className="preview-head-main">
          <h2 className="preview-title">{title}</h2>
          <p className="preview-desc">{desc}</p>
        </div>
      </div>

      <div className="sys-block">
        <div className="guider-card-head">Skeem</div>
        <div className="guider-wire-body">
          <svg viewBox={viewBox} width="100%" aria-label={name} role="img" className="guider-wire-svg">{children}</svg>
        </div>
      </div>

      <div className="sys-block">
        <div className="guider-card-head">Ühendused</div>
        <ol className="guider-conn-list">
          {connections.map(row => (
            <li key={row.n} className="guider-conn-row">
              <span className="guider-conn-num">{row.n}</span>
              <span className={`guider-conn-dot guider-conn-dot--${row.wire}`} aria-hidden="true" />
              <span className="guider-conn-text">{row.text}</span>
            </li>
          ))}
        </ol>
      </div>
    </Stack>
  );
}

/* The parts both diagrams are drawn from. A wire's name picks its colour, the
   one its dot has in the list (.guider-conn-dot--*). A switch's lever is drawn
   floating, touching no output, so a drawing claims no switch position. */
const WIRE = { phase: "var(--viz-carry)", neutral: "var(--accent)", traveller: "var(--sys-s3)" };

const Wire = ({ wire, at: [x1, y1, x2, y2] }) =>
  <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={WIRE[wire]} strokeWidth="2" />;
const Supply = ({ at: [cx, cy], r }) => <circle cx={cx} cy={cy} r={r} fill="var(--text)" />;
const Contact = ({ at: [cx, cy] }) =>
  <circle cx={cx} cy={cy} r="4.5" fill="none" stroke="var(--text)" strokeWidth="2" />;
const Words = ({ at: [x, y], as, children }) =>
  <text x={x} y={y} textAnchor={as === "label" || as === "legend" ? undefined : "middle"} className={`guider-wire-${as}`}>{children}</text>;

function Switch({ at: [x, y], name, contacts, lever: [x1, y1, x2, y2] }) {
  return (
    <>
      <rect x={x} y={y} width="140" height="100" rx="5" fill="none"
        stroke="var(--text-subtle)" strokeWidth="1.2" strokeDasharray="6 3" />
      {contacts.map(at => <Contact key={at} at={at} />)}
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--text)" strokeWidth="2" strokeLinecap="round" />
      <Words as="caption" at={[x + 70, y + 117]}>{name}</Words>
    </>
  );
}

function Lamp({ at: [x, y], r, arm, nameY }) {
  return (
    <>
      <circle cx={x} cy={y} r={r} fill="none" stroke="var(--text-muted)" strokeWidth="2.2" />
      {[-arm, arm].map(a => (
        <line key={a} x1={x + a} y1={y - arm} x2={x - a} y2={y + arm}
          stroke="var(--text-muted)" strokeWidth="1.8" strokeLinecap="round" />
      ))}
      <Words as="name" at={[x, nameY]}>Valgusti</Words>
    </>
  );
}

const Legend = ({ at: [x, y], length, rows }) => rows.map(([wire, text], i) => (
  <React.Fragment key={wire}>
    <line x1={x} y1={y + 17 * i} x2={x + length} y2={y + 17 * i}
      stroke={WIRE[wire]} strokeWidth="2.2" strokeLinecap="round" />
    <Words as="legend" at={[x + length + 7, y + 17 * i + 4]}>{text}</Words>
  </React.Fragment>
));

const LIHTLULITI_CONNECTIONS = [
  { n: "1", wire: "phase", text: "Toite faas (L) → lüliti sisend" },
  { n: "2", wire: "phase", text: "Lüliti väljund → valgusti" },
  { n: "3", wire: "neutral", text: "Valgusti null → toite null (N)" }
];

function GuiderLihtluliti() {
  return (
    <WiringGuide title="Lihtlüliti" desc="Valgusti ja lüliti skeem — 1-juhtmeline lülitus" connections={LIHTLULITI_CONNECTIONS}
      viewBox="0 0 560 330" name="Valgusti ja lüliti skeem">
      <Wire wire="phase" at={[110, 170, 175, 170]} />
      <Wire wire="phase" at={[275, 170, 275, 80]} />
      <Wire wire="phase" at={[275, 80, 346, 80]} />
      <Wire wire="neutral" at={[110, 260, 460, 260]} />
      <Wire wire="neutral" at={[460, 260, 460, 80]} />
      <Wire wire="neutral" at={[414, 80, 460, 80]} />
      <Supply at={[110, 170]} r="4.5" />
      <Supply at={[110, 260]} r="4.5" />
      <Words as="label" at={[14, 170]}>Toide L</Words>
      <Words as="label" at={[14, 260]}>Toide N</Words>
      <Switch at={[155, 120]} name="Lüliti" contacts={[[175, 170], [275, 170]]} lever={[175, 170, 220, 154]} />
      <Lamp at={[380, 80]} r={34} arm={24} nameY={30} />
      <Legend at={[155, 292]} length={30} rows={[["phase", "faas (L)"], ["neutral", "null (N)"]]} />
    </WiringGuide>
  );
}

const VEKSELLULITI_CONNECTIONS = [
  { n: "1", wire: "phase", text: "Toite faas (L) → Lüliti 1" },
  { n: "2", wire: "traveller", text: "Lüliti 1 väljund 1 ↔ Lüliti 2 sisend 1" },
  { n: "3", wire: "traveller", text: "Lüliti 1 väljund 2 ↔ Lüliti 2 sisend 2" },
  { n: "4", wire: "phase", text: "Lüliti 2 ühisklemmilt → valgusti" },
  { n: "5", wire: "neutral", text: "Toite null (N) → valgusti nullklemmile" }
];

function GuiderVeksellulit() {
  return (
    <WiringGuide title="Veksellüliti" desc="Valgusti ja kahe lülitiga skeem — 3-juhtmeline veksel" connections={VEKSELLULITI_CONNECTIONS}
      viewBox="0 0 660 320" name="Veksellüliti skeem">
      <Wire wire="phase" at={[75, 290, 75, 205]} />
      <Supply at={[75, 290]} r="4" />
      <Words as="label" at={[61, 308]}>L</Words>
      <Wire wire="neutral" at={[220, 290, 220, 92]} />
      <Supply at={[220, 290]} r="4" />
      <Words as="label" at={[206, 308]}>N</Words>
      <Lamp at={[220, 60]} r={32} arm={23} nameY={16} />
      <Wire wire="phase" at={[585, 205, 620, 205]} />
      <Wire wire="phase" at={[620, 205, 620, 60]} />
      <Wire wire="phase" at={[252, 60, 620, 60]} />
      {/* Both in the traveller colour, whichever one the levers point at. */}
      <Wire wire="traveller" at={[185, 175, 475, 175]} />
      <Wire wire="traveller" at={[185, 235, 475, 235]} />
      <Switch at={[60, 155]} name="Lüliti 1" contacts={[[75, 205], [185, 175], [185, 235]]} lever={[75, 205, 138, 182]} />
      <Switch at={[460, 155]} name="Lüliti 2" contacts={[[475, 175], [475, 235], [585, 205]]} lever={[585, 205, 522, 228]} />
      <Legend at={[240, 272]} length={25}
        rows={[["phase", "faas (L)"], ["neutral", "null (N)"], ["traveller", "veksel (kommuteeriv juhe)"]]} />
    </WiringGuide>
  );
}

/* The guides, by category. Each entry names the view it opens, so the list
   and what it opens cannot fall out of step. */
const CATEGORIES = [
  {
    id: "electrism",
    panelId: "control-guider-list",
    label: "Electrism",
    entries: [
      { id: "lihtluliti", label: "Lihtlüliti", View: GuiderLihtluliti },
      { id: "veksellulit", label: "Veksellüliti", View: GuiderVeksellulit }
    ]
  },
  {
    id: "ruukki",
    panelId: "control-guider-ruukki",
    label: "Ruukki",
    entries: [
      { id: "vihmaveesusteemid", label: "Vihmaveesüsteemid", View: GuiderToruPolv70 }
    ]
  }
];
const ENTRIES = CATEGORIES.flatMap(c => c.entries);

export function SheetGuider() {
  const [openPanels, setOpenPanels] = React.useState({ electrism: true, ruukki: true });
  /* Kept with the page's other values, so coming back to the page, or opening
     a project, shows the guide its values belong to rather than an empty
     page with them hidden behind an entry. */
  const [selectedId, setSelectedId] = useSessionState("Guider.page:selected", null);
  const selected = ENTRIES.find(e => e.id === selectedId) || null;

  return (
    <>
      <div id="data-control" className="data-control">
        <ProjectSection />
        {CATEGORIES.map(cat => (
          <ControlPanel key={cat.id} id={cat.panelId} title={cat.label}
            open={openPanels[cat.id]} setOpen={open => setOpenPanels(prev => ({ ...prev, [cat.id]: open }))}>
            <Stack gap={1} className="ctrl-list">
              {cat.entries.map(entry => (
                <button key={entry.id} type="button" className={"ctrl-dir" + (selectedId === entry.id ? " on" : "")}
                  aria-pressed={selectedId === entry.id}
                  onClick={() => setSelectedId(selectedId === entry.id ? null : entry.id)}>
                  {entry.label}
                </button>
              ))}
            </Stack>
          </ControlPanel>
        ))}
      </div>
      <div id="data-preview" className="data-preview">
        <Stack gap={3}>
          {selected ? <selected.View /> : (
            <>
              <div className="preview-head">
                <div className="preview-head-main">
                  <h2 className="preview-title">Guider</h2>
                  <p className="preview-desc">Select an entry to view details</p>
                </div>
              </div>
              <div className="sys-block">
                <Stack className="section-pad" gap={2}>
                  <div className="ctrl-sublbl">No entry selected. Pick one from the panel on the left.</div>
                </Stack>
              </div>
            </>
          )}
        </Stack>
      </div>
    </>
  );
}
