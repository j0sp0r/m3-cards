import { clickOnKey } from "./shared/a11y";
import { filterAliases } from "./shared/config-migration";
import { PALETTE, TINT } from "./shared/tokens";
import { CardFold, foldKey } from "./shared/card-fold";
import { foldArrowStyles as cardFoldStyles } from "./shared/fold-arrow";
import { foldLine, foldMark } from "./shared/folded-row";
import { leakFoldConfig } from "./shared/leak-layout";
import { renderCardHeader, cardHeaderStyles } from "./shared/card-header";
import { ShowMoreMotion } from "./shared/show-more";
import { LitElement, html, css, nothing, type PropertyValues } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { loadEditor } from "./shared/load-editor";
import type {
  HomeAssistant,
  M3LeakCardConfig,
  LeakSensorConfig,
  LovelaceCard,
  LovelaceCardEditor,
} from "./types";
import {
  CARD_VERSION,
  DEFAULT_LEAK_RADIUS,
  DEFAULT_LEAK_ACCENT,
  DEFAULT_LEAK_ICON,
  LEAK_ALARM_COLOR,
  LEAK_STALE_COLOR,
  DEFAULT_LEAK_STALE_HOURS,
  DEFAULT_LEAK_BATTERY_WARN,
  DEFAULT_LEAK_BATTERY_CRITICAL,
  LEAK_ROW_HEIGHT,
  LEAK_ROW_RADIUS,
  LEAK_ROW_RADIUS_ACTIVE,
  LEAK_ICON_SIZE,
  LEAK_ICON_RADIUS,
  LEAK_ROW_GAP,
  LEAK_ICON_RULES,
  LEAK_DEFAULT_NAME_STRIP,
  LEAK_TICK_MS,
  LEAK_ARM_TIMEOUT_MS,
  LEAK_SHUTOFF_ANSWER_MS,
  LEAK_SHUTOFF_UNKNOWN_MS,
  resolveCornerRadius,
  NEW_CARD_ACCENT,
} from "./const";
import { ArmGuard } from "./shared/arm-guard";
import { resolveThemeColor, buildCssVars, resolveCommonColors, tintOn, foregroundOn, foregroundVars, tintInk } from "./shared/color-config";
import { glassCardStyles, glassCardClass } from "./shared/glass-card";
import { shouldAnimate, isReducedMotion } from "./shared/animation";
import { renderListRow, listRowStyles , listRowSurface} from "./shared/list-row";
import { formatSince } from "./shared/formatting";
import { discoverLeakSensors, areaFloorOpts } from "./shared/ha-registry";
import { localize, type TranslationKey, localizeCount } from "./localize";
import { lastSeen, deviceSiblings } from "./shared/last-seen";
import { discoveryChangeMatters } from "./shared/should-update";
import { TemplatedCard } from "./shared/templated-card";
import { openEntityDetail } from "./shared/entity-detail";
import { askLine } from "./shared/card-placeholder";

console.info(
  `%c M3-LEAK-CARD %c v${CARD_VERSION} `,
  "color: #222; background: #81c784; font-weight: 700; border-radius: 4px 0 0 4px;",
  "color: #81c784; background: #222; font-weight: 700; border-radius: 0 4px 4px 0;",
);

type LeakState = "ok" | "alarm" | "stale";
type RowState = "wet" | "dry" | "stale" | "unavailable";

/** `area` and `short`: the two halves of `name`, for the layouts with a line for each. */
type FoundSensor = LeakSensorConfig & { short?: string };

interface Headline {
  icon: string;
  title: string;
  subtitle: string;
}

interface LeakRow {
  entity: string;
  name: string;
  short: string;
  area?: string;
  icon: string;
  rowState: RowState;
  /** Newest sign of life from the device (see shared/last-seen.ts). */
  lastSeen?: string;
  /** Whether `lastSeen` rests on a `last_reported`, i.e. can prove silence. */
  reported: boolean;
  /** When the state itself last changed: how long wet, how long unavailable. */
  changedAt?: string;
  battery?: number;
}

@customElement("m3-leak-card")
export class M3LeakCard extends TemplatedCard(LitElement) implements LovelaceCard {
  // collapsible: the header alone while folded (shared/card-fold.ts).
  private _fold = new CardFold(this, "m3-leak-folded", () => false);

  // The rows a "show more" adds or removes ease in and out (shared/show-more.ts).
  protected readonly _moreMotion = new ShowMoreMotion(
    this,
    () => `${this._expanded}|${this._showAll}`,
    () => shouldAnimate(this._config?.animation),
  );

  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: M3LeakCardConfig;
  @state() private _discovered: FoundSensor[] = [];
  @state() private _expanded = false;
  /** Separate from _expanded: that one is "the all-OK list is open at all",
   *  this one is "show every row rather than the first few". */
  @state() private _showAll = false;
  /** The last shut-off this card sent, and the valve's state at that moment. */
  @state() private _shutoffSent?: { at: number; changed?: string };
  @state() private _armShutoff = false;
  @state() private _now = Date.now();
  private _tick?: number;
  private _armTimer?: number;
  private readonly _armGuard = new ArmGuard();
  private _discoverKey = "";
  private _discoverInFlight = false;

  public setConfig(config: M3LeakCardConfig): void {
    config = filterAliases(config, "include_label");
    this._fold.configure(leakFoldConfig(config), foldKey(config));
    this._config = config;
  }

  public static async getConfigElement(): Promise<LovelaceCardEditor> {
    await loadEditor(() => import("./m3-leak-card-editor"));
    return document.createElement("m3-leak-card-editor") as unknown as LovelaceCardEditor;
  }

  public static getStubConfig(): M3LeakCardConfig {
    return {
      type: "custom:m3-leak-card",
      auto_discover: true,
      glass_background: true,
      accent_color: NEW_CARD_ACCENT,
    };
  }

  public getCardSize(): number {
    return 3;
  }

