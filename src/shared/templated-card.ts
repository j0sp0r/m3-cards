import type { LitElement, PropertyDeclaration, PropertyValues } from "lit";
import { ConfigTemplateResolver } from "./config-templates";
import type { HomeAssistant } from "../types";
import { closeSheetOf, forwardHassToSheet } from "./entity-detail";
import { setProfileNumberFormat, setProfileTimeFormat } from "./formatting";
import { attachCardHaptics } from "./card-haptics";
import { TRANSLATIONS_LOADED_EVENT } from "../localize";
import { shouldAnimate, type AnimationMode } from "./animation";
import { applyMotionScheme, syncStill } from "./motion";
import { releaseCardPicker, syncCardPicker } from "./picker-tile";
import { askLine, renderPlaceholder, type AskFor } from "./card-placeholder";
import { syncSurface } from "./color-config";
import { syncIconShape, themeIconShape, type IconShape } from "./icon-shape";
import { LONG_NAMES_VAR, LongNameSlider, OWN_LONG_NAMES_CARDS, inheritedLongNames, isLongNames, type LongNames } from "./long-names";
import { heldFontScale, syncFontScale } from "./font-scale";

/**
 * A dialog in a card's template must not outlive the card's visit: put back
 * with its view it would be open without being modal, in the middle of the
 * card. `cancel` first, which is where cards without a `close` handler forget
 * what the dialog was for.
 */
function closeOwnDialogs(root: ShadowRoot | null): void {
  for (const dialog of root?.querySelectorAll<HTMLDialogElement>("dialog[open]") ?? []) {
    dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
    if (dialog.open) dialog.close();
  }
}

// Jinja2 in a card's own config, for every card at once.
//
// A card binds its name, icon or colour to an entity's state, and that is all it
// can do: "Kitchen", or the raw value — never "Kitchen · 21.4 °C", and never an
// icon that depends on two entities at once. Mushroom's template card can do
// that, so a dashboard moved over from mushroom loses it, and the workaround is
// a template-sensor helper in the Home Assistant config for every card that
// needs one.
//
// A card mixed with this gets it without knowing. Any string in its config
// containing `{{` or `{%` is subscribed over Home Assistant's `render_template`
// websocket subscription — the same live subscription the nav card already uses
// for its entries — and substituted before the card renders. Which strings
// those are is up to whoever wrote the dashboard: the mixin has no list of
// fields, so anything a card reads out of its config can be templated.
//
// HOW IT ATTACHES
//
// Not by wrapping `setConfig`. Every card does real work in there — building
// nested cards, pulling the entity registry over the websocket, reading
// collapse state — and running all of it again just to get a new string in
// would make a templated name cost as much as a dashboard reload. So the mixin
// hooks `willUpdate`, which runs before every render, and swaps `_config` for a
// resolved copy at that point. setConfig runs once per config, as before; a
// pushed value costs one substitution and one render.
//
// Cards need no change of their own beyond mixing this in: they go on reading
// `this._config`, which is now the config they were given with the templates
// already rendered.
//
// A card whose config holds no template pays one small object per instance and
// two identity comparisons per update, and nothing else: no subscription, no
// manager, no copy of the config, no extra render. Its `_config` stays the very
// object its own setConfig built.

// The `any[]` rest parameter is what TypeScript requires of a mixin's base
// constructor; nothing here reads the arguments.
type Constructor<T> = new (...args: any[]) => T;

/**
 * The two members the mixin reaches for on the card.
 *
 * Both are declared by the cards themselves — `_config` as a private `@state()`
 * and `hass` as a plain property on most cards but as an accessor pair on a
 * couple of them — and re-declaring either here would clash with those
 * declarations rather than unify with them. One cast, in one place, is the
 * honest way to state what the mixin expects of its host: the config in
 * `_config`, Home Assistant in `hass`.
 */
interface TemplatedCardHost {
  _config?: unknown;
  hass?: HomeAssistant;
}

export interface TemplatedCardMixin {
  /** The config as the author wrote it, templates unrendered. */
  readonly rawConfig: unknown;
  /**
   * For `setConfig`, instead of throwing when the one thing a card is about is
   * not chosen yet: the card shows what to pick until a config arrives.
   */
  askFor(what: AskFor): void;
}

