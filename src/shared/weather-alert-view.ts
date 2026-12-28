import { css, html, unsafeCSS, type ReactiveController, type ReactiveControllerHost, type TemplateResult } from "lit";
import type { HomeAssistant } from "../types";
import { ALERT_BUTTON_WASH, ALERT_STRIP_HEIGHT, ALERT_WASH_DARK, ALERT_WASH_LIGHT, WEATHER_ALERT_COLORS } from "../const";
import { localize, type TranslationKey } from "../localize";
import { foregroundOn, onLightSurface, resolveVarCss, surfaceOf } from "./color-config";
import { mixColors, parseColor, toHex } from "./contrast";
import { springTransition } from "./motion";
import { loadUserData, saveUserData } from "./user-data";
import { ALERT_ICONS, alertLoud, calmCase, hideAlert, pruneHiddenAlerts, showAlert, type HiddenAlerts, type WeatherAlert } from "./weather-alerts";
import { alertLeft, alertPeriod } from "./weather-alert-time";
import { alertLive } from "./weather-alerts";

// What the warning card and the weather card's strip draw alike.

const INK = "#1c1c1c";
const TEXT = "var(--primary-text-color)";

const say = (key: TranslationKey, language: string, vars: Record<string, string> = {}): string => Object.entries(vars).reduce((s, [k, v]) => s.replace(`{${k}}`, () => v), localize(key, language));

// ---- Words

/** The source's own word where it speaks the card's language, else ours for the kind. */
export function alertTitle(w: WeatherAlert, language: string): string {
  if (w.unreadable) return say("alert_unreadable", language);
  if (w.event && (!w.lang || w.lang.slice(0, 2).toLowerCase() === language.slice(0, 2).toLowerCase())) return calmCase(w.event);
  return say(`alert_kind_${w.kind}` as TranslationKey, language);
}

/** Always on the source's own scale. */
export function alertLevelText(w: WeatherAlert, language: string): string {
  if (w.of === 3) return say(`alert_color_${Math.min(3, w.level)}` as TranslationKey, language);
  return say("alert_level", language, { word: say(`alert_level_${w.level}` as TranslationKey, language), n: String(w.level), of: String(w.of) });
}

export const alertWhen = (w: WeatherAlert, now: number, language: string): string =>
  alertLive(w, now) ? [alertLeft(w, now, language), alertPeriod(w, now, language)].filter(Boolean).join(", ") : alertPeriod(w, now, language);

// ---- Shape: one outline of equal corner count for each level, so a change morphs

const LOBES: Record<number, [number, number, number]> = { 1: [0, 0, 0], 2: [3, 0.1, -Math.PI / 2], 3: [12, 0.085, 0], 4: [8, 0.17, Math.PI / 8] };
const SHAPES = Object.fromEntries(
  Object.entries(LOBES).map(([l, [n, a, turn]]) => {
    const points = Array.from({ length: 96 }, (_, i) => {
      const t = (i / 96) * 2 * Math.PI;
      const r = (50 * (1 + a * Math.cos(n * (t - turn)))) / (1 + a);
      return `${(50 + r * Math.cos(t)).toFixed(1)}% ${(50 + r * Math.sin(t)).toFixed(1)}%`;
    });
    return [l, `polygon(${points.join(", ")})`];
  }),
);

export function alertMark(w: WeatherAlert, size: number): TemplateResult {
  const cut = `clip-path: ${SHAPES[w.level]}`;
  return html`<span class="alert-mark" aria-hidden="true" style=${`--s: ${size}px; ${cut}`}><i style=${cut}><ha-icon icon=${ALERT_ICONS[w.kind]}></ha-icon></i></span>`;
}

/** The level as rising bars, so it never hangs on colour alone. */
export const alertLadder = (w: WeatherAlert): TemplateResult =>
  html`<span class="alert-ladder" aria-hidden="true">${Array.from({ length: w.of }, (_, i) => html`<i class=${i < w.level ? "on" : ""} style=${`height: ${5 + i * 3}px`}></i>`)}</span>`;

