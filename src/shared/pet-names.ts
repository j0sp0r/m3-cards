// The animals' names for "Minka and Felix are happy".
//
// `pets` is a list, but a name entered as "Luna & Max" is two animals in one
// entry, and the card then said "Luna & Max ist zufrieden". Each entry is
// split on "&", "+", "," and the words "und" / "and", so the verb agrees.

const JOINERS = /\s*(?:&|\+|,|\s(?:und|and)\s)\s*/i;

export function petNames(pets: readonly string[] | undefined): string[] {
  return (pets ?? []).flatMap((p) => p.split(JOINERS)).map((p) => p.trim()).filter(Boolean);
}
