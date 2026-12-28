import { LitElement, css, html, nothing, svg, type PropertyValues } from "lit";
import { customElement, property } from "lit/decorators.js";
import {
  CASSETTE_H,
  CASSETTE_W,
  REEL_LEFT_X,
  REEL_R0,
  REEL_RIGHT_X,
  REEL_Y,
  hubSpeed,
  livePosition,
  progressOf,
  reelRadii,
} from "./geometry";
import { ageOf, coverFilter, inkOpacity, paperColor, paperPath, seedOf, stains } from "./label-aging";

// The media card's `style: cassette` (#97): a compact cassette whose label is
// the cover with a paper strip on it, and whose reels wind from one side to
// the other as the track plays.
//
// Drawn once per change that matters (title, cover, year, state); while it
// plays, a frame loop moves only the two hubs' rotation and the two reels'
// radii — never the whole drawing. The loop runs only while the track plays
// (or the hubs are still coasting to a stop), the card is on screen and the
// tab is in front, and never with reduced motion.

let instances = 0;

/** How quickly the hubs spin up and coast down, in seconds (time constant). */
const COAST_S = 0.28;

const TITLE_MAX = 34;
const SUB_MAX = 50;

const cut = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

@customElement("m3-cassette")
export class M3Cassette extends LitElement {
  @property({ attribute: false }) public trackTitle = "";
  @property() public artist = "";
  @property() public album = "";
  @property({ type: Number }) public year?: number;
  @property() public side = "A";
  @property() public picture?: string;
  @property({ type: Boolean }) public aging = true;
  /** The player's state: playing, paused, idle, off, unavailable… */
  @property() public state = "idle";
  @property({ type: Number }) public position?: number;
  @property({ type: Number }) public duration?: number;
  @property() public updatedAt?: string;
  /** False with reduced motion or `animation: off`: the reels follow updates only. */
  @property({ type: Boolean }) public spinning = true;
  /** Shown on the strip of an unavailable player. */
  @property() public notice = "";

  private readonly _uid = `c${++instances}`;
  private _raf?: number;
  private _last = 0;
  private _speed = 0;
  private _angleL = 0;
  private _angleR = 0;
  private _visible = true;
  private _io?: IntersectionObserver;
  private _els?: { reelL: SVGCircleElement; reelR: SVGCircleElement; hubL: SVGGElement; hubR: SVGGElement };

  connectedCallback(): void {
    super.connectedCallback();
    document.addEventListener("visibilitychange", this._sync);
    if (typeof IntersectionObserver !== "undefined") {
      this._io = new IntersectionObserver((entries) => {
        this._visible = entries.some((e) => e.isIntersecting);
        this._sync();
      });
      this._io.observe(this);
    }
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    document.removeEventListener("visibilitychange", this._sync);
    this._io?.disconnect();
    this._io = undefined;
    this._stop();
  }

  private get _playing(): boolean {
    return this.state === "playing";
  }

  private get _blank(): boolean {
    return !["playing", "paused", "buffering"].includes(this.state);
  }

