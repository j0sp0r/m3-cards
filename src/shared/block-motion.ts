import { spring } from "./motion";

// One movement for every block of a card that comes, goes or changes its
// height: all on the same spring, and what is below moves along in the flow.
// Blocks are marked with `data-k`. A block that goes leaves a copy (`.ghost`)
// in front of its next sibling that is still there.
//
// `snapBlocks` before the render (in willUpdate), `moveBlocks` after it.

interface Shot {
  height: number;
  clone: HTMLElement;
  parent: Element;
  after: Element[];
}

export type BlockShots = Map<string, Shot>;
type Host = HTMLElement & { renderRoot: HTMLElement | DocumentFragment };

export function snapBlocks(host: Host, animate: boolean): BlockShots | undefined {
  if (!animate) return undefined;
  const shots: BlockShots = new Map();
  host.renderRoot.querySelectorAll(".ghost").forEach((el) => el.remove());
  for (const el of host.renderRoot.querySelectorAll<HTMLElement>("[data-k]")) {
    const after: Element[] = [];
    for (let n = el.nextElementSibling; n; n = n.nextElementSibling) after.push(n);
    shots.set(el.dataset.k!, { height: el.offsetHeight, clone: el.cloneNode(true) as HTMLElement, parent: el.parentElement!, after });
    el.getAnimations().forEach((a) => a.id === "block" && a.cancel());
  }
  return shots;
}

export function moveBlocks(host: Host, before: BlockShots): void {
  const now = [...host.renderRoot.querySelectorAll<HTMLElement>("[data-k]")];
  const keys = new Set(now.map((el) => el.dataset.k));
  const gapOf = (el: Element): number => parseFloat(getComputedStyle(el).rowGap) || 0;
  if (!host.renderRoot.querySelector(".card-inner")) return;
  const timing = spring("default-spatial", host);
  const play = (el: HTMLElement, frames: Keyframe[]): Animation => {
    const a = el.animate(frames, timing);
    a.id = "block";
    return a;
  };
  // Measured first: an animation that has started changes what is around it.
  for (const { el, to } of now.map((el) => ({ el, to: el.offsetHeight }))) {
    const was = before.get(el.dataset.k!)?.height;
    if (was === undefined) {
      const gap = gapOf(el.parentElement!);
      play(el, [
        { height: "0px", minHeight: 0, marginTop: `${-gap}px`, paddingTop: 0, paddingBottom: 0, opacity: 0, overflow: "clip" },
        { opacity: 0.35, offset: 0.12 },
        { height: `${to}px`, minHeight: 0, marginTop: 0, opacity: 1, overflow: "clip" },
      ]);
    } else if (Math.abs(was - to) > 1 && !el.querySelector("[data-k]")) {
      // The spring may overshoot upwards; below the smaller height it would cut
      // into what stays, such as the head of a row that closes.
      const minHeight = `${Math.min(was, to)}px`;
      play(el, [
        { height: `${was}px`, minHeight, overflow: "clip" },
        { height: `${to}px`, minHeight, overflow: "clip" },
      ]);
    }
  }
  for (const [key, { clone, parent, after, height }] of before) {
    if (keys.has(key) || !parent.isConnected) continue;
    const gap = gapOf(parent);
    clone.classList.add("ghost");
    clone.removeAttribute("data-k");
    clone.inert = true;
    clone.setAttribute("aria-hidden", "true");
    parent.insertBefore(clone, after.find((n) => n.parentElement === parent && !n.classList.contains("ghost")) ?? null);
    const drop = (): void => clone.remove();
    play(clone, [
      { height: `${height}px`, minHeight: 0, marginTop: 0, opacity: 1, overflow: "clip" },
      { opacity: 0, offset: 0.3 },
      { height: "0px", minHeight: 0, marginTop: `${-gap}px`, paddingTop: 0, paddingBottom: 0, opacity: 0, overflow: "clip" },
    ]).finished.then(drop, drop);
  }
}
