import type { CornerRadiusConfig, HvacMode, WeatherChipType, ClimateOverviewTempThresholds } from "./types";
import { RADIUS, HEIGHT, SPACING, DURATION_MS, PALETTE, TINT, FONT } from "./shared/tokens";
import {
  LEVEL_EDGE_INSET,
  LEVEL_HANDLE_HEIGHT,
  LEVEL_HANDLE_RADIUS,
  LEVEL_HANDLE_WIDTH,
  LEVEL_TRACK_GAP,
  LEVEL_TRACK_HEIGHT,
  LEVEL_TRACK_RADIUS,
} from "./shared/level-slider";

export const CARD_VERSION = "3.0.0-beta.3";

export const DEFAULT_CLIMATE_RADIUS = RADIUS.cardHero;
export const DEFAULT_MINI_RADIUS = RADIUS.card;

// ---- Climate action glow (heating/cooling equipment indicator) ------------
// A squared-off (not superellipse) edge glow around the climate card,
// signalling that the thermostat is actively heating or cooling right now.
// Drawn as three stacked `box-shadow` layers on the card's own rounded-rect
// shape rather than as an SVG silhouette, so it follows whatever radius /
// corners the card is configured with and stays crisp at every size.
export const ACTION_GLOW_COLOR_HEAT = PALETTE.heat;
export const ACTION_GLOW_COLOR_COOL = PALETTE.cool;
// Crisp inset line, soft inward bloom, faint outward halo: three falloffs,
// because a single shadow is either a hard outline or a blur with no edge —
// the line says where the card ends, the bloom and halo say it is lit.
export const ACTION_GLOW_INSET_HALO_BLUR = 14;
export const ACTION_GLOW_INSET_HALO_OPACITY = 0.22;
export const ACTION_GLOW_INSET_BLOOM_BLUR = 4;
export const ACTION_GLOW_INSET_BLOOM_OPACITY = 0.55;
export const ACTION_GLOW_INSET_LINE_OPACITY = 0.9;
// The same frame at a fraction of the strength, for "heat/cool is selected but
// the equipment is not running right now". Many integrations (Homematic's
// eTRV/HEATING via hahomematic, for one) derive hvac_action from the physical
// valve, so they report "idle" for long stretches — through a whole summer, in
// fact — even with the mode set to heat. At full strength the frame would then
// be a lie; hidden entirely it loses the fact that heating is armed at all.
// Low enough to read as "standby" next to the running frame, high enough to
// survive the glass background.
export const ACTION_GLOW_ARMED_OPACITY = 0.3;
export const ACTION_GLOW_OUTER_BLUR = 10;
export const ACTION_GLOW_OUTER_OPACITY = 0.28;
export const ACTION_GLOW_TRANSITION_MS = 600;

// ---- Climate setpoint / hero temperature ---------------------------------
// The `expressive` style works with two ink levels: one dominant current
// temperature in theme ink, and controls that carry the heat/cool colour as a
// thin outline over a faint same-colour wash. Nothing but the equipment frame
// is a solid block of the mode colour, so the frame is what says "running".
// These numbers are that recipe, kept in one place (shared/climate-surface.ts
// reads them) so the setpoint and the mode button cannot drift apart.
//
// The wash percentages feed `tintOn()` rather than a raw
// `color-mix(..., transparent)`: the card sits on whatever theme (and
// wallpaper) the user has, so the mix has to be measured against the real
// surface rather than an assumed dark one.
export const SETPOINT_WASH_PERCENT = 9;
export const MODE_PILL_WASH_PERCENT = 8;
// How much of the mode colour survives in the outline. At full strength a
// 1.5px ring around the setpoint read as the loudest thing on the card, ahead
// of the figure it sits under. Pulled back toward the surface so the ring
// states the mode without announcing it.
export const SETPOINT_LINE_PERCENT = 34;
export const MODE_PILL_LINE_PERCENT = 26;
export const SETPOINT_BORDER_PX = 1;
export const MODE_PILL_BORDER_PX = 1;
// What the wash's ink has to reach. The setpoint oval holds a numeral drawn at
// 22px, so the WCAG floor for large text/graphics applies; the mode pill holds
// a 13px label, where 4.5 applies instead. Correcting both to 3 is what
// `test/contrast-audit.js` caught on the mode button — its labels came back at
// 3.01–3.23 in the light theme, i.e. exactly on a target that was too low.
export const SETPOINT_INK_TARGET = 3;
export const MODE_PILL_INK_TARGET = 4.5;

// The dominant current-temperature figure, as a share of the card's width.
// The card also carries a header, the setpoint control and the mode/preset
// row, so the figure gets about a fifth of the width, clamped so it stays
// legible in a narrow column and never turns into a billboard in a wide one.
export const HERO_TEMP_CQW = 22;
export const HERO_TEMP_MIN_PX = 44;
export const HERO_TEMP_MAX_PX = 76;
// Weight contrast, heavy figure over a light unit: a light numeral reads as a
// weather-widget figure rather than a control, so the hero temperature
// carries the heaviest weight on the card
// (Roboto tops out at 700 statically; the design intent is 800, which the
// static face clamps to 700) with tight tracking, and the unit beside it
// drops to a light weight instead — see HERO_TEMP_UNIT_WEIGHT below.
export const HERO_TEMP_WEIGHT = 800;
export const HERO_TEMP_TRACKING = "-0.05em";
export const HERO_TEMP_LINE_HEIGHT = 0.86;
export const HERO_TEMP_UNIT_WEIGHT = 300;

// The `expressive` setpoint stepper: one connected row (round on the outside,
// tight on the inside) rather than the `tiles` style's two circular buttons
// either side of a floating pill. Both end buttons keep one corner pair fully
// round and square the inner pair off against the value field.
export const EXPRESSIVE_STEPPER_HEIGHT_PX = HEIGHT.segmented;
export const EXPRESSIVE_STEPPER_OUTER_RADIUS_PX = HEIGHT.segmented / 2;
export const EXPRESSIVE_STEPPER_INNER_RADIUS_PX = RADIUS.segmentInner;
/** The expressive setpoint field hugs its value, but never narrower than this. */
export const EXPRESSIVE_SETPOINT_MIN_PX = 96;
export const EXPRESSIVE_STEPPER_GAP_PX = SPACING.segmentGap;

// The mode/preset control row's shape carries state: a tighter radius while
// pressed or while its dropdown is open, easing back to the resting shape on
// release — the Expressive "shape morph" idiom, applied to the button this
// PR already has rather than to a hypothetical always-visible row of pills.
// The suite's press-morph pair and roll duration, like every list row's.
export const EXPRESSIVE_PILL_RADIUS_RESTING_PX = RADIUS.row;
export const EXPRESSIVE_PILL_RADIUS_PRESSED_PX = RADIUS.rowActive;
export const EXPRESSIVE_PILL_MORPH_MS = DURATION_MS.roll;

// Resolves a base radius + optional per-corner overrides into a CSS
// border-radius value ("TL TR BR BL"), enabling Material 3 Expressive-style
// asymmetric shapes.
export function resolveCornerRadius(
  base: number,
  corners?: CornerRadiusConfig,
): string {
  const tl = corners?.top_left ?? base;
  const tr = corners?.top_right ?? base;
  const br = corners?.bottom_right ?? base;
  const bl = corners?.bottom_left ?? base;
  return `${tl}px ${tr}px ${br}px ${bl}px`;
}

export const DEFAULT_MODE_COLORS: Record<HvacMode, string> = {
  off: PALETTE.off,
  heat: PALETTE.heat,
  cool: PALETTE.cool,
  dry: PALETTE.dryAuto,
  auto: PALETTE.dryAuto,
  fan_only: PALETTE.fan,
  heat_cool: "#e5a768",
};

export const MODE_ICONS: Record<HvacMode, string> = {
  off: "mdi:power",
  heat: "mdi:fire",
  cool: "mdi:snowflake",
  dry: "mdi:water-percent",
  fan_only: "mdi:fan",
  auto: "mdi:refresh-auto",
  heat_cool: "mdi:sun-snowflake-variant",
};

export const PRESET_ICONS: Record<string, string> = {
  eco: "mdi:leaf",
  sleep: "mdi:sleep",
  boost: "mdi:rocket-launch",
  away: "mdi:bag-suitcase-outline",
  home: "mdi:home",
  comfort: "mdi:sofa",
  activity: "mdi:run",
  none: "mdi:tune-variant",
};

export const PRESET_ICON_FALLBACK = "mdi:tune-variant";

/**
 * Icons for the fan modes Home Assistant names in its climate integration
 * (`FAN_*` in `homeassistant.components.climate.const`), plus the common
 * spellings integrations add. A mode not in here — "turbo", "level 4", "3" —
 * is shown by its name instead, since a guessed icon would claim a strength
 * the card cannot know.
 */
export const FAN_MODE_ICONS: Record<string, string> = {
  auto: "mdi:fan-auto",
  off: "mdi:fan-off",
  on: "mdi:fan",
  low: "mdi:fan-speed-1",
  medium: "mdi:fan-speed-2",
  middle: "mdi:fan-speed-2",
  mid: "mdi:fan-speed-2",
  high: "mdi:fan-speed-3",
  quiet: "mdi:fan-chevron-down",
  silent: "mdi:fan-chevron-down",
  focus: "mdi:target",
  diffuse: "mdi:weather-windy",
};

export const FAN_MODE_ICON_FALLBACK = "mdi:fan";

/** `ClimateEntityFeature.FAN_MODE` */
export const CLIMATE_FEATURE_FAN_MODE = 8;

export const WINDOW_OPEN_COLOR = PALETTE.home;

export const DEFAULT_BATTERY_THRESHOLD = 20;

export const DEFAULT_TEMP_STEP = 0.5;

// A thermostat in heat/cool holds a band, so the climate card draws two
// stepper rows instead of one. They are separated by the standard row gap
// rather than the card's own 10px, so the pair still reads as one control
// for one target and not as two unrelated rows.
export const CLIMATE_BAND_ROW_GAP = SPACING.rowGap;

// The setpoint reading ("18,0 °C") is one thing to read, so it must never
// break between the number and its unit — which is what it did on a narrow
// card, dropping "°C" onto a second line under the number.
//
// Shrinking the whole card's type would be the wrong fix: the reading only
// runs out of room on a narrow card, and the number should stay as large as
// it is wherever it fits. So the size follows the width of the box it sits
// in (see `container-type: inline-size` on .stepper-display): capped at the
// size it has always had, floored at something still readable.
//
// The factor comes from the widest reading the card can produce — five
// figures plus a unit, "100,0 °F", which measures about 3.3× its own font
// size in Roboto Bold. 28 leaves a little room on top of that, so the cap
// only applies while even that reading fits.
export const CLIMATE_STEPPER_VALUE_MAX_PX = 21;
export const CLIMATE_STEPPER_VALUE_MIN_PX = 14;
export const CLIMATE_STEPPER_VALUE_CQI = 28;
// The unit rides at a fraction of the number rather than at a size of its
// own, so it shrinks with it and stays the quieter half of the pair — the
// same relationship the `expressive` hero figure gives its unit.
export const CLIMATE_STEPPER_UNIT_EM = 0.62;

// Curated HA/tile-card-style color tokens. Anything not found here is used
// verbatim as a CSS color (hex, rgb(), CSS name, var(...), ...).
// The theme's primary colour. The cards that arrived in 2.6 take it as their
// default accent; the older ones keep the colour they always had, so an update
// recolours nobody's dashboard, and start a *new* card on it through
// `getStubConfig` instead (`NEW_CARD_ACCENT`). Colours that carry a meaning —
// a battery running low, heating versus cooling, grid versus solar, a weak
// signal, a lamp that is on — are not accents and keep their own.
export const THEME_PRIMARY = "var(--primary-color)";

/** What a card added from the picker starts with, written into its config. */
export const NEW_CARD_ACCENT = "primary";

export const THEME_COLOR_TOKENS: Record<string, string> = {
  primary: "var(--primary-color)",
  accent: "var(--accent-color)",
  red: "#e57373",
  pink: "#f06292",
  purple: "#ba68c8",
  "deep-purple": "#9575cd",
  indigo: "#7986cb",
  blue: "#64b5f6",
  "light-blue": "#4fc3f7",
  cyan: "#4dd0e1",
  teal: "#4db6ac",
  green: "#81c784",
  "light-green": "#aed581",
  lime: "#dce775",
  yellow: "#fff176",
  amber: "#ffd54f",
  orange: "#ffb74d",
  "deep-orange": "#ff8a65",
  brown: "#a1887f",
  grey: "#bdbdbd",
  "dark-grey": "#616161",
  "blue-grey": "#90a4ae",
  black: "#000000",
  white: "#ffffff",
  disabled: "var(--disabled-text-color)",
  // German aliases for the same tokens above — editor fields are labeled in
  // German, so "grau" is a natural first guess and, unlike a real CSS color
  // name, silently invalidates the color-mix() it's used in (rendering as
  // no background at all) rather than erroring visibly.
  rot: "#e57373",
  rosa: "#f06292",
  lila: "#ba68c8",
  violett: "#ba68c8",
  blau: "#64b5f6",
  hellblau: "#4fc3f7",
  türkis: "#4dd0e1",
  tuerkis: "#4dd0e1",
  grün: "#81c784",
  gruen: "#81c784",
  hellgrün: "#aed581",
  hellgruen: "#aed581",
  gelb: "#fff176",
  braun: "#a1887f",
  grau: "#bdbdbd",
  dunkelgrau: "#616161",
  schwarz: "#000000",
  weiß: "#ffffff",
  weiss: "#ffffff",
};

export const DEFAULT_BUTTON_COLOR = "primary";
export const DEFAULT_BUTTON_RADIUS = RADIUS.card;

/**
 * Corner radius a button takes while it is off, when its shape follows the
 * entity's state. Large enough to round out into a capsule at any card height.
 */
export const BUTTON_SHAPE_OFF_RADIUS = 999;
/**
 * Corner radius while it is on, when the shape follows the state.
 *
 * Its own number rather than the card's usual radius, because that one is 28px
 * — which on a card a single grid row tall is exactly half the height, and so
 * already a capsule. Both states then computed correctly and looked identical.
 * An explicit `radius` still wins; this is only the default while shaping.
 */
export const BUTTON_SHAPE_ON_RADIUS = 16;
/** The expressive climate card's padding while it can draw its glow frame, also inside a group card (#80). */
export const CLIMATE_FRAMED_PADDING = 12;
/** The compact climate card's wash while on (active_fill), as strong as a button's slider fill. */
export const MINI_ACTIVE_FILL_TINT = 45;
/**
 * Corner radius of the icon well while the entity is on, as a share of its own
 * size. A circle when off, a rounded square when on — the same pair of shapes
 * a phone's quick settings use, where the shape says as much as the colour.
 */
export const BUTTON_SHAPE_ON_ICON_RADIUS = "28%";
/** How long a button takes to change between the two shapes. */
export const BUTTON_SHAPE_MS = 300;
/**
 * `shape_by_state` on a tile taller than a row (room, lights overview): while
 * off the tile rounds out to the card's own radius, while on it keeps its
 * usual one. A capsule would read as a pill on a tile that tall.
 */
export const SHAPE_OFF_TILE_RADIUS = 28;
/** `shape_by_state` on a chip: its corner radius while the entity is on. */
export const CHIP_SHAPE_ON_RADIUS = 12;
/**
 * How long a slider button holds the value it just set while the device has
 * not confirmed it. A Zigbee light answers in a few hundred ms, often through
 * an intermediate brightness; without the hold the fill snaps back to the old
 * value and then jumps to the new one.
 */
export const BUTTON_SLIDER_SETTLE_MS = 4000;

/**
 * The card height the button card's container-query sizes are tuned for: one
 * row of the Sections view. Every `cqh` number below is that formula
 * evaluated at this height, for browsers that have no container-query units
 * (Safari 15 and older — an iPod touch 7 and an iPad Air 2 both stop at
 * iOS 15). They land on a correctly proportioned normal-sized card instead
 * of an unsized one; what they give up is growing with a taller card.
 */
export const BUTTON_CQ_BASE_PX = 56;
/** `min(56px, 78cqh)` at BUTTON_CQ_BASE_PX — the icon well. */
export const BUTTON_ICON_BOX_PX = Math.min(56, 0.78 * BUTTON_CQ_BASE_PX);
/** `min(28px, 39cqh)` at BUTTON_CQ_BASE_PX — the glyph inside it. */
export const BUTTON_ICON_GLYPH_PX = Math.min(28, 0.39 * BUTTON_CQ_BASE_PX);
/** `min(16px, 11cqh)` at BUTTON_CQ_BASE_PX — the icon's left inset. */
export const BUTTON_ICON_OFFSET_PX = Math.min(16, 0.11 * BUTTON_CQ_BASE_PX);
/** `min(12px, 9cqh)` at BUTTON_CQ_BASE_PX — the card's vertical padding. */
export const BUTTON_PAD_V_PX = Math.min(12, 0.09 * BUTTON_CQ_BASE_PX);
/** `min(16px, 11cqh)` at BUTTON_CQ_BASE_PX — the card's horizontal padding. */
export const BUTTON_PAD_H_PX = Math.min(16, 0.11 * BUTTON_CQ_BASE_PX);

export const CLIMATE_RADIUS_PRESETS: Record<string, number> = {
  eckig: 12,
  leicht_rund: 20,
  rund: 32,
};

// Domains without a meaningful persistent "off" state — always render active/colored.
export const STATELESS_DOMAINS = new Set([
  "button",
  "script",
  "scene",
  "input_button",
]);

// "locked" is deliberately absent: for a lock, "unlocked" is the state worth
// drawing attention to (matching HA's own frontend, which treats a lock as
// active exactly when it is *not* locked) — the reverse of every other
// domain here, where being in this set means "something to look at".
// Treating "locked" as active instead left an unlocked door colored as
// plain inactive grey while the locked, nothing-to-see state got the accent.
export const ACTIVE_STATES = new Set([
  "on",
  "open",
  "opening",
  "home",
  "playing",
  "true",
  "heat",
  "cool",
  "auto",
  "dry",
  "fan_only",
  "heat_cool",
  "unlocked",
  "active",
  "detected",
  "wet",
]);

// Friendly radius presets shown in the editor; "custom" reveals a raw px field.
export const RADIUS_PRESETS: Record<string, number> = {
  eckig: 8,
  leicht_rund: 16,
  rund: 28,
};

// A curated subset of ACTIVE_STATES offered as individual override fields in
// the editor. Any state string is still accepted at runtime via YAML.
export const EDITABLE_STATE_COLOR_KEYS = [
  "on",
  "open",
  "unlocked",
  "home",
  "playing",
  "active",
  "detected",
  "wet",
];

// The chip editor also offers "locked": a chip applies its state_colors in
// any state, so a locked door can be green. m3-button-card only applies them
// while active, which is why the shared list above leaves it out.
export const CHIP_STATE_COLOR_KEYS = [...EDITABLE_STATE_COLOR_KEYS, "locked"];

// Domains that expose a controllable numeric value the optional slider can drive.
export const SLIDER_DOMAINS = new Set([
  "light",
  "cover",
  "fan",
  "input_number",
  "number",
]);

export const DEFAULT_PROGRESS_RADIUS = RADIUS.card;

// The first six are Samsung's words (`finish` its SmartThings ending), the
// last of each list Home Connect's operation state (Bosch, Siemens, Neff,
// Gaggenau): `run` and `finished`.
export const DEFAULT_RUNNING_STATES = [
  "wash",
  "waschen",
  "spin",
  "schleudern",
  "rinse",
  "spülen",
  "run",
];
export const DEFAULT_PREPARING_STATES = ["beladungserkennung", "detecting_load"];
export const DEFAULT_DONE_STATES = ["end", "beenden", "finish", "finished"];
// Not running: a run starts when the state leaves one of these. Samsung's
// `none`, Home Connect's `ready` and `inactive`, and the usual off words.
export const DEFAULT_IDLE_STATES = ["none", "ready", "inactive", "off", "stop", "standby", "idle"];

export const DEFAULT_PROGRESS_ACCENT = PALETTE.home;

// M3 Expressive wavy progress indicator geometry/timing.
export const WAVE_AMPLITUDE = 3.5;
export const WAVE_WAVELENGTH = 24;
export const WAVE_PHASE_SPEED = 0.09;
export const WAVE_GAP = 12;
export const WAVE_DOT_RADIUS = 3.5;
export const INDETERMINATE_SEGMENT_FRACTION = 0.3;
export const INDETERMINATE_CYCLE_MS = 3000;

export const DEFAULT_ENERGY_RADIUS = RADIUS.card;
export const DEFAULT_ENERGY_ACCENT = PALETTE.ok;
export const DEFAULT_ENERGY_ICON = "mdi:lightning-bolt";
// `mode: consumption` isn't electricity-specific — a gas or water meter
// entity works just as well. Picks a sensible default icon from the
// entity's device_class when the user hasn't set one explicitly.
export const ENERGY_ICON_BY_DEVICE_CLASS: Record<string, string> = {
  gas: "mdi:fire",
  water: "mdi:water",
  energy: DEFAULT_ENERGY_ICON,
};
export const DEFAULT_ENERGY_DAYS = 7;
export const ENERGY_MIN_DAYS = 3;
export const ENERGY_MAX_DAYS = 14;
export const ENERGY_BAR_TINT_PERCENT = TINT.strong;
export const ENERGY_REFRESH_MS = 15 * 60 * 1000;

export const DEFAULT_ENERGY_HOURS = 6;
export const ENERGY_MIN_HOURS = 3;
export const ENERGY_MAX_HOURS = 24;
export const ENERGY_REFRESH_HOUR_MS = 5 * 60 * 1000;
// Above this many bars, the value row and every-other x-axis label are
// dropped to avoid the hour view becoming unreadably cramped.
export const ENERGY_DENSE_BAR_THRESHOLD = 12;
/** The optional y-axis: its column is sized from the longest label. */
export const ENERGY_Y_AXIS_CHAR_PX = 7;
export const ENERGY_Y_AXIS_GAP_PX = 6;
/** The unit, small above the top number: its width per letter and its rise. */
export const ENERGY_Y_AXIS_UNIT_CHAR_PX = 6;
export const ENERGY_Y_AXIS_UNIT_RISE_PX = 12;

export const ENERGY_SOLAR_BAR_TINT_PERCENT = TINT.strong;
export const ENERGY_FORECAST_OUTLINE_OPACITY = 55;
export const ENERGY_SOLAR_LABEL_STEP = 3;
export const ENERGY_SOLAR_COMPARISON_DAYS = 7;
export const DEFAULT_SOLAR_ICON = "mdi:solar-power-variant";

export const DEFAULT_ENERGY_MONTHS = 12;
export const ENERGY_MIN_MONTHS = 3;
export const ENERGY_MAX_MONTHS = 24;
export const ENERGY_REFRESH_MONTH_MS = 60 * 60 * 1000;
export const ENERGY_MONTH_BAR_MAX_HEIGHT = 110;
export const ENERGY_MONTH_BAR_MIN_HEIGHT = 6;
export const ENERGY_MONTH_BAR_GAP = 5;
export const ENERGY_MONTH_BAR_RADIUS = 8;
export const ENERGY_PROJECTION_OUTLINE_OPACITY = 50;
export const ENERGY_MONTH_COMPARISON_BETTER_COLOR = PALETTE.ok;
export const ENERGY_MONTH_COMPARISON_WORSE_COLOR = PALETTE.heat;

// Evening default for the energy report: late enough that "today" is nearly
// complete, early enough that the push still gets read the same day. Also
// used for the month report (which fires on the 1st and reports the *closed*
// previous month, so the time of day doesn't affect its correctness).
export const DEFAULT_ENERGY_NOTIFY_TIME = "21:00:00";
// A utility_meter's cycle is derived from next_reset - last_reset; these are
// the tolerance bands that map that span onto "daily" / "monthly".

export const DEFAULT_FLOW_RADIUS = RADIUS.card;
export const DEFAULT_FLOW_ICON = "mdi:home-lightning-bolt-outline";
export const FLOW_NODE_PV_COLOR = PALETTE.solar;
export const FLOW_NODE_GRID_COLOR = PALETTE.grid;
export const FLOW_NODE_HOME_COLOR = PALETTE.home;
export const FLOW_NODE_BATTERY_COLOR = PALETTE.ok;
export const FLOW_SELF_SUFFICIENCY_COLOR = PALETTE.ok;
export const FLOW_REFRESH_MS = 5 * 60 * 1000;
export const FLOW_NODE_SIZE = 72;
export const FLOW_NODE_RX = 26;
export const FLOW_MIN_STROKE = 4;
export const FLOW_MAX_STROKE = 20;
/** Consumers (`devices`): at most this many. */
export const FLOW_MAX_DEVICES = 4;
// layout: compact (#54): below these card widths the row of tiles goes to two
// columns — about 70px a tile for four, 60px for three.
export const FLOW_COMPACT_NARROW_4 = 300;
export const FLOW_COMPACT_NARROW_3 = 200;

type FlowSpeedKey = "slow" | "normal" | "fast";
export const FLOW_DOT_DURATION_MS: Record<FlowSpeedKey, number> = {
  slow: 3600,
  normal: 2400,
  fast: 1200,
};

export const DEFAULT_GAUGE_RADIUS = RADIUS.card;
export const DEFAULT_GAUGE_SEGMENT_A = PALETTE.grid;
export const DEFAULT_GAUGE_SEGMENT_B = PALETTE.ok;
export const GAUGE_GAP_DEGREES = 7;
export const GAUGE_STROKE_WIDTH = 18;
export const GAUGE_BOX_WIDTH = 240;
export const GAUGE_BOX_HEIGHT = 140;

export const DEFAULT_COUNTER_RADIUS = RADIUS.card;
export const DEFAULT_COUNTER_ICON = "mdi:counter";
export const DEFAULT_COUNTER_ACCENT = PALETTE.home;
export const DEFAULT_COUNTER_DECIMALS = 2;
export const DEFAULT_COUNTER_MIN_DIGITS = 5;
export const COUNTER_CELL_WIDTH = 34;
export const COUNTER_CELL_HEIGHT = 52;
export const COUNTER_CELL_NARROW_WIDTH = 26;
export const COUNTER_CELL_NARROW_HEIGHT = 42;
export const COUNTER_CELL_GAP = 3;
export const COUNTER_CELL_RADIUS = 12;
export const COUNTER_DIGIT_FONT_SIZE = 24;
export const COUNTER_DIGIT_FONT_SIZE_NARROW = 18;
export const COUNTER_NARROW_BREAKPOINT = 340;
export const COUNTER_ROLL_DURATION_MS = DURATION_MS.roll;
export const COUNTER_ROLL_STAGGER_MS = 180;
export const COUNTER_POWER_CHIP_COLOR = PALETTE.ok;

export const DEFAULT_POWER_LIST_RADIUS = RADIUS.card;
export const DEFAULT_POWER_LIST_ICON = "mdi:power-socket-de";
export const DEFAULT_POWER_LIST_ACCENT = PALETTE.home;
export const DEFAULT_POWER_LIST_PRODUCER_COLOR = PALETTE.solar;
export const DEFAULT_POWER_LIST_THRESHOLD = 1;
export const DEFAULT_POWER_LIST_NOTIFY_THRESHOLD = 10;
export const DEFAULT_POWER_LIST_NOTIFY_DURATION_HOURS = 3;
export const POWER_LIST_ROW_HEIGHT = HEIGHT.rowStandard;
export const POWER_LIST_ROW_RADIUS = RADIUS.row;
export const POWER_LIST_ROW_RADIUS_ACTIVE = RADIUS.rowActive;
export const POWER_LIST_IDLE_ROW_HEIGHT = 40;
export const POWER_LIST_IDLE_ROW_RADIUS = 16;
export const POWER_LIST_TOGGLE_HEIGHT = HEIGHT.toggle;
export const POWER_LIST_TOGGLE_RADIUS = RADIUS.row;
export const POWER_LIST_TOGGLE_RADIUS_OPEN = 16;
export const POWER_LIST_ICON_SIZE = 32;
export const POWER_LIST_ICON_RADIUS = RADIUS.squircle32;
export const POWER_LIST_ROW_GAP = SPACING.rowGap;
export const POWER_LIST_FLIP_DURATION_MS = DURATION_MS.flip;