// ---- Colours

/**
 * The plain mix, on light ground too: `tintOn` lifts yellow to a full yellow
 * there, and the mildest level would be the loudest surface.
 */
export function alertWash(host: HTMLElement, color: string, percent: number, on = surfaceOf(host)): string {
  const a = parseColor(resolveVarCss(host, color));
  const b = parseColor(resolveVarCss(host, on));
  return a && b ? toHex(mixColors(a, b, percent / 100)) : `color-mix(in srgb, ${color} ${percent}%, ${on})`;
}

/** The colours of one warning's surface. Only what is severe and in force fills it; `bare` is for a mark on the card itself. */
export function alertSkin(host: HTMLElement, w: WeatherAlert, now: number, bare = false): string {
  const c = WEATHER_ALERT_COLORS[w.level];
  let v: Record<string, string>;
  if (!bare && alertLoud(w, now)) {
    const m = (p: number): string => `color-mix(in srgb, ${INK} ${p}%, ${c})`;
    v = { bg: c, ink: INK, soft: INK, mark: INK, "mark-ink": c, edge: INK, track: m(20), past: m(28), bar: INK, btn: m(12), "btn-ink": INK };
  } else {
    const light = onLightSurface(host);
    const bg = alertWash(host, c, light ? ALERT_WASH_LIGHT : ALERT_WASH_DARK);
    const btn = light ? alertWash(host, c, ALERT_BUTTON_WASH, bg) : alertWash(host, c, ALERT_BUTTON_WASH);
    const edge = foregroundOn(c, bg, 3, host);
    v = {
      bg,
      ink: TEXT,
      soft: foregroundOn("var(--secondary-text-color)", bg, 4.5, host),
      mark: c,
      "mark-ink": INK,
      edge,
      track: `color-mix(in srgb, ${TEXT} 12%, ${bg})`,
      past: `color-mix(in srgb, ${edge} 45%, ${bg})`,
      bar: edge,
      btn,
      "btn-ink": foregroundOn(c, btn, 4.5, host),
    };
  }
  return Object.entries(v)
    .map(([k, x]) => `--a-${k}: ${x}`)
    .join("; ");
}

export const alertPartStyles = css`
  .alert-mark {
    flex: none;
    width: var(--s);
    height: var(--s);
    display: grid;
    place-items: center;
    background: var(--a-edge);
    transition:
      ${unsafeCSS(springTransition(["clip-path"], "fast-spatial"))},
      ${unsafeCSS(springTransition(["background-color"], "default-effects"))};
  }
  .alert-mark i {
    width: calc(100% - 2px);
    height: calc(100% - 2px);
    display: grid;
    place-items: center;
    background: var(--a-mark);
    color: var(--a-mark-ink);
    --mdc-icon-size: calc(var(--s) * 0.5);
    transition:
      ${unsafeCSS(springTransition(["clip-path"], "fast-spatial"))},
      ${unsafeCSS(springTransition(["background-color", "color"], "default-effects"))};
  }
  .alert-ladder {
    flex: none;
    display: inline-flex;
    align-items: flex-end;
    gap: 2px;
    height: 14px;
  }
  .alert-ladder i {
    width: 4px;
    border-radius: ${4 / 2}px;
    background: color-mix(in srgb, var(--a-ink) 28%, transparent);
  }
  .alert-ladder i.on {
    background: var(--a-ink);
  }
`;

// ---- The strip in the weather card

