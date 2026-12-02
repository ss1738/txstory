import { modeText, type OpenedFile } from './dataMode.js';
import { humanGap } from './gaps.js';
import { amountExact } from '../../core/format.js';
import { shortAddress } from '../../core/hex.js';
import { ENGINE_VERSION } from '../../engine/defaults.js';
import type { Story } from '../../core/types.js';

export const APP_VERSION = ENGINE_VERSION;

/** Gaps that change what a reader can conclude come first; the rest follow in the order the story lists them. */
const GAP_PRIORITY = ['logs', 'tokenTransfers', 'nativeInternal', 'stateChanges'];
const gapRank = (key: string) => { const i = GAP_PRIORITY.indexOf(key); return i === -1 ? GAP_PRIORITY.length : i; };

/** Incomplete evidence sources as [key, state], most consequential first; empty while only the fast stage has run. */
export function partialDataEntries(story: Pick<Story, 'stage' | 'completeness'>): Array<[string, string]> {
  if (story.stage === 'fast') return [];
  return (Object.entries(story.completeness) as Array<[string, string]>)
    .filter(([, v]) => v !== 'complete')
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => gapRank(a.entry[0]) - gapRank(b.entry[0]) || a.index - b.index)
    .map(({ entry }) => entry);
}

/** The same gaps as the story page words them ("explorer cross-check: unavailable"). */
export function partialDataItems(story: Pick<Story, 'stage' | 'completeness'>): string[] {
  return partialDataEntries(story).map(([k, v]) => `${humanGap(k)}: ${v}`);
}

export function partialDataSummary(story: Pick<Story, 'stage' | 'completeness'>): string {
  return partialDataItems(story).join(' · ');
}

/** As many whole items as fit one card line; the rest are counted, never cut mid-item. */
export function fitItems(items: string[], maxChars: number): string {
  let line = '';
  let shown = 0;
  for (const item of items) {
    const next = line ? `${line} · ${item}` : item;
    if (shown > 0 && next.length > maxChars) break;
    line = next;
    shown += 1;
  }
  return shown < items.length ? `${line} · and ${items.length - shown} more` : line;
}

export interface EvidenceBundle {
  format: 'txstory-evidence-bundle';
  /** 2: story schemaVersion 2 (cross-check rows carry `scope` and ERC-721 token ids). */
  formatVersion: 2;
  appVersion: string;
  exportedAt: string;
  notice: string[];
  story: Story;
}

export function buildEvidenceBundle(story: Story, exportedAt = new Date().toISOString(), opened?: OpenedFile): EvidenceBundle {
  return {
    format: 'txstory-evidence-bundle',
    formatVersion: 2,
    appVersion: APP_VERSION,
    exportedAt,
    notice: [
      modeText(story, opened).notice,
      'Chain observations come from JSON-RPC nodes and were not cryptographically verified by TxStory.',
      'Explorer data (labels, token metadata, internal transfers, state changes) is provider-reported.',
      'Interpretations marked "heuristic" are pattern matches and may be wrong.',
      'sources[].sha256 identifies the exact response bodies used. Explorer responses contain changing fields (e.g. confirmations), so re-fetching typically yields a different digest.',
      'All amounts are exact integers in base units (strings).',
      'crossCheck.rows[].scope states what was compared: "amount" (exact deltas), "token-ids" (ERC-721 identities), "count" (NFT count only; ids NOT compared) or "none".',
    ],
    story,
  };
}

