---
title: M3 Top Consumers Card
type: m3-top-consumers-card
category: energy
display: Top Consumers
summary: Ranking of the largest consumers, by kWh or cost
table_order: 6
section_order: 10
---

Replaces the native `energy-devices-graph` card: shows the biggest
individual consumers for a time range as a ranking, or as their shares of one
bar (`layout: bar`), by default fed from the devices section of the HA Energy
dashboard.

<img src="../images/top-consumers-card.png" alt="Top Consumers Card" width="440">

<details>
<summary>Configuration, examples & options</summary>

```yaml
type: custom:m3-top-consumers-card
source: energy
period: today
top_count: 7
```

### Data source and time range

- **`source: energy`** (default): reads the configured device statistic
  IDs from `energy/get_prefs` and loads their consumption for the chosen
  `period` (`today`, `yesterday`, `week`, `month`) via
  `recorder/statistics_during_period`. The header total is the sum of the
  MEASURED devices, not necessarily the entire home consumption.
- **`source: entities`**: a manual list of energy sensors (kWh) via
  `entities`, for when no Energy dashboard is set up or a custom selection
  is desired.
- Refreshes every 15 minutes. Devices with 0 kWh in the period are omitted
  entirely.

### Ranking, overflow row, name cleanup

- Sorted descending by consumption. `top_count` (default 3) devices are
  shown as full rows with share bars. With [`layout: bar`](#layout-bar--the-split-in-one-bar)
  they are segments of one bar instead.
- All remaining devices land, depending on `rest_mode`, in a collapsible
  overflow row (`collapse`, default), are omitted entirely (`hide`), or
  are also shown as full rows (`show_all`).
- `name_strip` removes regex/text patterns from entity names (default:
  `^Plug \d+ - ` and ` Energy$`); overridable per device via `name` in
  `entities` (an override disables cleanup for that device).
- Device colors are assigned cyclically from `palette` (default: 8 tones
  from the project's color system), fixed per device via `color`.
- Reordering on data refresh is smoothly animated (respects
  `animation`/`prefers-reduced-motion`).

### `layout: bar` — the split in one bar

```yaml
type: custom:m3-top-consumers-card
source: entities
layout: bar
entities:
  - entity: sensor.electricity_energy
    name: Electricity
  - entity: sensor.gas_energy
    name: Gas
```

One 100 % bar replaces the rows, with the names and values below. It reads best
with two to five devices. Devices beyond `top_count` form one "Other" segment;
with `rest_mode: collapse` a tap on it lists them, with `hide` it is only shown,
and with `show_all` every device gets its own segment. The names below carry
each share and value (in cost mode the kWh too); the segments repeat the
percentage where there is room. A tap on a segment or its
name opens the device. The header, `period`, colors and `unit_mode: cost` work
as with rows.
With nothing to divide, such as a price of 0, the card shows the rows.

<img src="../images/top-consumers-card-bar.png" alt="Top Consumers Card as one bar" width="440">

### `unit_mode: cost` — rank by cost instead of kWh

```yaml
type: custom:m3-top-consumers-card
source: energy
unit_mode: cost
price_source: energy_dashboard
```

Ranks devices by cost instead of consumption (value per device = kWh ×
price). The price source (`price_source`) works identically to the M3 Cost
Card further below — see there for details on
`energy_dashboard`/`input_number`/`fixed`. Since HA doesn't keep a separate
cost statistic per device (only for total grid import), with
`price_source: energy_dashboard` an effective price is derived from total
cost ÷ total grid-import consumption for the chosen period. The row
subtitle becomes two-part ("{kWh} kWh · {x}% of cost"), header total and
overflow row appear in `currency`.

### Configuration options

| Option | Type | Default | Description |
|---|---|---|---|
| `source` | `energy` \| `entities` | `energy` | Data source |
| `entities` | list | – | Only for `source: entities` — `entity`, optionally `name`/`icon`/`color` |
| `include_label` / `exclude_label` | list | – | Only for `source: energy` — only devices whose sensor carries one of these labels / none carrying one, on the entity or its device |
| `period` | `today` \| `yesterday` \| `week` \| `month` | `today` | Time range |
| `collection_key` | string | – | Follow a date selection instead of `period`: an M3 energy usage card with the same key, or Home Assistant's energy date picker (`energy` for its default collection, else its own `collection_key`) |
| `layout` | `rows` \| `bar` | `rows` | One row per device, or one 100 % bar with a legend |
| `top_count` | number | `3` | Number of full rows before the overflow row, or of device segments with `layout: bar` |
| `rest_mode` | `collapse` \| `hide` \| `show_all` | `collapse` | Behavior for devices beyond `top_count`. With `layout: bar`, `hide` keeps them in the "Other" segment so the bar still adds up |
| `name_strip` | string[] | see above | Regex/text patterns removed from entity names |
| `unit_mode` | `energy` \| `cost` | `energy` | Rank by kWh or by cost |
| `price_source` / `price_entity` / `price` / `price_unit` / `currency` | see M3 Cost Card | `energy_dashboard` | Only for `unit_mode: cost` |
| `name` | string | "Top Consumers" | Displayed name |
| `icon` | string | `mdi:trophy-outline` | Icon in the icon tile |
| `subtitle` | string | "{period} · {n} devices" | Subtitle override |
| `accent_color` | string | `#85b7eb`; `primary` on a card added from the card picker | Color of the header total |
| `palette` | string[] | see above | Cyclically assigned device colors |
| `text_color` / `secondary_text_color` | string | theme default | Name / subtitle & percentage row |
| `card_background` | string | glass/solid background | Card background |
| `animation` | `auto` \| `on` \| `off` | `auto` | Reorder animation; `auto`/`on` respect `prefers-reduced-motion` |
| `glass_background` | boolean | `true` | Frosted glass background |
| `collapsible` | boolean | `false` | Folds the card to its header, with a chevron to open it again; the header keeps its reading. |
| `expand_mode` | string | `inline` | With `collapsible`: `sheet` keeps the card folded and the chevron opens it in the bottom sheet, so no other card moves |
| `default_collapsed`, `collapse_state_entity`, `collapse_memory` |  | – | As on the room card: folded at first, kept in an `input_boolean`, remembered per device or session |
| `scroll_on_expand`, `scroll_duration` | boolean, number | `false`, `240` | An opening card scrolls itself into view, clear of a docked navbar |
| `radius` / `corners` | number / object | `28` | Corner radius, optional per corner |

</details>