export const DEFAULT_SUMMARY_RADIUS = RADIUS.card;
export const DEFAULT_SUMMARY_EXPORT_COLOR = PALETTE.ok;
export const DEFAULT_SUMMARY_IMPORT_COLOR = PALETTE.grid;
export const DEFAULT_SUMMARY_PRODUCER_COLOR = PALETTE.solar;
export const DEFAULT_SUMMARY_NEUTRAL_COLOR = PALETTE.off;
export const DEFAULT_SUMMARY_ZERO_THRESHOLD = 10;
export const DEFAULT_SUMMARY_KW_THRESHOLD = 1000;
export const SUMMARY_MAIN_ICON_SIZE = 52;
export const SUMMARY_MAIN_ICON_RADIUS = RADIUS.squircle52;
export const SUMMARY_CHIP_RADIUS = RADIUS.chip;
export const SUMMARY_SPLIT_BAR_HEIGHT = 12;
export const SUMMARY_SPLIT_BAR_RADIUS = 6;
export const SUMMARY_SPLIT_BAR_GAP = 3;
export const SUMMARY_METRIC_RADIUS = RADIUS.row;
export const SUMMARY_METRIC_RADIUS_ACTIVE = RADIUS.rowActive;
export const SUMMARY_METRIC_ICON_SIZE = 28;
export const SUMMARY_METRIC_ICON_RADIUS = RADIUS.squircle28;
export const SUMMARY_METRIC_MIN_WIDTH = 96;
export const SUMMARY_VALUE_LERP_MS = DURATION_MS.flip;

export const DEFAULT_TOP_CONSUMERS_RADIUS = RADIUS.card;
export const DEFAULT_TOP_CONSUMERS_ICON = "mdi:trophy-outline";
export const DEFAULT_TOP_CONSUMERS_ACCENT = PALETTE.home;
/** `layout: bar`: segment tint, height, and the share from which a segment has room for its text. */
export const TOP_CONSUMERS_BAR_TINT_PERCENT = 50;
export const TOP_CONSUMERS_BAR_HEIGHT = 52;
export const TOP_CONSUMERS_BAR_LABEL_MIN_PERCENT = 15;
export const DEFAULT_TOP_CONSUMERS_COUNT = 3;
export const TOP_CONSUMERS_MIN_COUNT = 3;
export const TOP_CONSUMERS_MAX_COUNT = 15;
export const TOP_CONSUMERS_ROW_HEIGHT = HEIGHT.rowStandard;
export const TOP_CONSUMERS_ROW_RADIUS = RADIUS.row;
export const TOP_CONSUMERS_ROW_RADIUS_ACTIVE = RADIUS.rowActive;
export const TOP_CONSUMERS_ICON_SIZE = 32;
export const TOP_CONSUMERS_ICON_RADIUS = RADIUS.squircle32;
export const TOP_CONSUMERS_ROW_GAP = SPACING.rowGap;
export const TOP_CONSUMERS_REST_ROW_HEIGHT = HEIGHT.toggle;
export const TOP_CONSUMERS_REST_ROW_RADIUS = RADIUS.row;
export const TOP_CONSUMERS_REST_ROW_RADIUS_OPEN = 12;
export const TOP_CONSUMERS_COMPACT_ROW_HEIGHT = HEIGHT.rowCompact;
export const TOP_CONSUMERS_COMPACT_ROW_RADIUS = 16;
export const TOP_CONSUMERS_FLIP_DURATION_MS = DURATION_MS.flip;
export const TOP_CONSUMERS_REFRESH_MS = 15 * 60 * 1000;
export const DEFAULT_TOP_CONSUMERS_NAME_STRIP = ["^Steckdose \\d+ - ", " Energie$"];
export const DEFAULT_TOP_CONSUMERS_PALETTE = [
  "#85b7eb",
  "#e57368",
  "#5dcaa5",
  "#8f79e0",
  "#f0a24a",
  "#e5a768",
  "#b8c4c9",
  "#dce775",
];

export const DEFAULT_COST_RADIUS = RADIUS.card;
export const DEFAULT_COST_ICON = "mdi:cash-multiple";
export const DEFAULT_COST_ACCENT = PALETTE.solar;
export const DEFAULT_COST_CURRENCY = "EUR";
// Warn at 90 % of the budget: early enough to still react, late enough not to
// cry wolf every month.
export const DEFAULT_COST_NOTIFY_PERCENT = 90;
// Late on the last day of the month — the month-to-date counter resets at
// midnight, so the report has to run before that.
export const DEFAULT_COST_NOTIFY_TIME = "23:55:00";
export const COST_MAIN_ICON_SIZE = 52;
export const COST_MAIN_ICON_RADIUS = RADIUS.squircle52;
export const COST_CHIP_RADIUS = RADIUS.chip;
export const COST_BETTER_COLOR = PALETTE.ok;
export const COST_WORSE_COLOR = PALETTE.heat;
export const COST_BAR_HEIGHT = 76;
export const COST_BAR_GAP = 3;
export const COST_BAR_RADIUS = 5;
export const COST_BAR_MIN_HEIGHT = 5;
export const COST_TARIFF_ROW_HEIGHT = HEIGHT.rowStandard;
export const COST_TARIFF_ROW_RADIUS = RADIUS.row;
export const COST_TARIFF_ICON_SIZE = 30;
export const COST_TARIFF_ICON_RADIUS = RADIUS.squircle30;
export const COST_STEPPER_WIDTH = 44;
export const COST_STEPPER_HEIGHT = 52;
export const COST_STEPPER_RADIUS_OUTER = 26;
export const COST_STEPPER_RADIUS_INNER = 12;
export const COST_REFRESH_MS = 15 * 60 * 1000;

export const DEFAULT_LIGHT_RADIUS = RADIUS.card;
export const DEFAULT_LIGHT_ICON = "mdi:lightbulb";
// Yellow means "on" for a lamp, not decoration, so the light cards keep it
// rather than taking the theme's primary colour like the rest.
export const DEFAULT_LIGHT_ACCENT = "#ffc773";
export const LIGHT_OFF_COLOR = PALETTE.off;
export const LIGHT_POWER_BTN_SIZE = 44;
export const LIGHT_POWER_BTN_RADIUS_ON = 22;
export const LIGHT_POWER_BTN_RADIUS_OFF = 16;
export const LIGHT_WAVE_HEIGHT = 56;
// Wave geometry mirrors the progress-card ("washing machine") bar so it reads
// as a clean wave, not a thick lump: a slim 6px stroke over a 3.5px-amplitude,
// 24px-wavelength sine. (Was 14px/4.5/26 — the fat stroke swallowed the wave.)
export const LIGHT_WAVE_AMPLITUDE = 3.5;
export const LIGHT_WAVE_WAVELENGTH = 24;
export const LIGHT_WAVE_PHASE_SPEED = 0.09;
export const LIGHT_WAVE_STROKE = 6;
export const LIGHT_WAVE_GAP = 12;
export const LIGHT_WAVE_AMPLITUDE_LERP = 0.12;
export const LIGHT_HANDLE_WIDTH = 6;
export const LIGHT_HANDLE_HEIGHT = 34;
export const LIGHT_HANDLE_RADIUS = 3;
export const LIGHT_THROTTLE_MS = 200;
export const LIGHT_DRAG_SETTLE_MS = 500;
export const LIGHT_MIN_BRIGHTNESS_PCT = 1;

// Fallback kelvin range for entities that don't report
// min/max_color_temp_kelvin (rare, but some legacy integrations only expose
// mireds or nothing at all).
export const LIGHT_COLOR_TEMP_MIN_KELVIN = 2000;
export const LIGHT_COLOR_TEMP_MAX_KELVIN = 6500;
export const LIGHT_COLOR_TEMP_PRESET_WARM = 2700;
export const LIGHT_COLOR_TEMP_PRESET_NEUTRAL = 4000;
export const LIGHT_COLOR_TEMP_PRESET_COLD = 6500;

export const LIGHT_WHEEL_SIZE = 160;
export const LIGHT_WHEEL_HANDLE_SIZE = 22;
export const LIGHT_PALETTE_SWATCH_SIZE = 32;
export const LIGHT_SCENE_CHIP_HEIGHT = HEIGHT.chipAction;
export const LIGHT_MEMBER_ROW_HEIGHT = 44;

export const DEFAULT_BATTERY_RADIUS = RADIUS.card;
export const DEFAULT_BATTERY_ICON_OK = "mdi:battery-70";
export const DEFAULT_BATTERY_ICON_CRITICAL = "mdi:battery-alert-variant-outline";
// Deliberately lower than the "critical" display stage: the card colors a
// battery red well before it dies, but a push notification should only fire
// when it actually needs swapping.
export const DEFAULT_BATTERY_NOTIFY_THRESHOLD = 1;
/** A battery that has had no value for this long is named in the message (`notify_unavailable`). */
export const BATTERY_SILENT_HOURS = 12;
export const DEFAULT_BATTERY_THRESHOLD_CRITICAL = 10;
export const DEFAULT_BATTERY_THRESHOLD_LOW = 20;
export const DEFAULT_BATTERY_THRESHOLD_MEDIUM = 40;
export const BATTERY_COLOR_CRITICAL = PALETTE.heat;
export const BATTERY_COLOR_LOW = PALETTE.solar;
export const BATTERY_COLOR_MEDIUM = PALETTE.light;
export const BATTERY_COLOR_OK = PALETTE.ok;
export const BATTERY_COLOR_UNAVAILABLE = PALETTE.off;
export const BATTERY_ROW_HEIGHT = HEIGHT.rowTall;
export const BATTERY_ROW_RADIUS = RADIUS.row;
export const BATTERY_ROW_RADIUS_ACTIVE = RADIUS.rowActive;
export const BATTERY_ICON_SIZE = 32;
export const BATTERY_ICON_RADIUS = RADIUS.squircle32;
export const BATTERY_ROW_GAP = SPACING.rowGap;
/** How strongly a compact row fills to its charge; the full rows use the list row's own 16 %. */
export const BATTERY_FILL_TINT = TINT.medium;
export const BATTERY_CHIP_RADIUS = RADIUS.chip;
export const BATTERY_COMPACT_ROW_HEIGHT = HEIGHT.rowCompact;
export const BATTERY_COMPACT_ROW_RADIUS = 16;
export const BATTERY_TOGGLE_HEIGHT = HEIGHT.toggle;
export const BATTERY_TOGGLE_RADIUS = RADIUS.row;
export const BATTERY_TOGGLE_RADIUS_OPEN = 16;
export const BATTERY_FLIP_DURATION_MS = DURATION_MS.flip;
export const DEFAULT_BATTERY_NAME_STRIP = [
  " Battery Level$",
  " Batteriestand$",
  " Battery$",
  " Batterie$",
];

// ---- Weather card -----------------------------------------------------------
export const DEFAULT_WEATHER_RADIUS = RADIUS.card;
export const DEFAULT_WEATHER_HOURS = 12;
export const DEFAULT_WEATHER_DAYS = 0;
export const DEFAULT_WEATHER_ACCENT = PALETTE.solar;
export const DEFAULT_WEATHER_PRECIPITATION_COLOR = "#6ba7dc";
export const DEFAULT_WEATHER_CHIPS: WeatherChipType[] = [
  "apparent_temperature",
  "wind_speed",
  "humidity",
];
export const WEATHER_HEADER_ICON_SIZE = 56;
export const WEATHER_HEADER_ICON_RADIUS = RADIUS.squircle56;
/**
 * condition_colors (#86): a colour per kind of weather, from the palette the
 * other cards share where it has one. Night is a muted blue, snow and hail
 * nearly white (darkened for contrast on a light card).
 */
export const WEATHER_NIGHT_COLOR = "#7d8fb8";
export const WEATHER_CONDITION_COLORS: Record<string, string> = {
  sunny: PALETTE.solar,
  partlycloudy: PALETTE.light,
  cloudy: "#a9c1d9",
  fog: PALETTE.fan,
  windy: PALETTE.fan,
  "windy-variant": PALETTE.fan,
  rainy: PALETTE.cool,
  pouring: PALETTE.cool,
  lightning: PALETTE.grid,
  "lightning-rainy": PALETTE.grid,
  snowy: "#e4ecf2",
  "snowy-rainy": "#cfdde8",
  hail: "#dfe7ee",
  exceptional: PALETTE.heat,
  "clear-night": WEATHER_NIGHT_COLOR,
};
/** Below this card width the header chips go under the temperature (#46). */
export const WEATHER_NARROW_WIDTH = 260;
/** Below this card width the condition goes under the icon, across the card (#46). */
export const WEATHER_CONDITION_UNDER_WIDTH = 340;
export const WEATHER_CHIP_RADIUS = RADIUS.chip;
export const WEATHER_DAY_ROW_HEIGHT = 44;
export const WEATHER_DAY_ROW_RADIUS = RADIUS.row;
export const WEATHER_PRECIP_BAR_MAX_HEIGHT = 28;
export const WEATHER_PRECIP_BAR_RADIUS = 8;
export const WEATHER_PRECIP_MIN_SCALE_MM = 1;
export const WEATHER_CURVE_STROKE = 2.5;
export const WEATHER_CURVE_DRAW_MS = 600;
export const WEATHER_HOUR_DOT_STRIDE = 3;
export const WEATHER_REFRESH_MS = 15 * 60 * 1000;
export const WEATHER_CHART_HEIGHT = 130;
export const WEATHER_DAILY_COLLAPSED_COUNT = 3;
export const WEATHER_DAYS_TOGGLE_HEIGHT = HEIGHT.toggle;
export const WEATHER_DAYS_TOGGLE_RADIUS = RADIUS.row;
export const WEATHER_DAYS_TOGGLE_RADIUS_OPEN = 16;

// ---- Presence card ------------------------------------------------------------
export const DEFAULT_PRESENCE_RADIUS = RADIUS.card;
export const DEFAULT_PRESENCE_ICON = "mdi:account-group";
export const PRESENCE_AVATAR_SIZE = 56;
export const PRESENCE_AVATAR_RADIUS = RADIUS.squircle56;
export const PRESENCE_DOT_SIZE = 14;
export const PRESENCE_RING_WIDTH = 2.5;
export const PRESENCE_GRID_GAP = 10;
export const PRESENCE_GRID_MIN_COL = 84;
/**
 * `layout: compact` — one tile per person, built like a button card one grid
 * row tall: the button's 56px height and its 44px icon well.
 */
export const PRESENCE_PILL_HEIGHT = BUTTON_CQ_BASE_PX;
export const PRESENCE_PILL_AVATAR = 44;
export const PRESENCE_PILL_MIN_WIDTH = 150;
export const PRESENCE_PILL_GAP = 8;
export const PRESENCE_COLOR_HOME = PALETTE.ok;
export const PRESENCE_COLOR_NOT_HOME = PALETTE.home;
export const PRESENCE_COLOR_ZONE = PALETTE.media;
export const PRESENCE_COLOR_UNKNOWN = "#8f8b86";

// ---- Climate overview card --------------------------------------------------
export const DEFAULT_CLIMATE_OVERVIEW_RADIUS = RADIUS.card;
export const DEFAULT_CLIMATE_OVERVIEW_ICON = "mdi:thermometer";
export const CLIMATE_OVERVIEW_GRID_GAP = 8;
export const CLIMATE_OVERVIEW_GRID_MIN_COL = 104;
export const CLIMATE_OVERVIEW_TILE_RADIUS = 16;
export const DEFAULT_CLIMATE_OVERVIEW_TEMP_THRESHOLDS: Required<ClimateOverviewTempThresholds> = {
  cold: 19,
  cool: 20.5,
  comfortable: 23.5,
  warm: 25,
};
export const DEFAULT_CLIMATE_OVERVIEW_HUMIDITY_RANGE: [number, number] = [35, 65];
export const CLIMATE_OVERVIEW_COLOR_COLD = PALETTE.cool;
export const CLIMATE_OVERVIEW_COLOR_COOL = "#7fc4d6";
export const CLIMATE_OVERVIEW_COLOR_COMFORTABLE = PALETTE.dryAuto;
export const CLIMATE_OVERVIEW_COLOR_WARM = PALETTE.light;
export const CLIMATE_OVERVIEW_COLOR_HOT = PALETTE.heat;
export const CLIMATE_OVERVIEW_HUMIDITY_WARN_COLOR = PALETTE.solar;
// Read by the weather card; it sits here because it needs the colours above.
/**
 * The outdoor temperature scale the daily bars are coloured on, in °C. The
 * climate overview's stages (19–25 °C) are for rooms: outdoors they would paint
 * every November day blue and every summer day red. These are the same
 * colours, spread over the range weather actually covers, and blended between
 * stops so 8 and 10 °C do not jump.
 */
export const WEATHER_TEMP_SCALE: ReadonlyArray<readonly [number, string]> = [
  [0, CLIMATE_OVERVIEW_COLOR_COLD],
  [10, CLIMATE_OVERVIEW_COLOR_COOL],
  [17, CLIMATE_OVERVIEW_COLOR_COMFORTABLE],
  [24, CLIMATE_OVERVIEW_COLOR_WARM],
  [30, CLIMATE_OVERVIEW_COLOR_HOT],
];
export const DEFAULT_CLIMATE_OVERVIEW_NAME_STRIP = [
  " Temperature$",
  " Temperatur$",
  "^Thermometer\\s*\\d*\\s*-?\\s*",
  "^Thermostat\\s+",
];
/** The multi graph card's default: the overview's patterns and the humidity suffixes. */
export const DEFAULT_MULTI_GRAPH_NAME_STRIP = [
  ...DEFAULT_CLIMATE_OVERVIEW_NAME_STRIP,
  " Humidity$",
  " Luftfeuchtigkeit$",
  " Luftfeuchte$",
  " Feuchtigkeit$",
  " Feuchte$",
];
export const CLIMATE_OVERVIEW_SCALE_MIN_SPAN = 8;
/**
 * Label sizing for the comparison scale. Widths are estimated rather than
 * measured per label: at 11px the average glyph is about 6px, and the estimate
 * only has to be good enough to decide whether two names collide.
 */
export const CLIMATE_OVERVIEW_LABEL_CHAR_PX = 6;
export const CLIMATE_OVERVIEW_LABEL_MAX_PX = 70;
export const CLIMATE_OVERVIEW_LABEL_GAP_PX = 8;
export const CLIMATE_OVERVIEW_DOT_SIZE = 14;
export const CLIMATE_OVERVIEW_DOT_RADIUS = 4;
export const CLIMATE_OVERVIEW_DOT_TRANSITION_MS = DURATION_MS.flip;
export const CLIMATE_OVERVIEW_CHIP_RADIUS = RADIUS.chip;
export const CLIMATE_OVERVIEW_TREND_REFRESH_MS = 15 * 60 * 1000;
export const CLIMATE_OVERVIEW_TREND_THRESHOLD_K = 0.5;
/** Percentage points of relative humidity in an hour before the arrow shows. */
export const CLIMATE_OVERVIEW_HUMIDITY_TREND_THRESHOLD = 5;
export const CLIMATE_OVERVIEW_MOLD_HUMIDITY_THRESHOLD = 65;
export const CLIMATE_OVERVIEW_MOLD_TEMP_THRESHOLD = 18;

// ---- Media card -----------------------------------------------------------
export const DEFAULT_MEDIA_RADIUS = RADIUS.card;
export const DEFAULT_MEDIA_ACCENT = PALETTE.media;
export const MEDIA_ARTWORK_SIZE = 88;
/** How long the play button shows a tap's answer before the player has reported it. */
export const MEDIA_PLAY_PENDING_MS = 4000;
export const MEDIA_ARTWORK_RADIUS = 24;
// Transport bar. The play/pause button is the row's state indicator: a
// squircle while playing, morphing to a full circle when paused. Every icon is
// an inline SVG (see shared/icons.ts), so the icon sizes are explicit here
// rather than coming from --mdc-icon-size.
export const MEDIA_PLAY_BTN_SIZE = 62;
export const MEDIA_PLAY_BTN_RADIUS_PLAYING = 20;
export const MEDIA_PLAY_BTN_RADIUS_PAUSED = MEDIA_PLAY_BTN_SIZE / 2;
export const MEDIA_PLAY_ICON_SIZE = 30;
export const MEDIA_TRANSPORT_BTN_SIZE = 48;
export const MEDIA_TRANSPORT_BTN_RADIUS = 24;
export const MEDIA_TRANSPORT_ICON_SIZE = 24;
export const MEDIA_PILL_BTN_SIZE = 40;
export const MEDIA_PILL_BTN_RADIUS = 20;
export const MEDIA_PILL_ICON_SIZE = 20;
// The play/pause glyph cross-fades over the same duration as the radius morph,
// so the button reads as one gesture rather than two overlapping ones.
export const MEDIA_ICON_MORPH_MS = 350;
// Playback progress is a wavy indicator in the progress-card ("washing
// machine") form: a wave for the elapsed part, a gap, a straight track, and a
// dot at the far end. The wave flattens to a straight line when playback is
// paused, so the bar itself carries the play state.
export const MEDIA_PROGRESS_HEIGHT = 20;
export const MEDIA_PROGRESS_STROKE = 5;
export const MEDIA_PROGRESS_AMPLITUDE = 2.6;
export const MEDIA_PROGRESS_WAVELENGTH = 20;
export const MEDIA_PROGRESS_GAP = 8;
export const MEDIA_PROGRESS_DOT_RADIUS = 4;
export const MEDIA_PROGRESS_HANDLE_RADIUS = 8;
// Per-frame easing of the amplitude toward its target, matching the light
// card's wave. Low enough that pausing reads as the wave settling flat rather
// than snapping.
export const MEDIA_PROGRESS_AMPLITUDE_LERP = 0.1;
export const MEDIA_PROGRESS_PHASE_SPEED = 0.06;
// A stream with no duration cannot show a position, so a short segment of
// wave travels the bar instead.
export const MEDIA_INDETERMINATE_FRACTION = 0.28;
export const MEDIA_INDETERMINATE_CYCLE_MS = 2200;
// Seeks are throttled while dragging so a scrub does not flood the player.
export const MEDIA_SEEK_THROTTLE_MS = 200;
// Every transport button briefly morphs to this radius when tapped.
export const MEDIA_PRESS_RADIUS = 16;
/** The tap's width pulse: how much wider the pressed button grows, and for how long it springs. */
export const MEDIA_PRESS_PULSE_GROW = 0.12;
export const MEDIA_PRESS_PULSE_MS = 420;
/**
 * The navbar strip's play button: the media card's, smaller. Its corners
 * keep the same share of the side in each state, so the two buttons morph
 * alike: round paused, a squircle playing, tighter still under the finger.
 */
/** The TV sheet's pages: the gap between them, and how fast the sheet takes the height of the page in view. */
export const TV_PAGER_GAP = 32;
export const TV_PAGER_RESIZE_MS = 300;
export const NAV_MINI_PLAY_SIZE = 44;
export const NAV_MINI_PLAY_RADIUS_PLAYING = Math.round((NAV_MINI_PLAY_SIZE * MEDIA_PLAY_BTN_RADIUS_PLAYING) / MEDIA_PLAY_BTN_SIZE);
export const NAV_MINI_PLAY_RADIUS_PRESSED = Math.round((NAV_MINI_PLAY_SIZE * MEDIA_PRESS_RADIUS) / MEDIA_PLAY_BTN_SIZE);
export const MEDIA_VOLUME_WAVE_HEIGHT = 44;
// Wavy volume bar geometry, matching the progress-card ("washing machine")
// form: a visible wave, a gap, a straight track, and a round end-dot.
export const MEDIA_VOLUME_AMPLITUDE = 3.5;
export const MEDIA_VOLUME_WAVELENGTH = 24;
export const MEDIA_VOLUME_GAP = 10;
export const MEDIA_VOLUME_DOT_RADIUS = 4;
export const MEDIA_VOLUME_THROTTLE_MS = 200;
export const MEDIA_MUTE_BTN_HEIGHT = 40;
export const MEDIA_ARTWORK_COLOR_CACHE_SIZE = 20;
// Artwork is sampled at this resolution before the dominant colour is picked.
export const MEDIA_ARTWORK_SAMPLE_SIZE = 32;
// Hue is bucketed at 20° so shades of one colour count as the same hue.
export const MEDIA_ARTWORK_HUE_BUCKETS = 18;
// Pixels outside this lightness band are backdrop, not subject: near-black and
// near-white dominate most covers by area and say nothing about their colour.
export const MEDIA_ARTWORK_MIN_LIGHTNESS = 0.12;
export const MEDIA_ARTWORK_MAX_LIGHTNESS = 0.92;
// Below this saturation a pixel counts as grey and carries no hue vote.
export const MEDIA_ARTWORK_MIN_SATURATION = 0.15;
// The accent is distributed as a CSS variable; the properties that consume it
// cross-fade over this so buttons and waves never jump on a track change.
export const MEDIA_ACCENT_FADE_MS = 400;

// Meta chips under the title. Deliberately shorter than the suite's standard
// chip (RADIUS.chip / 15px) — these sit directly under two text lines and a
// full-height chip would crowd them.
export const MEDIA_CHIP_HEIGHT = 24;
export const MEDIA_CHIP_RADIUS = 8;

// Browser section (queue + library). The toggle row is the same shape as the
// list rows elsewhere in the suite; the tab pills morph to a tighter radius
// when active, like the todo card's chips.
export const MEDIA_BROWSE_TOGGLE_HEIGHT = 44;
export const MEDIA_BROWSE_TOGGLE_RADIUS = 20;
export const MEDIA_BROWSE_TAB_HEIGHT = 32;
export const MEDIA_BROWSE_TAB_RADIUS = 16;
export const MEDIA_BROWSE_TAB_RADIUS_ACTIVE = 12;
export const MEDIA_BROWSE_ROW_HEIGHT = 46;
// The compact playing layouts (#49): a 56px cover, the play button a size
// down from the full layout's, its neighbours the pill buttons.
export const MEDIA_COMPACT_ARTWORK_SIZE = 56;
export const MEDIA_COMPACT_ARTWORK_RADIUS = 16;
export const MEDIA_COMPACT_PLAY_SIZE = 48;
export const MEDIA_COMPACT_PLAY_RADIUS_PLAYING = 16;
export const MEDIA_COMPACT_BAR_HEIGHT = 4;
// Slimmer volume row inside compact/mini layouts so opting into `show_volume`
// keeps the card roughly half the height of `full`, while keeping viewBox ===
// CSS height so the slider end-dot stays circular.
export const MEDIA_COMPACT_VOLUME_HEIGHT = 32;
/** `volume_style: expressive_wide`: the row takes the 40px track's 52px handle. */
export const MEDIA_VOLUME_WIDE_HEIGHT = 52;
export const MEDIA_COMPACT_VOLUME_WIDE_HEIGHT = 36;
export const MEDIA_COMPACT_MUTE_RADIUS_ACTIVE = RADIUS.squircle32;
export const DEFAULT_MEDIA_COMPACT_BUTTONS = ["previous", "play", "next", "browse"] as const;
export const DEFAULT_MEDIA_MINI_BUTTONS = ["play", "next", "browse"] as const;
export const MEDIA_BROWSE_ROW_RADIUS = 15;
export const MEDIA_BROWSE_ROW_ICON_SIZE = 32;
export const MEDIA_BROWSE_ROW_ICON_RADIUS = RADIUS.squircle32;
export const DEFAULT_MEDIA_BROWSE_HEIGHT = 190;
// Skeleton rows shown while a browse level loads — a fixed count reads as a
// list taking shape, where a spinner reads as "something might be wrong".
export const MEDIA_BROWSE_SKELETON_ROWS = 4;
// A directory can hold thousands of entries (a real library here has 2147
// artist folders); rendering them all locks the frame. Rows beyond this are
// reachable by drilling in, not by scrolling forever.
export const MEDIA_BROWSE_MAX_ROWS = 100;
// Minimum WCAG contrast the accent must reach against the dark on-accent ink.
// Artwork-derived accents are NOT guaranteed to be light pastels the way the
// built-in palette is, so the extracted color is lightened until a filled
// button's glyph is actually legible. 3:1 is the AA bar for large graphics.
export const MEDIA_ACCENT_MIN_CONTRAST = 3.2;

