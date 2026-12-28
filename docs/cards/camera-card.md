---
title: M3 Camera Card
type: m3-camera-card
category: presence
display: Camera
summary: Cameras and doorbells, any vendor — a still at rest, live on demand, a ring that takes the card over
table_order: 6
section_order: 60
---

Cameras and video doorbells from any integration — Ring, Frigate, Reolink,
UniFi Protect, or any `camera` entity. At rest it shows a still with the time
it was taken; **Watch live** streams through Home Assistant's own player. When
the doorbell rings the card turns blue, switches to that camera, goes live and
offers **Talk**, **Open door** and **Ignore**. Underneath, the day's events as
a scrolling timeline, and chips to switch between cameras.

<img src="../images/camera-card.png" alt="Camera Card" width="440">

<details>
<summary>Configuration, examples & options</summary>

```yaml
type: custom:m3-camera-card
cameras:
  - camera.front_door
```

### States

- **Switching cameras, starting live:** the last picture this browser saw of
  that camera fills the stage, with a turning ring, until the fresh still or
  the video is in. The browser keeps a small copy of each camera's picture
  for this, refreshed at most once a minute.
- **Camera off or unreachable:** that last picture stays, grey and dimmed,
  under "Camera unavailable".
- **At rest:** the camera's name, "Last: Doorbell at 14:12", up to two
  readings of your own (`sensors`, say a nursery's temperature and humidity),
  a battery pill (red below 30 %) and the still with "Still · 14:12". The still is fetched
  again every `snapshot_refresh` seconds, but only while the card is on
  screen, and at once after an event.
- **Motion, a person, a parcel:** the icon takes the event's colour (green
  for a person, amber for a parcel), the line under the name says what was
  seen, and a pill on the picture names it. With `auto_live_on_motion: true`
  the card goes live by itself.
- **Ringing** (a doorbell event in the last `ring_timeout` seconds): the card
  becomes the blue info container, its icon pulses, and "Someone is at the
  door" is announced to screen readers. It switches to the ringing camera and
  goes live; the buttons become Talk (only with a `talk_action`), Open door
  (only with a `door_action`) and Ignore. Without Talk, Open door takes the
  whole width. Chips and timeline step aside. After Ignore or the timeout the
  card is back at rest; the next ring brings it back.

### Live view

Live only starts on demand — Watch live, a ring, or motion if you turn that
on — and stops by itself after `live_idle_timeout` seconds without a touch,
when the card leaves the screen, when the tab goes to the background, or when
you pick another camera. That spares a battery camera and a phone's data.

Live is muted unless you ask for sound. `live_audio: button` puts a speaker
button next to the full-screen one, starting muted; `live_audio: on` starts
with sound when you tap Watch live. A ring or motion always starts muted:
browsers refuse to autoplay a video with sound that no one tapped for, and
would play nothing at all.

```yaml
live_audio: button   # off (default) | button | on
```

`live_provider: auto` uses `ha-camera-stream`, Home Assistant's own player,
which picks WebRTC or HLS for the camera. `webrtc` asks for Home Assistant's
WebRTC player where the frontend has it, `hls` leaves the choice to
`ha-camera-stream`, and `image` never streams. A camera without the stream
feature shows stills whatever is set. An unreachable camera shows a
placeholder; a still that fails to load is tried again after 10, 30 and 60
seconds, then not until the next event.

Switching never shows an empty picture: starting live, the still stays until
the stream shows a frame and then fades into it; stopping, the stream's last
frame becomes the still, until a fresh one has loaded.

The full-screen button uses the browser's full-screen mode, or opens the
camera's more-info where there is none (Safari on an iPhone).

### Open the door

`door_action` is any action: pressing a button, unlocking a lock, a switch
pulse, a script. It only ever runs from a tap on its button, and asks first
unless `confirmation: false`. The button follows the door: a closed lock at
rest; after the tap it turns squarer and the lock opens while the door takes
its moment ("Opening …"); then "Door opened" in a lighter tone, with a fill
that drains over the seconds left, until the lock snaps shut and the button
is a pill once more. Without a
`feedback_entity` "Door opened" shows for three seconds; with one, from the
moment it reports on, open or unlocked until it no longer does (an `event.*`
one: three seconds after its event). If the service call fails, a red
snackbar says why and the lock closes again.

`style: slide` makes it a lock to slide across a track instead: past the end
the door opens, with no question, since the slide is one; let go short of it
and the lock springs back. It then waits at the end while the door opens and
is open, and springs home as it locks again. On a card with a camera the
slider takes a row of its own under Watch live; while it rings, under Talk.
With reduced motion there is nothing to slide, and the button with its
question comes back; the keyboard gets the question too.

