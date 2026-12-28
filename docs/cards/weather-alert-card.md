---
title: M3 Weather Alert Card
type: m3-weather-alert-card
category: climate
display: Weather warnings
summary: Official weather warnings from Deutscher Wetterdienst, MeteoAlarm, MeteoSwiss and Alertswiss — what, how severe, for how long and what to do; gone while there is none, and says so when its source does not answer, as one large warning, a list or a time line
table_order: 4
section_order: 77
---

Shows official weather warnings: what is coming, how severe it is, how long it
lasts and what to do.

<img src="../images/weather-alert-card.png" alt="Weather Alert Card" width="440">

<details>
<summary>Configuration, examples & options</summary>

```yaml
type: custom:m3-weather-alert-card
```

The card finds the sensors of these integrations on its own. Set one of them up
under **Settings → Devices & services**:

- **Deutscher Wetterdienst (DWD) Weather Warnings**, for Germany. Its two sensors for
  an area are always read together, even if you name only one: "current" there also
  means warnings that begin in a few hours.
- **MeteoAlarm**, for most of Europe. It names only the most severe warning, and the
  card says so.
- **[Swiss Meteo](https://github.com/prusuino/ha_swiss_meteo)**, a custom integration for
  the MeteoSwiss warnings.
- **[Swiss Public Alerts](https://github.com/prusuino/ha_swiss_public_alerts)**, a custom
  integration for Alertswiss, the Swiss civil protection. It also covers things other
  than weather, such as drinking water, and names no end.

If two report the same event for you, it is shown once, with the higher level.

### Without a warning

The card is gone, and its place with it. `when_empty: row` keeps it and says "No
warning".

If the source does not answer, the card shows either way: then nobody knows whether
there is a warning, and "No warning" would be wrong. Known warnings stay until they
end. The same goes for data older than an hour (`stale_after`).

### Levels

Each level has its color, its shape and its bars, so it does not hang on color alone.
Only a warning of level 3 or 4 that is in force now fills its surface.

| Level | Deutscher Wetterdienst | MeteoAlarm, MeteoSwiss | Alertswiss |
| --- | --- | --- | --- |
| 1 | Weather warning | Yellow | Minor |
| 2 | Significant weather | Orange | Moderate |
| 3 | Severe weather | Red | Severe |
| 4 | Extreme weather | – | – |

### Hide one

The eye hides a warning for you, on every device you are signed in to, until its level
or its time changes. Warnings of level 3 and 4 cannot be hidden, only folded away.
`read_only: true` removes the eye.

### Notification

In the card's settings, choose a phone and turn it on. The card then creates an
automation that tells you once about each new warning from level 3 on
(`notify_from_level`), and again when its level changes. It runs without the card being
open.

### In the weather card

`show_alerts: true` in the [weather card](weather-card.md) shows the most severe warning
as a strip under the current conditions. A tap opens all of them.

### Another source

Any entity with an attribute `alerts` works, for example a template sensor. The words
come from you, so any language will do. Times are ISO dates; without `end` it is
open-ended.

```yaml
template:
  - sensor:
      - name: My warnings
        state: "{{ is_state('binary_sensor.flood', 'on') | int }}"
        attributes:
          source: City
          area: Riverside
          alerts: >
            {{ [{'event': 'Flood', 'kind': 'flood', 'level': 3, 'of': 4,
                 'start': states.binary_sensor.flood.last_changed.isoformat(),
                 'text': 'The river is rising.'}]
               if is_state('binary_sensor.flood', 'on') else [] }}
```

```yaml
type: custom:m3-weather-alert-card
entities:
  - sensor.my_warnings
```

`kind` is one of `wind`, `storm`, `thunder`, `rain`, `flood`, `snow`, `ice`, `frost`,
`fog`, `heat`, `coast`, `avalanche`, `fire` or `other`. Also possible: `headline`,
`advice`, `sent`, `area`, `lang` and `url` (https only).

### Three layouts

<img src="../images/weather-alert-card-layouts.png" alt="The three layouts: lead, list, timeline" width="820">

- `layout: lead` (the default): the most severe warning large, the others as rows.
- `layout: list`: all as rows, what is in force now first.
- `layout: timeline`: all on one time line, the chosen one below it.

### Options

| Name | Type | Default | Description |
| --- | --- | --- | --- |
| `name` / `icon` | string | – | |
| `layout` | `lead` \| `list` \| `timeline` | `lead` | See above |
| `entities` | list | found | Which sensors to read |
| `when_empty` | `hide` \| `row` | `hide` | What to do without a warning |
| `min_level` | number | `1` | Warnings below this level are only counted |
| `kinds_exclude` | list | – | Kinds you do not want, for example `[fog]` |
| `advice` | number | `2` | Points of advice shown before the full text |
| `stale_after` | number | `60` | Minutes after which the data counts as old (where the source says when it was read) |
| `read_only` | boolean | `false` | Nothing can be hidden |
| `notify_enabled`, `notify_service`, `notify_title`, `notify_automation_id` | – | – | The notification, set by the editor |
| `notify_from_level` | number | `3` | From which level on |
| `size` | `full` \| `row` \| `tile` \| `pill` | `full` | A compact size; a tap opens the card |
| `expand_mode` | `inline` \| `sheet` | `inline` | Open in place or as a popup |
| `collapsible` | boolean | `false` | Folds the card to its header, with a chevron to open it again |
| `default_collapsed`, `collapse_state_entity`, `collapse_memory` | – | – | As on the room card: folded at first, kept in an `input_boolean`, remembered per device or session |
| `scroll_on_expand`, `scroll_duration` | – | `false`, `240` | An opening card scrolls itself into view |
| `text_color` / `secondary_text_color` / `card_background` | string | theme | |
| `glass_background` | boolean | `true` | |
| `animation` | `auto` \| `on` \| `off` | `auto` | |
| `radius` / `corners` | number / object | `28` | |

This card shows what the source reports. It does not replace official warning apps or
sirens.

</details>
