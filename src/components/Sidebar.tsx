'use client';

import { useEffect, useRef, useState } from 'react';
import type {
  AgentDetail,
  AgentInViewEntity,
  CellResponse,
  MemoryEntry,
  ObjectCatalog,
  WorldMeta,
  WorldObject,
} from '@/lib/types';
import type { HoverInfo } from './MapCanvas';
import { MemoryModal } from './MemoryModal';
import { elevationTemperatureOffset, rowTemperature } from '@/lib/terrainTemperature';

interface Props {
  meta: WorldMeta | null;
  objectCatalog: ObjectCatalog | null;
  layer: 'height' | 'groundType' | 'waterDepth';
  onLayer: (l: 'height' | 'groundType' | 'waterDepth') => void;
  selected: HoverInfo | null;
  tileDetail: CellResponse | null;
  selectedObject: WorldObject | null;
  selectedAgent: AgentDetail | null;
  following: boolean;
  onToggleFollow: () => void;
  backendOk: boolean;
  showChunkGrid: boolean;
  onToggleChunkGrid: (v: boolean) => void;
  showObjects: boolean;
  onToggleObjects: (v: boolean) => void;
  showVision: boolean;
  onToggleVision: (v: boolean) => void;
  showClusterExtents: boolean;
  onToggleClusterExtents: (v: boolean) => void;
  tickCount: number;
  lightPhase: 'day' | 'night' | null;
  season: { year: number; season: string; dayOfSeason: number } | null;
  population: { alive: number; births: number; cap: number } | null;
  climate: { weather: string; temperatureC: number } | null;
  onShowTutorial: () => void;
  onShowStatistics: () => void;
}

function row(label: string, value: React.ReactNode) {
  return (
    <div className="flex justify-between gap-4 text-sm py-0.5 md:text-xs">
      <span className="shrink-0 text-gray-400">{label}</span>
      <span className="min-w-0 break-words text-right text-gray-100 tabular-nums">{value}</span>
    </div>
  );
}

// Color-per-type dot used in the memory list to match the map legend glyphs.
const MEMORY_TYPE_COLOR: Record<string, string> = {
  tree: '#2f7a2d',
  rock: '#8d8d95',
  food: '#c8372d',
  water_source: '#3d8ed0',
  rest_spot: '#8a6436',
  agent: '#ffb84d',
};

// Gradient from green (low) to yellow to red (high) based on need value.
// Mirrors the intent of "0 = safe, 1 = critical" at a glance.
function needColor(v: number): string {
  const clamped = Math.max(0, Math.min(1, v));
  if (clamped < 0.5) {
    // green -> yellow
    const t = clamped / 0.5;
    const r = Math.round(60 + t * (220 - 60));
    const g = Math.round(180 - t * (180 - 180));
    const b = Math.round(80 - t * 80);
    return `rgb(${r},${g},${b})`;
  }
  // yellow -> red
  const t = (clamped - 0.5) / 0.5;
  const r = Math.round(220 + t * (235 - 220));
  const g = Math.round(180 - t * (180 - 60));
  const b = Math.round(0 + t * 40);
  return `rgb(${r},${g},${b})`;
}

function NeedBar({ label, value, accent }: { label: string; value: number; accent: string }) {
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);
  const color = needColor(value);
  return (
    <div className="text-[11px] py-0.5">
      <div className="flex justify-between tabular-nums">
        <span className="text-gray-400">
          <span
            className="inline-block w-1.5 h-1.5 rounded-full mr-1 align-middle"
            style={{ backgroundColor: accent }}
          />
          {label}
        </span>
        <span className="text-gray-100">{pct}%</span>
      </div>
      <div className="h-1.5 bg-black/40 rounded overflow-hidden mt-0.5">
        <div
          className="h-full transition-all"
          style={{ width: `${pct}%`, backgroundColor: color }}
        />
      </div>
    </div>
  );
}

