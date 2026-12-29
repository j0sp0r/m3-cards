# M3 Cards

![M3 Cards: Material 3 Expressive cards for Home Assistant](docs/images/hero.png)

> **Stable: 2.20** is what the Marketplace installs. **3.0 is in beta:** pick
> 3.0.0-beta.3 under ⋮ → *Install another version* to try it. Found a bug or
> missing something? [Open an issue](https://github.com/j0sp0r/m3-cards/issues).

Native Lovelace cards for Home Assistant in the style of Material 3 Expressive —
built with TypeScript + [Lit](https://lit.dev), **without** any dependency on
`button-card`, `card-mod`, `mod-card`, or `stack-in-card`. **80 cards**, one
design language, installed in one go from Home Assistant's Marketplace.

**Languages:** English · Deutsch · Français · Nederlands · Polski · Português ·
Українська · 简体中文 · [add your own](#your-own-translations)

**Try it live:** [every card on a made-up home](https://j0sp0r.github.io/m3-cards/), with
simulated values, scenarios and a phone view, in the browser. Nothing to install,
nothing connected, and every card's YAML a click away.

**Build your own with an AI assistant:** let Claude, Codex or another assistant
put together a first M3 dashboard from what your Home Assistant already has.
It is created as an *extra* dashboard: your existing ones stay untouched, and
if you don't like it, you delete it again.

<details>
<summary><b>The prompt</b> — copy it into your assistant</summary>

```text
Build me a new Home Assistant dashboard with the M3 Cards
(https://github.com/j0sp0r/m3-cards), from the devices and entities I already have.

Rules — these come first:
- Create ONE new dashboard (title "M3 Cards", URL path "m3-cards"). Never edit,
  overwrite or delete an existing dashboard, automation, script, entity, device,
  area or any other setting.
- Only read my setup. Do not switch, turn on or call any service on my devices.
- Use only entity ids that exist in my setup. Never invent one; leave a card out
  if nothing fits it.
- Use only card types and options from the card docs. Every card has one file,
  for example custom:m3-room-card is
  https://raw.githubusercontent.com/j0sp0r/m3-cards/main/docs/cards/room-card.md
  (the type without "m3-"). Read only the files of the cards you use; the README
  holds all of them and is too long to read whole.
- Show me the plan (views, the cards on each, and any question you have) and
  wait for my OK before you write anything. If you cannot create the dashboard yourself, give me the
  complete YAML for "Raw configuration editor" instead.

What I have:
- If you can reach my Home Assistant (for example through its MCP server or the
  API), read my areas, devices and entities from there.
- Otherwise I paste a list below: one section per area, one line per kind of
  entity, each entity as "id (name)". "area:" is the id m3-room-card needs.

How to build it:
1. Check that M3 Cards is installed as a dashboard resource. If you can't check,
   say how to install it from the Marketplace in one line.
2. Use the sections layout. Views, each only if I have something for it:
   - Home: m3-clock-card, m3-weather-card, m3-presence-card,
     m3-lights-overview-card, and an m3-chip-buttons-card with a few lights,
     plugs or scenes you pick (name them in the plan so I can swap them).
   - Rooms: one m3-room-card per area (`area:` with the area id); it finds the
     area's devices by itself.
   - Climate: m3-climate-card per thermostat (if one shows up twice, for
     example as a Better Thermostat and as the device, take the one I'd set),
     m3-multi-graph-card for room temperatures.
   - Energy: m3-energy-flow-card and m3-energy-usage-card. They read the energy
     dashboard, so only if it is set up; ask me in the plan if you can't tell.
   - Household: m3-appliance-card for washer, dryer, dishwasher; m3-vacuum-card.
   - Security: m3-alarm-card, m3-lock-card, m3-openings-card, m3-leak-card, m3-battery-card,
     m3-availability-card, m3-updates-card.
3. Prefer the cards that find things on their own (room, lights overview,
   battery, leak, availability, updates) over long hand-made entity lists.
4. Give each section an m3-heading-card as its title. End every view with the
   same custom:m3-nav-card (style: floating) that links all views; its paths
   are /m3-cards/<view path>.
5. Labels in the language of my Home Assistant (the names in my list show it).

When you are done, tell me how to remove the dashboard again if I don't like it.

My areas and entities (if pasted):
```

No assistant with access to your Home Assistant? Paste this into **Developer
tools → Template** and copy the result under the prompt. It lists your areas
and the entities that suit a card, and only counts what the cards find on their
own (batteries, leak sensors, updates). It reads and changes nothing else. The
list holds your room and device names, so only share it with an assistant you
trust with them.

```jinja
{%- set groups = [
  ['light','light',none], ['switch','switch',none], ['fan','fan',none],
  ['climate','climate',none], ['humidifier','humidifier',none], ['cover','cover',none],
  ['valve','valve',none], ['lock','lock',none], ['media','media_player',none],
  ['remote','remote',none], ['vacuum','vacuum',none], ['camera','camera',none],
  ['alarm','alarm_control_panel',none], ['weather','weather',none], ['person','person',none],
  ['todo','todo',none], ['calendar','calendar',none],
  ['temperature','sensor',['temperature']], ['humidity','sensor',['humidity']],
  ['air','sensor',['carbon_dioxide','pm25']], ['power','sensor',['power']],
  ['appliance','sensor',['enum','duration']], ['running','binary_sensor',['running']],
  ['opening','binary_sensor',['door','window','opening','garage_door']],
  ['presence','binary_sensor',['motion','occupancy','presence']]
] -%}
{%- macro list(ids, inside) -%}
{%- for g in groups -%}
{%- set found = states[g[1]] | rejectattr('state', 'in', ['unavailable', 'unknown']) -%}
{%- set found = found | selectattr('entity_id', 'in', ids) if inside else found | rejectattr('entity_id', 'in', ids) -%}
{%- set found = (found | selectattr('attributes.device_class', 'in', g[2]) if g[2] else found) | list -%}
{%- if found %}
{{ g[0] }}: {% for s in found %}{{ s.entity_id }} ({{ s.name }}){{ ', ' if not loop.last }}{% endfor %}
{%- endif -%}
{%- endfor -%}
{%- endmacro -%}
{%- set ns = namespace(inside=[]) -%}
{%- for area in areas() %}
{%- set ids = area_entities(area) %}
{%- set ns.inside = ns.inside + ids %}
## {{ area_name(area) }} · area: {{ area }}
{{- list(ids, true) }}
{% endfor %}
## Without an area
{{- list(ns.inside, false) }}

## Found by the cards themselves
battery: {{ states.sensor | selectattr('attributes.device_class', 'eq', 'battery') | list | count }} · water/smoke: {{ states.binary_sensor | selectattr('attributes.device_class', 'in', ['moisture', 'smoke']) | list | count }} · connectivity: {{ states.binary_sensor | selectattr('attributes.device_class', 'eq', 'connectivity') | list | count }} · updates: {{ states.update | list | count }}
```

</details>

<p align="center">
  <a href="https://github.com/j0sp0r/m3-cards/releases/tag/v3.0.0-beta.3"><img src="docs/images/release-3.0-beta3.jpg" alt="What's new in 3.0 beta 3: nine new cards for active devices, an inbox, schedules, irrigation, a robot mower, fans, air quality, scenes and weather warnings" width="880"></a>
</p>

<p align="center"><sub>
  3.0 is a beta: the Marketplace installs 2.20 until you pick 3.0.0-beta.3 under ⋮ → <i>Install another version</i>.<br>
  Earlier: <a href="https://github.com/j0sp0r/m3-cards/releases/tag/v2.20.0">2.20</a> ·
  <a href="https://github.com/j0sp0r/m3-cards/releases/tag/v2.11.0">2.11</a> ·
  <a href="https://github.com/j0sp0r/m3-cards/releases/tag/v2.10.0">2.10</a> ·
  <a href="https://github.com/j0sp0r/m3-cards/releases/tag/v2.9.0">2.9</a> ·
  <a href="https://github.com/j0sp0r/m3-cards/releases/tag/v2.8.0">2.8</a> ·
  <a href="https://github.com/j0sp0r/m3-cards/releases/tag/v2.7.0">2.7</a> ·
  2.6 as a video: <a href="https://github.com/j0sp0r/m3-cards/releases/download/v2.6.0/m3-cards-2.6.mp4">landscape</a> ·
  <a href="https://github.com/j0sp0r/m3-cards/releases/download/v2.6.0/m3-cards-2.6-phone.mp4">phone</a>
</sub></p>

## The cards

New here? Start with the category that matches what you want to show — every
card links to its own page with the full documentation.

### 🔌 Energy & power

| Card | Type | What it does |
| --- | --- | --- |
| [Energy](cards/energy-card.md) | `m3-energy-card` | Bar chart per day/hour/month, or a solar day timeline with forecast |
| [Cost](cards/cost-card.md) | `m3-cost-card` | Cost breakdown with projection, comparison chip and daily bars |
| [Gauge](cards/gauge-card.md) | `m3-gauge-card` | Semicircular gauge for the ratio of two quantities |
| [Energy Flow](cards/energy-flow-card.md) | `m3-energy-flow-card` | Node diagram of today's solar/grid/home flows |
| [Power Summary](cards/power-summary-card.md) | `m3-power-summary-card` | Grid balance, consumption, generation and self-sufficiency |
| [Power List](cards/power-list-card.md) | `m3-power-list-card` | Sorted list of power sensors with threshold filter and share bar |
| [Top Consumers](cards/top-consumers-card.md) | `m3-top-consumers-card` | Ranking of the largest consumers, by kWh or cost |
| [Counter](cards/counter-card.md) | `m3-counter-card` | A meter reading as a rolling digit display |
| [Solar Battery](cards/solar-battery-card.md) | `m3-solar-battery-card` | A balcony solar battery with its own inverter: charge, forecast, solar → battery → house and the solar inputs |
| [Tariff](cards/tariff-card.md) | `m3-tariff-card` | Use and cost over two or more tariffs (peak / off-peak), with the active one |
| [Energy usage](cards/energy-usage-card.md) | `m3-energy-usage-card` | The energy dashboard's use per day, week or month — date selection, stacked bars, sources with costs |
| [Dynamic tariff](cards/dynamic-tariff-card.md) | `m3-dynamic-tariff-card` | Hourly electricity prices as a chart, the current level and the cheapest window |

### 🌡️ Climate & weather

| Card | Type | What it does |
| --- | --- | --- |
| [Climate](cards/climate-card.md) | `m3-climate-card` | Full control for a `climate` entity (AC / thermostat) |
| [Climate Mini](cards/climate-card-mini.md) | `m3-climate-card-mini` | Compact climate variant for narrow layouts |
| [Climate Overview](cards/climate-overview-card.md) | `m3-climate-overview-card` | Room-by-room temperature/humidity, grouped by area |
| [Weather](cards/weather-card.md) | `m3-weather-card` | Temperature curve, precipitation bars, sun markers |
| [Fan](cards/fan-card.md) | `m3-fan-card` | A fan or an air purifier — the turning rotor is the slider's handle, with presets, oscillation, direction, fine dust and filter |
| [Multi Graph](cards/multi-graph-card.md) | `m3-multi-graph-card` | Several sensors of one kind as one graph — temperature, humidity, CO₂, power … — one in focus, the rest faint behind it, with a timeline you can scrub |
| [Weather warnings](cards/weather-alert-card.md) | `m3-weather-alert-card` | Official weather warnings from Deutscher Wetterdienst, MeteoAlarm, MeteoSwiss and Alertswiss — what, how severe, for how long and what to do; gone while there is none, and says so when its source does not answer, as one large warning, a list or a time line |
| [Heating](cards/heating-card.md) | `m3-heating-card` | Every thermostat as a tile that fills to its target; hold and drag up or down to change it |
| [Air Quality](cards/air-quality-card.md) | `m3-air-quality-card` | The air of every room and what to do about it — air now, only briefly or keep the window shut; says whether an open window helps, never folds a carbon monoxide warning away, and shows each value with its past, as rooms, a list or a day |

### 💡 Light, media & control

| Card | Type | What it does |
| --- | --- | --- |
| [Light](cards/light-card.md) | `m3-light-card` | Light control with a wavy brightness slider, color temp and color wheel |
| [Media](cards/media-card.md) | `m3-media-card` | Media player with artwork colors, wave sliders and a library browser |
| [Button](cards/button-card.md) | `m3-button-card` | Generic button/entity card for any domain |
| [Cover](cards/cover-card.md) | `m3-cover-card` | Blinds/shutters that adapt to the device's capabilities, plus a group mode |
| [Cover Mini](cards/cover-card-mini.md) | `m3-cover-card-mini` | Compact horizontal controls and a position slider beside the cover preview |
| [Lights Overview](cards/lights-overview-card.md) | `m3-lights-overview-card` | Every light grouped by area, with separate display and toggle filters |
| [Chip Buttons](cards/chip-buttons-card.md) | `m3-chip-buttons-card` | A row of compact entity pills, each with its own actions |
| [Scenes](cards/scene-card.md) | `m3-scene-card` | The scenes of every room as shapes in the colors of their lamps; says which was started last and whether a lamp has changed since, names lamps that do not answer, and puts the light back with one tap, as shapes, tiles or one large scene |

### 🚪 Presence & safety

| Card | Type | What it does |
| --- | --- | --- |
| [Presence](cards/presence-card.md) | `m3-presence-card` | Who's home — avatar grid for `person`/`device_tracker` |
| [Occupancy](cards/occupancy-card.md) | `m3-occupancy-card` | Room-by-room presence with an activity timeline |
| [Leak](cards/leak-card.md) | `m3-leak-card` | Water-sensor overview with a quiet OK state and a loud alarm + shut-off |
| [Check-in](cards/checkin-card.md) | `m3-checkin-card` | Checked in or out — one element that shows the state and switches it |
| [Openings](cards/openings-card.md) | `m3-openings-card` | Windows and doors — what is open, for how long, and a warning when it is cold outside |
| [Alarm](cards/alarm-card.md) | `m3-alarm-card` | An alarm panel with mode buttons, keypad and entry-delay countdown, in the theme's own colours |
| [Camera](cards/camera-card.md) | `m3-camera-card` | Cameras and doorbells, any vendor — a still at rest, live on demand, a ring that takes the card over |
| [Doorbell](cards/doorbell-card.md) | `m3-doorbell-card` | Doorbells and intercoms without video — a ring that takes the card over, a slider that opens the door |
| [Lock](cards/lock-card.md) | `m3-lock-card` | Door locks, one or several — state in the theme's colours, lock, unlock and open, a keypad for a code |

### 🧺 Household & planning

| Card | Type | What it does |
| --- | --- | --- |
| [Progress](cards/progress-card.md) | `m3-progress-card` | Appliance progress with a Material 3 wavy indicator |
| [Supply](cards/supply-card.md) | `m3-supply-card` | Consumables: amount left, range estimate, one-tap refill |
| [Todo](cards/todo-card.md) | `m3-todo-card` | Shopping and task lists with quick-add chips |
| [Waste](cards/waste-card.md) | `m3-waste-card` | Bin-collection schedule with a two-week timeline and reminder mode |
| [Time](cards/time-card.md) | `m3-time-card` | Time picker for an `input_datetime` helper |
| [Clock](cards/clock-card.md) | `m3-clock-card` | A clock in five styles, from rounded tiles to an organic analogue dial |
| [Status](cards/status-card.md) | `m3-status-card` | Big numbers, text and yes/no states, with a rule list behind them |
| [Heading](cards/heading-card.md) | `m3-heading-card` | Section headings between the cards: simple, with status, a divider, or collapsible |
| [Badge](cards/badge.md) | `m3-badge` | Not a card but a badge: an entity as a frosted M3 pill in a view's badge row |
| [Nav](cards/nav-card.md) | `m3-nav-card` | A navigation bar for the dashboard, in five variants, with a pull-up drawer |
| [Search](cards/search-card.md) | `m3-search-card` | A Material 3 search bar that opens Home Assistant's own search and Assist |
| [Group](cards/group-card.md) | `m3-group-card` | Several cards on one shared surface, so they read as a single block |
| [Popup](cards/popup-card.md) | `m3-popup-card` | Other cards in a bottom sheet, opened by a URL hash — in place of a Bubble Card pop-up |
| [Room](cards/room-card.md) | `m3-room-card` | One card per area: every device type it finds, climate readings and presence |
| [Humidifier Mini](cards/humidifier-card-mini.md) | `m3-humidifier-card-mini` | The mini climate card's tile for a humidifier or dehumidifier |
| [Humidifier](cards/humidifier-card.md) | `m3-humidifier-card` | Target humidity, mode, fan speed and extras — and it need not be a humidifier entity |
| [Appliance](cards/appliance-card.md) | `m3-appliance-card` | Any appliance: status, progress, sliders, programme pills, action buttons and chips |
| [Calendar](cards/calendar-card.md) | `m3-calendar-card` | Agenda and month grid for any number of calendars |
| [Vacuum](cards/vacuum-card.md) | `m3-vacuum-card` | A robot vacuum: state, battery, start/pause and suction, with every companion entity found on the device |
| [Vacuum maintenance](cards/vacuum-maintenance-card.md) | `m3-vacuum-maintenance-card` | What is wearing out on a robot vacuum, what its dock can be told to do, and what it has done so far |
| [3D printer](cards/printer-card.md) | `m3-printer-card` | A 3D printer as one card instead of sixteen tiles — state, job and controls, with the layout following what the machine is doing |
| [Remote](cards/remote-card.md) | `m3-remote-card` | A remote control for a TV or streaming box — a directional ring instead of a 3×3 grid, with per-brand key profiles |
| [Vehicle](cards/vehicle-card.md) | `m3-vehicle-card` | One car — charge or tank, range, lock, location, alerts and actions — for any integration, electric, combustion or hybrid |
| [Timer](cards/timer-card.md) | `m3-timer-card` | The timers of a timer list, such as a voice assistant's, with the time left, a wavy progress line, pause, +1 min and cancel |
| [Active](cards/active-card.md) | `m3-active-card` | The lamps, sockets and players that are on right now, one tap switches it off — and no card while nothing is on |
| [Departures](cards/departures-card.md) | `m3-departures-card` | Live public-transport departures from any transit integration, with line colours, delays, platforms and when to leave |
| [Pet](cards/pet-card.md) | `m3-pet-card` | Looking after a cat, a dog or any pet — today's feedings, daily chores as rings, occasional ones as bars, the food stock, and notifications set up in the editor |
| [Plants](cards/plant-card.md) | `m3-plant-card` | Soil moisture of every plant, the thirstiest on top, with how long each has been dry |
| [Inbox](cards/inbox-card.md) | `m3-inbox-card` | Home Assistant's notifications and your own notices in one list — the most urgent first, swiped away with an undo, and no card when there is nothing |
| [Schedule](cards/schedule-card.md) | `m3-schedule-card` | A schedule helper for the week — days with the same times in one row, times to drag, step or type, saved by themselves with an undo, or as seven lanes or a 24-hour ring |
| [Irrigation](cards/irrigation-card.md) | `m3-irrigation-card` | The zones of a garden, started one after another or at once — closed on time by automations its editor writes, with a plan, a rain pause and a warning when a valve does not close, as tiles, a list or one line |
| [Mower](cards/mower-card.md) | `m3-mower-card` | A robot mower — where it is, how far it got and when it starts next; starting asks first, pausing is one tap, errors are loud, and "do not mow" holds for days or the winter, as a lawn, one large figure or today and tomorrow |

### 🛠️ System & maintenance

| Card | Type | What it does |
| --- | --- | --- |
| [Battery](cards/battery-card.md) | `m3-battery-card` | Battery levels across all `device_class: battery` sensors |
| [Updates](cards/updates-card.md) | `m3-updates-card` | Every available update (core, OS, add-ons, Marketplace, firmware) |
| [NAS](cards/nas-card.md) | `m3-nas-card` | NAS volumes, CPU, RAM, network via Glances or Synology DSM + Syncthing |
| [System](cards/nas-card.md) | `m3-system-card` | The same, fed by the System Monitor integration |
| [Router](cards/router-card.md) | `m3-router-card` | An LTE/5G router's connection, signal quality, throughput and monthly data — graded, not just printed |
| [Router diagnostics](cards/router-diagnostics-card.md) | `m3-router-diagnostics-card` | Modem temperatures, throttling, cell and band detail, reachability checks and a restart button that asks first |
| [Detail](cards/detail-card.md) | `m3-detail-card` | One entity large: its history as a smoothed curve or a timeline, its device's other entities — and the sheet that can replace more-info |
| [Availability](cards/availability-card.md) | `m3-availability-card` | Unreachable devices, one row per device, with mute and undo |
| [History](cards/history-card.md) | `m3-history-card` | Several entities' states as timelines below each other — doors, switches, a washing machine — read together at any moment |
| [Network](cards/network-card.md) | `m3-network-card` | The router and the devices on the network, with new devices and problems |

### 🐠 Special

| Card | Type | What it does |
| --- | --- | --- |
| [Aquarium](cards/aquarium-card.md) | `m3-aquarium-card` | Water against its target, the lighting day, equipment and care tasks — one accent, every fact once |

*All cards at a glance:*

![Overview](docs/images/cards-overview.png)

<sub>Taken on a real Home Assistant instance. The washing machine, floor lamp,
speaker, air conditioner and the updates show simulated states so the active
renderings (wave indicator, version jump, running installation) are visible in
the image — everything else is live data.</sub>

## Features

- Frosted glass card look (can be turned off for solid themes), shared
  design language across all cards
- Mode pills with shape-morph animation (round → rounded rectangle)
- Temperature stepper with step size/limits taken from the entity
- Optional external temperature/humidity sensors, window and battery chips
- Preset support (tap to cycle, as its own row or as a pill in the mode
  row)
- Configurable card height + full height matching in
  `horizontal-stack`/grid layouts for tiles of exactly equal height
- Full graphical editor (no YAML required) — modeled after the native tile
  card editor, with a unified appearance panel (corner-radius presets,
  per-corner overrides) across every card
- `unavailable` handling without crashing: values shown as "–", controls
  dimmed
- Localized in German, English, French, Dutch (Belgium), Polish, Ukrainian, European Portuguese and Simplified Chinese (follows `hass.locale.language`).
  Add other languages or override wording with [your own translations](#your-own-translations).
- Accessible: every interactive element is keyboard-reachable
  (Tab/Enter/Space) with a visible focus ring and `aria-label`
- Respects `prefers-reduced-motion` throughout, additionally overridable
  per card via `animation: auto | on | off`
- A short vibration in the companion app when a control on a card is tapped,
  as Home Assistant's own toggles do; `haptics: false` turns it off per card,
  and Home Assistant's "Vibrate" profile setting turns it off for the device
- Old configs (e.g. `animations: true/false`) are migrated to the current
  schema automatically on load — no manual dashboard edits needed
- [Jinja2 templates](#templates) in every card's own string fields, live over
  the websocket — no template-sensor helper per card

## Installation

### Marketplace (recommended)

[![Open this repository in the Marketplace.](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=j0sp0r&repository=m3-cards&category=plugin)

The Marketplace is what HACS became in Home Assistant 2026.11. It is built in
and lists M3 Cards, so there is nothing to add first:

1. Open *Settings → Marketplace*
2. Search for **M3 Cards**
3. Open it and press *Install*
4. Reload the browser

The button above does the same thing without the search. If you had installed
M3 Cards through HACS, it came along with the update.

**Trying a pre-release:** on the page of M3 Cards, menu (⋮) → *Install another
version*, and pick it from the list.

From Home Assistant 2026.12 the Marketplace installs the cards as several files
(`m3-cards.zip` of the release) instead of one, and a dashboard loads less than
half as much: the visual editors come when you open one, and only your own
language is fetched. There is nothing to set up. Every other way installs the
single file, which holds everything and works the same.

### HACS (Home Assistant 2026.10 and earlier)

M3 Cards is in the default store: open HACS, search for **M3 Cards**, press
*Download* and reload the browser. A pre-release is under *Redownload → Need a
different version?*.

### Manual

1. Download the latest `m3-cards.js` from the
   [Releases](../../releases)
2. Copy it to `config/www/m3-cards.js`
3. Add the resource in Home Assistant:
   *Settings → Dashboards → Resources → Add resource*
   - URL: `/local/m3-cards.js`
   - Type: JavaScript module

## Templates

Every card accepts Jinja2 in **its own string fields** — name, icon, colour,
unit, whatever that card reads out of its config. A field is treated as a
template as soon as it contains `{{` or `{%`; everything else is left alone.

```yaml
type: custom:m3-button-card
entity: light.kitchen
name: "{{ states('sensor.kitchen_temperature') | round(1) }} °C"
icon: >-
  {{ 'mdi:lightbulb-on' if is_state('light.kitchen', 'on') else 'mdi:lightbulb' }}
```

Before, a field could only be a fixed string or one entity's raw state. A
composed label meant a template-sensor helper in `configuration.yaml` for every
card that wanted one — and an icon that depends on an entity had no way to be
expressed at all:

```yaml
# configuration.yaml — one of these per card, no longer needed
template:
  - sensor:
      - name: Kitchen label
        state: "{{ states('sensor.kitchen_temperature') | round(1) }} °C"
```

The card's own `entity` is available to its templates as the variable
`entity`, so the id is written once:

```yaml
type: custom:m3-vacuum-card
entity: vacuum.swazzle
name: "{{ device_name(entity) }} {{ floor_name(entity) }}"
```

Values are **pushed**, not polled: the card subscribes to the template over
Home Assistant's websocket, and Home Assistant re-renders it whenever anything
the template reads changes. One subscription per distinct template — two fields
sharing the same string share one — and they are all closed when the card
leaves the page.

A card that uses no templates behaves exactly as it always has and pays nothing
for the feature: nothing is walked, subscribed or copied.

### Nested cards are left alone

Card configs can contain other cards: `cards:` on the group and room cards, the
content of a popup action, a mushroom card dropped into a slot. **Templates
inside those are not rendered here** — they are passed through untouched to the
card they belong to.

```yaml
type: custom:m3-room-card
area: kitchen
name: "{{ states('sensor.kitchen_temperature') | round(1) }} °C"   # rendered here
cards:
  - type: custom:mushroom-template-card
    primary: "{{ states('sensor.kitchen_humidity') }} %"           # left for mushroom
```

The reason is that the inner card renders its own templates, and it renders
them *live*. Resolving `primary` above would hand mushroom the one string it
happened to say at the moment the room card was configured — the field would
freeze at that value and never follow the sensor again. The rule is mechanical:
the walk stops at any nested object that carries its own `type`, which is what
a card config looks like whatever card it is for.

The nav card is the exception in the other direction: its entries had templates
before this existed, with `hidden` / `disabled` read as booleans, and they work
as documented under [M3 Nav Card](#m3-nav-card).

## Icons without a background

Every card draws its icons on a small tinted surface. A theme can take those
away for the whole dashboard — icons straight on the card, as the current
Google Home app draws them:

```yaml
# in your theme
m3-icon-background: none
```

Unset, nothing changes. Where a surface was filled solid with dark ink on it
(an active room tile, a button card with `icon_fill: solid`), the icon takes
its colour instead, so it still reads on the card. Buttons that are controls
rather than icons, such as a power button, keep their surface.

## The shape of the icons

`icon_shape` gives the icon at the top left of a card one of Material 3
Expressive's shapes. It works on every card that has such an icon, folded or
open, and the editor shows the shapes to pick from under **Appearance**:

```yaml
type: custom:m3-battery-card
icon_shape: cookie_7
```

`square` (rounded), `circle`, `arch`, `slanted`, `pentagon`, `gem`, `cookie_4`,
`cookie_6`, `cookie_7`, `cookie_9`, `cookie_12`, `clover`, `flower`, `burst`.
Left out, a card keeps its own shape, a rounded square on most of them.

For the whole dashboard, set it in your theme. A card's own `icon_shape` wins:

```yaml
# in your theme
m3-icon-shape: cookie_7
```

With `shape_by_state` the icon stays a circle while the device is off and takes
the chosen shape while it is on.

## Text size

`font_scale` makes the text of a card larger or smaller, from `0.85` to `1.3`.
In the editor it is the **Text size** slider under **Appearance**:

```yaml
type: custom:m3-battery-card
font_scale: 1.15
```

For the whole dashboard, a wall tablet say, set it in your theme. A card's own
`font_scale` wins:

```yaml
# in your theme
m3-font-scale: 1.15
```

Icons and buttons keep their size, large figures grow half as much as the rest,
and no text gets smaller than 11 px. Longer names are cut off sooner the larger
the text is. On the calendar card `font_scale` sizes the events alone, from
`0.75` to `2`.

## Long names

A name too long for its place ends in "…". With `long_names` it slides through
instead, as the title in the nav card's music bar does:

```yaml
type: custom:m3-room-card
area: living_room
long_names: once
```

| Value | |
| --- | --- |
| `cut` | Ends in "…" (default) |
| `once` | Slides through once when the card comes on screen |
| `slide` | Keeps sliding, with pauses |

In the editor it is **Long names** under **Appearance**. For the whole
dashboard, set `m3-long-names: once` in your theme; a card's own setting wins,
and cards inside a group or room follow the outer one. Names and the lines under
them slide, readings never do. With `animation: off`, or when the device asks
for reduced motion, names are cut off as before.

## Slow wall tablets

The blur behind the glass cards is the most work a weak graphics chip has with
them. A theme turns it off for every card at once:

```yaml
# in your theme
m3-group-backdrop-filter: none
```

The cards stay slightly see-through. For a solid background, set
`glass_background: false` on the card.

## Your own translations

The cards ship in German, English, French, Dutch (Belgian Dutch, used for every Dutch
setting), Polish, Ukrainian, European Portuguese (also read by Brazilian Portuguese) and Simplified Chinese
(`zh`, `zh-Hans`, `zh-CN`; Traditional Chinese tags such as `zh-TW` read the
same table). English is the fallback for other languages.
To change that, give the cards your own strings from a small file of your
own — any language, as many or as few strings as you like. Whatever the file
leaves out falls back to the built-in language, then to English.

1. Create `config/www/m3-cards-nl.js` (any name works):

   ```js
   // Only the keys listed here change; everything else stays as shipped.
   window.m3CardsTranslations = {
     ...window.m3CardsTranslations,
     nl: {
       energy_weekday_today: "Vandaag",
       energy_subtitle_days: "Afgelopen {days} dagen",
       multigraph_summary_mean: "Gemiddeld",
       openings_all_closed: "Alles dicht",
     },
   };
   window.dispatchEvent(new Event("m3-cards-translations-loaded"));
   ```

2. Add it as a resource next to `m3-cards.js`:
   *Settings → Dashboards → Resources → Add resource*
   - URL: `/local/m3-cards-nl.js`
   - Type: JavaScript module

The language is the one in your Home Assistant profile. A map is looked up by
the full tag first and then by its base language, so `nl` covers `nl-BE`
too, and an `nl-BE` map can override just the words that differ. A `de` or
`en` map works the same way, for when you only want to reword a few of the
built-in strings.

**Finding the keys.** [`docs/translations/template.js`](docs/translations/template.js)
is a ready file with every string the cards show, in English: save a copy,
change its `xx` to your language and translate as much as you like. It is
regenerated with each release. The strings themselves live in
[`src/translations/en.ts`](src/translations/en.ts), which is the complete list.
A finished translation is welcome as an issue attachment or a pull request,
to be built into the cards.
Keys starting with `editor_` belong to the visual editor. Keep placeholders
such as `{days}` or `{n}` exactly as they are — the card fills them in.

The last line of the file lets cards that were already on screen pick up the
new strings straight away: resources load in parallel, so the cards may draw
before your file has run. Leave it out and those cards switch on their next
update instead. Browsers cache resources hard; after editing the file, add
`?v=2` (and so on) to the resource URL or reload with the cache cleared.

## Card documentation

Every card has its own page with its options, examples and pictures.

### M3 Climate Card

Full control for a `climate` entity (AC / thermostat) → [Documentation](cards/climate-card.md)

### M3 Climate Card Mini

Compact climate variant for narrow layouts → [Documentation](cards/climate-card-mini.md)

### M3 Button Card

Generic button/entity card for any domain → [Documentation](cards/button-card.md)

### M3 Progress Card

Appliance progress with a Material 3 wavy indicator → [Documentation](cards/progress-card.md)

### M3 Energy Card

Bar chart per day/hour/month, or a solar day timeline with forecast → [Documentation](cards/energy-card.md)

### M3 Gauge Card

Semicircular gauge for the ratio of two quantities → [Documentation](cards/gauge-card.md)

### M3 Energy Flow Card

Node diagram of today's solar/grid/home flows → [Documentation](cards/energy-flow-card.md)

### M3 Counter Card

A meter reading as a rolling digit display → [Documentation](cards/counter-card.md)

### M3 Power List Card

Sorted list of power sensors with threshold filter and share bar → [Documentation](cards/power-list-card.md)

### M3 Power Summary Card

Grid balance, consumption, generation and self-sufficiency → [Documentation](cards/power-summary-card.md)

### M3 Top Consumers Card

Ranking of the largest consumers, by kWh or cost → [Documentation](cards/top-consumers-card.md)

### M3 Cost Card

Cost breakdown with projection, comparison chip and daily bars → [Documentation](cards/cost-card.md)

### M3 Light Card

Light control with a wavy brightness slider, color temp and color wheel → [Documentation](cards/light-card.md)

### M3 Battery Card

Battery levels across all `device_class: battery` sensors → [Documentation](cards/battery-card.md)

### M3 Weather Card

Temperature curve, precipitation bars, sun markers → [Documentation](cards/weather-card.md)

### M3 Presence Card

Who's home — avatar grid for `person`/`device_tracker` → [Documentation](cards/presence-card.md)

### M3 Media Card

Media player with artwork colors, wave sliders and a library browser → [Documentation](cards/media-card.md)

### M3 Climate Overview Card

Room-by-room temperature/humidity, grouped by area → [Documentation](cards/climate-overview-card.md)

### M3 Aquarium Card

Water against its target, the lighting day, equipment and care tasks — one accent, every fact once → [Documentation](cards/aquarium-card.md)

### M3 Updates Card

Every available update (core, OS, add-ons, Marketplace, firmware) → [Documentation](cards/updates-card.md)

### M3 NAS Card / M3 System Card

NAS volumes, CPU, RAM, network via Glances or Synology DSM + Syncthing → [Documentation](cards/nas-card.md)

### M3 Supply Card

Consumables: amount left, range estimate, one-tap refill → [Documentation](cards/supply-card.md)

### M3 Todo Card

Shopping and task lists with quick-add chips → [Documentation](cards/todo-card.md)

### M3 Occupancy Card

Room-by-room presence with an activity timeline → [Documentation](cards/occupancy-card.md)

### M3 Cover Card

Blinds/shutters that adapt to the device's capabilities, plus a group mode → [Documentation](cards/cover-card.md)

### M3 Cover Card Mini

Compact horizontal controls and a position slider beside the cover preview → [Documentation](cards/cover-card-mini.md)

### M3 Leak Card

Water-sensor overview with a quiet OK state and a loud alarm + shut-off → [Documentation](cards/leak-card.md)

### M3 Waste Card

Bin-collection schedule with a two-week timeline and reminder mode → [Documentation](cards/waste-card.md)

### M3 Time Card

Time picker for an `input_datetime` helper → [Documentation](cards/time-card.md)

### M3 Clock Card

A clock in five styles, from rounded tiles to an organic analogue dial → [Documentation](cards/clock-card.md)

### M3 Status Card

Big numbers, text and yes/no states, with a rule list behind them → [Documentation](cards/status-card.md)

### M3 Heading Card

Section headings between the cards: simple, with status, a divider, or collapsible → [Documentation](cards/heading-card.md)

### M3 Room Card

One card per area: every device type it finds, climate readings and presence → [Documentation](cards/room-card.md)

### M3 Humidifier Card

Target humidity, mode, fan speed and extras — and it need not be a humidifier entity → [Documentation](cards/humidifier-card.md)

### M3 Appliance Card

Any appliance: status, progress, sliders, programme pills, action buttons and chips → [Documentation](cards/appliance-card.md)

### M3 Humidifier Card Mini

The mini climate card's tile for a humidifier or dehumidifier → [Documentation](cards/humidifier-card-mini.md)

### M3 Calendar Card

Agenda and month grid for any number of calendars → [Documentation](cards/calendar-card.md)

### M3 Nav Card

A navigation bar for the dashboard, in five variants, with a pull-up drawer → [Documentation](cards/nav-card.md)

### M3 Lights Overview Card

Every light grouped by area, with separate display and toggle filters → [Documentation](cards/lights-overview-card.md)

### M3 Chip Buttons Card

A row of compact entity pills, each with its own actions → [Documentation](cards/chip-buttons-card.md)

### M3 Group Card

Several cards on one shared surface, so they read as a single block → [Documentation](cards/group-card.md)

### M3 Search Card

A Material 3 search bar that opens Home Assistant's own search and Assist → [Documentation](cards/search-card.md)

### M3 Vacuum Card

A robot vacuum: state, battery, start/pause and suction, with every companion entity found on the device → [Documentation](cards/vacuum-card.md)

### M3 Vacuum Maintenance Card

What is wearing out on a robot vacuum, what its dock can be told to do, and what it has done so far → [Documentation](cards/vacuum-maintenance-card.md)

### M3 Printer Card

A 3D printer as one card instead of sixteen tiles — state, job and controls, with the layout following what the machine is doing → [Documentation](cards/printer-card.md)

### M3 Router Card

An LTE/5G router's connection, signal quality, throughput and monthly data — graded, not just printed → [Documentation](cards/router-card.md)

### M3 Router Diagnostics Card

Modem temperatures, throttling, cell and band detail, reachability checks and a restart button that asks first → [Documentation](cards/router-diagnostics-card.md)

### M3 Remote Card

A remote control for a TV or streaming box — a directional ring instead of a 3×3 grid, with per-brand key profiles → [Documentation](cards/remote-card.md)

### M3 Detail Card

One entity large: its history as a smoothed curve or a timeline, its device's other entities — and the sheet that can replace more-info → [Documentation](cards/detail-card.md)

### M3 Popup Card

Other cards in a bottom sheet, opened by a URL hash — in place of a Bubble Card pop-up → [Documentation](cards/popup-card.md)

### M3 Check-in Card

Checked in or out — one element that shows the state and switches it → [Documentation](cards/checkin-card.md)

### M3 Openings Card

Windows and doors — what is open, for how long, and a warning when it is cold outside → [Documentation](cards/openings-card.md)

### M3 Vehicle Card

One car — charge or tank, range, lock, location, alerts and actions — for any integration, electric, combustion or hybrid → [Documentation](cards/vehicle-card.md)

### M3 Multi Graph Card

Several sensors of one kind as one graph — temperature, humidity, CO₂, power … — one in focus, the rest faint behind it, with a timeline you can scrub → [Documentation](cards/multi-graph-card.md)

### M3 Alarm Card

An alarm panel with mode buttons, keypad and entry-delay countdown, in the theme's own colours → [Documentation](cards/alarm-card.md)

### M3 Solar Battery Card

A balcony solar battery with its own inverter: charge, forecast, solar → battery → house and the solar inputs → [Documentation](cards/solar-battery-card.md)

### M3 Availability Card

Unreachable devices, one row per device, with mute and undo → [Documentation](cards/availability-card.md)

### M3 Tariff Card

Use and cost over two or more tariffs (peak / off-peak), with the active one → [Documentation](cards/tariff-card.md)

### M3 Energy Usage Card

The energy dashboard's use per day, week or month — date selection, stacked bars, sources with costs → [Documentation](cards/energy-usage-card.md)

### M3 Network Card

The router and the devices on the network, with new devices and problems → [Documentation](cards/network-card.md)

### M3 Camera Card

Cameras and doorbells, any vendor — a still at rest, live on demand, a ring that takes the card over → [Documentation](cards/camera-card.md)

### M3 Doorbell Card

Doorbells and intercoms without video — a ring that takes the card over, a slider that opens the door → [Documentation](cards/doorbell-card.md)

### M3 Lock Card

Door locks, one or several — state in the theme's colours, lock, unlock and open, a keypad for a code → [Documentation](cards/lock-card.md)

### M3 Badge

Not a card but a badge: an entity as a frosted M3 pill in a view's badge row → [Documentation](cards/badge.md)

### M3 Heating Card

Every thermostat as a tile that fills to its target; hold and drag up or down to change it → [Documentation](cards/heating-card.md)

### M3 Timer Card

The timers of a timer list, such as a voice assistant's, with the time left, a wavy progress line, pause, +1 min and cancel → [Documentation](cards/timer-card.md)

### M3 Active Card

The lamps, sockets and players that are on right now, one tap switches it off — and no card while nothing is on → [Documentation](cards/active-card.md)

### M3 Departures Card

Live public-transport departures from any transit integration, with line colours, delays, platforms and when to leave → [Documentation](cards/departures-card.md)

### M3 Fan Card

A fan or an air purifier — the turning rotor is the slider's handle, with presets, oscillation, direction, fine dust and filter → [Documentation](cards/fan-card.md)

### M3 Pet Card

Looking after a cat, a dog or any pet — today's feedings, daily chores as rings, occasional ones as bars, the food stock, and notifications set up in the editor → [Documentation](cards/pet-card.md)

### M3 Dynamic Tariff Card

Hourly electricity prices as a chart, the current level and the cheapest window → [Documentation](cards/dynamic-tariff-card.md)

### M3 Plant Card

Soil moisture of every plant, the thirstiest on top, with how long each has been dry → [Documentation](cards/plant-card.md)

### M3 History Card

Several entities' states as timelines below each other — doors, switches, a washing machine — read together at any moment → [Documentation](cards/history-card.md)

### M3 Inbox Card

Home Assistant's notifications and your own notices in one list — the most urgent first, swiped away with an undo, and no card when there is nothing → [Documentation](cards/inbox-card.md)

### M3 Schedule Card

A schedule helper for the week — days with the same times in one row, times to drag, step or type, saved by themselves with an undo, or as seven lanes or a 24-hour ring → [Documentation](cards/schedule-card.md)

### M3 Irrigation Card

The zones of a garden, started one after another or at once — closed on time by automations its editor writes, with a plan, a rain pause and a warning when a valve does not close, as tiles, a list or one line → [Documentation](cards/irrigation-card.md)

### M3 Mower Card

A robot mower — where it is, how far it got and when it starts next; starting asks first, pausing is one tap, errors are loud, and "do not mow" holds for days or the winter, as a lawn, one large figure or today and tomorrow → [Documentation](cards/mower-card.md)

### M3 Air Quality Card

The air of every room and what to do about it — air now, only briefly or keep the window shut; says whether an open window helps, never folds a carbon monoxide warning away, and shows each value with its past, as rooms, a list or a day → [Documentation](cards/air-quality-card.md)

### M3 Scene Card

The scenes of every room as shapes in the colors of their lamps; says which was started last and whether a lamp has changed since, names lamps that do not answer, and puts the light back with one tap, as shapes, tiles or one large scene → [Documentation](cards/scene-card.md)

### M3 Weather Alert Card

Official weather warnings from Deutscher Wetterdienst, MeteoAlarm, MeteoSwiss and Alertswiss — what, how severe, for how long and what to do; gone while there is none, and says so when its source does not answer, as one large warning, a list or a time line → [Documentation](cards/weather-alert-card.md)

## Development

```bash
npm install
npm run dev     # watch build to dist/m3-cards.js
npm run build    # production build
npm run lint     # typecheck
```

For local testing, copy `dist/m3-cards.js` to `config/www/` and add
it as a Lovelace resource (`/local/m3-cards.js`, type "JavaScript
module").

## Credits

**M3 Lights Overview**, **M3 Chip Buttons** and **M3 Group Card** were built by
Fabian Wendel ([UHaFnir](https://github.com/UHaFnir/m3-cards)) in a fork of
this project, along with the weather card's independent header/chart toggles
and its configurable hourly strip. Two performance faults in code that was
already here were his finds as well: every auto-discovering card refetched the
whole entity registry instead of reading the copy the frontend already holds,
and opening Home Assistant's card picker ran a full-house scan nine times over.

The card and editor sections for those three cards are largely his prose,
lightly adapted.

## Not a safety device

The cards show and switch what Home Assistant knows. Sensors, batteries, radio
links and Home Assistant itself can fail, so don't rely on them alone where
people or property are at stake: water, smoke, carbon monoxide, locks, heating.

## License

MIT, without warranty of any kind (see [LICENSE](LICENSE))
