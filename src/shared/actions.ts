import type { HaActionConfig, HomeAssistant } from "../types";
import { openEntityDetail } from "./entity-detail";
import { openConfirmDialog } from "./confirm-dialog";
import { localize } from "../localize";

// The tap/hold/double-tap action config every Lovelace card understands, run
// from one place.
//
// The button card carried its own copy of this until 2.20.1; the copy had
// drifted (no `confirmation`, the card's entity sent alongside an explicit
// target), so it now runs through here like the others.

/**
 * The URL a `url` action may open, or undefined when it may not be opened.
 *
 * `window.open("javascript:…")` runs its payload in the page's own context,
 * with the user's session. That matters here because a card resolves
 * templates anywhere in its config, so `url_path` can be built from an
 * entity's state — and an entity another person can write to then chooses
 * what gets executed. A link is allowed to point anywhere on the web; it is
 * not allowed to stop being a link.
 *
 * So the value is resolved against the current page, and a scheme that can
 * carry a payload of its own is refused: `javascript:`, `data:`, `vbscript:`,
 * `blob:`, `file:` and `about:`. Everything else is a link — the web, a
 * same-origin path, and the custom schemes of apps on a wall panel or phone
 * (`ks://`, `fully://`, `homeassistant://`, `tel:`, `mailto:`), which Home
 * Assistant's own tile and button cards open too (#164).
 */
const UNSAFE_SCHEMES = new Set(["javascript:", "data:", "vbscript:", "blob:", "file:", "about:"]);

export function safeActionUrl(raw: string, base?: string): string | undefined {
  let url: URL;
  try {
    url = new URL(raw, base ?? window.location.href);
  } catch {
    return undefined;
  }
  return UNSAFE_SCHEMES.has(url.protocol) ? undefined : url.href;
}

/**
 * Opens a `url` action's target, or does nothing if it is not openable. An
 * app's own scheme opens in place: handed to a new window, a kiosk browser or
 * the companion app's web view would load it as a page, not pass it on.
 */
export function openActionUrl(raw: string | undefined, newTab: boolean): void {
  if (!raw) return;
  const href = safeActionUrl(raw);
  if (!href) return;
  const web = /^https?:/i.test(href);
  window.open(href, newTab && web ? "_blank" : "_self");
}

function navigate(source: HTMLElement, path: string): void {
  window.history.pushState(null, "", path);
  source.dispatchEvent(
    new CustomEvent("location-changed", {
      bubbles: true,
      composed: true,
      detail: { replace: false },
    }),
  );
}

/**
 * Runs one action.
 *
 * `entityId` is the entity the action defaults to — the more-info target, the
 * toggle target, and the `entity_id` passed to a service that names no target
 * of its own. An action with no entity behind it (a `navigate`, or a service
 * call with an explicit target) works fine without one.
 */
/**
 * Honours an action's `confirmation`, which Home Assistant's own action editor
 * offers, then runs the action — at once when none is set.
 *
 * On the page the question is the suite's own M3 dialog (shared/confirm-dialog);
 * the browser's native `window.confirm` it used to be looked like nothing else
 * in the cards. Without a DOM to mount it in (unit tests in plain node) the
 * native confirm is still the fallback.
 */
function withConfirmation(
  action: HaActionConfig,
  source: EventTarget | undefined,
  hass: HomeAssistant | undefined,
  run: () => void,
): void {
  const confirmation = action.confirmation;
  if (!confirmation) {
    run();
    return;
  }
  const language = hass?.locale?.language ?? hass?.language;
  const text =
    typeof confirmation === "object" && confirmation.text
      ? confirmation.text
      : localize("action_confirm_title", language);
  const canMount =
    typeof document !== "undefined" &&
    typeof HTMLElement !== "undefined" &&
    source instanceof HTMLElement &&
    typeof HTMLDialogElement !== "undefined" &&
    typeof HTMLDialogElement.prototype.showModal === "function";
  if (canMount) {
    openConfirmDialog(
      source,
      {
        title: text,
        confirmLabel: localize("action_confirm_ok", language),
        cancelLabel: localize("action_confirm_cancel", language),
        // A configured question is not necessarily a destructive one: the
        // theme's primary, not the warning red.
        destructive: false,
      },
      run,
    );
    return;
  }
  if (window.confirm(text)) run();
}

/**
 * Opens Home Assistant's sidebar. The frontend's main view listens for
 * `hass-toggle-menu` coming up from anywhere inside it — the header's menu
 * button fires the same event — so it has to bubble out of the card's shadow
 * root. On a phone that slides the drawer in; on a wide screen it expands or
 * collapses the docked sidebar.
 */
