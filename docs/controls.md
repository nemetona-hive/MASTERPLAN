# Controls and buttons

*Part of the [MASTERPLAN developer guide](../MASTERPLAN_DEVELOPER_GUIDE.md).*

## Controls and buttons

Every interactive control composes from one shared set of tokens. **Do not
write a new hover or active recipe** — reach for these.

**Four tiers, picked by what the control *does*, never by which page it is on:**

| Tier | Looks like | For |
|---|---|---|
| Raised | `--ctl-raised-bg` fill + `--ctl-raised` shadow | it does something — add, apply, confirm. Push it. |
| Ghost | transparent, inset ring only | secondary next to a raised one, or a selector at rest |
| Solid active | `--btn-active-bg` plate + `--btn-active-fg` label + `--ctl-active` | a selector that is on |
| Pressed | 1px nudge + `--ctl-pressed` | while held |

Getting the tier wrong is the failure worth guarding against: the same action
looking like two different kinds of control on two pages. **Match the tier to
the role, then check the same role elsewhere renders identically.**

`npm run audit:ui` enforces four of these mechanically, and they find what a
review cannot: `control-border` (an edge drawn as a `border` rather than an
inset ring, so a tier swap shifts layout), `control-size` (a height written by
hand instead of taken off the scale), `control-icon-height` (`.ctl-icon`
composed with no height source, which gives a 32px-wide box as tall as its
glyph) and `control-no-height` (a tiered control that states no height at all —
the opposite shape, and the one thing every other check reads as clean).

They find a control by asking the **markup**, not the name: anything rendered as
a `<button>` counts, whatever it is called. Names are used as well, never
instead, because a class can be styled here and only ever rendered through a
variable.

| Control | Tier | Step |
|---|---|---|
| `.ts-btn`, `.num-btn`, `.ts-copy`, `.viz-expand-btn` | raised | md |
| `.ctl-ghost` (composable), `.ctrl-dir`, `.pill-btn`, `.mp-modal-close` | ghost | lg / md |
| `.ctrl-dir.on`, `.pill-btn.on`, `.ctl-ghost.on` | solid active | — |
| `.nav-*` | the rail, `--nav-ctl-h` | 40px, off the data-view scale — see below |

**The rail is off the data-view scale, not off every scale.** `--nav-ctl-h` is
its own step and `.nav-btn` reads it. That is worth stating because the token
existed for a long time read by nothing, so the rail rendered at 33px — padding
plus line-height — while the token and this table both said 40, and no check
could see the disagreement. `npm run layout` now asserts every `.nav-btn`
against `--nav-ctl-h`, which is the only place the token, the rendering and the
guide meet.

Two deliberate departures from that step, both in `80-mobile.css`:

| Where | Height | Why |
|---|---|---|
| below 768px | `--ctl-h-touch` (44px) | the finger floor wins over the rail's own step |
| below 360px | `--nav-ctl-h` (40px) | back down to the step — the list is what has to fit |
| landscape phone | `36px` | below the step, and the only place that is true: about 64vh of nav for four rows of two. Written as a literal rather than borrowed from `--ctl-h-lg`, because the data-view scale has no authority over the rail and reading one here would imply it does |

Compose `.ctl-ghost`, `.ctl-danger` (destructive hover), `.ctl-sm` and
`.ctl-icon` in the markup rather than writing a bespoke recipe — Timesheet's
remove is `num-btn ctl-ghost ctl-sm ctl-icon ctl-danger` and owns no CSS of its
own. `.seg-group` is neither tier: it is a recessed track, and its segments
carry no ring because the track supplies the edge. It fills its row; add
`.seg-group--inline` for a small switch beside something else (a section
title, a Reset button), which sizes the track to its segments.

**A control picks a step off the scale; it does not invent a height — and not
stating one is the same mistake**, because the box then comes out as padding
plus line-height, near a step without being on it.

| Step | Token | For |
|---|---|---|
| sm | `--ctl-h-sm` (24px) | an action **on** a data row |
| md | `--ctl-h-md` (32px) | the default; `.ts-btn`/`.num-btn` already are |
| lg | `--ctl-h-lg` (36px) | page-level and segmented controls |
| touch | `--ctl-h-touch` (44px) | **not a visual step** — the floor a finger needs (WCAG 2.5.5), applied as a `min-height` inside the mobile queries so a control grows to meet it without leaving the step it is on |

