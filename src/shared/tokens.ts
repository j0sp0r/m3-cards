// Central design-token scale for every M3 card. const.ts's per-card constants
// (e.g. BATTERY_ROW_HEIGHT, COST_CHIP_RADIUS) derive their values from here,
// so the numbers behind "a row is 52px tall" or "a chip has 15px radius"
// live in exactly one place. Card files keep importing the per-card names
// from const.ts as before — this file is the single source of truth behind
// those names, not a replacement import surface.
//
// Where cards genuinely need a different number (e.g. the climate card's
// larger 32px hero radius, or the battery card's taller two-line row), that
// deviation is intentional and documented at the const.ts call site, not
// silently forced onto this scale.

// ---- Radius scale --------------------------------------------------------
// The M3 shape scale. Every corner in the cards sits on one of these steps;
// a radius of half its element's height (a pill, a circle) is the scale's
// `full` step and keeps the exact half so press morphs start from it.
export const SHAPE = [0, 4, 8, 12, 16, 20, 28, 32, 48] as const;

export const RADIUS = {
  // Default outer card radius. Every card uses this except the two climate
  // cards, which use `cardHero`/`cardMini` for their larger hero shape.
  card: 28,
  cardHero: 32,
  // Squircle icon-swatch radius, keyed by the icon box size it's paired
  // with. Converges on a ~0.365 radius-to-box ratio across every card that
  // was built with a squircle icon.
  squircle56: 20, // hero header icon (56px box) — weather/media
  squircle44: 16, // header icon-swatch (44px box)
  squircle52: 20, // "hero" main icon (52px box) — cost/summary
  squircle32: 12, // list-row icon (32px box) — top-consumers/battery
  squircle30: 12, // list-row icon (30px box) — power-list/cost-tariff
  squircle28: 12, // metric-chip icon (28px box) — power-summary
  // List-row corner radius (resting / pressed-morph target).
  row: 16,
  rowActive: 12,
  // Chip / pill radius, used by every small icon+text badge.
  chip: 16,
  // The inner corners of a connected control — the joints between its
  // parts. Its outer ends stay fully round (half its height); the joints are
  // squared off to this, so the parts read as one shape rather than as
  // separate buttons. The climate card's `expressive` setpoint is the first.
  segmentInner: 8,
} as const;

// ---- Unavailable --------------------------------------------------------
// One look for "the entity cannot be read": the card's controls (or the whole
// card, where nothing in it works) at this opacity, and the status word from
// the `unavailable` key. Most cards already used 0.4; 0.3 and 0.35 move to it.
export const UNAVAILABLE_OPACITY = 0.4;

// ---- Height scale ---------------------------------------------------------
export const HEIGHT = {
  // Single-line list row (power-list, top-consumers, cost tariff row).
  rowStandard: 52,
  // Two-line list row with a name + progress bar (battery card).
  rowTall: 56,
  // Compact/idle row shown inside an expanded "N more" section.
  rowCompact: 38,
  // Expand/collapse toggle button ("N weitere anzeigen").
  toggle: 44,
  // A connected control (see RADIUS.segmentInner). Below a standard row,
  // above a compact one: it holds a 22px setpoint numeral with a caption.
  segmented: 42,
  // A status or count chip: a pill that says something, at rest in a header
  // or a row (updates, occupancy, cost, the appliance-style pills).
  chip: 30,
  // A chip you press to pick or run something (chip buttons, scenes, the
  // multi-graph series, the waste pickups). Taller than a status chip so the
  // two roles read apart; the 48px target comes from its padding.
  chipAction: 36,
  // The compact layouts (#176), one size each across the cards that have
  // them: a pill is a 36px icon in 6px of padding and the card's 1px border;
  // a row holds a 44px icon beside a name and a status line in the card's
  // 12px padding.
  compactPill: 50,
  compactRow: 70,
} as const;

// ---- Spacing ---------------------------------------------------------------
export const SPACING = {
  rowGap: 6,
  // The seam between the parts of a connected control. Narrower than rowGap
  // on purpose: wide enough to show where one press target ends, narrow
  // enough that the parts still read as one control.
  segmentGap: 4,
} as const;

// ---- Motion -----------------------------------------------------------------
// Easing itself lives in shared/animation.ts (STANDARD_EASING) since it's
// consumed as a CSS value, not a plain number; durations are grouped here.
export const DURATION_MS = {
  // FLIP reorder animation shared by every sortable list card.
  flip: 300,
  // Digit-roll / counter animations (deliberately snappier).
  roll: 350,
} as const;

// ---- Accent tints ------------------------------------------------------------
// How much of an accent colour a tinted surface carries (tintOn / tintInk and
// the *_TINT numbers in const.ts). Six steps instead of the two dozen
// percentages the cards had grown; anything above 30 % is a fill or a line,
// not a tint, and keeps its own value.
export const TINT = {
  // Barely there: a resting row or a track behind a value.
  faint: 5,
  // A quiet control or a secondary chip.
  subtle: 8,
  // Chips and tiles at rest.
  low: 12,
  // Icon wells and active chips.
  medium: 16,
  // The accent container: an icon or pill that carries the state.
  container: 20,
  // A strong, selected or pressed accent.
  strong: 28,
} as const;

// ---- Typography ---------------------------------------------------------------
// The header and row sizes are what every card already uses. The hero values
// follow M3's display scale: display-small 36 for a card's big number,
// display-medium 45 for the hero cards and the big single-value cards,
// display-large 57 for the detail sheet, aquarium and vehicle. Hero numbers
// also take letter-spacing -0.02em and tabular figures. Nothing is smaller
// than label-small, 11px (typography.test.ts).
export const FONT = {
  heroValue: 36,
  heroValueLarge: 45,
  heroValueXL: 57,
  minSize: 11,
  headerName: { size: 15, weight: 700 },
  headerSubtitle: { size: 12, weight: 400, opacity: 0.65 },
  rowName: { size: 13, weight: 500 },
  rowValue: { size: 14, weight: 600 },
  // Chips and pills: one weight for the role (it was 500, 600 or 700).
  chip: { weight: 600 },
  // Hero numbers and titles keep 700; nothing else is bold.
  emphasis: { weight: 700 },
} as const;

// ---- Color palette ----------------------------------------------------------
// Canonical hex values for the M3 mode/domain palette. THEME_COLOR_TOKENS
// (const.ts) covers free-form HA color names for user overrides; this is the
// project's own default palette used when a card falls back to its built-in
// accent rather than a user override.
export const PALETTE = {
  off: "#888780",
  heat: "#e57368",
  cool: "#6ba7dc",
  dryAuto: "#5dcaa5",
  fan: "#b8c4c9",
  solar: "#f0a24a",
  grid: "#8f79e0",
  home: "#85b7eb",
  ok: "#81c784",
  light: "#f0c46e",
  media: "#a58fe8",
  cover: "#9fd6bf",
} as const;
