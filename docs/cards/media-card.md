---
title: M3 Media Card
type: m3-media-card
category: light
display: Media
summary: Media player with artwork colors, wave sliders and a library browser
table_order: 1
section_order: 16
---

A media player card with a compact view (off/idle) and a full playback
view: artwork with color extraction for the accent, a locally interpolated
progress wave slider, transport controls (shown/hidden per feature),
a volume wave slider, source selection, and a browser for the player's
media library and queue.

<img src="../images/media-card.png" alt="Media Card" width="440">

<details>
<summary>Configuration, examples & options</summary>

```yaml
type: custom:m3-media-card
entity: media_player.living_room
```

The playback position is interpolated client-side from `media_position` +
`media_position_updated_at`, so progress keeps advancing smoothly between the
player's own state updates. The wave flattens to a straight line when playback
is paused, so the bar carries the play state; a stream with no duration shows a
travelling wave segment and a **Live** chip instead of a remaining time.

Transport buttons, shuffle/repeat, seeking and the library all appear only when
the entity reports the matching `supported_features`. This matters more than it
sounds: a Chromecast playing a single local file reports neither
`PREVIOUS_TRACK` nor `NEXT_TRACK`, so those buttons are legitimately absent —
the card will not offer an action the player would reject. The same player over
Spotify does report them, and they appear.

Players that report no metadata at all (a Chromecast on the Default Media
Receiver, for instance) fall back to the file path behind `media_content_id`:
`…/<Artist>/<Album>/<Track>.mp3` becomes artist, album and title. Real metadata
always wins over this.

### Library and queue

Where the player supports `BROWSE_MEDIA`, a row at the bottom of the card opens
Home Assistant's own media browser: breadcrumb navigation, a thumbnail or a
`media_class` icon per row, folders to drill into and playable entries that
start on tap. Where the integration also exposes a queue, a second tab lists
what is coming up and the collapsed row reads "Up next: …" instead of "Browse
library"; integrations without one (Cast and Spotify among them) simply do not
get that tab rather than showing an empty one.

A level with thousands of entries is capped at 100 rows with a note pointing
further in — one real library here returns 2147 artist folders in a single
level, and rendering them all locks the frame.

### Compact playing layouts

For a home view where the full player is too tall, `playing_layout` shrinks
what is playing to a row:

- `compact` — cover, title (up to two lines) and artist, with previous,
  play/pause and next beside them, over the progress wave with its times; the
  music picker's button sits at the end of the wave. About 130 px tall.
- `mini` — the row alone, about 80 px: the progress is a thin bar under the
  title, and the buttons default to the music picker, play/pause and next.

`compact_buttons` picks the buttons (`previous`, `play`, `next`, `browse`);
each still appears only when the player supports it. Tapping the cover or the
title opens the player's detail. The queue and library open in a sheet from
below instead of growing the card; picking a track plays it and closes the
sheet.