export const TemplatedCard = <T extends Constructor<LitElement>>(
  Base: T,
): T & Constructor<TemplatedCardMixin> =>
  class TemplatedCardElement extends Base {
    private readonly _templates = new ConfigTemplateResolver(() => this.requestUpdate());
    private _detachHaptics?: () => void;
    private _themeShape?: IconShape;
    private _asking?: AskFor;
    private _heldScale?: number;
    private _themeNames?: LongNames;
    private _nameSlider?: LongNameSlider;
    private _shapeThemes?: unknown;
    // Translations from a user's own resource module may arrive after this card
    // has rendered in English (localize.ts). Nothing about the card changed, so
    // nothing else would ask for the render that shows them.
    private readonly _onTranslations = (): void => this.requestUpdate();

    public get rawConfig(): unknown {
      return this._templates.rawConfig;
    }

    public askFor(what: AskFor): void {
      this._asking = what;
      (this as unknown as TemplatedCardHost)._config = undefined;
      this.requestUpdate();
    }

    public connectedCallback(): void {
      super.connectedCallback();
      syncCardPicker(this);
      // Home Assistant keeps view elements in a cache and re-inserts the same
      // card when you navigate back, and a reconnect changes no property — so
      // without this nothing would ask for the update that reopens the
      // subscriptions closed on the way out.
      if (this._templates.active || this._nameSlider) this.requestUpdate();
      window.addEventListener(TRANSLATIONS_LOADED_EVENT, this._onTranslations);
      // A theme with `--m3-motion: standard` gets the standard springs here.
      applyMotionScheme(this);
      this._shapeThemes = undefined;
      // A light vibration on every tap on a control (shared/card-haptics.ts).
      // `haptics: false` turns it off per card; a card that fires its own
      // haptics sets `ownHaptics` so a tap does not vibrate twice.
      if (!(this.constructor as { ownHaptics?: boolean }).ownHaptics) {
        this._detachHaptics ??= attachCardHaptics(
          this,
          () => ((this as unknown as TemplatedCardHost)._config as { haptics?: boolean } | undefined)?.haptics !== false,
        );
      }
    }

    public disconnectedCallback(): void {
      this._templates.close();
      window.removeEventListener(TRANSLATIONS_LOADED_EVENT, this._onTranslations);
      this._detachHaptics?.();
      this._detachHaptics = undefined;
      this._nameSlider?.stop();
      closeSheetOf(this);
      closeOwnDialogs(this.shadowRoot);
      releaseCardPicker(this);
      super.disconnectedCallback();
    }

    // The detail sheet (shared/detail-sheet.ts) lives in this card's shadow root
    // and shows live values, so it needs every new `hass` — including the
    // ones the card's own shouldUpdate decides are not worth a render, which
    // is most of them. Every property write passes through here, render or
    // not; willUpdate would only see the ones that render.
    public requestUpdate(
      name?: PropertyKey,
      oldValue?: unknown,
      options?: PropertyDeclaration,
      useNewValue?: boolean,
      newValue?: unknown,
    ): void {
      super.requestUpdate(name, oldValue, options, useNewValue, newValue);
      if (name === "hass") {
        const hass = (this as unknown as TemplatedCardHost).hass;
        forwardHassToSheet(this, hass);
        setProfileNumberFormat(hass?.locale?.number_format);
        setProfileTimeFormat(hass?.locale?.time_format);
      }
    }

    // Before every render, and no card overrides it (unlike willUpdate, which
    // a few cards replace without calling super): `animation: off` stops
    // every CSS transition in the card (shared/motion.ts, syncStill).
    protected update(changed: PropertyValues): void {
      const mode = ((this as unknown as TemplatedCardHost)._config as { animation?: AnimationMode } | undefined)?.animation;
      syncStill(this, !shouldAnimate(mode));
      // `icon_shape`, or the theme's: read again only when the theme changed.
      const { _config, hass } = this as unknown as TemplatedCardHost;
      const themes = (hass as { themes?: unknown } | undefined)?.themes ?? this;
      if (themes !== this._shapeThemes && this.isConnected) {
        this._shapeThemes = themes;
        this._themeShape = themeIconShape(this);
        this._heldScale = heldFontScale(this);
        this.style.removeProperty(LONG_NAMES_VAR);
        this._themeNames = inheritedLongNames(this);
        syncSurface(this);
      }
      syncIconShape(this, (_config as { icon_shape?: unknown } | undefined)?.icon_shape, this._themeShape);
      syncFontScale(this, (_config as { font_scale?: unknown } | undefined)?.font_scale, this._heldScale);
      if (this._asking && !_config) {
        // The card's own render has nothing to work with; this one update
        // draws the placeholder in its stead.
        const own = this as unknown as { render?: () => unknown };
        const what = this._asking;
        own.render = () => renderPlaceholder(this, askLine(what, hass?.locale?.language ?? hass?.language));
        try {
          super.update(changed);
        } finally {
          delete own.render;
        }
        return;
      }
      this._asking = undefined;
      super.update(changed);
      this._syncLongNames((_config as { long_names?: unknown } | undefined)?.long_names, shouldAnimate(mode));
    }

    /** `long_names`, or the theme's (shared/long-names.ts); the cards inside this one inherit it. */
    private _syncLongNames(configured: unknown, animate: boolean): void {
      const own = isLongNames(configured) ? configured : undefined;
      if (this.style.getPropertyValue(LONG_NAMES_VAR) !== (own ?? "")) {
        if (own) this.style.setProperty(LONG_NAMES_VAR, own);
        else this.style.removeProperty(LONG_NAMES_VAR);
      }
      const names = animate && !OWN_LONG_NAMES_CARDS.has(this.localName) ? (own ?? this._themeNames ?? "cut") : "cut";
      if (names === "cut" && !this._nameSlider) return;
      this._nameSlider ??= new LongNameSlider(this);
      this._nameSlider.sync(names);
    }

    protected willUpdate(changed: PropertyValues): void {
      super.willUpdate(changed);

      const host = this as unknown as TemplatedCardHost;
      const resolved = this._templates.sync(host._config, host.hass);
      if (resolved === host._config) return;

      // Written straight to the card's reactive `_config`. Inside willUpdate
      // that folds into the render already in flight rather than scheduling a
      // second one, and the card reads its resolved config without knowing any
      // of this happened.
      host._config = resolved;
    }
  };
