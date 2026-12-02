/** How the UI and exports describe where a story's provider responses came from. */
import type { Story } from '../../core/types.js';

export interface ModeText {
  badge: string;
  title: string;
  sources: string;
  notice: string;
  card: string;
}

/** A recording file the user supplied, with the origin the file itself states (never independently checked). */
export interface OpenedFile { origin: 'captured' | 'local-devnet' | 'synthetic' | 'unspecified' }

const STATED_ORIGIN: Record<OpenedFile['origin'], { short: string; said: string | null }> = {
  captured: { short: 'captured live', said: 'captured from live providers' },
  'local-devnet': { short: 'local devnet', said: 'from a local devnet' },
  synthetic: { short: 'synthetic', said: 'synthetic data written for testing' },
  unspecified: { short: 'origin not stated', said: null },
};

/** Wording for a file the user opened: it says what the file states and that TxStory cannot confirm it. */
function openedFileText(opened: OpenedFile): ModeText {
  const { short, said } = STATED_ORIGIN[opened.origin];
  return {
    badge: said ? `Opened file · says ${short}` : 'Opened file · origin not stated',
    title: said
      ? `Rebuilt on this device from a recording file you opened. The file says its responses are ${said}. TxStory cannot confirm that.`
      : 'Rebuilt on this device from a recording file you opened. The file does not say where its responses came from.',
    sources: 'These are the responses stored in the file you opened, with the retrieval times it states. TxStory cannot confirm where they came from.',
    notice: `Built from provider responses stored in a recording file supplied by the user, which ${said ? `says they are ${said}` : 'does not state their origin'}. This was not independently verified. See sources[].retrievedAt.`,
    card: said ? `Opened recording (file says ${short}; not verified)` : 'Opened recording (origin not stated)',
  };
}

/** Where a story's provider responses came from. Pass `opened` for a recording file the user supplied; bundled examples and live lookups need nothing. */
export function modeText(story: Pick<Story, 'mode' | 'sources' | 'generatedAt'>, opened?: OpenedFile): ModeText {
  if (opened) return openedFileText(opened);
  const recordedOn = story.sources[0]?.retrievedAt.slice(0, 10) ?? 'unknown date';
  switch (story.mode) {
    case 'recorded':
      return {
        badge: `Recorded example · ${recordedOn}`,
        title: 'Built from saved provider responses, not a fresh lookup.',
        sources: 'These are RECORDED responses saved in a recording; retrieval times are when they were recorded.',
        notice: 'Built from RECORDED provider responses (a saved recording), not a fresh lookup. See sources[].retrievedAt.',
        card: 'Recorded example (saved provider responses)',
      };
    case 'synthetic':
      return {
        badge: 'Synthetic example',
        title: 'Built from synthetic responses written for testing and demonstration. Not real provider data.',
        sources: 'These are SYNTHETIC responses generated for testing (scripts/synthetic-fixtures.ts). They are not real provider data.',
        notice: 'Built from SYNTHETIC provider responses generated for testing. This is not real provider data and not a real transaction.',
        card: 'Synthetic example (not real provider data)',
      };
    case 'mixed':
      return {
        badge: 'Mixed sources',
        title: 'Built partly from saved and partly from live responses.',
        sources: 'Some responses were fetched live and some were replayed from a recording; see each row.',
        notice: 'Built from a mix of live and recorded provider responses. See sources[].mode.',
        card: 'Mixed live and recorded responses',
      };
    case 'live':
      return {
        badge: `Live · ${story.generatedAt.slice(11, 16)} UTC`,
        title: 'Fetched live from the configured providers.',
        sources: 'Responses were fetched live at the times shown.',
        notice: 'Built from live provider responses at the times listed in sources[].retrievedAt.',
        card: `Live lookup · ${story.generatedAt.slice(0, 16).replace('T', ' ')} UTC`,
      };
  }
}
