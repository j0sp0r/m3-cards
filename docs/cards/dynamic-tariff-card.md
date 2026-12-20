---
title: M3 Dynamic Tariff Card
type: m3-dynamic-tariff-card
category: energy
display: Dynamic tariff
summary: Hourly electricity prices as a chart, the current level and the cheapest window
table_order: 12
section_order: 68
---

Dynamic electricity prices — Tibber, Nord Pool, EPEX Spot, aWATTar, Octopus
Agile — as a day's chart. The header carries the current price, coloured by
its level; under it the level as a shape (a cookie for cheap, a squircle for
normal, a flower for expensive, a scallop for negative prices), how long it
lasts and what the next hour costs. The chart marks the cheapest window and
the most expensive stretch, the day's average and, where prices go below
zero, the zero line. Drag across the bars to read any hour.

<img src="../images/dynamic-tariff-card.png" alt="Dynamic Tariff Card: the price now 17.4 ct, cheap until 16:00, an hourly chart with the cheapest three hours and the evening peak marked" width="440">

<details>
<summary>Configuration, examples & options</summary>

A price sensor whose attributes hold the day's list is enough. The card reads
`today` / `tomorrow`, `raw_today` / `raw_tomorrow` (Nord Pool),
`prices_today` / `prices_tomorrow`, `data`, `prices` and `forecast`, and in
each item the usual names for the start (`startsAt`, `start`, `start_time`,
`from`, …) and the price (`total`, `price`, `value`, …). A bare list of 24 or
96 numbers is spread over the day.

```yaml
type: custom:m3-dynamic-tariff-card
entity: sensor.electricity_price
```

Where the prices come from a service instead — Tibber's own integration,
`nordpool.get_prices_for_date` — the card calls it every 30 minutes and reads
the first list in the response:

```yaml
type: custom:m3-dynamic-tariff-card
service: tibber.get_prices
service_data: {}
```

Other attribute or key names:

```yaml
type: custom:m3-dynamic-tariff-card
entity: sensor.my_prices
today_attribute: prices_now
start_key: begin
price_key: eur
```

### Levels

By default a price is **cheap** 10 % below the shown day's average and
**expensive** 10 % above it; `level_percent` moves that. With
`levels: fixed`, `cheap_below` and `expensive_above` are the limits, in the
shown unit (ct for a €/kWh sensor). Below zero a price is always
**negative**, in its own colour, drawn below the zero line.

```yaml
type: custom:m3-dynamic-tariff-card
entity: sensor.electricity_price
levels: fixed
cheap_below: 22
expensive_above: 32
cheapest_window: 2
```

### Compact sizes

As on the waste and solar battery cards, `layout` shows only the price now:

- `row` — one line: the level's shape, the price, how long it lasts.
- `tile` — a square: the price large and a strip of the next twelve hours.
- `pill` — a chip: the shape and the price.

`expand_on_tap: true` opens the full card in place.

### Notification

The editor's **Notification** section creates an automation that reports
when the cheapest window begins — or `notify_advance` minutes before. It
checks every 15 minutes, reads the same attributes or calls the same
service, and fills the message with the window's start, end and average.

### Configuration options

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `entity` | string | – | Price sensor: its state is the price now, its attributes the day's list |
| `service` | string | – | Or a service that returns the prices (`domain.service`), called with `return_response` |
| `service_data` | object | – | Data for the service |
| `today_attribute` / `tomorrow_attribute` | string | – | Own attribute names for the two lists |
| `tomorrow_entity` | entity | – | A second sensor with tomorrow's list, for integrations that keep the days apart (Frank Energie) |
| `start_key` / `price_key` | string | – | Own key names inside a list item |
| `price_factor` | number | `100` for €/kWh, else `1` | Multiplies every price |
| `unit` | string | `ct` for €/kWh, else the sensor's | The label after the number |
| `decimals` | number | auto | Decimal places |
| `default_view` | `today` \| `tomorrow` \| `next_24h` | `today` | The chart's first view. Tomorrow stays disabled until its prices are there |
| `cheapest_window` | number | `3` | Hours of the cheapest window; `0` hides it |
| `show_peak` | boolean | `true` | Mark the most expensive stretch |
| `show_average` | boolean | `true` | The average line |
| `show_legend` | boolean | `true` | The legend under the chart |
| `levels` | `relative` \| `fixed` | `relative` | Levels against the day's average, or fixed limits |
| `level_percent` | number | `10` | With `relative`: percent above or below the average |
| `cheap_below` / `expensive_above` | number | – | With `fixed`: the limits, in the shown unit |
| `cheap_color` / `average_color` / `expensive_color` / `negative_color` | colour | – | The four levels |
| `layout` | `full` \| `row` \| `tile` \| `pill` | `full` | Everything, or the price now in a compact size |
| `expand_on_tap` | boolean | `false` | With a compact layout, a tap opens the full card in place |
| `expand_mode` | string | `inline` | Where `expand_on_tap` opens the full card: `inline` grows it in place, `sheet` opens it in the bottom sheet so the cards around it stay put (#179) |
| `tap_action` | action | – | Otherwise what a tap on a compact card does |
| `name` / `icon` | string | – | Header |
| `notify_service` / `notify_enabled` / `notify_advance` | – | – | Optional notification when the cheapest window begins (off by default) |
| `glass_background`, `radius`, `corners`, `card_background`, `text_color`, `secondary_text_color` | – | – | Appearance, as on the other cards |
| `animation` | string | `auto` | Motion. `auto` follows the system's reduce-motion setting; `off` stops every transition and animation in the card. `auto`, `on` or `off` |

</details>
