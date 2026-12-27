---
title: M3 Mower Card
type: m3-mower-card
category: household
display: Mower
summary: A robot mower — where it is, how far it got and when it starts next; starting asks first, pausing is one tap, errors are loud, and "do not mow" holds for days or the winter, as a lawn, one large figure or today and tomorrow
table_order: 33
section_order: 74
---

Shows what your robot mower is doing and lets you start, pause and send it home.

<img src="../images/mower-card.png" alt="Mower Card" width="440">

<details>
<summary>Configuration, examples & options</summary>

```yaml
type: custom:m3-mower-card
entity: lawn_mower.garden
```

Battery, progress, error, next start, blades and the switch for the plan are
found on the mower's device by themselves. What is missing or wrong can be chosen
in the editor.

### Starting and stopping

- **Start asks first**: "Is the lawn clear?". A second tap right after the first
  does nothing.
- **Pause is one tap**, also on the folded card and in the compact sizes. The
  mower then stands where it is until you go on or send it home.
- The card shows what the mower reports, not what it was told. Without an answer
  for 20 seconds it says so and offers the command again.
- After an error there is no start button, because someone may be working on the
  mower. If it has a button to confirm the error, the card shows it and asks
  before pressing it.
- A mower Home Assistant cannot reach gets no buttons.

> [!WARNING]
> The card does not replace the stop button on the mower. Switch the mower off
> before you touch it.

What a mower cannot do is not shown. Some have no pause and can only be sent home.
A robot vacuum with a mowing deck works too: choose its `vacuum` entity.

### Three layouts

<img src="../images/mower-card-layouts.png" alt="The three layouts: lawn, figure, day" width="820">

- `layout: lawn` (the default): the lawn with its lanes. They fill up as it mows,
  if the mower reports its progress. Where the mower is drawn follows the
  progress and is not its real position.
- `layout: figure`: the progress as one large figure.
- `layout: day`: today and tomorrow, planned light and mown strong. It needs a
  plan Home Assistant can read: a `calendar`, as Husqvarna's integration has one,
  or a `schedule` helper. Without one the card shows the lawn.

### Zones

```yaml
type: custom:m3-mower-card
entity: lawn_mower.garden
zones:
  - name: Front
    size: 140
    progress_entity: sensor.front_progress
    start:
      perform_action: script.mow_front
  - name: Back
    size: 320
```

Tapping a zone starts only there, after the same question. How a zone is started
depends on the mower: `work_area_id` for Husqvarna, `area_entity` for Mammotion
(several can be started together), or an action of your own in `start`.

### Do not mow, and the winter break

The button beside the next start keeps the mower in its station for today, for
some days or over the winter. A Husqvarna remembers the days itself.

For other mowers, press "Set up" under "Do not mow, and winter break" in the
editor. It creates two helpers and one automation, which switches the mower's plan
off and on again. It also works while no dashboard is open and after a restart of
Home Assistant, and it never sets the mower off directly. This needs

- a switch that turns the mower's plan on and off. Without one the card does not
  offer it, because the mower would follow its plan all the same;
- an administrator, and `automations.yaml` in the configuration, as in every
  normal installation.

If you had switched the plan off yourself before, it stays off.

### Message on the phone

"Message on the phone" in the editor tells you when the mower reports an error,
with the reason if it gives one. It is off by default.

### Options

| Name | Type | Default | Description |
| --- | --- | --- | --- |
| `entity` | string | **required** | A `lawn_mower`, or a `vacuum` |
| `name` / `icon` | string | from the entity | |
| `layout` | `lawn` \| `figure` \| `day` | `lawn` | See above |
| `read_only` | boolean | `false` | Show only, no buttons |
| `zones` | list | – | See below |
| `start_hours` | number | `3` | Husqvarna: how long a start mows; can be changed when starting |
| `schedule_switch` | string | found | The switch for the mower's plan |
| `pause_entity` / `winter_entity` | string | – | The helpers for "do not mow"; entered by "Set up" |
| `plan_entity` | string | found | A `calendar` or `schedule` for `layout: day` |
| `next_start_entity` | string | found | Next start |
| `battery_entity` / `charging_entity` | string | found | |
| `progress_entity` / `left_entity` / `area_entity` | string | found | Progress in percent, time left, area |
| `zone_entity` | string | found | Names the zone the mower is in |
| `error_entity` / `confirm_entity` | string | found | What is wrong, and the button that confirms it |
| `blade_entity` | string | found | Hours the blades have run, or what is left of them in percent |
| `blade_hours` | number | `120` | From here on the card asks for new blades |
| `blade_reset_entity` | string | found | The button that sets the counter back |
| `show_height` / `height_entity` | boolean / string | `false` / found | Cutting height with plus and minus |
| `picture_entity` | string | – | The mower's map or a camera |
| `chips` | list | – | Further entities to show |
| `notify_service`, `notify_title` | – | – | For the message on the phone |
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
| `name` / `icon` | string | – | |
| `size` | number | – | Its size, for its share of the lawn |
| `progress_entity` | string | – | Its progress in percent |
| `area_entity` | string | – | Mammotion: the switch of this area |
| `work_area_id` | number | – | Husqvarna: the number of the work area |
| `start` | action | – | Anything else: what starts this zone, such as a script |

</details>
