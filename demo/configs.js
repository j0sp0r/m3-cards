// Cards that more than one view of the demo shows.

import { SCENE_LOOKS } from "./scenes.js";

export const IRRIGATION = {
  type: "custom:m3-irrigation-card", plan_entity: "input_datetime.irrigation", pause_entity: "input_datetime.rain_pause",
  rain_entity: "sensor.rain_forecast", water_entity: "sensor.garden_water_today",
  zones: [["lawn", "mdi:grass", 20], ["raised_bed", "mdi:sprout", 15, "sensor.strawberries_moisture"], ["hedge", "mdi:pine-tree", 12], ["greenhouse", "mdi:greenhouse", 8, "sensor.tomatoes_moisture"]]
    .map(([key, icon, minutes, moisture_entity]) => ({ entity: `valve.${key}`, timer: `timer.${key}`, icon, minutes, ...(moisture_entity ? { moisture_entity } : {}) })),
};
export const MOWER = {
  type: "custom:m3-mower-card", entity: "lawn_mower.garden", battery_entity: "sensor.mower_battery", progress_entity: "sensor.mower_progress", next_start_entity: "sensor.mower_next",
  schedule_switch: "switch.mower_plan", pause_entity: "input_datetime.mower_pause", winter_entity: "input_boolean.mower_winter", plan_entity: "schedule.mowing",
};
export const ALERT = { type: "custom:m3-weather-alert-card", entities: ["sensor.weather_warnings"] };
export const SCENE = { type: "custom:m3-scene-card", scene_looks: SCENE_LOOKS };
export const AIR = { type: "custom:m3-air-quality-card", outdoor: { temperature: "sensor.outdoor_temperature" }, rooms: [{ area: "bedroom", purifier: "fan.bedroom_purifier" }] };