```yaml
door_action:
  style: slide
  tap_action:
    action: perform-action
    perform_action: button.press
    target:
      entity_id: button.hallway_open_door
```

A camera that watches two doors, a gate and a wicket gate beside it, takes
`door_action` as a list: each door gets its own button, with its own name,
icon, question and `feedback_entity`, and each opens on its own. The buttons
sit side by side; while it rings, the doors take a row of their own under
Talk. A door that is open says which one it is ("Gate opened"). The editor
offers a second door once the first has an action; more go in YAML.

```yaml
door_action:
  - name: Gate
    icon: mdi:gate
    tap_action:
      action: perform-action
      perform_action: button.press
      target:
        entity_id: button.gate_open
  - name: Wicket gate
    icon: mdi:gate-open
    feedback_entity: lock.wicket_gate
    tap_action:
      action: perform-action
      perform_action: lock.open
      target:
        entity_id: lock.wicket_gate
```

### Talk

The card sends no audio itself. `talk_action` starts whatever does — an
integration's two-way audio service, a script, the vendor's app through a
URL — and the card shows "Two-way audio on" until Talk is tapped again, when
`stop_action` runs if there is one. Without a `talk_action` there is no Talk
button.

### Pan, tilt and positions

A camera that turns gets a cross of arrows and its saved positions beside it,
under the buttons, while it is reachable. Holding an arrow keeps the camera
turning; at the end of its travel the card says so on the picture instead of
Home Assistant's error message. A press keeps a live view going.

<img src="../images/camera-card-controls.png" alt="Camera Card with readings beside the name, the arrows and four saved positions" width="440">

```yaml
cameras:
  - camera: camera.living_room
    presets: select.living_room_move_to_preset
    ptz:
      left: button.living_room_move_left
      right: button.living_room_move_right
      up: button.living_room_move_up
      down: button.living_room_move_down
```

### Folding away

Cameras that are switched off have nothing to show. With `collapsible: true`
the card folds to its header, and with `power_entity` the open card carries an
On/Off pill; folded, the line under the name says which:

```yaml
type: custom:m3-camera-card
name: Cameras
power_entity: switch.cameras   # a group of the cameras' plugs
collapsible: true
cameras:
  - camera.living_room
  - camera.hallway
actions:
  - name: Cameras on/off
    icon: mdi:power
    entity: switch.cameras
    tap_action:
      action: perform-action
      perform_action: script.cameras_toggle
```

When the power goes from on to off the card folds by itself; opened again
while the cameras are off, it stays open. A ring always opens it. Folded, the
line under the name says how long the cameras have been on or off.

### Over the dashboard

`ring_overlay: fullscreen` also opens the ringing card over the dashboard:
centred with a dimmed background, as a sheet from the bottom on a phone. It
needs no Browser Mod.

> **This is not a notification.** The overlay only appears while the card is
> on the dashboard view that is open. A phone in a pocket, another view or a
> closed app sees nothing. For a ring you must not miss, use a notification
> automation as well.

### Notification

The editor's **Notification** section creates a Home Assistant automation that
pushes a message when the doorbell rings: the camera's name as the title,
"Someone rang the bell" as the text, and on the companion app the camera's
picture from that moment. **Also for a person or a parcel** adds the
`person` and `package` entities; those wait out a pause since the last message
(`notify_cooldown`, 5 minutes), while a ring always gets through. A restart or
an integration coming back is never mistaken for a ring. Your own title and
text can use `{kamera}` (the camera's name) and `{ereignis}` (Doorbell,
Person, Parcel). Set it up again after adding a camera, so the automation
knows about it.

### Events

The timeline reads the history of the camera's event entities over the last
`events_hours` (default 24): an `event.*` entity counts each new event, its
kind taken from `event_type`; a `binary_sensor.*` counts each time it turns
on. New events are added as they happen, without reading the history again.

