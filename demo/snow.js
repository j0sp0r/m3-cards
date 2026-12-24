// Snow over the "New" view while the December release is the latest thing to
// see: from the first of December to Epiphany, and gone by itself after that.
// Only the demo has it; nothing of this is in the cards.

const FLAKES = 28;

export const isSnowSeason = (d = new Date()) => d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 6);

const CSS = `
  .snow { position: fixed; inset: 0; overflow: hidden; pointer-events: none; z-index: 4; }
  .snow ha-icon { position: absolute; top: -32px; color: var(--primary-text-color); opacity: var(--o); --mdc-icon-size: var(--s);
    animation: snow-fall var(--t) linear var(--d) infinite; }
  @keyframes snow-fall {
    50% { transform: translate(var(--x), 52vh) rotate(180deg); }
    100% { transform: translate(0, 106vh) rotate(360deg); }
  }
`;

/** A layer of falling flakes, or nothing out of season or with reduced motion. */
export function snow() {
  if (!isSnowSeason() || matchMedia("(prefers-reduced-motion: reduce)").matches) return document.createDocumentFragment();
  const layer = document.createElement("div");
  layer.className = "snow";
  layer.setAttribute("aria-hidden", "true");
  const style = document.createElement("style");
  style.textContent = CSS;
  layer.append(style);
  const between = (a, b) => a + Math.random() * (b - a);
  for (let i = 0; i < FLAKES; i++) {
    const flake = document.createElement("ha-icon");
    flake.setAttribute("icon", "mdi:snowflake");
    const t = between(11, 24);
    flake.style.cssText = `left:${between(0, 98).toFixed(1)}%;--s:${between(9, 20).toFixed(0)}px;--o:${between(0.12, 0.4).toFixed(2)};--x:${between(-40, 40).toFixed(0)}px;--t:${t.toFixed(1)}s;--d:${(-Math.random() * t).toFixed(1)}s`;
    layer.append(flake);
  }
  return layer;
}
