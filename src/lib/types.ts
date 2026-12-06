import type { TemperatureModel } from './terrainTemperature';

export type WrapMode = 'toroidal';

export interface WorldMeta {
  seed: number;
  width: number;
  height: number;
  cellSize: number;
  chunkSize: number;
  wrapMode: WrapMode;
  temperatureModel?: TemperatureModel;
  terrain: {
    minHeight: number;
    maxHeight: number;
    seaLevel: number;
  };
  simulation: { tickMs: number; ticksPerDay?: number };
  perception?: {
    coneDeg: number;
    coneHalfAngleRad: number;
    nearRadius: number;
    clusterRadius?: number;
    clusterMinCount?: number;
    clusterDecayMultiplier?: number;
  };
}

export type LayerName = 'height' | 'groundType' | 'waterDepth' | 'moveCost' | 'blocksVision';

export interface WorldStatistics {
  world: {
    width: number;
    height: number;
    seed: number;
    tickCount: number;
    tickMs: number;
  };
  agents: {
    alive: number;
    total: number;
    dead: number;
    averageNeeds: {
      hunger: number;
      thirst: number;
      tiredness: number;
    };
  };
  deaths: {
    total: number;
    retainedRecords?: number;
    byCause: {
      old_age?: number;
      hunger: number;
      thirst: number;
      tiredness: number;
      unknown: number;
    };
  };
  resources: {
    foodNodes: number;
    waterSources: number;
    restSpots: number;
    totalObjects: number;
    generatedChunks: number;
    totalChunks: number;
  };
  timestamp: number;
}

export interface ViewportResponse {
  x: number;
  y: number;
  w: number;
  h: number;
  stride: number;
  outWidth: number;
  outHeight: number;
  wrap: WrapMode;
  worldWidth: number;
  worldHeight: number;
  layers: Partial<{
    height: number[];
    groundType: string[];
    waterDepth: number[];
    moveCost: number[];
    blocksVision: number[];
  }>;
}

export interface ChunkEntryResponse {
  cx: number;
  cy: number;
  size: number;
  layers: Partial<{
    height: number[];
    groundType: string[];
    waterDepth: number[];
    moveCost: number[];
    blocksVision: number[];
  }>;
}

export interface ChunksResponse {
  wrap: WrapMode;
  worldWidth: number;
  worldHeight: number;
  chunks: ChunkEntryResponse[];
}

export type WorldObjectType = 'tree' | 'rock' | 'food' | 'water_source' | 'rest_spot';
export type EntityType = WorldObjectType | 'agent';

export interface WorldObject {
  id: string;
  type: WorldObjectType;
  definitionId?: string;
  x: number;
  y: number;
}

export interface ObjectDefinition {
  id: string;
  name: string;
  category: string;
  behavior: WorldObjectType;
  color: string;
  sprite: string;
  blocksVision: boolean;
  spawn: {
    strategy: string;
    weight: number;
    candidatesPerChunk?: number;
    preferredGroundTypes?: string[];
    minHeight?: number;
    maxHeight?: number;
  };
  lifecycle?: { dynamicLifetimeTicks: number };
}

export interface ObjectCatalog {
  schemaVersion: 1;
  id: string;
  revision: number;
  hash: string;
  definitions: ObjectDefinition[];
}

export interface AgentInViewEntity {
  id: string;
  type: 'agent';
  x: number;
  y: number;
  facing: number;
  state: string;
  dead?: boolean;
  currentGoal?: AgentGoal | null;
  currentAction?: string;
  behavior?: { id: string; startedTick: number; stepIndex: number; stepTicksLeft: number } | null;
  // Movement data for interpolation
  movementStartPos?: { x: number; y: number } | null;
  targetPos?: { x: number; y: number } | null;
  movementStartTick?: number | null;
  currentTick: number;
  moveSpeed: number;
  moveCellsPerStep?: number;
  isMoving: boolean;
  // Full path for frontend animation
  path?: { x: number; y: number }[];
  pathIndex?: number;
  timelineTickAt?: number;
}