Fields are the exception to the touch floor. `.num-input`, `input[type="text"]`
and the `.num-btn` beside them sit at **md (32px) on desktop and lg (36px) on
phones**, everywhere including the form-section cards (`--form-control-h`).
At 44px every form read as a stack of tall slabs; 36px still clears the 24px
target of WCAG 2.5.8. Buttons that are not part of a field keep the floor.

`.ctl-icon` squares a control off its own height, so there has to be one:
compose it with a base that carries a height or with `.ctl-sm`. With only a
tier class the width falls back to 32px and the height to the glyph — a 32×19
pill, not a square.

**A disabled `.ctrl-dir` is dimmed with `opacity` and takes no hover or
press** (`40-control.css`) — the one place opacity dims a control, for the
reason `docs/theme.md` gives under the header pair. It is for an option that
exists but cannot apply right now: a list's move arrows at its ends, a
`SegGroup` option given a reason in `disabled` (Gypsum's Trim first). Disable
rather than hide when hiding would shift the controls beside it.

`.ctrl-dir`'s `flex: 1` assumes a row (`.seg-group`, or a `Stack
direction="row"`) — it lets siblings share the width axis and leaves height
alone. Stood in a plain column `Stack` instead, `flex: 1`'s `flex-basis: 0%`
collapses the *height* axis to content instead, since an auto-sized column
has no spare cross space to grow into: the control comes out a squashed
~17px sliver instead of the standard 36px, its 8px radius reading as a
near-full pill. Add `ctrl-list` to the wrapping `Stack` for a vertical list
of `.ctrl-dir` entries (a `ControlPanel`'s selectable list, a lone button
stacked with inputs) to get the real height back. The rule reaches **direct
children only** (`.ctrl-list > .ctrl-dir`): a segmented `seg-group` nested
in the list is a row again, and stretching each of its segments to 100% once
hid every option but the first on the Gypsum cards.

`.ctrl-dir`/`.ts-btn` icon+label buttons (`<Icon .../> Label`) need a real
`gap` between the two — both classes already carry `gap: var(--sp-2)` for
this. A flex container drops a whitespace-only text run sitting at a
flex-item boundary instead of rendering it, so relying on the JSX space
between the icon and the label collapses it to zero width and runs the icon
into the text.

**Quick presets** are one shared group: `.preset-group` wraps a `.ctrl-sublbl`
and `.ctrl-btns.preset-options` containing `.pill-btn`s. Both gaps take
`--sp-2`; place the group directly beneath the field it changes when one field
owns the options. A selected pill may toggle its value back to empty on a second
click, so its active state must be derived from that field's current value.

**Editable grids** distinguish a field label from a column header. A label above
one rounded input aligns with that control's outer edge; it names the control as
a whole. A column header aligns with the text inset of every cell in its track,
so headers and values share a reading axis. Keep the header and row on the same
grid template with no horizontal row inset. Product/material preset managers
use the shared `.pw-preset-grid--product` or `--dimensions` track contract
(Gypsum adds `--gypsum` and `--gyp-filler` on the same contract);
Timesheet follows the same text-origin rule. Ordinary printed tables retain
their common table-cell padding.

Classes live in `65-controls.css`, deliberately after the base controls in
30/40/60 — every one is a single class, so source order is what decides. Tokens
live in `:root` in `00-base.css`; four are per-theme in `themes.js`
(`--btn-active-bg`, `--btn-active-fg`, `--edge-hi`, `--shadow-rgb`) because the
active fill flips in kind between light and dark. **A new theme must state all
four**, and `theme:check` gates the label on the plate at 4.5:1.


Numeric controls associate real labels with input IDs; icon-only actions need
accessible names and decorative icons are hidden from assistive technology.
Fields with both a preset selector and an Apply action use `NumInput`'s
labeled-action variant in Pattern Layouts, Axial Alignment and Concrete. The
preset selector composes `ctl-ghost`, while Apply keeps the raised `num-btn`
tier. Their text is part of the button, not a separate hint that can drift from
the action.
Disclosure headers are native buttons with `aria-expanded` and `aria-controls`.
They draw no ring and no hover wash, as MONEYFLOW's heads do: a folding
heading is not a thing to push. Only the +/− chip answers hover
(`.panel-head:hover .sys-head-toggle`); focus is `button:focus-visible`.
Print actions sit beside disclosure buttons, never inside them. Input-level
keyboard handling runs before App's bubbling Enter-to-commit listener so an open
preset list can consume Enter without an early blur.
