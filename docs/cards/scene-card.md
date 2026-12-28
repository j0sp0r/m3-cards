---
title: M3 Scene Card
type: m3-scene-card
category: light
display: Scenes
summary: The scenes of every room as shapes in the colors of their lamps; says which was started last and whether a lamp has changed since, names lamps that do not answer, and puts the light back with one tap, as shapes, tiles or one large scene
table_order: 6
section_order: 76
---

Shows the scenes of each room in the colors of their light, and starts them with
one tap.

<img src="../images/scene-card.png" alt="Scene Card" width="440">

<details>
<summary>Configuration, examples & options</summary>

```yaml
type: custom:m3-scene-card
```

Every scene is found on its own and shown in its room. Scenes without a room are
under "Home". The room you chose is remembered in this browser.

### What the card says, and what it does not

Home Assistant knows **when** a scene was last started, not whether it is still in
place. So the card never says "active". It says:

- **Movie night, 19:42**: the scene started last. It keeps its outline as long as no
  lamp has changed since.
- **changed since**: a lamp was changed after that, for example by hand.
- **1 lamp missing**: a lamp of the scene does not answer. The scene can still be
  started; the message names the lamp.

Hold a scene to open its details.

### Undo

After a start, "Undo" is offered for eight seconds. It puts the **lamps** back as
they were. Covers, speakers and everything else the scene set stay as they are, and
the message says so. `undo: false` turns it off.

### Colors

The shape of a scene shows how bright it is without color too: a rounded square is
off or dim, the more waves the brighter. The colors come from the scene itself.
Only an administrator may read them, so the editor reads them once and stores them
in the card: open the card's settings, then "Colors of the scenes". When you change
a scene later, the button there offers the new colors.

Scenes from other apps, such as Hue, have no colors to read. Choose one for them in
the same place. Until then they use the accent color.

### Ask before starting

For a scene that opens a lock or a garage door:

```yaml
type: custom:m3-scene-card
confirm_scenes:
  - scene.coming_home
```

### Your own selection, and scripts

Scripts are only shown when you name them. A script turns slowly while it runs, and
a tap then offers to stop it. It has no undo.

```yaml
type: custom:m3-scene-card
scenes:
  - scene.movie_night
  - entity: scene.hue_relax
    name: Relax
    colors: ["#ff9440", "#ffd0a0"]
    brightness: 45
  - script.start_cinema
```

### Three layouts

<img src="../images/scene-card-layouts.png" alt="The three layouts: shapes, tiles, stage" width="820">

- `layout: shapes` (the default): large shapes, two or three in a row.
- `layout: tiles`: low tiles with the time or brightness, good for many scenes.
- `layout: stage`: the last scene large with its lamps as they are now, the others
  in a strip to swipe.

### Options

| Name | Type | Default | Description |
| --- | --- | --- | --- |
| `name` / `icon` | string | – | |
| `layout` | `shapes` \| `tiles` \| `stage` | `shapes` | See above |
| `max` | number | `9` | More scenes are behind a button (not in `stage`) |
| `scenes` | list | found | Only these scenes and scripts, in this order. An entity, or an object with `entity`, `name`, `icon`, `colors` (up to three), `brightness` (0–100) and `transition` |
| `areas` | list | all | Only these rooms, in this order |
| `include_area`, `exclude_area`, `include_floor`, `exclude_floor`, `include_entities`, `exclude_entities`, `include_labels`, `exclude_labels` | list | – | Which scenes are found |
| `confirm_scenes` | list | – | These ask before they start |
| `undo` | boolean | `true` | Offer to put the lamps back |
| `transition` | number | – | Seconds the lamps take to change, if they can |
| `read_only` | boolean | `false` | Shows the scenes but does not start them |
| `scene_looks` | object | – | Colors and brightness of each scene, written by the editor |
| `size` | `full` \| `row` \| `tile` \| `pill` | `full` | A compact size; a tap opens the card |
| `expand_mode` | `inline` \| `sheet` | `inline` | Open in place or as a popup |
| `collapsible` | boolean | `false` | Folds the card to its header, with a chevron to open it again |
| `default_collapsed`, `collapse_state_entity`, `collapse_memory` | – | – | As on the room card: folded at first, kept in an `input_boolean`, remembered per device or session |
| `scroll_on_expand`, `scroll_duration` | – | `false`, `240` | An opening card scrolls itself into view |
| `text_color` / `secondary_text_color` / `card_background` | string | theme | |
| `glass_background` | boolean | `true` | |
| `animation` | `auto` \| `on` \| `off` | `auto` | |
| `radius` / `corners` | number / object | `28` | |

Each room:

| Name | Type | Default | Description |
| --- | --- | --- | --- |
| `area` | string | – | A room of Home Assistant; what you leave out is found |
| `name` | string | the area's | |
| `sensors` | list | found | Entities, or `entity` with `kind` (one of the names in `values`) for a sensor without a device class |
| `window` | string or list | found | Window contacts, and doors that lead outside |
| `purifier` | string | – | A `fan` or `switch` |

</details>