export type InViewEntity = WorldObject | AgentInViewEntity;

export interface EntitiesInViewResponse {
  x: number;
  y: number;
  w: number;
  h: number;
  objectCount: number;
  agentCount?: number;
  serverTime?: number;
  lastTickAt?: number | null;
  timelineTickAt?: number;
  objects: InViewEntity[];
}

export interface AgentTraits {
  visionRange: number;
  circadianType?: 'diurnal' | 'nocturnal';
  memoryCapacity: number;
  memoryDecayRate: number;
  moveSpeed: number;
}

export interface AgentGoal {
  type: 'wander' | 'seek_food' | 'seek_water' | 'seek_rest' | string;
  targetX: number;
  targetY: number;
  memoryId?: string;
  memoryConfidence?: number;
}

export interface AgentSummary {
  id: string;
  x: number;
  y: number;
  facing: number;
  sex: 'female' | 'male';
  age: number;
  ageDays?: number;
  birthTick?: number;
  lifeStage?: 'juvenile' | 'adult' | 'elder';
  species?: string;
  templateId?: string;
  lifespanDays?: number;
  parentIds?: string[];
  lastBirthTick?: number | null;
  state: string;
  currentGoal: AgentGoal | null;
  currentAction: string | null;
  behavior?: { id: string; startedTick: number; stepIndex: number; stepTicksLeft: number } | null;
  targetId: string | null;
  actionTargetId: string | null;
  actionTicksRemaining: number;
  hunger: number;
  thirst: number;
  tiredness: number;
  dead?: boolean;
  traits: AgentTraits;
  effectiveVisionRange?: number;
  temperatureC?: number;
  pathLength: number;
  pathIndex: number;
  pathRemaining: number;
  moveCellsPerStep?: number;
}

export type MemoryEntryType = WorldObjectType | 'agent';

interface MemoryEntryBase {
  id: string;
  type: MemoryEntryType;
  x: number;
  y: number;
  firstSeenTick: number;
  lastSeenTick: number;
  confidence: number;
}

export interface MemoryEntryEntity extends MemoryEntryBase {
  kind: 'entity';
}

export interface MemoryEntryCluster extends MemoryEntryBase {
  kind: 'cluster';
  radius: number;
  count: number;
  memberIds: string[];
}

export type MemoryEntry = MemoryEntryEntity | MemoryEntryCluster;

export interface CarriedFruit {
  kind: 'fruit';
  sourceId: string;
  definitionId: string | null;
  pickedTick: number;
}

export interface AgentDetail extends AgentSummary {
  airHumidityPct?: number;
  soilMoisturePct?: number | null;
  currentTick: number;
  isMoving: boolean;
  movementStartPos: { x: number; y: number } | null;
  targetPos: { x: number; y: number } | null;
  movementStartTick: number | null;
  serverTime?: number;
  lastTickAt?: number | null;
  timelineTickAt?: number;
  inventory: CarriedFruit[];
  memory: MemoryEntry[];
  path: { x: number; y: number }[];
}

export interface PathResponse {
  id: string;
  from: { x: number; y: number };
  to: { x: number; y: number };
  length: number;
  path: { x: number; y: number }[];
}

export interface SimStepResponse {
  steps: number;
  agents: AgentSummary[];
}

export interface DeathRecord {
  id: string;
  agentId: string;
  x: number;
  y: number;
  tick: number;
  cause: 'old_age' | 'hunger' | 'thirst' | 'tiredness' | 'unknown';
  timestamp: number | null;
}

export interface CellResponse {
  airHumidityPct?: number;
  soilMoisturePct?: number | null;
  x: number;
  y: number;
  height: number;
  groundType: string;
  waterDepth: number;
  baseMoveCost: number | null;
  blocksVision: boolean;
}
