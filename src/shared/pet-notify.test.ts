import { describe, expect, it } from "vitest";
import { DEFAULT_PET_NOTIFY, petNotifyAutomation, readPetNotifySettings, safeText, type PetNotifyTexts } from "./pet-notify";
import { resolveTasks, type PetText } from "./pet-tasks";
import type { M3PetCardConfig } from "../types";

const t: PetText = (key) => key;
const texts: PetNotifyTexts = {
  alias: "Pet: {name}",
  description: "made by the card",
  feed_due: "Not fed yet: {slot} (from {time})",
  slot_due: "{task} {slot} still to do (from {time})",
  ring_due: "{task}: {due} – {hours} h",
  ring_due_default: "due",
  interval_today: "{task}: due today",
  interval_over: "{task}: overdue for {days} days",
  interval_soon: "{task}: due in {days} days",
  interval_over_one: "{task}: overdue for {days} day",
  interval_soon_one: "{task}: due in {days} day",
  food_low: "Food lasts {days} days ({amount})",
  done_feed: "Fed at {time}",
  done_task: "{task} done at {time}",
  summary_open: "Still open: {list}",
  summary_none: "All done",
  action_done: "Done",
  action_fed: "Fed",
};

const cfg: M3PetCardConfig = {
  type: "custom:m3-pet-card",
  name: "Katzen",
  feedings_per_day: 2,
  feeding_entity: "input_datetime.cats_fed",
  tasks: [
    { id: "litter", name: "Klo", type: "ring", entity: "input_datetime.litter", due_text: "Ausschaufeln fällig" },
    { id: "clean", name: "Großreinigung", type: "interval", interval_days: 42, entity: "input_datetime.clean" },
  ],
};

const build = (settings = {}) =>
  petNotifyAutomation({
    id: "m3_pet_abc",
    title: "Katzen",
    dayStart: "00:00",
    tasks: resolveTasks(cfg, t),
    food: { entity: "input_number.cans", portion: 1, perDay: 2, lowDays: 5, unit: "Dosen", decrement: true },
    settings: { ...DEFAULT_PET_NOTIFY, targets: ["mobile_app_phone", "persistent_notification"], ...settings },
    texts,
    signature: "sig",
  });

describe("pet notify settings", () => {
  it("reads back what it wrote and falls back for anything odd", () => {
    const s = readPetNotifySettings({ feeding_delay: "90", quiet_from: "25:00", targets: ["mobile_app_x", "bad target"], done_scope: "all", extra: 1 });
    expect(s.feeding_delay).toBe(90);
    expect(s.quiet_from).toBe("22:00");
    expect(s.targets).toEqual(["mobile_app_x"]);
    expect(s.done_scope).toBe("all");
    expect("extra" in s).toBe(false);
    expect(readPetNotifySettings(undefined)).toEqual(DEFAULT_PET_NOTIFY);
  });
});

describe("pet notify automation", () => {
  it("keeps its settings and signature in its variables", () => {
    const a = build();
    expect(a.variables.m3_signature).toBe("sig");
    expect(readPetNotifySettings(a.variables.m3_settings).targets).toEqual(["mobile_app_phone", "persistent_notification"]);
    expect(a.alias).toBe("Pet: Katzen");
    expect(a.mode).toBe("parallel");
  });

  it("one template trigger per feeding slot, due at its time plus the delay and only while its window is open", () => {
    const a = build({ feeding_delay: 60 });
    const slots = a.triggers.filter((x) => String(x.id).startsWith("slot_"));
    expect(slots).toHaveLength(2);
    // Morning: from 06:00 (360) + 60 = 420; window 04:00 (240) to 16:00 (960).
    expect(slots[0].value_template).toContain("t >= 420 and t < 960");
    expect(slots[0].value_template).toContain("timedelta(minutes=240)");
    expect(slots[1].value_template).toContain("t >= 1140 and t < 1440");
  });

  it("a delay past the window is pulled back inside it", () => {
    const a = build({ feeding_delay: 720 });
    expect(a.triggers.find((x) => x.id === "slot_0")!.value_template).toContain("t >= 959 and t < 960");
  });

  it("rings at their due mark, intervals at the time of day, food on its reach", () => {
    const a = build();
    const ring = a.triggers.find((x) => String(x.id).startsWith("ring_"))!;
    expect(ring.value_template).toContain(">= 73440"); // 24 h × 0.85
    expect(a.triggers.find((x) => x.id === "interval")).toMatchObject({ trigger: "time", at: "09:00:00" });
    expect(a.triggers.find((x) => x.id === "food")!.value_template).toContain("< 5");
  });

  it("phones get a tag and a Done button; the button sets the helper and takes the food off, once", () => {
    const a = build();
    const json = JSON.stringify(a);
    expect(json).toContain('"tag":"m3pet_m3_pet_abc_feeding"');
    expect(json).toContain('"action":"M3PET_M3_PET_ABC_0","title":"Fed"');
    expect(a.triggers.some((x) => x.trigger === "event" && (x.event_data as { action: string }).action === "M3PET_M3_PET_ABC_0")).toBe(true);
    expect(json).toContain("input_datetime.set_datetime");
    expect(json).toContain("input_number.set_value");
    // persistent_notification gets no phone data.
    const persistent = JSON.stringify(a.actions).match(/"action":"notify.persistent_notification","data":\{[^}]*\}/);
    expect(persistent?.[0]).not.toContain("tag");
  });

  it("no buttons when switched off", () => {
    expect(JSON.stringify(build({ actions_on: false }))).not.toContain("mobile_app_notification_action");
  });

  it("done: clears the reminder and, when wanted, tells the others after a pause", () => {
    const quiet = JSON.stringify(build({ done_on: false }));
    expect(quiet).toContain("clear_notification");
    expect(quiet).not.toContain("Fed at");
    const told = JSON.stringify(build({ done_on: true, done_scope: "feeding" }));
    expect(told).toContain("Fed at");
    expect(told).not.toContain("Klo done at");
    expect(JSON.stringify(build({ done_on: true, done_scope: "all" }))).toContain("Klo done at");
  });

  it("quiet hours become a stop before the reminders", () => {
    const a = build({ quiet_on: true, quiet_from: "22:00", quiet_to: "07:00" });
    const vars = (a.actions[0] as { variables: { quiet: string } }).variables.quiet;
    expect(vars).toContain("today_at('22:00')");
    expect(JSON.stringify(a.actions[1])).toContain("quiet hours");
  });

  it("names cannot break out of the Jinja", () => {
    expect(safeText("Mi{{ x }}nka's %}")).toBe("Mi x nka’s");
  });
});