  public connectedCallback(): void {
    super.connectedCallback();
    this._tick = window.setInterval(() => (this._now = Date.now()), LEAK_TICK_MS);
  }
  public disconnectedCallback(): void {
    super.disconnectedCallback();
    if (this._tick) clearInterval(this._tick);
    if (this._armTimer) clearTimeout(this._armTimer);
    this._armTimer = undefined;
    // Without its timer the button would come back armed, and one tap close the valve.
    this._armShutoff = false;
  }

  protected updated(changed: PropertyValues): void {
    if (changed.has("hass") || changed.has("_config")) this._maybeDiscover();
  }

  private get _language(): string {
    return this.hass?.locale?.language ?? this.hass?.language ?? "en";
  }
  private _t(key: TranslationKey): string {
    return localize(key, this._language);
  }

  // ---- discovery -----------------------------------------------------------

  private async _maybeDiscover(): Promise<void> {
    if (!this.hass || !this._config) return;
    if (!(this._config.auto_discover ?? true)) return;
    const moisture = Object.keys(this.hass.states).filter(
      (id) => id.startsWith("binary_sensor.") && this.hass!.states[id]?.attributes?.device_class === "moisture",
    );
    const key = [
      moisture.join(","),
      (this._config.include_area ?? []).join(","),
      JSON.stringify([this._config.exclude_area, this._config.include_floor, this._config.exclude_floor]),
      (this._config.include_label ?? []).join(","),
      (this._config.exclude_label ?? []).join(","),
      (this._config.exclude_entities ?? []).join(","),
    ].join("|");
    if (key === this._discoverKey || this._discoverInFlight) return;
    this._discoverInFlight = true;
    try {
      const found = await discoverLeakSensors(this.hass, {
        ...areaFloorOpts(this._config),
        includeLabels: this._config.include_label,
        excludeLabels: this._config.exclude_label,
        excludeEntities: this._config.exclude_entities,
      });
      this._discovered = found.map((f) => ({
        entity: f.entity,
        name: f.areaName ? `${f.areaName} · ${this._stripName(f.name)}` : this._stripName(f.name),
        short: this._stripName(f.name),
        area: f.areaName,
        battery_entity: f.batteryEntity,
      }));
      this._discoverKey = key;
    } finally {
      this._discoverInFlight = false;
    }
  }

  private _stripName(name: string): string {
    const patterns = this._config?.name_strip ?? LEAK_DEFAULT_NAME_STRIP;
    let out = name;
    for (const p of patterns) out = out.replace(new RegExp(p, "i"), "");
    return out.trim() || name;
  }

  private _iconFor(name: string, explicit?: string): string {
    if (explicit) return explicit;
    for (const [re, icon] of LEAK_ICON_RULES) if (re.test(name)) return icon;
    return DEFAULT_LEAK_ICON;
  }

  // ---- model ---------------------------------------------------------------

  private get _sensors(): FoundSensor[] {
    const manual = this._config?.sensors ?? [];
    return manual.length ? manual : this._discovered;
  }

  private _batteryOf(cfg: LeakSensorConfig): number | undefined {
    const id = cfg.battery_entity;
    if (!id || !this.hass) return undefined;
    const v = parseFloat(this.hass.states[id]?.state ?? "");
    return isNaN(v) ? undefined : Math.round(v);
  }

  private _buildRows(): LeakRow[] {
    const hass = this.hass;
    if (!hass) return [];
    const staleMs = (this._config?.stale_hours ?? DEFAULT_LEAK_STALE_HOURS) * 3600_000;
    const check = this._config?.stale_check ?? "proof";
    return this._sensors
      .filter((c) => c.entity)
      .map((c): LeakRow => {
        const st = hass.states[c.entity];
        const name = c.name || (st?.attributes?.friendly_name as string) || c.entity;
        const icon = this._iconFor(name, c.icon);
        const seen = st ? lastSeen(hass, c.entity, [c.battery_entity], [c.last_seen_entity]) : undefined;
        let rowState: RowState;
        // `unknown` (a sensor that has not reported since HA started, or never)
        // proves nothing either way: calling it dry would be the one false
        // all-clear a leak card must not give.
        if (!st || st.state === "unavailable" || st.state === "unknown") rowState = "unavailable";
        else if (st.state === "on") rowState = "wet";
        // Silence counts only where it can be proven (#25): an unchanged dry
        // sensor is the normal case, not a fault. `activity` lets the author
        // accept "nothing changed" as silence, `off` never claims it.
        else {
          const quiet = !!seen && this._now - seen.at > staleMs;
          const counts = check === "activity" ? quiet : check === "proof" ? quiet && seen!.reported : false;
          rowState = counts ? "stale" : "dry";
        }
        return {
          entity: c.entity,
          name,
          short: c.short || name,
          area: c.area,
          icon,
          rowState,
          lastSeen: seen ? new Date(seen.at).toISOString() : undefined,
          reported: !!seen?.reported,
          changedAt: st?.last_changed,
          battery: this._batteryOf(c),
        };
      });
  }

  private _cardState(rows: LeakRow[]): LeakState {
    if (rows.some((r) => r.rowState === "wet")) return "alarm";
    if (rows.some((r) => r.rowState === "stale" || r.rowState === "unavailable")) return "stale";
    return "ok";
  }

  private _sortRows(rows: LeakRow[]): LeakRow[] {
    const rank: Record<RowState, number> = { wet: 0, unavailable: 1, stale: 1, dry: 2 };
    return [...rows].sort((a, b) => rank[a.rowState] - rank[b.rowState]);
  }

  // ---- since text ----------------------------------------------------------

  private _since(iso?: string): string {
    return (
      formatSince(iso, {
        minutes: this._t("leak_since_minutes"),
        hours: this._t("leak_since_hours"),
        days: this._t("leak_since_days"),
      }, this._now) ?? "—"
    );
  }

  // Duration without the "vor" prefix, for "seit {t}" phrasing.
  private _duration(iso?: string): string {
    return (
      formatSince(iso, {
        minutes: (n) => localizeCount("leak_dur_minutes", n, this._language),
        hours: (n) => localizeCount("leak_dur_hours", n, this._language),
        days: (n) => localizeCount("leak_dur_days", n, this._language),
      }, this._now) ?? "—"
    );
  }

  // ---- actions -------------------------------------------------------------