function NeedsPanel({ agent }: { agent: AgentDetail }) {
  const inAction = ['eating', 'drinking', 'resting'].includes(agent.state);
  return (
    <div className="mt-2 pt-2 border-t border-white/5">
      <div className="flex justify-between text-xs text-gray-400 mb-1">
        <span className="uppercase">Needs</span>
        {inAction ? (
          <span className="text-emerald-400 tabular-nums">
            {agent.state} · {agent.actionTicksRemaining}t left
          </span>
        ) : null}
      </div>
      <NeedBar label="thirst" value={agent.thirst} accent="#3d8ed0" />
      <NeedBar label="hunger" value={agent.hunger} accent="#c8372d" />
      <NeedBar label="tiredness" value={agent.tiredness} accent="#8a6fb8" />
    </div>
  );
}

function MemoryPanel({ memory, currentTick, agentId }: { memory: MemoryEntry[]; currentTick: number; agentId: string }) {
  const [isModalOpen, setIsModalOpen] = useState(false);

  const sorted = [...memory].sort((a, b) => b.confidence - a.confidence);
  const top = sorted.slice(0, 5);

  // Count individuals and cluster groups separately per type so chips read
  // "tree ×12 · group ×1 (Σ18)" — you can see at a glance how much of the
  // memory is compressed into clusters.
  type Bucket = { entities: number; clusters: number; members: number };
  const byType = new Map<string, Bucket>();
  let clusterCount = 0;
  let clusterMemberCount = 0;
  for (const m of memory) {
    const bucket = byType.get(m.type) ?? { entities: 0, clusters: 0, members: 0 };
    if (m.kind === 'cluster') {
      bucket.clusters += 1;
      bucket.members += m.count;
      clusterCount += 1;
      clusterMemberCount += m.count;
    } else {
      bucket.entities += 1;
    }
    byType.set(m.type, bucket);
  }

  return (
    <div className="mt-3 pt-2 border-t border-white/5">
      <div className="flex justify-between text-xs text-gray-400 mb-1">
        <span className="uppercase">Memory</span>
        <div className="flex items-center gap-2">
          <span className="tabular-nums">
            {memory.length} {memory.length === 1 ? 'entry' : 'entries'}
            {clusterCount > 0 ? (
              <span className="text-gray-500">
                {' '}· {clusterCount} group{clusterCount === 1 ? '' : 's'} (Σ{clusterMemberCount})
              </span>
            ) : null}
          </span>
          {memory.length > 0 && (
            <button
              onClick={() => setIsModalOpen(true)}
              className="px-2 py-0.5 text-xs bg-blue-600 hover:bg-blue-700 rounded transition-colors"
              title="Inspect all memory items"
            >
              View All
            </button>
          )}
        </div>
      </div>
      {memory.length === 0 ? (
        <p className="text-[11px] text-gray-500">Nothing remembered yet.</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-1 mb-1.5">
            {Array.from(byType.entries()).map(([t, b]) => (
              <span
                key={t}
                className="text-[10px] px-1.5 py-0.5 rounded bg-black/30 text-gray-300 tabular-nums"
              >
                <span
                  className="inline-block w-1.5 h-1.5 rounded-full mr-1 align-middle"
                  style={{ backgroundColor: MEMORY_TYPE_COLOR[t] ?? '#aaa' }}
                />
                {t}
                {b.entities > 0 ? ` ×${b.entities}` : ''}
                {b.clusters > 0 ? (
                  <span className="text-yellow-400/80">
                    {b.entities > 0 ? ' · ' : ' '}
                    ◯{b.clusters} (Σ{b.members})
                  </span>
                ) : null}
              </span>
            ))}
          </div>
          <ul className="space-y-1">
            {top.map((m) => {
              const ticksAgo = Math.max(0, currentTick - m.lastSeenTick);
              const confPct = Math.round(m.confidence * 100);
              const color = MEMORY_TYPE_COLOR[m.type] ?? '#aaa';
              return (
                <li key={m.id} className="text-[11px]">
                  <div className="flex justify-between tabular-nums">
                    <span className="truncate">
                      {m.kind === 'cluster' ? (
                        <span
                          className="inline-block w-2 h-2 rounded-full mr-1 align-middle border"
                          style={{
                            backgroundColor: `${color}33`,
                            borderColor: color,
                          }}
                        />
                      ) : (
                        <span
                          className="inline-block w-1.5 h-1.5 rounded-full mr-1 align-middle"
                          style={{ backgroundColor: color }}
                        />
                      )}
                      {m.kind === 'cluster' ? (
                        <>
                          {m.type} group
                          <span className="text-yellow-400/80"> ×{m.count}</span>
                          <span className="text-gray-500">
                            {' '}({Math.round(m.x)},{Math.round(m.y)}) ≈r{m.radius.toFixed(1)}
                          </span>
                        </>
                      ) : (
                        <>
                          {m.type}
                          <span className="text-gray-500"> ({m.x},{m.y})</span>
                        </>
                      )}
                    </span>
                    <span className="text-gray-500 ml-2">
                      {ticksAgo === 0 ? 'now' : `-${ticksAgo}t`}
                    </span>
                  </div>
                  <div className="h-1 bg-black/40 rounded overflow-hidden mt-0.5">
                    <div
                      className={m.kind === 'cluster' ? 'h-full bg-emerald-400/80' : 'h-full bg-yellow-400/80'}
                      style={{ width: `${confPct}%` }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
      <MemoryModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        memory={memory}
        currentTick={currentTick}
        agentId={agentId}
      />
    </div>
  );
}

export default function Sidebar({
  meta,
  objectCatalog,
  layer,
  onLayer,
  selected,
  tileDetail,
  selectedObject,
  selectedAgent,
  following,
  onToggleFollow,
  backendOk,
  showChunkGrid,
  onToggleChunkGrid,
  showObjects,
  onToggleObjects,
  showVision,
  onToggleVision,
  showClusterExtents,
  onToggleClusterExtents,
  tickCount,
  lightPhase,
  season,
  population,
  climate,
  onShowTutorial,
  onShowStatistics,
}: Props) {
  const selectedRef = useRef<HTMLElement | null>(null);
  const selectedId = selectedAgent?.id;
  const selectedDefinition = objectCatalog?.definitions.find(definition => definition.id === (selectedObject?.definitionId ?? selectedObject?.type));
  const temperatureModel = meta?.temperatureModel;
  const selectedTileTemperature = meta && temperatureModel && climate && selected?.height != null
    ? rowTemperature(climate.temperatureC, selected.worldY, meta.height, temperatureModel)
      + elevationTemperatureOffset(selected.height - meta.terrain.seaLevel, temperatureModel)
    : undefined;
  const carriedFruit = selectedAgent?.inventory?.[0];
  const carriedSourceName = carriedFruit && (objectCatalog?.definitions.find(definition => definition.id === carriedFruit.definitionId)?.name ?? 'food source');
  useEffect(() => {
    if (selectedId && window.matchMedia('(max-width: 767px)').matches) {
      selectedRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }
  }, [selectedId]);
  return (
    <aside className="h-full w-full min-w-0 bg-panel p-4 flex flex-col gap-4 overflow-y-auto overscroll-contain md:border-l md:border-white/5" style={{ touchAction: 'pan-y' }}>
      <div>
        <div className="flex items-center gap-2">
          <span className={`inline-block w-2 h-2 rounded-full ${backendOk ? 'bg-emerald-400' : 'bg-red-400'}`} />
          <h1 className="text-sm font-semibold tracking-wide">Life Simulation v3</h1>
        </div>
        <p className="text-xs text-gray-400 mt-1">Autonomous world viewer</p>
      </div>

      <section className="bg-panelSoft rounded p-3">
        <h2 className="text-xs uppercase text-gray-400 mb-2">World</h2>
        {meta ? (
          <>
            {row('seed', meta.seed)}
            {row('size', `${meta.width} × ${meta.height}`)}
            <div className="mt-2 pt-2 border-t border-white/5">
              <button
                onClick={onShowStatistics}
                className="w-full min-h-11 px-2 py-1 bg-blue-600 text-white text-sm md:text-xs rounded hover:bg-blue-700 transition-colors"
              >
                📊 World Statistics
              </button>
            </div>
          </>
        ) : (
          <p className="text-xs text-gray-500">loading…</p>
        )}
      </section>

      <section className="bg-panelSoft rounded p-3">
        <h2 className="text-xs uppercase text-gray-400 mb-2">Layer</h2>
        <div className="grid grid-cols-3 gap-1">
          {(['height', 'groundType', 'waterDepth'] as const).map((l) => (
            <button
              key={l}
              onClick={() => onLayer(l)}
              className={`min-h-11 text-xs px-1 py-1 rounded border transition ${layer === l
                ? 'bg-accent/20 border-accent text-accent'
                : 'bg-black/20 border-white/10 text-gray-300 hover:bg-white/5'
                }`}
            >
              {l}
            </button>
          ))}
        </div>
        {temperatureModel && layer !== 'waterDepth' && <p className="mt-2 text-xs text-gray-400">
          Pale ground near freezing · amber above 28°C
        </p>}
      </section>

      <section className="bg-panelSoft rounded p-3 flex flex-col gap-2">
        <h2 className="text-xs uppercase text-gray-400">Overlays</h2>
        <label className="flex min-h-11 items-center gap-2 text-sm md:text-xs cursor-pointer">
          <input
            type="checkbox"
            checked={showObjects}
            onChange={(e) => onToggleObjects(e.target.checked)}
            className="accent-emerald-500"
          />
          <span>Objects</span>
        </label>
        {showObjects ? (
          <div className="grid grid-cols-2 gap-x-2 gap-y-1 pt-1 pl-6 text-[11px] text-gray-300">
            <div className="flex items-center gap-1.5">
              <span
                className="inline-block w-2.5 h-2.5 bg-[#2f7a2d]"
                style={{ clipPath: 'polygon(50% 0%, 100% 100%, 0% 100%)' }}
              />
              tree
            </div>
            <div className="flex items-center gap-1.5">
              <span
                className="inline-block w-2.5 h-2.5 bg-[#8d8d95]"
                style={{ clipPath: 'polygon(15% 60%, 40% 10%, 80% 20%, 100% 60%, 65% 95%, 25% 85%)' }}
              />
              rock
            </div>
            <div className="flex items-center gap-1.5">
              <span className="inline-block w-2.5 h-2.5 rounded-full bg-[#c8372d] border border-black/60" />
              berries
            </div>
            <div className="flex items-center gap-1.5">
              <span
                className="inline-block w-2.5 h-2.5 bg-[#3d8ed0]"
                style={{ clipPath: 'polygon(50% 0%, 100% 60%, 75% 100%, 25% 100%, 0% 60%)' }}
              />
              water
            </div>
            <div className="flex items-center gap-2">
              <span className="relative inline-block w-2.5 h-2.5">
                <span className="absolute inset-0 rounded-full bg-[#8a6436] border border-black/60" />
                <span className="absolute inset-[30%] rounded-full bg-[#3a2614]" />
              </span>
              nest (rest)
            </div>
            <div className="flex items-center gap-2">
              <span className="inline-block w-2.5 h-2.5 rounded-full bg-[#ffb84d] border border-black/80" />
              agent
            </div>
          </div>
        ) : null}
        <label className="flex min-h-11 items-center gap-2 text-sm md:text-xs cursor-pointer">
          <input
            type="checkbox"
            checked={showVision}
            onChange={(e) => onToggleVision(e.target.checked)}
            className="accent-yellow-400"
          />
          <span>Vision</span>
          <span className="ml-auto text-gray-500">
            {meta?.perception
              ? `${meta.perception.coneDeg}° · near ${meta.perception.nearRadius}`
              : 'selected agent'}
          </span>
        </label>
        {showVision ? (
          <label className="flex min-h-11 items-center gap-2 text-sm md:text-xs cursor-pointer pl-6">
            <input
              type="checkbox"
              checked={showClusterExtents}
              onChange={(e) => onToggleClusterExtents(e.target.checked)}
              className="accent-emerald-400"
            />
            <span>Cluster extents</span>
            <span className="ml-auto text-gray-500">
              {meta?.perception?.clusterRadius !== undefined
                ? `≥${meta.perception.clusterMinCount ?? 3} · r${meta.perception.clusterRadius}`
                : 'groups'}
            </span>
          </label>
        ) : null}
        <label className="flex min-h-11 items-center gap-2 text-sm md:text-xs cursor-pointer">
          <input
            type="checkbox"
            checked={showChunkGrid}
            onChange={(e) => onToggleChunkGrid(e.target.checked)}
            className="accent-red-500"
          />
          <span>Chunk grid</span>
          <span className="ml-auto text-gray-500">
            {meta ? `${meta.chunkSize}×${meta.chunkSize}` : ''}
          </span>
        </label>
      </section>

      <section className="bg-panelSoft rounded p-3">
        <h2 className="text-xs uppercase text-gray-400 mb-2">Simulation</h2>
        {row('ticks', tickCount)}
        {population && row('living agents', `${population.alive} / ${population.cap}`)}
        {population && row('births', population.births)}
        {row('world time', (() => {
          const ticksPerDay = meta?.simulation.ticksPerDay ?? 360;
          const minute = Math.floor((tickCount % ticksPerDay) * 1440 / ticksPerDay);
          const hour = Math.floor(minute / 60);
          return `Day ${Math.floor(tickCount / ticksPerDay) + 1}, ${String(hour).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')} (${lightPhase ?? (hour >= 6 && hour < 18 ? 'day' : 'night')})`;
        })())}
        {season && row('season', `${season.season}, year ${season.year} · day ${season.dayOfSeason}`)}
        {climate && row('weather', climate.weather.replaceAll('_', ' '))}
        {climate && row('equator air', `${climate.temperatureC.toFixed(1)}°C`)}
        <div className="text-xs text-gray-500 pt-1">
          Running automatically
        </div>
      </section>

      <section ref={selectedRef} className="bg-panelSoft rounded p-3">
        <h2 className="text-xs uppercase text-gray-400 mb-2">Selected</h2>
        {selectedAgent ? (
          <>
            <div className="text-xs font-medium text-emerald-400 mb-2">Agent</div>
            <button onClick={onToggleFollow} aria-pressed={following} className={`mb-3 min-h-11 w-full rounded-lg border px-3 text-sm font-semibold ${following ? 'border-amber-300 bg-amber-500/20 text-amber-200' : 'border-white/20 bg-gray-800 text-white'}`}>{following ? 'Following agent · On' : 'Follow agent · Off'}</button>
            {row('id', selectedAgent.id)}
            {row('x, y', `${selectedAgent.x}, ${selectedAgent.y}`)}
            {row('facing', `${((selectedAgent.facing * 180) / Math.PI).toFixed(0)}°`)}
            {row('sex', selectedAgent.sex)}
            {selectedAgent.species && row('species', selectedAgent.species)}
            {selectedAgent.lifeStage && row('life stage', selectedAgent.lifeStage)}
            {selectedAgent.parentIds && selectedAgent.parentIds.length > 0
              && row('parents', selectedAgent.parentIds.join(' + '))}
            {row('age', `${selectedAgent.ageDays ?? selectedAgent.age} simulated days`)}
            {selectedAgent.lifespanDays !== undefined && <>
              {row('lifespan potential', `${selectedAgent.lifespanDays} days`)}
            </>}
            {row('state', selectedAgent.state)}
            {row('behavior', selectedAgent.behavior?.id?.replaceAll('_', ' ') ?? '—')}
            {row('goal', selectedAgent.currentGoal ? (
              <span>
                {selectedAgent.currentGoal.type}
                <span className="text-gray-500"> ({selectedAgent.currentGoal.targetX}, {selectedAgent.currentGoal.targetY})</span>
                {selectedAgent.currentGoal.memoryConfidence !== undefined ? (
                  <span className="text-yellow-400/80 ml-1">
                    · mem {Math.round(selectedAgent.currentGoal.memoryConfidence * 100)}%
                  </span>
                ) : null}
              </span>
            ) : '---')}
            {row('action', selectedAgent.currentAction?.replaceAll('_', ' ') ?? '—')}
            {row('carrying', carriedFruit ? `Fruit from ${carriedSourceName}` : 'Nothing')}
            {carriedFruit && row('fruit source', carriedFruit.sourceId)}
            {row('path', `${selectedAgent.pathIndex} / ${selectedAgent.pathLength}`)}
            {row('sleep rhythm', selectedAgent.traits.circadianType ?? '—')}
            {row('vision', `${selectedAgent.effectiveVisionRange ?? selectedAgent.traits.visionRange} / ${selectedAgent.traits.visionRange} cells`)}
            {selectedAgent.temperatureC !== undefined && row('local air', `${selectedAgent.temperatureC.toFixed(1)}°C`)}
            {selectedAgent.airHumidityPct != null && row('air humidity', `${selectedAgent.airHumidityPct}%`)}
            {selectedAgent.soilMoisturePct != null && row('soil moisture', `${selectedAgent.soilMoisturePct}%`)}
            {row('walking pace', `${selectedAgent.moveCellsPerStep ?? 1} cells / 2 ticks`)}

            <NeedsPanel agent={selectedAgent} />
            <MemoryPanel memory={selectedAgent.memory} currentTick={tickCount} agentId={selectedAgent.id} />
          </>
        ) : selectedObject ? (
          <>
            <div className="text-xs font-medium text-blue-400 mb-2">{selectedDefinition?.name ?? 'Object'}</div>
            {selectedDefinition ? row('category', selectedDefinition.category) : null}
            {row('type', selectedObject.type)}
            {selectedDefinition ? row('definition', selectedDefinition.id) : null}
            {row('id', selectedObject.id)}
            {row('x, y', `${selectedObject.x}, ${selectedObject.y}`)}
          </>
        ) : selected ? (
          <>
            <div className="text-xs font-medium text-gray-400 mb-2">Tile</div>
            {row('x, y', `${selected.worldX}, ${selected.worldY}`)}
            {row('height', selected.height != null ? `${selected.height.toFixed(2)} m` : '—')}
            {selectedTileTemperature !== undefined && row('local air', `≈ ${selectedTileTemperature.toFixed(1)}°C`)}
            {tileDetail?.airHumidityPct != null && row('air humidity', `${tileDetail.airHumidityPct}%`)}
            {tileDetail?.soilMoisturePct != null && row('soil moisture', `${tileDetail.soilMoisturePct}%`)}
            {row('ground', selected.groundType ?? '—')}
            {row('water', selected.waterDepth != null ? `${selected.waterDepth.toFixed(2)} m` : '—')}
            {row('move cost', selected.moveCost != null ? selected.moveCost.toFixed(2) : '∞')}
          </>
        ) : (
          <p className="text-sm text-gray-400 md:text-xs">Tap an agent, object, or tile to inspect it.</p>
        )}
      </section>

      <section className="bg-panelSoft rounded p-3 text-xs text-gray-400 leading-relaxed">
        <h2 className="text-xs uppercase text-gray-400 mb-2">Controls</h2>
        <p><b>Drag or swipe</b> — pan</p>
        <p><b>Wheel, pinch, or + / −</b> — zoom</p>
        <p><b>Click or tap</b> — inspect an agent, object, or tile</p>
        <p><b>Find agent</b> — jump to a living agent</p>
        <p className="mt-2 text-gray-500">World wraps seamlessly on both axes.</p>
        <a href="/admin/objects" className="mt-3 flex min-h-11 items-center justify-center rounded border border-white/15 bg-gray-800 text-sm font-medium text-gray-100 md:text-xs">Object catalogue & draft editor</a>
        <a href="/admin/world" className="mt-2 flex min-h-11 items-center justify-center rounded border border-red-400/30 bg-gray-800 text-sm font-medium text-red-200 md:text-xs">World administration</a>

        <div className="mt-3 pt-3 border-t border-white/5">
          <button
            onClick={onShowTutorial}
            className="w-full min-h-11 px-3 py-2 bg-blue-600/20 border border-blue-500/30 text-blue-400 rounded hover:bg-blue-600/30 hover:border-blue-500/50 transition-colors text-sm md:text-xs font-medium"
          >
            📖 Show Tutorial
          </button>
        </div>
      </section>
    </aside>
  );
}
