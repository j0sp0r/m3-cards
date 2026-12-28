// A made-up family home: the Lindqvists — Alex, Mia and Leo — in a house with
// a garden, solar panels on the roof, a home battery and an electric car.
// Every entity, area and device here is invented; nothing comes from a real
// installation. The registry ties them together the way Home Assistant does,
// so the cards that discover their own entities find a coherent home.

import { CAMERA_SCENES } from "./camera-scenes.js";
import { SCENES } from "./scenes.js";

const AREAS = [
  ["living_room", "Living Room", "mdi:sofa"],
  ["kitchen", "Kitchen", "mdi:silverware-fork-knife"],
  ["bedroom", "Bedroom", "mdi:bed-king"],
  ["kids_room", "Leo's Room", "mdi:teddy-bear"],
  ["office", "Office", "mdi:desk"],
  ["bathroom", "Bathroom", "mdi:shower"],
  ["hallway", "Hallway", "mdi:door"],
  ["utility", "Utility Room", "mdi:washing-machine"],
  ["garden", "Garden", "mdi:flower"],
  ["garage", "Garage", "mdi:garage"],
];

const T = (v) => ["temperature", "°C", v];
const H = (v) => ["humidity", "%", v];
const W = (v) => ["power", "W", v];
const C = (v) => ["carbon_dioxide", "ppm", v];
const B = (v) => ["battery", "%", v];

/**
 * A made-up day of hourly prices in €/kWh, shaped like a spot market with solar:
 * cheap at night and around noon, dear in the morning and the evening.
 */
function dayPrices(dayOffset, seed) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() + dayOffset);
  return Array.from({ length: 24 }, (_, h) => {
    const morning = Math.exp(-((h - 8) ** 2) / 3) * 0.08;
    const evening = Math.exp(-((h - 18.5) ** 2) / 4) * 0.15;
    const noon = -Math.exp(-((h - 13) ** 2) / 5) * 0.09;
    const night = -Math.exp(-((h - 3.5) ** 2) / 4) * 0.06;
    const wobble = Math.sin(h * 1.7 + seed) * 0.012;
    const total = Math.round((0.275 + morning + evening + noon + night + wobble) * 10000) / 10000;
    return { startsAt: new Date(start.getTime() + h * 3600e3).toISOString(), total };
  });
}

