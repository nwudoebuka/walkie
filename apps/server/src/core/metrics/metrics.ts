type Labels = Readonly<Record<string, string>>;

interface MetricDefinition {
  readonly name: string;
  readonly help: string;
  readonly kind: "counter" | "gauge";
}

function labelKey(labels: Labels): string {
  return Object.entries(labels)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}="${value.replaceAll('"', '\\"')}"`)
    .join(",");
}

class Metric {
  private readonly values = new Map<string, number>();

  constructor(readonly definition: MetricDefinition) {}

  add(amount: number, labels: Labels = {}): void {
    const key = labelKey(labels);
    this.values.set(key, (this.values.get(key) ?? 0) + amount);
  }

  render(): string {
    const { name, help, kind } = this.definition;
    const lines = [`# HELP ${name} ${help}`, `# TYPE ${name} ${kind}`];
    if (this.values.size === 0) {
      lines.push(`${name} 0`);
    }
    for (const [key, value] of this.values) {
      lines.push(key.length > 0 ? `${name}{${key}} ${value}` : `${name} ${value}`);
    }
    return lines.join("\n");
  }
}

export class Counter {
  constructor(private readonly metric: Metric) {}

  inc(labels: Labels = {}, amount = 1): void {
    this.metric.add(amount, labels);
  }
}

class Gauge {
  constructor(private readonly metric: Metric) {}

  inc(labels: Labels = {}): void {
    this.metric.add(1, labels);
  }

  dec(labels: Labels = {}): void {
    this.metric.add(-1, labels);
  }

}

/** Process-local metrics in the Prometheus text format; each node is scraped separately. */
export class MetricsRegistry {
  private readonly metrics: Metric[] = [];

  counter(name: string, help: string): Counter {
    return new Counter(this.register({ name, help, kind: "counter" }));
  }

  gauge(name: string, help: string): Gauge {
    return new Gauge(this.register({ name, help, kind: "gauge" }));
  }

  render(): string {
    return `${this.metrics.map((metric) => metric.render()).join("\n")}\n`;
  }

  private register(definition: MetricDefinition): Metric {
    const metric = new Metric(definition);
    this.metrics.push(metric);
    return metric;
  }
}

export interface AppMetrics {
  readonly registry: MetricsRegistry;
  readonly activeConnections: Gauge;
  readonly activeTransmissions: Gauge;
  readonly floorGrants: Counter;
  readonly floorDenials: Counter;
  readonly floorReleases: Counter;
  readonly relayFramesIn: Counter;
  readonly relayFramesRejected: Counter;
  readonly relayFramesDropped: Counter;
  readonly transcriptionsCompleted: Counter;
  readonly transcriptionsFailed: Counter;
  readonly transcriptionLatencyMsTotal: Counter;
  readonly summariesCompleted: Counter;
  readonly summariesFailed: Counter;
}

export function createAppMetrics(): AppMetrics {
  const registry = new MetricsRegistry();
  return {
    registry,
    activeConnections: registry.gauge("walkie_active_connections", "Open WebSocket connections on this node"),
    activeTransmissions: registry.gauge("walkie_active_transmissions", "Transmissions being recorded on this node"),
    floorGrants: registry.counter("walkie_floor_grants_total", "Floor requests granted"),
    floorDenials: registry.counter("walkie_floor_denials_total", "Floor requests denied"),
    floorReleases: registry.counter("walkie_floor_releases_total", "Floor releases by reason"),
    relayFramesIn: registry.counter("walkie_relay_frames_in_total", "Audio frames accepted from speakers"),
    relayFramesRejected: registry.counter("walkie_relay_frames_rejected_total", "Audio frames rejected by reason"),
    relayFramesDropped: registry.counter(
      "walkie_relay_frames_dropped_total",
      "Audio frames dropped for slow listeners",
    ),
    transcriptionsCompleted: registry.counter("walkie_transcriptions_completed_total", "Transcriptions completed"),
    transcriptionsFailed: registry.counter("walkie_transcriptions_failed_total", "Transcriptions failed for good"),
    transcriptionLatencyMsTotal: registry.counter(
      "walkie_transcription_latency_ms_total",
      "Sum of ms from end of transmission to transcript ready",
    ),
    summariesCompleted: registry.counter("walkie_summaries_completed_total", "Catch-up summaries produced"),
    summariesFailed: registry.counter("walkie_summaries_failed_total", "Catch-up summaries failed"),
  };
}
