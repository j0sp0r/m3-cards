const pluralRules = new Intl.PluralRules("uk");

export function formatUkrainianDays(days: number, number: string): string {
  const form = pluralRules.select(days);
  return `${number} ${form === "one" ? "доба" : form === "few" ? "доби" : "діб"}`;
}
