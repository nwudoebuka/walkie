import { silentLogger } from "../../../test-utils/silent-logger";
import { createRealtimeClient, type ConnectionStatus, type SocketLike } from "../realtime-client";

class FakeSocket implements SocketLike {
  binaryType = "blob";
  readyState = 0;
  onopen: (() => void) | null = null;
  onclose: ((event: { code: number; reason: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  readonly sent: (string | ArrayBuffer)[] = [];
  closedWith: number | null = null;

  constructor(readonly url: string) {}

  send(data: string | ArrayBuffer): void {
    this.sent.push(data);
  }

  close(code?: number): void {
    this.closedWith = code ?? null;
  }

  open(): void {
    this.readyState = 1;
    this.onopen?.();
  }

  drop(code: number): void {
    this.readyState = 3;
    this.onclose?.({ code, reason: "" });
  }
}

function setup() {
  const sockets: FakeSocket[] = [];
  const statuses: ConnectionStatus[] = [];
  const client = createRealtimeClient({
    url: "wss://example.test/v1/ws",
    logger: silentLogger,
    socketFactory: (url) => {
      const socket = new FakeSocket(url);
      sockets.push(socket);
      return socket;
    },
    random: () => 1,
  });
  client.onStatus((status) => statuses.push(status));
  const latest = () => {
    const socket = sockets[sockets.length - 1];
    if (socket === undefined) {
      throw new Error("no socket opened");
    }
    return socket;
  };
  return { client, sockets, statuses, latest };
}

describe("realtime client", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("connects with the token in the query string and receives binary audio", () => {
    const { client, latest, statuses } = setup();
    const frames: Uint8Array[] = [];
    client.onAudio((frame) => frames.push(frame));

    client.connect("tok en");
    expect(latest().url).toBe("wss://example.test/v1/ws?token=tok%20en");
    expect(latest().binaryType).toBe("arraybuffer");
    latest().open();
    latest().onmessage?.({ data: new Uint8Array([1, 2]).buffer });

    expect(statuses).toEqual(["connecting", "open"]);
    expect(frames.map((frame) => Array.from(frame))).toEqual([[1, 2]]);
  });

  it("delivers valid control messages and ignores invalid ones", () => {
    const { client, latest } = setup();
    const types: string[] = [];
    client.onMessage((message) => types.push(message.type));
    client.connect("t");
    latest().open();

    latest().onmessage?.({ data: "not json" });
    latest().onmessage?.({ data: JSON.stringify({ type: "made.up" }) });
    latest().onmessage?.({ data: JSON.stringify({ type: "channel.left", channelId: "general" }) });

    expect(types).toEqual(["channel.left"]);
  });

  it("reconnects with backoff after the connection drops", () => {
    const { client, sockets, latest, statuses } = setup();
    client.connect("t");
    latest().open();
    latest().drop(1006);

    expect(statuses[statuses.length - 1]).toBe("reconnecting");
    expect(sockets).toHaveLength(1);
    jest.advanceTimersByTime(500);
    expect(sockets).toHaveLength(2);
    latest().drop(1006);
    jest.advanceTimersByTime(999);
    expect(sockets).toHaveLength(2);
    jest.advanceTimersByTime(1);
    expect(sockets).toHaveLength(3);
  });

  it("stops and reports unauthorized when the server rejects the token", () => {
    const { client, sockets, latest, statuses } = setup();
    client.connect("expired");
    latest().drop(1008);
    jest.advanceTimersByTime(60_000);
    expect(sockets).toHaveLength(1);
    expect(statuses[statuses.length - 1]).toBe("unauthorized");
  });

  it("does not reconnect after an explicit disconnect", () => {
    const { client, sockets, latest } = setup();
    client.connect("t");
    latest().open();
    client.disconnect();
    expect(latest().closedWith).toBe(1000);
    jest.advanceTimersByTime(60_000);
    expect(sockets).toHaveLength(1);
    expect(client.status()).toBe("closed");
  });

  it("only sends while open, and sends exactly the frame bytes", () => {
    const { client, latest } = setup();
    client.connect("t");
    expect(client.send({ type: "join", channelId: "general" })).toBe(false);
    latest().open();

    expect(client.send({ type: "join", channelId: "general" })).toBe(true);
    const backing = new Uint8Array([9, 1, 2, 3, 9]);
    expect(client.sendBinary(backing.subarray(1, 4))).toBe(true);

    const [json, binary] = latest().sent;
    expect(JSON.parse(String(json))).toEqual({ type: "join", channelId: "general" });
    expect(Array.from(new Uint8Array(binary as ArrayBuffer))).toEqual([1, 2, 3]);
  });
});
