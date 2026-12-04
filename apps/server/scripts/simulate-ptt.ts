import { parseArgs } from "node:util";
import { AudioCodec, encodeAudioFrame, serverMessage, type ClientMessage, type ServerMessage } from "@walkie/protocol";

const { values } = parseArgs({
  options: {
    url: { type: "string", default: "http://localhost:3000" },
    name: { type: "string", default: "Simulator" },
    channel: { type: "string", default: "general" },
    seconds: { type: "string", default: "2" },
  },
});

const SAMPLE_RATE = 16_000;
const FRAME_MS = 20;
const baseUrl = values.url;
const seconds = Number(values.seconds);

function toneFrame(sequence: number): Uint8Array<ArrayBuffer> {
  const samples = (SAMPLE_RATE * FRAME_MS) / 1000;
  const pcm = new Int16Array(samples);
  for (let index = 0; index < samples; index += 1) {
    const t = (sequence * samples + index) / SAMPLE_RATE;
    pcm[index] = Math.round(Math.sin(2 * Math.PI * 440 * t) * 8_000);
  }
  return encodeAudioFrame(
    { codec: AudioCodec.pcm16, sampleRate: SAMPLE_RATE, sequence, timestampMs: sequence * FRAME_MS },
    new Uint8Array(pcm.buffer),
  );
}

function print(message: ServerMessage): void {
  process.stdout.write(`<- ${JSON.stringify(message)}\n`);
}

const session = await fetch(`${baseUrl}/v1/auth/session`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ name: values.name }),
});
if (!session.ok) {
  throw new Error(`Could not create a session: HTTP ${session.status}`);
}
const { token } = (await session.json()) as { token: string };

const socket = new WebSocket(`${baseUrl.replace(/^http/, "ws")}/v1/ws?token=${encodeURIComponent(token)}`);
socket.binaryType = "arraybuffer";
const send = (message: ClientMessage): void => {
  process.stdout.write(`-> ${JSON.stringify(message)}\n`);
  socket.send(JSON.stringify(message));
};

const finished = new Promise<void>((resolve, reject) => {
  const timeout = setTimeout(() => {
    reject(new Error("No transcript within 60 seconds"));
  }, 60_000);

  socket.addEventListener("message", (event: MessageEvent) => {
    if (event.data instanceof ArrayBuffer) {
      return;
    }
    const message = serverMessage.parse(JSON.parse(String(event.data)));
    print(message);
    if (message.type === "session.ready") {
      send({ type: "join", channelId: values.channel });
    }
    if (message.type === "channel.joined") {
      send({ type: "floor.request", channelId: values.channel });
    }
    if (message.type === "floor.granted") {
      const total = Math.round((seconds * 1000) / FRAME_MS);
      process.stdout.write(`-> streaming ${total} audio frames (${seconds}s of a 440 Hz tone)\n`);
      let sequence = 0;
      const timer = setInterval(() => {
        socket.send(toneFrame(sequence));
        sequence += 1;
        if (sequence >= total) {
          clearInterval(timer);
          send({ type: "floor.release", channelId: values.channel });
        }
      }, FRAME_MS);
    }
    if (message.type === "transcript.ready" || message.type === "transcript.failed") {
      clearTimeout(timeout);
      resolve();
    }
    if (message.type === "floor.denied") {
      clearTimeout(timeout);
      reject(new Error("Floor denied: someone else is talking"));
    }
  });
  socket.addEventListener("close", (event: CloseEvent) => {
    clearTimeout(timeout);
    reject(new Error(`Socket closed: ${event.code} ${event.reason}`));
  });
});

try {
  await finished;
  socket.close();
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  socket.close();
  process.exitCode = 1;
}
