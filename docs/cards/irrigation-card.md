---
title: M3 Irrigation Card
type: m3-irrigation-card
category: household
display: Irrigation
summary: The zones of a garden, started one after another or at once — closed on time by automations its editor writes, with a plan, a rain pause and a warning when a valve does not close, as tiles, a list or one line
table_order: 32
section_order: 73
---

Waters the zones of your garden and makes sure the water stops again.

<img src="../images/irrigation-card.png" alt="Irrigation Card" width="440">

<details>
<summary>Configuration, examples & options</summary>

```yaml
type: custom:m3-irrigation-card
zones:
  - entity: valve.lawn
    timer: timer.irrigation_lawn
    minutes: 20
  - entity: switch.raised_bed_valve
    timer: timer.irrigation_raised_bed
    minutes: 15
```

Choose the valves in the card's editor and press "Set up the time limit": it
creates the timers and the automations, and enters the timers here.

### What closes the water

The card never opens a valve itself. It starts a timer in Home Assistant, and an
automation for each zone keeps the valve open only while that timer runs. So the
water stops without a dashboard being open. The automation also

- gives a valve opened by hand or by another automation the longest run,
  `max_minutes`;
- carries on after a restart of Home Assistant. If a zone's time was up in the
  meantime, it is closed and the zones after it are left out;
- tries again when a valve does not close: every five seconds at first, then
  once a minute;
- starts the next zone only when this one is closed.

A zone without its automation, or with the automation switched off, cannot be
started from the card.

> [!IMPORTANT]
> While Home Assistant is down, or a valve is out of reach, nothing can close it.
> Many valves can close by themselves after a while. If yours has a `number` for
> that, choose it as `device_limit_entity`; it is set before the valve opens.

"Set up" needs an administrator, and `automations.yaml` and `scripts.yaml` in the
configuration, as in every normal installation. Everything it creates is an
ordinary timer, script or automation that you find in Home Assistant's lists. If
you take a zone out of the card, its automation stays and keeps guarding the
valve until you delete it. After a change to the zones, the plan or the longest
run, the editor asks you to apply it.

### Watering

Tap the zones in the order you want, set the time with plus and minus, and start.
A time changed here counts for this run; the editor sets the usual one. While
water runs you can give the zone five more minutes, go on to the next one, or
choose further zones to follow. "Stop" ends the whole run.

The zones run one after the other, each for its own time. That goes for a run you
start on the card and for the plan alike. With `parallel: true` they all run at the
same time, in both cases.

### Three layouts

<img src="../images/irrigation-card-layouts.png" alt="The three layouts: tiles, list, line" width="820">

- `layout: tiles` (the default): a tile for each zone.
- `layout: list`: a row for each zone, which opens to set and start it.
- `layout: line`: the whole run as one line, each zone as long as its time.

### Plan, rain and winter

```yaml
type: custom:m3-irrigation-card
zones:
  - entity: valve.lawn
    timer: timer.irrigation_lawn
    minutes: 20
plan_entity: schedule.garden
pause_entity: input_datetime.rain_pause
rain_entity: sensor.rain_expected
winter_entity: input_boolean.garden_winter
```

When `plan_entity` begins, all zones run for their own time. Only the beginning
counts, not how long the schedule lasts. A run is left out while the rain pause
or the winter break is on, while `rain_sensor` reports rain, or from `rain_skip`
of rain on. The umbrella starts a rain pause for some days. These helpers are
made under Settings → Devices & services → Helpers.

**An example:** the garden should be watered on Monday, Wednesday and Friday at six.

1. Create a helper of the type **Schedule**, called "Garden", and draw a block on
   those three days that begins at 6:00. How long the block is does not matter.
2. Choose it as `plan_entity` in the card's editor and press "Set up the time limit"
   there, which also creates the automation for the plan.
3. At 6:00 the first zone opens. With 20 minutes for the lawn and 15 for the hedge,
   the lawn runs until 6:20 and the hedge from then until 6:35.

For the same time every day, an `input_datetime` with only a time is enough.

### Time by soil moisture or weather

