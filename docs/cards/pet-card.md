---
title: M3 Pet Card
type: m3-pet-card
category: household
display: Pet
summary: Looking after a cat, a dog or any pet — today's feedings, daily chores as rings, occasional ones as bars, the food stock, and notifications set up in the editor
table_order: 22
section_order: 67
---

Who fed the cats this morning, is the litter box due, when was the last deep
clean? One card per animal answers all of it at a glance.

<img src="../images/pet-card.png" alt="Pet Card: two cats, the morning feeding done and the evening one due, the food stock, the litter box and water rings and the deep clean bar" width="440">

- **Feeding today:** one button per feeding. A button turns amber when that
  feeding is due and shows a check once it is done ("at 07:10").
- **Daily chores** such as litter and water are tiles with a ring. The ring
  empties from full to nothing over the interval, then turns amber and coral.
- **Occasional tasks** such as a deep clean every six weeks are rows with a
  bar. The bar fills over the whole interval and says "in 8 days" or
  "overdue".
- **Header:** the animal's icon shows the mood. It wiggles gently when
  everything is done, turns amber with one or two tasks open, and coral with
  more, or when something is overdue.

A tap ticks a task off. A snackbar offers **Undo**, which puts the old time
back, and the food too. Tapping a feeding that is already done takes nothing
off and doesn't count it twice. It only says when it was done.

Every task reads "when was this last done" from a helper. Usually that is an
`input_datetime`, which the card sets to now when you tap. An `input_button`
or a timestamp sensor works too. The card keeps no state of its own, so two
cards for two animals never get in each other's way.

```yaml
type: custom:m3-pet-card
pet_type: cat
pets: [Minka, Felix]
feeding_entity: input_datetime.cats_fed
```

Without `tasks`, the animal's preset fills in the rest:

| `pet_type` | Preset tasks |
| --- | --- |
| `cat` (default) | Feeding; litter box (ring, 24 h); water (ring, 24 h); litter deep clean (every 42 days) |
| `dog` | Feeding; walk three times (07:00, 12:00, 19:00); water (ring, 24 h); brushing (every 14 days) |
| `other` | Feeding; water (ring, 24 h) |

The animal also sets the icon and the default title. The colour is the
theme's primary colour; `color: pet` gives the animal its own instead: lilac
for a cat, warm orange for a dog, teal for anything else. The whole card follows that one colour (surface,
tiles, rings, text), with enough contrast in light and dark themes. Amber and
coral stay amber and coral.

### Feedings

`feedings_per_day: 1` gives one feeding from 07:00 that fills the row. `2`
gives morning (06:00) and evening (18:00), and `3` adds noon (12:00). For any
other number or other times, use `feeding_slots`.

A feeding counts as done when a timestamp falls in its window. The window
opens two hours before its time and runs until the next feeding's window
opens, or until the end of the day. So the windows never overlap, and one
feeding never ticks two of them. `day_start` moves the end of the day, for
anyone who feeds after midnight: with `day_start: "03:00"`, a feeding at
01:30 still counts for the evening before.

Several feedings can share one helper. The card then reads the helper's
history of the day. Give a feeding an `entity` of its own and it reads only
that helper.

### Tasks

```yaml
tasks:
  - id: litter
    name: Litter box
    icon: mdi:shovel
    type: ring              # slots | ring | interval
    entity: input_datetime.cats_litter
    interval_hours: 24
    warn_at: 0.4            # amber below 40 % left
    due_at: 0.15            # due below 15 % left
    due_text: Time to scoop
  - id: deep_clean
    name: Deep clean
    type: interval
    interval_days: 42
    entity: input_datetime.cats_deep_clean
    description: Replace all the litter
  - id: walk
    name: Walk
    type: slots
    entity: input_datetime.dog_walk
    slots:
      - { name: Morning, from: "07:00" }
      - { name: Evening, from: "19:00" }
```

`tasks` replaces the preset completely. A task with `id: feeding` replaces
the feeding.

Instead of setting its helper, a task can run its own `tap_action`, for
example a script or a `button.press`. Add `confirm: true` to ask before a
task is ticked off.