  private _shutoff(): void {
    const hass = this.hass;
    const valve = this._config?.valve_entity;
    if (!hass || !valve) return;
    if (this._config?.confirm_shutoff && !this._armShutoff) {
      this._armShutoff = true;
      this._armGuard.arm();
      if (this._armTimer) clearTimeout(this._armTimer);
      this._armTimer = window.setTimeout(() => {
        this._armShutoff = false;
        this._armTimer = undefined;
      }, LEAK_ARM_TIMEOUT_MS);
      return;
    }
    if (this._armShutoff && this._armGuard.tooSoon) return;
    const [domain] = valve.split(".");
    const changed = hass.states[valve]?.last_changed;
    const call =
      domain === "valve"
        ? ["valve", "close_valve"]
        : domain === "cover"
          ? ["cover", "close_cover"]
          : ["switch", "turn_off"];
    hass
      .callService(call[0], call[1], { entity_id: valve })
      .then(() => {
        this._shutoffSent = { at: Date.now(), changed };
        this._armShutoff = false;
      })
      // Refused: back to the first question, not stuck on "Sure?".
      .catch(() => {
        this._armShutoff = false;
      });
  }

  /**
   * Whether the water is off, by this button or by anything else — an
   * automation, the valve's own switch. The valve says so itself; the card's
   * own call stands in only while the valve has not answered yet, or cannot:
   * remembered for good, it called a valve closed that had been opened again.
   */
  private _isShutOff(): boolean {
    const valve = this._config?.valve_entity;
    const st = valve ? this.hass?.states[valve] : undefined;
    if (st?.state === "closed" || st?.state === "off") return true;
    const sent = this._shutoffSent;
    if (!sent) return false;
    const age = Date.now() - sent.at;
    if (st?.state === "open" || st?.state === "on") return st.last_changed === sent.changed && age < LEAK_SHUTOFF_ANSWER_MS;
    return age < LEAK_SHUTOFF_UNKNOWN_MS;
  }

  private _ack(): void {
    const hass = this.hass;
    if (!hass) return;
    const siren = this._config?.siren_entity;
    const ack = this._config?.ack_entity;
    if (siren) {
      const [domain] = siren.split(".");
      hass.callService(domain === "siren" ? "siren" : "switch", "turn_off", { entity_id: siren }).catch(() => undefined);
    }
    if (ack) hass.callService("input_boolean", "turn_on", { entity_id: ack }).catch(() => undefined);
  }

  private _moreInfo(entity: string): void {
    openEntityDetail(this, entity);
  }

  private _setTestDate(): void {
    const ent = this._config?.last_test_entity;
    if (!ent || !this.hass) return;
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    const datetime = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
    this.hass.callService("input_datetime", "set_datetime", { entity_id: ent, datetime }).catch(() => undefined);
  }

  // ---- render helpers ------------------------------------------------------

  private _batteryChip(battery: number | undefined): unknown {
    if (battery === undefined) return nothing;
    const warn = this._config?.battery_warn ?? DEFAULT_LEAK_BATTERY_WARN;
    const crit = this._config?.battery_critical ?? DEFAULT_LEAK_BATTERY_CRITICAL;
    const cls = battery <= crit ? "crit" : battery <= warn ? "warn" : "ok";
    return html`<span class="bat ${cls}"><ha-icon icon="mdi:battery"></ha-icon>${battery}</span>`;
  }

  private _renderRow(r: LeakRow): unknown {
    // "reported" only where a `last_reported` backs it; otherwise the card
    // knows when the device was last active, not when it last reported.
    const staleAge =
      r.rowState === "unavailable"
        ? this._t("leak_unreachable")
        : r.lastSeen
          ? this._t(r.reported ? "leak_reported_since" : "leak_active_since").replace("{t}", this._since(r.lastSeen))
          : "";
    const statusLabel =
      r.rowState === "wet"
        ? this._t("leak_status_wet")
        : r.rowState === "unavailable"
          ? this._t("leak_status_unavailable")
          : this._t("leak_status_dry");
    const iconColor =
      r.rowState === "wet" ? LEAK_ALARM_COLOR : r.rowState === "stale" || r.rowState === "unavailable" ? LEAK_STALE_COLOR : "var(--m3p-secondary-text)";
    const extraClass = r.rowState === "wet" ? "row-wet" : r.rowState === "stale" || r.rowState === "unavailable" ? "row-stale" : "";
    return renderListRow({
      host: this,
      key: r.entity,
      icon: r.icon,
      iconColor,
      iconBackground: tintOn(
        this,
        iconColor === "var(--m3p-secondary-text)" ? "var(--primary-text-color)" : iconColor,
        undefined,
        TINT.low,
      ),
      label: r.name,
      extraClass,
      onClick: () => this._moreInfo(r.entity),
      middle: html`
        <div class="lr-name">${r.name}</div>
        <div class="lr-sub ${r.rowState === "stale" ? "stale" : ""}">${staleAge}</div>
      `,
      right: html`
        ${this._batteryChip(r.battery)}
        <span class="status ${r.rowState}">${statusLabel}</span>
      `,
    });
  }

  private _valveChip(): unknown {
    const valve = this._config?.valve_entity;
    if (!valve || !this.hass) return undefined;
    const st = this.hass.states[valve];
    if (!st) return undefined;
    const open = st.state === "open" || st.state === "on";
    const closed = st.state === "closed" || st.state === "off";
    // On its way or gone: Home Assistant's own word for it, never "closed".
    const other = this.hass.formatEntityState?.(st) ?? this._t("unavailable");
    return html`<div
      class="valve-chip m3-no-state ${open ? "open" : closed ? "closed" : "unsure"}"
      role="button"
      tabindex="0" @keydown=${clickOnKey}
      @click=${() => this._moreInfo(valve)}
    >
      ${open ? this._t("leak_valve_open") : closed ? this._t("leak_valve_closed") : other}
    </div>`;
  }