Both the player name and the volume row stay off by default in `compact` and
`mini` so single-room cards keep their height. On a view with several players,
`show_device_chip: true` adds a compact player label above the title (hidden
when the title already fell back to the player's name) and `show_volume: true`
adds a slim mute button and volume wave (or step buttons) at the bottom.
Source selection and extra metadata chips belong to the full layout.

```yaml
type: custom:m3-media-card
entity: media_player.living_room
playing_layout: compact
show_device_chip: true
show_volume: true
```

### Volume only

An AV receiver with a PC or a console on its input plays nothing the card
could show — no cover, no title, no progress — and all that is left to do
from a phone is turn it up or down. `volume_only: true` makes the card just
that: the player's name with its volume, the power button and the wave
slider. The wave flows while the receiver is on and makes sound, since here
no track ever "plays".

```yaml
type: custom:m3-media-card
entity: media_player.av_receiver
volume_only: true
icon: mdi:audio-video
```

`volume_only_title: source` puts the source playing ("PC", "Game") in the
title instead of the player's name, which comes back while the receiver is
off. `icon_toggle: true` makes the icon the power switch and drops the power
button, as the light card's `compact` does.

### Cassette

`style: cassette` shows what is playing as a compact cassette. The cover is
its label, under a paper strip with the title, "artist · album · year" and a
large red side letter. The two reels wind from one side to the other as the
track plays: the full one turns slowly, the nearly empty one fast, and over a
track the two swap. A shuffle, repeat and queue button sit above the
cassette, the usual controls under it. Idle or off, the cassette is blank;
a tap opens the details.

The label ages with the record: white for this year's, yellowed and spotted
for one sixty years old. Each album always gets the same stains. `aging:
false` keeps every label new.

The year comes from `year` (a number, a template, an entity whose state is
the year, or `attribute:<name>` for one of the player's attributes), else from
the player's own attributes where the integration reports one. Music
Assistant does not report the release year; without one the label is simply
new. Nothing is looked up anywhere.

```yaml
type: custom:m3-media-card
entity: media_player.living_room
style: cassette
year: "{{ state_attr('sensor.now_playing_album', 'year') }}"   # optional
```

The cassette is drawn by the card itself; the idea comes from the "rolling
tape" player shared in #97, which in turn builds on
[brick-tapedeck](https://github.com/Clinteastman/brick-tapedeck).

### Buttons of your own

`custom_buttons` puts buttons beside the playback controls: an icon and a
`tap_action` each. With `show_in: details` or `both` a button also shows in
the detail sheet (`detail_mode: sheet`, the default).

```yaml
type: custom:m3-media-card
entity: media_player.tv
playing_layout: compact
custom_buttons:
  - icon: mdi:remote-tv
    name: Remote
    tap_action: { action: navigate, navigation_path: "#tv" }
  - icon: mdi:music
    name: Music Assistant
    show_in: details
    tap_action: { action: navigate, navigation_path: /music-assistant }
```

### Several players

`players` puts more players into the same card. Hold the card for half a
second, away from its buttons and sliders, or tap the "+N" beside the
player's name, and a menu lists them with what each is doing; on a phone it
comes up from below as a sheet, which a swipe down closes. Picking one shows
that player in the card. Until one is picked, the card follows the music: it
shows whichever plays, else whichever is paused, else the one it showed while
that one is idle (a paused Cast player turns idle after a few seconds), else
its own `entity`; a player picked by hand is let go when it stops while
another plays. While another player plays meanwhile, the "+N" fills and
carries a note.

Where the player shown and another one can both be grouped (Sonos, Music
Assistant, Squeezebox, LinkPlay and others with the grouping feature; not
Google Cast), that row carries a toggle: on, the player plays along
(`media_player.join`), off, it plays on its own again (`unjoin`). The players
in the group show under the one shown, and a slider sets the whole group's
volume, keeping the rooms' balance. `player_grouping: false` leaves the
toggles out.

```yaml
type: custom:m3-media-card
entity: media_player.living_room
players:
  - media_player.kitchen
  - entity: media_player.bedroom_speaker
    name: Bedroom
    icon: mdi:bed
```

### Other speakers

`output_players` lists other players, and a speaker button (in the controls,
or beside the progress in the compact layouts) opens them as a menu. What a
pick does is `output_mode`:

- `join` groups the speaker with this player, so both play the same; picking a
  grouped one again takes it out (`media_player.join` / `unjoin`, for players
  that support grouping: Sonos, Music Assistant, Squeezebox and more; Google
  Cast does not, use a Cast speaker group there).
- `transfer` moves the playback over with Music Assistant's
  `music_assistant.transfer_queue`; this card's own player then stops.
- `auto` (the default) groups where the player can and otherwise transfers.

`artwork_action: output` lets a tap on the cover open the same list.

```yaml
type: custom:m3-media-card
entity: media_player.kitchen
output_players:
  - media_player.living_room
  - entity: media_player.bedroom_speaker
    name: Bedroom
output_mode: transfer
artwork_action: output
```

### Configuration options

| Option | Type | Default | Description |
|---|---|---|---|
| `entity` | string | – (required) | `media_player` entity |
| `name` | string | entity's friendly name | Title in the compact view |
| `playing_layout` | `full` \| `compact` \| `mini` | `full` | How the card shows what is playing; see *Compact playing layouts* |
| `compact_buttons` | list | `[previous, play, next, browse]`; `[browse, play, next]` for `mini` | The buttons of the compact layouts |
| `show_source_select` | boolean | `false` | Source-select pills (if supported by the entity) |
| `show_shuffle_repeat` | boolean | `false` | Shuffle/repeat buttons (if supported); repeat cycles off → all → one |
| `strip_track_number` | boolean | `true` | Drop a leading track number from the title (`07 - Enjoy the Silence` → `Enjoy the Silence`). Bounded to one or two digits, so `1979` and `365 Dreams` survive |
| `time_display` | `remaining` \| `total` | `remaining` | Right-hand time: remaining with a minus sign, or the total length |
| `show_device_chip` / `show_source_chip` | boolean | `true` (`false` in `compact`/`mini` for `show_device_chip`) | The chip/label naming the player (shown as a compact label above the title in `compact`/`mini`) and the chip naming its source or app (`full` only) |
| `meta_chips` | list | `[]` | Extra chips beside device and source: `track`, `year`, `bitrate`. Each is rendered only when the player actually reports the attribute — note that HA has no standard bitrate attribute, so most integrations never fill that one |
| `show_volume` | boolean | `true` (`false` in `compact`/`mini`) | The volume row; rendered in a slimmer form when opted into on `compact` or `mini` |
| `volume_style` | `wavy` \| `flat` \| `expressive` \| `expressive_wide` | `wavy` | The volume slider's look, as `wave_style` on the light card. `expressive_wide` carries the speaker icon in its 40px track and leaves out the mute button. Moving the slider unmutes |
| `volume_on_release` | boolean | `false` | Sends the volume once, when the slider is let go, instead of while it is dragged — for a receiver that falls behind |
| `volume_only` | boolean | `false` | Only the name, the volume and the slider — for an AV receiver whose source is a PC or a console |
| `icon` | string | `mdi:speaker` | Custom player icon used in off/idle state, `volume_only`, `cassette`, the `full` device chip, and the compact player label |
| `volume_down_action` / `volume_up_action` | action | – | Replace the slider with two step buttons running these actions, e.g. scripts sending IR codes to a soundbar. A player that can only step its volume gets the buttons without them, calling `volume_down` / `volume_up`. They belong to the card's own `entity`; a `players` entry sets its own |
| `custom_buttons` | list | – | Buttons of your own beside the playback controls, each `{icon, name, tap_action, show_in}` — a TV remote popup, Music Assistant. `show_in`: `card` (default), `details` (the detail sheet, needs `detail_mode: sheet`) or `both` |
| `show_browser` | boolean | `true` | The library/queue section (only ever shown for players reporting `BROWSE_MEDIA`) |
| `hide_when_idle` | boolean | `false` | Hide the card while there is nothing to resume: shown while playing, paused or buffering, and while idle with a queue still in it where the integration reports one; hidden when idle, off, in standby or unavailable otherwise. It takes no space then, like a conditional card. In edit mode and in the editor's preview it stays visible |
| `style` | `default` \| `cassette` | `default` | `cassette`: what is playing as a winding cassette (full layout) |
| `year` | number \| string | – | Cassette: the release year, a template, an entity id or `attribute:<name>`; left out, the player's own |
| `aging` | boolean | `true` | Cassette: the label yellows and spots with the record's age |
| `side_label` | string | `A` | Cassette: the letter on the label |
| `players` | list | – | More players for the same card: hold it, or tap the "+N", to switch; ids or `{entity, name, icon, volume_down_action, volume_up_action}` |
| `player_grouping` | boolean | `true` | With `players`: a toggle per row groups that player with the one shown, plus a group volume slider; only where both can group |
| `output_players` | list | – | Other players a speaker button sends the sound to; ids or `{entity, name, icon}` |
| `output_mode` | `auto` \| `transfer` \| `join` | `auto` | Move the playback (Music Assistant) or group the speakers; `auto` groups where the player can |
| `artwork_action` | `details` \| `output` | `details` | What a tap on the cover does |
| `artwork_size` | number | `88` | The cover's side in the full layout, in px |
| `artwork_layout` | `side` \| `top` | `side` | `top`: the cover large above the title and artist, which take one line each and slide when too long |
| `library_sources` | `all` \| `music` | `all` | `music`: the library leaves out Home Assistant's camera, picture, speech and recording sources and keeps music — Spotify, radio, My media |
| `show_spotify` | boolean | `true` | Spotify at the top of the library when the Spotify integration is set up and lists this player as a device; picking something moves Spotify to this player and plays it there |
| `volume_only_title` | `name` \| `source` | `name` | With `volume_only`: the source playing as the title |
| `icon_toggle` | boolean | `false` | With `volume_only`: the icon switches the player on and off, without the power button |
| `default_tab` | `queue` \| `library` | `library` | Which tab opens first, where both exist |
| `browse_height` | number | `190` | Max height of the browse list in px |
| `use_artwork_color` | boolean | `true` | Extract the accent color from the artwork instead of `accent_color` |
| `accent_color` | string | purple (media palette); `primary` on a card added from the card picker | Progress/volume color when `use_artwork_color: false` |
| `text_color` / `secondary_text_color` | string | theme default | Title vs. artist/album |
| `card_background` | string | glass/solid background | Card background |
| `animation` | `auto` \| `on` \| `off` | `auto` | Progress/volume animation; `auto`/`on` respect `prefers-reduced-motion` |
| `glass_background` | boolean | `true` | Frosted glass background |
| `radius` / `corners` | number / object | `28` | Corner radius, optional per corner |
| `shape_by_state` | boolean | `false` | While it plays, the corners tighten to the button cards' active radius; off, the card keeps its own |
| `collapsible` | boolean | `false` | Folds the card to its header, with a chevron to open it again — while playing, folded shows the mini row |
| `expand_mode` | string | `inline` | With `collapsible`: `sheet` keeps the card folded and the chevron opens it in the bottom sheet, so no other card moves |
| `default_collapsed`, `collapse_state_entity`, `collapse_memory` | | – | As on the room card: folded at first, kept in an `input_boolean`, remembered per device or session |
| `scroll_on_expand`, `scroll_duration` | boolean, number | `false`, `240` | An opening card scrolls itself into view, clear of a docked navbar |
| `fold_when_idle` | boolean | `false` | Fold by itself when playback stops, once |
| `active_fill` | boolean | `false` | While it plays, the card takes a wash of its colour, like a lamp's brightness fill on a button card |

</details>
