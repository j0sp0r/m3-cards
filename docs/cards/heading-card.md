---
title: M3 Heading Card
type: m3-heading-card
category: household
display: Heading
summary: Section headings between the cards: simple, with status, a divider, or collapsible
table_order: 7
section_order: 30
---

A section heading for the space *between* cards. It deliberately draws no card
of its own — no frame, no glass, no shadow — so it reads as a label for what
follows rather than as another tile in the grid. It replaces Home Assistant's
built-in heading, which does the job but not in this suite's design language.

<img src="../images/heading-card.png" alt="Heading Card" width="440">

<details>
<summary>Configuration, examples & options</summary>

```yaml
type: custom:m3-heading-card
style: simple          # simple | status | divider | collapsible
title: Lighting
icon: mdi:lightbulb
color: "#f0c46e"
```

### The five variants

| Variant | What it is |
| --- | --- |
| `simple` | Squircle icon and title. The default. |
| `status` | Plus a count chip and an action button on the right |
| `divider` | No icon and no title: a rule, a small-caps label, a longer rule |
| `collapsible` | Plus an arrow that folds away the cards below it |
| `card` | The other cards' own header: the 44px icon well, the title over a subtitle, and the action at the right — for the top of a group card |

### Like a card's header

`style: card` draws the heading exactly as the battery, gauge or media card
draws its header, with no padding of its own, so at the top of a group card it
lines up with the cards under it. The line under the title is `subtitle`
(templates welcome); without one it shows the badge's text, so `badge` and
`count_entities` work here too. `action` puts its button at the right.

```yaml
type: custom:m3-heading-card
style: card
title: Batteries
icon: mdi:battery-heart-variant
subtitle: "{{ states.sensor | selectattr('attributes.device_class', 'eq', 'battery') | list | count }} devices"
action:
  icon: mdi:refresh
  tap_action:
    action: perform-action
    perform_action: homeassistant.update_entity
```

### Status

The chip takes either fixed text, an entity whose state it shows, or
`count_entities` — then it counts how many of them are on. An entity that is
unavailable is not counted either way, because reporting it as off would be a
claim the card cannot support.

```yaml
type: custom:m3-heading-card
style: status
title: Sockets
icon: mdi:power-plug
count_entities:
  - switch.desk
  - switch.tv
  - switch.lamp
action:
  name: All off
  icon: mdi:power
  tap_action:
    action: call-service
    service: homeassistant.turn_off
    target:
      entity_id: [switch.desk, switch.tv, switch.lamp]
```

#### Several buttons with a value

`actions` puts more buttons before `action`, each with its own icon, value and
tap: how many windows are open, which lights are on. The value is the state of
`entity`, or how many of `count_entities` are on. A button whose value is 0 is
hidden; `show_zero: true` keeps it. Without a `tap_action` a tap opens the
entity. When they do not fit beside the title, they take a line of their own.

```yaml
type: custom:m3-heading-card
style: status
title: Rooms
icon: mdi:sofa
actions:
  - icon: mdi:window-open-variant
    color: orange
    count_entities: [binary_sensor.window_kitchen, binary_sensor.window_bedroom]
    tap_action:
      action: navigate
      navigation_path: /lovelace/windows
  - icon: mdi:lightbulb
    entity: sensor.lights_on
  - icon: mdi:power-socket-eu
    entity: sensor.sockets_on
    name: Sockets
action:
  name: All
  icon: mdi:view-grid
  tap_action:
    action: navigate
    navigation_path: /lovelace/rooms
```

#### Color by value

`states` colors the chip by its value; the heading's own icon keeps its color.
The first matching rule applies, and one without a condition is the "otherwise".
A rule may also set an `icon` or a `label`. With `count_entities` the value is
the number of entities that are on.

```yaml
type: custom:m3-heading-card
style: status
title: Server
icon: mdi:server
badge: sensor.memory_usage
decimals: 1
badge_position: right
states:
  - above: 90
    color: red
  - above: 70
    color: orange
  - color: green
```

The button squashes its corners and lifts its tint for half a second after a
tap. It carries no state of its own, so that is the only confirmation that the
tap landed. Under 260px the label drops and the icon stays.

### Collapsible

The arrow folds away every card between this heading and the next one. Nothing
is written to the dashboard configuration — the cards are hidden in the
browser, so collapsing is a view state and not an edit.