// ---- Aquarium card ----------------------------------------------------------
export const DEFAULT_AQUARIUM_RADIUS = RADIUS.card;
export const DEFAULT_AQUARIUM_ICON = "mdi:fishbowl-outline";
export const DEFAULT_AQUARIUM_ACCENT = PALETTE.dryAuto;
export const DEFAULT_AQUARIUM_TARGET_RANGE: [number, number] = [24, 26];
export const DEFAULT_AQUARIUM_CLEANING_INTERVAL_DAYS = 14;
/** Not fed by this time of day counts as overdue, and the reminder goes out. */
export const DEFAULT_AQUARIUM_FEEDING_DUE_TIME = "19:00:00";
export const DEFAULT_AQUARIUM_CAMERA_REFRESH_S = 10;
// Deliberately deviates from the shared squircle scale (tokens.ts only has
// 44/16) — the reference design's header icon is a size/radius pair unique
// to this card.
export const AQUARIUM_HEADER_ICON_SIZE = 46;
export const AQUARIUM_HEADER_ICON_RADIUS = 16;
export const AQUARIUM_TILE_GAP = 6;
export const AQUARIUM_TILE_MIN_COL = 64;
export const AQUARIUM_TILE_RADIUS_OFF = 19;
export const AQUARIUM_TILE_RADIUS_ON = 13;
export const AQUARIUM_TILE_ICON_BOX = 28;
export const AQUARIUM_TILE_ICON_RADIUS_OFF = 14;
export const AQUARIUM_TILE_ICON_RADIUS_ON = 8;
export const AQUARIUM_TILE_MORPH_MS = 350;
export const AQUARIUM_WATER_COLOR_OK = PALETTE.dryAuto;
export const AQUARIUM_WATER_COLOR_BELOW = PALETTE.cool;
export const AQUARIUM_WATER_COLOR_ABOVE = PALETTE.light;
export const AQUARIUM_WATER_COLOR_WARN = PALETTE.heat;
export const AQUARIUM_WATER_WARN_DEVIATION_K = 1;
// The schedule bar shares its shape with the Expressive level slider in
// shared/level-slider.ts — a thick track, a straight-line marker, and a gap
// either side of it. It is the same idea drawn twice (a position on a scale),
// so it takes the same numbers rather than a second set four pixels off.
export const AQUARIUM_SCHEDULE_TRACK_HEIGHT = LEVEL_TRACK_HEIGHT;
export const AQUARIUM_SCHEDULE_TRACK_RADIUS = LEVEL_TRACK_RADIUS;
export const AQUARIUM_SCHEDULE_MARKER_WIDTH = LEVEL_HANDLE_WIDTH;
export const AQUARIUM_SCHEDULE_MARKER_HEIGHT = LEVEL_HANDLE_HEIGHT;
export const AQUARIUM_SCHEDULE_MARKER_RADIUS = LEVEL_HANDLE_RADIUS;
/** Cut out of the phases either side of the marker, as on the slider. */
export const AQUARIUM_SCHEDULE_GAP = LEVEL_TRACK_GAP;
/** Keeps the marker inside the track at midnight and at midnight again. */
export const AQUARIUM_SCHEDULE_INSET = LEVEL_EDGE_INSET;
export const AQUARIUM_SCHEDULE_REFRESH_MS = 60 * 1000;
export const AQUARIUM_CAMERA_BANNER_RADIUS = 20;
export const AQUARIUM_CAMERA_BANNER_PADDING = 10;
export const AQUARIUM_CAMERA_THUMB_SIZE = 56;
export const AQUARIUM_CAMERA_THUMB_RADIUS = 20;
export const AQUARIUM_CAMERA_THUMB_RADIUS_ACTIVE = 12;
export const AQUARIUM_CAMERA_LIVE_DOT_SIZE = 8;
export const AQUARIUM_CAMERA_BADGE_HEIGHT = 24;
export const AQUARIUM_CAMERA_BADGE_RADIUS = 8;
export const AQUARIUM_CAMERA_CHIP_HEIGHT = 28;
export const AQUARIUM_CAMERA_CHIP_RADIUS = 12;
export const AQUARIUM_CHIP_HEIGHT = 28;
export const AQUARIUM_CHIP_RADIUS = 14;
export const AQUARIUM_CHIP_MAX = 4;
export const DEFAULT_AQUARIUM_DEVICE_COLORS = {
  light_day: PALETTE.light,
  light_night: PALETTE.grid,
  pump: PALETTE.cool,
  heater: PALETTE.heat,
  co2: PALETTE.dryAuto,
  cleaning: PALETTE.cover,
  feeding: PALETTE.ok,
  camera: PALETTE.media,
} as const;

export const DEFAULT_UPDATES_RADIUS = RADIUS.card;
export const DEFAULT_UPDATES_ICON = "mdi:package-up";
export const DEFAULT_UPDATES_MAX_VISIBLE = 5;
export const DEFAULT_UPDATES_BACKUP_WARN_DAYS = 7;

export const UPDATES_COLOR_OK = "#81c784";
export const UPDATES_COLOR_AVAILABLE = "#85b7eb";
export const UPDATES_COLOR_ADDON = "#a58fe8";
export const UPDATES_COLOR_HACS = "#5dcaa5";
export const UPDATES_COLOR_FIRMWARE = "#f0a24a";
export const UPDATES_COLOR_REMOTE = "#8fa3b8";
export const UPDATES_COLOR_BACKUP_WARN = "#f0a24a";
export const UPDATES_COLOR_BACKUP_MISSING = "#e57368";

export const UPDATES_CHIP_HEIGHT = HEIGHT.chip;
export const UPDATES_CHIP_RADIUS = HEIGHT.chip / 2;
export const UPDATES_CORE_PADDING = 13;
export const UPDATES_CORE_RADIUS = 20;
export const UPDATES_CORE_ICON_SIZE = 38;
export const UPDATES_CORE_ICON_RADIUS = 16;
export const UPDATES_ROW_HEIGHT = HEIGHT.rowStandard;
export const UPDATES_ROW_RADIUS = RADIUS.row;
export const UPDATES_ROW_ICON_SIZE = 30;
export const UPDATES_ROW_ICON_RADIUS = 12;
export const UPDATES_TOGGLE_HEIGHT = 44;
export const UPDATES_TOGGLE_RADIUS = 16;
export const UPDATES_COMPACT_ROW_HEIGHT = 36;
export const UPDATES_COMPACT_ROW_RADIUS = 16;
// ---- M3 NAS Card ----------------------------------------------------
export const DEFAULT_NAS_RADIUS = RADIUS.card;
export const DEFAULT_NAS_ICON = "mdi:nas";
export const DEFAULT_NAS_MAX_VISIBLE = 4;
/** Percent full at which a volume turns amber / red. */
export const DEFAULT_NAS_DISK_WARN = 80;
export const DEFAULT_NAS_DISK_CRITICAL = 90;
/** Drive temperature considered warm / hot, in °C. */
export const DEFAULT_NAS_TEMP_WARN = 55;
export const DEFAULT_NAS_TEMP_CRITICAL = 65;

export const NAS_COLOR_OK = "#81c784";
export const NAS_COLOR_WARN = "#f0a24a";
export const NAS_COLOR_CRITICAL = "#e57368";
export const NAS_COLOR_OFFLINE = "#8fa3b8";
export const NAS_COLOR_ACCENT = "#85b7eb";

export const NAS_ROW_HEIGHT = 52;
export const NAS_ROW_RADIUS = 16;
export const NAS_ROW_RADIUS_ACTIVE = 12;
export const NAS_ICON_SIZE = 34;
export const NAS_ICON_RADIUS = 12;
export const NAS_ROW_GAP = 6;
export const NAS_TILE_RADIUS = 16;
export const NAS_TILE_PADDING = 10;
export const NAS_TOGGLE_HEIGHT = 44;
export const NAS_TOGGLE_RADIUS = 16;
export const DEFAULT_NAS_NOTIFY_DISK = 90;
/** How long Glances must stay silent before the NAS counts as offline. */
export const DEFAULT_NAS_OFFLINE_MINUTES = 10;

export const UPDATES_BUTTON_SIZE = 38;
export const UPDATES_BUTTON_RADIUS = 19;
/** Radius the install button morphs to while it runs. */
export const UPDATES_BUTTON_RADIUS_BUSY = 12;
export const UPDATES_PROGRESS_HEIGHT = 3;
/** How long an armed "are you sure?" button stays armed. */
export const UPDATES_CONFIRM_TIMEOUT_MS = 5000;

// Default display order; group_order may override it.
export const UPDATES_GROUP_ORDER = [
  "core", "os", "supervisor", "addon", "hacs", "firmware", "remote", "other",
] as const;

// Zigbee/device firmware flashing can brick hardware, so these are listed
// read-only by default and installed deliberately from the device page.
export const DEFAULT_UPDATES_NO_INSTALL: string[] = ["firmware"];

// ---- Supply card ----------------------------------------------------------
export const DEFAULT_SUPPLY_RADIUS = RADIUS.card;
export const DEFAULT_SUPPLY_ICON = "mdi:package-variant-closed";
export const DEFAULT_SUPPLY_PACK_SIZE = 24;
// Reference design: the hero header uses a slightly larger squircle than the
// shared 44px card-header, matching the cost/summary "hero" scale.
export const SUPPLY_HERO_ICON_SIZE = 46;
export const SUPPLY_HERO_ICON_RADIUS = 16;
export const SUPPLY_ROW_HEIGHT = HEIGHT.rowStandard;
export const SUPPLY_ROW_RADIUS = RADIUS.row;
export const SUPPLY_ICON_SIZE = 30;
export const SUPPLY_ICON_RADIUS = RADIUS.squircle30;
export const SUPPLY_ROW_GAP = SPACING.rowGap;
// Above this pack size a per-unit dot row stops being readable (dots get
// thinner than their gap), so the hero switches to a single filled bar.
export const SUPPLY_DOTS_MAX = 40;
export const SUPPLY_DOT_HEIGHT = 12;
export const SUPPLY_DOT_RADIUS = 4;
export const SUPPLY_DOT_GAP = 3;
export const SUPPLY_BAR_HEIGHT = 12;
export const SUPPLY_BAR_RADIUS = 6;
export const SUPPLY_ACTION_HEIGHT = 52;
export const SUPPLY_ACTION_GAP = 8;
export const SUPPLY_STEPPER_WIDTH = 56;
// Asymmetric stepper corners, mirrored left/right around the centre button —
// same shape language as the climate card's temperature stepper.
export const SUPPLY_STEPPER_RADIUS_OUTER = 28;
export const SUPPLY_STEPPER_RADIUS_INNER = 12;
export const SUPPLY_REFILL_RADIUS = 12;
export const SUPPLY_REFILL_RADIUS_ACTIVE = 20;
export const SUPPLY_REFILL_MORPH_MS = 400;
export const SUPPLY_REPEAT_MS = 300;
export const SUPPLY_COLOR_OK = PALETTE.home;
export const SUPPLY_COLOR_LOW = PALETTE.solar;
export const SUPPLY_COLOR_CRITICAL = PALETTE.heat;
export const SUPPLY_COLOR_UNAVAILABLE = PALETTE.off;
// Fractions of pack_size used when an item sets no explicit thresholds.
export const SUPPLY_LOW_FRACTION = 0.25;
export const SUPPLY_CRITICAL_FRACTION = 0.1;
// A floor of 1, not 3: with a floor of 3 every pack of 30 or fewer would sit
// at "critical" from the moment it is opened — a 4-filter pack would never
// leave the red state at all.
export const SUPPLY_CRITICAL_FLOOR = 1;
export const SUPPLY_DEFAULT_RATE_WINDOW_DAYS = 30;
// Below this many observed decrements the sample is too thin to extrapolate
// a range from, so the subtitle falls back to a plain "{n} of {max}".
export const SUPPLY_MIN_EVENTS = 3;
// Three taps on "−" in one sitting satisfy MIN_EVENTS but span minutes, and
// dividing by minutes yields a rate of hundreds per day. An estimate needs to
// have watched for at least this long before it means anything.
export const SUPPLY_MIN_SPAN_DAYS = 2;
// The largest drop that still counts as use. A tablet, a pod or a filter goes
// one or two at a time; a counter set from 46 to 25 by hand is a correction,
// and counting it as 21 used at once promised a fresh pack of 60 "5 days".
export const SUPPLY_MAX_USE_STEP = 2;
// Consumption shifts over days, not minutes; the counter value itself already
// updates live via hass, so re-reading history hourly is more than enough.
export const SUPPLY_RATE_REFRESH_MS = 60 * 60 * 1000;
// Hero swap: rows glide to their new slot while the new hero fades in. Shares
// the suite's FLIP duration so reordering feels the same across every card.
export const SUPPLY_FLIP_DURATION_MS = DURATION_MS.flip;
export const SUPPLY_CHIP_RADIUS = RADIUS.chip;

// ---- Todo card ------------------------------------------------------------
export const DEFAULT_TODO_RADIUS = RADIUS.card;
export const DEFAULT_TODO_ICON = "mdi:cart-outline";
export const DEFAULT_TODO_ACCENT = PALETTE.dryAuto;
export const TODO_HEADER_ICON_SIZE = 44;
export const TODO_HEADER_ICON_RADIUS = RADIUS.squircle44;
export const TODO_COUNT_CHIP_SIZE = 30;
export const TODO_COUNT_CHIP_RADIUS = RADIUS.chip;
// Input field and its add button share a height so the row reads as one unit.
export const TODO_INPUT_HEIGHT = 50;
export const TODO_INPUT_RADIUS = 25;
export const TODO_INPUT_RADIUS_FOCUS = 16;
export const TODO_ADD_BUTTON_SIZE = 50;
export const TODO_ADD_BUTTON_RADIUS = 16;
export const TODO_ADD_BUTTON_RADIUS_ACTIVE = 12;
export const TODO_ROW_HEIGHT = HEIGHT.rowStandard;
export const TODO_ROW_RADIUS = RADIUS.row;
export const TODO_ROW_GAP = SPACING.rowGap;
export const TODO_CHECK_SIZE = 24;
// The checkbox morphs from a ring (circle) to a filled squircle when ticked.
export const TODO_CHECK_RADIUS_OPEN = 12;
export const TODO_CHECK_RADIUS_DONE = 8;
export const TODO_CHECK_MORPH_MS = 350;
export const TODO_TOGGLE_HEIGHT = 42;
export const TODO_TOGGLE_RADIUS = 16;
export const TODO_TOGGLE_RADIUS_OPEN = 12;
export const TODO_DONE_ROW_HEIGHT = 40;
export const TODO_DONE_ROW_RADIUS = 16;
export const TODO_QUICK_CHIP_HEIGHT = 30;
export const TODO_QUICK_CHIP_RADIUS = RADIUS.chip;
export const TODO_QUICK_CHIP_RADIUS_ACTIVE = 8;
export const TODO_QUICK_MORPH_MS = 400;
export const TODO_DEFAULT_MAX_QUICK_ADD = 4;
// How long "clear completed" stays armed after the first tap before it
// quietly disarms itself again.
export const TODO_CLEAR_ARM_MS = 4000;
// Long press to rename. Long enough not to fire on a normal tap-to-tick,
// short enough not to feel like the card is ignoring you.
export const TODO_LONG_PRESS_MS = 500;

// ---- Time card ------------------------------------------------------------
export const DEFAULT_TIME_RADIUS = RADIUS.card;
export const DEFAULT_TIME_ICON = "mdi:clock-outline";
export const DEFAULT_TIME_ACCENT = PALETTE.home;
export const DEFAULT_TIME_MINUTE_STEP = 5;
export const TIME_MINUTE_STEPS = [1, 5, 10, 15, 30] as const;
export const TIME_HEADER_ICON_SIZE = 44;
export const TIME_HEADER_ICON_RADIUS = RADIUS.squircle44;
// Stepper column: a short button, a tall value field, a short button. The
// outer corners stay round while the inner ones tuck in, so the three read as
// one control rather than three separate buttons.
export const TIME_FIELD_WIDTH = 62;
export const TIME_FIELD_HEIGHT = 62;
export const TIME_FIELD_RADIUS = 20;
export const TIME_STEP_BUTTON_HEIGHT = 30;
export const TIME_STEP_RADIUS_OUTER = 15;
export const TIME_STEP_RADIUS_INNER = 8;
export const TIME_DIGIT_FONT_SIZE = 30;
export const TIME_SEPARATOR_FONT_SIZE = 26;
export const TIME_APPLY_HEIGHT = 46;
export const TIME_APPLY_RADIUS = 23;
export const TIME_APPLY_RADIUS_ACTIVE = 16;
export const TIME_APPLY_MORPH_MS = 400;
// Long press: steady at first, then faster once it is clearly a hold rather
// than a slow tap.
export const TIME_REPEAT_MS = 300;
export const TIME_REPEAT_FAST_MS = 120;
export const TIME_REPEAT_FAST_AFTER = 3;
// Below this width the 62px fields crowd the separator out.
export const TIME_NARROW_BREAKPOINT = 280;
export const TIME_FIELD_WIDTH_NARROW = 52;
// Typing digits into a field: how long a half-entered number waits for its
// second digit before it stands on its own.
export const TIME_DIGIT_BUFFER_MS = 900;
export const TIME_INSTANT_DEBOUNCE_MS = 800;
// Compact variant: header on the left, a minus/value/plus unit on the right.
// Outer corners round, inner ones tucked in, same shape logic as the stepper.
export const TIME_COMPACT_BUTTON_WIDTH = 38;
export const TIME_COMPACT_HEIGHT = 44;
export const TIME_COMPACT_RADIUS_OUTER = 22;
export const TIME_COMPACT_RADIUS_INNER = 9;
export const TIME_COMPACT_VALUE_FONT_SIZE = 20;
export const TIME_PRESET_HEIGHT = 34;
export const TIME_PRESET_RADIUS = 17;
export const TIME_PRESET_RADIUS_ACTIVE = 12;
// The compact variant defaults to a bigger jump: it is the "set it roughly"
// layout, where 5-minute steps would mean a lot of tapping.
export const DEFAULT_TIME_MINUTE_STEP_COMPACT = 15;
// Wheel variant: a 132px window over 40px entries, so three are visible and
// the middle one sits in the selection band. The 46px pads above and below
// let the first and last entry reach that band.
export const TIME_WHEEL_HEIGHT = 132;
export const TIME_WHEEL_RADIUS = 20;
export const TIME_WHEEL_ITEM_HEIGHT = 40;
export const TIME_WHEEL_PAD = 46;
export const TIME_WHEEL_BAND_RADIUS = 16;
export const TIME_WHEEL_ACTIVE_FONT_SIZE = 22;
export const TIME_WHEEL_IDLE_FONT_SIZE = 20;
// How long the wheel must sit still before its position counts as a choice.
export const TIME_WHEEL_SETTLE_MS = 140;
// Counter card: the inline "correct the reading" editor.
export const COUNTER_ADJUST_HEIGHT = 44;
export const COUNTER_ADJUST_RADIUS = 16;

// ---- Occupancy card -------------------------------------------------------
export const DEFAULT_OCCUPANCY_RADIUS = RADIUS.card;
export const DEFAULT_OCCUPANCY_ICON = "mdi:motion-sensor";
export const DEFAULT_OCCUPANCY_ACCENT = PALETTE.dryAuto;
// A dead presence sensor is worth more attention than a quiet room, so these
// strip patterns only tidy the common vendor prefixes/suffixes.
export const DEFAULT_OCCUPANCY_NAME_STRIP = [
  "^Präsenzsensor \\d+ ?",
  " Occupancy$",
  " Bewegung$",
];
export const OCCUPANCY_HEADER_ICON_SIZE = 44;
export const OCCUPANCY_TOGGLE_HEIGHT = HEIGHT.toggle;
export const OCCUPANCY_TOGGLE_RADIUS = RADIUS.row;
export const OCCUPANCY_HEADER_ICON_RADIUS = RADIUS.squircle44;
export const OCCUPANCY_ROW_RADIUS = RADIUS.row;
export const OCCUPANCY_ROW_RADIUS_ACTIVE = RADIUS.rowActive;
export const OCCUPANCY_ROW_PADDING_Y = 11;
export const OCCUPANCY_ROW_PADDING_X = 12;
export const OCCUPANCY_ROW_GAP = SPACING.rowGap;
export const OCCUPANCY_ICON_SIZE = 36;
export const OCCUPANCY_ICON_RADIUS = 12;
// The live dot that marks an occupied room, and its breathing animation.
export const OCCUPANCY_DOT_SIZE = 9;
export const OCCUPANCY_PULSE_MS = 2000;
export const OCCUPANCY_TINT_OCCUPIED = TINT.subtle;
export const OCCUPANCY_TINT_FREE = TINT.faint;
/**
 * Ink for anything drawn on a row — a timeline segment, the well behind the
 * room icon — mixed into that row rather than into the card behind it.
 *
 * The segment used to be 7% ink over the card while the row was 5% over the
 * same card — two points apart, which is nothing in any theme, and inverted on
 * an occupied row at 9%: the marks came out lighter than what they lay on.
 * Building on the row instead makes the distance a fixed one, whatever the row
 * is doing and whatever the theme mixes underneath.
 */
export const OCCUPANCY_TINT_ON_ROW = TINT.low;
export const OCCUPANCY_CHIP_RADIUS = RADIUS.chip;
export const DEFAULT_OCCUPANCY_TIMELINE_HOURS = 3;
export const DEFAULT_OCCUPANCY_TIMELINE_SEGMENTS = 24;
export const OCCUPANCY_TIMELINE_HOURS_MIN = 1;
export const OCCUPANCY_TIMELINE_HOURS_MAX = 24;
export const OCCUPANCY_SEGMENT_HEIGHT = 14;
export const OCCUPANCY_SEGMENT_RADIUS = 3;
export const OCCUPANCY_SEGMENT_GAP = 2;
export const OCCUPANCY_SEGMENT_FADED_OPACITY = 0.6;
// State changes are pushed by hass, but "seit 12 Min." only stays honest if
// the card re-renders on its own as the clock moves.
export const OCCUPANCY_TICK_MS = 60000;

// ---- Cover card -----------------------------------------------------------
export const DEFAULT_COVER_RADIUS = RADIUS.card;
export const DEFAULT_COVER_ACCENT = PALETTE.cover;
export const COVER_TILT_STEP = 15;
export const COVER_POSITION_THROTTLE_MS = 200;
export const COVER_DRAG_SETTLE_MS = 600;
export const COVER_MIN_FEEDBACK_MS = 1400;
// Cover supported_features bit flags (from HA's CoverEntityFeature).
export const COVER_FEATURE = {
  OPEN: 1,
  CLOSE: 2,
  SET_POSITION: 4,
  STOP: 8,
  OPEN_TILT: 16,
  CLOSE_TILT: 32,
  STOP_TILT: 64,
  SET_TILT_POSITION: 128,
} as const;
// device_class -> icon (open state); a "-closed" variant is not used, the
// preview carries the open/closed signal.
export const COVER_DEVICE_ICONS: Record<string, string> = {
  shutter: "mdi:window-shutter",
  blind: "mdi:blinds-horizontal",
  curtain: "mdi:curtains",
  awning: "mdi:awning-outline",
  shade: "mdi:roller-shade",
  garage: "mdi:garage",
  gate: "mdi:gate",
  door: "mdi:door",
  window: "mdi:window-closed-variant",
};
export const DEFAULT_COVER_ICON = "mdi:window-shutter";

// ---- Leak card ------------------------------------------------------------
export const DEFAULT_LEAK_RADIUS = RADIUS.card;
export const DEFAULT_LEAK_ACCENT = PALETTE.ok;
export const LEAK_ALARM_COLOR = PALETTE.heat;
export const LEAK_STALE_COLOR = PALETTE.solar;
export const DEFAULT_LEAK_STALE_HOURS = 24;
export const DEFAULT_LEAK_BATTERY_WARN = 40;
export const DEFAULT_LEAK_BATTERY_CRITICAL = 20;
export const LEAK_ROW_HEIGHT = 52;
export const LEAK_ROW_RADIUS = RADIUS.row;
export const LEAK_ROW_RADIUS_ACTIVE = RADIUS.rowActive;
export const LEAK_ICON_SIZE = 32;
export const LEAK_ICON_RADIUS = RADIUS.squircle32;
export const LEAK_ROW_GAP = SPACING.rowGap;
export const LEAK_TICK_MS = 60000;
// How long the shut-off button stays armed after the first tap, when
// confirm_shutoff is on.
/** How long a sent shut-off counts while the valve still reports open. */
export const LEAK_SHUTOFF_ANSWER_MS = 30_000;
/** The same for a valve that reports nothing usable. */
export const LEAK_SHUTOFF_UNKNOWN_MS = 10 * 60_000;
export const LEAK_ARM_TIMEOUT_MS = 4000;
export const LEAK_DEFAULT_NAME_STRIP = [
  " Feuchte$",
  " Water Leak$",
  " Moisture$",
  " Wassermelder$",
  " Leak$",
];
// device_class-ish icons keyed by name hints for common leak spots.
export const LEAK_ICON_RULES: Array<[RegExp, string]> = [
  [/sp(ü|ue)le|k(ü|ue)che|kitchen|sink/i, "mdi:silverware-fork-knife"],
  [/wasch(?!becken|tisch)|washing|laundry/i, "mdi:washing-machine"],
  [/heiz|boiler|heating|furnace/i, "mdi:fire"],
  [/dusche|shower|bad|bath/i, "mdi:shower"],
  [/toilette|wc|toilet/i, "mdi:toilet"],
  [/keller|basement/i, "mdi:home-floor-b"],
  [/sp(ü|ue)lmaschine|dishwasher/i, "mdi:dishwasher"],
];
export const DEFAULT_LEAK_ICON = "mdi:water-outline";

// ---- Waste card -----------------------------------------------------------
export const DEFAULT_WASTE_RADIUS = RADIUS.card;
export const WASTE_TIMELINE_DAYS = 14;
/** Diameter of a collection dot on the timeline. The dots are placed by
 * percentage along the track, so the first and the last one would hang half
 * their width over the ends; the renderer pulls them back in by this radius
 * and the CSS has to agree with it. */
export const WASTE_TIMELINE_DOT_PX = 15;
/** Compact layouts: the bin's icon well, and the tile's height. */
export const WASTE_COMPACT_ICON_PX = 44;
export const WASTE_TILE_MIN_HEIGHT_PX = 160;
/** While a reminder is escalating the hero stops wearing the bin's own colour
 * and wears this instead. A grey Restmüll bin gave "put it out now" a grey
 * wash, which is the one thing that message must not look like. The bin's
 * colour stays on the hero icon, so the card still says *which* bin. */
export const WASTE_ESCALATE_COLOR = PALETTE.heat;
// How far ahead a calendar is read. Longer than the timeline on purpose: a bin
// on a four-week cycle would otherwise be missing from the list entirely for
// most of the month, where a day-count sensor always knows its next date.
export const WASTE_CALENDAR_LOOKAHEAD_DAYS = 70;
export const WASTE_REMINDER_OFFSET = 1;
/** After a calendar that did not answer. */
export const WASTE_CALENDAR_RETRY_MS = 60_000;
export const WASTE_REMINDER_TIME = "18:00";
export const WASTE_TICK_MS = 60000;
export const DEFAULT_WASTE_ICON = "mdi:trash-can-outline";
export const DEFAULT_WASTE_COLOR = "#9fb0c0";
export const WASTE_DEFAULT_NAME_STRIP = [
  " Abfuhr$",
  " Collection$",
  " Waste$",
  " Tonne$",
];
// Name -> icon / default colour for the common German waste streams.
export const WASTE_ICON_RULES: Array<[RegExp, string]> = [
  [/(alt)?papier|paper|karton|carton/i, "mdi:newspaper-variant-outline"],
  [/bio|organi|grüngut|gruengut|compost|gft|tuinafval/i, "mdi:leaf"],
  [/rest(müll|muell|afval)?|general|r(e|é)sidu|schwarz|ménagers|menagers/i, "mdi:trash-can-outline"],
  [/wertstoff|gelb|plastik|plastic|verpackung|recycl|lvp|pmc/i, "mdi:recycle"],
  [/glas|glass|verre/i, "mdi:bottle-soda-outline"],
  [/sperrm(ü|ue)ll|bulk|encombrant|grofvuil/i, "mdi:sofa-outline"],
];
export const WASTE_COLOR_RULES: Array<[RegExp, string]> = [
  [/(alt)?papier|paper|karton|carton/i, "#6ba7dc"],
  [/bio|organi|grüngut|gruengut|compost|gft|tuinafval/i, "#81c784"],
  [/rest(müll|muell|afval)?|general|r(e|é)sidu|schwarz|ménagers|menagers/i, "#888780"],
  [/wertstoff|gelb|plastik|plastic|verpackung|recycl|lvp|pmc/i, "#f0c46e"],
  [/glas|glass|verre/i, "#7bc4b0"],
  [/sperrm(ü|ue)ll|bulk|encombrant|grofvuil/i, "#b8946a"],
];