Ring tiles go two to a row. If their number is odd, the first interval task
fills the free cell as a tile. A last tile on its own spans the row. So no
cell stays empty.

### Food stock

```yaml
food:
  entity: input_number.cat_food
  unit: cans
  portion: 1              # or an input_number holding the portion
  low_threshold_days: 5
  refill_amount: 24
  buy_action:
    action: perform-action
    perform_action: todo.add_item
    target: { entity_id: todo.shopping_list }
    data: { item: Cat food }
```

A row under the feedings shows the stock and "lasts about 6 days", which is
the stock ÷ (portion × feedings a day).

- **Taking off:** each feeding ticked off in the card takes one portion off,
  exactly once, never below zero. This only works when the stock is an
  `input_number`.
- **Running low:** when the food won't last `low_threshold_days`, the row
  turns amber and shows **Buy more** (with a `buy_action`).
- **Refilling:** **Refilled** adds `refill_amount`, or a week's worth if
  that is not set, and can be undone. The ⋯ button, or a long press on the
  row, lets you enter the exact stock.

Without `food` there is no row.

### Devices

A smart feeder, a self-cleaning litter box or a water fountain gets a block
of its own under the tasks. Pick the device in the editor; the card takes its
entities and sorts them by what they are, so no brand needs a list of its own:

