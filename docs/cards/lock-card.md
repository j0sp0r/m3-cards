---
title: M3 Lock Card
type: m3-lock-card
category: presence
display: Lock
summary: Door locks, one or several — state in the theme's colours, lock, unlock and open, a keypad for a code
table_order: 8
section_order: 62
---

Door locks on their own, without a camera or a doorbell around them: a front
door, a security door with its own keypad, the garden gate. Each lock says its
state in the theme's colours — green while locked, the warning colour while
unlocked or open, the error colour when it is jammed — and gets a connected
group of buttons: lock, unlock and, when the lock can pull the latch, open.
The button for the current state is a full pill; a lock on its way somewhere
pulses and holds its buttons until it gets there.

A lock with a code asks for it on the [alarm card](#m3-alarm-card)'s keypad.
Opening asks for a second tap ("Really open?") unless that is switched off, so
a stray tap does not open the door.

<img src="../images/lock-card.png" alt="Lock Card: one lock, and three in one card with one jammed" width="440">

<details>
<summary>Configuration, examples & options</summary>

### One lock

```yaml
type: custom:m3-lock-card
entity: lock.front_door
battery: sensor.front_door_battery
```

The header is the lock: its name, its state and since when, and the battery
as a chip. A tap on it opens the lock's details.

### Several locks

```yaml
type: custom:m3-lock-card
name: Doors
entities:
  - lock.front_door
  - entity: lock.security_door
    name: Security door
    battery: sensor.security_door_battery
  - entity: lock.garden_gate
    icon: mdi:gate
```

The header sums them up — "All locked", or which ones are not — and each lock
gets a row with its own buttons. A tap on a lock's icon opens its details.

### Codes

Home Assistant gives a lock's code format as a pattern (`code_format`, for
example `^\d{4,6}$`). A lock that has one asks for the code before every
action: digits only get the keypad, anything else a text field. A code that
does not fit the pattern is turned away before it is sent; one the lock
rejects clears the field and shakes it. The code lives only in the card while
it is typed — it is not stored or logged.

### What it shows

| State | Colour | Buttons |
| --- | --- | --- |
| Locked | Green, or `accent_color` | "Lock" a full pill |
| Unlocked | Warning colour | "Unlock" a full pill |
| Open | Warning colour | "Open" a full pill |
| Locking, unlocking, opening | Warning colour, the icon pulsing | The target in the warning colour, all held |
| Jammed | Error colour, a "Jammed" pill | All three, in the error colour, to try again |
| Unavailable | Neutral | Disabled |

### Options

| Option | Default | Description |
| --- | --- | --- |
| `entity` | — | One lock |
| `entities` | — | Several locks: an entity id, or `{entity, name, icon, battery}` |
| `name` | friendly name / "Locks" | The card's title |
| `icon` | follows the state | The header's icon |
| `battery` | — | With one lock: a battery sensor, shown as a chip (low below 20 %) |
| `show_open` | `true` | The "Open" button, for locks that support it |
| `confirm_open` | `true` | A second tap before opening |
| `confirm_unlock` | `false` | A second tap before unlocking |
| `state_labels` | `false` | The active button names the state ("Locked", "Unlocked", "Opened") instead of the action ("Lock"); the other one keeps its action |
| `shape_by_state` | `false` | The card's corners square off while everything is locked |
| `accent_color` | green | The locked colour |
| `text_color`, `secondary_text_color`, `card_background` | theme | Colours |
| `glass_background` | `true` | The suite's glass surface |
| `radius`, `corners` | card | Corner radius, all or each |
| `animation` | `auto` | `auto` follows the system's reduced-motion setting |

</details>
