// The scenes of the demo home: what each one does to its lamps, and the colours
// the scene card shows for it (its editor would read them from Home Assistant).
const on = (brightness, hue, sat) => ["on", { brightness, hs_color: [hue, sat], color_mode: "hs" }];
const white = (brightness, color_temp_kelvin) => ["on", { brightness, color_temp_kelvin, color_mode: "color_temp" }];
const off = ["off", {}];

export const SCENES = [
  { id: "scene.movie_night", name: "Movie night", de: "Filmabend", icon: "mdi:movie-open", area: "living_room", colors: ["#ff8a3c", "#6a4dff"], brightness: 18,
    lamps: { "light.living_ceiling": off, "light.floor_lamp": on(40, 24, 76), "light.tv_strip": on(60, 250, 70) } },
  { id: "scene.reading", name: "Reading", de: "Lesen", icon: "mdi:book-open-variant", area: "living_room", colors: ["#ffb46b"], brightness: 80,
    lamps: { "light.living_ceiling": white(140, 2900), "light.floor_lamp": on(230, 30, 58), "light.tv_strip": off } },
  { id: "scene.dinner", name: "Dinner", de: "Abendessen", icon: "mdi:silverware-fork-knife", area: "living_room", colors: ["#ff9440", "#ffd0a0"], brightness: 45,
    lamps: { "light.living_ceiling": white(110, 2700), "light.floor_lamp": on(120, 26, 75), "light.tv_strip": off } },
  { id: "scene.focus", name: "Focused work", de: "Konzentriert arbeiten", icon: "mdi:desk-lamp", area: "living_room", colors: ["#ffe4ce"], brightness: 100,
    lamps: { "light.living_ceiling": white(255, 4600), "light.floor_lamp": on(255, 28, 20), "light.tv_strip": off } },
  { id: "scene.sunset", name: "Sunset", de: "Sonnenuntergang", icon: "mdi:weather-sunset", area: "living_room", colors: ["#ff5a36", "#ff3d8b", "#ffb02e"], brightness: 55,
    lamps: { "light.living_ceiling": white(60, 2700), "light.floor_lamp": on(150, 11, 79), "light.tv_strip": on(170, 336, 76) } },
  { id: "scene.living_off", name: "All off", de: "Alles aus", icon: "mdi:power", area: "living_room", brightness: 0,
    lamps: { "light.living_ceiling": off, "light.floor_lamp": off, "light.tv_strip": off } },
  { id: "scene.wake_up", name: "Wake up", de: "Aufwachen", icon: "mdi:weather-sunset-up", area: "bedroom", colors: ["#ffd9b0", "#ff9d5a"], brightness: 70,
    lamps: { "light.bedroom": white(180, 3400), "light.bedside": on(170, 24, 65) } },
  { id: "scene.night_light", name: "Night light", de: "Nachtlicht", icon: "mdi:weather-night", area: "bedroom", colors: ["#ff5a28"], brightness: 5,
    lamps: { "light.bedroom": off, "light.bedside": on(13, 14, 84) } },
  { id: "scene.good_night", name: "Good night", de: "Gute Nacht", icon: "mdi:weather-night", area: null, brightness: 0, lamps: {} },
];

export const SCENE_LOOKS = Object.fromEntries(SCENES.map(({ id, colors, brightness }) => [id, { ...(colors ? { colors } : {}), brightness }]));