- **The row:** the device's name and its status, with up to two readings
  beside it (today's feedings or visits, unless `stats` names others). A tap
  opens the status's more-info. A camera on the device shows its picture at
  the end of the row (`show_camera: false` leaves it out).
- **Problems** that are on, such as a full drawer or a jammed dispenser, show
  as coral chips.
- **Levels in %**, food in the hopper or water in the tank, show as bars.
- **Buttons:** a feeder's manual feed, a litter box's clean cycle and the
  device's other buttons. The first is the filled one. A feeder whose portion
  is a list asks which one, unless `feed_portion` sets it.

Feeding from the card ticks off the feeding, and a clean cycle ticks off the
litter box, as if they had been tapped above. `tick_task` names another task,
or `false` for none.

```yaml
devices:
  - device: 4c1e0b7a2f9d4e1c8b3a6d5f0e2c7a91   # the editor fills this in
    feed_portion: "2"
  - device: 9a7f3c21e8b64d0fa1c2b3d4e5f60718
    exclude: [switch.litter_box_night_light]
    stats: [sensor.litter_box_visits_today, sensor.litter_box_weight]
```

`kind` (`feeder`, `litter_box`, `fountain` or `other`) is guessed from the
entities; `name` and `icon` override the device's. `entities` adds entities
the sorting missed, `exclude` leaves some out.

### Folding

`collapsible: true` gives the header a chevron. Folded, the card is the header
alone, and its mood line still says what is open. `default_collapsed`,
`collapse_memory` and `collapse_state_entity` work as on the other cards.

### Notifications

Everything is set in the card's editor, as on the other cards. The
notifications are a Home Assistant automation that the card sets up and keeps
its settings in. They are set in the editor's **Notifications** panel, by an
administrator. Each can be switched on or off:

| Notification | What it does |
| --- | --- |
| Feeding forgotten | A feeding is not done some minutes after its time (default 60) |
| Other daily tasks forgotten | The same for a walk or any other slot task (default 30) |
| Recurring tasks due | A ring reaches its due mark |
| Occasional tasks due | At a time of day: what is due or overdue, optionally a few days ahead |
| Food running low | The stock lasts fewer days than `low_threshold_days` |
| Tell when done | "Fed at 07:10 · Alex" to everyone, for the feeding only or for all tasks |
| Daily recap | At a time of day, what is still open; nothing when all is done |
| Quiet hours | No reminders in this stretch |
| "Done" button | Phone notifications get a button that ticks the task off (and takes the food off) |

A reminder on the phone replaces the previous one and disappears once the
task is done, by tap or from anywhere else. "Send a test" sends the daily
recap right away. If the card changes later (a new task, another helper), the
editor says so: saving again brings the automation up to date.

<details>
<summary>Helpers, NFC tags and options</summary>

The editor can create the missing helpers itself: one date-and-time helper
per task, and an `input_number` for the stock. In YAML they look like this:

```yaml
input_datetime:
  cats_fed:
    name: Cats fed
    has_date: true
    has_time: true
  cats_litter:
    name: Cats litter box
    has_date: true
    has_time: true
input_number:
  cat_food:
    name: Cat food
    min: 0
    max: 200
    step: 1
    mode: box
    unit_of_measurement: cans
```

**Two cats, one feeding a day, stock in cans:**

```yaml
type: custom:m3-pet-card
pet_type: cat
pets: [Minka, Felix]
feeding_entity: input_datetime.cats_fed
tasks:
  - { id: litter, name: Litter box, type: ring, entity: input_datetime.cats_litter, due_text: Time to scoop }
  - { id: water, name: Water, type: ring, entity: input_datetime.cats_water }
  - { id: deep_clean, name: Deep clean, type: interval, interval_days: 42, entity: input_datetime.cats_deep_clean }
food: { entity: input_number.cat_food, unit: cans, portion: 1, refill_amount: 24 }
```

**A dog, two feedings and three walks:**

```yaml
type: custom:m3-pet-card
pet_type: dog
name: Bello
pets: [Bello]
feedings_per_day: 2
feeding_entity: input_datetime.bello_fed
tasks:
  - id: walk
    name: Walk
    type: slots
    entity: input_datetime.bello_walk
    slots:
      - { name: Morning, from: "07:00" }
      - { name: Noon, from: "12:00" }
      - { name: Evening, from: "19:00" }
  - { id: water, name: Water, type: ring, entity: input_datetime.bello_water }
  - { id: brush, name: Brushing, type: interval, interval_days: 14, entity: input_datetime.bello_brush }
food: { entity: input_number.bello_food, unit: g, portion: 180 }
```

**Ticking off without the dashboard:** an NFC tag from the companion app on
the food tin, with an automation on its `tag_scanned` event:

```yaml
triggers:
  - trigger: tag
    tag_id: cat-food-tin
actions:
  - action: input_datetime.set_datetime
    target: { entity_id: input_datetime.cats_fed }
    data: { timestamp: "{{ now().timestamp() }}" }
  - action: input_number.decrement   # by the helper's step: one can
    target: { entity_id: input_number.cat_food }
```

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `pet_type` | string | `cat` | `cat`, `dog` or `other`: icon, title, preset and the `color: pet` colour |
| `name` | string | Cats / Dog / Pet | The title |
| `pets` | list | – | The animals' names, for "Minka and Felix are happy". "Luna & Max" in one entry counts as two |
| `icon` | string | the animal's | The header's icon |
| `color` | string | `theme` | `theme`, `pet` or any colour |
| `feedings_per_day` | number | `1` | `1`, `2` or `3` default feedings |
| `feeding_slots` | list | – | Own feedings: `name`, `from` (HH:MM), `icon`, `entity` |
| `feeding_entity` | string | – | The last feeding, for feedings without an entity of their own |
| `day_start` | string | `00:00` | When a new day begins |
| `tasks` | list | the preset | The other tasks, see above |
| `food` | object | – | The stock, see above |
| `feedings_entity` | string | – | Helper with the feedings per day |
| `notify_automation_id` | string | written by the editor | The automation the notifications live in |
| `devices` | list | – | Feeders, litter boxes, fountains, see above |
| `collapsible` | boolean | `false` | A chevron in the header that folds the card |
| `expand_mode` | string | `inline` | With `collapsible`: `sheet` keeps the card folded and the chevron opens it in the bottom sheet, so no other card moves |
| `default_collapsed` | boolean | `false` | Start folded |
| `scroll_on_expand`, `scroll_duration` | boolean, number | `false`, `240` | Scroll the card into view when it unfolds, clear of a docked navbar; how long that takes, in ms |
| `detail_mode` | string | `sheet` | `more_info` opens Home Assistant's dialog instead of the M3 detail sheet |
| `show_header` | boolean | `true` | The header |
| `glass_background` | boolean | `true` | Frosted glass |
| `animation` | string | `auto` | Motion. `auto` follows the system's reduce-motion setting; `off` stops every transition and animation in the card. `auto`, `on` or `off` |
| `radius` | number | `28` | The card's corner radius |

</details>
