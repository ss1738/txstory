/**
 * A short plain-text summary of a story, meant to be pasted into a message or ticket.
 * It states the network, hash, outcome and what is missing or uncertain, and keeps
 * decoded facts, heuristics and explorer wording apart. It makes no claim the page
 * does not make.
 */
import { formatUnits } from '../../core/amounts.js';
import { participantName } from '../../core/format.js';
import type { Interpretation, Story } from '../../core/types.js';
import type { ReconstructionReport } from '../../engine/reconstruct.js';
import { modeText, type OpenedFile } from './dataMode.js';
import { partialDataEntries } from './exporters.js';
import { gapConsequences, humanGap } from './gaps.js';

// Control characters, line separators and bidirectional overrides: text from providers or from an
// imported file must not be able to add lines or reorder what a reader sees when it is pasted.
const UNSAFE_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0x00, 0x1f], [0x7f, 0x9f], [0x2028, 0x2029], [0x200e, 0x200f], [0x202a, 0x202e], [0x2066, 0x2069],
];
const isUnsafe = (codePoint: number) => UNSAFE_RANGES.some(([lo, hi]) => codePoint >= lo && codePoint <= hi);

/** One line of untrusted text: unsafe characters become spaces, runs of spaces collapse, length is bounded. */
export function oneLine(text: string, max = 300): string {
  const clean = Array.from(text, (ch) => (isUnsafe(ch.codePointAt(0)!) ? ' ' : ch)).join('').replace(/ {2,}/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

const CONFIDENCE: Record<Interpretation['confidence'], string> = {
  decoded: 'decoded from the receipt and events',
  heuristic: 'heuristic, a pattern match that may be wrong',
  explorer: 'the explorer\'s own wording, not verified by TxStory',
};

const ORIGIN: Record<ReconstructionReport['recording']['origin'], string> = {
  captured: 'captured from live providers',
  'local-devnet': 'a local devnet',
  synthetic: 'synthetic, written for testing and not real provider data',
  unspecified: 'origin not stated',
};

const VERDICT: Record<ReconstructionReport['verdict'], string> = {
  reproduced: 'the rebuilt evidence and output match the digests stored in the file',
  differs: 'the rebuilt analysis DIFFERS from the digests stored in the file',
  'no-digest': 'the file stores no digest to compare with',
  'no-story': 'the file does not produce a transaction story',
};

/**
 * Lines describing how a recording was checked, to append to a story's summary.
 * `opened` is true for a file the user supplied: its origin is then reported as
 * what the file says, which TxStory cannot confirm. False for a bundled example.
 */
export function recordingSummaryLines(report: ReconstructionReport, opened = true): string[] {
  const r = report.recording;
  const recorded = `recorded ${oneLine(r.recordedAt, 40)}${r.recorder ? ` by ${oneLine(r.recorder, 80)}` : ''}`;
  return [
    opened
      ? `Source: rebuilt on this device from a recording file you opened (the file says: ${ORIGIN[r.origin]}; ${recorded}).`
      : `Source: rebuilt on this device from a recording bundled with TxStory (${ORIGIN[r.origin]}; ${recorded}).`,
    `Digest check: ${VERDICT[report.verdict]}.`,
    'A match shows only that the file is consistent with its own digests. It does not show that the providers returned these responses or that the chain data is true.',
  ];
}

export function buildSummaryText(story: Story, extra: readonly string[] = [], opened?: OpenedFile): string {
  const lead = story.interpretations[0];
  const when = story.block.timestamp ? `, ${story.block.timestamp.slice(0, 16).replace('T', ' ')} UTC` : '';
  const lines: string[] = [
    'TxStory summary',
    `Network: ${oneLine(story.network.name, 80)} (chain id ${story.network.chainId})`,
    `Transaction: ${story.hash}`,
    `Outcome: ${story.outcome === 'success' ? 'Succeeded' : 'Reverted'}, block ${story.block.number}${when}`,
  ];
  if (lead) lines.push(`What happened (${CONFIDENCE[lead.confidence]}): ${oneLine(lead.headline)}`);
  const payer = story.tx.from;
  lines.push(`Fee: ${formatUnits(story.fees.total, 18, { group: true })} ${oneLine(story.network.nativeSymbol, 12)}, paid by ${oneLine(participantName(story.participants[payer], payer), 120)}`);
  lines.push(`Data: ${modeText(story, opened).title}`);

  const gaps = partialDataEntries(story);
  const limits: string[] = [];
  if (story.stage === 'fast') limits.push('Still loading: explorer labels, value moved inside execution and the balance cross-check had not been fetched when this was copied, so they are not covered here.');
  if (gaps.length) {
    limits.push(`Partial data: ${gaps.map(([k, v]) => `${humanGap(k)} ${v}`).join(', ')}.`);
    limits.push(...gapConsequences(gaps.map(([k]) => k), story.network.nativeSymbol));
  }
  for (const caveat of (lead?.caveats ?? []).slice(0, 2)) limits.push(oneLine(caveat));
  for (const warning of story.warnings.slice(0, 3)) limits.push(oneLine(warning));
  limits.push('Chain data comes from JSON-RPC nodes and the explorer. TxStory does not verify it cryptographically.');
  lines.push('Limits:', ...limits.map((l) => `- ${l}`));
  if (extra.length) lines.push(...extra.map((l) => oneLine(l, 400)));
  return `${lines.join('\n')}\n`;
}
