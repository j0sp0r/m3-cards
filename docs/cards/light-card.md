---
title: M3 Light Card
type: m3-light-card
category: light
display: Light
summary: Light control with a wavy brightness slider, color temp and color wheel
table_order: 0
section_order: 12
---

Light control with a header (icon, name, power button) and a wave slider
for brightness — drag with mouse or finger, tap to jump, arrow keys for
±5% (Shift for ±1%). On a phone a swipe that starts on the slider decides by
its direction: sideways sets the brightness, up or down scrolls the page and
leaves the light alone. A tap sets the value when the finger lifts. Every
slider in the suite works this way.

<img src="../images/light-card.png" alt="Light Card" width="440">

<details>
<summary>Configuration, examples & options</summary>

```yaml
type: custom:m3-light-card
entity: light.living_room
```

Brightness changes are throttled (~200ms) and sent as `light.turn_on` with
`brightness_pct`, and applied optimistically in the UI so dragging stays
smooth even on a slow network connection. Entities without `brightness`
support (e.g. simple on/off lamps) show only the header and power button,
no slider.

A light that reports `color_temp` also gets a color temperature row —
three presets, or a continuous slider with `color_temp_style: slider`.
`show_color_temp: false` leaves it out entirely, which keeps the card
short on views that hold many lights and only ever change brightness.

### Compact

`compact: true` drops the power button and makes the header icon the toggle
instead — the split the native tile card makes, where the icon is the control
and the rest of the header opens more-info.

```yaml
type: custom:m3-light-card
entity: light.living_room
compact: true
```

The point is horizontal room. The power button and the icon are two lit-up
things at opposite ends of a header that is already carrying a name and a
subtitle, and in a two-column grid that is the width the name loses first.
The swatch already tints with the light's state, so it reads as the on/off
control it has become without anything else being added.

Everything else is unchanged: the brightness slider, the colour rows and the
member list all still render, and the header still opens more-info.

The other way round — tap the tile to toggle, tap the icon for more-info —
is two actions:

```yaml
type: custom:m3-light-card
entity: light.living_room
compact: true
tap_action:
  action: toggle
icon_tap_action:
  action: more-info
```

### Configuration options

| Option | Type | Default | Description |
|---|---|---|---|
| `entity` | string | – | `light` entity (required) |
| `name` | string | entity name | Displayed name |
| `icon` | string | entity icon | Icon in the icon tile |
| `transition` | number | – | Transition duration (seconds) for `light.turn_on` calls |
| `update_on_release` | boolean | `false` | Sliders change the light once, when let go, instead of while dragging — for lights that flicker or jump under a stream of calls |
| `compact` | boolean | `false` | Drop the power button and make the header icon the toggle instead |
| `hide_handle_when_off` | boolean | `false` | No handle on the brightness slider while the light is off or unavailable, only the bare track; it comes back as soon as you drag |
| `show_slider` | boolean | `true` | `false` leaves the brightness slider out, for a lower card |
| `tap_action` | action | `more-info` | Tap on the header. `toggle` switches the light with the card's `transition` |
| `icon_tap_action` | action | `toggle` in compact mode, none otherwise | Tap on the icon. Swap it with `tap_action` for a tile that toggles on tap and opens more-info from the icon |
| `hold_action` | action | none | Long press on the header |
| `shape_by_state` | boolean | `false` | The header icon is a circle while the light is off and a rounded square while it is on, as on the button card |
| `wave_style` | `wavy` \| `flat` \| `expressive` \| `expressive_wide` | `wavy` | The brightness slider's look. `expressive` is M3 Expressive's slider: a 16px track cut open either side of a straight handle, with a stop dot at the end. `expressive_wide` is the same at 40px, with a brightness icon in the track — easier to hit with a thumb, at the same card height |
| `show_color_temp` | boolean | `true` | Show the color temperature row; `false` hides it even on a light that supports it |
| `use_light_color` | boolean | `true` | While the light is on, the slider, icon and power button take the colour it shines in (colour or colour temperature); `false`, or a light without colour, uses `accent_color` |
| `accent_color` / `track_color` / `handle_color` | string | theme default | Slider colors |
| `text_color` / `secondary_text_color` | string | theme default | Name / subtitle |
| `card_background` | string | glass/solid background | Card background |
| `animation` | `auto` \| `on` \| `off` | `auto` | Wave/power-button animation; `auto`/`on` respect `prefers-reduced-motion` |
| `glass_background` | boolean | `true` | Frosted glass background |
| `collapsible` | boolean | `false` | Folds the card to its header, with a chevron to open it again; the header keeps its reading. |
| `expand_mode` | string | `inline` | With `collapsible`: `sheet` keeps the card folded and the chevron opens it in the bottom sheet, so no other card moves |
| `default_collapsed`, `collapse_state_entity`, `collapse_memory` |  | – | As on the room card: folded at first, kept in an `input_boolean`, remembered per device or session |
| `scroll_on_expand`, `scroll_duration` | boolean, number | `false`, `240` | An opening card scrolls itself into view, clear of a docked navbar |
| `radius` / `corners` | number / object | `28` | Corner radius, optional per corner |

</details>
