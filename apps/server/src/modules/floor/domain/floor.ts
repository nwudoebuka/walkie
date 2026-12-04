export interface FloorUser {
  readonly id: string;
  readonly name: string;
}

export interface FloorHolder {
  readonly sessionId: string;
  readonly user: FloorUser;
  readonly transmissionId: string;
  readonly grantedAt: number;
}

export type FloorReleaseReason = "released" | "expired" | "max_duration" | "disconnected" | "left" | "shutdown";

export interface FloorPolicy {
  readonly leaseMs: number;
  readonly maxTransmissionMs: number;
}

export type FloorRequestResult =
  | { readonly granted: true; readonly holder: FloorHolder }
  | { readonly granted: false; readonly holder: FloorHolder | null };