/** device id → [name, area, model, entities: [entity_id, state, attributes]] */
function devices() {
  const now = Date.now();
  const ago = (m) => new Date(now - m * 60e3).toISOString();
  // An input_datetime's state, "YYYY-MM-DD HH:MM:SS" in local time, `days` from today.
  const stamp = (days, h, m) => {
    const d = new Date(now + days * 864e5);
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(h)}:${p(m)}:00`;
  };
  const sensor = (id, [dc, unit, v], name, extra = {}) => [
    id,
    String(v),
    { friendly_name: name, device_class: dc, unit_of_measurement: unit, state_class: "measurement", ...extra },
  ];
  const ct = { supported_color_modes: ["color_temp"], color_mode: "color_temp", min_color_temp_kelvin: 2200, max_color_temp_kelvin: 6500 };
  const rgb = { supported_color_modes: ["hs", "color_temp"], color_mode: "hs", min_color_temp_kelvin: 2000, max_color_temp_kelvin: 6500 };
  const dim = { supported_color_modes: ["brightness"], color_mode: "brightness" };
  const climate = (name, cur, target, action, hum) => ({
    friendly_name: name,
    current_temperature: cur,
    temperature: target,
    current_humidity: hum,
    hvac_modes: ["off", "heat", "auto"],
    hvac_action: action,
    preset_modes: ["comfort", "eco", "away", "boost"],
    preset_mode: "comfort",
    min_temp: 5,
    max_temp: 28,
    target_temp_step: 0.5,
    supported_features: 401,
  });
  return {
    // Living room
    living_ceiling: ["Ceiling Light", "living_room", "Hue White Ambiance", [["light.living_ceiling", "on", { friendly_name: "Ceiling Light", brightness: 180, color_temp_kelvin: 3000, ...ct }]]],
    floor_lamp: ["Floor Lamp", "living_room", "Hue Go", [["light.floor_lamp", "on", { friendly_name: "Floor Lamp", brightness: 140, hs_color: [28, 70], ...rgb }]]],
    living_plan: ["Heating plan", "living_room", "Schedule", [["schedule.living_room_heating", "on", { friendly_name: "Heating plan", icon: "mdi:calendar-clock", editable: true }]]],
    living_fan: ["Fan", "living_room", "Tower fan", [["fan.living_room", "on", { friendly_name: "Fan", percentage: 60, percentage_step: 1, preset_mode: null, preset_modes: ["auto", "sleep", "nature", "turbo"], oscillating: true, direction: "forward", supported_features: 63 }]]],
    tv_strip: ["TV Lightstrip", "living_room", "Hue Lightstrip", [["light.tv_strip", "off", { friendly_name: "TV Lightstrip", hs_color: [265, 60], ...rgb }]]],
    living_speaker: ["Living Room Speaker", "living_room", "Sonos Era 100", [["media_player.living_room", "playing", {
      friendly_name: "Living Room", media_title: "Golden Hour", media_artist: "The Northern Lakes", media_album_name: "Summer Tapes",
      media_content_type: "music", media_duration: 214, media_position: 63, media_position_updated_at: ago(0),
      volume_level: 0.35, is_volume_muted: false, source: "Radio", source_list: ["Radio", "Line-in", "TV"], shuffle: false, repeat: "off",
      supported_features: 152511 | 524288, group_members: ["media_player.living_room"],
    }]]],
    living_tv: ["Living Room TV", "living_room", "OLED 55", [["media_player.living_room_tv", "off", { friendly_name: "TV", source_list: ["HDMI 1", "Streaming", "Live TV"], supported_features: 20413 }]]],
    living_blinds: ["Living Room Blinds", "living_room", "Shutter motor", [["cover.living_room", "open", { friendly_name: "Living Room Blinds", current_position: 70, device_class: "shutter", supported_features: 15 }]]],
    living_thermostat: ["Living Room Thermostat", "living_room", "Radiator thermostat", [
      ["climate.living_room", "heat", climate("Living Room", 21.4, 21.5, "heating", 46)],
      ["binary_sensor.living_room_heat_call", "on", { friendly_name: "Heat call", device_class: "heat" }],
      sensor("sensor.living_thermostat_battery", B(64), "Living Room Thermostat Battery", { entity_category: "diagnostic" }),
    ]],
    living_climate: ["Living Room Sensor", "living_room", "Temperature & humidity sensor", [
      sensor("sensor.living_room_temperature", T(21.4), "Living Room Temperature"),
      sensor("sensor.living_room_humidity", H(46), "Living Room Humidity"),
      sensor("sensor.living_room_co2", C(880), "Living Room CO₂"),
      sensor("sensor.living_room_pm25", ["pm25", "µg/m³", 6], "Living Room PM2.5"),
      sensor("sensor.living_sensor_battery", B(82), "Living Room Sensor Battery"),
    ]],
    living_window: ["Terrace Door", "living_room", "Contact sensor", [
      ["binary_sensor.terrace_door", "off", { friendly_name: "Terrace Door", device_class: "door" }],
      sensor("sensor.terrace_door_battery", B(91), "Terrace Door Battery"),
    ]],
    living_motion: ["Living Room Presence", "living_room", "mmWave sensor", [["binary_sensor.living_room_presence", "on", { friendly_name: "Living Room Presence", device_class: "occupancy" }]]],
    tv_plug: ["TV Plug", "living_room", "Smart plug", [
      ["switch.tv_plug", "on", { friendly_name: "TV Plug", device_class: "outlet" }],
      sensor("sensor.tv_plug_power", W(4), "TV Plug Power"),
    ]],

    // Kitchen
    kitchen_light: ["Kitchen Light", "kitchen", "Ceiling panel", [["light.kitchen", "on", { friendly_name: "Kitchen", brightness: 230, color_temp_kelvin: 4000, ...ct }]]],
    kitchen_music: ["Kitchen Speaker", "kitchen", "Sonos One", [["media_player.kitchen", "idle", {
      friendly_name: "Kitchen", volume_level: 0.25, supported_features: 152511 | 524288 }]]],
    counter_light: ["Counter Light", "kitchen", "LED strip", [["light.kitchen_counter", "off", { friendly_name: "Counter", ...dim }]]],
    // A voice speaker with timers: a timer_list entity counts the running ones (HA 2026.12).
    kitchen_speaker: ["Kitchen Speaker", "kitchen", "Voice satellite", [["timer_list.kitchen", "1", { friendly_name: "Kitchen Timers" }]]],
    kitchen_climate: ["Kitchen Sensor", "kitchen", "Temperature & humidity sensor", [
      sensor("sensor.kitchen_temperature", T(21.9), "Kitchen Temperature"),
      sensor("sensor.kitchen_humidity", H(51), "Kitchen Humidity"),
    ]],
    kitchen_leak: ["Sink Leak Sensor", "kitchen", "Water leak sensor", [
      ["binary_sensor.kitchen_leak", "off", { friendly_name: "Under the sink", device_class: "moisture" }],
      sensor("sensor.kitchen_leak_battery", B(77), "Sink Leak Sensor Battery"),
    ]],
    dishwasher: ["Dishwasher", "kitchen", "Dishwasher 60 cm", [
      ["sensor.dishwasher_state", "run", { friendly_name: "Dishwasher", device_class: "enum", options: ["off", "ready", "run", "finished"] }],
      ["sensor.dishwasher_remaining", "47", { friendly_name: "Dishwasher remaining", unit_of_measurement: "min", device_class: "duration" }],
      sensor("sensor.dishwasher_power", W(1850), "Dishwasher Power"),
    ]],
    fridge: ["Fridge", "kitchen", "Fridge plug", [sensor("sensor.fridge_power", W(68), "Fridge Power")]],

    // Bedroom
    bedroom_light: ["Bedroom Light", "bedroom", "Ceiling light", [["light.bedroom", "off", { friendly_name: "Bedroom", color_temp_kelvin: 2700, ...ct }]]],
    bedroom_speaker: ["Bedroom Speaker", "bedroom", "Sonos One", [["media_player.bedroom", "off", {
      friendly_name: "Bedroom", volume_level: 0.2, supported_features: 152511 | 524288 }]]],
    bedside: ["Bedside Lamp", "bedroom", "Table lamp", [["light.bedside", "off", { friendly_name: "Bedside", hs_color: [30, 60], ...rgb }]]],
    bedroom_thermostat: ["Bedroom Thermostat", "bedroom", "Radiator thermostat", [["climate.bedroom", "heat", climate("Bedroom", 18.6, 18.5, "idle", 54)]]],
    // An air conditioner, for the fan speed and the swing (both axes).
    bedroom_ac: ["Bedroom AC", "bedroom", "Split air conditioner", [["climate.bedroom_ac", "cool", {
      friendly_name: "Bedroom AC",
      current_temperature: 24.1,
      temperature: 22,
      hvac_modes: ["off", "cool", "heat", "dry", "fan_only", "auto"],
      hvac_action: "cooling",
      fan_modes: ["auto", "low", "medium", "high"],
      fan_mode: "auto",
      swing_modes: ["off", "on", "top", "middle", "bottom"],
      swing_mode: "on",
      swing_horizontal_modes: ["off", "on", "left", "center", "right"],
      swing_horizontal_mode: "off",
      min_temp: 16,
      max_temp: 30,
      target_temp_step: 0.5,
      // target temperature, fan mode, swing, swing horizontal, turn off/on
      supported_features: 1 | 8 | 32 | 512 | 128 | 256,
    }]]],
    bedroom_climate: ["Bedroom Sensor", "bedroom", "Temperature & humidity sensor", [
      sensor("sensor.bedroom_temperature", T(18.6), "Bedroom Temperature"),
      sensor("sensor.bedroom_humidity", H(54), "Bedroom Humidity"),
      sensor("sensor.bedroom_co2", C(760), "Bedroom CO₂"),
    ]],
    bedroom_window: ["Bedroom Window", "bedroom", "Contact sensor", [
      ["binary_sensor.bedroom_window", "on", { friendly_name: "Bedroom Window", device_class: "window" }],
      sensor("sensor.bedroom_window_battery", B(12), "Bedroom Window Battery"),
    ]],
    bedroom_blinds: ["Bedroom Blinds", "bedroom", "Shutter motor", [["cover.bedroom", "closed", { friendly_name: "Bedroom Blinds", current_position: 0, device_class: "shutter", supported_features: 15 }]]],
    bedroom_purifier: ["Air Purifier", "bedroom", "Air purifier", [
      ["fan.bedroom_purifier", "on", { friendly_name: "Air Purifier", icon: "mdi:air-purifier", percentage: null, percentage_step: 25, preset_mode: "auto", preset_modes: ["auto", "sleep", "allergy", "turbo"], supported_features: 57 }],
      sensor("sensor.bedroom_purifier_pm25", ["pm25", "µg/m³", 8], "Air Purifier PM2.5"),
      sensor("sensor.bedroom_purifier_filter", [undefined, "%", 62], "Air Purifier Filter"),
    ]],
    humidifier: ["Humidifier", "bedroom", "Humidifier", [["humidifier.bedroom", "off", { friendly_name: "Humidifier", humidity: 50, current_humidity: 54, min_humidity: 30, max_humidity: 70, mode: "normal", available_modes: ["normal", "eco", "sleep"], device_class: "humidifier", supported_features: 1 }]]],

    // Leo's room
    kids_light: ["Leo's Light", "kids_room", "Ceiling light", [["light.kids_room", "on", { friendly_name: "Leo's Room", brightness: 110, hs_color: [190, 50], ...rgb }]]],
    kids_thermostat: ["Leo's Thermostat", "kids_room", "Radiator thermostat", [["climate.kids_room", "heat", climate("Leo's Room", 20.2, 20.5, "heating", 49)]]],
    kids_climate: ["Leo's Sensor", "kids_room", "Temperature & humidity sensor", [
      sensor("sensor.kids_room_temperature", T(20.2), "Leo's Room Temperature"),
      sensor("sensor.kids_room_humidity", H(49), "Leo's Room Humidity"),
      sensor("sensor.kids_room_co2", C(1390), "Leo's Room CO₂"),
    ]],

    // Office
    desk_lamp: ["Desk Lamp", "office", "Desk lamp", [["light.desk", "on", { friendly_name: "Desk Lamp", brightness: 200, color_temp_kelvin: 4500, ...ct }]]],
    office_thermostat: ["Office Thermostat", "office", "Radiator thermostat", [["climate.office", "auto", climate("Office", 20.8, 21, "idle", 44)]]],
    office_climate: ["Office Sensor", "office", "Temperature & humidity sensor", [
      sensor("sensor.office_temperature", T(20.8), "Office Temperature"),
      sensor("sensor.office_humidity", H(44), "Office Humidity"),
      sensor("sensor.office_co2", C(620), "Office CO₂"),
    ]],
    office_plug: ["Desk Plug", "office", "Smart plug", [
      ["switch.desk_plug", "on", { friendly_name: "Desk Plug", device_class: "outlet" }],
      sensor("sensor.desk_plug_power", W(86), "Desk Power"),
    ]],

    // Bathroom
    bathroom_light: ["Bathroom Light", "bathroom", "Ceiling light", [["light.bathroom", "off", { friendly_name: "Bathroom", ...dim }]]],
    // A dehumidifier without modes: the card's modes row is Off and On (#84).
    bathroom_dehumidifier: ["Dehumidifier", "bathroom", "Dehumidifier", [["humidifier.bathroom", "on", { friendly_name: "Dehumidifier", humidity: 55, current_humidity: 63, min_humidity: 35, max_humidity: 80, action: "drying", device_class: "dehumidifier", supported_features: 0 }]]],
    bathroom_climate: ["Bathroom Sensor", "bathroom", "Temperature & humidity sensor", [
      sensor("sensor.bathroom_temperature", T(22.6), "Bathroom Temperature"),
      sensor("sensor.bathroom_humidity", H(63), "Bathroom Humidity"),
    ]],
    bathroom_fan: ["Bathroom Fan", "bathroom", "Ventilation fan", [["fan.bathroom", "off", { friendly_name: "Bathroom Fan", percentage: 0, percentage_step: 100 / 3, preset_modes: ["auto", "boost"], supported_features: 9 }]]],
    bathroom_leak: ["Bathroom Leak Sensor", "bathroom", "Water leak sensor", [
      ["binary_sensor.bathroom_leak", "off", { friendly_name: "Behind the washbasin", device_class: "moisture" }],
      sensor("sensor.bathroom_leak_battery", B(58), "Bathroom Leak Sensor Battery"),
    ]],

    // Hallway
    hallway_light: ["Hallway Light", "hallway", "Ceiling light", [["light.hallway", "off", { friendly_name: "Hallway", ...dim }]]],
    front_door: ["Front Door", "hallway", "Smart lock", [
      ["lock.front_door", "locked", { friendly_name: "Front Door", supported_features: 1 }],
      ["binary_sensor.front_door", "off", { friendly_name: "Front Door", device_class: "door" }],
      sensor("sensor.front_door_battery", B(43), "Front Door Battery"),
    ]],
    // A video doorbell at the front door, with the lock to open it.
    front_doorbell: ["Front Door Camera", "hallway", "Video doorbell", [
      ["camera.front_door", "idle", { friendly_name: "Front Door", entity_picture: CAMERA_SCENES.front, supported_features: 2 }],
      ["event.front_door_ding", ago(132), { friendly_name: "Front Door Ding", device_class: "doorbell", event_type: "ding", event_types: ["ding"] }],
      ["event.front_door_package", ago(270), { friendly_name: "Front Door Package", event_type: "package", event_types: ["package"] }],
      ["binary_sensor.front_door_person", "off", { friendly_name: "Front Door Person", device_class: "occupancy" }],
      sensor("sensor.front_door_camera_battery", B(82), "Front Door Camera Battery"),
    ]],
    alarm: ["Alarm Panel", "hallway", "Alarm panel", [["alarm_control_panel.home", "disarmed", {
      friendly_name: "House", supported_features: 63, code_format: "number", code_arm_required: false, changed_by: null,
    }]]],
    smoke_hall: ["Smoke Detector", "hallway", "Smoke detector", [
      ["binary_sensor.smoke_hallway", "off", { friendly_name: "Smoke Detector", device_class: "smoke" }],
      sensor("sensor.smoke_hallway_battery", B(8), "Smoke Detector Battery"),
    ]],

    // Utility room
    washer: ["Washing Machine", "utility", "Washer 9 kg", [
      ["sensor.washer_state", "run", { friendly_name: "Washing Machine", device_class: "enum", options: ["off", "ready", "run", "finished"] }],
      ["sensor.washer_remaining", "38", { friendly_name: "Washer remaining", unit_of_measurement: "min", device_class: "duration" }],
      ["sensor.washer_progress", "62", { friendly_name: "Washer progress", unit_of_measurement: "%" }],
      sensor("sensor.washer_power", W(420), "Washer Power"),
    ]],
    dryer: ["Dryer", "utility", "Heat-pump dryer", [
      ["sensor.dryer_state", "ready", { friendly_name: "Dryer", device_class: "enum", options: ["off", "ready", "run", "finished"] }],
      ["sensor.dryer_remaining", "0", { friendly_name: "Dryer remaining", unit_of_measurement: "min", device_class: "duration" }],
      ["sensor.dryer_progress", "0", { friendly_name: "Dryer progress", unit_of_measurement: "%" }],
      sensor("sensor.dryer_power", W(2), "Dryer Power"),
    ]],
    utility_leak: ["Utility Leak Sensor", "utility", "Water leak sensor", [
      ["binary_sensor.utility_leak", "off", { friendly_name: "Next to the washer", device_class: "moisture" }],
      sensor("sensor.utility_leak_battery", B(96), "Utility Leak Sensor Battery"),
    ]],
    water_valve: ["Main Water Valve", "utility", "Motorised valve", [["valve.main_water", "open", { friendly_name: "Main water", device_class: "water", supported_features: 3 }]]],
    // Plants with soil moisture sensors for the plant card, two of them on a valve
    ...Object.fromEntries([
      ["basil", "Basil", "kitchen", 12, "mdi:leaf"],
      ["chili", "Chili", "kitchen", 38, "mdi:chili-mild"],
      ["monstera", "Monstera", "living_room", 48, "mdi:sprout"],
      ["calathea", "Calathea", "living_room", 31, "mdi:leaf-circle-outline"],
      ["fern", "Boston fern", "bathroom", 24, "mdi:leaf-maple"],
      ["orchid", "Orchid", "bedroom", 63, "mdi:flower-tulip-outline"],
      ["tomatoes", "Tomatoes", "garden", 27, "mdi:fruit-cherries"],
      ["lemon", "Lemon tree", "garden", 44, "mdi:fruit-citrus"],
      ["strawberries", "Strawberries", "garden", 55, "mdi:fruit-grapes-outline"],
    ].map(([key, name, area, moisture, icon]) => [`plant_${key}`, [`${name} sensor`, area, "Soil moisture sensor", [
      [`sensor.${key}_moisture`, String(moisture), { friendly_name: name, device_class: "moisture", unit_of_measurement: "%", state_class: "measurement", icon }],
      // A few measure more, for the card's `readings`.
      ...(({ basil: [6200, 940], monstera: [4200, 2350], fern: [820, 610] })[key] ?? []).map((v, i) => (i
        ? [`sensor.${key}_nutrients`, String(v), { friendly_name: `${name} nutrients`, device_class: "conductivity", unit_of_measurement: "μS/cm", state_class: "measurement" }]
        : [`sensor.${key}_light`, String(v), { friendly_name: `${name} light`, device_class: "illuminance", unit_of_measurement: "lx", state_class: "measurement" }])),
    ]]])),
    garden_valves: ["Garden Irrigation", "garden", "Irrigation controller", [
      ["valve.tomatoes_drip", "closed", { friendly_name: "Tomato drip line", device_class: "water", supported_features: 3 }],
      ["valve.lemon_drip", "open", { friendly_name: "Lemon tree drip line", device_class: "water", supported_features: 3, end_time: new Date(now + 4 * 60e3).toISOString() }],
      ["valve.garden_zone", "closed", { friendly_name: "Garden zone", device_class: "water", supported_features: 3 }],
    ]],
    // The irrigation card's own: a valve and a timer for each zone, and the guards.
    irrigation: ["Sprinklers", "garden", "Irrigation controller", [["lawn", "Lawn", "0:20:00"], ["raised_bed", "Raised bed", "0:15:00"], ["hedge", "Hedge", "0:12:00"], ["greenhouse", "Greenhouse", "0:08:00"]].flatMap(([key, name, duration]) => [
      [`valve.${key}`, "closed", { friendly_name: name, device_class: "water", supported_features: 3 }],
      [`timer.${key}`, "idle", { friendly_name: `Irrigation ${name}`, duration, icon: "mdi:sprinkler-variant" }],
      [`automation.irrigation_${key}`, "on", { friendly_name: `Irrigation: time limit ${name}`, id: `m3_irrigation_valve_${key}` }],
    ])],
    mower: ["Mower", "garden", "Robot mower", [
      ["lawn_mower.garden", "mowing", { friendly_name: "Mower", supported_features: 7 }],
      ["switch.mower_plan", "on", { friendly_name: "Mower plan", icon: "mdi:calendar-clock" }],
      ["sensor.mower_progress", "46", { friendly_name: "Mower progress", unit_of_measurement: "%" }],
      sensor("sensor.mower_battery", B(68), "Mower battery"),
      ["sensor.mower_next", new Date(now + 18 * 3600e3).toISOString(), { friendly_name: "Mower next start", device_class: "timestamp" }],
    ]],
    robo: ["Robo", "utility", "Robot vacuum", [["vacuum.robo", "docked", {
      friendly_name: "Robo", battery_level: 100, fan_speed: "balanced", fan_speed_list: ["quiet", "balanced", "turbo", "max"], status: "Charging", supported_features: 30588,
    }], sensor("sensor.robo_cleaning_area", ["area", "m²", 0], "Robo Cleaning Area")]],

    // Garden and garage
    garden_light: ["Garden Lights", "garden", "Outdoor spots", [["light.garden", "off", { friendly_name: "Garden", ...dim }]]],
    // A patio door with a keypad lock (any four digits open it in the demo) and
    // a gate whose latch can be pulled.
    patio_door: ["Patio Door", "garden", "Keypad lock", [
      ["lock.patio_door", "unlocked", { friendly_name: "Patio Door", supported_features: 0, code_format: "^\\d{4}$" }],
      sensor("sensor.patio_door_battery", B(14), "Patio Door Battery"),
    ]],
    garden_gate: ["Garden Gate", "garden", "Gate lock", [
      ["lock.garden_gate", "locked", { friendly_name: "Garden Gate", supported_features: 1 }],
    ]],
    garden_camera: ["Garden Camera", "garden", "Outdoor camera", [
      ["camera.garden", "idle", { friendly_name: "Garden", entity_picture: CAMERA_SCENES.garden, supported_features: 2 }],
      ["binary_sensor.garden_motion", "off", { friendly_name: "Garden Motion", device_class: "motion" }],
    ]],
    driveway_camera: ["Driveway Camera", "garage", "Outdoor camera", [
      ["camera.driveway", "idle", { friendly_name: "Driveway", entity_picture: CAMERA_SCENES.drive, supported_features: 2 }],
      ["binary_sensor.driveway_motion", "off", { friendly_name: "Driveway Motion", device_class: "motion" }],
      // The gate's opener: the driveway camera's second door beside the garden gate.
      ["button.driveway_gate", "unknown", { friendly_name: "Driveway Gate" }],
    ]],
    outdoor: ["Weather Station", "garden", "Outdoor sensor", [
      sensor("sensor.outdoor_temperature", T(11.8), "Outdoor Temperature"),
      sensor("sensor.outdoor_humidity", H(72), "Outdoor Humidity"),
    ]],
    garage_door: ["Garage Door", "garage", "Door opener", [["cover.garage_door", "closed", { friendly_name: "Garage Door", device_class: "garage", current_position: 0, supported_features: 3 }]]],
    wallbox: ["Wallbox", "garage", "11 kW charger", [
      ["switch.wallbox", "on", { friendly_name: "Wallbox charging" }],
      sensor("sensor.wallbox_power", W(0), "Wallbox Power"),
    ]],

    // Energy system
    inverter: ["Inverter", "garage", "Hybrid inverter 8 kW", [
      sensor("sensor.solar_power", W(0), "Solar Power"),
      sensor("sensor.grid_power", W(0), "Grid Power"),
      sensor("sensor.house_power", W(0), "House Power"),
      sensor("sensor.battery_power", W(0), "Battery Power"),
      ["sensor.battery_soc", "64", { friendly_name: "Home Battery", device_class: "battery", unit_of_measurement: "%", state_class: "measurement" }],
      ["sensor.grid_import", "6214.3", { friendly_name: "Grid import", device_class: "energy", unit_of_measurement: "kWh", state_class: "total_increasing" }],
      ["sensor.grid_export", "2418.9", { friendly_name: "Grid export", device_class: "energy", unit_of_measurement: "kWh", state_class: "total_increasing" }],
      ["sensor.solar_energy", "7932.6", { friendly_name: "Solar production", device_class: "energy", unit_of_measurement: "kWh", state_class: "total_increasing" }],
      ["sensor.battery_energy_out", "1688.2", { friendly_name: "Battery discharge", device_class: "energy", unit_of_measurement: "kWh", state_class: "total_increasing" }],
      ["sensor.gas_energy", "9320.4", { friendly_name: "Gas", device_class: "energy", unit_of_measurement: "kWh", state_class: "total_increasing" }],
      ["sensor.heat_pump_energy", "3105.8", { friendly_name: "Heat pump", device_class: "energy", unit_of_measurement: "kWh", state_class: "total_increasing" }],
      ["sensor.battery_energy_in", "1801.5", { friendly_name: "Battery charge", device_class: "energy", unit_of_measurement: "kWh", state_class: "total_increasing" }],
    ]],

    // People's phones (batteries) and remotes
    remote: ["Living Room Remote", "living_room", "Remote", [sensor("sensor.living_remote_battery", B(27), "Remote Battery")]],

    // The car, charging in the garage
    car: ["Family Car", "garage", "Compact EV 58 kWh", [
      ["sensor.car_battery", "64", { friendly_name: "Car Battery", device_class: "battery", unit_of_measurement: "%", state_class: "measurement" }],
      ["sensor.car_range", "268", { friendly_name: "Car Range", device_class: "distance", unit_of_measurement: "km", state_class: "measurement" }],
      ["binary_sensor.car_charging", "off", { friendly_name: "Car Charging", device_class: "battery_charging" }],
      ["binary_sensor.car_plugged", "on", { friendly_name: "Car Plugged In", device_class: "plug" }],
      ["sensor.car_charge_power", "0", { friendly_name: "Car Charge Power", device_class: "power", unit_of_measurement: "kW", state_class: "measurement" }],
      ["sensor.car_charge_limit", "80", { friendly_name: "Car Charge Limit", unit_of_measurement: "%" }],
      ["lock.car", "locked", { friendly_name: "Car Doors", supported_features: 0 }],
      ["device_tracker.car", "home", { friendly_name: "Car Location", source_type: "gps" }],
      sensor("sensor.car_tyre_front_left", ["pressure", "bar", 2.4], "Tyre front left"),
      ["sensor.car_odometer", "18342", { friendly_name: "Odometer", device_class: "distance", unit_of_measurement: "km", state_class: "total_increasing" }],
    ]],

    // A 3D printer in the office
    printer: ["3D Printer", "office", "Desktop 3D printer", [
      ["sensor.printer_status", "printing", { friendly_name: "3D Printer", device_class: "enum", options: ["idle", "printing", "paused", "finished", "error"] }],
      ["sensor.printer_progress", "42", { friendly_name: "Print Progress", unit_of_measurement: "%" }],
      ["sensor.printer_remaining", "64", { friendly_name: "Print Remaining", unit_of_measurement: "min", device_class: "duration" }],
      ["sensor.printer_job", "Plant pot.3mf", { friendly_name: "Print Job" }],
      ["sensor.printer_layer", "118", { friendly_name: "Current Layer" }],
      ["sensor.printer_total_layers", "280", { friendly_name: "Total Layers" }],
      sensor("sensor.printer_nozzle_temperature", T(219), "Nozzle"),
      sensor("sensor.printer_bed_temperature", T(60), "Bed"),
      // A `number.*` entity, the one that actually sets the target: the
      // nozzle's tile becomes tappable because of it. The bed's target stays
      // a plain read-only sensor, to show the two side by side.
      ["number.printer_nozzle_target_temperature", "220", { friendly_name: "Nozzle Target", min: 0, max: 300, step: 1, mode: "slider", unit_of_measurement: "°C" }],
      sensor("sensor.printer_bed_target_temperature", T(60), "Bed Target"),
      // An enclosed printer's heated chamber, also settable.
      sensor("sensor.printer_chamber_temperature", T(38), "Chamber"),
      ["number.printer_chamber_target_temperature", "40", { friendly_name: "Chamber Target", min: 0, max: 60, step: 1, mode: "slider", unit_of_measurement: "°C" }],
    ]],

    // The aquarium in Leo's room
    aquarium: ["Aquarium", "kids_room", "Aquarium 120 l", [
      sensor("sensor.aquarium_temperature", T(25.3), "Aquarium Water"),
      ["switch.aquarium_light", "on", { friendly_name: "Aquarium Light" }],
      ["switch.aquarium_moonlight", "off", { friendly_name: "Moonlight" }],
      ["switch.aquarium_pump", "on", { friendly_name: "Aquarium Pump" }],
      ["switch.aquarium_heater", "off", { friendly_name: "Aquarium Heater" }],
      sensor("sensor.aquarium_heater_power", W(0), "Heater Power"),
      ["sensor.aquarium_ph", "7.1", { friendly_name: "pH", state_class: "measurement" }],
      ["switch.aquarium_co2", "on", { friendly_name: "CO2" }],
      // Fed yesterday evening, cleaned three days ago: the care list's two states.
      ["input_datetime.aquarium_fed", stamp(-1, 18, 10), { friendly_name: "Fed", has_date: true, has_time: true }],
      ["input_datetime.aquarium_cleaned", stamp(-3, 17, 40), { friendly_name: "Cleaned", has_date: true, has_time: true }],
    ]],

    // The TV remote
    // A Google TV, as the Android TV Remote integration reports it: no
    // activity list, the running app's package as the current activity.
    tv_remote: ["Google TV", "living_room", "Google TV Streamer", [["remote.living_room_tv", "on", {
      friendly_name: "Google TV", current_activity: "com.netflix.ninja", activity_list: [], supported_features: 4,
    }]]],

    // Router, the network and what is on it (all addresses made up)
    router: ["Router", "hallway", "Fibre router", [
      ["binary_sensor.router_online", "on", { friendly_name: "Internet", device_class: "connectivity" }],
      ["sensor.router_online_since", new Date(Date.now() - 9 * 86400e3).toISOString(), { friendly_name: "Online since", device_class: "timestamp" }],
      ["sensor.router_connection", "Fibre", { friendly_name: "Connection" }],
      ["sensor.router_ping", "18", { friendly_name: "Ping", unit_of_measurement: "ms", device_class: "duration", state_class: "measurement" }],
      ["sensor.router_download", "412000000", { friendly_name: "Download", unit_of_measurement: "bit/s", state_class: "measurement" }],
      ["sensor.router_upload", "98000000", { friendly_name: "Upload", unit_of_measurement: "bit/s", state_class: "measurement" }],
    ]],

    // Motion sensors for the occupancy card
    kitchen_motion: ["Kitchen Motion", "kitchen", "Motion sensor", [["binary_sensor.kitchen_motion", "off", { friendly_name: "Kitchen Motion", device_class: "motion" }]]],
    hallway_motion: ["Hallway Motion", "hallway", "Motion sensor", [["binary_sensor.hallway_motion", "on", { friendly_name: "Hallway Motion", device_class: "motion" }]]],
    office_presence: ["Office Presence", "office", "mmWave sensor", [["binary_sensor.office_presence", "on", { friendly_name: "Office Presence", device_class: "occupancy" }]]],

    // Energy counters per appliance, and a day/night tariff
    meter: ["Energy Meter", "utility", "Smart meter", [
      ["sensor.energy_day", "4310.2", { friendly_name: "Day tariff", device_class: "energy", unit_of_measurement: "kWh", state_class: "total_increasing" }],
      ["sensor.energy_night", "1904.1", { friendly_name: "Night tariff", device_class: "energy", unit_of_measurement: "kWh", state_class: "total_increasing" }],
      ["sensor.price_day", "0.34", { friendly_name: "Day price", unit_of_measurement: "EUR/kWh" }],
      ["sensor.price_night", "0.24", { friendly_name: "Night price", unit_of_measurement: "EUR/kWh" }],
      ["select.tariff", "HT", { friendly_name: "Tariff", options: ["HT", "NT"] }],
      (() => {
        const today = dayPrices(0, 1);
        const tomorrow = dayPrices(1, 4);
        const current = today[new Date().getHours()].total;
        return ["sensor.electricity_price", String(current), { friendly_name: "Electricity price", unit_of_measurement: "EUR/kWh", device_class: "monetary", today, tomorrow }];
      })(),
      ["sensor.wallbox_energy", "2210.4", { friendly_name: "Wallbox", device_class: "energy", unit_of_measurement: "kWh", state_class: "total_increasing" }],
      ["sensor.washer_energy", "312.8", { friendly_name: "Washing Machine", device_class: "energy", unit_of_measurement: "kWh", state_class: "total_increasing" }],
      ["sensor.dishwasher_energy", "401.5", { friendly_name: "Dishwasher", device_class: "energy", unit_of_measurement: "kWh", state_class: "total_increasing" }],
      ["sensor.dryer_energy", "188.0", { friendly_name: "Dryer", device_class: "energy", unit_of_measurement: "kWh", state_class: "total_increasing" }],
      ["sensor.fridge_energy", "512.3", { friendly_name: "Fridge", device_class: "energy", unit_of_measurement: "kWh", state_class: "total_increasing" }],
      ["sensor.office_energy", "276.9", { friendly_name: "Office", device_class: "energy", unit_of_measurement: "kWh", state_class: "total_increasing" }],
      ["sensor.tv_energy", "144.2", { friendly_name: "TV", device_class: "energy", unit_of_measurement: "kWh", state_class: "total_increasing" }],
    ]],
  };
}

/** Entities that belong to no device: people, weather, the sun, lists, helpers. */
function loose() {
  const now = Date.now();
  const ago = (m) => new Date(now - m * 60e3).toISOString();
  // An input_datetime's state, "YYYY-MM-DD HH:MM:SS" in local time, `min` minutes ago.
  const at = (min) => {
    const d = new Date(now - min * 60e3);
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:00`;
  };
  const hours = new Date(now).getHours();
  return [
    // The two cats' helpers for the pet card: fed this morning, the litter
    // box done last night, fresh water a day ago, a deep clean a month back.
    ["input_datetime.cats_fed", at(Math.max(5, (hours - 7) * 60 + 10)), { friendly_name: "Cats fed", has_date: true, has_time: true }],
    ["input_datetime.cats_litter", at(13 * 60), { friendly_name: "Litter box", has_date: true, has_time: true }],
    ["input_datetime.cats_water", at(22 * 60), { friendly_name: "Cats' water", has_date: true, has_time: true }],
    ["input_datetime.cats_clean", at(34 * 1440), { friendly_name: "Litter deep clean", has_date: true, has_time: true }],
    ["input_number.cat_food", "13", { friendly_name: "Cat food", min: 0, max: 60, step: 1, unit_of_measurement: "cans", icon: "mdi:food-variant" }],
    ["person.alex", "home", { friendly_name: "Alex", entity_picture: null }],
    ["person.mia", "home", { friendly_name: "Mia", entity_picture: null }],
    ["person.leo", "School", { friendly_name: "Leo", entity_picture: null }],
    ["weather.home", "partlycloudy", {
      friendly_name: "Home", temperature: 11.8, humidity: 72, wind_speed: 14, wind_bearing: 240, pressure: 1014, uv_index: 2,
      temperature_unit: "°C", wind_speed_unit: "km/h", pressure_unit: "hPa", precipitation_unit: "mm", supported_features: 3,
    }],
    // Invented, in the warning card's own form (another source than DWD or MeteoAlarm).
    ["sensor.weather_warnings", "3", { friendly_name: "Weather warnings", icon: "mdi:cloud-alert-outline", source: "Weather service", area: "Riverside", last_update: ago(4), alerts: [
      { event: "Severe thunderstorm", kind: "thunder", level: 3, of: 4, lang: "en", start: ago(40), end: ago(-102), text: "Severe thunderstorms approach from the southwest, with heavy rain and gusts of up to 85 km/h.", advice: "Handlungsempfehlungen: Stay indoors; Close windows and doors; Secure loose objects; Keep away from trees" },
      { event: "Gale-force gusts", kind: "wind", level: 2, of: 4, lang: "en", start: ago(-282), end: ago(-942), text: "Gusts of around 65 km/h from the west.", advice: "Handlungsempfehlungen: Secure loose objects; Watch out for falling branches" },
      { event: "Fog", kind: "fog", level: 1, of: 4, lang: "en", start: ago(90), end: ago(-50), text: "Visibility below 150 m in places." },
    ] }],
    ["sun.sun", "above_horizon", { friendly_name: "Sun", next_rising: new Date(now + 16 * 3600e3).toISOString(), next_setting: new Date(now + 4 * 3600e3).toISOString() }],
    ["todo.shopping", "4", { friendly_name: "Shopping list", supported_features: 15 }],
    ["sensor.waste_paper", "2", { friendly_name: "Paper", icon: "mdi:newspaper-variant-outline", unit_of_measurement: "d" }],
    ["sensor.waste_organic", "5", { friendly_name: "Organic", icon: "mdi:leaf", unit_of_measurement: "d" }],
    ["sensor.waste_residual", "9", { friendly_name: "Residual", icon: "mdi:trash-can-outline", unit_of_measurement: "d" }],
    ["sensor.waste_recycling", "1", { friendly_name: "Recycling", icon: "mdi:recycle", unit_of_measurement: "d" }],
    // A stop's live departures, shaped like the Berlin Transport integration's; the sim keeps them moving.
    ["sensor.market_square", "", { friendly_name: "Market Square", icon: "mdi:bus", departures: [] }],
    ["sensor.central_station", "", { friendly_name: "Central Station", icon: "mdi:train", next_departures: [] }],
    ["automation.bedroom_shading", "on", { friendly_name: "Bedroom shading", icon: "mdi:robot", last_triggered: ago(240) }],
    ["automation.irrigation_plan", "on", { friendly_name: "Irrigation: plan", id: "m3_irrigation_plan_input_datetime_irrigation" }],
    ["input_datetime.irrigation", "06:00:00", { friendly_name: "Irrigation plan", has_date: false, has_time: true, hour: 6, minute: 0, second: 0 }],
    ["automation.mower_hold", "on", { friendly_name: "Mower: do not mow", id: "m3_mower_lawn_mower_garden" }],
    ["input_datetime.mower_pause", "1970-01-01 00:00:00", { friendly_name: "Mower: do not mow until", has_date: true, has_time: true, timestamp: 0 }],
    ["input_boolean.mower_winter", "off", { friendly_name: "Mower: winter break", icon: "mdi:snowflake" }],
    ["schedule.mowing", "on", { friendly_name: "Mowing plan", icon: "mdi:calendar-clock", editable: true }],
    ["input_datetime.rain_pause", at(1440), { friendly_name: "Rain pause", has_date: true, has_time: true, timestamp: now / 1000 - 86400 }],
    ["sensor.rain_forecast", "2", { friendly_name: "Rain expected", unit_of_measurement: "mm" }],
    ["sensor.garden_water_today", "142", { friendly_name: "Garden water today", unit_of_measurement: "L", device_class: "water" }],
    ["input_boolean.guest_mode", "off", { friendly_name: "Guest mode", icon: "mdi:account-multiple" }],
    ["input_boolean.vacation", "off", { friendly_name: "Vacation", icon: "mdi:airplane" }],
    ...SCENES.map((s) => [s.id, "unknown", { friendly_name: s.name, icon: s.icon, id: s.id.slice(6), ...(Object.keys(s.lamps).length ? { entity_id: Object.keys(s.lamps) } : {}) }]),
    ["update.home_assistant_core_update", "on", { friendly_name: "Home Assistant Core", title: "Home Assistant Core", installed_version: "2026.11.0", latest_version: "2026.11.1", supported_features: 23 }],
    ["update.m3_cards_update", "off", { friendly_name: "M3 Cards", title: "M3 Cards", installed_version: "2.10.0", latest_version: "2.10.0", supported_features: 23 }],
    ["update.matter_server", "on", { friendly_name: "Matter Server", title: "Matter Server", installed_version: "8.1.0", latest_version: "8.2.1", supported_features: 29 }],
    ["update.file_editor", "on", { friendly_name: "File editor", title: "File editor", installed_version: "5.8.0", latest_version: "5.9.0", supported_features: 29 }],
    ["update.robo_firmware", "on", { device_class: "firmware", friendly_name: "Robo firmware", title: "Robo", installed_version: "4.1.2", latest_version: "4.2.0", supported_features: 23 }],
    ["counter.coffee_capsules", "14", { friendly_name: "Coffee capsules", minimum: 0, maximum: 50, step: 1, icon: "mdi:coffee" }],
    ["input_datetime.alarm_clock", "06:45:00", { friendly_name: "Alarm clock", has_date: false, has_time: true, hour: 6, minute: 45, second: 0 }],
    ["binary_sensor.front_door_ring", "off", { friendly_name: "Doorbell", device_class: "occupancy", last_ring: ago(95) }],
    ["calendar.family", "off", { friendly_name: "Family", message: "Dentist — Leo" }],
    ["calendar.school", "off", { friendly_name: "School", message: "Parents' evening" }],
    ["counter.dishwasher_tabs", "6", { friendly_name: "Dishwasher tabs", minimum: 0, maximum: 60, step: 1, icon: "mdi:dishwasher" }],
    ["counter.detergent_pods", "22", { friendly_name: "Detergent pods", minimum: 0, maximum: 40, step: 1, icon: "mdi:washing-machine" }],
    ["input_boolean.plants_watered", "off", { friendly_name: "Plants watered", icon: "mdi:flower" }],
    ["input_boolean.fish_fed", "on", { friendly_name: "Fish fed", icon: "mdi:fish" }],
    ["input_boolean.home_office", "on", { friendly_name: "Home office", icon: "mdi:laptop" }],
    ["device_tracker.alex_phone", "home", { friendly_name: "Alex's Phone", mac: "00:1A:2B:3C:10:01", ip: "10.0.0.21", host_name: "alex-phone", essid: "Lindqvist", rssi: -54, band: "5GHz" }],
    ["device_tracker.mia_phone", "home", { friendly_name: "Mia's Phone", mac: "00:1A:2B:3C:10:02", ip: "10.0.0.22", host_name: "mia-phone", essid: "Lindqvist", rssi: -61, band: "5GHz" }],
    ["device_tracker.leo_tablet", "not_home", { friendly_name: "Leo's Tablet", mac: "00:1A:2B:3C:10:03", ip: "10.0.0.23", host_name: "leo-tablet", essid: "Lindqvist", rssi: -70, band: "2.4GHz" }],
    ["device_tracker.living_tv", "home", { friendly_name: "TV", mac: "00:1A:2B:3C:10:04", ip: "10.0.0.30", host_name: "living-tv", essid: "Lindqvist", rssi: -58, band: "5GHz" }],
    ["device_tracker.printer_wifi", "home", { friendly_name: "3D Printer", mac: "00:1A:2B:3C:10:05", ip: "10.0.0.41", host_name: "printer", essid: "Lindqvist", rssi: -79, band: "2.4GHz" }],
    ["device_tracker.robo_wifi", "home", { friendly_name: "Robo", mac: "00:1A:2B:3C:10:06", ip: "10.0.0.42", host_name: "robo", essid: "Lindqvist", rssi: -66, band: "2.4GHz" }],
  ];
}

