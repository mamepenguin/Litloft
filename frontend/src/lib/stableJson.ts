/** Sorted, so objects built with different key orders read as the same value. */
function ordered(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(ordered);
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return Object.fromEntries(
      Object.keys(record)
        .sort()
        .map((name) => [name, ordered(record[name])]),
    );
  }
  return value;
}

export function stableJson(value: unknown): string {
  return JSON.stringify(ordered(value));
}
