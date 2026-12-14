// The normalised mesh model every adapter produces (spec §4.2). Pure data: no Home Assistant objects.

export type Protocol = 'zigbee' | 'thread';
export type Role = 'root' | 'router' | 'end';
export type Quality = 'good' | 'fair' | 'poor' | 'unknown';
export type Kind =
  | 'coord' | 'plug' | 'bulb' | 'repeater' | 'router' | 'motion' | 'door' | 'window'
  | 'leak' | 'smoke' | 'temp' | 'button' | 'vibration' | 'end';

export interface FloorRef { id: string; name: string; level: number | null; colorIndex: number }
export interface AreaRef { id: string; name: string }

export interface MeshNode {
  id: string; // "zigbee:<ieee>" | "thread:<device_id>" | "thread:br:<extaddr>"
  protocol: Protocol;
  role: Role;
  roleDetail?: string;
  name: string;
  label: string;
  prefix?: string;
  deviceId?: string;
  area?: AreaRef;
  floor?: FloorRef;
  available: boolean;
  /** When an offline node was last heard from or went offline (ISO); set by live availability. */
  offlineSince?: string;
  kind: Kind;
  model?: string;
  manufacturer?: string;
  hw?: { lqi?: number; rssi?: number; lastSeen?: string };
  hasNeighbourTable: boolean;
  thread?: { rloc16?: number; routerId?: number; partitionId?: number; leaderRouterId?: number; extAddress?: string };
}

export interface LinkView { from: string; to: string; lqi: number; rssi?: number; frameErrorRate?: number }

export interface MeshLink {
  a: string;
  b: string;
  raw: number;
  quality: Quality;
  views: LinkView[];
  relationship?: 'parent' | 'child' | 'sibling' | 'none';
}

export interface MeshRoute { from: string; nextHop: string; pathCost?: number; source: 'route-table' | 'inferred' }

export interface Partition { id: number; leaderRouterId: number | null; nodes: string[]; hasRoot: boolean }

export interface MeshGraph {
  protocol: Protocol;
  rootIds: string[];
  nodes: Map<string, MeshNode>;
  links: MeshLink[];
  /** One uplink per reachable router: from the route table where there is one, otherwise inferred. */
  routes: MeshRoute[];
  /** End-device parent candidates, best first. */
  childOf: Map<string, { parent: string; raw: number }[]>;
  unknownNeighbours: number;
  network?: { channel?: number; name?: string; panId?: string; partitions?: Partition[] };
  fetchedAt: Date;
  warnings: string[];
}

/** Undirected link key: the same for (a, b) and (b, a). */
export const linkKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