  private _testDueChip(): unknown {
    const days = this._config?.test_interval_days ?? 0;
    const ent = this._config?.last_test_entity;
    if (!days || !ent || !this.hass) return nothing;
    const st = this.hass.states[ent];
    const ts = st ? Date.parse(st.state) : NaN;
    if (isNaN(ts)) return nothing;
    const overdue = this._now - ts > days * 86400_000;
    if (!overdue) return nothing;
    return html`<div class="test-chip m3-no-state" role="button" tabindex="0" @keydown=${clickOnKey} @click=${() => this._setTestDate()}>
      <ha-icon icon="mdi:test-tube"></ha-icon>${this._t("leak_test_due")}
    </div>`;
  }

  // ---- `list` and `grouped` -------------------------------------------------

  /** A sensor as a row: its name, and below it where it is and since when. */
  private _renderSensorRow(r: LeakRow): unknown {
    const silent = r.rowState === "stale" || r.rowState === "unavailable";
    const since =
      r.rowState === "wet"
        ? this._t("leak_alarm_since").replace("{t}", this._duration(r.changedAt))
        : r.rowState === "unavailable"
          ? this._t("leak_unreachable")
          : r.lastSeen
            ? this._t(r.reported ? "leak_reported_since" : "leak_active_since").replace("{t}", this._since(r.lastSeen))
            : "";
    const color = r.rowState === "wet" ? LEAK_ALARM_COLOR : silent ? LEAK_STALE_COLOR : "var(--primary-text-color)";
    return renderListRow({
      host: this,
      key: r.entity,
      icon: r.icon,
      iconColor: r.rowState === "wet" ? "#1c1c1c" : silent ? LEAK_STALE_COLOR : "var(--m3p-secondary-text)",
      iconBackground: r.rowState === "wet" ? LEAK_ALARM_COLOR : tintOn(this, color, undefined, TINT.low),
      label: r.name,
      extraClass: r.rowState === "wet" ? "row-wet" : silent ? "row-stale" : "row-dry",
      onClick: () => this._moreInfo(r.entity),
      middle: html`
        <div class="lr-name">${r.short}</div>
        <div class="lr-sub ${silent ? "stale" : ""}">
          ${r.rowState === "dry" ? html`<span class="narrow">${this._t("leak_status_dry")} · </span>` : nothing}${foldLine(r.area, since)}
        </div>
      `,
      right: html`
        ${this._batteryChip(r.battery)}
        ${r.rowState === "wet"
          ? html`<span class="wet-pill"><ha-icon icon="mdi:water"></ha-icon>${this._t("leak_status_wet")}</span>`
          : silent
            ? html`<ha-icon class="silent-mark" icon="mdi:alert-circle-outline"></ha-icon>`
            : html`<span class="status dry">${this._t("leak_status_dry")}</span>`}
      `,
    });
  }

  /** `grouped`: a dry sensor needs its name and, if low, its battery. */
  private _renderDryChip(r: LeakRow): unknown {
    const low = r.battery !== undefined && r.battery <= (this._config?.battery_warn ?? DEFAULT_LEAK_BATTERY_WARN);
    const crit = low && r.battery! <= (this._config?.battery_critical ?? DEFAULT_LEAK_BATTERY_CRITICAL);
    return html`<button
      type="button"
      class="dry-chip m3-no-state ${low ? "low" : ""}"
      aria-label=${foldLine(r.name, this._t("leak_status_dry"), low && `${r.battery} %`)}
      @click=${() => this._moreInfo(r.entity)}
    >
      <ha-icon icon=${low ? "mdi:battery-alert-variant-outline" : "mdi:check"}></ha-icon>
      <span class="dry-name">${r.short}</span>
      ${low ? html`<span class="dry-bat ${crit ? "crit" : ""}">${r.battery} %</span>` : nothing}
    </button>`;
  }

  private _renderModern(rows: LeakRow[], state: LeakState, head: Headline, bannerColor: string): unknown {
    const grouped = this._config!.layout === "grouped";
    const alarm = state === "alarm";
    const folded = this._fold.folded && !alarm;
    const quiet = state === "ok" && rows.length > 0;
    const valve = quiet || state === "stale" ? this._valveChip() : undefined;
    const test = quiet ? this._testDueChip() : nothing;
    const silent = rows.filter((r) => r.rowState === "stale" || r.rowState === "unavailable");
    const wet = rows.filter((r) => r.rowState === "wet");

    let name = head.title;
    let subtitle = head.subtitle;
    if (quiet) {
      // Folded, the chips have no row of their own: the line says it instead.
      const extra = folded && (test !== nothing || valve);
      const count = localizeCount("leak_count", rows.length, this._language);
      const valveState = this.hass!.states[this._config!.valve_entity ?? ""];
      if (extra) {
        subtitle = foldLine(
          count,
          test !== nothing && this._t("leak_test_due"),
          !!valve &&
            (["open", "on"].includes(valveState.state)
              ? this._t("leak_valve_open")
              : ["closed", "off"].includes(valveState.state)
                ? this._t("leak_valve_closed")
                : (this.hass!.formatEntityState?.(valveState) ?? this._t("unavailable"))),
        );
      }
      if (this._config!.name) {
        name = this._config!.name;
        subtitle = foldLine(head.title, extra ? subtitle : count);
      }
    } else if (state === "stale" && silent.length > 1) {
      subtitle = this._t("leak_stale_multi").replace("{n}", String(silent.length));
    } else if ((alarm && wet.length === 1) || state === "stale") {
      // The time first: a long name is what the line may cut off.
      const r = alarm ? wet[0] : silent[0];
      const since = this._t("leak_alarm_since").replace("{t}", this._duration(r.rowState === "stale" ? r.lastSeen : r.changedAt));
      subtitle = foldLine(since.charAt(0).toLocaleUpperCase(this._language) + since.slice(1), r.short);
    }

    const header = renderCardHeader({
      icon: head.icon,
      name,
      subtitle,
      mark: state === "stale" ? foldMark(this, "attention", bannerColor) : undefined,
      right: alarm ? undefined : this._fold.right(undefined, name),
    });
    if (folded) return header;

    const chips = valve || test !== nothing ? html`<div class="meta-chips">${valve ?? nothing}${test}</div>` : nothing;
    const actions = alarm ? this._renderActions() : nothing;
    if (!rows.length) return header;
    if (!grouped) {
      return html`${header}${chips}${actions}
        ${this._renderLimited(rows, state, (shown) => html`<div class="row-list">${shown.map((r) => this._renderSensorRow(r))}</div>`)}`;
    }
    const dry = rows.filter((r) => r.rowState === "dry");
    return html`${header}${chips}
      ${wet.length
        ? html`<div class="wet-group">
            <div class="row-list">${wet.map((r) => this._renderSensorRow(r))}</div>
            ${actions}
          </div>`
        : nothing}
      ${silent.length ? html`<div class="row-list">${silent.map((r) => this._renderSensorRow(r))}</div>` : nothing}
      ${dry.length
        ? this._renderLimited(dry, state, (shown) => html`<div class="dry-chips">${shown.map((r) => this._renderDryChip(r))}</div>`)
        : nothing}`;
  }

