// The pet card's food stock: how long it lasts, what a feeding takes off and
// what "Aufgefüllt" puts back. Plain numbers, so the card and the tests agree.

import { formatNumber } from "./formatting";

/** Days the stock lasts at `portion` per feeding and `perDay` feedings. */
export function reachDays(stock: number | undefined, portion: number, perDay: number): number | undefined {
  if (stock === undefined || !Number.isFinite(stock) || portion <= 0 || perDay <= 0) return undefined;
  return Math.max(0, stock) / (portion * perDay);
}

/** Stock after one feeding, never below 0. Rounded so 0.1 steps stay clean. */
export function afterFeeding(stock: number, portion: number): number {
  return roundTo(Math.max(0, stock - portion), 6);
}

/** Stock after a refill; `max` is the helper's upper bound, if any. */
export function afterRefill(stock: number, amount: number, max?: number): number {
  const next = roundTo(Math.max(0, stock) + Math.max(0, amount), 6);
  return max !== undefined && Number.isFinite(max) ? Math.min(max, next) : next;
}

/** A week of food, the default refill. */
export function defaultRefill(portion: number, perDay: number): number {
  return roundTo(portion * perDay * 7, 3);
}

function roundTo(value: number, places: number): number {
  const f = 10 ** places;
  return Math.round(value * f) / f;
}

/** Decimals worth showing: none for g and ml, one for kg and l, else one (half cans) or as many as the portion has. */
export function foodDecimals(unit: string | undefined, portion: number): number {
  const u = (unit ?? "").trim().toLowerCase();
  if (u === "g" || u === "ml") return 0;
  if (u === "kg" || u === "l") return 1;
  const text = String(portion);
  const dot = text.indexOf(".");
  return Math.max(1, dot < 0 ? 0 : Math.min(2, text.length - dot - 1));
}

export function formatAmount(value: number, unit: string | undefined, portion: number, locale: string): string {
  const decimals = foodDecimals(unit, portion);
  const n = formatNumber(locale, value, { minimumFractionDigits: 0, maximumFractionDigits: decimals });
  return unit ? `${n} ${unit}` : n;
}

/** A number from an entity state or a plain number; undefined when unreadable. */
export function readNumber(value: unknown): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const n = typeof value === "number" ? value : Number(String(value).replace(",", "."));
  return Number.isFinite(n) ? n : undefined;
}