// ---------------------------------------------------------------------------
// M3 Clock Card
// ---------------------------------------------------------------------------

export const DEFAULT_CLOCK_RADIUS = RADIUS.card;
/** Blue, matching the reference designs' hour tiles. */
export const DEFAULT_CLOCK_ACCENT = PALETTE.home;
/** Warm amber for the minute pair, the second colour in the reference. */
export const DEFAULT_CLOCK_SECONDARY = PALETTE.light;

export const CLOCK_SIZE_MIN = 0.7;
export const CLOCK_SIZE_MAX = 1.5;

// ---- tiles style
export const CLOCK_TILE_WIDTH = 104;
export const CLOCK_TILE_HEIGHT = 108;
export const CLOCK_TILE_RADIUS = 30;
export const CLOCK_TILE_DIGIT_SIZE = 54;
/** Tint percentages, applied through tintOn so they resolve against the card
 *  surface in both themes rather than against whatever sits behind it. */
export const CLOCK_TILE_ACCENT_TINT = TINT.container;
export const CLOCK_TILE_NEUTRAL_TINT = TINT.subtle;
export const CLOCK_COLON_SIZE = 7;
export const CLOCK_COLON_RADIUS = 2;
export const CLOCK_COLON_DIM = 0.25;
export const CLOCK_SECONDS_BAR_HEIGHT = 6;
export const CLOCK_SECONDS_BAR_RADIUS = 3;
export const CLOCK_SECONDS_TRACK_TINT = TINT.subtle;
/** Roll animation: the outgoing digit leaves, the incoming one follows late. */
export const CLOCK_ROLL_MS = 400;
export const CLOCK_ROLL_DELAY_MS = 200;

// ---- narrow layout
/** Below this the tiles shrink; measured against the card, not the viewport. */
export const CLOCK_NARROW_PX = 240;
export const CLOCK_TILE_WIDTH_NARROW = 84;
export const CLOCK_TILE_HEIGHT_NARROW = 88;

// ---- shape motion
/** Radians per second, not per frame: a 120Hz display must not spin twice as
 *  fast as a 60Hz one. */
export const CLOCK_SHAPE_SPEED_RAD_S = { slow: 0.12, normal: 0.24, fast: 0.5 } as const;

/** A jump larger than this means standby or a DST change, not the clock
 *  advancing — recompute rather than animate across it. */
export const CLOCK_TIME_JUMP_MS = 120_000;

// ---- shapes style
export const CLOCK_CELL = 72;
export const CLOCK_CELL_NARROW = 56;
export const CLOCK_CELL_DIGIT = 46;
/** Negative: the two digits of a pair overlap so "14" reads as one number
 *  rather than as two separate badges. */
export const CLOCK_DIGIT_OVERLAP = -12;
export const CLOCK_DIGIT_OVERLAP_MIN = -20;
export const CLOCK_DIGIT_OVERLAP_MAX = 0;
export const CLOCK_PAIR_GAP = 7;
export const CLOCK_SHAPES_MINUTE_TINT = TINT.container;
export const CLOCK_DIGIT_POP_MS = 260;

// ---- lockscreen style
export const CLOCK_LOCK_DIGIT = 78;
export const CLOCK_LOCK_DIGIT_NARROW = 56;
export const CLOCK_LOCK_STROKE = 2;
export const CLOCK_LOCK_DECOR = 86;
export const CLOCK_LOCK_DECOR_OPACITY = 0.5;

// ---- scallop style
export const CLOCK_DIAL = 200;
export const CLOCK_DIAL_OUTER_TINT = TINT.medium;
export const CLOCK_DIAL_INNER_TINT = TINT.subtle;
export const CLOCK_HAND_HOUR = 11;
export const CLOCK_HAND_MINUTE = 7;
export const CLOCK_TICK_MAJOR_R = 4.5;
export const CLOCK_TICK_MINOR_R = 2.2;
export const CLOCK_TICK_MAJOR_OPACITY = 0.7;
export const CLOCK_TICK_MINOR_OPACITY = 0.25;
export const CLOCK_HUB_R = 8;
export const CLOCK_SECOND_FLOWER_R = 9;

// ---- ring style
export const CLOCK_RING_SEGMENTS = 60;
export const CLOCK_RING_OUTER = 88;
export const CLOCK_RING_INNER = 78;
export const CLOCK_RING_STROKE = 4;
export const CLOCK_RING_TRACK_TINT = TINT.subtle;
export const CLOCK_RING_PAST_OPACITY = 0.75;
export const CLOCK_RING_TIME_SIZE = 34;
export const CLOCK_RING_SECONDS_SIZE = 13;
export const CLOCK_RING_DRAIN_MS = 400;

/** Clearance between a lobed shape's outermost lobe and its cell, so two
 *  neighbours never touch and none of them clips the card edge. */
export const CLOCK_SHAPE_MARGIN = 3;

/** Left inset for the lockscreen block. Flush against the card padding the
 *  digits read as if they had slipped off the edge. */
export const CLOCK_LOCK_INSET = 16;

// ---- clock extras
export const CLOCK_CHIP_HEIGHT = 26;
export const CLOCK_CHIP_RADIUS = 13;
export const CLOCK_CHIP_TINT = TINT.low;
/** An alarm further out than this is not what the card is for. */
export const CLOCK_ALARM_HORIZON_MS = 24 * 60 * 60 * 1000;
export const CLOCK_PROGRESS_HEIGHT = 5;
export const CLOCK_PROGRESS_RADIUS = 3;
export const CLOCK_PROGRESS_TINT = TINT.subtle;

// ---- status card -----------------------------------------------------------
export const DEFAULT_STATUS_RADIUS = RADIUS.card;
// The theme's primary colour, as the heading card beside it (#44). It was the
// house blue until 2.8, which next to a heading card on a Material You theme
// put two different blues side by side.
export const DEFAULT_STATUS_ACCENT = "primary";
export const DEFAULT_STATUS_ICON = "mdi:information-outline";

/** Semantic colours the built-in presets map onto. */
export const STATUS_COLOR_GOOD = PALETTE.ok;
export const STATUS_COLOR_BAD = PALETTE.heat;
export const STATUS_COLOR_WARN = PALETTE.light;

/** How much of the item colour washes the card (hero) and a tile (grid). */
export const STATUS_CARD_TINT = TINT.low;
export const STATUS_TILE_TINT = TINT.subtle;
export const STATUS_ICON_TINT = TINT.container;
export const STATUS_CHIP_TINT = TINT.medium;

// Hero
export const STATUS_HERO_ICON = 34;
export const STATUS_HERO_ICON_RADIUS = 12;
export const STATUS_HERO_LABEL_SIZE = 12;
export const STATUS_BADGE = 52;
export const STATUS_BADGE_RADIUS = 20;
/** The badge morphs to this on a state change, so the switch is felt. */
export const STATUS_BADGE_RADIUS_MORPH = 28;
export const STATUS_BADGE_MORPH_MS = 420;
export const STATUS_SECONDARY_SIZE = 11;

// Value sizing. "auto" walks down this ladder as the text gets longer, because
// a 40px setting that fits "8.412" turns "Wird geliefert" into two clipped
// lines. The thresholds are character counts of the *formatted* value.
export const STATUS_VALUE_SIZE_NUMBER = FONT.heroValueLarge;
export const STATUS_VALUE_SIZE_TEXT = FONT.heroValue;
export const STATUS_VALUE_SIZE_LONG = 26;
export const STATUS_VALUE_LONG_CHARS = 12;
export const STATUS_VALUE_LETTER_SPACING = -1.2;
/** Unit and suffix, as a share of the value size they sit next to. */
export const STATUS_UNIT_RATIO = 0.4;

// Trend chip
export const STATUS_TREND_HEIGHT = 24;
export const STATUS_TREND_RADIUS = 8;
export const STATUS_TREND_DEFAULT_HOURS = 24;
/** Below this the two values count as unchanged — a 0.2% "rise" is noise. */
export const STATUS_TREND_DEADBAND_PCT = 1;

// Grid
export const STATUS_GRID_MIN = 96;
export const STATUS_GRID_GAP = 7;
export const STATUS_TILE_RADIUS = 16;
export const STATUS_TILE_RADIUS_ACTIVE = 10;
export const STATUS_TILE_MORPH_MS = DURATION_MS.roll;
export const STATUS_TILE_ICON = 24;
export const STATUS_TILE_ICON_RADIUS = 8;
export const STATUS_TILE_VALUE_SIZE = 18;
export const STATUS_TILE_LABEL_SIZE = 11;

// Row
export const STATUS_ROW_HEIGHT = HEIGHT.rowStandard;
export const STATUS_ROW_RADIUS = RADIUS.row;

/** Under this width the hero drops a size step and the grid goes one column. */
export const STATUS_NARROW_PX = 200;

// ---- heading card ----------------------------------------------------------
// Deliberately no radius or glass constants: this card draws no card at all.
// The theme's primary colour, as the button and nav cards it sits between. It
// was the suite's house blue until 2.6, which put a blue icon in a row of
// green ones on any theme whose primary is not blue.
export const DEFAULT_HEADING_COLOR = "primary";
export const DEFAULT_HEADING_ICON = "mdi:format-title";
export const HEADING_ICON = 30;
export const HEADING_ICON_RADIUS = 12;
export const HEADING_ICON_GLYPH = 16;
export const HEADING_ICON_TINT = TINT.container;
export const HEADING_TITLE_SIZE = 15;
export const HEADING_TITLE_SIZE_MIN = 12;
export const HEADING_TITLE_SIZE_MAX = 22;

export const HEADING_BADGE_HEIGHT = 24;
export const HEADING_BADGE_RADIUS = 8;
export const HEADING_BADGE_TINT = TINT.container;

export const HEADING_ACTION_HEIGHT = 30;
export const HEADING_ACTION_RADIUS = 15;
export const HEADING_ACTION_RADIUS_ACTIVE = 8;
export const HEADING_ACTION_TINT = TINT.subtle;
export const HEADING_ACTION_FEEDBACK_MS = 500;

export const HEADING_ARROW = 26;
export const HEADING_ARROW_RADIUS = 8;
export const HEADING_ARROW_RADIUS_COLLAPSED = 12;
export const HEADING_ARROW_TINT = TINT.faint;
export const HEADING_COLLAPSE_MS = 350;

export const HEADING_RULE_STUB = 14;
export const HEADING_RULE_HEIGHT = 2;
/** Mixed from the text colour, not from white: 18% white is invisible on a
 *  light theme, and the rule would vanish exactly where it is most needed. */
/**
 * Deliberately off the tint scale the rest of the suite uses (6–22). Those are
 * all *backgrounds behind an icon*, where the icon carries the contrast and the
 * fill only has to hint. A divider rule has nothing on top of it: it is the
 * graphic, so it has to reach the 3:1 non-text target on its own. 18 gave
 * 1.78:1 on a dark card and 1.43:1 on a light one — invisible, as reported.
 * 52 gives 5.47:1 and 3.30:1, landing on mid grey in both themes.
 */
export const HEADING_RULE_TINT = 52;

/** Below this the action button drops its label and keeps only the icon. */
export const HEADING_NARROW_PX = 260;

// ---- room card -------------------------------------------------------------
export const DEFAULT_ROOM_RADIUS = RADIUS.card;
/** Columns the cards inside a room card are laid out in. */
export const DEFAULT_ROOM_CARD_COLUMNS = 2;

/**
 * Card types the room card's editor can build from an entity alone.
 *
 * Not a limit on what a room card can hold — it renders any Lovelace card, and
 * each one gets its own editor once it is in the list. This is only what the
 * picker knows how to create in one step.
 */
export const ROOM_NESTED_CARD_TYPES = [
  { type: "custom:m3-button-card", label: "editor_room_card_type_button" },
  { type: "custom:m3-light-card", label: "editor_room_card_type_light" },
  { type: "custom:m3-cover-card", label: "editor_room_card_type_cover" },
  { type: "custom:m3-media-card", label: "editor_room_card_type_media" },
  {
    type: "custom:m3-climate-card-mini",
    label: "editor_room_card_type_climate_mini",
  },
  {
    type: "custom:m3-humidifier-card-mini",
    label: "editor_room_card_type_humidifier_mini",
  },
  {
    type: "custom:m3-status-card",
    label: "editor_room_card_type_status",
  },
] as const;
/**
 * A room is not a kind of data with a colour of its own — it is a place, and
 * the dashboard's own accent is the honest default. Under a Material You theme
 * that is the tone generated from the wallpaper, which is why a fixed blue read
 * as the one thing on the dashboard that had not been told about the theme.
 */
export const DEFAULT_ROOM_ACCENT = "primary";
export const ROOM_PRESENCE_COLOR = PALETTE.dryAuto;

export const ROOM_HEADER_ICON = 56;
/** area_picture: banner (#43) — the photo band across the top. */
export const ROOM_BANNER_HEIGHT = 112;
export const ROOM_HEADER_ICON_RADIUS = RADIUS.squircle56;
/**
 * Below this card width (a half-width slot on a phone) the header is
 * rearranged: the frame's 44px icon, and the fold pill moves under the name
 * in place of the subtitle, so the name has the row to itself (#43).
 */
export const ROOM_NARROW_WIDTH = 260;
export const ROOM_HEADER_ICON_NARROW = 44;
export const ROOM_HEADER_ICON_RADIUS_NARROW = RADIUS.squircle44;
export const ROOM_DOT = 10;
export const ROOM_DOT_PULSE_MS = 2200;

export const ROOM_CHIP_HEIGHT = HEIGHT.chip;
export const ROOM_CHIP_RADIUS = RADIUS.chip;
export const ROOM_CHIP_TINT = TINT.subtle;
/** The chips a folded header shows (folded_sensors), two to a column beside the name. */
export const ROOM_PEEK_CHIP_HEIGHT = 24;
/** Watts under which the power chip says nothing worth the room it takes. */
export const ROOM_POWER_THRESHOLD = 5;

export const ROOM_TILE_MIN = 74;
export const ROOM_TILE_GAP = 7;
export const ROOM_TILE_RADIUS = 16;
export const ROOM_TILE_RADIUS_ACTIVE = 12;
export const ROOM_TILE_TINT_ACTIVE = TINT.low;
export const ROOM_TILE_TINT_IDLE = TINT.faint;
export const ROOM_TILE_ICON = 36;
export const ROOM_TILE_ICON_RADIUS = 12;
export const ROOM_TILE_ICON_TINT_IDLE = TINT.low;
export const ROOM_TILE_MORPH_MS = DURATION_MS.roll;

/** Card wash and border while the room is occupied. */
export const ROOM_PRESENCE_TINT = TINT.faint;
export const ROOM_PRESENCE_BORDER = 25;

/** How long a press counts as a hold rather than a tap. */
export const ROOM_HOLD_MS = 500;

export interface RoomCategoryDef {
  domain: string;
  icon: string;
  color: string;
  /** Which service a tap uses. "none" means the tap opens more-info instead —
   *  a lock and a vacuum have no meaningful toggle, and inventing one would be
   *  the card guessing at something a person would rather decide. */
  toggle: "homeassistant" | "cover" | "none";
}

/** The built-in categories, in their default order. */
export const ROOM_CATEGORIES: RoomCategoryDef[] = [
  { domain: "light", icon: "mdi:lightbulb", color: PALETTE.light, toggle: "homeassistant" },
  { domain: "fan", icon: "mdi:fan", color: PALETTE.cool, toggle: "homeassistant" },
  { domain: "humidifier", icon: "mdi:air-humidifier", color: PALETTE.dryAuto, toggle: "homeassistant" },
  { domain: "climate", icon: "mdi:thermostat", color: PALETTE.home, toggle: "homeassistant" },
  { domain: "media_player", icon: "mdi:speaker", color: PALETTE.media, toggle: "homeassistant" },
  { domain: "cover", icon: "mdi:window-shutter", color: PALETTE.cover, toggle: "cover" },
  { domain: "switch", icon: "mdi:power-plug", color: "#d6a86f", toggle: "homeassistant" },
  { domain: "vacuum", icon: "mdi:robot-vacuum", color: PALETTE.fan, toggle: "none" },
  { domain: "lock", icon: "mdi:lock", color: PALETTE.heat, toggle: "none" },
];

/** A domain the user added via `extra_domains` gets this, so it still renders. */
export const ROOM_FALLBACK_CATEGORY: Omit<RoomCategoryDef, "domain"> = {
  icon: "mdi:shape-outline",
  color: PALETTE.home,
  toggle: "homeassistant",
};

// ---- room card: the device picker -------------------------------------------
export const ROOM_SHEET_RADIUS = 28;
export const ROOM_SHEET_ROW_HEIGHT = 52;
export const ROOM_SHEET_ROW_RADIUS = 16;
export const ROOM_SHEET_ROW_TINT = TINT.faint;
export const ROOM_SHEET_ICON = 32;
export const ROOM_SHEET_ICON_RADIUS = 12;
export const ROOM_SHEET_MS = 240;
/** Above this many devices the list scrolls rather than growing the sheet. */
export const ROOM_SHEET_MAX_HEIGHT = 60;

/** How many elements the search for a docked bar is willing to look at. */
export const DOCK_SCAN_BUDGET = 4000;
/** A docked bar has to cover at least this share of the window's width. */
export const DOCK_MIN_WIDTH_SHARE = 0.34;
/** And at most this share of its height — above that it is a layer, not a bar. */
export const DOCK_MAX_HEIGHT_SHARE = 0.5;
/** How deep the scan for the entities behind manual cards nests. */
export const ROOM_CARD_SCAN_DEPTH = 4;
/** Air left around a card that has been scrolled into view. */
export const ROOM_SCROLL_MARGIN = 8;
/**
 * How long the scroll to a freshly opened card takes.
 *
 * The browser's own `behavior: "smooth"` picks a duration from the distance and
 * is generous about it — half a second and more on a long dashboard, which
 * reads as the page taking its time about a tap that was already answered. This
 * is short enough to feel like a response and long enough to stay a movement
 * the eye can follow, so nobody loses track of where the card went.
 */
export const ROOM_SCROLL_MS = 240;
/** The slowest `scroll_duration` the editor will offer. */
export const ROOM_SCROLL_MAX_MS = 1500;
export const ROOM_ARROW = HEADING_ARROW;
export const ROOM_ARROW_RADIUS = HEADING_ARROW_RADIUS;
export const ROOM_ARROW_RADIUS_FOLDED = HEADING_ARROW_RADIUS_COLLAPSED;
export const ROOM_ARROW_TINT = HEADING_ARROW_TINT;

/** The thermostat sheet the climate overview opens on a room tap. */
export const CLIMATE_SHEET_MS = ROOM_SHEET_MS;

// ---- m3-inbox-card ----------------------------------------------------------

export const DEFAULT_INBOX_RADIUS = RADIUS.card;
export const DEFAULT_INBOX_ICON = "mdi:inbox-full-outline";
export const DEFAULT_INBOX_MAX_ITEMS = 5;
/** Between two rows of the connected list. */
export const INBOX_ROW_GAP = SPACING.rowGap / 2;
/** The shape that says how urgent an entry is. */
export const INBOX_SHAPE = 40;
export const INBOX_BUTTON_HEIGHT = 48;
export const INBOX_MORE_HEIGHT = 44;
export const INBOX_PILL_HEIGHT = 36;
/** A message taller than this is cut at INBOX_CLAMP_PX, with a button for the rest. */
export const INBOX_LONG_PX = 260;
export const INBOX_CLAMP_PX = 204;
/** In the stack: three lines, and the height the pile keeps from entry to entry. */
export const INBOX_STACK_TEXT_PX = 62;
export const INBOX_STACK_HEIGHT = 232;
/** How long "Undo" is there; a notification is deleted only after it. */
export const INBOX_UNDO_MS = 6000;
/** How long an entry whose reason has ended says so. */
export const INBOX_LINGER_MS = 2500;
/** A button's call that ends nothing gives the button back after this. */
export const INBOX_BUSY_MS = 10_000;
/** An urgent entry that was put away comes back after this if it still stands. */
export const INBOX_URGENT_HIDE_MS = 3_600_000;
export const INBOX_HISTORY_DAYS = 10;

// ---- m3-schedule-card -------------------------------------------------------

export const DEFAULT_SCHEDULE_RADIUS = RADIUS.card;
export const DEFAULT_SCHEDULE_ICON = "mdi:calendar-clock";
export const DEFAULT_SCHEDULE_STEP = 15;
export const DEFAULT_SCHEDULE_VALUE_KEY = "temperature";
/** Between two rows of the connected list, and between the lanes of a week. */
export const SCHEDULE_ROW_GAP = SPACING.rowGap / 2;
export const SCHEDULE_LANE_GAP = SPACING.segmentGap;
/** The rail of the open row, and of a lane in the week. */
export const SCHEDULE_RAIL_HEIGHT = 56;
export const SCHEDULE_LANE_HEIGHT = 44;
/** The day beside a lane. */
export const SCHEDULE_LANE_LABEL = 36;
/** What a rail keeps free at either end, so midnight is not the very edge. */
export const SCHEDULE_RAIL_INSET = 4;
export const SCHEDULE_BUTTON_HEIGHT = 48;
export const SCHEDULE_DAY_HEIGHT = 40;
/** A chosen block is drawn at least this wide, or its two handles would meet. */
export const SCHEDULE_MIN_CHOSEN = 28;
/** How far outside and inside a chosen block an end still answers. */
export const SCHEDULE_GRIP_OUT = 28;
export const SCHEDULE_GRIP_IN = 20;
/** Another block answers this far beside itself. */
export const SCHEDULE_HIT_SLOP = 16;
export const SCHEDULE_BUBBLE_HEIGHT = 44;
/** After the last change, before it is sent: a run of steps is one write. */
export const SCHEDULE_SAVE_MS = 1500;
/** How long the header says "Saved". */
export const SCHEDULE_SAVED_MS = 2000;
/** The ring: its size, its band and the middle of the band. */
export const SCHEDULE_RING = 272;
export const SCHEDULE_RING_BAND = 36;
export const SCHEDULE_RING_MID = 114;
export const SCHEDULE_RING_GRIP = 48;

// ---- m3-irrigation-card -----------------------------------------------------

export const DEFAULT_IRRIGATION_RADIUS = RADIUS.card;
export const DEFAULT_IRRIGATION_ICON = "mdi:sprinkler-variant";
export const DEFAULT_IRRIGATION_MOISTURE_LOW = 25;
/** A choice that is not started is forgotten. */
export const IRRIGATION_FORGET_MS = 30_000;
/** With more zones than one over this, the rest is behind a button. */
export const IRRIGATION_MAX_ZONES = 8;
/** What one press on "longer" adds. */
export const IRRIGATION_MORE_MINUTES = 5;
export const IRRIGATION_BUTTON_HEIGHT = 48;
/** A zone's icon, round once it is chosen or running. */
export const IRRIGATION_WELL_SIZE = 36;
export const IRRIGATION_STOP_HEIGHT = 56;
export const IRRIGATION_TILE_HEIGHT = 72;
export const IRRIGATION_ROW_HEIGHT = 60;
export const IRRIGATION_PIPE_HEIGHT = 64;
/** Inner width from which there are three columns, then four; and the narrow form. */
export const IRRIGATION_WIDE = 500;
export const IRRIGATION_WIDER = 700;
export const IRRIGATION_SLIM = 320;
export const IRRIGATION_WAVE = { height: 16, stroke: 6, amplitude: 3.5, length: 24, gap: 12, speed: 0.09 };

// ---- m3-air-quality-card -----------------------------------------------------

export const DEFAULT_AIR_RADIUS = RADIUS.card;
export const DEFAULT_AIR_ICON = "mdi:weather-windy";
export const AIR_HOURS = 12;
export const AIR_MAX_ROOMS = 6;
export const AIR_NOTIFY_MINUTES = 15;
/** Below this a CO₂ sensor reads less than there is outside. */
export const AIR_CO2_TOO_LOW = 380;
/** The mark's edge: a circle when good, waves the worse it is. */
export const AIR_LOBES = 8;
export const AIR_AMPLITUDE = [0, 0.055, 0.13] as const;
export const AIR_TILT = Math.PI / 8;
/** Radians a second while an open window helps. */
export const AIR_TURN = 0.7;
export const AIR_SHAPE = 108;
export const AIR_SHAPE_SLIM = 92;
export const AIR_GRAPH_HEIGHT = 112;
export const AIR_GRAPH_STEP = 5;
export const AIR_WIDE = 500;
export const AIR_WIDER = 700;
export const AIR_SLIM = 320;

// ---- m3-weather-alert-card -----------------------------------------------------

export const DEFAULT_ALERT_RADIUS = RADIUS.card;
export const DEFAULT_ALERT_ICON = "mdi:cloud-alert-outline";
/** The official colours. Fixed: the meaning hangs on them. */
export const WEATHER_ALERT_COLORS: Record<1 | 2 | 3 | 4, string> = { 1: "#f2d54b", 2: "#f0934a", 3: PALETTE.heat, 4: "#b98cf0" };
/** How much of it a surface takes, on dark and on light ground, and a button on it. */
export const ALERT_WASH_DARK = 16;
export const ALERT_WASH_LIGHT = 28;
export const ALERT_BUTTON_WASH = 28;
/** Inner width from which the others stand beside the first. */
export const ALERT_WIDE = 500;
export const ALERT_SLIM = 320;
export const ALERT_ADVICE = 2;
export const ALERT_NOTIFY_LEVEL = 3;
export const ALERT_BUTTON_HEIGHT = 48;
export const ALERT_STRIP_HEIGHT = 52;

// ---- m3-scene-card -------------------------------------------------------------

export const DEFAULT_SCENE_RADIUS = RADIUS.card;
export const DEFAULT_SCENE_ICON = "mdi:palette-outline";
export const SCENE_MAX = 9;
/** Inner width from which more scenes stand side by side, and the narrow form. */
export const SCENE_WIDE = 500;
export const SCENE_SLIM = 320;
export const SCENE_TAB_HEIGHT = 40;
export const SCENE_SHAPE_MAX = 88;
/** Two in a row have room for more. */
export const SCENE_SHAPE_LARGE = 104;
export const SCENE_SHAPE_STAGE = 96;
export const SCENE_SHAPE_STRIP = 60;
export const SCENE_SHAPE_TILE = 44;
export const SCENE_SHAPE_TILE_SLIM = 36;
/** A turn while Home Assistant works, and while a script runs. */
export const SCENE_TURN_MS = 2600;
export const SCENE_RUN_MS = 8000;
export const SCENE_CHECK_MS = 1300;
export const SCENE_UNDO_MS = 8000;
export const SCENE_ANSWER_MS = 15_000;
/** Pale light stays pale on a light card; the icon on it carries the contrast. */
export const SCENE_FILL_CONTRAST = 1.45;

// ---- m3-mower-card ----------------------------------------------------------

export const DEFAULT_MOWER_RADIUS = RADIUS.card;
export const DEFAULT_MOWER_ICON = "mdi:robot-mower";
/** A question that is not answered is taken back. */
export const MOWER_FORGET_MS = 12_000;
/** After a pause, "go on" stands where "pause" stood: a hurried second tap must not reach it. */
export const MOWER_LOCK_MS = 2000;
export const MOWER_LOCK_MORE_MS = 700;
export const MOWER_BUTTON_HEIGHT = 56;
export const MOWER_ROW_HEIGHT = 56;
export const MOWER_TILE_HEIGHT = 64;
export const MOWER_FIELD_HEIGHT = 88;
export const MOWER_HOME_WIDTH = 64;
export const MOWER_MARK = 40;
export const MOWER_MARK_SMALL = 32;
/** One lane of the lawn for each so many px. */
export const MOWER_LANE = 24;
/** How far it goes up and down in its lane, and how long one round takes. */
export const MOWER_SWAY = 20;
export const MOWER_ROUND_S = 7;
/** With more zones the lawn stays whole and they become tiles. */
export const MOWER_MAX_PATCHES = 4;
export const MOWER_WIDE = 500;
export const MOWER_SLIM = 320;

// ---- m3-fan-card ------------------------------------------------------------

