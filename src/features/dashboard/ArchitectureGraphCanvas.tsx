import React, { useMemo } from 'react';
import {
  Bot,
  Cpu,
  Database,
  FileCheck,
  Inbox,
  Layers,
  Lock,
  Scale,
  Server,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  UserCheck,
  Zap,
} from 'lucide-react';
import {
  ARCH_LAYERS,
  ARCH_NODES,
  type ArchLayerId,
  type ArchNodeMeta,
  type NodeExecStatus,
} from './architectureModel';

interface Props {
  density: 'OVERVIEW' | 'DETAILED';
  zoomPct: number;
  isSimPlaying: boolean;
  mode: 'LIVE' | 'SIMULATION';
  nodeStatuses: Record<string, NodeExecStatus>;
  selectedNodeId: string;
  onSelectNode: (id: string) => void;
}

const NODE_W = 200;
const NODE_H = 68;
const CANVAS_W = 1120;
const LAYER_HEADER_H = 36;
const LAYER_PAD_Y = 22;
const LAYER_GAP = 26;

function nodeIcon(node: ArchNodeMeta) {
  if (node.id.startsWith('mcp_')) return <Server className="w-4 h-4" />;
  if (node.layer === 'INTERFACE') {
    return node.id === 'customer_portal' ? (
      <Smartphone className="w-4 h-4" />
    ) : (
      <Inbox className="w-4 h-4" />
    );
  }
  if (node.layer === 'AUTH_API') return <Zap className="w-4 h-4" />;
  if (node.layer === 'ORCHESTRATION') return <Sparkles className="w-4 h-4" />;
  if (node.layer === 'AGENTS') return <Bot className="w-4 h-4" />;
  if (node.layer === 'LLM_MCP_TOOLS') return <Cpu className="w-4 h-4" />;
  if (node.layer === 'SERVICES') return <Layers className="w-4 h-4" />;
  if (node.layer === 'DATABASE') return <Database className="w-4 h-4" />;
  if (node.layer === 'HUMAN_APPROVAL') {
    return node.id === 'fraud_risk_desk' ? (
      <ShieldAlert className="w-4 h-4" />
    ) : node.id === 'daily_batch_exporter' ? (
      <FileCheck className="w-4 h-4" />
    ) : (
      <UserCheck className="w-4 h-4" />
    );
  }
  return node.id === 'locked_templates' ? (
    <Lock className="w-4 h-4" />
  ) : node.id === 'tracing_service' ? (
    <Scale className="w-4 h-4" />
  ) : (
    <ShieldCheck className="w-4 h-4" />
  );
}

const STATUS_BADGE: Record<
  NodeExecStatus,
  { border: string; bg: string; iconBg: string; dot: string; text: string; label: string }
> = {
  COMPLETED: {
    border: 'border-emerald-400',
    bg: 'bg-emerald-50/90',
    iconBg: 'bg-emerald-600 text-white',
    dot: 'bg-emerald-500',
    text: 'text-emerald-800',
    label: 'Done',
  },
  EXECUTING: {
    border: 'border-blue-500 ring-2 ring-blue-500/30',
    bg: 'bg-blue-50/95',
    iconBg: 'bg-blue-600 text-white',
    dot: 'bg-blue-600',
    text: 'text-blue-800',
    label: 'Live',
  },
  PENDING: {
    border: 'border-amber-400',
    bg: 'bg-amber-50/90',
    iconBg: 'bg-amber-500 text-white',
    dot: 'bg-amber-500',
    text: 'text-amber-800',
    label: 'Pending',
  },
  BLOCKED: {
    border: 'border-red-400',
    bg: 'bg-red-50/90',
    iconBg: 'bg-red-600 text-white',
    dot: 'bg-red-600',
    text: 'text-red-800',
    label: 'Alert',
  },
  INACTIVE: {
    border: 'border-[#DDD6FE]',
    bg: 'bg-white/95',
    iconBg: 'bg-[#F5F3FF] text-[#6D28D9] border border-[#DDD6FE]',
    dot: 'bg-slate-400',
    text: 'text-[#7A7596]',
    label: 'Idle',
  },
};

