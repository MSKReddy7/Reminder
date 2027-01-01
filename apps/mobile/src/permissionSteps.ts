export function nextPermission<K extends string>(
  keys: readonly K[],
  status: Partial<Record<K, boolean>> | undefined,
  skipped: readonly K[],
) {
  if (!status) return undefined;
  return keys.find((key) => status[key] !== true && !skipped.includes(key));
}
