import { act, fireEvent, screen } from "@testing-library/react-native";
import { Container } from "@core/di/container";
import { microphonePermissionToken } from "@core/di/core-tokens";
import { FakeMicrophonePermission } from "../../../../test-utils/fake-audio";
import { createPttTestRig } from "../../../../test-utils/ptt-test-setup";
import { renderWithContainer } from "../../../../test-utils/render-with-container";
import { floorGatewayToken } from "../dependencies";
import { PttPanel } from "../ptt-panel";
import { usePushToTalk } from "../hooks/use-push-to-talk";

jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(async () => undefined),
  notificationAsync: jest.fn(async () => undefined),
  ImpactFeedbackStyle: { Heavy: "heavy", Light: "light" },
  NotificationFeedbackType: { Error: "error" },
}));
jest.mock("expo-linking", () => ({ openSettings: jest.fn(async () => undefined) }));

function Harness() {
  const ptt = usePushToTalk("general", "me");
  return <PttPanel ptt={ptt} ready />;
}

async function setup(permission = new FakeMicrophonePermission()) {
  const { realtime, capture, gateway } = createPttTestRig();
  const container = new Container()
    .bind(floorGatewayToken, gateway)
    .bind(microphonePermissionToken, permission);
  await renderWithContainer(<Harness />, container);
  return { realtime, capture };
}

const button = () => screen.getByRole("button", { name: /talk|live|channel|getting|sending|can't/i });
const status = (name: string) => screen.getByRole("button", { name });

describe("PttPanel", () => {
  it("goes live while held and sends when released", async () => {
    const { realtime, capture } = await setup();
    await fireEvent(button(), "pressIn");
    expect(realtime.sent).toEqual([{ type: "floor.request", channelId: "general" }]);

    await act(async () => {
      realtime.emit({ type: "floor.granted", channelId: "general", transmissionId: "t1", maxDurationMs: 60_000 });
    });
    expect(status("You're live")).toBeTruthy();
    expect(capture.recording).toBe(true);

    await fireEvent(button(), "pressOut");
    expect(status("Sending…")).toBeTruthy();
    expect(realtime.sent[1]).toEqual({ type: "floor.release", channelId: "general" });
  });

  it("shows who is talking and blocks the button's request", async () => {
    const { realtime } = await setup();
    await act(async () => {
      realtime.emit({ type: "floor.taken", channelId: "general", speaker: { id: "sam", name: "Sam" }, transmissionId: "t1" });
    });
    expect(status("Sam is talking")).toBeTruthy();

    await fireEvent(button(), "pressIn");
    expect(status("Sam has the channel")).toBeTruthy();
    expect(realtime.sent).toEqual([]);
  });

  it("asks for the microphone on first press and offers Settings when refused", async () => {
    const { realtime } = await setup(new FakeMicrophonePermission("undetermined", "denied"));
    await fireEvent(button(), "pressIn");
    expect(screen.getByText("Microphone access is off. Turn it on to talk.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Settings" })).toBeTruthy();
    expect(realtime.sent).toEqual([]);
  });
});
