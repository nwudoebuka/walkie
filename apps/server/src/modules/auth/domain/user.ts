export interface AuthUser {
  readonly id: string;
  readonly name: string;
}

export function normaliseDisplayName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}