Pictures per event need a source: `snapshot_url_template` with `{camera}`,
`{entity}`, `{event_type}`, `{timestamp}` (epoch seconds) and `{id}` (the
event's `event_id`, if it carries one). Without one, or when a picture fails,
each event shows a tonal tile with its icon. A tap opens the event's
more-info, a URL (`event_tap: { url_template: … }`) or a media browser path
(`event_tap: { media_path: … }`). A `media-source://` path with one of the
placeholders in it plays that event's clip in a sheet over the dashboard, for
UniFi Protect say:
`media_path: "media-source://unifiprotect/<nvr id>:event:{id}"`. UniFi Protect
keeps the event's id out of Home Assistant's history; for an older event the
card looks it up in the integration's media source. A clip starts without
sound, so that it starts by itself in the app too; **Sound on** is at the top. `events_all_action` adds an "All" link over
the timeline — to your Frigate or media view, say.

### Examples

**Ring**, with the door opened through a separate relay:

```yaml
type: custom:m3-camera-card
cameras:
  - camera: camera.front_door_live_view
    name: Front door
    doorbell: event.front_door_ding
    motion: event.front_door_motion
    battery: sensor.front_door_battery
    door_action:
      tap_action:
        action: perform-action
        perform_action: switch.turn_on
        target:
          entity_id: switch.door_opener   # a relay that turns itself off
      feedback_entity: binary_sensor.front_door_contact
```

**Frigate**, with a picture per event:

```yaml
type: custom:m3-camera-card
cameras:
  - camera: camera.garden
    person: binary_sensor.garden_person_occupancy
    motion: binary_sensor.garden_motion
    snapshot_url_template: /api/frigate/notifications/{id}/thumbnail.jpg
events_all_action:
  action: navigate
  navigation_path: /frigate   # wherever your Frigate panel lives
```

The `{id}` needs an event entity that carries Frigate's `event_id`; for a
binary sensor alone, leave the template out and the tiles show icons.

**A generic RTSP camera through go2rtc**: add the stream to go2rtc (built
into Home Assistant), make it a camera — the Generic Camera integration with
the RTSP URL, say — and the card streams it through WebRTC:

```yaml
type: custom:m3-camera-card
cameras:
  - camera: camera.driveway
    motion: binary_sensor.driveway_motion
    live_provider: webrtc
snapshot_refresh: 30
```

**An intercom without a camera** — the Ring Intercom, say, which only rings
and opens the door. Leave `camera` out and give the doorbell: the card has no
picture then, Open door takes the wide button, and the rest — the ring, the
door with its confirmation, the timeline — works the same. An `event.*`
feedback entity (the intercom's "unlocked") shows "Door opened" for a moment
after each event.

```yaml
type: custom:m3-camera-card
cameras:
  - name: Hallway
    doorbell: event.hallway_ding
    battery: sensor.hallway_battery
    events:
      - event.hallway_intercom_unlock
    door_action:
      tap_action:
        action: perform-action
        perform_action: button.press
        target:
          entity_id: button.hallway_open_door
      feedback_entity: event.hallway_intercom_unlock
```

A doorbell without a camera can also sit among cameras, as one more chip.

**Several cameras**, with buttons of your own:

```yaml
type: custom:m3-camera-card
default_camera: camera.front_door
cameras:
  - camera: camera.front_door
    doorbell: event.front_door_ding
    person: binary_sensor.front_door_person
    actions:
      - name: Porch light
        icon: mdi:outdoor-lamp
        tap_action:
          action: perform-action
          perform_action: light.toggle
          target:
            entity_id: light.porch
      - name: Siren
        icon: mdi:bullhorn
        confirmation:
          text: Sound the siren?
        tap_action:
          action: perform-action
          perform_action: siren.turn_on
          target:
            entity_id: siren.outdoor
  - camera.garden
  - camera.driveway
```

Up to three round buttons sit beside Watch live; more go into a menu.
`primary: true` keeps an action in front.

### Configuration options

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `cameras` | list | – | One or more cameras: a `camera.*` id, or an object with the fields below |
| `cameras[].camera` | entity | – | The camera. Leave it out for an intercom without one; `doorbell` is then required |
| `cameras[].name` / `icon` | string | the entity's | Name and icon for header and chip |
| `cameras[].battery` | entity | – | Battery level in %, as a pill in the header |
| `cameras[].sensors` | list of entities | – | Up to two readings beside the name, such as a room's temperature and humidity. A tap opens the sensor; they change with the camera |
| `cameras[].doorbell` | entity | – | `event.*` or `binary_sensor.*` that rings |
| `cameras[].person` / `package` / `motion` | entity | – | `event.*` or `binary_sensor.*` per kind of detection |
| `cameras[].events` | list | – | Further event entities for the timeline |
| `cameras[].live_provider` | `auto` \| `webrtc` \| `hls` \| `image` | `auto` | How live video is shown. See [Live view](#live-view) |
| `cameras[].snapshot_url_template` | string | – | A picture per event. See [Events](#events) |
| `cameras[].event_tap` | `more-info` \| `{url_template}` \| `{media_path}` | `more-info` | Where a tap on an event goes |
| `cameras[].ptz` | object | – | Pan and tilt: `left`, `right`, `up`, `down`, each a `button.*` the arrows under the picture press |
| `cameras[].power` | entity | – | The camera's own plug. While it is off the card says "Camera is off" at once, before the camera's own entity notices; for three minutes after it comes on, a camera that does not answer yet is "starting", with the ring, rather than unavailable |
| `cameras[].presets` | entity | – | A `select.*` of saved positions; each option is a button. Names like "Viewpoint 1", "Viewpoint 2" become a "Viewpoint" label and buttons 1, 2 |
| `cameras[].actions` | list | – | Buttons of your own: `name`, `icon`, `tap_action`, `confirmation`, `primary`, and `entity`: the button turns green while that entity is on, such as a group of the cameras' plugs, and after a tap a ring runs round it until the entity changes (two minutes at most). `busy`: automations or scripts that do the work afterwards; the ring keeps running while any of them runs. `busy_off`: the ones that switch the cameras off; while one runs, the picture dims and says the camera is switching off |
| `cameras[].door_action` | object or list | – | One door, or a list of doors with a button each. Per door: `tap_action`, `style` (`button` \| `slide`, default `button`), `confirmation` (default `true`, never with `slide`), `feedback_entity`, `name`, `icon` |
| `cameras[].talk_action` | object | – | `tap_action`, `stop_action`, `name`, `icon` |
| `actions` / `door_action` / `talk_action` | | – | For every camera that has none of its own |
| `default_camera` | entity | the first | The camera shown first |
| `power_entity` | entity | – | A switch or group that powers the cameras: an On/Off pill in the header |
| `show_header` | boolean | `true` | `false` leaves the header out, the picture alone (its name is in the chips). It comes back while ringing, with `collapsible` or with a power pill |
| `show_still_time` | boolean | `true` | `false` hides the time chip on the still picture |
| `chip_layout` | `scroll` \| `wrap` \| `icons` | `scroll` | The chips that switch cameras: one row to swipe, wrapped onto more rows, or icons with the name on the chosen one only |
| `live_button_color` | colour | green | The Watch live button's colour; its ink is picked to match |
| `collapsible` | boolean | `false` | Folds the card to its header. With `power_entity` the line under the name says on or off and the card folds by itself when the power goes off |
| `expand_mode` | string | `inline` | With `collapsible`: `sheet` keeps the card folded and the chevron opens it in the bottom sheet, so no other card moves |
| `scroll_on_expand`, `scroll_duration` | boolean, number | `false`, `240` | As on the room card: an unfolding card scrolls itself into view, clear of a docked navbar |
| `default_collapsed`, `collapse_state_entity`, `collapse_memory` | | – | As on the room card: folded at first, kept in an `input_boolean`, remembered per device or session |
| `name` | string | – | The header's name while folded, instead of the selected camera's |
| `show_events` | boolean | `true` | The timeline |
| `events_hours` | number | `24` | How far back the timeline reaches |
| `max_events` | number | `10` | Events in the timeline |
| `events_all_action` | action | – | An "All" link over the timeline |
| `ring_overlay` | `card` \| `fullscreen` | `card` | Also open the ringing card over the dashboard. Not a notification |
| `ring_timeout` | number | `60` | Seconds a ring and a detection count as current |
| `auto_live_on_motion` | boolean | `false` | Go live on motion or a person |
| `live_idle_timeout` | number | `60` | Seconds without a touch before live stops |
| `live_audio` | string | `off` | `off`, `button` (speaker button, starts muted) or `on` (sound when started by a tap) |
| `snapshot_refresh` | number | `10` | Seconds between stills at rest; `0` only on an event |
| `detail_mode` | `more_info` \| `sheet` | `sheet` | Where the camera and event details open |
| `notify_enabled`, `notify_service`, `notify_title`, `notify_message` | — | — | The notification above. Off until switched on in the editor. |
| `notify_detections` | boolean | `false` | Also notify for a person or a parcel |
| `notify_cooldown` | number | `5` | Minutes between two detection messages |
| `notify_snapshot` | boolean | `true` | The camera's picture in the push (companion app) |
| `accent_color` | color | — | The icon and the on/off pill. Without it the icon is neutral and the pill in the theme's primary |
| `text_color`, `secondary_text_color`, `card_background`, `glass_background`, `radius`, `corners`, `animation`, `card_version` | — | — | The usual shared appearance options. |
| `shape_by_state` | boolean | `false` | While the cameras have power (`power_entity`), the corners tighten to the button cards' active radius; off, the card keeps its own |

</details>
