---
title: M3 Pet Card
type: m3-pet-card
category: household
display: Pet
summary: Looking after a cat, a dog or any pet — today's feedings, daily chores as rings, occasional ones as bars, the food stock, and notifications set up in the card
table_order: 22
section_order: 67
---

Who fed the cats this morning, is the litter box due, when was the last deep
clean? One card per animal answers all of it at a glance.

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

The animal also sets the icon, the default title and the colour: lilac for a
cat, warm orange for a dog, teal for anything else. `color: theme` uses the
theme's accent instead. The whole card follows that one colour (surface,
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

### Quick settings and notifications

The sliders button in the header opens a panel inside the card. It is not a
popup. It has two parts:

- **Quick settings** (`show_quick_settings: true`) change values that live
  in helpers:
  - feedings per day (`feedings_entity`, an `input_select` or `input_number`)
  - the portion (`food.portion` as an `input_number`)
  - the unit (`food.unit_entity`)

  Without such helpers this part stays away. The card config itself can only
  be changed in the editor.
- **Notifications** (for administrators) are a Home Assistant automation that
  the card sets up and keeps its settings in. Change them in the card or in
  the editor. Each can be switched on or off:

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
panel says so: saving again brings the automation up to date.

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
| `pet_type` | string | `cat` | `cat`, `dog` or `other`: icon, colour, title and preset |
| `name` | string | Cats / Dog / Pet | The title |
| `pets` | list | – | The animals' names, for "Minka and Felix are happy" |
| `icon` | string | the animal's | The header's icon |
| `color` | string | `pet` | `pet`, `theme` or any colour |
| `feedings_per_day` | number | `1` | `1`, `2` or `3` default feedings |
| `feeding_slots` | list | – | Own feedings: `name`, `from` (HH:MM), `icon`, `entity` |
| `feeding_entity` | string | – | The last feeding, for feedings without an entity of their own |
| `day_start` | string | `00:00` | When a new day begins |
| `tasks` | list | the preset | The other tasks, see above |
| `food` | object | – | The stock, see above |
| `show_quick_settings` | boolean | `false` | Quick settings in the header's panel |
| `feedings_entity` | string | – | Helper with the feedings per day, for the quick settings |
| `show_notify_settings` | boolean | `true` | Notifications in the header's panel (administrators only) |
| `notify_automation_id` | string | written by the editor | The automation the notifications live in |
| `show_hint` | boolean | `false` | "Tap to tick off" at the foot |
| `show_header` | boolean | `true` | The header |
| `glass_background` | boolean | `true` | Frosted glass |
| `radius` | number | `28` | The card's corner radius |

</details>
