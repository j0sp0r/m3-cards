---
title: M3 Gauge Card
type: m3-gauge-card
category: energy
display: Gauge
summary: Semicircular gauge for the ratio of two quantities
table_order: 2
section_order: 5
---

Replaces an `energy-grid-neutrality-gauge` tile: shows the ratio of two
quantities (e.g. grid import vs. export) as a semicircular arc with the net
value in the middle. Two segments with a small gap at the transition point
— the gap itself is the "pointer", not a separate needle.

<img src="../images/gauge-card.png" alt="Gauge Card" width="440">

<details>
<summary>Configuration, examples & options</summary>

```yaml
type: custom:m3-gauge-card
name: Grid Balance
```

### Data sources

- **`source: energy`** (default, no further configuration needed if the HA
  Energy dashboard is set up): reads the configured grid import/export
  statistic IDs from `energy/get_prefs` (multiple meters/tariffs are
  summed automatically) and loads their daily values.
- **`source: entities`**: two freely chosen sensors (`value_a_entity` =
  import, `value_b_entity` = export), the time reference then lies with
  the sensors themselves. Not limited to electricity — the unit is taken
  from the configured entities, e.g. for comparing two gas or water
  meters.

If both values are 0, the arc shows only the track color ("No data today"
or "No Energy dashboard configured"); if only one value is 0, the whole
arc fills continuously in one color without a gap.

### Animation

The segments grow from 0 to their target angle on first render and ease
smoothly on later value changes — respects the `animation` option and
`prefers-reduced-motion` like the other cards.

### Dial with a needle

`style: needle` turns the card into a dial for one value: a 270° arc open at
the bottom, divided into coloured ranges, a needle, and the value in the
opening. Each range is a pale track and fills in its own colour up to the
current value, so the dial reads without the needle too. The pill in the
header names the range the value is in. Past `min` or `max` the needle rests
at the stop and the number still shows the real value; an unavailable sensor
hides the needle and shows "–". The needle springs to a new value with a
slight overshoot; with reduced motion it jumps.

<img src="../images/gauge-needle.png" alt="Gauge Card with style: needle — household power in three ranges" width="400">

Household power, three ranges:

```yaml
type: custom:m3-gauge-card
style: needle
entity: sensor.house_power
name: House consumption
subtitle: Instant power
icon: mdi:flash
min: 0
max: 4000
segments:
  - from: 0
    color: "#b3d88a"
    label: Normal
  - from: 1500
    color: "#f0c987"
    label: Elevated
  - from: 3000
    color: "#e8a08a"
    label: High
secondary:
  entity: sensor.house_power_max_today
  name: Max today
```

| Option (`style: needle`) | Type | Default | Description |
|---|---|---|---|
| `entity` | string | – | The value the needle shows |
| `min` / `max` | number | `0` / `100` | Ends of the scale |
| `segments` | list | one range in the theme colour | `{ from, color, label }`; each runs up to the next one's `from`. Colours as hex or a theme/HA colour name |
| `show_needle` | boolean | `true` | `false`: the arc and its fill alone |
| `show_value` / `show_unit` | boolean | `true` | The number and its unit |
| `show_ticks` / `tick_count` | boolean / number | `true` / `5` | Scale labels inside the arc ("1k", "2k") |
| `unit` | string | the entity's | Unit override |
| `secondary` | string or `{ entity, name }` | – | A line under the value |

### Configuration options

| Option | Type | Default | Description |
|---|---|---|---|
| `source` | `energy` \| `entities` | `energy` | Data source |
| `value_a_entity` / `value_b_entity` | string | – | Only for `source: entities` — import / export sensor |
| `name` | string | `Grid Balance` | Displayed name |
| `icon` | string | `mdi:transmission-tower` | Icon in the icon tile |
| `subtitle` | string | "Today" | Subtitle override |
| `label_positive` / `label_negative` | string | "Net drawn from grid" / "Net fed into grid" | Text below the net value, depending on sign |
| `label_a` / `label_b` | string | "Grid import" / "Export" | Legend labels |
| `segment_a_color` / `segment_b_color` | string | `#8f79e0` / `#81c784` | Segment colors |
| `track_color` | string | 12% `--primary-text-color` | Arc color with no data |
| `text_color` / `secondary_text_color` | string | theme default | Net value / name & legend |
| `card_background` | string | glass/solid background | Card background |
| `animation` | `auto` \| `on` \| `off` | `auto` | Segment animation; `auto`/`on` respect `prefers-reduced-motion` |
| `glass_background` | boolean | `true` | Frosted glass background |
| `radius` / `corners` | number / object | `28` | Corner radius, optional per corner |
| `collapsible` | boolean | `false` | Folds the card to its header, with a chevron to open it again; the header keeps its reading. |
| `expand_mode` | string | `inline` | With `collapsible`: `sheet` keeps the card folded and the chevron opens it in the bottom sheet, so no other card moves |
| `default_collapsed`, `collapse_state_entity`, `collapse_memory` |  | – | As on the room card: folded at first, kept in an `input_boolean`, remembered per device or session |
| `scroll_on_expand`, `scroll_duration` | boolean, number | `false`, `240` | An opening card scrolls itself into view, clear of a docked navbar |

</details>
