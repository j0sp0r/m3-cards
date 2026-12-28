import { css, html, nothing, unsafeCSS, type TemplateResult } from "lit";
import { ref } from "lit/directives/ref.js";
import {
  ALARM_KEY_GAP,
  ALARM_KEY_RADIUS_PRESSED,
  ALARM_KEY_SIZE,
  ALARM_SHAKE_MS,
  KEYPAD_KEY_IN_MS,
  KEYPAD_MAX_WIDTH,
  KEYPAD_STAGGER_MS,
  KEYPAD_UNFOLD_MS,
} from "../const";
import { STANDARD_EASING } from "./animation";
import type { CodeFormat } from "./alarm";

// The code entry of the alarm card (#47) and the lock card. A number code
// gets a keypad — a full-width grid of pill keys that square off while
// pressed, and a field with a dot per digit typed — a text code a field. Nothing is submitted by itself after
// some number of digits: codes differ in length, so there is a confirm
// button, and Enter.
//
// The code lives only in the card's state for as long as it is being typed.
// It is not logged, not stored, and the card clears it after every attempt.

export interface KeypadParams {
  format: CodeFormat;
  /** The heading: what the code is for. */
  title: string;
  code: string;
  error?: string;
  /** Bumped on a rejected code; a change restarts the shake. */
  shake: number;
  busy: boolean;
  labels: { confirm: string; cancel: string; delete: string; code: string };
  onDigit: (d: string) => void;
  onDelete: () => void;
  onInput: (value: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
}

/**
 * The keypad takes the focus as it opens, so digits and Escape reach it from
 * a keyboard at once — unless the focus is somewhere else on the page, where
 * a countdown that opens it by itself must not pull it away.
 */
function focusKeypad(el: Element | undefined): void {
  if (!el) return;
  requestAnimationFrame(() => {
    const root = el.getRootNode() as ShadowRoot | Document;
    if (!el.isConnected || !(root.activeElement || document.activeElement === document.body)) return;
    (el.querySelector<HTMLElement>("input") ?? (el as HTMLElement)).focus({ preventScroll: true });
  });
}

const DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

export function renderKeypad(p: KeypadParams): TemplateResult {
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === "Enter") {
      // On a button it is that button's: Enter on Cancel sent the code.
      if ((e.target as Element | null)?.closest?.("button")) return;
      e.preventDefault();
      p.onSubmit();
    } else if (e.key === "Escape") {
      e.preventDefault();
      p.onCancel();
    } else if (p.format === "number" && /^[0-9]$/.test(e.key)) {
      e.preventDefault();
      p.onDigit(e.key);
    } else if (p.format === "number" && e.key === "Backspace") {
      e.preventDefault();
      p.onDelete();
    }
  };
  const shake = p.shake % 2 ? "shake-a" : p.shake ? "shake-b" : "";
  // The wrapper unfolds from nothing (grid rows 0fr → 1fr) so the card grows
  // smoothly instead of jumping; the keys follow one after another.
  return html`
    <div class="keypad-unfold"><div class="keypad-clip">
    <div class="keypad ${shake}" role="group" aria-label=${p.title} tabindex="-1" @keydown=${onKey} ${ref(focusKeypad)}>
      <div class="keypad-head">
        <div class="keypad-title">${p.title}</div>
        <button class="keypad-close" aria-label=${p.labels.cancel} title=${p.labels.cancel} @click=${p.onCancel}>
          <ha-icon icon="mdi:close"></ha-icon>
        </button>
      </div>
      ${p.format === "number"
        ? html`
            <div class="keypad-field ${p.error ? "error" : ""}" aria-label=${p.labels.code} aria-live="polite">
              ${p.code.length
                ? Array.from(p.code).map(() => html`<span class="keypad-dot"></span>`)
                : html`<span class="keypad-placeholder">${p.labels.code}</span>`}
            </div>
            ${p.error ? html`<div class="keypad-error" role="alert">${p.error}</div>` : nothing}
            <div class="keypad-grid">
              ${DIGITS.map((d, i) => key(d, () => p.onDigit(d), p.busy, undefined, "digit", i))}
              ${key(p.labels.delete, p.onDelete, p.busy || !p.code, "mdi:backspace-outline", "delete", 9)}
              ${key("0", () => p.onDigit("0"), p.busy, undefined, "digit", 10)}
              ${key(p.labels.confirm, p.onSubmit, p.busy, "mdi:check", "confirm", 11)}
            </div>
          `
        : html`
            <div class="keypad-text">
              <input
                type="password"
                autocomplete="off"
                class=${p.error ? "error" : ""}
                .value=${p.code}
                aria-label=${p.labels.code}
                placeholder=${p.labels.code}
                @input=${(e: Event) => p.onInput((e.target as HTMLInputElement).value)}
              />
              ${key(p.labels.confirm, p.onSubmit, p.busy, "mdi:check", "confirm")}
            </div>
            ${p.error ? html`<div class="keypad-error" role="alert">${p.error}</div>` : nothing}
          `}
    </div>
    </div></div>
  `;
}