export const DEFAULT_FAN_RADIUS = RADIUS.card;
/** The rotor on the rail, and in place of the icon on a compact card. */
export const FAN_ROTOR = 64;
export const FAN_ROTOR_SMALL = 44;
export const FAN_RAIL_HEIGHT = 48;
/** Between the rotor's edge and the rail on either side. */
export const FAN_RAIL_GAP = 6;
export const FAN_PRESET_HEIGHT = 50;
export const FAN_PRESET_RADIUS_ACTIVE = 16;
/** More presets than this become a menu. */
export const FAN_PRESET_PILLS_MAX = 4;
/** On a card narrower than this a long preset name asks for the menu too. */
export const FAN_NARROW_PX = 340;
export const FAN_PRESET_LONG_NAME = 12;
export const FAN_TOGGLE_HEIGHT = 48;
export const FAN_TOGGLE_RADIUS_ACTIVE = 16;
export const FAN_CHIP_HEIGHT = 32;
export const FAN_ROW_GAP = SPACING.rowGap;
/** The rail's empty part, against the text colour. */
export const FAN_TRACK_TINT = TINT.medium;
export const FAN_THROTTLE_MS = 200;
/** How long a sent value stands before the card believes the device again. */
export const FAN_SETTLE_MS = 4000;
/** How much of full speed the rotor shows when the device names none. */
export const FAN_UNKNOWN_SPEED = 0.45;
/** PM2.5 in µg/m³ up to which the air is good, and moderate; above it is bad. */
export const FAN_PM25_GOOD = 15;
export const FAN_PM25_MODERATE = 30;
export const FAN_FILTER_WARN = 10;

// ---- m3-humidifier-card ---------------------------------------------------

export const DEFAULT_HUMIDIFIER_RADIUS = RADIUS.card;
export const HUMIDIFIER_ICON_TINT = TINT.container;

/** Fallback range when the entity reports no min/max, which many do not. */
export const HUMIDIFIER_MIN_DEFAULT = 30;
export const HUMIDIFIER_MAX_DEFAULT = 80;
export const HUMIDIFIER_STEP_DEFAULT = 1;
/** Same interval the light card's sliders use; one service call per drag tick. */
export const HUMIDIFIER_THROTTLE_MS = 200;
/** How long the optimistic value holds after release, waiting for the echo. */
export const HUMIDIFIER_DRAG_SETTLE_MS = 500;
export const HUMIDIFIER_WAVE_AMPLITUDE_LERP = 0.12;

// Target slider. Its own numbers rather than the light card's, because this
// wave is wider and calmer: a humidity target moves in whole percent, not in
// 255 brightness steps, so a taller amplitude would read as busier than the
// value actually is.
export const HUMIDIFIER_SLIDER_HEIGHT = 44;
export const HUMIDIFIER_WAVE_STROKE = 11;
export const HUMIDIFIER_WAVE_AMPLITUDE = 3.2;
export const HUMIDIFIER_WAVE_WAVELENGTH = 24;
export const HUMIDIFIER_WAVE_GAP = 12;
export const HUMIDIFIER_HANDLE_WIDTH = 5;
export const HUMIDIFIER_HANDLE_HEIGHT = 26;
export const HUMIDIFIER_HANDLE_RADIUS = 2.5;
export const HUMIDIFIER_LABEL_SIZE = 11;
export const HUMIDIFIER_VALUE_SIZE = 26;
export const HUMIDIFIER_CAPTION_SIZE = 11;

// Mode row.
export const HUMIDIFIER_MODE_HEIGHT = 50;
export const HUMIDIFIER_MODE_RADIUS = 25;
export const HUMIDIFIER_MODE_RADIUS_ACTIVE = 16;
export const HUMIDIFIER_MODE_TINT = TINT.subtle;
/** Above this many modes the row becomes a dropdown on its own. */
export const HUMIDIFIER_MODE_DROPDOWN_FROM = 5;

// Fan row.
export const HUMIDIFIER_FAN_HEIGHT = 44;
export const HUMIDIFIER_FAN_RADIUS = 22;
export const HUMIDIFIER_FAN_RADIUS_ACTIVE = 12;
export const HUMIDIFIER_FAN_TINT = TINT.strong;
export const HUMIDIFIER_BAR_WIDTH = 3;
export const HUMIDIFIER_BAR_RADIUS = 1.5;
export const HUMIDIFIER_BAR_HEIGHTS = [8, 11, 14] as const;

// Chips.
export const HUMIDIFIER_CHIP_HEIGHT = 32;
export const HUMIDIFIER_CHIP_RADIUS = RADIUS.chip + 1;
export const HUMIDIFIER_CHIP_RADIUS_ACTIVE = 12;
export const HUMIDIFIER_CHIP_GAP = SPACING.rowGap;
export const HUMIDIFIER_CHIP_TINT = TINT.subtle;

export const HUMIDIFIER_TANK_WARN = 70;
export const HUMIDIFIER_TANK_FULL = 95;

/** Below this the mode pills drop their labels and the fan row wraps. */
export const HUMIDIFIER_NARROW_PX = 320;

// Mode colours. Keyed by the lowercased mode name HA reports, because those
// strings are integration-defined and vary; anything unmatched walks the
// palette below in order, so an unknown mode still looks deliberate.
export const HUMIDIFIER_MODE_COLORS: Record<string, string> = {
  off: PALETTE.off,
  normal: PALETTE.cool,
  comfort: PALETTE.cool,
  auto: PALETTE.dryAuto,
  boost: PALETTE.solar,
  turbo: PALETTE.solar,
  max: PALETTE.solar,
  sleep: PALETTE.grid,
  night: PALETTE.grid,
  baby: PALETTE.light,
  eco: PALETTE.ok,
  home: PALETTE.home,
  away: PALETTE.fan,
};
export const HUMIDIFIER_MODE_PALETTE = [
  PALETTE.cool,
  PALETTE.dryAuto,
  PALETTE.solar,
  PALETTE.grid,
  PALETTE.light,
  PALETTE.media,
  PALETTE.cover,
] as const;

// ---- m3-calendar-card -----------------------------------------------------

export const DEFAULT_CALENDAR_RADIUS = RADIUS.card;
export const DEFAULT_CALENDAR_ICON = "mdi:calendar-month";
export const CALENDAR_DAYS_AHEAD = 7;
export const CALENDAR_DAYS_AHEAD_MIN = 1;
export const CALENDAR_DAYS_AHEAD_MAX = 30;
/** How often the card re-reads, on top of reacting to calendar state changes. */
export const CALENDAR_REFRESH_MS = 5 * 60 * 1000;

// Colours handed out in order to calendars that configure none. Chosen so
// adjacent entries stay distinguishable side by side in a month cell's dots,
// where they appear as three 4px circles with nothing else to tell them apart.
export const CALENDAR_PALETTE = [
  PALETTE.home,
  PALETTE.media,
  PALETTE.dryAuto,
  PALETTE.solar,
  PALETTE.heat,
  PALETTE.light,
] as const;

// View switch.
export const CALENDAR_SWITCH_RADIUS = 16;
export const CALENDAR_SWITCH_PAD = 3;
export const CALENDAR_SWITCH_TINT = TINT.faint;
export const CALENDAR_SWITCH_BTN = 28;
/** A button sits PAD inside the track, so its corners are the track's less
 *  PAD: concentric, selected or not. */
export const CALENDAR_SWITCH_BTN_RADIUS = CALENDAR_SWITCH_RADIUS - CALENDAR_SWITCH_PAD;
export const CALENDAR_SWITCH_BTN_RADIUS_ACTIVE = CALENDAR_SWITCH_BTN_RADIUS;

// Agenda.
export const CALENDAR_DAY_LABEL_SIZE = 12;
export const CALENDAR_DAY_DATE_SIZE = 11;
export const CALENDAR_ROW_RADIUS = 16;
export const CALENDAR_ROW_RADIUS_ACTIVE = 8;
export const CALENDAR_ROW_TINT = TINT.faint;
export const CALENDAR_TIME_COL = 44;
/** "10:30 AM" does not fit the 24-hour column, and wrapped onto two lines. */
export const CALENDAR_TIME_COL_12H = 62;
export const CALENDAR_TIME_SIZE = 12;
export const CALENDAR_TIME_END_SIZE = 11;
export const CALENDAR_BAR_WIDTH = 4;
export const CALENDAR_BAR_RADIUS = 2;
export const CALENDAR_TITLE_SIZE = 12;
export const CALENDAR_LOCATION_SIZE = 11;
export const CALENDAR_PAST_OPACITY = 0.45;
export const CALENDAR_RUNNING_TINT = TINT.low;
export const CALENDAR_NOW_BADGE_HEIGHT = 22;
export const CALENDAR_NOW_BADGE_RADIUS = 8;
// `font_scale` (#48): the event text from three quarters to twice its size.
export const CALENDAR_FONT_SCALE_MIN = 0.75;
export const CALENDAR_FONT_SCALE_MAX = 2;

// Month grid.
export const CALENDAR_NAV_BTN = 32;
export const CALENDAR_NAV_RADIUS = 12;
export const CALENDAR_NAV_TINT = TINT.faint;
export const CALENDAR_MONTH_TITLE_SIZE = 13;
export const CALENDAR_WEEKDAY_SIZE = 11;
export const CALENDAR_GRID_GAP = 3;
export const CALENDAR_CELL_NUM_SIZE = 12;
export const CALENDAR_DOT_SIZE = 4;
export const CALENDAR_DOTS_MAX = 3;
export const CALENDAR_TODAY_TINT = TINT.medium;
export const CALENDAR_TODAY_RADIUS = 16;
export const CALENDAR_SELECTED_RADIUS = 12;
export const CALENDAR_ADJACENT_OPACITY = 0.3;
export const CALENDAR_DAY_ROW_HEIGHT = 40;
export const CALENDAR_DAY_ROW_RADIUS = 16;

// ---- nav card --------------------------------------------------------------
// A navigation bar rather than a data card: the numbers below are chrome
// measurements, so most of them are per-variant rather than derived from the
// row/chip scale in tokens.ts. `size` scales every one of them proportionally.
/**
 * Navigation chrome follows the dashboard's own accent rather than picking a
 * colour of its own.
 *
 * A data card is entitled to a hue that means something — solar yellow, grid
 * blue. A navigation bar means nothing in particular: it is the frame around
 * everything else, and the theme already says what colour that frame is. Under
 * a Material You theme this is the tone generated from the user's wallpaper,
 * which is why the bar was conspicuously the one blue thing on a green
 * dashboard. `accent_color` still overrides it, per card or per entry.
 */
export const DEFAULT_NAV_COLOR = "primary";
export const DEFAULT_NAV_RADIUS = RADIUS.card;
export const DEFAULT_NAV_ICON = "mdi:circle-outline";

/** Below this card width the `mobile` layout block applies. */
export const NAV_DEFAULT_BREAKPOINT = 768;
/** `size` is a multiplier on every measurement, clamped to this range. */
export const NAV_SIZE_MIN = 0.7;
export const NAV_SIZE_MAX = 1.5;

// The bar itself.
export const NAV_BAR_HEIGHT = 62;
export const NAV_BAR_PADDING = 6;
export const NAV_BAR_GAP = 2;
export const NAV_ITEM_MIN_WIDTH = 56;
export const NAV_ITEM_HEIGHT = 50;
export const NAV_ITEM_RADIUS = 17;
/** The pressed-state radius morph this suite uses instead of a ripple. */
export const NAV_ITEM_RADIUS_ACTIVE = 11;
export const NAV_ITEM_GLYPH = 22;
export const NAV_ITEM_LABEL_SIZE = 11;
/**
 * The same label when it sits beside the icon rather than under it.
 *
 * 11px is the size Material gives a label stacked under an icon, where it is
 * the secondary half of the pair. Set next to the icon it is the tab's name and
 * carries the entry, and at 11px against a 22px glyph it reads as a caption
 * somebody forgot to finish.
 */
export const NAV_ITEM_LABEL_SIZE_BESIDE = 14;
export const NAV_ITEM_TINT = TINT.medium;
/**
 * The active pill hugs the glyph rather than filling the whole entry — a bar
 * across a wide screen otherwise lights up a third of it. Material's own
 * bottom navigation sizes the indicator to the icon and leaves the label
 * outside it, which is what the reference designs show too.
 */
export const NAV_INDICATOR_WIDTH = 56;
export const NAV_INDICATOR_HEIGHT = 32;
export const NAV_INDICATOR_RADIUS = 16;
export const NAV_INDICATOR_RADIUS_ACTIVE = 12;

/**
 * Smallest inset a docked bar treats as chrome rather than padding.
 *
 * A docked bar keeps clear of the sidebar by matching the width of the content
 * area. But a view is also padded away from the screen edges, and that padding
 * is part of the same measurement — below this many pixels an inset is read as
 * the view's own padding, and the bar goes to the edge instead. The sidebar is
 * 56px collapsed, so nothing real falls in the gap.
 */
export const NAV_DOCK_MIN_INSET = 40;

/**
 * How far up the tree a docked bar looks for the view's content area.
 *
 * The walk crosses a shadow boundary at nearly every step — card wrapper,
 * section, sections view, view container — so the content area is a dozen or
 * so hops away from a card sitting in a grid. Stopping short leaves the widest
 * thing found so far as the answer, and that is the card's own column: the bar
 * then spans one column in the middle of the screen instead of the view.
 */
export const NAV_DOCK_MAX_DEPTH = 30;

/** Side padding of an entry whose label sits beside its icon. */
export const NAV_SIDE_PADDING = 16;
/** The same, for an entry that carries an icon as well as its label. */
export const NAV_ICON_SIDE_PADDING = 12;
export const NAV_ITEM_INACTIVE_OPACITY = 0.6;
export const NAV_PRESS_MS = 200;

/** How long the marker takes to travel from one entry to the next. */
export const NAV_MARKER_SLIDE_MS = 280;
/**
 * `marker_motion: stretch`: the pill reaches out to the new entry first, its
 * far edge leading, then lets go of the old one — a drop pulled across. The
 * share of the move spent reaching.
 */
export const NAV_MARKER_STRETCH_MS = 380;
export const NAV_MARKER_STRETCH_REACH = 0.45;
/**
 * How old a pill handed over by the last page's bar may be for the new bar to
 * continue its spring or stretch (the slide out of the old page takes about a
 * quarter of this); older, it arrives still.
 */
export const NAV_HANDOFF_MAX_MS = 1200;
/** A second tap on an entry this soon after the first is the same tap. */
export const NAV_REPEAT_MS = 500;
/**
 * A change of page the nav card hears of within this long after sending one
 * itself is its own; any other came from elsewhere (a swipe plugin) and gets
 * the slide in on arrival.
 */
export const NAV_SELF_NAV_MS = 150;
/** How long after a nav card comes on screen its marker settles without animating. */
export const NAV_ARRIVAL_QUIET_MS = 600;
/** How far the swipe pill must leave home before the bar takes its next layout. */
export const SWIPE_GOING_PX = 2;
/** How long the bar's icons and labels take to glide into that layout. */
export const SWIPE_SETTLE_MS = 220;
/** How long the icon of the entry being left takes to fade once a swipe is let go. */
export const SWIPE_ICON_FADE_MS = 150;

/**
 * Default length of the page cross-fade.
 *
 * The browser's own default is 250ms, which reads as slow for a change the
 * reader asked for and expects to have happened already. Navigation should feel
 * immediate and merely not jump.
 */
export const NAV_PAGE_FADE_MS = 180;

/** How far the arriving page glides up in the `up` transition. */
export const NAV_PAGE_SLIDE_PX = 18;

/**
 * Share of the transition the outgoing page gets.
 *
 * Material's fade-through does not cross-fade: the old page is gone before the
 * new one starts, so the two never wash out over each other.
 */
export const NAV_PAGE_OUT_SHARE = 0.35;

/** `segmented` is one pill holding the entries, so its own frame is tighter. */
export const NAV_SEGMENT_HEIGHT = 44;
export const NAV_SEGMENT_RADIUS = 22;
export const NAV_SEGMENT_ITEM_RADIUS = 16;
export const NAV_SEGMENT_PADDING = 4;

/** `floating`/`sheet` detach from the view and keep this gap to its edges. */
export const NAV_FLOAT_INSET = 8;

/**
 * The bar's corner when nothing is configured: fully round ends, whatever the
 * bar turns out to be tall.
 *
 * Written as a number no bar can reach, so the browser clamps it to half the
 * height — the intent is a shape, not a measurement. It used to be a fixed 30
 * against a 62px bar, one pixel short of the capsule it was meant to be, and a
 * pixel short does not read as a rounded rectangle. It reads as a capsule that
 * has been squashed: the ends stop curving just before they should and leave a
 * flat sliver in the middle of each one. Scaling the bar made it worse, because
 * the number stayed while the height moved.
 */
export const NAV_BAR_RADIUS = 999;
/** What that capsule measures on an unscaled bar, for the editor's slider. */
export const NAV_BAR_RADIUS_UI = NAV_BAR_HEIGHT / 2;
/**
 * The drawer's corner, which cannot be the bar's.
 *
 * "Fully round ends" is the right instruction for a box wider than it is tall.
 * A drawer pulled open is the other way round, and the same instruction turns
 * it into an oval: the browser clamps the radius to half the *smaller* side, so
 * a panel 850 wide comes out with 425px corners and stops being a rectangle at
 * all. A panel wants a corner it can keep, not one derived from its height.
 */
export const NAV_SHEET_RADIUS = 30;

/**
 * How a freshly created nav card is filled in from the dashboard it lands on.
 *
 * A card that arrives empty asks the reader to type out what the dashboard
 * already knows. These two numbers shape the suggestion instead: the first few
 * views become entries, the next few go behind the round button, and everything
 * after that is left alone. A bar cannot usefully hold eighty views, and a
 * suggestion that tried would be worse than none — the point is something
 * recognisable to edit, not a complete transcription.
 */
export const NAV_STUB_BAR_ITEMS = 3;
export const NAV_STUB_MENU_ITEMS = 5;
/**
 * Below HA's dialog band (its dialogs sit far above this), above ordinary card
 * content. Exposed as `--nav-z` so a dashboard with an unusual stacking context
 * can move it without a card change.
 */
export const NAV_Z_INDEX = 500;
export const NAV_AUTOHIDE_MS = 220;
/** The mini player drawing in beside the open action menu, and back out. */
export const NAV_MINI_SQUEEZE_MS = 320;
/** The space it keeps to the menu's pills while drawn in. */
export const NAV_MINI_MENU_GAP = 8;
/** Never narrower than cover and play button with their padding. */
export const NAV_MINI_MIN_WIDTH = 120;
/** A title too long for the strip: still at its start this long, then slides to its end and back. */
export const NAV_MINI_TITLE_HOLD_MS = 5000;
/** The strip's progress line: the wave's box, one crest-to-crest length, and the gap before the rest. */
export const NAV_MINI_WAVE_HEIGHT = 6;
export const NAV_MINI_WAVELENGTH = 16;
export const NAV_MINI_TRACK_GAP = 3;
/** The wave's height above and below its midline. */
export const NAV_MINI_WAVE_AMPLITUDE = 1.6;
/** How long it rests at its end before sliding back. */
export const NAV_MINI_TITLE_END_HOLD_MS = 1500;
/** Its sliding speed, in pixels per second. */
export const NAV_MINI_TITLE_SPEED = 30;
/**
 * A sideways swipe on the strip skips the track, as on Spotify's own mini
 * player: the drag it takes to count as one rather than as a tap, the drag
 * that skips, and the time the cover and title take to slide out and back.
 */
export const NAV_MINI_SWIPE_SLOP = 10;
/**
 * On a footer or header bar, which spans the whole content area, the strip
 * keeps to this width at most — about a floating bar's — and stands where
 * `media_bar.align` puts it, instead of running across a desktop screen.
 */
export const NAV_MINI_DOCK_MAX_WIDTH = 480;
export const NAV_MINI_SWIPE_COMMIT = 56;
export const NAV_MINI_SWIPE_OUT_MS = 160;
/** Where the new track's cover and title slide in from, in px. */
export const NAV_MINI_SWIPE_IN_PX = 40;
/** Pulled towards a direction the player cannot skip, the drag gives this share. */
export const NAV_MINI_SWIPE_RESIST = 0.25;
/** A scroll shorter than this does not count as a direction change. */
export const NAV_AUTOHIDE_THRESHOLD_PX = 12;

// Badges.
export const NAV_BADGE_DOT = 8;
export const NAV_BADGE_HEIGHT = 16;
export const NAV_BADGE_RADIUS = 8;
export const NAV_BADGE_FONT = 11;
export const NAV_BADGE_PADDING = 5;

// Popup submenu.
export const NAV_SUBMENU_RADIUS = 22;
export const NAV_SUBMENU_ROW_HEIGHT = 44;
export const NAV_SUBMENU_ROW_RADIUS = 16;
export const NAV_SUBMENU_PADDING = 6;
export const NAV_SUBMENU_MIN_WIDTH = 180;
/** A tile in a grid submenu (submenu_style: grid), as wide as a sheet tile. */
export const NAV_SUBMENU_TILE_WIDTH = 76;
export const NAV_SUBMENU_TILE_GAP = 6;
/** How long the submenu takes to fold back into its entry. */
export const NAV_SUBMENU_OUT_MS = 140;
export const NAV_SUBMENU_TINT = TINT.subtle;

// ---- action button speed dial ----------------------------------------------
/** Gap between the trigger and the first entry, and between entries. */
export const NAV_MENU_GAP = 10;
/** Height of one labelled entry. */
export const NAV_MENU_ROW_HEIGHT = 48;
export const NAV_MENU_ROW_RADIUS = 24;
/** Diameter of the tinted circle carrying an entry's icon. */
export const NAV_MENU_GLYPH = 34;
/** Background tint of an entry, in percent. */
export const NAV_MENU_TINT = TINT.container;
/** The stronger tint of the icon circle sitting on that entry. */
export const NAV_MENU_GLYPH_TINT = 34;
/** Delay between one entry appearing and the next, in ms. */
export const NAV_MENU_STAGGER_MS = 45;
/** How long the menu folding back into its button takes, all entries told. */
export const NAV_MENU_OUT_MS = 180;
/**
 * Corner radius of the button as a rounded square. A round button takes it
 * while its menu is open; with `shape: square` it is the resting shape, as
 * M3's floating action button has it, and the open button is the circle.
 */
export const NAV_BUBBLE_SQUARE_RADIUS = RADIUS.squircle56;
/** How far the entries rise as they appear. */
export const NAV_MENU_RISE = 12;
export const NAV_MENU_SCRIM_OPACITY = 0.45;
export const NAV_MENU_MAX_WIDTH = 320;

// Sheet.
export const NAV_SHEET_HANDLE_WIDTH = 42;
export const NAV_SHEET_HANDLE_HEIGHT = 4;
export const NAV_SHEET_HANDLE_RADIUS = 2;
export const NAV_SHEET_HANDLE_OPACITY = 0.35;
/**
 * Air around the grip of a collapsed drawer.
 *
 * This band sits on top of the bar, so every pixel of it is a pixel the icons
 * are pushed down by while the text below them keeps the bar's own padding —
 * the drawer read as top-heavy for exactly that reason. Ten left a 24px strip
 * above a bar that is otherwise even top and bottom.
 *
 * Two leaves a strip of eight, near enough the bar's own six that the two ends
 * read as a pair. It cannot go to nothing: the grip has to be grabbable, and
 * the band is what is grabbed. The last couple of pixels are the price of
 * having a grip at all, and they are below the threshold where an eye picks a
 * difference out of a shape this size.
 */
export const NAV_SHEET_HANDLE_PADDING = 2;
export const NAV_SHEET_DEFAULT_MAX_VH = 60;

/** A phone in landscape: 60vh of drawer would leave nothing of the view. */
export const NAV_SHORT_VIEWPORT_PX = 600;
export const NAV_SHORT_VIEWPORT_MAX_VH = 50;
export const NAV_SHEET_TITLE_SIZE = 15;
export const NAV_SHEET_ACTION_SIZE = 34;
export const NAV_SHEET_ACTION_RADIUS = 12;
export const NAV_SHEET_SETTLE_MS = 320;

// Gestures.
/** Movement under this is a tap, not a drag — the button card's own threshold. */
export const NAV_DRAG_THRESHOLD_PX = 8;
export const NAV_HOLD_MS = 500;
export const NAV_DOUBLE_TAP_MS = 250;
/**
 * A release faster than this opens or closes outright, whatever the sheet's
 * position — a flick is an instruction, not a measurement.
 */
export const NAV_FLING_VELOCITY_PX_MS = 0.5;
/** Pointer samples kept for the velocity estimate at release. */
export const NAV_VELOCITY_SAMPLES = 5;
export const NAV_VELOCITY_WINDOW_MS = 100;
/** One transform write per frame is enough while a finger is down. */
export const NAV_DRAG_THROTTLE_MS = 16;

// ---- Chip Buttons, Lights Overview, Group -----------------------------------
// From UHaFnir/m3-cards, written against this file's own scale rather than
// copied with their literals: the fork derives the same three radii from
// RADIUS.card and the overview grid from the climate overview's, which is the
// point — a row of chips and a lights tile should measure like their siblings.

export const DEFAULT_CHIP_BUTTONS_RADIUS = RADIUS.card;
export const CHIP_BUTTON_HEIGHT = HEIGHT.chipAction;
export const CHIP_BUTTON_ICON_SIZE = 18;

export const DEFAULT_LIGHTS_OVERVIEW_RADIUS = RADIUS.card;
export const DEFAULT_LIGHTS_OVERVIEW_ICON = "mdi:lightbulb-group";
export const LIGHTS_OVERVIEW_GRID_GAP = CLIMATE_OVERVIEW_GRID_GAP;
export const LIGHTS_OVERVIEW_GRID_MIN_COL = CLIMATE_OVERVIEW_GRID_MIN_COL;
// Wider than the room grid above it: this one holds individual lights with
// their names, not a room's summary.
export const LIGHTS_OVERVIEW_ENTITY_GRID_MIN_COL = 140;
export const LIGHTS_OVERVIEW_TILE_RADIUS = CLIMATE_OVERVIEW_TILE_RADIUS;
export const LIGHTS_OVERVIEW_COLOR_ON = PALETTE.light;
export const LIGHTS_OVERVIEW_COLOR_OFF = PALETTE.off;

export const DEFAULT_GROUP_RADIUS = RADIUS.card;
export const DEFAULT_GROUP_GAP = 8;
/** The most cards a group puts side by side (#173). */
export const GROUP_MAX_COLUMNS = 6;

// Weather card: how wide an hour slot and its label need to be before the
// strip starts skipping hours, and the strides it is allowed to skip by —
// only divisors that keep the labels on a round clock.
export const WEATHER_HOUR_LABEL_MIN_WIDTH_PX = 44;
export const WEATHER_HOURLY_SLOT_MIN_WIDTH_PX = 28;
export const WEATHER_NICE_HOUR_STRIDES = [1, 2, 3, 4, 6, 8, 12, 24];

// ---- m3-appliance-card ----------------------------------------------------
// Deliberately the humidifier card's numbers rather than a new set: the two
// cards draw the same vocabulary — a squircle header, labelled blocks, pill
// rows and chips — and a second scale would show up as a seam wherever the two
// sit side by side on a dashboard.

export const DEFAULT_APPLIANCE_RADIUS = RADIUS.card;
export const DEFAULT_APPLIANCE_ICON = "mdi:washing-machine";
// The theme's primary colour, as the heading and status cards (#44); the
// house blue until 2.8.
export const DEFAULT_APPLIANCE_ACCENT = "primary";
export const APPLIANCE_ICON_TINT = HUMIDIFIER_ICON_TINT;
/**
 * Every status pill — the appliance's Ready and Done, the vacuum's battery,
 * the room's count — is tinted this much, so pills side by side match.
 */
