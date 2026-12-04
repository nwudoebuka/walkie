import { createToken } from "@core/di/container";
import type { PresenceGateway } from "../domain/presence";

export const presenceGatewayToken = createToken<PresenceGateway>("PresenceGateway");