function key(label: string, onClick: () => void, disabled: boolean, icon?: string, kind = "digit", index = 0): TemplateResult {
  // Row by row, then a little along the row: the pad fills in from the top.
  const delay = Math.floor(index / 3) * KEYPAD_STAGGER_MS + (index % 3) * (KEYPAD_STAGGER_MS / 3);
  return html`<button
    class="keypad-key ${kind}"
    style=${`animation-delay: ${delay}ms;`}
    aria-label=${label}
    title=${icon ? label : nothing}
    ?disabled=${disabled}
    @click=${onClick}
  >
    ${icon ? html`<ha-icon icon=${icon}></ha-icon>` : label}
  </button>`;
}

const EASING = unsafeCSS(STANDARD_EASING);

export const keypadStyles = css`
  /* M3 Expressive: the keys fill the card's width as a grid of pills that
     square off and give a little when pressed; the code sits in a field of
     its own, its dots popping in; the last row is delete, 0 and a filled
     confirm. Wide cards cap the pad so the keys do not turn into bars. */
  .keypad-unfold {
    display: grid;
    grid-template-rows: 1fr;
    animation: keypad-unfold ${unsafeCSS(KEYPAD_UNFOLD_MS)}ms ${EASING};
  }

  .keypad-clip {
    min-height: 0;
    overflow: hidden;
    /* Room for the focus ring and the pressed keys' outline. */
    padding: 2px;
    margin: -2px;
  }

  @keyframes keypad-unfold {
    from {
      grid-template-rows: 0fr;
      opacity: 0;
    }
    to {
      grid-template-rows: 1fr;
      opacity: 1;
    }
  }

  .keypad-key,
  .keypad-field,
  .keypad-text {
    /* backwards, not both: a held fill would pin the transform and the
       pressed key could no longer give. */
    animation: keypad-key-in ${unsafeCSS(KEYPAD_KEY_IN_MS)}ms ${EASING} backwards;
  }

  @keyframes keypad-key-in {
    from {
      opacity: 0;
      transform: scale(0.6);
    }
    to {
      opacity: 1;
      transform: scale(1);
    }
  }

  .keypad:focus {
    outline: none;
  }

  .keypad {
    display: flex;
    flex-direction: column;
    gap: 10px;
    width: 100%;
    max-width: ${unsafeCSS(KEYPAD_MAX_WIDTH)}px;
    margin: 0 auto;
    padding-top: 2px;
  }

  .keypad-head {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 36px;
  }

  .keypad-title {
    flex: 1;
    min-width: 0;
    font-size: calc(14px * var(--m3-font-scale, 1));
    font-weight: 700;
    color: var(--m3p-text, var(--primary-text-color));
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .keypad-close {
    flex-shrink: 0;
    width: 36px;
    height: 36px;
    border: none;
    border-radius: 18px;
    background: var(--alarm-key-bg);
    color: var(--m3p-text, var(--primary-text-color));
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    --mdc-icon-size: 20px;
    transition: border-radius 160ms ${EASING};
    -webkit-tap-highlight-color: transparent;
  }

  .keypad-close:active {
    border-radius: 12px;
  }

  .keypad-field {
    height: 52px;
    border-radius: 16px;
    background: var(--alarm-key-bg);
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    box-sizing: border-box;
    border: 2px solid transparent;
    transition: border-color 200ms ${EASING};
  }

  .keypad-field.error,
  .keypad-text input.error {
    border-color: var(--alarm-error-fg);
  }

  .keypad-placeholder {
    font-size: calc(14px * var(--m3-font-scale, 1));
    color: var(--m3p-secondary-text, var(--secondary-text-color));
  }

  .keypad-dot {
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: var(--m3p-text, var(--primary-text-color));
    animation: keypad-dot-in 220ms ${EASING};
  }

  @keyframes keypad-dot-in {
    0% { transform: scale(0); border-radius: 3px; }
    60% { transform: scale(1.35); }
    100% { transform: scale(1); border-radius: 50%; }
  }

  .keypad-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: ${unsafeCSS(ALARM_KEY_GAP)}px;
  }

  .keypad-key {
    height: ${unsafeCSS(ALARM_KEY_SIZE)}px;
    min-width: 0;
    border-radius: ${unsafeCSS(ALARM_KEY_SIZE / 2)}px;
    border: none;
    background: var(--alarm-key-bg);
    color: var(--m3p-text, var(--primary-text-color));
    font: inherit;
    font-size: calc(22px * var(--m3-font-scale, 1));
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    --mdc-icon-size: 24px;
    transition:
      border-radius 160ms ${EASING},
      transform 160ms ${EASING},
      background-color 160ms ${EASING},
      opacity 160ms ${EASING};
    -webkit-tap-highlight-color: transparent;
  }

  .keypad-key:active:not(:disabled) {
    border-radius: ${unsafeCSS(ALARM_KEY_RADIUS_PRESSED)}px;
    transform: scale(0.94);
  }

  .keypad-key.delete {
    background: transparent;
    box-shadow: inset 0 0 0 1.5px var(--alarm-key-bg);
  }

  .keypad-key.confirm {
    background: var(--alarm-confirm-bg);
    color: var(--alarm-confirm-ink);
    --mdc-icon-size: 28px;
  }

  .keypad-key:disabled {
    opacity: 0.4;
    cursor: default;
  }

  .keypad-key.confirm:disabled {
    opacity: 0.35;
  }

  .keypad-key:focus-visible,
  .keypad-close:focus-visible {
    outline: 2px solid var(--alarm-accent-fg, var(--primary-color));
    outline-offset: 2px;
  }

  .keypad-text {
    display: flex;
    gap: 8px;
    width: 100%;
  }

  .keypad-text input {
    flex: 1;
    min-width: 0;
    height: 52px;
    padding: 0 16px;
    box-sizing: border-box;
    border-radius: 16px;
    border: 2px solid transparent;
    background: var(--alarm-key-bg);
    color: var(--m3p-text, var(--primary-text-color));
    font: inherit;
    font-size: calc(16px * var(--m3-font-scale, 1));
    outline: none;
  }

  .keypad-text input:focus-visible {
    border-color: var(--alarm-accent-fg, var(--primary-color));
  }

  .keypad-text .keypad-key {
    flex: 0 0 72px;
    height: 52px;
  }

  .keypad-error {
    font-size: calc(13px * var(--m3-font-scale, 1));
    font-weight: 600;
    text-align: center;
    color: var(--alarm-error-fg);
  }

  /* A rejected code: a short shake. Two classes so a second rejection in a
     row restarts the animation. */
  .keypad.shake-a .keypad-field,
  .keypad.shake-a .keypad-text {
    animation: alarm-shake-a ${unsafeCSS(ALARM_SHAKE_MS)}ms ${EASING};
  }

  .keypad.shake-b .keypad-field,
  .keypad.shake-b .keypad-text {
    animation: alarm-shake-b ${unsafeCSS(ALARM_SHAKE_MS)}ms ${EASING};
  }

  @keyframes alarm-shake-a {
    0%, 100% { transform: translateX(0); }
    20% { transform: translateX(-8px); }
    40% { transform: translateX(7px); }
    60% { transform: translateX(-5px); }
    80% { transform: translateX(3px); }
  }

  @keyframes alarm-shake-b {
    0%, 100% { transform: translateX(0); }
    20% { transform: translateX(-8px); }
    40% { transform: translateX(7px); }
    60% { transform: translateX(-5px); }
    80% { transform: translateX(3px); }
  }

  @media (prefers-reduced-motion: reduce) {
    .keypad-key,
    .keypad-close {
      transition: none;
    }

    .keypad-unfold,
    .keypad-key,
    .keypad-dot,
    .keypad .keypad-field,
    .keypad .keypad-text {
      animation: none !important;
    }
  }
`;
