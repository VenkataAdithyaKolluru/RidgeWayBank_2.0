import type { TraceRecord } from '../domain/types';

class TracingService {
  private traces: TraceRecord[] = [];

  public addTrace(trace: TraceRecord): void {
    this.traces = [trace, ...this.traces];
  }

  public getTraces(): TraceRecord[] {
    return this.traces;
  }

  public clear(): void {
    this.traces = [];
  }
}

export const tracingService = new TracingService();
