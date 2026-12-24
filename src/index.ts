import { installFocusAnchor } from "./shared/focus-anchor";
import { watchEditReturn } from "./shared/actions";
import { localizeCardPickerDescriptions } from "./shared/card-picker";
import { installMotionVars } from "./shared/motion";

// Before any card registers: closing a more-info dialog should not throw the
// dashboard back to whatever was focused last. See shared/focus-anchor.ts.
installFocusAnchor();
// A page opened by the edit-dashboard action brings kiosk-mode back on Done.
watchEditReturn();
// M3's spring tokens as page-wide custom properties (shared/motion.ts).
installMotionVars();

export * from "./m3-climate-card";
export * from "./m3-badge";
export * from "./m3-climate-card-mini";
export * from "./m3-heating-card";
export * from "./m3-timer-card";
export * from "./m3-pet-card";
export * from "./m3-departures-card";
export * from "./m3-button-card";
export * from "./m3-progress-card";
export * from "./m3-energy-card";
export * from "./m3-gauge-card";
export * from "./m3-energy-flow-card";
export * from "./m3-counter-card";
export * from "./m3-power-list-card";
export * from "./m3-power-summary-card";
export * from "./m3-top-consumers-card";
export * from "./m3-cost-card";
export * from "./m3-light-card";
export * from "./m3-battery-card";
export * from "./m3-weather-card";
export * from "./m3-presence-card";
export * from "./m3-media-card";
export * from "./m3-climate-overview-card";
export * from "./m3-aquarium-card";
export * from "./m3-updates-card";
export * from "./m3-nas-card";
export * from "./m3-system-card";
export * from "./m3-supply-card";
export * from "./m3-todo-card";
export * from "./m3-time-card";
export * from "./m3-occupancy-card";
export * from "./m3-cover-card";
export * from "./m3-cover-card-mini";
export * from "./m3-leak-card";
export * from "./m3-waste-card";
export * from "./m3-clock-card";
export * from "./m3-status-card";
export * from "./m3-heading-card";
export * from "./m3-room-card";
export * from "./m3-humidifier-card";
export * from "./m3-humidifier-card-mini";
export * from "./m3-calendar-card";
export * from "./m3-nav-card";
export * from "./m3-lights-overview-card";
export * from "./m3-chip-buttons-card";
export * from "./m3-group-card";
export * from "./m3-popup-card";
export * from "./m3-checkin-card";
export * from "./m3-openings-card";
export * from "./m3-appliance-card";
export * from "./m3-search-card";
export * from "./m3-vacuum-card";
export * from "./m3-vacuum-maintenance-card";
export * from "./m3-printer-card";
export * from "./m3-router-card";
export * from "./m3-router-diagnostics-card";
export * from "./m3-remote-card";
export * from "./m3-vehicle-card";
export * from "./m3-history-card";
export * from "./m3-multi-graph-card";
export * from "./m3-detail-card";
export * from "./m3-alarm-card";
export * from "./m3-solar-battery-card";
export * from "./m3-availability-card";
export * from "./m3-tariff-card";
export * from "./m3-dynamic-tariff-card";
export * from "./m3-plant-card";
export * from "./m3-energy-usage-card";
export * from "./m3-network-card";
export * from "./m3-camera-card";
export * from "./m3-doorbell-card";
export * from "./m3-lock-card";
// Registers itself with shared/entity-detail.ts, which never imports it.
import "./shared/detail-sheet";

localizeCardPickerDescriptions();
