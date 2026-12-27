---
title: M3 Cost Card
type: m3-cost-card
category: energy
display: Cost
summary: Cost breakdown with projection, comparison chip and daily bars
table_order: 1
section_order: 11
---

A cost breakdown for a time range (default: current month) with
projection, comparison to the previous period, daily bars, and time-range
navigation to browse past months. Not limited to electricity — `entity`
can be any cumulative energy sensor (with `price_source: energy_dashboard`
the grid-import cost statistic is used automatically).

<img src="../images/cost-card.png" alt="Cost Card" width="440">

<details>
<summary>Configuration, examples & options</summary>

```yaml
type: custom:m3-cost-card
price_source: energy_dashboard
period: month
```

### Price source (`price_source`)

- **`energy_dashboard`** (default): reads the cost statistic HA already
  computes for grid import (`stat_cost` from `energy/get_prefs`) — the
  card doesn't compute anything itself here. Requirement: a price is set
  for grid import in the Energy dashboard (fixed price or
  `entity_energy_price`), AND the recorder has processed at least one
  statistics run since the price was set — `stat_cost` can therefore still
  be `null` for a while even with a price already configured. Without an
  available cost statistic, the card shows a hint with a link to
  `/config/energy` instead of a made-up number.
- **`input_number`**: `price_entity` points to an `input_number` helper
  (unit price in €/kWh or ct/kWh, detected via `price_unit` or the
  helper's unit). Cost = consumption (`entity`, kWh) × price. The tariff
  row shows the current price; tapping it opens the helper in the
  more-info dialog to adjust (no dedicated stepper — the price rarely
  changes in practice, so a permanently visible slider isn't worth it).
- **`fixed`**: a fixed `price` in the card config, no tariff interaction.

With `input_number` and `fixed`, `entity` may be a grid meter that keeps
counting or a counter that starts over every day: the card tells them apart
by itself (`statistic_type: auto`) and sums the difference between the
day's last readings or the readings themselves.

`base_fee` (€/month) is added to the cost total pro-rated per day already
elapsed, for `period: month`, by the length of the month shown.

`daily_fee` is a fixed charge per day — a subscription or standing charge
billed by the day. It is added for every day of the period begun so far,
today included, in any period: one day for `day`, the days so far for the
current month, all of them for a past one. The notification counts it too.
Where a smart meter reports the standing charge, `daily_fee_entity` reads it
from that sensor instead; while the sensor has a number it wins over
`daily_fee`, which stays the fallback. Its current value counts for every day,
also in a past period.

### Time-range navigation

Below the daily bars (or directly below the chips for `period: day`) sits
a navigation row with ‹/› arrows that flips to the previous/next period —
handy for comparing completed months. For already-completed periods, the
projection is automatically dropped (the period is fully over); the
comparison chip then compares the actual total to the period before it.
The "next" arrow is disabled once the current (running) period is reached.

### Projection, comparison, budget

- Projection chip (`show_projection`, on by default): the amount the period
  is heading for (amount ÷ days elapsed × total days). Too unreliable on
  the first day of the period — shows "Projection from tomorrow" instead.
  Only for the current period, not when browsing past months, and not with
  `period: day`.
- Comparison chip (`show_comparison`, on by default): projection (or, when
  browsing: the actual total) vs. the previous period in percent, green
  for less, red for more.
- Budget chip (optional `budget`): "X% of budget", color changes above
  100%.
- If feed-in compensation exceeds the cost (a negative total), the card
  shows the amount in green with the label "Credit".

### Configuration options

| Option | Type | Default | Description |
|---|---|---|---|
| `price_source` | `energy_dashboard` \| `input_number` \| `fixed` | `energy_dashboard` | Price source, see above |
| `price_entity` | string | – | Only for `input_number` — the price helper |
| `price` | number | – | Only for `fixed` — price per kWh |
| `price_unit` | `eur_per_kwh` \| `ct_per_kwh` | detected from the helper / `eur_per_kwh` | Unit of the price |
| `base_fee` | number | – | Base fee €/month, pro-rated for `period: month` |
| `daily_fee` | number | – | Fixed charge per day, added for every day of the period begun so far, in any period |
| `daily_fee_entity` | string | – | Sensor with the fixed charge per day, in the card's currency; wins over `daily_fee` while it has a number |
| `currency` | string | `EUR` | ISO currency code for formatting |
| `currency_position` | `after` \| `before` | `after` | Where the currency symbol sits: "12.34 £" or "£12.34" |
| `export_compensation` | boolean | `false` | With `price_source: energy_dashboard`: subtract what the grid export earned (the energy dashboard's compensation) from the import cost, so the amount is the net. A line under it shows both; a day that earned more than it cost has a green bar |
| `entity` | string | – | Energy sensor (kWh); not needed with `price_source: energy_dashboard`. A meter that keeps counting and a counter that resets daily both work, see `statistic_type` |
| `statistic_type` | `auto` \| `state` \| `change` | `auto` | How `entity` is summed per day. `auto` looks at the last week's readings: a counter that drops back about every other day resets daily and is summed by each day's last reading; one that drops at most once (a meter, a monthly or yearly `utility_meter`) is summed by the differences between those readings, a drop below 90 % of the reading before counting as a reset. `state` forces the last readings, `change` the recorder's change statistic |
| `period` | `day` \| `month` \| `year` | `month` | Time range |
| `show_projection` | boolean | `true` | Show the projection chip |
| `show_comparison` | boolean | `true` | Show the comparison chip |
| `budget` | number | – | Optional budget for the budget chip |
| `name` | string | "Cost" | Displayed name |
| `icon` | string | `mdi:cash-multiple` | Icon in the icon tile |
| `subtitle` | string | "Cost in {month}" (period-dependent) | Replaces the period's name under the amount. A credit still reads as one |
| `accent_color` | string | `#f0a24a`; `primary` on a card added from the card picker | Accent color |
| `text_color` / `secondary_text_color` | string | theme default | Amount / label & footer |
| `card_background` | string | glass/solid background | Card background |
| `animation` | `auto` \| `on` \| `off` | `auto` | Bar/value animation; `auto`/`on` respect `prefers-reduced-motion` |
| `glass_background` | boolean | `true` | Frosted glass background |
| `radius` / `corners` | number / object | `28` | Corner radius, optional per corner |
| `collapsible` | boolean | `false` | Folds the card to its header, with a chevron to open it again; the header keeps its reading. |
| `expand_mode` | string | `inline` | With `collapsible`: `sheet` keeps the card folded and the chevron opens it in the bottom sheet, so no other card moves |
| `default_collapsed`, `collapse_state_entity`, `collapse_memory` |  | – | As on the room card: folded at first, kept in an `input_boolean`, remembered per device or session |
| `scroll_on_expand`, `scroll_duration` | boolean, number | `false`, `240` | An opening card scrolls itself into view, clear of a docked navbar |

</details>