Three other approaches were considered and rejected: rewriting the Lovelace
config on every tap is destructive and stores a UI state permanently; wrapping
every card in a `conditional` needs per-card configuration, which is the work
this card exists to avoid; and a container card taking its children as config
would be a stack, not a heading, and could not sit between cards in a section
grid.

The cost of hiding siblings is a dependency on Home Assistant's own DOM. Every
step is therefore a check rather than an assumption, and a layout the card does
not recognise falls back to `simple` — an arrow that visibly does nothing is
worse than no arrow. Collapsing is also skipped while the dashboard is in edit
mode, where hidden cards could not be edited.

The state survives a reload: in `localStorage` per browser, or in an
`input_boolean` via `collapse_state_entity`, which also syncs it across devices
and lets an automation collapse a section.

```yaml
type: custom:m3-heading-card
style: collapsible
title: Media
icon: mdi:speaker
default_collapsed: true
collapse_state_entity: input_boolean.media_section_collapsed
```

### Cards joined into a list

`connect_cards: true` joins the cards below the heading into one list, up to the
next heading: a hairline between them, tight corners inside, round ones at the
ends. It suits cards that belong together and are folded, such as a group of
meters. A card you unfold steps out of the list and goes back in when it folds.

```yaml
type: custom:m3-heading-card
title: Electricity
connect_cards: true
```

Cards side by side join too: four half-width buttons become one block with round
corners outside, also when they differ in height.

The cards themselves need no setting. A card of another kind ends the run.
While the dashboard is being edited the cards stand apart.

### Configuration options

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `style` | string | `simple` | `simple`, `status`, `divider`, `collapsible`, `card` |
| `subtitle` | string | – | `card` only: the line under the title (templates welcome); left out, the badge's text |
| `title` | string | – | Required by every variant but `divider` |
| `label` | string | – | `divider` only: the small-caps text between the rules. Without it the rule runs unbroken |
| `icon` | string | `mdi:format-title` | |
| `color` | string | `primary` | The icon, badge, action and arrow. Default is the theme's primary colour, as on the button and nav cards. On a `divider`, only a set colour tints the rule and label |
| `show_icon` | boolean | `true` | Without it the title moves to the left edge |
| `title_size` | number | `15` | 12–22 |
| `tap_action` | action | `none` | On the whole heading. Fixed to "collapse" for `collapsible` |
| `badge` | string | – | `status` only: fixed text, or an entity id |
| `count_entities` | list | – | `status` only: the chip counts how many are on |
| `decimals` | number | – | Decimal places of a numeric `badge` entity. Without it the number looks as Home Assistant shows it |
| `states` | list | – | `status` only: the chip's color, icon or text by its value, first match wins (see [Color by value](#color-by-value)) |
| `badge_position` | string | `title` | `status` only: `title` puts the chip behind the title, `right` at the end of the row |
| `action` | object | – | `status` and `card`: `{ name, icon, tap_action }` |
| `actions` | list | – | `status` and `card`: buttons before `action`, each `{ icon, name, entity, count_entities, color, show_zero, tap_action }` (see [Several buttons with a value](#several-buttons-with-a-value)) |
| `detail_mode` | string | `sheet` | What a button of `actions` opens for its entity: the M3 detail sheet, or with `more_info` Home Assistant's dialog |
| `default_collapsed` | boolean | `false` | `collapsible` only |
| `scroll_on_expand` | boolean | `false` | `collapsible` only: scrolls the cards below into view after they unfold. A collapsed section near the bottom of a view opens downwards, off the screen — so the thing you just asked to see is the thing you cannot see |
| `scroll_duration` | number | `240` | How long that scroll takes, in milliseconds. `0` jumps straight there. The browser's own smooth scroll picks a duration from the distance and is slower than a tap wants to be, so the card drives it itself |
| `collapse_memory` | string | `device` | `collapsible` only: where the fold is remembered. `device` keeps it for good, so a card left open is still open next time. `session` keeps it only while the app is running: it follows you around the dashboard and is gone at the next start, so every start shows the overview again. Ignored when `collapse_state_entity` is set — the helper is then the answer |
| `collapse_state_entity` | string | – | `collapsible` only: an `input_boolean` holding the state |
| `connect_cards` | boolean | `false` | Joins the cards below, up to the next heading, into one list; an unfolded card steps out |
| `animation` | string | `auto` | Motion. `auto` follows the system's reduce-motion setting; `off` stops every transition and animation in the card. `auto`, `on` or `off` |

</details>