export const STATUS_PILL_TINT = HUMIDIFIER_ICON_TINT;
export const APPLIANCE_LABEL_SIZE = HUMIDIFIER_LABEL_SIZE;
export const APPLIANCE_VALUE_SIZE = 22;
/** The remaining time while a run is on: the figure the card is read for. */
export const APPLIANCE_HERO_SIZE = FONT.heroValue;
/** Minutes a run at 100 % may still claim and count as done. */
export const APPLIANCE_DONE_SLACK_MIN = 2;
/** How long a dropped connection shows the last reading instead of "unavailable". */
export const APPLIANCE_UNAVAILABLE_GRACE_MS = 90_000;
/** "Emptied": the supply card's refill button, so the two read as one kind. */
export const APPLIANCE_FINISH_HEIGHT = SUPPLY_ACTION_HEIGHT;
export const APPLIANCE_FINISH_RADIUS = SUPPLY_REFILL_RADIUS;
export const APPLIANCE_FINISH_RADIUS_ACTIVE = SUPPLY_REFILL_RADIUS_ACTIVE;
export const APPLIANCE_FINISH_TINT = TINT.container;
/** Height change between running, done and ready. */
export const APPLIANCE_RESIZE_MS = DURATION_MS.flip;
export const APPLIANCE_CAPTION_SIZE = HUMIDIFIER_CAPTION_SIZE;

/** Progress bar. Thinner than the humidifier's slider — it is read, not dragged. */
export const APPLIANCE_BAR_HEIGHT = 10;
export const APPLIANCE_BAR_RADIUS = 5;
/** How much of the track the indeterminate segment covers as it sweeps. */
export const APPLIANCE_INDETERMINATE_FRACTION = 0.35;
export const APPLIANCE_INDETERMINATE_MS = 1800;

/** Slider rows: the humidifier's handle on a plain track. */
export const APPLIANCE_SLIDER_HEIGHT = HUMIDIFIER_SLIDER_HEIGHT;
export const APPLIANCE_SLIDER_TRACK = HUMIDIFIER_WAVE_STROKE;
export const APPLIANCE_HANDLE_WIDTH = HUMIDIFIER_HANDLE_WIDTH;
export const APPLIANCE_HANDLE_HEIGHT = HUMIDIFIER_HANDLE_HEIGHT;
export const APPLIANCE_HANDLE_RADIUS = HUMIDIFIER_HANDLE_RADIUS;
export const APPLIANCE_SLIDER_THROTTLE_MS = HUMIDIFIER_THROTTLE_MS;
export const APPLIANCE_DRAG_SETTLE_MS = HUMIDIFIER_DRAG_SETTLE_MS;

/* Wave geometry, derived from the humidifier's like the rest of this scale
   rather than being a second set of numbers. The phase speed comes from the
   progress card so a wavy appliance bar and a wavy progress bar next to each
   other travel at the same rate. */
export const APPLIANCE_WAVE_AMPLITUDE = HUMIDIFIER_WAVE_AMPLITUDE;
export const APPLIANCE_WAVE_WAVELENGTH = HUMIDIFIER_WAVE_WAVELENGTH;
export const APPLIANCE_WAVE_GAP = HUMIDIFIER_WAVE_GAP;
export const APPLIANCE_WAVE_AMPLITUDE_LERP = HUMIDIFIER_WAVE_AMPLITUDE_LERP;
export const APPLIANCE_WAVE_PHASE_SPEED = WAVE_PHASE_SPEED;
export const APPLIANCE_WAVE_DOT_RADIUS = WAVE_DOT_RADIUS;
/* The bar is read rather than dragged, so its wave sits in a taller box than
   its flat self needs — the stroke has to fit the amplitude without clipping. */
export const APPLIANCE_BAR_SVG_HEIGHT = 20;

/** Segmented option pills. */
export const APPLIANCE_OPTION_HEIGHT = HUMIDIFIER_MODE_HEIGHT;
export const APPLIANCE_OPTION_RADIUS = HUMIDIFIER_MODE_RADIUS;
export const APPLIANCE_OPTION_RADIUS_ACTIVE = HUMIDIFIER_MODE_RADIUS_ACTIVE;
export const APPLIANCE_OPTION_TINT = HUMIDIFIER_MODE_TINT;
/** Above this many options the row becomes a dropdown on its own. */
export const APPLIANCE_OPTION_DROPDOWN_FROM = 6;

/** Action buttons: the fan row's proportions, which read as "press me". */
export const APPLIANCE_BUTTON_HEIGHT = HUMIDIFIER_FAN_HEIGHT;
export const APPLIANCE_BUTTON_RADIUS = HUMIDIFIER_FAN_RADIUS;
export const APPLIANCE_BUTTON_RADIUS_ACTIVE = HUMIDIFIER_FAN_RADIUS_ACTIVE;
export const APPLIANCE_BUTTON_TINT = HUMIDIFIER_FAN_TINT;

export const APPLIANCE_CHIP_HEIGHT = HUMIDIFIER_CHIP_HEIGHT;
export const APPLIANCE_CHIP_RADIUS = HUMIDIFIER_CHIP_RADIUS;
export const APPLIANCE_CHIP_RADIUS_ACTIVE = HUMIDIFIER_CHIP_RADIUS_ACTIVE;
export const APPLIANCE_CHIP_GAP = HUMIDIFIER_CHIP_GAP;
/**
 * chip_style: tile — a tile per figure, two to a row on a phone, drawn as the
 * button card draws itself: its height, its corner, its icon well and glyph,
 * so a tile beside a room's buttons reads as the same kind of thing.
 */
export const APPLIANCE_TILE_MIN_WIDTH = 140;
export const APPLIANCE_TILE_HEIGHT = BUTTON_CQ_BASE_PX;
export const APPLIANCE_TILE_RADIUS = DEFAULT_BUTTON_RADIUS;
export const APPLIANCE_TILE_ICON = BUTTON_ICON_BOX_PX;
/**
 * 24px, not BUTTON_ICON_GLYPH_PX: the button card renders <ha-state-icon>,
 * which its `.icon-container ha-icon` size rule does not reach, so what a
 * button actually shows is the icon's own 24px — and that is what a tile has
 * to match.
 */
export const APPLIANCE_TILE_GLYPH = 24;
/** A switched-on tile's corner, as a button card with shape_by_state. */
export const APPLIANCE_TILE_RADIUS_ON = BUTTON_SHAPE_ON_RADIUS;
export const APPLIANCE_TILE_INSET = BUTTON_ICON_OFFSET_PX;
/** A switched-on well, as the button card's: a rounded square. */
export const APPLIANCE_TILE_ICON_RADIUS_ON = BUTTON_SHAPE_ON_ICON_RADIUS;
export const APPLIANCE_CHIP_TINT = HUMIDIFIER_CHIP_TINT;

/** Below this the option pills drop their labels and the button row wraps. */
export const APPLIANCE_NARROW_PX = HUMIDIFIER_NARROW_PX;

/** Colours handed to option pills and buttons that configure none. */
export const APPLIANCE_PALETTE = HUMIDIFIER_MODE_PALETTE;
// ---- Search -----------------------------------------------------------------
// Measurements from the Material 3 search bar in its resting state: a 56px-tall
// fully-rounded container, a 24px leading icon inset 16px from the edge, and
// trailing icon buttons on a 40px target so their 24px glyph lands on the same
// 16px inset at the other end. The pill shape falls out of the suite's own
// scale rather than being asserted: half of 56 is 28, which is RADIUS.card.
export const DEFAULT_SEARCH_RADIUS = RADIUS.card;
export const SEARCH_BAR_HEIGHT = 56;
export const SEARCH_ICON_SIZE = 24;
export const SEARCH_ACTION_SIZE = 40;
export const SEARCH_ACTION_RADIUS = SEARCH_ACTION_SIZE / 2;
export const DEFAULT_SEARCH_ICON = "mdi:magnify";
export const DEFAULT_SEARCH_ASSIST_ICON = "mdi:microphone";
/** Well behind the trailing Assist button — the same weight as the heading
 *  card's action button, which is the other "quiet button on a card" in the
 *  suite. */
export const SEARCH_ACTION_TINT = TINT.subtle;
/** The bar's own wash while a finger is down. Below the action tint, because
 *  it covers the whole bar rather than a 40px button. */
export const SEARCH_PRESSED_TINT = TINT.faint;
/** How long the pressed wash stays after a tap that opens a dialog. The dialog
 *  takes the focus, so without a timer the bar would stay lit behind it. */
export const SEARCH_FEEDBACK_MS = 180;

// ---- m3-vacuum-card ---------------------------------------------------------
// The vacuum is a control surface first: a big primary button, a row of
// modes, and a state colour. Its sizes come from the appliance card, which is
// the other card in the suite built around "one device, several blocks".

export const DEFAULT_VACUUM_RADIUS = RADIUS.card;
export const DEFAULT_VACUUM_ICON = "mdi:robot-vacuum";

/* The header is the suite's shared one (shared/card-header.ts), so its
   swatch, name and subtitle sizes live there rather than here. Only the tint
   is the card's own, because the state colour it mixes is. */
export const VACUUM_ICON_TINT = TINT.container;

/* A camera map (Dreame) has no timestamp state to key the picture on, so the
   card refetches it: every few seconds while the robot is out, rarely while
   it sits in the dock. */
export const VACUUM_CAMERA_MAP_ACTIVE_MS = 5000;
export const VACUUM_CAMERA_MAP_IDLE_MS = 60000;

/** Battery chip in the header's trailing slot. */
export const VACUUM_BATTERY_HEIGHT = HEIGHT.chip;
export const VACUUM_BATTERY_RADIUS = HEIGHT.chip / 2;
/** The "Done" pill: the vacuum card's battery pill, so their corners match. */
export const APPLIANCE_PILL_HEIGHT = VACUUM_BATTERY_HEIGHT;
export const APPLIANCE_PILL_RADIUS = VACUUM_BATTERY_RADIUS;
/** Above this the chip is green, above the second it is amber, below it red.
 *  Not a vendor threshold — the point where a Roborock can still finish a
 *  room and the point where it will dock mid-run. */
export const VACUUM_BATTERY_OK = 40;
export const VACUUM_BATTERY_LOW = 15;

/** Primary action button. Tall enough to be the obvious target on a phone. */
export const VACUUM_PRIMARY_HEIGHT = 56;
export const VACUUM_PRIMARY_RADIUS = 16;
/** Pausing morphs the button rounder — the shape says "held", not "stopped". */
export const VACUUM_PRIMARY_RADIUS_PAUSED = 28;
export const VACUUM_SECONDARY_WIDTH = 60;
/** `start_button: split`: Start and its arrow, one shape with a 3px seam. */
export const VACUUM_SPLIT_MORE_WIDTH = 56;
export const VACUUM_SPLIT_RADIUS_OUTER = 28;
export const VACUUM_SPLIT_RADIUS_INNER = 8;
/** A room with no icon in Home Assistant: the one Home Assistant shows itself. */
export const VACUUM_ROOM_ICON = "mdi:texture-box";
export const VACUUM_SECONDARY_RADIUS = 28;
export const VACUUM_SECONDARY_TINT = TINT.subtle;
/** How far the primary button dims while it is showing a state the vacuum has
 *  not confirmed yet. Enough to read as "working on it", not as "disabled". */
export const VACUUM_PENDING_OPACITY = 0.62;

/** "Mop only" toggle beside the suction scale. The scale itself takes its
 *  geometry from shared/level-slider.ts, which owns the Expressive spec. */
export const VACUUM_MOP_ONLY_SIZE = 40;
export const VACUUM_MOP_ONLY_RADIUS = VACUUM_MOP_ONLY_SIZE / 2;
export const VACUUM_MOP_ONLY_RADIUS_ACTIVE = 12;

/** Room chips. */
export const VACUUM_ROOM_HEIGHT = 32;
export const VACUUM_ROOM_RADIUS = 16;
export const VACUUM_ROOM_RADIUS_ACTIVE = 12;

/** Mop-intensity pills. Slightly shorter than the fan row: it is the second
 *  choice on the card, not a competing one. */
export const VACUUM_MOP_HEIGHT = 40;
export const VACUUM_MOP_RADIUS = 20;
export const VACUUM_MOP_RADIUS_ACTIVE = 12;
export const VACUUM_MOP_TINT = TINT.strong;

/** Station chips. */
/** Status chips: kept visibly shorter than the 34px chip buttons beside them. */
export const VACUUM_CHIP_HEIGHT = 28;
export const VACUUM_CHIP_RADIUS = 14;
export const VACUUM_CHIP_GAP = 10;
export const VACUUM_MAX_CHIPS = 4;

/** Map preview. */
export const VACUUM_MAP_RADIUS = 20;
/**
 * How tall the map may get. The picture is letterboxed inside this — a
 * Roborock map is wider than it is tall and carries transparent margins of
 * its own — so this number, not the card's width, is what decides how big the
 * floor plan actually looks. 220px left it a stamp in the middle of a lot of
 * nothing; `map_height` tunes it per card.
 */
export const VACUUM_MAP_HEIGHT = 360;
/** The small map beside the buttons in `layout: medium`. */
export const VACUUM_MEDIUM_MAP_HEIGHT = 150;
/** How far a pinch may go before it stops being a map and starts being pixels. */
export const VACUUM_MAP_MAX_ZOOM = 4;
export const VACUUM_MAP_CHIP_RADIUS = 8;
/** Tied to the integration's own polling cadence — refreshing faster only
 *  re-fetches the same picture. */
export const VACUUM_MAP_REFRESH_MS = 30_000;

/** How long the card keeps showing a state it asked for. Two polls' worth, so
 *  a single missed update does not snap the button back. */
export const VACUUM_OPTIMISTIC_MS = 70_000;

/** Progress wave, matching the appliance card's bar so the two read as one
 *  family when they sit on the same dashboard. */
export const VACUUM_WAVE_STROKE = 6;
export const VACUUM_WAVE_AMPLITUDE = 2.4;
export const VACUUM_WAVE_WAVELENGTH = 20;
export const VACUUM_WAVE_GAP = 8;
export const VACUUM_WAVE_SVG_HEIGHT = 16;
export const VACUUM_WAVE_PHASE_SPEED = WAVE_PHASE_SPEED;
/** How fast the wave flattens on a pause and rises again. */
export const VACUUM_WAVE_AMPLITUDE_LERP = HUMIDIFIER_WAVE_AMPLITUDE_LERP;

// ---- m3-vacuum-maintenance-card ---------------------------------------------
// The list half of the vacuum pair. Its rows are the suite's list rows, so the
// numbers come from the battery and power-list cards rather than a new scale.

/** The robot itself, like the control card — the card is about the machine, not the toolbox. */
export const DEFAULT_VACUUM_MAINT_ICON = "mdi:robot-vacuum";
/* Swatch size and radius come from the shared header, as on every other card. */

export const VACUUM_PART_ROW_HEIGHT = 52;
export const VACUUM_PART_ROW_RADIUS = 16;
export const VACUUM_PART_ROW_TINT = TINT.faint;
export const VACUUM_PART_ICON_SIZE = 30;
export const VACUUM_PART_ICON_RADIUS = 12;
export const VACUUM_PART_BAR_HEIGHT = 5;
export const VACUUM_PART_BAR_RADIUS = 3;
/** So a part at 0.4% is still a visible sliver rather than nothing at all. */
export const VACUUM_PART_BAR_MIN_WIDTH = 5;

/** Percent of service life left. Below the first it warns, below the second
 *  it alerts — both configurable, because "soon" is a household opinion. */
export const VACUUM_PART_WARN_BELOW = 25;
export const VACUUM_PART_ALERT_BELOW = 10;

/**
 * Full service life per part, in hours, as Roborock documents it. Only used
 * to draw the bar: the sensors report hours *left*, not a percentage, so
 * without a total there is no fraction to fill. A part this table does not
 * know draws no bar rather than a made-up one.
 */
export const VACUUM_PART_MAX_HOURS: Record<string, number> = {
  main_brush: 300,
  side_brush: 200,
  filter: 150,
  sensor: 30,
  strainer: 150,
  maintenance_brush: 300,
};

/**
 * How wide a copy of the map the crop is measured on. Finding the edge of a
 * floor plan needs no more than this, and a full-size readback of a picture
 * that changes every few seconds during a run would cost real time.
 */
export const VACUUM_MAP_SAMPLE_PX = 240;

/**
 * Icons for the cleaning-mode options, so the menu reads at a glance. Keyed on
 * the values Roborock reports; anything else falls back to a neutral icon
 * rather than claiming to know what a vendor's own word means.
 */
export const VACUUM_CLEAN_MODE_ICONS: Record<string, string> = {
  vacuum: "mdi:robot-vacuum",
  mop: "mdi:water",
  vac_and_mop: "mdi:vacuum",
  vacmop: "mdi:vacuum",
  custom: "mdi:tune-variant",
};

export const VACUUM_MODE_ROW_HEIGHT = 48;
export const VACUUM_MODE_ROW_RADIUS = 16;
export const VACUUM_PICK_SHEET_RADIUS = 28;
export const VACUUM_PICK_OPTION_HEIGHT = 52;
export const VACUUM_PICK_OPTION_RADIUS = 16;

/**
 * The range of the `input_number` the editor creates for a reminder.
 *
 * It holds a *meter reading* — the lifetime run count, or hours of runtime, at
 * the moment the chore was last ticked off — not a count of anything itself.
 * So the ceiling has to clear whatever the machine will ever report: a vacuum
 * that has run four thousand times is a vacuum three years old, and hours of
 * runtime pass the same mark sooner.
 */
export const VACUUM_COUNTER_MAX = 100000;
/** How long the editor waits for a freshly created helper to turn up. */
export const VACUUM_COUNTER_WAIT_MS = 4000;

export const VACUUM_STATION_TILE_PADDING = 11;
export const VACUUM_STATION_TILE_RADIUS = 16;
export const VACUUM_STATION_TILE_RADIUS_ACTIVE = 12;
export const VACUUM_STATION_ICON_SIZE = 30;
export const VACUUM_STATION_ICON_RADIUS = 15;
export const VACUUM_STATION_ICON_RADIUS_ACTIVE = 8;
export const VACUUM_STATION_TINT = TINT.low;

export const VACUUM_STAT_PADDING = 11;
export const VACUUM_STAT_RADIUS = 16;
export const VACUUM_STAT_TINT = TINT.faint;
export const VACUUM_STAT_VALUE_SIZE = 17;
export const VACUUM_STAT_LABEL_SIZE = 11;

// ---- m3-printer-card --------------------------------------------------------
// A printer is a control surface with a long-running job on it, so the sizes
// come from the appliance and vacuum cards rather than a new scale. The header
// itself is the suite's shared one.

export const DEFAULT_PRINTER_RADIUS = RADIUS.card;
export const DEFAULT_PRINTER_ICON = "mdi:printer-3d";
export const PRINTER_ICON_TINT = TINT.container;

/** Primary/secondary control row. Taller than the vacuum's, because a printer
 *  has four buttons where the vacuum has three. */
export const PRINTER_BUTTON_HEIGHT = 50;
export const PRINTER_PRIMARY_RADIUS = 16;
export const PRINTER_SECONDARY_RADIUS = 28;
/** Both morph to this while pressed — the suite's "list row pressed" value. */
export const PRINTER_BUTTON_RADIUS_PRESSED = 12;
export const PRINTER_BUTTON_PRESS_MS = 400;
export const PRINTER_SECONDARY_TINT = TINT.subtle;
export const PRINTER_STOP_TINT = TINT.container;
/** How far a control dims while showing a state the printer has not confirmed. */
export const PRINTER_PENDING_OPACITY = 0.62;

/** MQTT is quicker than the vacuum's polling, but a pause still takes a few
 *  seconds to come back. Half the vacuum's window. */
export const PRINTER_OPTIMISTIC_MS = 35_000;

/** Camera preview. */
export const PRINTER_CAMERA_RADIUS = 20;
export const PRINTER_CAMERA_ASPECT = "16 / 10";
export const PRINTER_CAMERA_BUTTON = 32;
export const PRINTER_CAMERA_BUTTON_RADIUS = 16;
export const PRINTER_CAMERA_BUTTON_RADIUS_ACTIVE = 12;
export const PRINTER_CAMERA_BADGE_RADIUS = 8;
/** Seconds between still refreshes. A printed layer takes longer than this. */
export const PRINTER_CAMERA_REFRESH_S = 10;

/** Temperature tiles. */
export const PRINTER_TEMP_PADDING = 9;
export const PRINTER_TEMP_RADIUS = 16;
export const PRINTER_TEMP_TINT = TINT.subtle;
export const PRINTER_TEMP_VALUE_SIZE = 15;
export const PRINTER_TEMP_LABEL_SIZE = 11;
/** Below this much of the target, the value pulses as "still heating". */
export const PRINTER_HEATING_DELTA = 5;

/** Speed-profile pills. */
export const PRINTER_SPEED_HEIGHT = 40;
export const PRINTER_SPEED_RADIUS = 20;
export const PRINTER_SPEED_RADIUS_ACTIVE = 12;

/** AMS tray tiles. */
export const PRINTER_AMS_PADDING = 9;
export const PRINTER_AMS_RADIUS = 16;
export const PRINTER_AMS_TINT = TINT.faint;
export const PRINTER_AMS_SWATCH = 26;
export const PRINTER_AMS_SWATCH_RADIUS = 12;
export const PRINTER_AMS_BAR_HEIGHT = 3;
/** Below this percentage the remaining-filament bar turns amber. */
export const PRINTER_FILAMENT_WARN = 40;

/** Details block. */
export const PRINTER_DETAIL_CHIP_HEIGHT = 28;
export const PRINTER_DETAIL_CHIP_RADIUS = 14;
export const PRINTER_ACCESSORY_HEIGHT = 46;
export const PRINTER_ACCESSORY_RADIUS = 16;
export const PRINTER_ACCESSORY_ICON = 30;
export const PRINTER_ACCESSORY_ICON_RADIUS = 16;
export const PRINTER_ACCESSORY_ICON_RADIUS_ON = 8;

/** Below this the temperatures stack and the speed pills lose their labels. */
export const PRINTER_NARROW_PX = 340;

/**
 * Progress wave. The light card's wave, not a lookalike — the same amplitude,
 * wavelength, stroke, gap and flow — so a print's progress and a lamp's
 * brightness read as one shape across the suite. It has no handle: a handle
 * says "drag me", and progress is not something anyone drags.
 *
 * It used to be drawn in a 100-unit viewBox stretched to the card's width, so a
 * 20-unit wavelength became ~80px on a phone: a long, lazy swell instead of a
 * wave. It is drawn in real pixels now, as the light card's is.
 */
export const PRINTER_WAVE_STROKE = LIGHT_WAVE_STROKE;
export const PRINTER_WAVE_AMPLITUDE = LIGHT_WAVE_AMPLITUDE;
export const PRINTER_WAVE_WAVELENGTH = LIGHT_WAVE_WAVELENGTH;
export const PRINTER_WAVE_GAP = LIGHT_WAVE_GAP;
export const PRINTER_WAVE_PHASE_SPEED = LIGHT_WAVE_PHASE_SPEED;
export const PRINTER_WAVE_AMPLITUDE_LERP = LIGHT_WAVE_AMPLITUDE_LERP;
/** Room for the amplitude and the stroke, with a little air either side. */
export const PRINTER_WAVE_SVG_HEIGHT = 20;

/**
 * The percentage pill in the header — the vacuum card's battery pill, so the
 * two cards' headers end the same way: a pill, then the fold chevron.
 */
export const PRINTER_PROGRESS_PILL_HEIGHT = VACUUM_BATTERY_HEIGHT;
export const PRINTER_PROGRESS_PILL_RADIUS = VACUUM_BATTERY_RADIUS;

// ---- vehicle card -------------------------------------------------------------
// One car: charge or tank, range, lock, where it is, and what to do about it.
// The wave, the buttons and the pills are the printer's, so the two read alike.
export const DEFAULT_VEHICLE_RADIUS = RADIUS.card;
export const DEFAULT_VEHICLE_ICON = "mdi:car";
export const VEHICLE_ICON_TINT = TINT.container;
/** The car's own colour: green while all is well. */
export const VEHICLE_COLOR_OK = PALETTE.ok;
/** Amber: unlocked, low, an alert, stale data. */
export const VEHICLE_COLOR_WARN = PALETTE.solar;
export const VEHICLE_COLOR_NEUTRAL = PALETTE.off;
/** The hero figure: large while charging, smaller beside the parked bar. */
export const VEHICLE_HERO_SIZE = FONT.heroValueXL;
export const VEHICLE_HERO_SIZE_COMPACT = 30;
export const VEHICLE_HERO_WEIGHT = 700;
export const VEHICLE_BAR_HEIGHT = 8;
export const VEHICLE_BAR_HEIGHT_HYBRID = 6;
export const VEHICLE_WAVE_SVG_HEIGHT = PRINTER_WAVE_SVG_HEIGHT;
export const VEHICLE_WAVE_STROKE = PRINTER_WAVE_STROKE;
export const VEHICLE_WAVE_AMPLITUDE = PRINTER_WAVE_AMPLITUDE;
export const VEHICLE_WAVE_WAVELENGTH = PRINTER_WAVE_WAVELENGTH;
export const VEHICLE_WAVE_GAP = PRINTER_WAVE_GAP;
export const VEHICLE_WAVE_PHASE_SPEED = PRINTER_WAVE_PHASE_SPEED;
export const VEHICLE_WAVE_AMPLITUDE_LERP = PRINTER_WAVE_AMPLITUDE_LERP;
/** The charge-limit marker: a short upright stroke across the track. */
export const VEHICLE_LIMIT_MARK_HEIGHT = 16;
export const VEHICLE_LIMIT_MARK_WIDTH = 3;
export const VEHICLE_PILL_HEIGHT = VACUUM_BATTERY_HEIGHT;
export const VEHICLE_PILL_RADIUS = VACUUM_BATTERY_RADIUS;
export const VEHICLE_PILL_TINT = TINT.container;
export const VEHICLE_BUTTON_HEIGHT = PRINTER_BUTTON_HEIGHT;
export const VEHICLE_PRIMARY_RADIUS = PRINTER_BUTTON_HEIGHT / 2;
export const VEHICLE_SECONDARY_RADIUS = PRINTER_SECONDARY_RADIUS;
export const VEHICLE_BUTTON_RADIUS_PRESSED = PRINTER_BUTTON_RADIUS_PRESSED;
export const VEHICLE_BUTTON_PRESS_MS = PRINTER_BUTTON_PRESS_MS;
export const VEHICLE_PRIMARY_TINT = TINT.strong;
export const VEHICLE_SECONDARY_TINT = PRINTER_SECONDARY_TINT;
/** Active (the entity behind a button is on): the squircle closes in. */
export const VEHICLE_BUTTON_RADIUS_ACTIVE = 16;
export const VEHICLE_ALERT_RADIUS = 18;
export const VEHICLE_ALERT_TINT = TINT.low;
export const VEHICLE_ALERT_MIN_HEIGHT = 48;
export const VEHICLE_ALERT_ACTION_HEIGHT = 32;
/** How long the charging ↔ parked change takes; the fold's duration. */
export const VEHICLE_MORPH_MS = 320;

// ---- confirm dialog ---------------------------------------------------------
// The shared "are you sure?" sheet. Sized like a small card rather than a
// system alert: it sits on top of a card, so it should look like it came from
// the same suite.

export const CONFIRM_DIALOG_RADIUS = RADIUS.card;
export const CONFIRM_DIALOG_WIDTH = 340;
export const CONFIRM_ICON = 44;
export const CONFIRM_ICON_RADIUS = RADIUS.squircle44;
export const CONFIRM_ICON_TINT = TINT.medium;
export const CONFIRM_BUTTON_HEIGHT = 48;
export const CONFIRM_BUTTON_RADIUS = 24;
/** Morphs to this while pressed, like every other button in the suite. */
export const CONFIRM_BUTTON_RADIUS_PRESSED = 12;
export const CONFIRM_BUTTON_PRESS_MS = 400;
export const CONFIRM_CANCEL_TINT = TINT.subtle;
/** The red a destructive confirmation is painted in. */
export const CONFIRM_DESTRUCTIVE_COLOR = "#e57368";

// ---- m3-router-card / m3-router-diagnostics-card ---------------------------
// The two cards share a palette: the grade colours are the project's own
// (PALETTE), and the two throughput colours are the same blue and yellow the
// energy cards use for "in" and "out", so a dashboard reads one direction the
// same way everywhere.

export const ROUTER_COLOR_EXCELLENT = PALETTE.ok; // #81c784
export const ROUTER_COLOR_GOOD = PALETTE.dryAuto; // #5dcaa5
export const ROUTER_COLOR_FAIR = PALETTE.solar; // #f0a24a
export const ROUTER_COLOR_WEAK = PALETTE.heat; // #e57368
export const ROUTER_COLOR_BAD = PALETTE.heat;
export const ROUTER_COLOR_OFFLINE = "#8fa3b8";
export const ROUTER_COLOR_DOWNLOAD = PALETTE.home; // #85b7eb
export const ROUTER_COLOR_UPLOAD = PALETTE.light; // #f0c46e
export const ROUTER_COLOR_ACCENT = THEME_PRIMARY;

