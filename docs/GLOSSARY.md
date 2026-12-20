# Glossary

One word per concept, in every card. Translators: the English and German
columns are the reference; use your language's Home Assistant wording where
Home Assistant has one. `src/glossary.test.ts` checks the rules it can.

| Concept | English | German | Rule |
|---|---|---|---|
| HA state `unavailable` | Unavailable | Nicht verfügbar | As in Home Assistant. "Unreachable" / „Nicht erreichbar“ only for network reachability (availability, network cards). |
| Missing value | — | — | An em dash, never "n/a" or "0". |
| Network device gone | Offline | Offline | Capitalised as a chip or label. |
| On / off | On / Off | An / Aus | Never „Ein“. |
| Show more | Show {n} more / Show less | {n} weitere anzeigen / Weniger anzeigen | „anzeigen“, not „zeigen“. "Collapse" / „Einklappen“ only for a whole card or section. |
| Entity | entity | Entität | Never „Entity“ in German text. |
| Automation | automation | Automatisierung | As in Home Assistant. |
| Notification | notification | Benachrichtigung | „Meldung“ only for its content. |
| Template | template | Template | Jinja2 templates. |
| Action | action | Aktion | Home Assistant renamed services in 2024.8; never "service". |
| Percent | 5 % | 5 % | A space before %, in both. |
| Icon | icon | Symbol | As in Home Assistant; compounds too („Symbolfarbe“). |
| Hours / minutes | h / min | Std. / Min. | Abbreviated in chips and status lines, everywhere in German. Departure times keep „min“, as on a station display. |
| Spelling (EN) | color, gray | – | US English. |
| Quotes | "…" | „…“ | German uses „…“, never straight quotes. |
| Ellipsis | Loading… | Lädt… | One character (…), directly after the word. |
| e.g. | e.g. | z. B. | With the space in German. |
| Address (DE) | – | du | Informal throughout. |

## Plurals

Any text with a count goes through `localizeCount(key, n, language)`. Give
the plural as `key` (or `key_other`) and the singular as `key_one`; languages
with more forms add `key_few` and `key_many` (CLDR plural categories). Put the
count in the sentence as `{n}`, never in front of a separately translated
phrase: "Show {n} idle devices", not "{n}" + "show idle devices".
