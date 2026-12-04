import { createToken } from "@core/di/container";
import type { FloorGateway } from "../domain/floor-gateway";

export const floorGatewayToken = createToken<FloorGateway>("FloorGateway");