// The suite's header icon: 44px, so the header is as tall as every other card's.
export const ROUTER_HEADER_ICON_SIZE = 44;
export const ROUTER_HEADER_ICON_RADIUS = RADIUS.squircle44;

/** The signal well: padding and radius from the design, tint share below. */
export const ROUTER_SIGNAL_PADDING = 13;
export const ROUTER_SIGNAL_RADIUS = 20;
export const ROUTER_SIGNAL_TINT = TINT.low;

/** Five bars, rising. Widths are equal; only the heights climb. */
export const ROUTER_BAR_WIDTH = 6;
export const ROUTER_BAR_GAP = 3;
export const ROUTER_BAR_RADIUS = 3;
export const ROUTER_BAR_HEIGHTS = [12, 19, 26, 33, 40] as const;
export const ROUTER_BAR_COUNT = ROUTER_BAR_HEIGHTS.length;

export const ROUTER_CHIP_HEIGHT = 28;
export const ROUTER_CHIP_RADIUS = 14;

export const ROUTER_TILE_RADIUS = 16;
export const ROUTER_TILE_PADDING_V = 11;
export const ROUTER_TILE_PADDING_H = 12;
export const ROUTER_TILE_TINT = TINT.low;

export const ROUTER_SPARK_WIDTH = 160;
export const ROUTER_SPARK_HEIGHT = 26;
export const ROUTER_SPARK_STROKE = 1.6;

export const ROUTER_VOLUME_BAR_HEIGHT = 12;
export const ROUTER_VOLUME_BAR_RADIUS = 6;
export const ROUTER_VOLUME_BAR_GAP = 3;
export const ROUTER_VOLUME_TRACK_TINT = TINT.subtle;
export const ROUTER_LEGEND_SWATCH = 8;

/** Diagnostics card. */
export const ROUTER_DIAG_ICON_SIZE = 44;
export const ROUTER_DIAG_ICON_RADIUS = RADIUS.squircle44; // 16
export const ROUTER_TEMP_ROW_HEIGHT = 44;
export const ROUTER_TEMP_ROW_RADIUS = RADIUS.row; // 18 — the suite's row radius
export const ROUTER_TEMP_ROW_TINT = TINT.faint;
export const ROUTER_TEMP_ICON_SIZE = 26;
export const ROUTER_TEMP_ICON_RADIUS = 8;
export const ROUTER_TEMP_BAR_HEIGHT = 4;
export const ROUTER_TEMP_BAR_RADIUS = 2;
/** Full scale for a temperature bar. A modem throttles long before this. */
export const DEFAULT_ROUTER_TEMP_MAX = 85;
export const DEFAULT_ROUTER_TEMP_WARN = 60;
export const DEFAULT_ROUTER_TEMP_HOT = 70;

export const ROUTER_INFO_CELL_RADIUS = 16;
export const ROUTER_INFO_CELL_PADDING_V = 9;
export const ROUTER_INFO_CELL_PADDING_H = 11;
export const ROUTER_INFO_CELL_TINT = TINT.faint;

export const ROUTER_CHECK_TILE_RADIUS = 16;
export const ROUTER_CHECK_TILE_PADDING_V = 10;
export const ROUTER_CHECK_TILE_PADDING_H = 6;
export const ROUTER_CHECK_TILE_TINT = TINT.subtle;
export const ROUTER_CHECK_ICON_SIZE = 26;
export const ROUTER_CHECK_ICON_RADIUS = 8;
export const ROUTER_CHECK_COLUMNS = 4;

/** The reboot button, at rest and armed. */
export const ROUTER_REBOOT_HEIGHT = 52;
export const ROUTER_REBOOT_RADIUS = 26;
export const ROUTER_REBOOT_RADIUS_ARMED = 16;
export const ROUTER_REBOOT_TINT = TINT.medium;
/**
 * How long the armed button waits for the second tap.
 *
 * Four seconds: long enough to read "really restart?" and decide, short
 * enough that a button left armed by a mis-tap disarms itself before anyone
 * walks past the tablet and finishes the job by accident.
 */
export const DEFAULT_ROUTER_CONFIRM_TIMEOUT = 4000;
/** How long the card shows "restarting…" before giving up on the wait. */
export const ROUTER_REBOOT_WAIT_MS = 180_000;

export const DEFAULT_ROUTER_SPARK_POINTS = 40;
export const DEFAULT_ROUTER_SPARK_MINUTES = 60;
export const DEFAULT_ROUTER_ICON = "mdi:router-wireless";
export const DEFAULT_ROUTER_DIAG_ICON = "mdi:stethoscope";

/** Outer card radius for both router cards — the suite's standard. */
export const DEFAULT_ROUTER_RADIUS = RADIUS.card;

// ---- m3-remote-card ---------------------------------------------------------
// A remote control is a dense grid of round things, so almost every number
// here is a radius. The pattern throughout: a resting radius that morphs to a
// smaller one on press, which is the suite's press feedback everywhere else.

// The suite's header icon: 44px, so the header is as tall as every other card's.
export const REMOTE_HEADER_ICON_SIZE = 44;
export const REMOTE_HEADER_ICON_RADIUS = RADIUS.squircle44;
/** The power button: a squircle while on, a full circle while off. */
export const REMOTE_POWER_SIZE = 44;
/* `art_mode`: how long the power button is held before it really switches
   off, like the Frame's own remote. */
export const REMOTE_POWER_HOLD_MS = 800;
export const REMOTE_POWER_RADIUS_ON = 16;
export const REMOTE_POWER_RADIUS_OFF = 22;

export const REMOTE_NOW_PLAYING_HEIGHT = 52;
export const REMOTE_NOW_PLAYING_RADIUS = 16;
export const REMOTE_NOW_PLAYING_TINT = TINT.low;
export const REMOTE_NOW_PLAYING_ART = 34;
export const REMOTE_NOW_PLAYING_ART_RADIUS = 12;
export const REMOTE_NOW_PLAYING_BUTTON = 34;
export const REMOTE_NOW_PLAYING_BUTTON_RADIUS = 12;

/** The ring. 168px is the reference every other ratio was measured against. */
export const DEFAULT_REMOTE_DPAD_SIZE = 168;
export const REMOTE_DPAD_MIN = 140;
export const REMOTE_DPAD_MAX = 220;
/** Between the sectors, at the 168px reference: as wide as the band around OK. */
export const REMOTE_DPAD_GAP = 6;
/** The touchpad (#229): how far a finger travels to be a swipe, and how long a hold is a long press. */
export const REMOTE_TOUCHPAD_SWIPE = 24;
export const REMOTE_TOUCHPAD_HOLD_MS = 500;
export const REMOTE_TOUCHPAD_RADIUS = RADIUS.card;
/** Idle fill of a sector, as a percentage of white. */
export const REMOTE_SECTOR_TINT = TINT.medium;
export const REMOTE_OK_RADIUS_PRESSED = 20;

/** The volume rocker: outer ends round, inner joints square. */
export const REMOTE_ROCKER_WIDTH = 52;
export const REMOTE_ROCKER_END_HEIGHT = 52;
export const REMOTE_ROCKER_MID_HEIGHT = 46;
export const REMOTE_ROCKER_RADIUS_OUTER = 26;
export const REMOTE_ROCKER_RADIUS_INNER = 12;
export const REMOTE_ROCKER_RADIUS_MUTED = 16;
export const REMOTE_ROCKER_GAP = 4;
export const REMOTE_ROCKER_WIDTH_NARROW = 46;

export const REMOTE_ASSISTANT_SIZE = 56;
export const REMOTE_ASSISTANT_RADIUS = 28;
export const REMOTE_ASSISTANT_RADIUS_ACTIVE = 16;
export const DEFAULT_REMOTE_ASSISTANT_TIMEOUT = 2200;
/** Google's own four, in their own order. */
export const REMOTE_ASSISTANT_GRADIENT =
  "linear-gradient(135deg,#4285f4,#ea4335 35%,#fbbc05 68%,#34a853)";

export const REMOTE_FUNCTION_HEIGHT = 46;
export const REMOTE_FUNCTION_RADIUS = 23;
export const REMOTE_FUNCTION_RADIUS_PRESSED = 12;

export const REMOTE_CHIP_HEIGHT = 34;
export const REMOTE_CHIP_RADIUS = 17;
export const REMOTE_CHIP_RADIUS_PRESSED = 12;
export const REMOTE_CHIP_TINT = TINT.low;
export const REMOTE_TILE_RADIUS = 16;
export const REMOTE_TILE_RADIUS_PRESSED = 12;
export const REMOTE_TILE_COLUMNS = 5;
/** The outline on whichever app is in front. */
export const REMOTE_ACTIVE_OUTLINE = 1.5;
export const REMOTE_ACTIVE_TINT = TINT.container;

export const REMOTE_NUMPAD_HEIGHT = 52;
/** Pressed: the pill squares off to this. */
export const REMOTE_NUMPAD_RADIUS = 16;

/** How long a held direction waits before repeating, and then how often. */
export const REMOTE_REPEAT_DELAY = 400;
export const DEFAULT_REMOTE_REPEAT_INTERVAL = 250;

/** Wider than this and the card centres rather than stretches. */
export const REMOTE_MAX_WIDTH = 440;
/** Below this the side columns narrow and the ring shrinks. */
export const REMOTE_NARROW_WIDTH = 340;

export const DEFAULT_REMOTE_RADIUS = RADIUS.card;

// ---- Detail card / sheet ----------------------------------------------------
// The suite's own entity detail view (m3-detail-card), and the bottom sheet
// that shows it in place of Home Assistant's more-info dialog.
export const DETAIL_SHEET_RADIUS = 28;
/** The soft edge the sheet's content fades out under when scrolled. */
export const DETAIL_SHEET_SCROLL_FADE = 24;
export const DETAIL_SHEET_MAX_WIDTH = 440;
export const DETAIL_SHEET_SLIDE_MS = 400;
export const DETAIL_GRIP_WIDTH = 42;
export const DETAIL_GRIP_HEIGHT = 4;
export const DETAIL_ICON_SIZE = 44;
export const DETAIL_ICON_RADIUS = RADIUS.squircle44;
export const DETAIL_BUTTON_SIZE = 34;
export const DETAIL_SETTINGS_RADIUS = 12;
// Half the button: a circle, against the settings button's squircle.
export const DETAIL_CLOSE_RADIUS = DETAIL_BUTTON_SIZE / 2;
export const DETAIL_BUTTON_RADIUS_PRESSED = 12;
export const DETAIL_TREND_HEIGHT = 26;
export const DETAIL_TREND_RADIUS = 12;
export const DETAIL_CHART_HEIGHT = 170;
// Room above the highest and below the lowest reading, as a share of the span,
// so the extreme rings are never clipped by the plot's edge.
export const DETAIL_CHART_PADDING = 0.18;
// `smoothing: strong`: a moving mean over this share of the period on screen,
// a day on a month, which leaves the trend.
export const DETAIL_STRONG_SMOOTHING_SHARE = 1 / 30;
/**
 * The band behind the detail curve (each bucket's lowest to highest reading)
 * is drawn only where it is wider than this somewhere, in px: thinner, it
 * hides behind the 2.6px line and only blurs it.
 */
export const DETAIL_BAND_MIN_PX = 4;
// The current-value halo's radius: the plot keeps this much clear on the right
// so the halo is not cut in half.
export const DETAIL_CHART_HALO = 10;

// ---- Popup card -------------------------------------------------------------
// m3-popup-card: other cards in the detail sheet, opened by a URL hash.
// The sheet, its header buttons and its motion are the detail sheet's own.
// Between the cards it holds: two of the suite's row gaps, the space a
// sections view leaves between cards.
export const POPUP_CARD_GAP = SPACING.rowGap * 2;
/** A sized popup (#58) keeps at least this much of the screen around it. */
export const POPUP_SCREEN_MARGIN = 16;
// The rim Home Assistant's own cards get inside a popup: the one every M3
// card draws round its .card-inner (shared/glass-card.ts).
export const POPUP_CARD_RIM = "rgba(100, 100, 100, 0.25)";
// The edit-mode placeholder, which is all of the card a dashboard shows.
export const POPUP_PLACEHOLDER_RADIUS = RADIUS.card;
export const DETAIL_TICK_MS = 60_000;
export const DETAIL_DEFAULT_ACCENT = THEME_PRIMARY;
export const DETAIL_MIN_COLOR = PALETTE.solar;
/** The second curve when its own class colour is the first curve's. */
export const DETAIL_SECONDARY_FALLBACK = PALETTE.grid;
/** Room at the right edge for the second scale's figures. */
export const DETAIL_SECOND_AXIS_W = 20;
export const DETAIL_MIN_ALT_COLOR = PALETTE.cool;
export const DETAIL_TREND_UP_COLOR = PALETTE.ok;
export const DETAIL_TREND_DOWN_COLOR = PALETTE.heat;
// An entity's colour when none is configured, by device_class.
export const DETAIL_DEVICE_CLASS_COLORS: Record<string, string> = {
  temperature: PALETTE.heat,
  humidity: PALETTE.cool,
  moisture: PALETTE.cool,
  precipitation: PALETTE.cool,
  battery: PALETTE.ok,
  power: PALETTE.solar,
  energy: PALETTE.solar,
  current: PALETTE.solar,
  voltage: PALETTE.solar,
  illuminance: PALETTE.light,
  irradiance: PALETTE.light,
  carbon_dioxide: PALETTE.dryAuto,
  volatile_organic_compounds: PALETTE.dryAuto,
  pm25: PALETTE.dryAuto,
  signal_strength: PALETTE.off,
  data_rate: PALETTE.grid,
  data_size: PALETTE.grid,
  water: PALETTE.cool,
  gas: PALETTE.heat,
  pressure: PALETTE.grid,
  atmospheric_pressure: PALETTE.grid,
};
// Its icon when the entity carries none of its own.
export const DETAIL_DEVICE_CLASS_ICONS: Record<string, string> = {
  temperature: "mdi:thermometer",
  humidity: "mdi:water-percent",
  moisture: "mdi:water",
  battery: "mdi:battery",
  power: "mdi:flash",
  energy: "mdi:lightning-bolt",
  current: "mdi:current-ac",
  voltage: "mdi:sine-wave",
  illuminance: "mdi:brightness-5",
  carbon_dioxide: "mdi:molecule-co2",
  pm25: "mdi:blur",
  signal_strength: "mdi:wifi",
  pressure: "mdi:gauge",
  atmospheric_pressure: "mdi:gauge",
  water: "mdi:water",
  gas: "mdi:fire",
  data_rate: "mdi:transfer",
  precipitation: "mdi:weather-rainy",
};
// By domain, when the device_class says nothing.
export const DETAIL_DOMAIN_COLORS: Record<string, string> = {
  light: PALETTE.light,
  cover: PALETTE.cover,
  media_player: PALETTE.media,
  climate: PALETTE.heat,
  humidifier: PALETTE.cool,
  vacuum: PALETTE.dryAuto,
  switch: PALETTE.ok,
  input_boolean: PALETTE.ok,
  fan: PALETTE.fan,
  lock: PALETTE.ok,
  weather: PALETTE.light,
  person: PALETTE.home,
  device_tracker: PALETTE.home,
};
// binary_sensor device classes, which share no names with the sensor ones.
export const DETAIL_BINARY_CLASS_COLORS: Record<string, string> = {
  door: PALETTE.cover,
  window: PALETTE.cover,
  opening: PALETTE.cover,
  garage_door: PALETTE.cover,
  motion: PALETTE.light,
  occupancy: PALETTE.light,
  presence: PALETTE.light,
  moisture: PALETTE.cool,
  smoke: PALETTE.heat,
  gas: PALETTE.heat,
  problem: PALETTE.heat,
  safety: PALETTE.heat,
  connectivity: PALETTE.ok,
  plug: PALETTE.ok,
  power: PALETTE.solar,
};
// binary_sensor icons by device class, as [on, off].
export const DETAIL_BINARY_CLASS_ICONS: Record<string, [string, string]> = {
  door: ["mdi:door-open", "mdi:door-closed"],
  garage_door: ["mdi:garage-open", "mdi:garage"],
  window: ["mdi:window-open", "mdi:window-closed"],
  opening: ["mdi:square-outline", "mdi:square"],
  motion: ["mdi:motion-sensor", "mdi:motion-sensor-off"],
  occupancy: ["mdi:home", "mdi:home-outline"],
  presence: ["mdi:home", "mdi:home-outline"],
  moisture: ["mdi:water-alert", "mdi:water-off"],
  smoke: ["mdi:smoke-detector-alert", "mdi:smoke-detector"],
  connectivity: ["mdi:check-network-outline", "mdi:close-network-outline"],
  plug: ["mdi:power-plug", "mdi:power-plug-off"],
  battery: ["mdi:battery-alert", "mdi:battery"],
  problem: ["mdi:alert-circle", "mdi:check-circle"],
};
export const DETAIL_DOMAIN_ICONS: Record<string, string> = {
  light: "mdi:lightbulb",
  cover: "mdi:window-shutter",
  media_player: "mdi:play-box",
  climate: "mdi:thermostat",
  humidifier: "mdi:air-humidifier",
  vacuum: "mdi:robot-vacuum",
  switch: "mdi:toggle-switch",
  input_boolean: "mdi:toggle-switch",
  fan: "mdi:fan",
  lock: "mdi:lock",
  weather: "mdi:weather-partly-cloudy",
  person: "mdi:account",
  device_tracker: "mdi:map-marker",
  binary_sensor: "mdi:checkbox-blank-circle-outline",
  select: "mdi:format-list-bulleted",
  input_select: "mdi:format-list-bulleted",
  automation: "mdi:robot",
};
export const DETAIL_MAX_SHARES = 6;
/** Within this far of a state bar's end its tooltip stands on that end instead of centring on the pointer. */
export const DETAIL_SEG_TIP_HALF = 110;
export const DETAIL_DEFAULT_MAX_RELATED = 5;
export const DETAIL_RELATED_ROW_HEIGHT = 44;
export const DETAIL_RELATED_ROW_RADIUS = 16;
export const DETAIL_RELATED_ICON_SIZE = 26;
export const DETAIL_RELATED_ICON_RADIUS = 8;
// The step sideways to a sibling: each half of the cross-fade.
export const DETAIL_SWAP_MS = 160;
// The timeline zooming from one period to the next.
export const DETAIL_ZOOM_MS = 450;
// A new period's curve wiping in over the old one.
export const DETAIL_WIPE_MS = 650;
// The trend chip resizing and its figure sliding in.
export const DETAIL_TREND_MORPH_MS = 400;
// The big switch at the top of a switch's view.
export const DETAIL_BIG_TOGGLE_WIDTH = 128;
export const DETAIL_BIG_TOGGLE_HEIGHT = 208;
export const DETAIL_BIG_TOGGLE_RADIUS = 32;
// How long the thumb waits for the entity to confirm before going back.
export const DETAIL_TOGGLE_CONFIRM_MS = 5000;
// localStorage key prefix: whether "history and details" was left open, per entity.
export const DETAIL_OPEN_STORAGE_PREFIX = "m3-detail-open:";
// How long a reading under a lifted finger stays on screen.
export const DETAIL_TOOLTIP_LINGER_MS = 2500;
export const DEFAULT_DETAIL_ICON = "mdi:eye";
export const DETAIL_DEFAULT_RANGES = ["1h", "24h", "7d", "30d"] as const;
export const DETAIL_SEGMENT_RADIUS = 20;
export const DETAIL_SEGMENT_PADDING = 4;
export const DETAIL_PILL_HEIGHT = 32;
// The active pill is the squarer one: the selection reads as a shape, not
// only as a colour.
/** Concentric with the track (its radius less its padding), not squarer. */
export const DETAIL_PILL_RADIUS_ACTIVE = DETAIL_SEGMENT_RADIUS - DETAIL_SEGMENT_PADDING;
export const DETAIL_PILL_RADIUS = DETAIL_PILL_HEIGHT / 2;
export const DETAIL_TILE_RADIUS = 16;
export const DETAIL_TILE_PADDING = 10;
// localStorage key prefix for the period a viewer last picked, per entity.
export const DETAIL_RANGE_STORAGE_PREFIX = "m3-detail-range:";

// ---- Check-in card ----------------------------------------------------------
export const CHECKIN_COLOR_IN = "#81c784";
/** Out is a normal state, not a fault: a neutral grey, never red. */
export const CHECKIN_COLOR_OFF = "#8b909b";
export const DEFAULT_CHECKIN_ICON = "mdi:account-check";
export const DEFAULT_CHECKIN_ICON_OFF = "mdi:account-off";
export const DEFAULT_CHECKIN_ICON_IN = "mdi:login";
export const DEFAULT_CHECKIN_ICON_OUT = "mdi:logout";
/** How much the whole card takes the state's colour. */
export const CHECKIN_TINT_IN = TINT.subtle;
export const CHECKIN_TINT_OUT = TINT.faint;
export const CHECKIN_TRANSITION_MS = 400;
export const CHECKIN_OPTIMISTIC_MS = 5000;
/** How far back the card looks for the real start of the current state. */
export const CHECKIN_HISTORY_DAYS = 14;
/** The segmented control: a 44px row, each half morphing its corner. */
export const CHECKIN_SEGMENT_HEIGHT = 44;
export const CHECKIN_SEGMENT_PAD = 4;
export const CHECKIN_SEGMENT_RADIUS = 22;
/**
 * Each half is concentric with the track: its radius is the track's less the
 * padding, so the two curves run parallel. A tighter active corner looked
 * like a mismatch, not a morph; the morph is the press, as on every button.
 */
export const CHECKIN_SEGMENT_RADIUS_ON = CHECKIN_SEGMENT_RADIUS - CHECKIN_SEGMENT_PAD;
export const CHECKIN_SEGMENT_RADIUS_OFF = CHECKIN_SEGMENT_RADIUS - CHECKIN_SEGMENT_PAD;
export const CHECKIN_SEGMENT_RADIUS_PRESSED = 12;
/** Below this the segment labels give way to their icons. */
export const CHECKIN_NARROW_PX = 280;
/**
 * The status style: one full-width button that names the action. 52px tall,
 * as tall as the segmented track, so the two styles stand equally high side
 * by side; a pill at rest that squares to 18 under the finger.
 */
export const CHECKIN_BUTTON_HEIGHT = CHECKIN_SEGMENT_HEIGHT + 2 * CHECKIN_SEGMENT_PAD;
export const CHECKIN_BUTTON_RADIUS = CHECKIN_BUTTON_HEIGHT / 2;
export const CHECKIN_BUTTON_RADIUS_PRESSED = 16;
/** The running time: 26px bold in tabular figures, so it does not jitter. */
export const CHECKIN_RUNNING_SIZE = 26;
/** The live dot on the header icon while checked in, and its pulse. */
export const CHECKIN_DOT_SIZE = 10;
export const CHECKIN_PULSE_MS = 2000;
/**
 * The swipe style: a 54px track, a 46px handle in it (4px all round), round
 * at rest and squaring to 15 while held. Let go short of the threshold, it
 * springs back with a slight overshoot.
 */
export const CHECKIN_SWIPE_HEIGHT = 54;
export const CHECKIN_SWIPE_PAD = 4;
export const CHECKIN_SWIPE_HANDLE = CHECKIN_SWIPE_HEIGHT - 2 * CHECKIN_SWIPE_PAD;
export const CHECKIN_SWIPE_HANDLE_RADIUS_HELD = 16;
export const CHECKIN_SWIPE_SPRING_MS = 350;
export const CHECKIN_SWIPE_SPRING_EASING = "cubic-bezier(0.34, 1.56, 0.64, 1)";
/** Checking out by swipe: a warm orange, an act rather than a fault. */
export const CHECKIN_COLOR_CHECKOUT = "#e0a05a";
/** A tap on the handle nudges it this far, to show which way it goes. */
export const CHECKIN_SWIPE_NUDGE_PX = 14;
/** Confirmation: how long "Sure?" waits for the second tap, and the hold. */
export const CHECKIN_CONFIRM_WINDOW_MS = 3000;
export const CHECKIN_CONFIRM_HOLD_MS = 600;
/** How long "Press and hold" stays after a press let go too soon. */
export const CHECKIN_CONFIRM_HINT_MS = 1500;
/** The people row: 30px avatars, overlapping, and how many before "+n". */
export const CHECKIN_AVATAR_SIZE = 30;
export const CHECKIN_AVATAR_OVERLAP = 8;
export const CHECKIN_AVATAR_MAX = 5;
export const DEFAULT_CHECKIN_RADIUS = RADIUS.card;

// ---- alarm card (#47) -------------------------------------------------------
export const DEFAULT_ALARM_RADIUS = RADIUS.card;
/** Hero header, as the room and weather cards: a 56px squircle. */
export const ALARM_HEADER_ICON = 56;
export const ALARM_HEADER_ICON_RADIUS = RADIUS.squircle56;
/** The connected mode buttons: 3px apart, 24px outer and 8px inner corners. */
export const ALARM_MODE_HEIGHT = 64;
export const ALARM_MODE_GAP = 3;
export const ALARM_MODE_RADIUS_OUTER = 20;
export const ALARM_MODE_RADIUS_INNER = 8;
/** The keypad's round keys, squaring off a little while pressed. */
export const ALARM_KEY_SIZE = 56;
export const ALARM_KEY_RADIUS_PRESSED = 16;
export const ALARM_KEY_GAP = 8;
/** The keypad fills the card up to this width, centred beyond it. */
export const KEYPAD_MAX_WIDTH = 420;
/** Opening: the pad unfolds, its keys pop in row by row. */
export const KEYPAD_UNFOLD_MS = 320;
export const KEYPAD_KEY_IN_MS = 240;
export const KEYPAD_STAGGER_MS = 40;
/** Warning (arming, entry delay) and error (triggered) follow the theme. */
export const ALARM_WARNING_COLOR = "var(--warning-color, #ffa600)";
export const ALARM_ERROR_COLOR = "var(--error-color, #db4437)";
export const ALARM_NEUTRAL_COLOR = "var(--secondary-text-color)";
export const ALARM_ICON_TINT = TINT.container;
/** How strongly a triggered alarm floods the card with the error colour. */
export const ALARM_TRIGGERED_TINT = TINT.container;
export const ALARM_PULSE_MS = 1400;
export const ALARM_SHAKE_MS = 420;
/** Default icons per mode, as buttons and as the armed header. */
export const ALARM_MODE_ICONS: Record<string, string> = {
  disarmed: "mdi:shield-off-outline",
  armed_home: "mdi:shield-home",
  armed_away: "mdi:shield-lock",
  armed_night: "mdi:shield-moon",
  armed_vacation: "mdi:shield-airplane",
  armed_custom_bypass: "mdi:shield-star",
};

// ---- Lock card --------------------------------------------------------------
export const DEFAULT_LOCK_RADIUS = RADIUS.card;
/** The suite's header: a 44px squircle. */
export const LOCK_HEADER_ICON = 44;
export const LOCK_HEADER_ICON_RADIUS = RADIUS.squircle44;
/** A lock's row when the card holds several: a 36px well and a button group. */
export const LOCK_ROW_ICON = 36;
export const LOCK_ROW_ICON_RADIUS = 12;
/** Each lock's plate when the card holds several. */
export const LOCK_ROW_RADIUS = RADIUS.row;
/** The connected action buttons, as the alarm card's modes but lower. */
export const LOCK_BUTTON_HEIGHT = 56;
export const LOCK_ROW_BUTTON_HEIGHT = 40;
export const LOCK_BUTTON_GAP = 3;
export const LOCK_BUTTON_RADIUS_OUTER = 20;
export const LOCK_BUTTON_RADIUS_INNER = 8;
/** Locked is the calm, secure state: the suite's green unless an accent is set. */
export const LOCK_SECURE_COLOR = PALETTE.ok;
/** Unlocked or open: a heads-up in the theme's warning colour. */
export const LOCK_OPEN_COLOR = "var(--warning-color, #ffa600)";
export const LOCK_JAMMED_COLOR = "var(--error-color, #db4437)";
export const LOCK_NEUTRAL_COLOR = "var(--secondary-text-color)";
export const LOCK_ICON_TINT = TINT.container;
export const LOCK_PULSE_MS = 1400;
/** A battery below this reads as low. */
export const LOCK_BATTERY_LOW = 20;
/** How long "Really open?" waits for the second tap. */
export const LOCK_CONFIRM_MS = 5000;
/** Below this card width a single lock's buttons put the icon above the word. */
export const LOCK_STACK_LABEL_WIDTH = 340;

