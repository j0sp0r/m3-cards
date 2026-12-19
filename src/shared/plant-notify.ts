// The plant card's notification (#165): a Home Assistant automation that says
// when a plant has been dry too long — "Basil needs water: below 30 % for
// 24 h (now 12 %)". One trigger per plant, each with its own minimum and its
// own "overdue after", so a cactus and a fern can share one card.

export interface PlantNotifyPlant {
  entity: string;
  name: string;
  threshold: number;
  overdueHours: number;
}

export interface PlantNotifyInput {
  plants: PlantNotifyPlant[];
  texts: {
    /** {pflanze}, {feuchte}, {min}, {stunden}. */
    message: string;
    custom?: string;
  };
}

export interface PlantNotifyParts {
  variables: Record<string, string>;
  triggers: Record<string, unknown>[];
  message: string;
  usable: boolean;
}

const clean = (s: string) => s.replace(/[{}%]/g, "").replace(/"/g, "'");

export function plantNotifyParts(input: PlantNotifyInput): PlantNotifyParts {
  const plants = input.plants.filter((p) => p.entity && Number.isFinite(p.threshold));
  const table: Record<string, { n: string; e: string; min: number; h: number; a: boolean }> = {};
  const triggers = plants.map((p, i) => {
    const id = `p${i}`;
    const attr = p.entity.startsWith("plant.");
    table[id] = { n: clean(p.name), e: p.entity, min: p.threshold, h: Math.max(1, Math.round(p.overdueHours)), a: attr };
    return {
      trigger: "numeric_state",
      entity_id: p.entity,
      ...(attr ? { attribute: "moisture" } : {}),
      below: p.threshold,
      for: { hours: Math.max(1, Math.round(p.overdueHours)) },
      id,
    };
  });
  const variables: Record<string, string> = {
    tbl: `{{ ${JSON.stringify(table)} }}`,
    // A hand-run has no trigger: it then reports the first plant.
    key: "{{ trigger.id if trigger is defined and trigger.id is defined and trigger.id in tbl else 'p0' }}",
    p: "{{ tbl[key] }}",
    feuchte: "{{ ((state_attr(p.e, 'moisture') if p.a else states(p.e)) | float(0)) | round(0) | int }}",
  };
  const tokens: Record<string, string> = {
    pflanze: "{{ p.n }}",
    feuchte: "{{ feuchte }}",
    min: "{{ p.min }}",
    stunden: "{{ p.h }}",
  };
  const fill = (text: string) => text.replace(/\{(\w+)\}/g, (whole, k: string) => tokens[k] ?? whole);
  const message = fill(input.texts.custom?.trim() ? input.texts.custom : input.texts.message);
  return { variables, triggers, message, usable: triggers.length > 0 };
}
