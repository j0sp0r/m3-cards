import type { CameraConfig, HaActionConfig, M3CameraCardConfig, M3DoorbellCardConfig } from "../types";

// The doorbell card is the camera card without a camera. Rather than a second
// copy of the ring, the slider and the timeline, its config is turned into a
// camera card config with a single camera-less entry, and the camera card
// draws it. What is the doorbell's own is only the shape of its config: flat,
// with the door as one entity instead of an action to write by hand.

/** The service that opens a door through an entity of this domain. */
export function doorOpenAction(entity: string): HaActionConfig | undefined {
  const domain = entity.split(".", 1)[0];
  const service =
    domain === "button" || domain === "input_button"
      ? `${domain}.press`
      : domain === "lock"
        ? "lock.unlock"
        : domain === "switch" || domain === "input_boolean" || domain === "script"
          ? `${domain}.turn_on`
          : undefined;
  if (!service) return undefined;
  return { action: "perform-action", perform_action: service, target: { entity_id: entity } };
}

export function doorbellToCameraConfig(config: M3DoorbellCardConfig): M3CameraCardConfig {
  const {
    name,
    icon,
    doorbell,
    battery,
    events,
    motion,
    person,
    package: parcel,
    door,
    door_style,
    door_confirmation,
    door_action,
    ...rest
  } = config;
  const entry: CameraConfig = {};
  if (name) entry.name = name;
  if (icon) entry.icon = icon;
  if (doorbell) entry.doorbell = doorbell;
  if (battery) entry.battery = battery;
  if (events?.length) entry.events = events;
  if (motion) entry.motion = motion;
  if (person) entry.person = person;
  if (parcel) entry.package = parcel;

  // A written-out door_action wins; `door` is the short form for it.
  const tap = door ? doorOpenAction(door) : undefined;
  if (door_action) {
    entry.door_action = door_action;
  } else if (tap) {
    const style = door_style ?? "slide";
    entry.door_action = {
      tap_action: tap,
      style,
      ...(style === "button" && door_confirmation === false ? { confirmation: false } : {}),
      // A lock says itself when it is open again; a button only for a moment.
      ...(door!.startsWith("lock.") ? { feedback_entity: door } : {}),
    };
  }
  return { ...rest, type: "custom:m3-camera-card", name, cameras: [entry] };
}
