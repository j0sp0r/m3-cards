---
title: M3 Doorbell Card
type: m3-doorbell-card
category: presence
display: Doorbell
summary: Doorbells and intercoms without video — a ring that takes the card over, a slider that opens the door
table_order: 7
section_order: 61
---

For a doorbell or intercom without a camera — a Ring Intercom, a buzzer on a
relay, a smart lock by the front door. At rest it shows the battery and when
it last rang; when it rings the card turns blue and says someone is at the
door. The door opens with a slide across the track, so a stray tap never
opens it. Underneath, the day's rings and openings as a timeline.

It is the [camera card](#m3-camera-card) without a camera, under a name you
find in the picker and with an editor that asks only for what a doorbell has.
A doorbell with video belongs on the camera card.

<img src="docs/images/doorbell-card.png" alt="Doorbell Card with the door slider and the day's rings" width="440">

<details>
<summary>Configuration, examples & options</summary>

```yaml
type: custom:m3-doorbell-card
name: Front door
doorbell: event.front_door_ding
door: button.front_door_open
```

### The door

`door` is the entity that opens it: a `button` is pressed, a `lock` unlocked,
a `switch` or `script` turned on. By default it opens with a slide; with
`door_style: button` it is a button that asks first, unless
`door_confirmation: false`. A lock shows "Door opened" for as long as it
stays unlocked. For anything else, write the action out in full as
`door_action`, exactly as on the camera card.

### Example: Ring Intercom

```yaml
type: custom:m3-doorbell-card
name: Front door
icon: mdi:door
doorbell: event.hallway_ding
battery: sensor.hallway_battery
events:
  - event.hallway_intercom_unlock
door: button.hallway_open_door
```

### Configuration options

| Option | Type | Default | Description |
|---|---|---|---|
| `doorbell` | entity | – | `event.*` or `binary_sensor.*` that rings |
| `door` | entity | – | What opens the door: `button`, `input_button`, `lock`, `switch`, `input_boolean` or `script` |
| `door_style` | `slide` \| `button` | `slide` | How the door is opened |
| `door_confirmation` | boolean | `true` | With `door_style: button`: ask first |
| `door_action` | object | – | The door written out in full, as on the camera card; wins over `door` |
| `name` / `icon` | string | – | Name and icon in the header |
| `battery` | entity | – | Battery level in %, as a pill in the header |
| `events` | list | – | Further event entities for the timeline, such as the door being unlocked |
| `person` / `package` / `motion` | entity | – | Detections, if the doorbell reports them |
| `talk_action` | object | – | Two-way audio, as on the camera card |
| `show_events`, `events_hours`, `max_events`, `ring_overlay`, `ring_timeout`, `notify_*`, `scroll_on_expand` | | | As on the camera card |
| `accent_color`, `text_color`, `card_background`, `glass_background`, `radius`, `corners`, `animation` | — | — | The usual shared appearance options. |

</details>