export const ArchitectureGraphCanvas: React.FC<Props> = ({
  density,
  zoomPct,
  isSimPlaying,
  mode,
  nodeStatuses,
  selectedNodeId,
  onSelectNode,
}) => {
  const { visibleNodes, positions, layerBands, totalHeight, edges } = useMemo(() => {
    const vNodes = ARCH_NODES.filter((n) => density === 'DETAILED' || n.overviewVisible);
    const vIds = new Set(vNodes.map((n) => n.id));
    const pos: Record<string, { x: number; y: number; cx: number; cy: number }> = {};
    const bands: Array<{
      id: ArchLayerId;
      title: string;
      y: number;
      h: number;
    }> = [];

    let cursorY = 16;
    const colsPerRow = 5;

    for (const layer of ARCH_LAYERS) {
      const lNodes = vNodes.filter((n) => n.layer === layer.id);
      if (lNodes.length === 0) continue;

      const rows = Math.ceil(lNodes.length / colsPerRow);
      const bandH = LAYER_HEADER_H + rows * (NODE_H + 14) + LAYER_PAD_Y;
      bands.push({ id: layer.id, title: layer.title, y: cursorY, h: bandH });

      for (let r = 0; r < rows; r++) {
        const rowNodes = lNodes.slice(r * colsPerRow, (r + 1) * colsPerRow);
        const totalRowW = rowNodes.length * NODE_W + (rowNodes.length - 1) * 18;
        const startX = Math.max(24, (CANVAS_W - totalRowW) / 2);
        const y = cursorY + LAYER_HEADER_H + r * (NODE_H + 14);

        rowNodes.forEach((node, cIdx) => {
          const x = startX + cIdx * (NODE_W + 18);
          pos[node.id] = {
            x,
            y,
            cx: x + NODE_W / 2,
            cy: y + NODE_H / 2,
          };
        });
      }

      cursorY += bandH + LAYER_GAP;
    }

    const edgeList: Array<{
      id: string;
      from: string;
      to: string;
      path: string;
      active: boolean;
      completed: boolean;
    }> = [];

    for (const src of vNodes) {
      const p1 = pos[src.id];
      if (!p1) continue;
      for (const dstId of src.connectedTo) {
        if (!vIds.has(dstId)) continue;
        const p2 = pos[dstId];
        if (!p2) continue;

        const sameRow = Math.abs(p1.cy - p2.cy) < 20;
        let path: string;
        if (sameRow) {
          const dir = p2.cx >= p1.cx ? 1 : -1;
          const x1 = p1.cx + dir * (NODE_W / 2);
          const x2 = p2.cx - dir * (NODE_W / 2);
          const arcY = p1.cy - 26;
          path = `M ${x1} ${p1.cy} Q ${(x1 + x2) / 2} ${arcY} ${x2} ${p2.cy}`;
        } else {
          const goingDown = p2.cy > p1.cy;
          const y1 = goingDown ? p1.y + NODE_H : p1.y;
          const y2 = goingDown ? p2.y : p2.y + NODE_H;
          const midY = (y1 + y2) / 2;
          path = `M ${p1.cx} ${y1} C ${p1.cx} ${midY}, ${p2.cx} ${midY}, ${p2.cx} ${y2}`;
        }

        const s1 = nodeStatuses[src.id] ?? 'INACTIVE';
        const s2 = nodeStatuses[dstId] ?? 'INACTIVE';
        const active =
          s1 === 'EXECUTING' ||
          s2 === 'EXECUTING' ||
          (mode === 'SIMULATION' && isSimPlaying && s1 === 'COMPLETED' && s2 !== 'INACTIVE');
        const completed = s1 === 'COMPLETED' && s2 === 'COMPLETED';

        edgeList.push({
          id: `${src.id}->${dstId}`,
          from: src.id,
          to: dstId,
          path,
          active,
          completed,
        });
      }
    }

    return {
      visibleNodes: vNodes,
      positions: pos,
      layerBands: bands,
      totalHeight: cursorY + 12,
      edges: edgeList,
    };
  }, [density, nodeStatuses, mode, isSimPlaying]);

  return (
    <div className="overflow-auto rounded-2xl border border-[#E4DFFC] bg-[#F8F7FF] p-3 max-h-[78vh]">
      <div
        className="relative origin-top-left transition-transform duration-150"
        style={{
          width: CANVAS_W,
          height: totalHeight,
          transform: `scale(${zoomPct / 100})`,
        }}
      >
        {/* Subtle Dot Grid Background */}
        <div
          className="absolute inset-0 rounded-xl opacity-60 pointer-events-none"
          style={{
            backgroundImage: 'radial-gradient(#C4B5FD 1px, transparent 1px)',
            backgroundSize: '20px 20px',
          }}
        />

        {/* Layer Swimlane Bands */}
        {layerBands.map((band) => (
          <div
            key={band.id}
            className="absolute left-2 right-2 rounded-2xl border border-[#E4DFFC] bg-white/75 backdrop-blur-xs"
            style={{ top: band.y, height: band.h }}
          >
            <div className="px-3.5 py-2 flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#6D28D9]">
                {band.title}
              </span>
            </div>
          </div>
        ))}

        {/* Curved SVG Edges + Animated Data Flow Particles */}
        <svg
          width={CANVAS_W}
          height={totalHeight}
          className="absolute inset-0 pointer-events-none"
          style={{ zIndex: 1 }}
        >
          <defs>
            <marker
              id="arrow-idle"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="5"
              markerHeight="5"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#C4B5FD" />
            </marker>
            <marker
              id="arrow-done"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="5"
              markerHeight="5"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#10B981" />
            </marker>
            <marker
              id="arrow-active"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#2563EB" />
            </marker>
          </defs>

          {edges.map((e) => {
            const isHighlighted =
              e.from === selectedNodeId || e.to === selectedNodeId || e.active;
            const stroke = e.active
              ? '#2563EB'
              : e.completed
              ? '#10B981'
              : isHighlighted
              ? '#7C3AED'
              : '#D8CEFD';
            const marker = e.active
              ? 'url(#arrow-active)'
              : e.completed
              ? 'url(#arrow-done)'
              : 'url(#arrow-idle)';
            return (
              <g key={e.id}>
                <path
                  d={e.path}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={e.active ? 2.4 : e.completed ? 1.8 : 1.3}
                  strokeDasharray={e.active ? '6 4' : undefined}
                  opacity={e.active || e.completed || isHighlighted ? 0.95 : 0.6}
                  markerEnd={marker}
                />
                {e.active && (
                  <circle r="4" fill="#2563EB">
                    <animateMotion dur="1.4s" repeatCount="indefinite" path={e.path} />
                  </circle>
                )}
              </g>
            );
          })}
        </svg>

        {/* Interactive Pictorial Nodes */}
        {visibleNodes.map((node) => {
          const p = positions[node.id];
          if (!p) return null;
          const st = nodeStatuses[node.id] ?? 'INACTIVE';
          const stStyle = STATUS_BADGE[st];
          const isSelected = selectedNodeId === node.id;

          return (
            <button
              key={node.id}
              type="button"
              onClick={() => onSelectNode(node.id)}
              style={{
                left: p.x,
                top: p.y,
                width: NODE_W,
                height: NODE_H,
                zIndex: isSelected ? 20 : 10,
              }}
              className={`absolute rounded-xl border p-2.5 text-left transition-all shadow-xs flex items-center gap-2.5 ${
                stStyle.border
              } ${stStyle.bg} ${
                isSelected ? 'ring-2 ring-[#7C3AED] shadow-md scale-[1.02]' : 'hover:shadow-sm'
              }`}
            >
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${stStyle.iconBg}`}
              >
                {nodeIcon(node)}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-bold text-[#1E1B3A] truncate">
                    {node.title}
                  </span>
                  <span className="relative flex h-2 w-2 shrink-0">
                    {st === 'EXECUTING' && (
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-500 opacity-75" />
                    )}
                    <span className={`relative inline-flex rounded-full h-2 w-2 ${stStyle.dot}`} />
                  </span>
                </div>
                <div className="text-[9.5px] font-mono text-[#7A7596] truncate mt-0.5">
                  {node.shortRole}
                </div>
                <div className={`text-[9.5px] font-semibold mt-0.5 ${stStyle.text}`}>
                  {stStyle.label}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
