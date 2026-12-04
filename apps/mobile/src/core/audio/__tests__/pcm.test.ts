import {
  floatToPcm16,
  littleEndianBytesToPcm16,
  pcm16ToFloat,
  pcm16ToLittleEndianBytes,
  resampleLinear,
  rmsLevel,
} from "../pcm";

describe("pcm", () => {
  it("converts float samples to int16 with clamping", () => {
    expect(Array.from(floatToPcm16(new Float32Array([0, 1, -1, 2, -2, 0.5])))).toEqual([
      0, 32767, -32768, 32767, -32768, 16384,
    ]);
  });

  it("round-trips int16 through float", () => {
    const original = new Int16Array([0, 1000, -1000, 32767, -32768]);
    expect(Array.from(floatToPcm16(pcm16ToFloat(original)))).toEqual(Array.from(original));
  });

  it("writes and reads little-endian bytes", () => {
    const samples = new Int16Array([1, -2, 0x1234]);
    const bytes = pcm16ToLittleEndianBytes(samples);
    expect(Array.from(bytes)).toEqual([0x01, 0x00, 0xfe, 0xff, 0x34, 0x12]);
    expect(Array.from(littleEndianBytesToPcm16(bytes))).toEqual([1, -2, 0x1234]);
  });

  it("reads samples from a view with an offset", () => {
    const buffer = new Uint8Array([0xff, 0x02, 0x00]);
    expect(Array.from(littleEndianBytesToPcm16(buffer.subarray(1)))).toEqual([2]);
  });

  it("resamples 48 kHz to 16 kHz with a third of the samples", () => {
    const input = new Float32Array(480).map((_, i) => i / 480);
    const output = resampleLinear(input, 48_000, 16_000);
    expect(output).toHaveLength(160);
    expect(output[1]).toBeCloseTo(3 / 480);
  });

  it("returns the input when rates match", () => {
    const input = new Float32Array([0.1, 0.2]);
    expect(resampleLinear(input, 16_000, 16_000)).toBe(input);
  });

  it("measures level", () => {
    expect(rmsLevel(new Float32Array([]))).toBe(0);
    expect(rmsLevel(new Float32Array([0.5, -0.5]))).toBeCloseTo(0.5);
  });
});