  /**
   * `max_visible`. A long list of quiet sensors is worth keeping short. An alarm
   * is not: whichever sensor is wet must be on screen without another tap, so
   * the limit is dropped as soon as anything is wrong.
   */
  private _renderLimited(rows: LeakRow[], state: LeakState, list: (shown: LeakRow[]) => unknown): unknown {
    const max = state === "alarm" ? 0 : (this._config?.max_visible ?? 0);
    const hidden = max > 0 ? Math.max(0, rows.length - max) : 0;
    return html`
      ${list(max > 0 && !this._showAll ? rows.slice(0, max) : rows)}
      ${hidden > 0
        ? html`<button class="collapse-toggle" @click=${() => (this._showAll = !this._showAll)}>
            <span
              >${this._showAll ? this._t("leak_show_less") : this._t("leak_show_more").replace("{n}", String(hidden))}</span
            >
            <ha-icon class="chevron ${this._showAll ? "open" : ""}" icon="mdi:chevron-down"></ha-icon>
          </button>`
        : nothing}
    `;
  }

  /** During an alarm: shut the water off, silence the siren. */
  private _renderActions(): unknown {
    const done = this._isShutOff();
    const shutoff = !!this._config?.valve_entity;
    const ack = !!(this._config?.siren_entity || this._config?.ack_entity);
    const bar = html`
      <div class="action-bar">
        ${shutoff
          ? html`<button
              class="shutoff ${done ? "done" : ""} ${this._armShutoff ? "armed" : ""}"
              @click=${() => this._shutoff()}
            >
              <ha-icon icon=${done ? "mdi:check" : "mdi:water-off"}></ha-icon>
              <span
                >${done
                  ? this._t("leak_shutoff_done")
                  : this._armShutoff
                    ? this._t("leak_shutoff_confirm")
                    : this._t("leak_shutoff")}</span
              >
            </button>`
          : nothing}
        ${ack
          ? html`<button class="ack" @click=${() => this._ack()} aria-label=${this._t("leak_ack")}>
              <ha-icon icon="mdi:bell-off"></ha-icon>
            </button>`
          : nothing}
      </div>
    `;
    return shutoff || ack ? bar : nothing;
  }

  // Each sensor contributes two entities: the moisture sensor and, if set, the
  // battery sensor whose level the row shows.
  private _watchedEntities(): (string | undefined)[] {
    const hass = this.hass;
    return this._sensors.flatMap((c) => [
      c.entity,
      c.battery_entity,
      c.last_seen_entity,
      ...(hass && c.entity ? deviceSiblings(hass, c.entity) : []),
    ]);
  }

  protected shouldUpdate(changed: PropertyValues): boolean {
    return discoveryChangeMatters(changed, this.hass, this._watchedEntities());
  }

  protected render() {
    if (!this._config || !this.hass) return nothing;
    const rows = this._sortRows(this._buildRows());
    const state = this._cardState(rows);
    const animate = shouldAnimate(this._config.animation) && !isReducedMotion();

    const { textColorCss, secondaryTextColorCss, cardBackgroundCss } = resolveCommonColors(this._config);
    const accent = this._config.accent_color ? resolveThemeColor(this._config.accent_color) : DEFAULT_LEAK_ACCENT;

    const bannerColor = state === "alarm" ? LEAK_ALARM_COLOR : state === "stale" ? LEAK_STALE_COLOR : rows.length ? accent : PALETTE.off;
    const cssVars = buildCssVars({
      "m3p-icon-color": bannerColor,
      // The open valve's blue as a label on its 20 % tint.
      "leak-valve-fg": tintInk(this, "#6ba7dc", undefined, TINT.container),
      "m3p-icon-bg": tintOn(this, bannerColor, undefined, TINT.container),
      // Chip text on the well: measured against the well, 4.5.
      "m3p-chip-fg": foregroundOn(bannerColor, tintOn(this, bannerColor, undefined, TINT.container), 4.5, this),
      "m3p-text": textColorCss,
      "m3p-secondary-text": secondaryTextColorCss,
      "leak-alarm": LEAK_ALARM_COLOR,
      "leak-stale": LEAK_STALE_COLOR,
      "lr-row-height": `${LEAK_ROW_HEIGHT}px`,
      "lr-row-radius": `${LEAK_ROW_RADIUS}px`,
      "lr-row-radius-active": `${LEAK_ROW_RADIUS_ACTIVE}px`,
      "lr-icon-size": `${LEAK_ICON_SIZE}px`,
      "lr-icon-radius": `${LEAK_ICON_RADIUS}px`,
      "lr-row-gap": `${LEAK_ROW_GAP}px`,
      // Fills keep the accent; these twins carry it where it is text.
      // Measured against the row wash these badges actually sit on; against
      // the card they land at 4.46:1.
      "leak-alarm-fg": foregroundOn(LEAK_ALARM_COLOR, listRowSurface(this), 4.5, this),
      "leak-stale-fg": foregroundOn(LEAK_STALE_COLOR, listRowSurface(this), 4.5, this),
      ...foregroundVars(this, {
        "m3p-icon-color": bannerColor,
      }),
    });
    const radius = resolveCornerRadius(this._config.radius ?? DEFAULT_LEAK_RADIUS, this._config.corners);

    const wetRows = rows.filter((r) => r.rowState === "wet");
    const staleRows = rows.filter((r) => r.rowState === "stale" || r.rowState === "unavailable");

    // banner content
    let bannerIcon: string;
    let title: string;
    let subtitle: string;
    if (state === "alarm") {
      bannerIcon = "mdi:water-alert";
      title = this._t("leak_alarm_title");
      subtitle =
        wetRows.length === 1
          ? `${wetRows[0].name} — ${this._t("leak_alarm_since").replace("{t}", this._duration(wetRows[0].changedAt))}`
          : this._t("leak_alarm_multi").replace("{n}", String(wetRows.length));
    } else if (state === "stale") {
      bannerIcon = "mdi:shield-alert";
      title = this._t("leak_stale_title");
      const s = staleRows[0];
      const since = s?.rowState === "stale" ? s.lastSeen : s?.changedAt;
      subtitle = s ? this._t("leak_stale_sub").replace("{name}", s.name).replace("{t}", this._duration(since)) : "";
    } else if (!rows.length) {
      bannerIcon = this._config.icon || "mdi:water-off-outline";
      title = this._t("leak_none");
      subtitle = askLine("sensor", this._language);
    } else {
      bannerIcon = this._config.icon || "mdi:shield-check";
      title = this._t("leak_ok_title");
      const newest = rows
        .map((r) => (r.lastSeen ? Date.parse(r.lastSeen) : 0))
        .reduce((a, b) => Math.max(a, b), 0);
      subtitle = localizeCount("leak_ok_sub", rows.length, this._language, {
        t: newest ? this._since(new Date(newest).toISOString()) : "—",
      });
    }

    const layout = this._config.layout ?? "classic";

    return html`
      <ha-card style=${`${cssVars} border-radius: ${radius};`}>
        <div
          class="card-inner ${glassCardClass(this._config.glass_background)} state-${state} ${layout === "classic" ? "" : `modern layout-${layout}`} ${animate ? "" : "no-animations"}"
          style=${`border-radius: ${radius};${cardBackgroundCss ? ` background: ${cardBackgroundCss};` : ""}`}
        >
          ${layout === "classic"
            ? this._renderClassic(rows, state, { icon: bannerIcon, title, subtitle }, bannerColor, animate)
            : this._renderModern(rows, state, { icon: bannerIcon, title, subtitle }, bannerColor)}
        </div>
      </ha-card>
    `;
  }