/** German names, for the page in German: the cards translate themselves, the house does not. */
export const NAMES_DE = {
  areas: {
    living_room: "Wohnzimmer", kitchen: "Küche", bedroom: "Schlafzimmer", kids_room: "Leos Zimmer", office: "Büro",
    bathroom: "Bad", hallway: "Flur", utility: "Hauswirtschaft", garden: "Garten", garage: "Garage",
  },
  entities: {
    "light.living_ceiling": "Deckenlicht", "light.floor_lamp": "Stehlampe", "light.tv_strip": "TV-Lichtleiste",
    "media_player.living_room": "Wohnzimmer", "media_player.living_room_tv": "Fernseher", "cover.living_room": "Rollo Wohnzimmer",
    "climate.living_room": "Wohnzimmer", "sensor.living_room_temperature": "Temperatur Wohnzimmer", "sensor.living_room_humidity": "Luftfeuchte Wohnzimmer", "sensor.living_room_co2": "CO₂ Wohnzimmer", "sensor.living_room_pm25": "PM2,5 Wohnzimmer", "sensor.bedroom_co2": "CO₂ Schlafzimmer", "sensor.kids_room_co2": "CO₂ Leos Zimmer", "sensor.office_co2": "CO₂ Büro",
    "binary_sensor.terrace_door": "Terrassentür", "binary_sensor.living_room_presence": "Anwesenheit Wohnzimmer", "switch.tv_plug": "TV-Steckdose",
    "sensor.tv_plug_power": "Fernseher", "light.kitchen": "Küche", "light.kitchen_counter": "Arbeitsplatte",
    "sensor.kitchen_temperature": "Temperatur Küche", "sensor.kitchen_humidity": "Luftfeuchte Küche", "binary_sensor.kitchen_leak": "Unter der Spüle",
    "sensor.dishwasher_state": "Spülmaschine", "sensor.dishwasher_power": "Spülmaschine", "sensor.fridge_power": "Kühlschrank",
    "light.bedroom": "Schlafzimmer", "light.bedside": "Nachttisch", "climate.bedroom": "Schlafzimmer", "climate.bedroom_ac": "Klimaanlage Schlafzimmer",
    "sensor.bedroom_temperature": "Temperatur Schlafzimmer", "sensor.bedroom_humidity": "Luftfeuchte Schlafzimmer",
    "binary_sensor.bedroom_window": "Schlafzimmerfenster", "cover.bedroom": "Rollo Schlafzimmer", "humidifier.bedroom": "Luftbefeuchter", "fan.living_room": "Ventilator", "schedule.living_room_heating": "Heizplan", "fan.bedroom_purifier": "Luftreiniger", "sensor.bedroom_purifier_pm25": "Luftreiniger Feinstaub", "sensor.bedroom_purifier_filter": "Luftreiniger Filter",
    "light.kids_room": "Leos Zimmer", "climate.kids_room": "Leos Zimmer", "sensor.kids_room_temperature": "Temperatur Leos Zimmer",
    "sensor.kids_room_humidity": "Luftfeuchte Leos Zimmer", "light.desk": "Schreibtischlampe", "climate.office": "Büro",
    "sensor.office_temperature": "Temperatur Büro", "sensor.office_humidity": "Luftfeuchte Büro", "switch.desk_plug": "Schreibtisch-Steckdose",
    "sensor.desk_plug_power": "Schreibtisch", "light.bathroom": "Bad", "humidifier.bathroom": "Entfeuchter", "timer_list.kitchen": "Küchen-Timer", "sensor.robo_cleaning_area": "Robo Reinigungsfläche", "button.driveway_gate": "Einfahrtstor", "sensor.bathroom_temperature": "Temperatur Bad",
    "sensor.bathroom_humidity": "Luftfeuchte Bad", "fan.bathroom": "Lüfter Bad", "binary_sensor.bathroom_leak": "Hinter dem Waschbecken",
    "light.hallway": "Flur", "lock.front_door": "Haustür", "lock.patio_door": "Terrassentür", "sensor.patio_door_battery": "Terrassentür", "lock.garden_gate": "Gartentor", "camera.front_door": "Haustür", "camera.garden": "Garten", "camera.driveway": "Einfahrt", "binary_sensor.front_door": "Haustür", "alarm_control_panel.home": "Haus",
    "binary_sensor.smoke_hallway": "Rauchmelder", "sensor.smoke_hallway_battery": "Rauchmelder", "sensor.washer_state": "Waschmaschine",
    "sensor.washer_power": "Waschmaschine", "sensor.dryer_state": "Trockner", "sensor.dryer_power": "Trockner",
    "binary_sensor.utility_leak": "Neben der Waschmaschine", "valve.main_water": "Hauptwasser", "lawn_mower.garden": "Mäher", "switch.mower_plan": "Mähplan", "schedule.mowing": "Mähplan", "sensor.mower_battery": "Mäher Akku", "sensor.mower_progress": "Mäher Fortschritt", "valve.lawn": "Rasen", "valve.raised_bed": "Hochbeet", "valve.hedge": "Hecke", "valve.greenhouse": "Gewächshaus", "sensor.basil_moisture": "Basilikum", "sensor.chili_moisture": "Chili", "sensor.monstera_moisture": "Monstera", "sensor.calathea_moisture": "Calathea", "sensor.fern_moisture": "Schwertfarn", "sensor.orchid_moisture": "Orchidee", "sensor.tomatoes_moisture": "Tomaten", "sensor.lemon_moisture": "Zitronenbaum", "sensor.strawberries_moisture": "Erdbeeren", "valve.tomatoes_drip": "Tropfschlauch Tomaten", "valve.lemon_drip": "Tropfschlauch Zitrone", "valve.garden_zone": "Gartenzone", "sensor.electricity_price": "Strompreis", "light.garden": "Garten",
    "sensor.outdoor_temperature": "Außentemperatur", "sensor.outdoor_humidity": "Luftfeuchte außen", "cover.garage_door": "Garagentor",
    "switch.wallbox": "Wallbox lädt", "sensor.wallbox_power": "Wallbox", "sensor.solar_power": "PV-Leistung", "sensor.grid_power": "Netz",
    "sensor.house_power": "Hausverbrauch", "sensor.battery_power": "Speicherleistung", "sensor.battery_soc": "Hausspeicher",
    "sensor.bedroom_window_battery": "Schlafzimmerfenster", "sensor.living_remote_battery": "Fernbedienung", "sensor.front_door_battery": "Haustür",
    "sensor.living_thermostat_battery": "Thermostat Wohnzimmer", "sensor.living_sensor_battery": "Sensor Wohnzimmer",
    "sensor.terrace_door_battery": "Terrassentür", "sensor.kitchen_leak_battery": "Wassersensor Küche", "sensor.bathroom_leak_battery": "Wassersensor Bad",
    "sensor.utility_leak_battery": "Wassersensor HWR", "todo.shopping": "Einkaufsliste", "sensor.waste_paper": "Papier",
    "sensor.waste_organic": "Bio", "sensor.waste_residual": "Restmüll", "sensor.waste_recycling": "Gelber Sack", "sensor.market_square": "Marktplatz", "sensor.central_station": "Hauptbahnhof",
    "input_boolean.guest_mode": "Gäste", "input_boolean.vacation": "Urlaub", ...Object.fromEntries(SCENES.map((s) => [s.id, s.de])),
    "counter.coffee_capsules": "Kaffeekapseln", "input_datetime.alarm_clock": "Wecker", "input_datetime.cats_fed": "Katzen gefüttert", "input_datetime.cats_litter": "Katzenklo", "input_datetime.cats_water": "Katzenwasser", "input_datetime.cats_clean": "Großreinigung Klo", "input_number.cat_food": "Katzenfutter", "automation.bedroom_shading": "Beschattung Schlafzimmer", "weather.home": "Zuhause", "sensor.weather_warnings": "Wetterwarnungen",
    "sensor.car_battery": "Akku Auto", "sensor.car_range": "Reichweite", "lock.car": "Autotüren", "device_tracker.car": "Standort Auto",
    "sensor.printer_status": "3D-Drucker", "sensor.aquarium_temperature": "Wasser Aquarium", "switch.aquarium_light": "Aquarienlicht",
    "switch.aquarium_moonlight": "Mondlicht", "switch.aquarium_pump": "Pumpe", "switch.aquarium_heater": "Heizstab", "remote.living_room_tv": "Google TV",
    "binary_sensor.router_online": "Internet", "binary_sensor.kitchen_motion": "Bewegung Küche", "binary_sensor.hallway_motion": "Bewegung Flur",
    "binary_sensor.office_presence": "Anwesenheit Büro", "sensor.energy_day": "Tagstrom", "media_player.kitchen": "Küche", "media_player.bedroom": "Schlafzimmer", "binary_sensor.living_room_heat_call": "Heizanforderung", "sensor.energy_night": "Nachtstrom",
    "calendar.family": "Familie", "calendar.school": "Schule", "counter.dishwasher_tabs": "Spülmaschinentabs", "counter.detergent_pods": "Waschmittel",
    "input_boolean.plants_watered": "Pflanzen gegossen", "input_boolean.fish_fed": "Fische gefüttert", "input_boolean.home_office": "Homeoffice",
    "sensor.wallbox_energy": "Wallbox", "sensor.washer_energy": "Waschmaschine", "sensor.dishwasher_energy": "Spülmaschine",
    "sensor.dryer_energy": "Trockner", "sensor.fridge_energy": "Kühlschrank", "sensor.office_energy": "Büro", "sensor.tv_energy": "Fernseher",
    "device_tracker.alex_phone": "Alex' Handy", "device_tracker.mia_phone": "Mias Handy", "device_tracker.leo_tablet": "Leos Tablet",
  },
};

