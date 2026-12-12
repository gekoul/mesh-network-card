// Naming convention: "Prefix - Short label" (e.g. "Hue Bulb 2 - Kitchen Pendant"). The label is what the views show.

export const shortName = (name: string) => (name.includes(' - ') ? name.split(' - ').slice(1).join(' - ').trim() : name);
export const prefixOf = (name: string) => (name.includes(' - ') ? name.split(' - ')[0].trim() : '');

/** labels[name] wins, then labels[id] (an IEEE, device id or extended address), then the part after " - ". */
export function labelFor(name: string, ids: (string | undefined)[], labels: Record<string, string>): string {
  if (labels[name]) return labels[name];
  for (const id of ids) if (id && labels[id]) return labels[id];
  return shortName(name);
}