  private _renderClassic(rows: LeakRow[], state: LeakState, head: Headline, bannerColor: string, animate: boolean): unknown {
    const { icon, title, subtitle } = head;
    if (this._fold.folded && state !== "alarm") {
      return renderCardHeader({
        icon,
        name: title,
        subtitle,
        mark: state === "stale" ? foldMark(this, "attention", bannerColor) : undefined,
        right: this._fold.right(undefined, title),
      });
    }
    const collapseOk = this._config!.collapse_ok === true && state === "ok";
    const test = state === "ok" ? this._testDueChip() : nothing;
    const valve = state === "ok" ? this._valveChip() : undefined;
    return html`
      <div class="banner ${state} ${test !== nothing && valve ? "both" : ""}">
        <div m3-icon data-fold-part="icon" class="banner-icon ${state === "alarm" && animate ? "pulse" : ""}">
          <ha-icon icon=${icon}></ha-icon>
        </div>
        <div class="banner-text">
          <div class="banner-title">${title}</div>
          <div class="banner-sub">${subtitle}</div>
        </div>
        ${state === "ok" ? html`<div class="banner-right">${test}${valve}</div>` : nothing}
        ${state === "alarm" ? nothing : (this._fold.right(undefined, title) ?? nothing)}
      </div>
      ${state === "alarm" ? this._renderActions() : nothing}
      ${collapseOk
        ? html`<button class="collapse-toggle" @click=${() => (this._expanded = !this._expanded)}>
            <ha-icon icon="mdi:water-check-outline"></ha-icon>
            <span>${this._expanded ? this._t("leak_collapse") : localizeCount("leak_expand", rows.length, this._language)}</span>
            <ha-icon class="chevron ${this._expanded ? "open" : ""}" icon="mdi:chevron-down"></ha-icon>
          </button>`
        : nothing}
      ${!collapseOk || this._expanded
        ? this._renderLimited(rows, state, (shown) => html`<div class="row-list">${shown.map((r) => this._renderRow(r))}</div>`)
        : nothing}
    `;
  }

