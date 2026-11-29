import type { TraceRecord } from '../domain/types';

export interface AgentCostBreakdown {
  agentId: string;
  agentName: string;
  runs: number;
  totalTokens: number;
  totalCostInr: number;
}

export interface CostSummary {
  totalCostInr: number;
  totalTokens: number;
  totalRuns: number;
  avgCostPerRunInr: number;
  avgCostPerDisputeInr: number;
  projectedMonthlyCostAt52kInr: number;
  byAgent: AgentCostBreakdown[];
}

export function computeCostSummary(
  traces: TraceRecord[],
  activeDisputeCount: number
): CostSummary {
  const byAgentMap = new Map<string, AgentCostBreakdown>();
  let totalCostInr = 0;
  let totalTokens = 0;
  const distinctDisputes = new Set<string>();

  for (const t of traces) {
    const tokens = t.inputTokens + t.outputTokens;
    totalCostInr += t.costInr;
    totalTokens += tokens;
    if (t.disputeId) distinctDisputes.add(t.disputeId);

    const existing = byAgentMap.get(t.agentId) ?? {
      agentId: t.agentId,
      agentName: t.agentName,
      runs: 0,
      totalTokens: 0,
      totalCostInr: 0,
    };
    existing.runs += 1;
    existing.totalTokens += tokens;
    existing.totalCostInr = Number((existing.totalCostInr + t.costInr).toFixed(4));
    byAgentMap.set(t.agentId, existing);
  }

  const denomDisputes = Math.max(1, distinctDisputes.size || activeDisputeCount || 1);
  const avgCostPerDisputeInr =
    traces.length > 0 ? Number((totalCostInr / denomDisputes).toFixed(2)) : 1.85;

  return {
    totalCostInr: Number(totalCostInr.toFixed(2)),
    totalTokens,
    totalRuns: traces.length,
    avgCostPerRunInr:
      traces.length > 0 ? Number((totalCostInr / traces.length).toFixed(2)) : 0,
    avgCostPerDisputeInr,
    projectedMonthlyCostAt52kInr: Math.round(avgCostPerDisputeInr * 52_000),
    byAgent: Array.from(byAgentMap.values()),
  };
}
