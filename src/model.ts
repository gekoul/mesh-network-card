// The normalised mesh model every adapter produces (spec §4.2). Pure data: no Home Assistant objects.

export type Protocol = 'zigbee' | 'thread' | 'zwave';
export type Role = 'root' | 'router' | 'end';
export type Quality = 'good' | 'fair' | 'poor' | 'unknown';
export type Kind =
  | 'coord' | 'plug' | 'bulb' | 'repeater' | 'router' | 'motion' | 'door' | 'window'
  | 'leak' | 'smoke' | 'temp' | 'button' | 'vibration' | 'end';

export interface FloorRef { id: string; name: string; level: number | null; colorIndex: number }
export interface AreaRef { id: string; name: string }

export interface MeshNode {
  id: string; // "zigbee:<ieee>" | "thread:<device_id>" | "thread:br:<extaddr>" | "thread:x:<extaddr digits>"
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
  /** A Thread router that is not a Matter device: known only from its neighbours' tables, so its own links cannot be read (1.6.1). */
  external?: boolean;
  /** stalePartitionId: the cached partition id a node reported before the card placed it in its neighbours' partition (1.4.1). */
  thread?: { rloc16?: number; routerId?: number; partitionId?: number; stalePartitionId?: number; leaderRouterId?: number; extAddress?: string };
  /** Set for Zigbee nodes read from Zigbee2MQTT (1.4). */
  source?: 'zigbee2mqtt';
  /** Matter device type names, from the Descriptor cluster (1.4). */
  matterTypes?: string[];
  zwave?: {
    nodeId: number;
    longRange: boolean;
    /** Last working route's speed, in kbit/s. */
    dataRate?: number;
    /** The hop where the last route failed, as two node ids. */
    failedBetween?: [string, string];
    /** Repeaters of the last working route and the one before it, as node ids, controller side first. */
    lwr?: string[];
    nlwr?: string[];
  };
}

/** A Matter device that is not on Thread (Wi-Fi or Ethernet), listed beside the Thread mesh (1.4). */
export interface OtherNode {
  id: string;
  name: string;
  label: string;
  deviceId: string;
  transport: 'wifi' | 'ethernet' | 'unknown';
  available: boolean;
  area?: AreaRef;
  floor?: FloorRef;
  matterTypes?: string[];
  model?: string;
  manufacturer?: string;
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
  network?: { channel?: number; name?: string; panId?: string; partitions?: Partition[]; stalePartitionReports?: number; source?: 'zha' | 'zigbee2mqtt' };
  /** Matter devices on Wi-Fi or Ethernet (Thread graph only). */
  others?: OtherNode[];
  fetchedAt: Date;
  warnings: string[];
}

/** Undirected link key: the same for (a, b) and (b, a). */
export const linkKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
