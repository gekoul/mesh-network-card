// Naming convention: "Prefix - Short label" (e.g. "Hue Bulb 2 - Kitchen Pendant"). The label is what the views show.

export const shortName = (name: string) => (name.includes(' - ') ? name.split(' - ').slice(1).join(' - ').trim() : name);
export const prefixOf = (name: string) => (name.includes(' - ') ? name.split(' - ')[0].trim() : '');

/** Digits of a Thread address that survive its trip as a JSON number (53 of 64 bits); also what the card shows. */
export const EXT_DIGITS = 12;
/** The label for a router known only by the first digits of its extended address: a key may be those digits or the full address. */
export function labelForExt(digits: string, labels: Record<string, string>): string | undefined {
  return Object.entries(labels).find(([k]) => {
    const h = k.replace(/[:\s-]/g, '').toLowerCase();
    return (h.length === EXT_DIGITS || h.length === 16) && /^[0-9a-f]+$/.test(h) && h.startsWith(digits);
  })?.[1];
}

/** labels[name] wins, then labels[id] (an IEEE, device id or extended address), then the part after " - ". */
export function labelFor(name: string, ids: (string | undefined)[], labels: Record<string, string>): string {
  if (labels[name]) return labels[name];
  for (const id of ids) if (id && labels[id]) return labels[id];
  return shortName(name);
}