const XML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };
export function xmlEscape(s: string): string {
  return s.replace(/[&<>"']/g, (c) => XML_ESCAPES[c]!);
}

/** Headline size on the card: 36px, or smaller (down to 24px) when the text would run past the card edge. */
export function headlineFontSize(chars: number): number {
  const WIDTH = 1040; // card text area in px
  const EM = 0.56; // conservative average glyph width in em for the bold headline
  return chars * 36 * EM <= WIDTH ? 36 : Math.max(24, Math.floor(WIDTH / (chars * EM)));
}

function clip(s: string, n: number) {
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

/** Self-contained SVG summary card. All text is XML-escaped; no external resources. */
export function buildStoryCardSvg(story: Story, opened?: OpenedFile): string {
  const chain = story.network;
  const W = 1200; const H = 630;
  const lead = story.interpretations[0];
  const sender = story.tx.from;
  const rows = story.ledger.filter((r) => r.address === sender).slice(0, 5);
  const lines: string[] = [];
  const text = (x: number, y: number, s: string, size: number, weight = 400, fill = '#14231f', family = 'system-ui, sans-serif') =>
    lines.push(`<text x="${x}" y="${y}" font-family="${family}" font-size="${size}" font-weight="${weight}" fill="${fill}">${xmlEscape(s)}</text>`);
  lines.push(`<rect width="${W}" height="${H}" fill="#f6f8f4"/>`);
  lines.push(`<rect x="40" y="40" width="${W - 80}" height="${H - 80}" rx="20" fill="#ffffff" stroke="#d5ded7"/>`);
  text(80, 105, `${chain.name.toUpperCase()} · ${story.outcome === 'success' ? 'SUCCEEDED' : 'REVERTED'} · BLOCK ${story.block.number}`, 20, 600, '#4b6355');
  const headline = clip(lead?.headline ?? 'Transaction', 75);
  text(80, 160, headline, headlineFontSize(headline.length), 650);
  const kind = { heuristic: 'Heuristic interpretation (may be wrong)', explorer: 'Explorer summary (not verified by TxStory)', decoded: 'Decoded from chain data' } as const;
  text(80, 200, lead ? kind[lead.confidence] : '', 20, 400, '#4b6355');
  const partial = partialDataItems(story);
  if (story.stage === 'fast') {
    // The explorer stage has not run yet: say so rather than present an unfinished analysis as a finished one.
    text(80, 228, 'Still loading: this card is incomplete.', 18, 600, '#8a5a00');
    text(80, 252, 'Explorer data, value moved inside execution and the balance cross-check have not been fetched yet.', 16, 400, '#8a5a00');
  } else if (partial.length) {
    text(80, 228, 'Partial data: this card may be incomplete.', 18, 600, '#8a5a00');
    text(80, 252, fitItems(partial, 105), 16, 400, '#8a5a00');
  }
  // The card's perspective is always the transaction sender, which can differ from the account a headline is about.
  const senderLabel = story.participants[sender]?.ens ?? story.participants[sender]?.labels[0]?.text;
  // A long explorer label is shortened, never the address: the label is a hint, the address is the identity.
  const senderName = senderLabel ? `${clip(senderLabel, 20)} (${shortAddress(sender)})` : shortAddress(sender);
  text(80, 290, `Net change for the transaction sender ${senderName}`, 22, 600);
  text(80, 314, 'The account that sent the transaction. The headline may describe other accounts.', 16, 400, '#4b6355');
  rows.forEach((r, i) => {
    const asset = story.assets[r.assetKey];
    text(100, 352 + i * 36, clip(amountExact(asset, r.delta, { signed: true }), 80), 24, 500, r.delta.startsWith('-') ? '#8a2f22' : '#1f5c33', 'ui-monospace, monospace');
  });
  if (!rows.length) text(100, 352, 'No net balance change for the sender (besides any fee).', 22, 400, '#4b6355');
  const footer = modeText(story, opened).card;
  text(80, 520, clip(`${story.hash}`, 80), 18, 400, '#4b6355', 'ui-monospace, monospace');
  text(80, 555, `txstory · ${footer} · Chain data via JSON-RPC, labels via explorer; not cryptographically verified`, 16, 400, '#4b6355');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${xmlEscape(lead?.headline ?? 'TxStory card')}">\n${lines.join('\n')}\n</svg>\n`;
}

export function download(filename: string, mime: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
