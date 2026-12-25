import { NumInput, RangeSlider, Stack } from "./shared.jsx";

// ── Layout controls & registry ────────────────────────────────────────────────

function S4Controls({ sh, setField }) {
  return (
    <Stack gap={3}>
      <NumInput id="input-s4long" label="Long piece (mm)" value={sh.s4Long} onChange={setField("s4Long")} />
    </Stack>
  );
}

function S2Controls({ sh, setField }) {
  return (
    <Stack direction="row" gap={2} className="ctrl-lbl">
      <span className="ctrl-sublbl">Offset (&times;PL)</span>
      <RangeSlider 
        id="input-offset" label="Pattern offset"
        min={0.1} 
        max={0.9} 
        step={0.05} 
        value={sh.offset}
        onChange={e => setField("offset")(+e.target.value)}
      />
      <span className="ctrl-range-val">{fmt.decimals(sh.offset, 2)}</span>
    </Stack>
  );
}

// Titles come from SYSTEMS — edit them in config.js only
export const LAYOUT_REGISTRY = ["s1", "s2", "s3", "s4"].map(id => {
  const sys = SYSTEMS.find(s => `s${s.id}` === id);
  return {
    id,
    title:          sys.title,
    compute:        { s1: computeS1, s2: computeS2, s3: computeS3, s4: computeS4 }[id],
    renderControls: { s2: S2Controls, s4: S4Controls }[id] || null,
    summaryGroupTitles: ["Material", "Placement"]
  };
});
