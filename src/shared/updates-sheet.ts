import { html, css, nothing, unsafeCSS } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { repeat } from "lit/directives/repeat.js";
import {
  DETAIL_BUTTON_RADIUS_PRESSED,
  DETAIL_BUTTON_SIZE,
  DETAIL_CLOSE_RADIUS,
  DETAIL_ICON_RADIUS,
  DETAIL_ICON_SIZE,
} from "../const";
import { localize, type TranslationKey } from "../localize";
import { springTransition } from "./motion";
import { M3SheetBase } from "./sheet-base";
import { inOrder, restarts, selection, updateRun, type RunStatus } from "./update-run";
import type { HomeAssistant, UpdateGroup } from "../types";

// The updates card's "update all": every pending update with a tick, and one
// button for what is ticked. While it runs, the same list shows how far it is.

export interface UpdateSheetRow {
  entity: string;
  name: string;
  group: UpdateGroup;
  groupLabel: string;
  icon: string;
  picture?: string;
  from?: string;
  to?: string;
  percentage?: number;
  /** Icon well and the ink on it. */
  bg: string;
  fg: string;
  firmware: boolean;
  backup: boolean;
  inProgress: boolean;
  /** Why it cannot be ticked. */
  locked?: string;
}

@customElement("m3-updates-sheet")
export class M3UpdatesSheet extends M3SheetBase {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ attribute: false }) public rows: UpdateSheetRow[] = [];
  @property({ attribute: false }) public language = "en";
  @property({ attribute: false }) public onStart?: (rows: UpdateSheetRow[], backup: boolean) => void;

  @state() private _choice = new Map<string, boolean>();
  @state() private _backup = false;
  /** The rows of the run on screen, kept as they were: an installed one is no longer pending. */
  @state() private _run?: UpdateSheetRow[];

  public open(opener?: HTMLElement): void {
    this._choice = new Map();
    if (!updateRun.active) this._run = undefined;
    void this._loadBackupDefault();
    this.present(opener, () => {
      if (this._body) this._body.scrollTop = 0;
    });
  }

  /** The same default Home Assistant's own update dialog starts with. */
  private async _loadBackupDefault(): Promise<void> {
    try {
      const c = await this.hass?.callWS<{ add_on_backup_before_update?: boolean; core_backup_before_update?: boolean } | undefined>({
        type: "hassio/update/config/info",
      });
      this._backup = !!(c?.add_on_backup_before_update || c?.core_backup_before_update);
    } catch {
      this._backup = false;
    }
  }

  private _t(key: TranslationKey, vars: Record<string, string | number> = {}): string {
    let s = localize(key, this.language);
    for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, () => String(v));
    return s;
  }

  private _toggle(row: UpdateSheetRow, on: boolean): void {
    const next = new Map(this._choice).set(row.entity, on);
    // Only one restart per run: the other one's tick moves over.
    if (on && restarts(row.group)) for (const r of this.rows) if (r !== row && restarts(r.group)) next.set(r.entity, false);
    this._choice = next;
  }

  private _toggleAll(rows: UpdateSheetRow[], on: boolean): void {
    const core = rows.find((r) => r.group === "core") ?? rows.find((r) => restarts(r.group));
    this._choice = new Map(rows.map((r) => [r.entity, on && (!restarts(r.group) || r === core)]));
  }

  private _start(picked: UpdateSheetRow[]): void {
    const rows = inOrder(picked);
    this._run = rows;
    this.onStart?.(rows, this._backup);
    if (this._body) this._body.scrollTop = 0;
  }

  protected renderContent() {
    const running = this._run ?? (updateRun.active ? (updateRun.items as UpdateSheetRow[]) : undefined);
    return running ? this._renderRun(running) : this._renderPick();
  }

  private _renderHeader(subtitle: string) {
    return html`
      <div class="header">
        <div class="icon"><ha-icon icon="mdi:package-up"></ha-icon></div>
        <div class="titles">
          <div class="title">${this._t("updates_all_title")}</div>
          <div class="subtitle" aria-live="polite">${subtitle}</div>
        </div>
        <button class="close" @click=${this._close} aria-label=${this._t("dialog_close")}>
          <ha-icon icon="mdi:close"></ha-icon>
        </button>
      </div>
    `;
  }

  private _renderPick() {
    const free = this.rows.filter((r) => !r.locked && !r.inProgress);
    const rest = this.rows.filter((r) => r.locked || r.inProgress);
    const picked = selection(free, this._choice);
    const chosen = free.filter((r) => picked.has(r.entity));
    const usual = free.filter((r) => !r.firmware);
    const firmware = free.filter((r) => r.firmware);
    const machine = free.filter((r) => restarts(r.group));
    // Everything that fits in one run is ticked.
    const full = chosen.length === free.length - Math.max(0, machine.length - 1);
    const list = (rows: UpdateSheetRow[]) =>
      html`<div class="list">${repeat(rows, (r) => r.entity, (r) => this._renderPickRow(r, picked.has(r.entity)))}</div>`;
    return html`
      ${this._renderHeader(this._t("updates_all_selected", { n: chosen.length, total: free.length }))}
      ${free.length > 1
        ? html`<button class="all" @click=${() => this._toggleAll(free, !full)}>
            <ha-icon icon=${full ? "mdi:checkbox-multiple-blank-outline" : "mdi:checkbox-multiple-marked-outline"}></ha-icon>
            ${this._t(full ? "updates_all_none" : "updates_all_every")}
          </button>`
        : nothing}
      ${usual.length ? list(usual) : nothing}
      ${machine.length > 1 ? html`<p class="hint">${this._t("updates_all_one_restart")}</p>` : nothing}
      ${firmware.length
        ? html`<h3>${this._t("updates_group_firmware")}</h3>
            <p class="hint">${this._t("updates_all_firmware_hint")}</p>
            ${list(firmware)}`
        : nothing}
      ${rest.length
        ? html`<h3>${this._t("updates_all_not_here")}</h3>
            <div class="list">
              ${rest.map((r) => html`<div class="row locked">${this._renderRowText(r, r.locked ?? this._t("updates_installing"))}</div>`)}
            </div>`
        : nothing}
      ${chosen.some((r) => r.backup)
        ? html`<button class="row backup" role="switch" aria-checked=${this._backup ? "true" : "false"} @click=${() => (this._backup = !this._backup)}>
            <span class="well plain"><ha-icon icon="mdi:backup-restore"></ha-icon></span>
            <span class="text">
              <span class="name">${this._t("updates_all_backup")}</span>
              <span class="sub">${this._t("updates_all_backup_hint")}</span>
            </span>
            <span class="switch ${this._backup ? "on" : ""}"></span>
          </button>`
        : nothing}
      ${chosen.some((r) => restarts(r.group)) ? html`<p class="hint">${this._t("updates_all_restart")}</p>` : nothing}
      <button class="go" ?disabled=${!chosen.length} @click=${() => this._start(chosen)}>
        <ha-icon icon="mdi:tray-arrow-down"></ha-icon>
        ${chosen.length ? this._t("updates_all_install", { n: chosen.length }) : this._t("updates_all_nothing")}
      </button>
    `;
  }

  private _renderRowText(row: UpdateSheetRow, sub: string) {
    return html`
      <span class="well" style=${`background: ${row.bg}; color: ${row.fg};`}>
        ${row.picture ? html`<img src=${row.picture} alt="" />` : html`<ha-icon icon=${row.icon}></ha-icon>`}
      </span>
      <span class="text">
        <span class="name">${row.name}</span>
        <span class="sub">${sub}</span>
      </span>
    `;
  }

  private _versions(row: UpdateSheetRow): string {
    const v = row.from && row.to ? `${row.from} → ${row.to}` : (row.to ?? "");
    // "Home Assistant Core" is its own group: said once, the versions fit.
    if (v && restarts(row.group)) return v;
    return v ? `${row.groupLabel} · ${v}` : row.groupLabel;
  }

  private _renderPickRow(row: UpdateSheetRow, on: boolean) {
    return html`
      <button class="row ${on ? "on" : ""}" role="checkbox" aria-checked=${on ? "true" : "false"} @click=${() => this._toggle(row, !on)}>
        ${this._renderRowText(row, this._versions(row))}
        <span class="tick ${on ? "on" : ""}"><ha-icon icon="mdi:check"></ha-icon></span>
      </button>
    `;
  }

  private _renderRun(rows: UpdateSheetRow[]) {
    const status = new Map<string, RunStatus>(rows.map((r) => [r.entity, updateRun.status(r.entity, this.hass)]));
    const done = [...status.values()].filter((s) => s === "done").length;
    const label = (r: UpdateSheetRow): string => {
      const s = status.get(r.entity);
      const percent = this.hass?.states[r.entity]?.attributes.update_percentage;
      if (s === "running") return typeof percent === "number" ? `${Math.round(percent)} %` : this._t("updates_installing");
      return this._t(s === "done" ? "updates_all_done" : s === "failed" ? "updates_all_failed" : "updates_all_waiting");
    };
    const ICONS: Record<RunStatus, string> = { waiting: "mdi:clock-outline", running: "mdi:progress-download", done: "mdi:check", failed: "mdi:close" };
    return html`
      ${this._renderHeader(this._t("updates_all_progress", { n: done, total: rows.length }))}
      <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax=${rows.length} aria-valuenow=${done}>
        <div class="fill" style=${`width: ${(done / rows.length) * 100}%;`}></div>
      </div>
      <div class="list">
        ${rows.map((r) => {
          const s = status.get(r.entity)!;
          return html`<div class="row run-${s}">
            ${this._renderRowText(r, `${label(r)}${r.to ? ` · ${r.to}` : ""}`)}
            <span class="tick ${s}"><ha-icon icon=${ICONS[s]}></ha-icon></span>
          </div>`;
        })}
      </div>
      ${updateRun.active ? html`<p class="hint">${this._t("updates_all_background")}</p>` : nothing}
      <button class="go tonal" @click=${this._close}>${this._t("dialog_close")}</button>
    `;
  }

  static styles = [
    M3SheetBase.styles,
    css`
      button {
        font: inherit;
        color: inherit;
        -webkit-tap-highlight-color: transparent;
      }
      .header {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 0 0 12px;
      }
      .icon {
        flex: none;
        width: ${DETAIL_ICON_SIZE}px;
        height: ${DETAIL_ICON_SIZE}px;
        border-radius: ${DETAIL_ICON_RADIUS}px;
        display: grid;
        place-items: center;
        background: color-mix(in srgb, var(--primary-color) 22%, transparent);
        color: var(--primary-color);
        --mdc-icon-size: 22px;
      }
      .titles {
        flex: 1;
        min-width: 0;
      }
      .title {
        font-size: calc(18px * var(--m3-font-scale, 1));
        font-weight: 700;
        line-height: 1.25;
      }
      .subtitle {
        font-size: calc(13px * var(--m3-font-scale, 1));
        color: var(--secondary-text-color);
      }
      .close {
        flex: none;
        width: ${DETAIL_BUTTON_SIZE}px;
        height: ${DETAIL_BUTTON_SIZE}px;
        border: none;
        padding: 0;
        display: grid;
        place-items: center;
        border-radius: ${DETAIL_CLOSE_RADIUS}px;
        background: color-mix(in srgb, currentColor 10%, transparent);
        cursor: pointer;
        --mdc-icon-size: 18px;
        transition: ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))};
      }
      .close:active {
        border-radius: ${DETAIL_BUTTON_RADIUS_PRESSED}px;
      }
      .all {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        height: 44px;
        margin: 0 0 8px;
        padding: 0 16px 0 12px;
        border: none;
        border-radius: 22px;
        background: color-mix(in srgb, currentColor 8%, transparent);
        font-size: calc(14px * var(--m3-font-scale, 1));
        font-weight: 600;
        cursor: pointer;
        --mdc-icon-size: 20px;
      }
      h3 {
        margin: 18px 0 2px;
        font-size: calc(14px * var(--m3-font-scale, 1));
        font-weight: 700;
      }
      .hint {
        margin: 4px 0 8px;
        font-size: calc(13px * var(--m3-font-scale, 1));
        line-height: 1.4;
        color: var(--secondary-text-color);
      }
      .list {
        display: flex;
        flex-direction: column;
        gap: 3px;
      }
      .row {
        display: flex;
        align-items: center;
        gap: 12px;
        width: 100%;
        box-sizing: border-box;
        min-height: 60px;
        padding: 8px 12px;
        border: none;
        border-radius: 8px;
        text-align: start;
        background: color-mix(in srgb, var(--primary-text-color) var(--m3-tone, 6%), transparent);
        transition:
          background 160ms ease,
          ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))};
      }
      button.row {
        cursor: pointer;
      }
      .list .row:first-child {
        border-start-start-radius: 20px;
        border-start-end-radius: 20px;
      }
      .list .row:last-child {
        border-end-start-radius: 20px;
        border-end-end-radius: 20px;
      }
      .list .row.on {
        border-radius: 20px;
        background: color-mix(in srgb, var(--primary-color) 20%, transparent);
      }
      .row.locked {
        opacity: 0.65;
      }
      .row.backup {
        margin-top: 12px;
        border-radius: 20px;
      }
      .well {
        flex: none;
        display: grid;
        place-items: center;
        width: 38px;
        height: 38px;
        border-radius: 12px;
        overflow: hidden;
        --mdc-icon-size: 20px;
      }
      .well.plain {
        background: color-mix(in srgb, currentColor 10%, transparent);
      }
      .well img {
        width: 100%;
        height: 100%;
        object-fit: contain;
      }
      .text {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
      }
      .name,
      .sub {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .name {
        font-size: calc(15px * var(--m3-font-scale, 1));
        font-weight: 600;
      }
      .sub {
        font-size: calc(13px * var(--m3-font-scale, 1));
        color: var(--secondary-text-color);
      }
      .backup .sub {
        white-space: normal;
      }
      .tick {
        flex: none;
        display: grid;
        place-items: center;
        box-sizing: border-box;
        width: 28px;
        height: 28px;
        border-radius: 50%;
        border: 2px solid color-mix(in srgb, currentColor 45%, transparent);
        --mdc-icon-size: 18px;
        transition: ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))};
      }
      .tick ha-icon {
        opacity: 0;
      }
      .tick.on,
      .tick.done {
        border-color: transparent;
        border-radius: 8px;
        background: var(--primary-color);
        color: var(--m3-on-primary, #1c1c1c);
      }
      .tick.waiting,
      .tick.running {
        border-color: transparent;
      }
      .tick.failed {
        border-color: transparent;
        color: var(--error-color, #db4437);
      }
      .tick.on ha-icon,
      .tick.done ha-icon,
      .tick.waiting ha-icon,
      .tick.running ha-icon,
      .tick.failed ha-icon {
        opacity: 1;
      }
      .switch {
        flex: none;
        position: relative;
        height: 28px;
        width: 48px;
        border-radius: 14px;
        background: color-mix(in srgb, currentColor 22%, transparent);
        transition: background 160ms ease;
      }
      .switch::after {
        content: "";
        position: absolute;
        top: 6px;
        inset-inline-start: 6px;
        width: 16px;
        height: 16px;
        border-radius: 50%;
        background: currentColor;
        transition: ${unsafeCSS(springTransition(["inset-inline-start"], "fast-spatial"))};
      }
      .switch.on {
        background: var(--primary-color);
        color: var(--m3-on-primary, #1c1c1c);
      }
      .switch.on::after {
        inset-inline-start: 26px;
      }
      .bar {
        height: 8px;
        margin: 0 0 12px;
        border-radius: 4px;
        overflow: hidden;
        background: color-mix(in srgb, currentColor 12%, transparent);
      }
      .fill {
        height: 100%;
        border-radius: 4px;
        background: var(--primary-color);
        transition: ${unsafeCSS(springTransition(["width"], "default-spatial"))};
      }
      /* Stays in reach under a long list. */
      .go {
        position: sticky;
        bottom: 12px;
        z-index: 1;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 10px;
        width: 100%;
        height: 56px;
        margin-top: 16px;
        border: none;
        border-radius: 28px;
        background: var(--primary-color);
        color: var(--m3-on-primary, #1c1c1c);
        font-size: calc(16px * var(--m3-font-scale, 1));
        font-weight: 700;
        box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35);
        cursor: pointer;
        --mdc-icon-size: 22px;
        transition: ${unsafeCSS(springTransition(["border-radius"], "fast-spatial"))};
      }
      .go:active {
        border-radius: 16px;
      }
      .go:disabled,
      .go.tonal {
        background: color-mix(in srgb, var(--primary-text-color) 16%, var(--card-background-color, #1c1c1c));
        color: var(--primary-text-color);
      }
      .go:disabled {
        cursor: default;
        box-shadow: none;
      }
      button:focus-visible {
        outline: 2px solid var(--primary-color);
        outline-offset: 2px;
      }
      @media (prefers-reduced-motion: reduce) {
        * {
          transition: none !important;
        }
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-updates-sheet": M3UpdatesSheet;
  }
}
