/**
 * Sharing helpers: saving a recording from the server with failures reported in
 * the page, and deciding whether the browser's address can be given to someone else.
 */

export class RecordingSaveError extends Error {}

export function recordingFileName(chain: string, hash: string): string {
  return `txstory-${chain}-${hash.slice(0, 10)}.recording.json`;
}

/** Whether a recording link points at the TxStory API (a live build) rather than a file shipped with a static site. */
export function isApiRecordingHref(href: string): boolean {
  return href.startsWith('/api/');
}

/**
 * Fetch a recording from the API and return it as the bare recording file text.
 * Any failure (network, HTTP error, an API error body, a page that is not JSON)
 * throws a RecordingSaveError with a message the reader can act on; an error
 * response is never saved as if it were a recording.
 */
export async function fetchRecordingText(href: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  let res: Response;
  try {
    res = await fetchImpl(href, { headers: { accept: 'application/json' } });
  } catch {
    throw new RecordingSaveError('Could not reach TxStory. Check that it is still running, then try again.');
  }
  let body: unknown;
  try {
    body = JSON.parse(await res.text());
  } catch {
    throw new RecordingSaveError(res.ok ? 'The server did not return a recording.' : `The recording could not be built (HTTP ${res.status}).`);
  }
  const obj = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
  if (!res.ok || obj.ok === false) {
    const message = typeof obj.message === 'string' && obj.message ? obj.message.slice(0, 300) : `The recording could not be built (HTTP ${res.status}).`;
    throw new RecordingSaveError(message);
  }
  const recording = 'recording' in obj && obj.schema === undefined ? obj.recording : body;
  if (typeof recording !== 'object' || recording === null || typeof (recording as { schema?: unknown }).schema !== 'string') {
    throw new RecordingSaveError('The server did not return a recording.');
  }
  return JSON.stringify(recording);
}

/**
 * Hosts recognised as local, private-network or Tailscale addresses, which other people usually
 * cannot reach, so a link to them is not offered. This is not a test of public reachability: for
 * any other hostname TxStory cannot tell whether someone else can open it.
 */
export function isPrivateHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h === '::1' || h === '0.0.0.0') return true;
  if (h.endsWith('.ts.net')) return true; // Tailscale names; reachable from a tailnet unless the owner made them public
  if (/^f[cd][0-9a-f]{2}:/.test(h) || h.startsWith('fe80:')) return true;
  const m = /^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(h);
  if (!m) return false;
  const a = Number(m[1]); const b = Number(m[2]);
  return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254)
    || (a === 100 && b >= 64 && b <= 127); // shared address space 100.64.0.0/10, which Tailscale uses
}