  private _progress(now = Date.now()): number {
    return progressOf(livePosition(this.position, this.updatedAt, this._playing, now, this.duration), this.duration);
  }

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    const root = this.renderRoot;
    this._els = {
      reelL: root.querySelector(".reel-l") as SVGCircleElement,
      reelR: root.querySelector(".reel-r") as SVGCircleElement,
      hubL: root.querySelector(".hub-l") as SVGGElement,
      hubR: root.querySelector(".hub-r") as SVGGElement,
    };
    this._paint();
    this._sync();
  }

  /** Reels and hubs to where they are now. */
  private _paint(): void {
    const els = this._els;
    if (!els?.reelL) return;
    const { left, right } = reelRadii(this._blank ? 0 : this._progress());
    els.reelL.setAttribute("r", left.toFixed(2));
    els.reelR.setAttribute("r", right.toFixed(2));
    els.hubL.setAttribute("transform", `rotate(${this._angleL.toFixed(1)} ${REEL_LEFT_X} ${REEL_Y})`);
    els.hubR.setAttribute("transform", `rotate(${this._angleR.toFixed(1)} ${REEL_RIGHT_X} ${REEL_Y})`);
  }

  private readonly _sync = (): void => {
    const shown = this._visible && document.visibilityState !== "hidden";
    const wants = this.spinning && shown && (this._playing || this._speed > 0.01);
    if (wants && this._raf === undefined) {
      this._last = performance.now();
      this._raf = requestAnimationFrame(this._frame);
    } else if (!wants) {
      this._stop();
      if (!this._playing) this._speed = 0;
    }
  };

  private _stop(): void {
    if (this._raf !== undefined) cancelAnimationFrame(this._raf);
    this._raf = undefined;
  }

  private readonly _frame = (ts: number): void => {
    this._raf = undefined;
    const dt = Math.min(0.1, Math.max(0, (ts - this._last) / 1000));
    this._last = ts;
    // Spin up on play, coast down on pause, instead of a hard start or stop.
    const target = this._playing ? 1 : 0;
    this._speed += (target - this._speed) * (1 - Math.exp(-dt / COAST_S));
    const { left, right } = reelRadii(this._progress());
    // Side A: both hubs turn anticlockwise — a negative angle in SVG's frame.
    const deg = 180 / Math.PI;
    this._angleL = (this._angleL - hubSpeed(left) * this._speed * dt * deg) % 360;
    this._angleR = (this._angleR - hubSpeed(right) * this._speed * dt * deg) % 360;
    this._paint();
    this._sync();
  };

  private _hub(cls: string, cx: number) {
    const teeth = [0, 60, 120, 180, 240, 300].map(
      (a) =>
        svg`<rect x=${cx - 1.3} y=${REEL_Y - REEL_R0 + 1.2} width="2.6" height="3.2" rx="0.6" transform=${`rotate(${a} ${cx} ${REEL_Y})`}></rect>`,
    );
    return svg`
      <g class=${cls}>
        <circle class="hub" cx=${cx} cy=${REEL_Y} r=${REEL_R0}></circle>
        <circle class="hub-hole" cx=${cx} cy=${REEL_Y} r=${REEL_R0 - 3.4}></circle>
        <g class="teeth">${teeth}</g>
      </g>
    `;
  }

  protected render() {
    const id = this._uid;
    const blank = this._blank;
    const unavailable = this.state === "unavailable";
    const year = this.year;
    const age = this.aging && !blank ? ageOf(year) : 0;
    const seed = seedOf(`${this.artist}|${this.album || this.trackTitle}`);
    // The label strip.
    const px = 20;
    const py = 18;
    const pw = CASSETTE_W - 40;
    const ph = 36;
    const sub = [this.artist, this.album, year ? String(year) : ""].filter(Boolean).join(" · ");
    const picture = !blank && this.picture ? this.picture : undefined;
    const { left, right } = reelRadii(blank ? 0 : this._progress());

    return html`
      <svg
        viewBox="0 0 ${CASSETTE_W} ${CASSETTE_H}"
        role="img"
        aria-label=${blank ? this.notice || "Cassette" : [this.trackTitle, sub].filter(Boolean).join(" — ")}
        class=${blank ? "blank" : ""}
      >
        <defs>
          <clipPath id="${id}-label"><rect x="14" y="12" width=${CASSETTE_W - 28} height="124" rx="12"></rect></clipPath>
          <clipPath id="${id}-window"><rect x="70" y="62" width="160" height="50" rx="25"></rect></clipPath>
          <pattern id="${id}-weave" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
            <rect width="8" height="8" class="weave-bg"></rect>
            <rect width="3" height="8" class="weave-line"></rect>
          </pattern>
        </defs>

        <!-- Shell: dark, generously rounded. -->
        <rect class="shell" x="0" y="0" width=${CASSETTE_W} height=${CASSETTE_H} rx="20"></rect>

        <!-- The label: the cover, or a quiet pattern in the card's colour. -->
        <g clip-path="url(#${id}-label)">
          ${picture
            ? svg`<image href=${picture} x="14" y="12" width=${CASSETTE_W - 28} height="124" preserveAspectRatio="xMidYMid slice" style=${`filter: ${coverFilter(age)};`}></image>`
            : svg`<rect x="14" y="12" width=${CASSETTE_W - 28} height="124" fill="url(#${id}-weave)"></rect>`}
        </g>

        <!-- The paper strip: title, artist · album · year, and the side. -->
        <path class="paper" d=${paperPath(seed, age, px, py, pw, ph)} style=${`fill: ${paperColor(age)};`}></path>
        ${stains(seed, age, pw, ph).map(
          (s) => svg`<circle class="stain" cx=${px + s.x} cy=${py + s.y} r=${s.r} style=${`opacity: ${s.opacity.toFixed(2)}`}></circle>`,
        )}
        ${blank
          ? unavailable && this.notice
            ? svg`<text class="sub" x=${px + 10} y=${py + 22}>${cut(this.notice, SUB_MAX)}</text>`
            : nothing
          : svg`
              <g style=${`opacity: ${inkOpacity(age)}`}>
                <text class="title" x=${px + 10} y=${py + 16}>${cut(this.trackTitle, TITLE_MAX)}</text>
                ${sub ? svg`<text class="sub" x=${px + 10} y=${py + 29}>${cut(sub, SUB_MAX)}</text>` : nothing}
              </g>
            `}
        ${blank ? nothing : svg`<text class="side" x=${px + pw - 10} y=${py + 28} text-anchor="end">${this.side}</text>`}

        <!-- The window, with the two reels of tape and the hubs over them. -->
        <rect class="window" x="70" y="62" width="160" height="50" rx="25"></rect>
        <g clip-path="url(#${id}-window)">
          <circle class="tape reel-l" cx=${REEL_LEFT_X} cy=${REEL_Y} r=${left.toFixed(2)}></circle>
          <circle class="tape reel-r" cx=${REEL_RIGHT_X} cy=${REEL_Y} r=${right.toFixed(2)}></circle>
        </g>
        <rect class="window-rim" x="70" y="62" width="160" height="50" rx="25"></rect>
        ${this._hub("hub-l", REEL_LEFT_X)} ${this._hub("hub-r", REEL_RIGHT_X)}

        <!-- The head opening: the trapezoid at the bottom with its holes. -->
        <path class="trapezoid" d="M 66 ${CASSETTE_H} L 84 148 L 216 148 L 234 ${CASSETTE_H} Z"></path>
        <circle class="hole" cx="104" cy="172" r="4"></circle>
        <rect class="hole" x="124" y="167" width="8" height="8" rx="2"></rect>
        <rect class="hole" x="168" y="167" width="8" height="8" rx="2"></rect>
        <circle class="hole" cx="196" cy="172" r="4"></circle>

        <!-- Screws. -->
        ${[
          [9, 9],
          [CASSETTE_W - 9, 9],
          [9, CASSETTE_H - 9],
          [CASSETTE_W - 9, CASSETTE_H - 9],
          [CASSETTE_W / 2, 156],
        ].map(
          ([x, y]) => svg`
            <g class="screw">
              <circle cx=${x} cy=${y} r="4"></circle>
              <path d=${`M ${x - 2.2} ${y} H ${x + 2.2} M ${x} ${y - 2.2} V ${y + 2.2}`}></path>
            </g>
          `,
        )}
      </svg>
    `;
  }

  static styles = css`
    :host {
      display: block;
      --m3c-accent: var(--mc-accent, #9f86ff);
    }
    svg {
      display: block;
      width: 100%;
      height: auto;
      overflow: visible;
    }
    .shell {
      fill: color-mix(in srgb, var(--m3c-accent) 10%, #1b1a1f);
    }
    .weave-bg {
      fill: color-mix(in srgb, var(--m3c-accent) 30%, #26242b);
    }
    .weave-line {
      fill: color-mix(in srgb, var(--m3c-accent) 38%, #2c2a31);
    }
    .blank .weave-bg,
    .blank .weave-line {
      fill: #2a292e;
    }
    .paper {
      transition: fill 0.5s ease;
    }
    .stain {
      fill: #9a6a2c;
    }
    text {
      font-family: var(--ha-font-family-body, Roboto, system-ui, sans-serif);
    }
    /* A drawing with a fixed paper strip: its print does not follow font_scale. */
    .title {
      font-size: 13px;
      font-weight: 600;
      fill: #24211c;
    }
    .sub {
      font-size: 11px;
      fill: #4d463c;
    }
    .side {
      font-size: 24px;
      font-weight: 500;
      fill: #c3352c;
    }
    .window {
      fill: #141317;
    }
    .window-rim {
      fill: none;
      stroke: color-mix(in srgb, var(--m3c-accent) 18%, #3a383f);
      stroke-width: 3;
    }
    .tape {
      fill: #4a3328;
      stroke: #5c4134;
      stroke-width: 0.6;
      stroke-dasharray: 2 2.4;
    }
    .hub {
      fill: #ece8e1;
    }
    .hub-hole {
      fill: #141317;
    }
    .teeth rect {
      fill: #ece8e1;
    }
    .trapezoid {
      fill: color-mix(in srgb, var(--m3c-accent) 6%, #151418);
    }
    .hole {
      fill: #050506;
    }
    .screw circle {
      fill: #2c2b31;
      stroke: #3d3c43;
      stroke-width: 0.8;
    }
    .screw path {
      stroke: #6d6b74;
      stroke-width: 0.9;
      stroke-linecap: round;
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    "m3-cassette": M3Cassette;
  }
}
