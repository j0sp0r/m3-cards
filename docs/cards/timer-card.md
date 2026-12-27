---
title: M3 Timer Card
type: m3-timer-card
category: household
display: Timer
summary: The timers of a timer list, such as a voice assistant's, with the time left, a wavy progress line, pause, +1 min and cancel
table_order: 20
section_order: 65
---

The timers you set by voice — "ten minutes for the pasta" — as the rest of
the dashboard shows things. Each timer is a row with its name, the time
left counting down, and the progress card's wavy line filling up as it
runs. Under it: pause or resume, one more minute, and cancel. A finished
timer moves to the top in a warm colour and stays a few minutes, with a
button to clear it.

It needs Home Assistant 2026.12 or later: that release brought the
`timer_list` entity, which a voice satellite (such as the Voice PE)
provides with all of its timers in it. On an older Home Assistant the card
says so instead of breaking.

```yaml
type: custom:m3-timer-card
entity: timer_list.kitchen
```

Left out, `entity` is the first timer list there is. A tap on the header
opens Home Assistant's own dialog for the list.

The entity itself only counts the running timers, so the card fetches the
list on its own: when that count changes, after each of its buttons, when
a timer reaches zero, and every 15 seconds while it is on screen — time
added by voice changes nothing else Home Assistant would announce. In
between, the countdown runs in the card.

<details>
<summary>Configuration, examples & options</summary>

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `entity` | string | the first `timer_list` | The timer list |
| `name` | string | the entity's name | The header's name |
| `icon` | string | `mdi:timer-outline` | The header's icon |
| `color` | string | `#5dcaa5` | The colour of a running timer |
| `tap_action` | action | `more-info` | A tap on the header |
| `timer_tap_action` | action | – | A tap on a timer, above its buttons |
| `show_controls` | boolean | `true` | Pause / resume, +1 min and cancel under each timer |
| `time_buttons` | list | `[1]` | The buttons that change the time, in minutes: `[-5, -1, 1, 5]`. Negative ones take time off, and are off while less than that is left. `[]` shows none |
| `show_finished` | boolean | `true` | A finished timer stays five minutes, with a button to clear it |
| `hide_when_empty` | boolean | `false` | No timers, no card. While the dashboard is edited the card stays, so it can be found and clicked |
| `show_header` | boolean | `true` | The header with the number running |
| `wave_style` | string | `wavy` | `flat` draws a plain line instead of the travelling wave |
| `animation` | string | `auto` | `off` holds the wave still; reduced motion always does |
| `glass_background` | boolean | `true` | Frosted glass |
| `radius` | number | `28` | The card's corner radius |

```yaml
type: custom:m3-timer-card
entity: timer_list.kitchen
name: Kitchen timers
hide_when_empty: true
show_finished: false
```

</details>
