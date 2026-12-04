export interface PresenceUser {
  readonly id: string;
  readonly name: string;
}

export interface PresenceMember {
  readonly sessionId: string;
  readonly user: PresenceUser;
  readonly joinedAt: number;
}

/** One entry per person, even when they are connected from several devices; earliest joiner first. */
export function distinctUsers(members: readonly PresenceMember[]): PresenceUser[] {
  const byUser = new Map<string, PresenceMember>();
  for (const member of [...members].sort((a, b) => a.joinedAt - b.joinedAt)) {
    if (!byUser.has(member.user.id)) {
      byUser.set(member.user.id, member);
    }
  }
  return [...byUser.values()].map((member) => member.user);
}
