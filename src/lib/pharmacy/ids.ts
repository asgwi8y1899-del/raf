export function uid(_prefix?: string) {
  const random = globalThis.crypto?.randomUUID?.();
  if (random) return random;
  return `${_prefix ?? "id"}-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
}

/** Stable UUID-shaped id so sale lines keep the same key across saves. */
export function stableUuid(seed: string) {
  let a = 2166136261;
  let b = 2166136261 ^ 0x9e3779b9;
  for (let i = 0; i < seed.length; i += 1) {
    a ^= seed.charCodeAt(i);
    a = Math.imul(a, 16777619);
    b ^= seed.charCodeAt(i) + i;
    b = Math.imul(b, 2246822519);
  }
  const hex = (n: number) => (n >>> 0).toString(16).padStart(8, "0");
  const raw = (hex(a) + hex(b) + hex(a ^ b) + hex(Math.imul(b, a) ^ 0x12345678)).slice(0, 32);
  return `${raw.slice(0, 8)}-${raw.slice(8, 12)}-4${raw.slice(12, 15)}-a${raw.slice(15, 18)}-${raw.slice(18, 30)}`;
}