  static styles = [
    cardHeaderStyles,
    cardFoldStyles,
    glassCardStyles,
    listRowStyles,
    css`
      .card-inner.state-alarm {
        background: color-mix(in srgb, var(--leak-alarm) 9%, var(--ha-card-background, var(--card-background-color)));
        border-color: color-mix(in srgb, var(--leak-alarm) 40%, var(--ha-card-background, var(--card-background-color)));
      }

      .banner {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 13px;
        border-radius: 20px;
        background: color-mix(in srgb, var(--m3p-icon-color) 14%, var(--ha-card-background, var(--card-background-color)));
      }
      .banner.alarm {
        background: color-mix(in srgb, var(--leak-alarm) 20%, var(--ha-card-background, var(--card-background-color)));
      }
      .banner-icon {
        flex-shrink: 0;
        width: 48px;
        height: 48px;
        border-radius: 16px;
        display: flex;
        align-items: center;
        justify-content: center;
        background: var(--m3-icon-background, color-mix(in srgb, var(--m3p-icon-color) 22%, var(--ha-card-background, var(--card-background-color))));
        color: var(--m3p-chip-fg, var(--m3p-icon-color-fg, var(--m3p-icon-color)));
      }
      .banner-icon ha-icon {
        --mdc-icon-size: 26px;
      }
      .banner-icon.pulse {
        animation: leak-pulse 1.6s ease-in-out infinite;
      }
      @keyframes leak-pulse {
        0%, 100% { transform: scale(1); opacity: 1; }
        50% { transform: scale(1.12); opacity: 0.7; }
      }
      .banner-text {
        flex: 1;
        min-width: 0;
      }
      .banner-title {
        font-size: calc(15px * var(--m3-font-scale, 1));
        font-weight: 700;
        color: var(--m3p-text);
      }
      .banner.alarm .banner-title {
        font-size: calc(17px * var(--m3-font-scale, 1));
        color: var(--leak-alarm-fg, var(--leak-alarm));
      }
      .banner-sub {
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        opacity: 0.7;
        color: var(--m3p-secondary-text);
      }
      .banner-right {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
      }
      .valve-chip {
        height: 30px;
        border-radius: 15px;
        padding: 0 12px;
        display: flex;
        align-items: center;
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 600;
        cursor: pointer;
      }
      .valve-chip.open {
        background: color-mix(in srgb, #6ba7dc 20%, var(--ha-card-background, var(--card-background-color)));
        color: var(--leak-valve-fg, #6ba7dc);
      }
      .valve-chip.unsure {
        background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-high, 8%), var(--ha-card-background, var(--card-background-color)));
        color: var(--m3p-text, var(--primary-text-color));
      }

      .valve-chip.closed {
        background: color-mix(in srgb, var(--leak-stale) 20%, var(--ha-card-background, var(--card-background-color)));
        color: var(--leak-stale-fg, var(--leak-stale));
      }
      .test-chip {
        height: 30px;
        border-radius: 15px;
        padding: 0 10px;
        display: flex;
        align-items: center;
        gap: 4px;
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        font-weight: 600;
        cursor: pointer;
        background: color-mix(in srgb, var(--leak-stale) 18%, var(--ha-card-background, var(--card-background-color)));
        color: var(--leak-stale-fg, var(--leak-stale));
      }
      .test-chip ha-icon {
        --mdc-icon-size: 16px;
      }

      .action-bar {
        display: flex;
        gap: 8px;
      }
      .shutoff {
        flex: 1;
        height: 56px;
        border: none;
        border-radius: 28px;
        cursor: pointer;
        background: var(--leak-alarm);
        color: #1c1210;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        font-size: calc(15px * var(--m3-font-scale, 1));
        font-weight: 700;
        transition: border-radius 0.3s ease, background 0.3s ease;
      }
      .shutoff.armed {
        background: color-mix(in srgb, var(--leak-alarm) 70%, #000);
      }
      .shutoff.done {
        background: #81c784;
        border-radius: 16px;
      }
      .shutoff ha-icon {
        --mdc-icon-size: 22px;
      }
      .ack {
        flex: 0 0 56px;
        height: 56px;
        border: none;
        border-radius: 28px;
        cursor: pointer;
        background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-highest, 12%), var(--ha-card-background, var(--card-background-color)));
        color: var(--m3p-text);
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .ack ha-icon {
        --mdc-icon-size: 22px;
      }

      .row-list {
        display: flex;
        flex-direction: column;
        gap: var(--lr-row-gap, 6px);
      }
      .lr-name {
        font-size: max(11px, calc(12px * var(--m3-font-scale, 1)));
        font-weight: 600;
        color: var(--m3p-text);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      /* One line, like the name: in a narrow column "last seen 12 hours ago"
         wrapped word by word and spilled out of the fixed-height row. */
      .lr-sub {
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        opacity: max(0.55, var(--m3-quiet-min, 0));
        color: var(--m3p-secondary-text);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .lr-sub.stale {
        color: var(--leak-stale-fg, var(--leak-stale));
        opacity: 0.9;
      }
      .lr-row.row-wet {
        background: color-mix(in srgb, var(--leak-alarm) 16%, var(--ha-card-background, var(--card-background-color)));
      }
      .lr-row.row-stale {
        background: color-mix(in srgb, var(--leak-stale) 12%, var(--ha-card-background, var(--card-background-color)));
      }
      .bat {
        display: inline-flex;
        align-items: center;
        gap: 2px;
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 700;
        color: var(--m3p-secondary-text);
      }
      .bat ha-icon {
        --mdc-icon-size: 16px;
      }
      .bat.warn {
        color: var(--leak-stale-fg, var(--leak-stale));
      }
      .bat.crit {
        color: var(--leak-alarm-fg, var(--leak-alarm));
      }
      .status {
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        font-weight: 600;
        color: var(--m3p-secondary-text);
        opacity: 0.7;
      }
      .status.wet {
        color: var(--leak-alarm-fg, var(--leak-alarm));
        opacity: 1;
      }
      .lr-right {
        display: flex;
        align-items: center;
        gap: 12px;
      }

      .collapse-toggle {
        width: 100%;
        height: 44px;
        border: none;
        border-radius: 16px;
        cursor: pointer;
        background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone, 6%), var(--ha-card-background, var(--card-background-color)));
        color: var(--m3p-secondary-text);
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        font-size: calc(13px * var(--m3-font-scale, 1));
      }
      .collapse-toggle .chevron {
        transition: transform 0.2s ease;
      }
      .collapse-toggle .chevron.open {
        transform: rotate(180deg);
      }
      .no-animations .banner-icon.pulse {
        animation: none;
      }

      /* Measured against the swatch: the accent on its own tint was barely there
         on a light card. */
      .m3-icon-swatch {
        color: var(--m3p-chip-fg, var(--m3p-icon-color));
      }
      /* Test and valve together leave the text no room beside them. */
      .banner.both {
        flex-wrap: wrap;
      }
      .banner.both .banner-text {
        flex-basis: 0;
      }
      .banner.both .banner-right {
        order: 1;
        flex-basis: 100%;
        flex-wrap: wrap;
      }

      /* ---- list, grouped ---- */
      .modern .row-list {
        container-type: inline-size;
        container-name: leak-rows;
      }
      .modern .lr-name {
        font-size: calc(13px * var(--m3-font-scale, 1));
      }
      .modern .lr-sub {
        opacity: max(0.75, var(--m3-quiet-min, 0));
      }
      .modern .lr-row.row-wet {
        box-shadow: inset 0 0 0 2px var(--leak-alarm);
      }
      .modern .lr-row.row-wet .lr-sub {
        color: var(--m3p-text);
        opacity: 0.9;
      }
      .modern .narrow {
        display: none;
      }
      .wet-pill {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        height: 24px;
        padding: 0 9px 0 7px;
        border-radius: 12px;
        background: var(--leak-alarm);
        color: #1c1c1c;
        font-size: max(11px, calc(11px * var(--m3-font-scale, 1)));
        font-weight: 700;
      }
      .wet-pill ha-icon {
        --mdc-icon-size: 14px;
      }
      .silent-mark {
        --mdc-icon-size: 18px;
        color: var(--leak-stale-fg, var(--leak-stale));
      }
      /* The row's own width: a name needs it more than a healthy battery does. */
      @container leak-rows (max-width: 310px) {
        .bat.ok,
        .status.dry {
          display: none;
        }
        .modern .narrow {
          display: inline;
        }
      }
      .modern.state-alarm {
        box-shadow: inset 0 0 0 1px var(--leak-alarm);
        border-color: var(--leak-alarm);
      }
      .modern.state-alarm .m3-icon-swatch {
        background: var(--leak-alarm);
        color: #1c1c1c;
        animation: leak-ring 1.6s ease-in-out infinite;
      }
      .modern.state-alarm.no-animations .m3-icon-swatch {
        animation: none;
      }
      @keyframes leak-ring {
        50% { border-radius: 50%; box-shadow: 0 0 0 5px color-mix(in srgb, var(--leak-alarm) 30%, transparent); }
      }
      .modern.state-alarm .m3-name {
        font-size: calc(17px * var(--m3-font-scale, 1));
        color: var(--leak-alarm-fg, var(--leak-alarm));
      }
      .modern .action-bar {
        gap: 4px;
      }
      .shutoff {
        min-width: 0;
        overflow-wrap: break-word;
      }
      .modern .shutoff:not(:last-child) {
        border-radius: 28px 8px 8px 28px;
      }
      .modern .ack:not(:first-child) {
        flex-basis: 60px;
        border-radius: 8px 28px 28px 8px;
      }
      .layout-grouped .wet-group {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }
      .layout-grouped .wet-group .shutoff,
      .layout-grouped .wet-group .ack {
        border-radius: 8px;
      }
      .layout-grouped .wet-group .shutoff {
        border-end-start-radius: 16px;
      }
      .layout-grouped .wet-group .action-bar > :last-child {
        border-end-end-radius: 16px;
      }
      .meta-chips,
      .dry-chips {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }
      .meta-chips > *,
      .dry-chip {
        position: relative;
        height: 36px;
        border-radius: 18px;
        padding: 0 14px;
        box-sizing: border-box;
      }
      /* 44px to tap. */
      .meta-chips > *::after,
      .dry-chip::after {
        content: "";
        position: absolute;
        inset: -4px 0;
      }
      .dry-chip {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        max-width: 100%;
        padding-inline-start: 11px;
        border: none;
        cursor: pointer;
        font: inherit;
        font-size: calc(13px * var(--m3-font-scale, 1));
        font-weight: 600;
        line-height: 1.2;
        background: var(--m3p-icon-bg);
        color: var(--m3p-chip-fg);
        transition: border-radius 0.35s ease;
      }
      .state-stale .dry-chip,
      .state-alarm .dry-chip,
      .dry-chip.low {
        background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone-high, 8%), var(--ha-card-background, var(--card-background-color)));
        color: var(--m3p-text);
      }
      .dry-chip:active {
        border-radius: 8px;
      }
      .no-animations .dry-chip {
        transition: none;
      }
      .dry-chip:focus-visible {
        outline: 2px solid var(--m3p-chip-fg, var(--primary-color));
        outline-offset: 2px;
      }
      .dry-chip ha-icon {
        --mdc-icon-size: 16px;
        flex-shrink: 0;
      }
      .dry-name {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .dry-bat {
        flex-shrink: 0;
        font-weight: 700;
        color: var(--leak-stale-fg, var(--leak-stale));
      }
      .dry-bat.crit {
        color: var(--leak-alarm-fg, var(--leak-alarm));
      }

      /* Safari gained color-mix() in 16.2, and an iPod touch 7 or an iPad Air 2
         stops at iOS 15. A plain declaration before each mix cannot serve as the
         fallback: every one of them contains var(), which defers the check until
         after substitution, where failure yields unset rather than the previous
         declaration — the tint did not fade, the fill disappeared entirely. This
         block is the one those browsers alone can see; the tint is what it gives
         up. Backticks are not allowed in here: this is a css template literal. */
      @supports not (color: color-mix(in srgb, red 50%, blue)) {
        .card-inner.state-alarm {
          background: var(--ha-card-background, var(--card-background-color));
        }
        .banner {
          background: var(--ha-card-background, var(--card-background-color));
        }
        .banner.alarm {
          background: var(--ha-card-background, var(--card-background-color));
        }
        .banner-icon {
          background: var(--ha-card-background, var(--card-background-color));
        }
        .valve-chip.open {
          background: var(--ha-card-background, var(--card-background-color));
        }
        .valve-chip.closed {
          background: var(--ha-card-background, var(--card-background-color));
        }
        .test-chip {
          background: var(--ha-card-background, var(--card-background-color));
        }
        .shutoff.armed {
          background: var(--leak-alarm);
        }
        .ack {
          background: var(--ha-card-background, var(--card-background-color));
        }
        .lr-row.row-wet {
          background: var(--ha-card-background, var(--card-background-color));
        }
        .lr-row.row-stale {
          background: var(--ha-card-background, var(--card-background-color));
        }
        .collapse-toggle {
          background: var(--ha-card-background, var(--card-background-color));
        }
        .state-stale .dry-chip,
        .state-alarm .dry-chip,
        .dry-chip.low {
          background: var(--ha-card-background, var(--card-background-color));
        }
      }
      `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-leak-card": M3LeakCard;
  }
}

const windowWithCards = window as unknown as {
  customCards: Array<Record<string, unknown>>;
};
windowWithCards.customCards = windowWithCards.customCards || [];
windowWithCards.customCards.push({
  type: "m3-leak-card",
  name: "M3 Leak Card",
  description:
    "Water leak sensors: calm when dry, impossible to miss on alarm, with a direct shut-off action.",
  preview: true,
  documentationURL: "https://github.com/j0sp0r/m3-cards",
});
