// The split build's `m3-cards.js`: the file Home Assistant loads as the
// dashboard resource. It holds no card itself, for two reasons.
//
// Home Assistant asks for it with a version in the address (`?v=…`), the other
// files would ask for it without, and to a browser those are two modules: every
// card would be defined twice. So nothing may import this file, and everything
// shared lives in chunks/ (checked by scripts/check-split.mjs).
//
// And the user's language can be fetched beside the cards and be there when
// the first one renders, instead of a dashboard that starts in English.
import { pageLanguage } from "./shared/page-language";
import { resolveLang } from "./translations/resolve-lang";
import { loadLanguage } from "./translations/tables";

/** Filled in by the build with the address of the cards' chunk. */
const CARDS_CHUNK = "__M3_CARDS_CHUNK__";
/** The cards do not wait longer than this for a language; it then follows. */
const LANGUAGE_WAIT_MS = 1500;

const preload = document.createElement("link");
preload.rel = "modulepreload";
preload.href = new URL(CARDS_CHUNK, import.meta.url).href;
document.head.append(preload);

void Promise.race([
  loadLanguage(resolveLang(pageLanguage())),
  new Promise<void>((done) => setTimeout(done, LANGUAGE_WAIT_MS)),
]).then(() => import("./index"));
