---
title: M3 Leak Card
type: m3-leak-card
category: presence
display: Leak
summary: Water-sensor overview with a quiet OK state and a loud alarm + shut-off
table_order: 2
section_order: 25
---

Water-sensor overview with two clearly separated states: quiet when everything
is dry, unmistakable on alarm — including a direct shut-off. Auto-discovers
`binary_sensor`s of `device_class: moisture`, finds each sensor's battery
sibling, and colours the whole card red the moment one reports water.

<img src="../images/leak-card.png" alt="Leak Card" width="440">

<details>
<summary>Configuration, examples & options</summary>

```yaml
type: custom:m3-leak-card
auto_discover: true
valve_entity: valve.main_water        # optional: valve / switch / cover
# siren_entity: siren.alarm           # optional, for the acknowledge button
```

`max_visible` keeps the list short: the first few sensors are shown and the
rest sit behind a "show N more" toggle. It steps aside during an alarm —
whichever sensor is wet has to be on screen without another tap.

`layout` picks the look. `classic` is the colored banner. `list` has the same
header as the other cards, with a row for each sensor. `grouped` gives rows only
to sensors that are wet or silent and shows the dry ones as chips, which stays
short with many sensors. Both fold with the chevron at the top right
(`collapsible`), in place or as a bottom sheet (`expand_mode: sheet`):

```yaml
type: custom:m3-leak-card
layout: list
collapsible: true
expand_mode: sheet
```

### Configuration options

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `auto_discover` | boolean | `true` | Find `device_class: moisture` sensors |
| `include_area` / `exclude_entities` | list | – | Narrow discovery |
| `exclude_area` | list\<string\> | – | Areas left out of discovery |
| `include_floor` / `exclude_floor` | list\<string\> | – | Floor filter for discovery: only these floors, or none of them |
| `include_label` / `exclude_label` | list | – | Only sensors carrying one of these labels / none carrying one, on the entity or its device; an excluded label wins |
| `sensors` | list | – | Manual list: `{ entity, name, icon, battery_entity, last_seen_entity }` — `last_seen_entity` is a timestamp sensor whose state is the device's last message |
| `valve_entity` | string | – | Shut-off valve (valve/switch/cover) — only then is the shut-off button shown |
| `confirm_shutoff` | boolean | `false` | Ask before shutting off |
| `siren_entity` / `ack_entity` | string | – | Silenced / acknowledged on the ack button |
| `stale_check` | `proof` / `activity` / `off` | `proof` | When a quiet sensor counts as unreachable. `proof`: only when a last-seen time proves the gap — a sensor ending in `_last_seen` with `device_class: timestamp` on the same device (Zigbee2MQTT, with `last_seen` enabled), a `last_seen_entity`, or a `last_reported` on the state. `activity`: also when nothing on the device has changed for `stale_hours` — this can flag a healthy dry sensor whose device has no frequently changing entity. `off`: only `unavailable` warns |
| `stale_hours` | number | `24` | How long a silence lasts before `stale_check` counts it |
| `battery_warn` / `battery_critical` | number | `40` / `20` | Battery chip thresholds |
| `test_interval_days` | number | `0` | Show a "test due" chip after N days (with `last_test_entity`) |
| `max_visible` | number | – | Show only this many sensors, the rest behind a toggle |
| `layout` | `classic` / `list` / `grouped` | `classic` | The look, see above |
| `collapse_ok` | boolean | `false` | Collapse the list while all dry, behind a button of its own. With `list` and `grouped` it means `collapsible` and `default_collapsed` |
| `notify_service` / `notify_enabled` | – | – | Optional push on water detection (off by default) |
| `collapsible` | boolean | `false` | Folds the card to its header, with a chevron to open it again; the header keeps its reading. This card keeps its alarm open whatever the fold says. |
| `expand_mode` | string | `inline` | With `collapsible`: `sheet` keeps the card folded and the chevron opens it in the bottom sheet, so no other card moves |
| `default_collapsed`, `collapse_state_entity`, `collapse_memory` |  | – | As on the room card: folded at first, kept in an `input_boolean`, remembered per device or session |
| `scroll_on_expand`, `scroll_duration` | boolean, number | `false`, `240` | An opening card scrolls itself into view, clear of a docked navbar |
| `animation` | string | `auto` | Motion. `auto` follows the system's reduce-motion setting; `off` stops every transition and animation in the card. `auto`, `on` or `off` |

> **Not a safety device.** The card shows what the sensors report. Sensors,
> batteries, radio links, valves and Home Assistant itself can fail without a
> sign, so don't rely on it alone to protect against water damage. Test your
> sensors regularly. The software comes without any warranty, see the
> [license](https://github.com/j0sp0r/m3-cards/blob/main/LICENSE).

> The card is the **overview**, not the alarm. Pair it with an automation that
> sends a critical push (`push: sound: critical` on iOS, a high-priority
> channel on Android) so you're notified even with the dashboard closed.

</details>