`factor_entity` on a zone names a sensor or number helper, and the plan multiplies the
zone's time by it when it begins: `0.5` waters half as long, `1.5` half as long again,
and `0` leaves the zone out. What goes into the factor is up to you, for example a
template sensor:

```yaml
template:
  - sensor:
      - name: Lawn watering factor
        state: >
          {% set soil = states('sensor.lawn_moisture') | float(30) %}
          {{ 0 if soil > 45 else 1.3 if soil < 20 else 1 }}
```

```yaml
zones:
  - entity: valve.lawn
    timer: timer.irrigation_lawn
    minutes: 20
    factor_entity: sensor.lawn_watering_factor
```

A factor in `%` counts as such, so 80 % is 0.8. Times are rounded to whole minutes and
never exceed `max_minutes`. If the factor has no number, the zone runs for its usual
time. The card suggests the adjusted time for a run by hand too; a zone at 0 can still
be started there. After adding a factor, apply the change in the editor.

### Warnings

- **A valve does not close**: a red message on the card, with a button to try
  again. It also shows on a folded card.
- **Water flows although everything is shut**: needs `flow_entity`. With
  `main_valve` the card offers to close that one.
- **No water flows** while a zone is open: also needs `flow_entity`.

In the editor, "Notification" sends the first two to your phone.

### Options

| Name | Type | Default | Description |
| --- | --- | --- | --- |
| `zones` | list | **required** | See below |
| `name` / `icon` | string | "Irrigation" | |
| `layout` | `tiles` \| `list` \| `line` | `tiles` | See above |
| `max_minutes` | number | `60` | The longest a zone may run |
| `parallel` | boolean | `false` | Chosen zones run at the same time |
| `read_only` | boolean | `false` | Show only, start and stop nothing |
| `moisture_low` | number | `25` | Soil counts as dry below this percentage |
| `plan_entity` | string | – | A `schedule`, an `input_datetime` or a timestamp `sensor` |
| `pause_entity` | string | – | An `input_datetime` with date and time, or an `input_boolean` |
| `winter_entity` | string | – | An `input_boolean`; on: starting and the plan are locked |
| `rain_sensor` | string | – | A `binary_sensor` that reports rain |
| `rain_entity` / `rain_skip` | string / number | – / `5` | Amount of rain, and from how much a run is left out |
| `water_entity` | string | – | Water used today |
| `flow_entity` / `leak_flow` | string / number | – / 0.3 L/min | Flow now, and from how much it counts as flowing |
| `main_valve` | string | – | Closed by the button when water flows although everything is shut |
| `notify_service`, `notify_title` | – | – | For the notification |
| `size` | `full` \| `row` \| `tile` \| `pill` | `full` | A compact size; a tap opens the card |
| `expand_mode` | `inline` \| `sheet` | `inline` | Open in place or as a popup |
| `collapsible` | boolean | `false` | Folds the card to its header, with a chevron to open it again |
| `default_collapsed`, `collapse_state_entity`, `collapse_memory` | – | – | As on the room card: folded at first, kept in an `input_boolean`, remembered per device or session |
| `scroll_on_expand`, `scroll_duration` | – | `false`, `240` | An opening card scrolls itself into view |
| `accent_color` | string | `primary` | |
| `text_color` / `secondary_text_color` / `card_background` | string | theme | |
| `glass_background` | boolean | `true` | |
| `animation` | `auto` \| `on` \| `off` | `auto` | |
| `radius` / `corners` | number / object | `28` | |

Each zone:

| Name | Type | Default | Description |
| --- | --- | --- | --- |
| `entity` | string | **required** | A `valve`, `switch` or `input_boolean` |
| `timer` | string | – | The timer helper; entered by "Set up the time limit" |
| `name` / `icon` | string | from the entity | |
| `minutes` | number | `10` | Its usual time |
| `factor_entity` | string | – | A `sensor`, `input_number` or `number` the plan multiplies the time by; `0` leaves the zone out |
| `moisture_entity` | string | – | Soil moisture |
| `battery_entity` | string | – | Shown when it is low |
| `device_limit_entity` | string | – | The valve's own time limit, a `number` |

</details>
