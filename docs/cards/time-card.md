---
title: M3 Time Card
type: m3-time-card
category: household
display: Time
summary: Time picker for an `input_datetime` helper
table_order: 4
section_order: 27
---

A compact time picker for an `input_datetime` helper, with an optional apply
button and preset chips. Three input variants (steppers, scroll wheels, or a
segmented display).

<img src="../images/time-card.png" alt="Time Card" width="440">

<details>
<summary>Configuration, examples & options</summary>

```yaml
type: custom:m3-time-card
entity: input_datetime.wake_up
```

### Configuration options

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `entity` | string | – | **Required.** An `input_datetime` with a time |
| `name` | string | entity name | Header title |
| `icon` | string | `mdi:clock-outline` | Header icon |
| `subtitle` | string | the set time | Header line under the name |
| `style` | `stepper` \| `wheel` \| `compact` | `stepper` | Up/down steppers, scroll wheels, or one row |
| `minute_step` | number | `5` (`15` compact) | Minutes per step: `1`, `5`, `10`, `15` or `30` |
| `apply_mode` | `button` \| `instant` | `button` | Write on Apply, or on every change |
| `apply_visibility` | `always` \| `when_changed` | `always` (`when_changed` compact) | Whether Apply is always shown or only once something changed |
| `show_revert` | boolean | `true` | A button that drops the unapplied change |
| `presets` | list | – | Times offered as chips, e.g. `["06:30", "07:00"]` |
| `show_date` | boolean | `false` | The date beside the time, for an `input_datetime` that has one |
| `keep_seconds` | boolean | `true` | Keeps the entity's seconds when writing; `false` writes `:00` |
| `accent_color`, `text_color`, `secondary_text_color`, `card_background` | string | theme | Colours |
| `animation` | string | `auto` | Motion. `auto` follows the system's reduce-motion setting; `off` stops every transition and animation in the card. `auto`, `on` or `off` |
| `glass_background`, `radius`, `corners` | | | The usual shared options |

</details>
