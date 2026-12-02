/** What each gap means for the reader, not just which source is missing. */
export function gapConsequences(keys: string[], nativeSymbol: string): string[] {
  const out: string[] = [];
  if (keys.includes('nativeInternal')) out.push(`${nativeSymbol} moved inside execution is not included, so ${nativeSymbol} balance changes may be incomplete.`);
  if (keys.includes('stateChanges')) out.push('Balance changes could not be checked against the explorer.');
  if (keys.includes('logs') || keys.includes('tokenTransfers')) out.push('Token movements may be incomplete.');
  return out;
}

const GAP_NAMES: Record<string, string> = {
  nativeInternal: 'internal native transfers',
  explorerTokenTransfers: 'explorer transfer list',
  stateChanges: 'explorer cross-check',
  tokenMetadata: 'token metadata',
  logs: 'logs',
  tokenTransfers: 'token transfers',
};

/** Reader-facing name of a completeness key. */
export const humanGap = (key: string): string => GAP_NAMES[key] ?? key;
