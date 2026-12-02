import { describe, expect, it } from 'vitest';
import { fetchRecordingText, isApiRecordingHref, isPrivateHost, recordingFileName, RecordingSaveError } from '../../src/client/lib/share.js';
import { parseRecording } from '../../src/engine/recording.js';
import { readFileSync } from 'node:fs';

const HASH = '0xdce671e4526d6d277669b28b2a9108c3f291951eb893a8d716101d94a2640359';
const SHIPPED = readFileSync(`fixtures/devnet/anvil-${HASH}.json`, 'utf8');

const reply = (status: number, body: string, headers: Record<string, string> = { 'content-type': 'application/json' }) =>
  (async () => new Response(body, { status, headers })) as unknown as typeof fetch;

describe('saving a recording from the server', () => {
  it('saves the bare recording from the API wrapper, and it still parses and replays as a recording', async () => {
    const text = await fetchRecordingText('/api/recording/anvil/x', reply(200, JSON.stringify({ ok: true, recording: JSON.parse(SHIPPED) })));
    expect(JSON.parse(text).schema).toBe('txstory-fixture-v3');
    expect(text).not.toContain('"ok":true');
    expect(parseRecording(text).hash).toBe(HASH);
  });

  it('accepts a bare recording unchanged', async () => {
    const text = await fetchRecordingText('/x', reply(200, SHIPPED));
    expect(JSON.parse(text)).toEqual(JSON.parse(SHIPPED));
  });

  it('turns a rate limit into the server message and saves nothing', async () => {
    const body = JSON.stringify({ ok: false, code: 'rate-limited', message: 'Too many lookups. Try again in 12s.' });
    await expect(fetchRecordingText('/x', reply(429, body))).rejects.toThrow('Too many lookups. Try again in 12s.');
  });

  it('shows the refusal when a configured credential would have been exported, and saves nothing', async () => {
    const body = JSON.stringify({ ok: false, code: 'export-refused', message: 'Not exported: a configured provider credential appears in a provider response. Nothing was written.' });
    await expect(fetchRecordingText('/x', reply(502, body))).rejects.toThrow(/Not exported: .*Nothing was written/);
  });

  it('does not save the partial recording that accompanies an analysis failure', async () => {
    const body = JSON.stringify({ ok: false, code: 'rpc-unavailable', message: 'The Ethereum RPC endpoint did not answer.', recording: JSON.parse(SHIPPED) });
    await expect(fetchRecordingText('/x', reply(502, body))).rejects.toThrow('did not answer');
  });

  it('reports an unreachable server, an HTML answer and an error page without a body', async () => {
    const down = (async () => { throw new TypeError('Failed to fetch'); }) as unknown as typeof fetch;
    await expect(fetchRecordingText('/x', down)).rejects.toThrow(/Could not reach TxStory/);
    await expect(fetchRecordingText('/x', reply(200, '<!doctype html>', { 'content-type': 'text/html' }))).rejects.toThrow('did not return a recording');
    await expect(fetchRecordingText('/x', reply(503, 'Service Unavailable', { 'content-type': 'text/plain' }))).rejects.toThrow('HTTP 503');
    await expect(fetchRecordingText('/x', reply(200, '{"ok":true,"recording":{"nope":1}}'))).rejects.toBeInstanceOf(RecordingSaveError);
  });

  it('names the file after the network and the start of the hash', () => {
    expect(recordingFileName('base', HASH)).toBe('txstory-base-0xdce671e4.recording.json');
  });

  it('treats only API paths as live recordings', () => {
    expect(isApiRecordingHref('/api/recording/ethereum/0x1')).toBe(true);
    expect(isApiRecordingHref('/recordings/anvil-0x1.json')).toBe(false);
  });
});

describe('which addresses can be shared as links', () => {
  it('rejects localhost, loopback, private and link-local hosts', () => {
    for (const h of ['localhost', 'app.localhost', '127.0.0.1', '127.8.8.8', '10.0.0.5', '192.168.1.20', '172.16.0.1', '172.31.255.1', '169.254.1.1', '[::1]', '::1', 'mac.local', 'fd12:3456::1', 'fe80::1', '0.0.0.0', 'LOCALHOST']) {
      expect(isPrivateHost(h), h).toBe(true);
    }
  });
  it('rejects shared-address-space (CGNAT) addresses and Tailscale names, including their edges', () => {
    for (const h of ['100.64.0.0', '100.64.0.1', '100.100.100.100', '100.127.255.255', 'laptop.tail1234.ts.net', 'TAILNET.TS.NET', 'fd7a:115c:a1e0::1', '[fd7a:115c:a1e0:ab12::5]']) {
      expect(isPrivateHost(h), h).toBe(true);
    }
  });
  it('does not treat addresses just outside 100.64.0.0/10 or lookalike names as private', () => {
    for (const h of ['100.63.255.255', '100.128.0.0', '100.0.0.1', '101.64.0.1', 'ts.net.example.com', 'notts.net', 'myts.net.evil.example']) {
      expect(isPrivateHost(h), h).toBe(false);
    }
  });
  it('accepts public hosts, including near misses of private ranges', () => {
    for (const h of ['txstory.example.com', '8.8.8.8', '172.32.0.1', '172.15.0.1', '192.169.0.1', '11.0.0.1', 'localhost.example.com', 'notlocal.dev']) {
      expect(isPrivateHost(h), h).toBe(false);
    }
  });
});