export function toggleSidebar(source: EventTarget): void {
  source.dispatchEvent(new CustomEvent("hass-toggle-menu", { bubbles: true, composed: true, detail: {} }));
}

/**
 * The current page with Home Assistant's `edit=1` (open in edit mode) and
 * kiosk-mode's `disable_km` (off for this load): with the header hidden, the
 * edit toolbar — and its Done button — would be hidden too.
 */
export function editDashboardUrl(href: string): string {
  const url = new URL(href);
  url.searchParams.set("edit", "1");
  url.searchParams.set("disable_km", "");
  return url.toString();
}

/** Set while a page opened by `edit-dashboard` waits for its editor to close. */
const EDIT_RETURN_KEY = "m3-edit-dashboard";

/** Reloads the page in edit mode; kiosk-mode only reads its switch on load. */
export function editDashboard(): void {
  try {
    window.sessionStorage.setItem(EDIT_RETURN_KEY, "1");
  } catch {
    // Without storage the header simply stays until the next reload.
  }
  window.location.assign(editDashboardUrl(window.location.href));
}

/** The page without the two switches `edit-dashboard` added. */
export function editReturnUrl(href: string): string {
  const url = new URL(href);
  url.searchParams.delete("edit");
  url.searchParams.delete("disable_km");
  return url.toString();
}

/** Whether Lovelace is in edit mode, or undefined when no dashboard is showing. */
function lovelaceEditMode(): boolean | undefined {
  const main = document.querySelector("home-assistant")?.shadowRoot?.querySelector("home-assistant-main");
  const panel = main?.shadowRoot?.querySelector("ha-panel-lovelace");
  const root = panel?.shadowRoot?.querySelector("hui-root") as { lovelace?: { editMode?: boolean } } | null | undefined;
  return root?.lovelace?.editMode;
}

/**
 * After `edit-dashboard`: once the editor has been open and is closed again
 * (Done), reload without `disable_km`, so kiosk-mode hides the header again
 * instead of leaving it up until the app is next restarted.
 */
export function watchEditReturn(): void {
  let flagged = false;
  try {
    flagged = window.sessionStorage.getItem(EDIT_RETURN_KEY) === "1";
  } catch {
    return;
  }
  if (!flagged) return;
  let seen = false;
  const started = Date.now();
  const forget = (): void => {
    window.clearInterval(timer);
    try {
      window.sessionStorage.removeItem(EDIT_RETURN_KEY);
    } catch {
      // Nothing to clean up then.
    }
  };
  const timer = window.setInterval(() => {
    const mode = lovelaceEditMode();
    if (mode === true) {
      seen = true;
      return;
    }
    // A user who may not edit never gets the editor: stop waiting for it.
    if (!seen && Date.now() - started > 30_000) {
      forget();
      return;
    }
    if (mode !== false || !seen) return;
    forget();
    window.location.replace(editReturnUrl(window.location.href));
  }, 500);
}

export function handleAction(
  source: HTMLElement,
  hass: HomeAssistant | undefined,
  action: HaActionConfig | undefined,
  entityId?: string,
): void {
  if (!hass) return;
  const cfg = action ?? { action: "more-info" as const };
  withConfirmation(cfg, source, hass, () => runAction(source, hass, cfg, entityId));
}

function runAction(source: HTMLElement, hass: HomeAssistant, cfg: HaActionConfig, entityId?: string): void {
  switch (cfg.action) {
    case "none":
      return;
    case "toggle":
      if (!entityId) return;
      hass.callService("homeassistant", "toggle", { entity_id: entityId });
      return;
    case "more-info":
      openEntityDetail(source, entityId);
      return;
    case "call-service":
    case "perform-action": {
      const serviceStr = cfg.perform_action ?? cfg.service;
      if (!serviceStr) return;
      const [domain, service] = serviceStr.split(".");
      if (!domain || !service) return;
      hass.callService(domain, service, {
        // An explicit target replaces the implied entity rather than joining
        // it: `homeassistant.turn_off` with a target list plus the card's own
        // entity would switch off one more thing than the config asked for.
        ...(cfg.target ? {} : entityId ? { entity_id: entityId } : {}),
        ...(cfg.target ?? {}),
        ...(cfg.data ?? cfg.service_data ?? {}),
      });
      return;
    }
    case "navigate":
      if (cfg.navigation_path) navigate(source, cfg.navigation_path);
      return;
    case "url":
      openActionUrl(cfg.url_path, cfg.new_tab !== false);
      return;
    case "sidebar":
      toggleSidebar(source);
      return;
    case "edit-dashboard":
      editDashboard();
      return;
    case "fire-dom-event":
      source.dispatchEvent(new CustomEvent("ll-custom", { bubbles: true, composed: true, detail: cfg }));
      return;
    default:
      return;
  }
}

