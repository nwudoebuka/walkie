import { Queue, QueueEvents, Worker, type ConnectionOptions, type Job } from "bullmq";
import type { z } from "zod";
import type { Logger } from "@core/logging";
import type { RequestQueue } from "./job-queue";

interface BullOptions {
  readonly redisUrl: string;
  readonly logger: Logger;
  readonly concurrency?: number;
}

function connection(redisUrl: string): ConnectionOptions {
  return { url: redisUrl, maxRetriesPerRequest: null };
}

export class BullRequestQueue<In, Out> implements RequestQueue<In, Out> {
  private readonly queue: Queue;
  private readonly events: QueueEvents;
  private worker: Worker | null = null;

  constructor(
    private readonly name: string,
    private readonly inputSchema: z.ZodType<In>,
    private readonly outputSchema: z.ZodType<Out>,
    private readonly options: BullOptions,
  ) {
    this.queue = new Queue(name, {
      connection: connection(options.redisUrl),
      defaultJobOptions: {
        attempts: 1,
        removeOnComplete: { age: 300 },
        removeOnFail: { age: 3_600 },
      },
    });
    this.events = new QueueEvents(name, { connection: connection(options.redisUrl) });
    this.queue.on("error", (error) => {
      options.logger.error({ err: error, queue: name }, "queue error");
    });
    this.events.on("error", (error) => {
      options.logger.error({ err: error, queue: name }, "queue events error");
    });
  }

  async request(data: In, timeoutMs: number): Promise<Out> {
    await this.events.waitUntilReady();
    const job = await this.queue.add(this.name, data);
    const result: unknown = await job.waitUntilFinished(this.events, timeoutMs);
    return this.outputSchema.parse(result);
  }

  serve(handler: (data: In) => Promise<Out>): void {
    const worker = new Worker(
      this.name,
      async (job: Job) => handler(this.inputSchema.parse(job.data)),
      { connection: connection(this.options.redisUrl), concurrency: this.options.concurrency ?? 2 },
    );
    worker.on("error", (error) => {
      this.options.logger.error({ err: error, queue: this.name }, "worker error");
    });
    this.worker = worker;
  }

  async close(): Promise<void> {
    await this.worker?.close();
    await this.events.close();
    await this.queue.close();
  }
}
