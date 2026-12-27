import { LitElement, css, html } from "lit";
import { customElement, property } from "lit/decorators.js";

/** A switch on its own, for a row an editor draws itself. Answers with `change`, as an input does. */
@customElement("m3-switch")
export class M3Switch extends LitElement {
  static shadowRootOptions = { ...LitElement.shadowRootOptions, delegatesFocus: true };
  @property({ type: Boolean }) public checked = false;
  @property({ type: Boolean }) public disabled = false;
  @property() public label = "";

  protected render() {
    return html`<label>
      <input
        type="checkbox"
        role="switch"
        aria-label=${this.label}
        .checked=${this.checked}
        ?disabled=${this.disabled}
        @change=${(e: Event) => {
          this.checked = (e.target as HTMLInputElement).checked;
          this.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
        }}
      /><i><b><ha-icon icon="mdi:check"></ha-icon></b></i>
    </label>`;
  }

  static styles = css`
    :host {
      flex: none;
      display: inline-flex;
    }
    label {
      position: relative;
      display: flex;
      align-items: center;
      min-height: 48px;
      cursor: pointer;
    }
    input {
      position: absolute;
      opacity: 0;
      width: 1px;
      height: 1px;
      margin: 0;
    }
    i {
      position: relative;
      width: 52px;
      height: 32px;
      box-sizing: border-box;
      border-radius: 16px;
      border: 2px solid var(--m3e-outline, var(--secondary-text-color));
      background: var(--m3e-field, transparent);
      transition: background 0.2s, border-color 0.2s;
    }
    b {
      position: absolute;
      top: 6px;
      left: 6px;
      width: 16px;
      height: 16px;
      border-radius: 50%;
      display: grid;
      place-items: center;
      background: var(--m3e-outline, var(--secondary-text-color));
      transition: all 0.2s;
    }
    ha-icon {
      --mdc-icon-size: 16px;
      opacity: 0;
      color: var(--primary-color);
    }
    input:checked + i {
      background: var(--primary-color);
      border-color: var(--primary-color);
    }
    input:checked + i b {
      top: 2px;
      left: 22px;
      width: 24px;
      height: 24px;
      background: var(--m3e-on, var(--text-primary-color));
    }
    input:checked + i ha-icon {
      opacity: 1;
    }
    input:focus-visible + i {
      outline: 2px solid var(--primary-color);
      outline-offset: 2px;
    }
    input:disabled + i {
      opacity: 0.4;
    }
    @media (prefers-reduced-motion: reduce) {
      * {
        transition: none !important;
      }
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-switch": M3Switch;
  }
}