export const alertStripStyles = css`
  .alert-strip {
    flex: none;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    height: ${ALERT_STRIP_HEIGHT}px;
    margin: 0;
    padding: 0 14px 0 8px;
    border: none;
    border-radius: 16px;
    background: var(--a-bg);
    color: var(--a-ink);
    font: inherit;
    text-align: left;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: ${unsafeCSS(springTransition(["background-color", "color"], "default-effects"))};
  }
  .alert-strip:focus-visible {
    outline: 2px solid var(--primary-color);
    outline-offset: 2px;
  }
  .alert-strip .words {
    flex: 1;
    min-width: 0;
  }
  .alert-strip b,
  .alert-strip small {
    display: block;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .alert-strip b {
    font-size: calc(14px * var(--m3-font-scale, 1));
    line-height: calc(18px * max(1, var(--m3-font-scale, 1)));
    font-weight: 700;
  }
  .alert-strip small {
    font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
    line-height: calc(16px * max(1, var(--m3-font-scale, 1)));
    color: var(--a-soft);
    font-variant-numeric: tabular-nums;
  }
  .alert-strip .rest {
    font-size: calc(13px * var(--m3-font-scale, 1));
    font-weight: 700;
  }
  .alert-strip .cloud {
    flex: none;
    width: 36px;
    display: grid;
    place-items: center;
    --mdc-icon-size: 22px;
  }
`;

export function renderAlertStrip(host: HTMLElement, list: WeatherAlert[], now: number, language: string, open: () => void): TemplateResult {
  const w = list[0];
  if (!w) {
    // Neutral: colours mean a level here and nothing else.
    const bg = alertWash(host, TEXT, 12);
    return html`<button class="alert-strip" style=${`--a-bg: ${bg}; --a-ink: ${TEXT}; --a-soft: ${foregroundOn("var(--secondary-text-color)", bg, 4.5, host)}`} aria-haspopup="dialog" @click=${open}>
      <span class="cloud"><ha-icon icon="mdi:cloud-off-outline"></ha-icon></span>
      <span class="words"><b>${say("alert_title", language)}</b><small>${say("alert_no_data", language)}</small></span>
    </button>`;
  }
  return html`<button class="alert-strip" style=${alertSkin(host, w, now)} aria-haspopup="dialog" @click=${open}>
    ${alertMark(w, 36)}
    <span class="words"><b>${alertTitle(w, language)}</b><small>${alertWhen(w, now, language)}</small></span>
    ${list.length > 1 ? html`<span class="rest" aria-label=${say("alert_more", language, { n: String(list.length - 1) })}>+${list.length - 1}</span>` : ""}
  </button>`;
}

// ---- What a person has hidden, on every device and in every card of the page

const HIDDEN_KEY = "m3_weather_alerts_hidden";
const HIDDEN_EVENT = "m3-weather-alerts-hidden";
type Host = ReactiveControllerHost & HTMLElement & { hass?: HomeAssistant };

export class AlertHiding implements ReactiveController {
  hidden: HiddenAlerts = {};
  private _asked = false;

  constructor(private readonly _host: Host) {
    _host.addController(this);
  }

  hostConnected(): void {
    window.addEventListener(HIDDEN_EVENT, this._told);
  }
  hostDisconnected(): void {
    window.removeEventListener(HIDDEN_EVENT, this._told);
    this._asked = false;
  }
  /** Once there is something it could apply to. */
  load(): void {
    if (this._asked || !this._host.hass) return;
    this._asked = true;
    void loadUserData<HiddenAlerts>(this._host.hass, HIDDEN_KEY).then((v) => {
      if (v && typeof v === "object") this._take(pruneHiddenAlerts(v, Date.now()));
    });
  }
  hide(w: WeatherAlert): void {
    this._save(hideAlert(this.hidden, w, Date.now()));
  }
  show(list: WeatherAlert[]): void {
    this._save(list.reduce(showAlert, this.hidden));
  }

  private _take(next: HiddenAlerts): void {
    this.hidden = next;
    this._host.requestUpdate();
  }
  private readonly _told = (e: Event): void => {
    const { from, hidden } = (e as CustomEvent<{ from: unknown; hidden: HiddenAlerts }>).detail;
    if (from !== this) this._take(hidden);
  };
  private _save(next: HiddenAlerts): void {
    this._take(next);
    void saveUserData(this._host.hass, HIDDEN_KEY, next);
    window.dispatchEvent(new CustomEvent(HIDDEN_EVENT, { detail: { from: this, hidden: next } }));
  }
}
