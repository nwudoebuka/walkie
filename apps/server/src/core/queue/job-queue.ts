/** Work done by a worker on behalf of a waiting caller, e.g. an HTTP request. */
export interface RequestQueue<In, Out> {
  request(data: In, timeoutMs: number): Promise<Out>;
  serve(handler: (data: In) => Promise<Out>): void;
  close(): Promise<void>;
}