/** Whether an action would do nothing, so a card can skip the pointer affordances. */
export function isActionable(action: HaActionConfig | undefined): boolean {
  return (action?.action ?? "more-info") !== "none";
}

export interface RunActionContext {
  /** Default `entity_id` target for toggle/perform-action/more-info, when the
   * action config itself doesn't set one. */
  entityId?: string;
  /** Overrides the default `homeassistant.toggle` on `entityId` — e.g. a room
   * tile toggles an explicit list of light entities rather than one entity. */
  toggle?: () => void;
  /** Handles the "popup" action kind (see shared/popup-card.ts). A "popup"
   * action no-ops if this is unset, same as any action a card doesn't wire up. */
  openPopup?: () => void;
  fireMoreInfo: (entityId?: string) => void;
  navigate: (path: string) => void;
  /** A service call was refused or got lost. */
  failed?: () => void;
  /** The element the "sidebar" action's event starts from; without it the
   * action does nothing, as the event must rise from inside the frontend. */
  source?: EventTarget;
}

// Executes a standard HaActionConfig the same way every M3 card's tap/hold/
// double-tap handler wants to: toggle/more-info/perform-action/navigate/url,
// plus the two hooks (toggle/openPopup) a card supplies for the parts that
// aren't generic. Extracted from m3-button-card's inline _handleAction, which
// keeps its own copy rather than migrating onto this (see the lights-overview
// modularization plan) — behavior here matches it exactly for the cases both
// share. Distinct from handleAction() above (upstream's version, used by the
// heading/room/status cards): this one adds the "popup" action kind and lets
// a card override what "toggle" does, which climate-overview and
// lights-overview both need for a tile that represents more than one entity.
export function runHaAction(
  hass: HomeAssistant,
  action: HaActionConfig | undefined,
  ctx: RunActionContext,
): void {
  const cfg: HaActionConfig = action ?? { action: "more-info" };
  // Same confirmation gate handleAction() applies — a "popup" or overridden
  // "toggle" is no less worth confirming than a service call.
  withConfirmation(cfg, ctx.source, hass, () => runCtxAction(hass, cfg, ctx));
}

/** Home Assistant reports a failed call itself; the card only has to take back what it showed. */
function settle(call: unknown, ctx: RunActionContext): void {
  Promise.resolve(call).catch(() => ctx.failed?.());
}

function runCtxAction(hass: HomeAssistant, cfg: HaActionConfig, ctx: RunActionContext): void {
  switch (cfg.action) {
    case "none":
      return;
    case "toggle":
      if (ctx.toggle) {
        ctx.toggle();
        return;
      }
      if (!ctx.entityId) return;
      settle(hass.callService("homeassistant", "toggle", { entity_id: ctx.entityId }), ctx);
      return;
    case "more-info":
      ctx.fireMoreInfo(ctx.entityId);
      return;
    case "popup":
      ctx.openPopup?.();
      return;
    case "call-service":
    case "perform-action": {
      const serviceStr = cfg.perform_action ?? cfg.service;
      if (!serviceStr) return;
      const [domain, service] = serviceStr.split(".");
      if (!domain || !service) return;
      settle(
        hass.callService(domain, service, {
          ...(cfg.target ? {} : ctx.entityId ? { entity_id: ctx.entityId } : {}),
          ...(cfg.target ?? {}),
          ...(cfg.data ?? cfg.service_data ?? {}),
        }),
        ctx,
      );
      return;
    }
    case "navigate":
      if (cfg.navigation_path) ctx.navigate(cfg.navigation_path);
      return;
    case "url":
      openActionUrl(cfg.url_path, cfg.new_tab !== false);
      return;
    case "sidebar":
      if (ctx.source) toggleSidebar(ctx.source);
      return;
    case "edit-dashboard":
      editDashboard();
      return;
    case "fire-dom-event":
      ctx.source?.dispatchEvent(new CustomEvent("ll-custom", { bubbles: true, composed: true, detail: cfg }));
      return;
    default:
      return;
  }
}

// Standard navigate() implementation — pushes history state and fires the
// location-changed event HA's frontend listens for. Identical across every
// card that implements the "navigate" action.
export function navigateTo(host: EventTarget, path: string): void {
  window.history.pushState(null, "", path);
  host.dispatchEvent(new CustomEvent("location-changed", { bubbles: true, composed: true, detail: { replace: false } }));
}
