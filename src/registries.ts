import type { AreaRef, FloorRef } from './model';

export interface AreaEntry { area_id: string; name: string; floor_id?: string | null }
export interface FloorEntry { floor_id: string; name: string; level?: number | null }

export interface Registries {
  floors: FloorRef[]; // top floor first
  area(id: string | null | undefined): { area?: AreaRef; floor?: FloorRef };
}

/** Floors ordered top first (highest level), each with a stable colour index; areas resolve to their floor. */
export function buildRegistries(areas: AreaEntry[], floors: FloorEntry[]): Registries {
  const fl: FloorRef[] = [...floors]
    .sort((a, b) => (b.level ?? 0) - (a.level ?? 0))
    .map((f, i) => ({ id: f.floor_id, name: f.name, level: f.level ?? null, colorIndex: i }));
  const byFloor = new Map(fl.map((f) => [f.id, f]));
  const byArea = new Map(areas.map((a) => [a.area_id, a]));
  return {
    floors: fl,
    area(id) {
      const a = id ? byArea.get(id) : undefined;
      if (!a) return {};
      return { area: { id: a.area_id, name: a.name }, floor: a.floor_id ? byFloor.get(a.floor_id) : undefined };
    },
  };
}
