export interface Member {
  readonly id: string;
  readonly name: string;
}

export interface PresenceSnapshot {
  readonly joined: boolean;
  readonly members: readonly Member[];
}

export type Unsubscribe = () => void;

/** Keeps this device joined to one channel (re-joining after reconnects) and reports who's there. */
export interface PresenceGateway {
  watch(channelId: string, onChange: (snapshot: PresenceSnapshot) => void): Unsubscribe;
}

/** Yourself first, then everyone else alphabetically. */
export function orderMembers(members: readonly Member[], selfId: string | null): Member[] {
  return [...members].sort(
    (a, b) => Number(b.id === selfId) - Number(a.id === selfId) || a.name.localeCompare(b.name),
  );
}