export function buildHome() {
  const states = {};
  const areas = {};
  const deviceReg = {};
  const entityReg = {};
  for (const [id, name, icon] of AREAS) {
    areas[id] = { area_id: id, name, icon, picture: null, floor_id: null, labels: [], aliases: [] };
  }
  for (const [devId, [name, area, model, ents]] of Object.entries(devices())) {
    // A "Water" label on the leak sensors, for the label filters on the "New" view.
    const labels = devId.includes("leak") ? ["water"] : [];
    deviceReg[devId] = { id: devId, name, name_by_user: null, area_id: area, model, manufacturer: "Demo", entry_type: null, disabled_by: null, config_entries: ["demo"], labels };
    for (const [id, state, attrs] of ents) {
      const { entity_category, ...attributes } = attrs;
      states[id] = [state, attributes];
      entityReg[id] = { entity_id: id, device_id: devId, area_id: null, platform: devId === "tv_remote" ? "androidtv_remote" : "demo", entity_category: entity_category ?? null, hidden: false, disabled_by: null, labels: [], name: null, icon: null };
    }
  }
  for (const [id, state, attributes] of loose()) {
    states[id] = [state, attributes];
    entityReg[id] = { entity_id: id, device_id: null, area_id: null, platform: id.split(".")[0], entity_category: null, hidden: false, disabled_by: null, labels: [], name: null, icon: null };
  }
  for (const s of SCENES) entityReg[s.id].area_id = s.area;
  // A home server watched by System Monitor: the system card finds its
  // sensors by translation_key and unique_id, as on a real install.
  deviceReg.server = { id: "server", name: "Home Server", name_by_user: null, area_id: "office", model: "Mini PC", manufacturer: "Demo", entry_type: null, disabled_by: null, config_entries: ["sysmon"] };
  const sys = [
    ["sensor.system_processor_use", "processor_use", "processor_use", "18", "%", null],
    ["sensor.system_memory_use_percent", "memory_use_percent", "memory_use_percent", "47", "%", null],
    ["sensor.system_disk_use_percent", "disk_use_percent", "disk_use_percent_/", "62", "%", null],
    ["sensor.system_disk_use", "disk_use", "disk_use_/", "148.3", "GiB", "data_size"],
    ["sensor.system_disk_free", "disk_free", "disk_free_/", "90.6", "GiB", "data_size"],
    ["sensor.system_processor_temperature", "processor_temperature", "processor_temperature", "46", "°C", "temperature"],
    ["sensor.system_network_in", "throughput_network_in", "throughput_network_in_eth0", "1.8", "MiB/s", "data_rate"],
    ["sensor.system_network_out", "throughput_network_out", "throughput_network_out_eth0", "0.4", "MiB/s", "data_rate"],
    ["sensor.system_last_boot", "last_boot", "last_boot", new Date(Date.now() - 12 * 86400e3).toISOString(), null, "timestamp"],
  ];
  for (const [id, key, uid, state, unit, dc] of sys) {
    states[id] = [state, { friendly_name: key.replace(/_/g, " "), ...(unit ? { unit_of_measurement: unit, state_class: "measurement" } : {}), ...(dc ? { device_class: dc } : {}) }];
    entityReg[id] = { entity_id: id, device_id: "server", area_id: null, platform: "systemmonitor", translation_key: key, unique_id: uid, config_entry_id: "sysmon", entity_category: null, hidden: false, disabled_by: null, labels: [], name: null, icon: null };
  }

  // Each room's own climate sensor, for the cards that read it off the area.
  const sensorOf = (area, kind) => (states[`sensor.${area}_${kind}`] ? `sensor.${area}_${kind}` : null);
  for (const area of Object.values(areas)) {
    area.temperature_entity_id = sensorOf(area.area_id, "temperature");
    area.humidity_entity_id = sensorOf(area.area_id, "humidity");
  }
  return { states, areas, devices: deviceReg, entities: entityReg };
}