// ---- Openings card ----------------------------------------------------------
/** Something open: a warm amber, a heads-up rather than an alarm. */
export const OPENINGS_COLOR_OPEN = PALETTE.light;
/** Open too long while it is cold outside. */
export const OPENINGS_COLOR_WARN = PALETTE.heat;
export const OPENINGS_COLOR_CLOSED = PALETTE.ok;
/** A sensor that does not answer: neutral, neither open nor closed. */
export const OPENINGS_COLOR_MISSING = PALETTE.off;
export const DEFAULT_OPENINGS_RADIUS = RADIUS.card;
export const DEFAULT_OPENINGS_WARN_AFTER_MIN = 15;
export const DEFAULT_OPENINGS_COLD_BELOW = 10;
export const DEFAULT_OPENINGS_MAX_CHIPS = 4;
/** The open rows: two lines, a 32px squircle, joined into one group. */
export const OPENINGS_ROW_HEIGHT = HEIGHT.rowTall;
export const OPENINGS_ICON_SIZE = 32;
export const OPENINGS_ICON_RADIUS = RADIUS.squircle32;
/** The group's outer corners are a row's; its joints are a connected control's. */
export const OPENINGS_GROUP_RADIUS_OUTER = RADIUS.row;
export const OPENINGS_GROUP_RADIUS_INNER = RADIUS.segmentInner;
export const OPENINGS_GROUP_RADIUS_PRESSED = RADIUS.rowActive;
export const OPENINGS_GROUP_GAP = SPACING.segmentGap;
/** The open rows' wash and the icon wells, as a share of the amber. */
export const OPENINGS_ROW_TINT = TINT.subtle;
export const OPENINGS_ICON_TINT = TINT.container;
/** The closed and missing chips. */
export const OPENINGS_CHIP_HEIGHT = HEIGHT.chip;
export const OPENINGS_CHIP_RADIUS = RADIUS.chip;
export const OPENINGS_CHIP_TINT = TINT.low;
/** The count of open sensors beside the header. */
export const OPENINGS_HERO_SIZE = FONT.heroValue;
/** How far back the card looks for when a sensor really opened or closed. */
export const OPENINGS_HISTORY_DAYS = 14;
/**
 * A window opening or closing: the rows that stay glide, the one that goes
 * fades where it stood, a new chip grows in once the room is made.
 */
export const OPENINGS_MOTION = { moveMs: 320, leaveMs: 220, enterMs: 280, enterDelayMs: 120 } as const;


// ---- m3-history-card --------------------------------------------------
export const DEFAULT_HISTORY_RADIUS = RADIUS.card;
export const DEFAULT_HISTORY_ICON = "mdi:chart-timeline";
export const DEFAULT_HISTORY_RANGES = ["24h", "7d"] as const;
export const DEFAULT_HISTORY_BAR_HEIGHT = 20;
export const HISTORY_BAR_HEIGHT_MIN = 8;
export const HISTORY_BAR_HEIGHT_MAX = 48;
/** The time between a state and the next is drawn this wide at least, in px. */
export const HISTORY_STRETCH_MIN_PX = 3;
/** Share of the period from which "nothing known" is drawn as a gap; about 7px on a phone. */
export const HISTORY_GAP_MIN_SHARE = 0.02;
/**
 * A bar with more stretches than this is drawn in as many equal slots: a
 * motion sensor's week is thousands, and a phone has 340px for them.
 */
export const HISTORY_SLOTS = 240;
/** The name column beside the bars (`layout: inline`), as a share of the card. */
export const HISTORY_NAME_SHARE = 38;
/**
 * The stream is opened anew after this long. Home Assistant repeats a stream's
 * request when its connection drops, and one opened weeks ago on a wall
 * tablet would then ask for weeks.
 */
export const HISTORY_RESUBSCRIBE_MS = 6 * 3_600_000;
/** A new range zooms in from the old one, as on the detail card. */
export const HISTORY_ZOOM_MS = 300;

// ---- m3-multi-graph-card ----------------------------------------------
export const DEFAULT_MULTI_GRAPH_RADIUS = RADIUS.card;
export const DEFAULT_MULTI_GRAPH_HEIGHT = 130;
export const DEFAULT_MULTI_GRAPH_DECIMALS = 1;
export const DEFAULT_MULTI_GRAPH_RANGES = ["24h", "7d"] as const;
/**
 * The tonal palette: the suite's accents (PALETTE) lifted toward white, so the
 * thin lines stay apart on a dark card. On a light card each one is darkened
 * at render time (`fillColor`) until it holds 3:1 against the surface. The
 * first is a neutral, as the first room is usually the living room and needs
 * no hue to be found.
 */
export const MULTI_GRAPH_PALETTE_TONAL = [
  "#e3e8df", // neutral
  "#a9c7f5", // PALETTE.home, lifted
  "#f5b3a3", // PALETTE.heat, lifted
  "#d0bcf2", // PALETTE.media, lifted
  "#f2cd7e", // PALETTE.light, lifted
  "#a6dcc6", // PALETTE.cover, lifted
  "#f6c49b", // PALETTE.solar, lifted
  "#efb1cf", // a rose, for an eighth room
] as const;
/** Roughly one drawn point per this many px of width. */
export const MULTI_GRAPH_PX_PER_POINT = 4;
export const MULTI_GRAPH_MIN_POINTS = 24;
export const MULTI_GRAPH_MAX_POINTS = 240;
/** `smoothing: none` (#208): finer, and up to this many, so a short peak keeps its place. */
export const MULTI_GRAPH_RAW_PX_PER_POINT = 2;
export const MULTI_GRAPH_RAW_MAX_POINTS = 600;
/** Above and below the curves, so a 3.5px line and its end dot are not clipped. */
export const MULTI_GRAPH_PAD_Y = 10;
/** Kept free at the right for the end dot. */
export const MULTI_GRAPH_PAD_RIGHT = 7;
export const MULTI_GRAPH_LINE = 2;
export const MULTI_GRAPH_LINE_FOCUS = 3.5;
/** Opacity of a curve that is not in focus. */
export const MULTI_GRAPH_LINE_DIM = 0.6;
/** The focus curve's area: this opacity at the top, none at the bottom. */
export const MULTI_GRAPH_AREA_TOP = 0.18;
export const MULTI_GRAPH_DOT_R = 5;
/** A loaded range is read again after this long. */
export const MULTI_GRAPH_REFRESH_MS = 10 * 60_000;
/** History up to this window; beyond it, hourly statistics. */
export const MULTI_GRAPH_HISTORY_MAX_MS = 48 * 3_600_000;
/** A tap on the graph shows its reading this long. */
export const MULTI_GRAPH_TAP_LINGER_MS = 2000;
export const MULTI_GRAPH_CHIP_HEIGHT = HEIGHT.chipAction;
/** The waste card's pickup chips, a pill like every chip you press. */
export const WASTE_CHIP_HEIGHT = HEIGHT.chipAction;
/** A chip is a full pill; the focused one squares off to this. */
export const MULTI_GRAPH_CHIP_RADIUS_FOCUS = RADIUS.segmentInner + 2;
export const MULTI_GRAPH_CHIP_TINT = TINT.medium;
export const MULTI_GRAPH_HERO_SIZE = FONT.heroValueLarge;
export const MULTI_GRAPH_SEGMENT_HEIGHT = 32;
export const MULTI_GRAPH_SEGMENT_PADDING = 4;
export const MULTI_GRAPH_MOTION_MS = 300;

// ---- solar battery card -----------------------------------------------------
export const DEFAULT_SOLAR_BATTERY_RADIUS = RADIUS.card;
/** The suite's standard header: a 44px squircle, so it stands level with its neighbours. */
export const SOLAR_BATTERY_HEADER_ICON = 44;
/** The compact `tile` layout's height, as on the waste card (#176). */
export const SOLAR_BATTERY_TILE_MIN_HEIGHT_PX = 160;
export const SOLAR_BATTERY_HEADER_ICON_RADIUS = RADIUS.squircle44;
/** The same colours the power summary and energy flow cards use. */
export const DEFAULT_SOLAR_BATTERY_SOLAR_COLOR = PALETTE.solar;
export const DEFAULT_SOLAR_BATTERY_BATTERY_COLOR = PALETTE.ok;
export const DEFAULT_SOLAR_BATTERY_HOUSE_COLOR = PALETTE.grid;
export const DEFAULT_SOLAR_BATTERY_IDLE_W = 10;
export const DEFAULT_SOLAR_BATTERY_KW_THRESHOLD = 1000;
export const DEFAULT_SOLAR_BATTERY_MPPT_MAX_W = 500;
export const DEFAULT_SOLAR_BATTERY_ICON = "mdi:home-battery-outline";
export const SOLAR_BATTERY_ICON_TINT = TINT.container;
/** The flow tiles, as the power summary's metric tiles. */
export const SOLAR_BATTERY_TILE_TINT = TINT.low;
export const SOLAR_BATTERY_TILE_ICON_TINT = TINT.strong;
export const SOLAR_BATTERY_TILE_RADIUS = RADIUS.row;
export const SOLAR_BATTERY_TILE_RADIUS_ACTIVE = RADIUS.rowActive;
export const SOLAR_BATTERY_TILE_ICON = SUMMARY_METRIC_ICON_SIZE;
export const SOLAR_BATTERY_TILE_ICON_RADIUS = SUMMARY_METRIC_ICON_RADIUS;
export const SOLAR_BATTERY_BAR_HEIGHT = 14;
export const SOLAR_BATTERY_MPPT_HEIGHT = 44;
export const SOLAR_BATTERY_FORECAST_STEP_MIN = 5;
export const SOLAR_BATTERY_FORECAST_MAX_H = 24;

// ---- Availability card ------------------------------------------------------
export const DEFAULT_AVAILABILITY_RADIUS = RADIUS.card;
export const DEFAULT_AVAILABILITY_ICON = "mdi:wifi-off";
export const AVAILABILITY_WARN_COLOR = PALETTE.light;
export const AVAILABILITY_CRITICAL_COLOR = PALETTE.heat;
export const AVAILABILITY_OK_COLOR = PALETTE.ok;
export const DEFAULT_AVAILABILITY_RECENT_MINUTES = 60;
/** The notification reports a device after this long offline. */
export const DEFAULT_AVAILABILITY_NOTIFY_MINUTES = 30;
export const DEFAULT_AVAILABILITY_CRITICAL_HOURS = 24;
export const DEFAULT_AVAILABILITY_MAX_ITEMS = 10;
export const AVAILABILITY_ROW_HEIGHT = 60;
export const AVAILABILITY_ROW_RADIUS = RADIUS.row;
export const AVAILABILITY_ROW_RADIUS_ACTIVE = RADIUS.rowActive;
export const AVAILABILITY_ICON_SIZE = 40;
export const AVAILABILITY_ICON_RADIUS = 16;
export const AVAILABILITY_HEADER_ICON = 44;
export const AVAILABILITY_HEADER_RADIUS = RADIUS.squircle44;
export const AVAILABILITY_ROW_GAP = SPACING.rowGap;
export const AVAILABILITY_TICK_MS = 60_000;
/** How far back the history is read to see an outage through restarts. */
export const AVAILABILITY_HISTORY_DAYS = 30;

// ---- m3-network-card ---------------------------------------------------------
export const DEFAULT_NETWORK_RADIUS = RADIUS.card;
export const DEFAULT_NETWORK_ICON = "mdi:router-wireless";
/** Neu = info blue, problem = amber, OK = the accent green, offline dimmed. */
export const NETWORK_NEW_COLOR = PALETTE.cool;
export const NETWORK_WARN_COLOR = PALETTE.light;
export const NETWORK_BAD_COLOR = PALETTE.heat;
export const NETWORK_OK_COLOR = PALETTE.ok;
export const DEFAULT_NETWORK_MAX_ITEMS = 6;
export const DEFAULT_NETWORK_WEAK_SIGNAL = -75;
export const DEFAULT_NETWORK_RECONNECTS = 10;
export const DEFAULT_NETWORK_SIGNAL_GOOD = -90;
export const DEFAULT_NETWORK_SIGNAL_FAIR = -105;
/** Latency in ms: good at or below, fair at or below (#102). */
export const DEFAULT_NETWORK_LATENCY_GOOD = 30;
export const DEFAULT_NETWORK_LATENCY_FAIR = 80;
export const NETWORK_ROW_HEIGHT = 60;
export const NETWORK_ICON_SIZE = 40;
export const NETWORK_ICON_RADIUS = 16;
export const NETWORK_TICK_MS = 60_000;
/** Reconnect counts come from the history, asked at most this often. */
export const NETWORK_HISTORY_MS = 10 * 60_000;

// ---- Tariff card ------------------------------------------------------------
export const DEFAULT_TARIFF_RADIUS = RADIUS.card;
export const DEFAULT_TARIFF_ICON = "mdi:receipt-text-outline";
export const DEFAULT_TARIFF_BASE = PALETTE.home;
export const DEFAULT_TARIFF_HISTORY_DAYS = 7;

// ---- dynamic tariff card (#170) ----
export const DEFAULT_DYNAMIC_TARIFF_RADIUS = RADIUS.card;
export const DEFAULT_DYNAMIC_TARIFF_ICON = "mdi:chart-timeline-variant-shimmer";
export const DEFAULT_DYNAMIC_TARIFF_BASE = PALETTE.home;
/** Cheap is teal rather than green, so it stays apart from red for red-green colour blindness. */
export const DYNAMIC_TARIFF_COLORS = {
  cheap: PALETTE.dryAuto,
  average: PALETTE.light,
  expensive: PALETTE.heat,
  negative: PALETTE.cool,
} as const;
export const DEFAULT_DYNAMIC_TARIFF_WINDOW = 3;
/** The "now" marker moves on with the clock. */
export const DYNAMIC_TARIFF_TICK_MS = 60_000;
/** A price service is asked again this often; tomorrow's prices come out around 13:00. */
export const DYNAMIC_TARIFF_SERVICE_REFRESH_MS = 30 * 60_000;
export const DYNAMIC_TARIFF_CHART_HEIGHT_PX = 132;
/** Bars in the tile's strip of coming hours. */
export const DYNAMIC_TARIFF_STRIP_SLOTS = 12;
export const DYNAMIC_TARIFF_TILE_MIN_HEIGHT_PX = 160;

// ---- plant card (#165) ----
export const DEFAULT_PLANT_RADIUS = RADIUS.card;
export const DEFAULT_PLANT_ICON = "mdi:flower-outline";
export const DEFAULT_PLANT_THRESHOLD = 30;
export const DEFAULT_PLANT_OVERDUE_HOURS = 24;
export const PLANT_COLORS = {
  ok: PALETTE.ok,
  dry: PALETTE.solar,
  overdue: PALETTE.heat,
  wet: PALETTE.cool,
  unknown: PALETTE.off,
} as const;
/** The moisture well in a row. */
export const PLANT_WELL_PX = 42;
/** How far back "dry since" looks. */
export const PLANT_HISTORY_DAYS = 14;
/** "Dry since" is asked again this often, and whenever a plant goes dry or recovers. */
export const PLANT_HISTORY_REFRESH_MS = 30 * 60_000;
export const PLANT_TILE_MIN_HEIGHT_PX = 160;
/** Every compact row and pill stands as tall as the others (tokens.ts). */
export const COMPACT_TILE_MIN_HEIGHT_PX = 160;
export const COMPACT_ROW_MIN_HEIGHT_PX = HEIGHT.compactRow;
export const COMPACT_PILL_MIN_HEIGHT_PX = HEIGHT.compactPill;
export const TARIFF_REFRESH_MS = 5 * 60_000;

// ---- Energy usage card ------------------------------------------------------
export const DEFAULT_USAGE_RADIUS = RADIUS.card;
export const USAGE_GRID_COLOR = PALETTE.grid;
export const USAGE_SOLAR_COLOR = PALETTE.solar;
export const USAGE_BATTERY_COLOR = PALETTE.ok;
export const USAGE_EXPORT_COLOR = PALETTE.off;
export const USAGE_REFRESH_MS = 5 * 60_000;
/** The bars' plot area, its y-axis beside it. */
export const USAGE_PLOT_HEIGHT = 180;
/**
 * The period switch: a pill track and a sliding pill concentric with it —
 * its radius is the track's less the padding, so the curves run parallel.
 */
export const USAGE_SEGMENT_HEIGHT = 38;
export const USAGE_SEGMENT_PAD = 3;
export const USAGE_SEGMENT_GAP = 4;
export const USAGE_SEGMENT_RADIUS = USAGE_SEGMENT_HEIGHT / 2 + USAGE_SEGMENT_PAD;
export const USAGE_SEGMENT_RADIUS_ON = USAGE_SEGMENT_HEIGHT / 2;
/** How far a new period slides in from the side it came from. */
export const USAGE_SLIDE_PX = 24;
/** The total counts from the old period's figure to the new one. */
export const USAGE_COUNT_MS = 450;
/** Each bar starts a little after the one before it, up to this in all. */
export const USAGE_STAGGER_TOTAL_MS = 240;

// ---- m3-camera-card ----------------------------------------------------------

export const DEFAULT_CAMERA_RADIUS = RADIUS.card;
export const CAMERA_STAGE_RADIUS = 20;
/**
 * How long after entering or leaving full screen a reported loss of
 * visibility is not believed: the Android app's WebView reports the page
 * hidden or the card off screen while it switches (#175).
 */
export const CAMERA_FULLSCREEN_SWITCH_MS = 1500;
export const CAMERA_DEFAULT_ICON = "mdi:cctv";
export const CAMERA_DOORBELL_ICON = "mdi:doorbell-video";
export const DEFAULT_CAMERA_EVENTS_HOURS = 24;
export const DEFAULT_CAMERA_MAX_EVENTS = 10;
export const DEFAULT_CAMERA_RING_TIMEOUT_S = 60;
export const DEFAULT_CAMERA_LIVE_IDLE_S = 60;
export const DEFAULT_CAMERA_SNAPSHOT_REFRESH_S = 10;
/** How long "Door opened" shows without a feedback entity. */
export const CAMERA_DOOR_FEEDBACK_MS = 3000;
/** "Opening" on the door button without a feedback entity: long enough to be seen. */
export const CAMERA_DOOR_OPENING_MIN_MS = 1200;
/** "Opening" while waiting for a feedback entity, at most. */
export const CAMERA_DOOR_OPENING_MAX_MS = 8000;
/** The door button's change of shape: a slight overshoot. */
/** The lock snapping shut when the door is locked again. */
export const CAMERA_DOOR_CLOSING_MS = 600;
/** The door slider: track height, handle, inset, and how far it must go to count. */
export const CAMERA_SLIDE_HEIGHT = 56;
export const CAMERA_SLIDE_HANDLE = 48;
export const CAMERA_SLIDE_PAD = 4;
export const CAMERA_SLIDE_THRESHOLD = 0.85;
export const CAMERA_SLIDE_SPRING_MS = 460;
export const CAMERA_DOOR_SPRING_EASING = "cubic-bezier(0.34, 1.4, 0.64, 1)";
/** Stopping live, the player waits this long at most for the new still under it. */
export const CAMERA_LIVE_LINGER_MAX_MS = 4000;
/** The browser keeps a copy of each camera's last picture this wide, for a switch or a camera that is off. */
export const CAMERA_THUMB_WIDTH = 640;
/** And refreshes that copy at most this often. */
export const CAMERA_THUMB_EVERY_MS = 60_000;
/** A snapshot may fail this often while the camera is there before the card says it is unavailable. */
export const CAMERA_IMAGE_SOFT_FAILURES = 3;
/** A still that takes this long to fail came from a camera that did not answer (Home Assistant gives up at 10 s). */
export const CAMERA_STILL_SILENT_MS = 8_000;
/** A still that has not arrived after this long counts as failed. */
export const CAMERA_STILL_TIMEOUT_MS = 12_000;
/** After its plug comes on, a camera that does not answer yet counts as starting for this long. */
export const CAMERA_BOOT_MS = 180_000;
/** A held arrow starts repeating after this long, then steps at this pace. */
/** A finger must rest this long on an arrow before the camera turns: a scroll is gone by then. */
export const CAMERA_MOVE_PRESS_MS = 110;
export const CAMERA_MOVE_SLOP_PX = 10;
/** While someone talks, how often to look whether the ring may end. */
export const CAMERA_RING_TALK_CHECK_MS = 2000;
export const CAMERA_MOVE_HOLD_MS = 450;
export const CAMERA_MOVE_REPEAT_MS = 350;
/** How long a word about a move that did not work stays on the picture. */
export const CAMERA_NOTICE_MS = 2200;
/** A button with an `entity` waits this long for the entity to change before it stops saying so. */
export const CAMERA_PENDING_MAX_MS = 120_000;
/** Tries again after a still image failed to load, then gives up until the next event. */
export const CAMERA_IMAGE_RETRY_MS = [1_500, 4_000, 10_000, 30_000, 60_000] as const;
/** Battery pill turns to the error colour below this. */
export const CAMERA_BATTERY_LOW = 30;
/** Readings beside a camera's name in the card header. */
export const CAMERA_MAX_SENSORS = 2;
/** Round icon buttons beside "Watch live" before the rest go to a menu. */
export const CAMERA_MAX_ICON_BUTTONS = 3;
/** Colours per event kind: the info container for a ring, accent green for a person, amber for a parcel. */
export const CAMERA_RING_COLOR = PALETTE.cool;
export const CAMERA_PERSON_COLOR = PALETTE.ok;
export const CAMERA_PACKAGE_COLOR = PALETTE.solar;
export const CAMERA_MOTION_COLOR = PALETTE.fan;


// ---- m3-heating-card ------------------------------------------------------
export const DEFAULT_HEATING_RADIUS = RADIUS.card;
/**
 * A room tile is square by default, at least this wide: as many share a row
 * as fit (two on a phone), so a wide card shows more tiles, not wider ones.
 */
export const HEATING_TILE_SIZE = 150;
/** Never shorter than this, so the name, value and status always fit. */
export const HEATING_TILE_MIN_HEIGHT = 120;
export const HEATING_TILE_RADIUS = RADIUS.cardHero - 8;
export const HEATING_GRID_GAP = 10;
/** Each tile's icon well. */
export const HEATING_WELL = 32;
export const HEATING_WELL_RADIUS = RADIUS.squircle32;
/** A finger held this long on a tile starts a drag; a quicker move is a scroll. */
export const HEATING_HOLD_MS = 320;
/** Movement that cancels a pending hold (it was a scroll). */
export const HEATING_HOLD_SLOP_PX = 8;
/** Lights overview, `slider_direction: vertical`: the same hold that picks a heating tile's level up. */
export const LIGHTS_SLIDER_HOLD_MS = HEATING_HOLD_MS;
/** The heating colour, as the design's warm orange. */
export const DEFAULT_HEATING_COLOR = "#ef8a5a";
/** Fill strength: a room heating vs. one at its target. */
export const HEATING_FILL_ACTIVE = 62;
export const HEATING_FILL_IDLE = 22;
/** color_by_temperature: setpoint → colour, blended between the stops (°C). */
export const HEATING_TEMP_SCALE: readonly (readonly [number, string])[] = [
  [11, "#6ba7dc"],
  [16, "#7fc3b0"],
  [19, "#f6c77b"],
  [22, "#ef8a5a"],
  [25, "#e5634d"],
];
/** Within this of the target, a room counts as reached. */
export const HEATING_REACHED_K = 0.2;

// ---- m3-timer-card --------------------------------------------------------
export const DEFAULT_TIMER_RADIUS = RADIUS.card;
/** A running timer's colour: the progress card's teal. */
export const DEFAULT_TIMER_COLOR = "#5dcaa5";
/** A finished timer's colour: it wants attention. */
export const TIMER_FINISHED_COLOR = PALETTE.solar;
/** How often the list is asked again while the card is on screen: adding time
 *  elsewhere (by voice) changes no state, so nothing else would say so. */
export const TIMER_REFRESH_MS = 15_000;
/** The time buttons, in minutes, and what the editor offers (#230). */
export const DEFAULT_TIMER_TIME_BUTTONS = [1];
export const TIMER_TIME_BUTTON_CHOICES = [-10, -5, -1, 1, 5, 10, 15];

// ---- m3-departures-card ---------------------------------------------------
export const DEFAULT_DEPARTURES_RADIUS = RADIUS.card;
export const DEFAULT_DEPARTURES_MAX = 6;
/** A departure that has just left stays this long, so it does not vanish while you look. */
export const DEPARTURES_GRACE_MS = 30_000;
/** Line colours where the integration gives none — the usual signage hue per mode. */
export const TRANSIT_TYPE_COLORS: Record<string, string> = {
  bus: "#a5027d",
  tram: "#d7262d",
  subway: "#2a6ebb",
  suburban: "#2e8b3d",
  regional: "#c8102e",
  train: "#5f6368",
  ferry: "#0089b8",
  taxi: "#e0a800",
  other: "#6b6f73",
};
export const TRANSIT_TYPE_ICONS: Record<string, string> = {
  bus: "mdi:bus",
  tram: "mdi:tram",
  subway: "mdi:subway-variant",
  suburban: "mdi:train-variant",
  regional: "mdi:train",
  train: "mdi:train",
  ferry: "mdi:ferry",
  taxi: "mdi:taxi",
  other: "mdi:bus-clock",
};

// ---- Pet card ----
export const DEFAULT_PET_RADIUS = RADIUS.card;
/** Each animal's own tone (`color: pet`): lilac, warm orange, teal. */
export const PET_COLORS = { cat: "#b69df8", dog: "#e8915a", other: PALETTE.dryAuto } as const;
/** Amber for "soon" and coral for "due", whatever the card's own colour. */
export const PET_WARN_COLOR = PALETTE.light;
export const PET_ERROR_COLOR = "#f28b82";
/** The snackbar after ticking something off, with its Rückgängig. */
export const PET_SNACKBAR_MS = 4000;

// Stacked bars of the energy card: the smallest a series' share is drawn, the
// gap between shares, and how long a tapped bar's value or breakdown stays.
export const ENERGY_STACK_SEGMENT_MIN_HEIGHT = 3;
export const ENERGY_STACK_SEGMENT_GAP = 2;
export const ENERGY_BUBBLE_MS = 2000;
export const ENERGY_STACK_BUBBLE_MS = 4000;
// Past shares are tinted harder than a single bar: the colours have to stay apart.
export const ENERGY_STACK_TINT_PERCENT = 50;

// ---- m3-active-card -------------------------------------------------------
export const DEFAULT_ACTIVE_RADIUS = RADIUS.card;
export const DEFAULT_ACTIVE_ICON = "mdi:power-plug-outline";
export const DEFAULT_ACTIVE_DOMAINS = ["light", "switch", "fan", "media_player", "climate", "input_boolean"] as const;
/** `idle` is left out: a cast speaker idles for good, and the card would never go. */
export const DEFAULT_ACTIVE_MEDIA_STATES = ["playing", "paused", "buffering", "on"] as const;
export const DEFAULT_ACTIVE_MAX_ITEMS = 8;
export const ACTIVE_COLORS = {
  light: PALETTE.light,
  switch: PALETTE.dryAuto,
  media_player: PALETTE.media,
  climate: PALETTE.heat,
  fan: PALETTE.home,
} as const;
/** On for longer than this many minutes stands first, in amber. */
export const ACTIVE_LONG_ON = { light: 180, switch: 240, media_player: 240, climate: 120, fan: 180 } as const;
export const ACTIVE_LONG_COLOR = PALETTE.solar;
/** How far back the recorder is asked when a device was switched on. */
export const ACTIVE_HISTORY_DAYS = 3;
/** A device that has not answered after this long is shown again. */
export const ACTIVE_OFF_TIMEOUT_MS = 10_000;
export const ACTIVE_TILE_HEIGHT = 52;
export const ACTIVE_ICON_SIZE = 42;
/** A device that went off stays this long, drawn as off, before it leaves the card. */
export const ACTIVE_LINGER_MS = 2500;
