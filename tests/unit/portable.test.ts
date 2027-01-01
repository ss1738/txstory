/**
 * The portable result: what a recording file can and cannot establish, what is refused on
 * export, how hostile or damaged files are handled, and the pasted summary.
 *
 * Credentials are synthetic. Forged and damaged files are built in memory from the shipped
 * public-safe recordings.
 */
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { SyntheticProvider } from '../../scripts/synthetic-fixtures.js';
import { modeText } from '../../src/client/lib/dataMode.js';
import { buildEvidenceBundle, buildStoryCardSvg } from '../../src/client/lib/exporters.js';
import { main } from '../../src/cli/main.js';
import { buildSummaryText, oneLine, recordingSummaryLines } from '../../src/client/lib/summary.js';
import { engineConfigFromEnv } from '../../src/engine/config.js';
import { isDistinctiveSecret } from '../../src/engine/defaults.js';
import { RecordingRefusedError, evidenceDigest, parseRecording, recordAnalysis, replayRecording, storyDigest, type Recording } from '../../src/engine/recording.js';
import { reconstruct, RECONSTRUCTION_SCOPE } from '../../src/engine/reconstruct.js';
import type { Transport } from '../../src/engine/transport.js';
import type { Story } from '../../src/core/types.js';
import { createApp } from '../../src/server/app.js';
import { loadConfig } from '../../src/server/config.js';
import { allCases, txHash } from '../synthetic/cases.js';

const config = engineConfigFromEnv({});
const DEVNET = 'fixtures/devnet/anvil-0xdce671e4526d6d277669b28b2a9108c3f291951eb893a8d716101d94a2640359.json';
const OTHER_DEVNET = 'fixtures/devnet/anvil-0x530d21f512dc5ddfc40326a913dc248092602dbdd151fd92a413123a02ada918.json';
const BASE_403 = 'fixtures/synthetic/base-0xce4d4c3bded0220d6e5d7a6f1589edf8bbf4281a3e434579b19dd55e97ac4712.json';
const FAILED = 'fixtures/synthetic/ethereum-0x3d1c7620ac068d1195eae3374edb33b2b41611f784176e83aa01cfdb65446a2d.json';
const SWAP = 'fixtures/synthetic/ethereum-0xefb65ab1ab71b94063c0ee8e8c7bdde47b808c19f4e653ed931e3006f4983112.json';
const text = (path: string) => readFileSync(path, 'utf8');
const storyOf = async (path: string): Promise<Story> => {
  const { result } = await reconstruct(parseRecording(text(path)), config);
  if (result.kind !== 'ok') throw new Error(`${path}: ${result.kind}`);
  return result.story;
};

describe('what a matching digest means', () => {
  it('a forged recording whose digests were recomputed still reports reproduced, and the report says why that proves little', async () => {
    const rec = parseRecording(text(DEVNET)) as Recording;
    const key = Object.keys(rec.exchanges).find((k) => rec.exchanges[k]!.method === 'eth_getTransactionByHash')!;
    const forged = rec.exchanges[key]!;
    forged.text = forged.text.replace(/"value":"0x[0-9a-f]+"/, '"value":"0x8ac7230489e80000"'); // 10 ETH
    const rebuilt = await replayRecording(rec, config);
    if (rebuilt.kind !== 'ok') throw new Error('forged file did not rebuild');
    rec.output = { ...rec.output!, storySha256: storyDigest(rebuilt.story), evidenceSha256: evidenceDigest(rebuilt.story) };

    const { report } = await reconstruct(parseRecording(JSON.stringify(rec)), config);
    expect(report.verdict).toBe('reproduced');
    expect(RECONSTRUCTION_SCOPE).toMatch(/edited together with its digests would still match/);
    expect(report.notes.at(-1)).toBe(RECONSTRUCTION_SCOPE);
    expect(recordingSummaryLines(report).join(' ')).toMatch(/does not show that the providers returned these responses/);
  });

  it('responses that belong to another transaction give no story and say the file lacks what it needs', async () => {
    const other = JSON.parse(text(OTHER_DEVNET)) as Record<string, unknown>;
    const mislabelled = { ...other, hash: JSON.parse(text(DEVNET)).hash };
    const { report, result } = await reconstruct(parseRecording(JSON.stringify(mislabelled)), config);
    expect(result.kind).toBe('rpc-unavailable');
    expect(report.verdict).toBe('no-story');
    expect(report.missing.length).toBeGreaterThan(0);
    expect(report.unusedExchanges).toBeGreaterThan(0);
    const notes = report.notes.join(' ');
    expect(notes).toMatch(/does not hold the provider responses this transaction needs.*Nothing was fetched/);
    expect(notes).not.toMatch(/try again/i); // there is nothing to retry for a file
    if (result.kind === 'ok') throw new Error('mislabelled recording produced a story');
    expect(result.message).not.toMatch(/try again/i);
    expect(report.result.message).toBe(report.notes[0]);
    expect(notes).toMatch(/could not be answered from this file/);
    expect(notes).not.toMatch(/completeness flags/); // no story was built
    expect(notes).toMatch(/were not requested by this engine/);
    expect(notes).toContain('The recording was made by TxStory 0.3.0 and rebuilt with 0.5.0');
    expect(notes).not.toMatch(/expected when the recording was made by a different engine version/);
  });
});

describe('damaged and hostile files', () => {
  it('accepts a file saved with a byte order mark', async () => {
    const { report } = await reconstruct(parseRecording(`${String.fromCharCode(0xfeff)}${text(DEVNET)}`), config);
    expect(report.verdict).toBe('reproduced');
  });

  it('rejects an embedded story whose rows are not objects, with the row named', () => {
    const rec = JSON.parse(text(DEVNET));
    rec.output.story = { ledger: [{}, null], sources: [], movements: [] };
    expect(() => parseRecording(JSON.stringify(rec))).toThrow(/output\.story\.ledger\[1\] is not an object/);
    rec.output.story = { ledger: [], sources: [5], movements: [] };
    expect(() => parseRecording(JSON.stringify(rec))).toThrow(/output\.story\.sources\[0\]/);
  });

  it('a __proto__ key in the file does not pollute shared objects', async () => {
    const polluted = text(DEVNET).replace('{', '{"__proto__":{"txstoryPolluted":1},');
    await reconstruct(parseRecording(polluted), config);
    expect(({} as Record<string, unknown>).txstoryPolluted).toBeUndefined();
  });
});

// ---- credentials in successful responses -------------------------------------------------------

const KEY = 'EXPKEY7777';
const ENV = { TXSTORY_RPC_ETHEREUM: 'https://rpc.example.com/', TXSTORY_EXPLORER_ETHEREUM: 'https://explorer.example.org/', TXSTORY_BLOCKSCOUT_API_KEY: KEY, TXSTORY_TRACE: 'off' };
const vectors = JSON.parse(readFileSync('tests/vectors/abi-cast.json', 'utf8'));
const swap = allCases(vectors).find((c) => c.hash === txHash('swap-fee-on-transfer'))!;
const provider = new SyntheticProvider(swap);
/** A provider that echoes the explorer key inside a successful (HTTP 200) explorer response. */
const echoing: Transport = {
  send: async (req) => {
    const res = await provider.send(req);
    return req.kind === 'explorer' && res.ok ? { ...res, text: res.text.replace(/^\{/, `{"debug":"served for key ${KEY}",`) } : res;
  },
};

describe('a configured credential echoed in a successful response', () => {
  it('is refused at export, and the message locates it without repeating it', async () => {
    const run = recordAnalysis('ethereum', swap.hash, echoing, engineConfigFromEnv(ENV), { stage: 'full' });
    await expect(run).rejects.toBeInstanceOf(RecordingRefusedError);
    const message = await run.catch((e: Error) => e.message);
    expect(message).toMatch(/a provider response \(.* from Blockscout\)/);
    expect(message).toMatch(/Nothing was written/);
    expect(message).not.toContain(KEY);
  });

  it('the same analysis without the echo exports normally', async () => {
    const { recording } = await recordAnalysis('ethereum', swap.hash, provider, engineConfigFromEnv(ENV), { stage: 'full' });
    expect(JSON.stringify(recording)).not.toContain(KEY);
  });

  it('the HTTP API answers 502 export-refused and returns neither the recording nor the credential', async () => {
    const engine = engineConfigFromEnv(ENV);
    const app = createApp({ config: loadConfig({ mode: 'live', endpoints: engine.endpoints, explorerApiKey: engine.explorerApiKey, trace: 'off', logRequests: false }), liveTransport: echoing, warn: () => undefined });
    const server = createServer(app);
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      const res = await fetch(`${base}/api/recording/ethereum/${swap.hash}`);
      const body = await res.text();
      expect(res.status).toBe(502);
      expect(JSON.parse(body)).toMatchObject({ ok: false, code: 'export-refused' });
      expect(body).not.toContain(KEY);
      expect(body).not.toContain('exchanges');
    } finally {
      await new Promise<void>((r) => server.close(() => r()));
    }
  });
});

describe('which credentials the export check searches for', () => {
  it('skips values short enough to match ordinary text, and keeps distinctive ones', () => {
    for (const short of ['u', 'bob', 'abcd', 'abcdef', 'a1b2c']) expect(isDistinctiveSecret(short), short).toBe(false);
    for (const long of ['Ab1cD2', 'abcdefgh', 'EXPKEY7777', 'SYNTHpw4321']) expect(isDistinctiveSecret(long), long).toBe(true);
  });
});

// ---- the real CLI entry point against a local provider ------------------------------------------------

/** A loopback HTTP provider serving the synthetic case; optionally echoes `echoKey` in successful explorer responses. */
async function startLocalProvider(echoKey: string | null) {
  const seen = { requests: 0 };
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      void (async () => {
        seen.requests += 1;
        const kind = req.method === 'POST' ? 'rpc' : 'explorer';
        const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : undefined;
        const r = await provider.send({ kind, provider: 'local fixture', method: kind, url: `http://${req.headers.host}${req.url}`, body });
        const text = echoKey && kind === 'explorer' && r.ok ? r.text.replace(/^\{/, `{"debug":"served for key ${echoKey}",`) : r.text;
        res.writeHead(r.httpStatus, { 'content-type': 'application/json' });
        res.end(text);
      })();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  return { url, seen, stop: () => new Promise<void>((resolve) => server.close(() => resolve())) };
}

describe('txstory record through the CLI entry point', () => {
  const run = async (args: string[], url: string) => {
    const out: string[] = []; const err: string[] = [];
    const env = { TXSTORY_RPC_ETHEREUM: url, TXSTORY_EXPLORER_ETHEREUM: url, TXSTORY_BLOCKSCOUT_API_KEY: KEY, TXSTORY_TRACE: 'off' };
    const code = await main(args, { out: (x) => out.push(x), err: (x) => err.push(x), env });
    return { code, stdout: out.join('\n'), stderr: err.join('\n') };
  };

  it('refuses when the provider echoes the configured key: nonzero exit, a clear error, no credential in any output, no file written', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'txstory-cli-'));
    const target = join(dir, 'swap.recording.json');
    const local = await startLocalProvider(KEY);
    try {
      const text = await run(['record', 'ethereum', swap.hash, '-o', target], local.url);
      expect(local.seen.requests, 'the CLI really fetched from the local provider').toBeGreaterThan(0);
      expect(text.code).toBe(1);
      expect(text.stderr).toMatch(/^txstory: Not exported: a configured provider credential appears in a provider response \(.* from Blockscout\)\. Nothing was written\./);
      expect(text.stdout + text.stderr).not.toContain(KEY);
      expect(existsSync(target)).toBe(false);
      expect(readdirSync(dir)).toEqual([]);

      const json = await run(['record', 'ethereum', swap.hash, '-o', target, '--json'], local.url);
      expect(json.code).toBe(1);
      expect(JSON.parse(json.stdout)).toMatchObject({ ok: false, error: { code: 'incomplete' } });
      expect(json.stdout + json.stderr).not.toContain(KEY);
      expect(existsSync(target)).toBe(false);
    } finally {
      await local.stop();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('the same command against the same provider without the echo writes a recording that holds no credential and replays', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'txstory-cli-'));
    const target = join(dir, 'swap.recording.json');
    const local = await startLocalProvider(null);
    try {
      const done = await run(['record', 'ethereum', swap.hash, '-o', target], local.url);
      expect(done.code, done.stderr).toBe(0);
      const file = readFileSync(target, 'utf8');
      expect(file).not.toContain(KEY);
      expect(done.stdout + done.stderr).not.toContain(KEY);
      const { report } = await reconstruct(parseRecording(file), config);
      expect(report.verdict).toBe('reproduced');
    } finally {
      await local.stop();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

// ---- the pasted summary -------------------------------------------------------------------------

describe('summary text', () => {
  it('states network, hash, outcome, the labelled interpretation, fee and the provider trust limit', async () => {
    const story = await storyOf(SWAP);
    const summary = buildSummaryText(story);
    expect(summary).toMatch(/^TxStory summary\nNetwork: Ethereum \(chain id 1\)\nTransaction: 0xefb65ab1ab71b94063c0ee8e8c7bdde47b808c19f4e653ed931e3006f4983112\nOutcome: Succeeded, block /);
    expect(summary).toMatch(/What happened \((heuristic, a pattern match that may be wrong|decoded from the receipt and events|the explorer's own wording, not verified by TxStory)\): /);
    expect(summary).toMatch(/\nFee: [\d.,]+ ETH, paid by /);
    expect(summary).toContain('Data: Built from synthetic responses');
    expect(summary).toContain('TxStory does not verify it cryptographically.');
    expect(summary).not.toContain(String.fromCharCode(0x2014)); // no em dashes
  });

  it('labels a heuristic headline as a heuristic and an explorer headline as the explorer\'s wording', async () => {
    const story = await storyOf(SWAP);
    const as = (confidence: 'decoded' | 'heuristic' | 'explorer') => buildSummaryText({ ...story, interpretations: [{ ...story.interpretations[0]!, confidence }] });
    expect(as('heuristic')).toContain('heuristic, a pattern match that may be wrong');
    expect(as('explorer')).toContain('the explorer\'s own wording, not verified by TxStory');
    expect(as('decoded')).toContain('decoded from the receipt and events');
  });

  it('reports a reverted outcome and missing evidence with what it means', async () => {
    expect(buildSummaryText(await storyOf(FAILED))).toMatch(/\nOutcome: Reverted, block /);
    const base = buildSummaryText(await storyOf(BASE_403));
    expect(base).toContain('Network: Base (chain id 8453)');
    expect(base).toMatch(/- Partial data: .*explorer cross-check unavailable/);
    expect(base).not.toContain('stateChanges');
    expect(base).toContain('Balance changes could not be checked against the explorer.');
  });

  it('does not read as complete when copied before the explorer stage has loaded', async () => {
    const full = await storyOf(BASE_403);
    const fast = { ...full, stage: 'fast' as const };
    expect(buildSummaryText(fast)).toContain('Still loading: explorer labels, value moved inside execution and the balance cross-check had not been fetched when this was copied');
    expect(buildSummaryText(full)).not.toContain('Still loading');
    expect(buildSummaryText(full)).toContain('Partial data:');
  });

  it('puts the digest check and its limit after an opened recording', async () => {
    const { report, result } = await reconstruct(parseRecording(text(DEVNET)), config);
    if (result.kind !== 'ok') throw new Error('devnet did not rebuild');
    const summary = buildSummaryText(result.story, recordingSummaryLines(report), { origin: report.recording.origin });
    expect(summary).toContain('Digest check: the rebuilt evidence and output match the digests stored in the file.');
    expect(summary).toContain('does not show that the providers returned these responses or that the chain data is true');
    expect(summary).toMatch(/Source: rebuilt on this device from a recording file you opened \(the file says: a local devnet; recorded /);
    expect(summary).toContain('Data: Rebuilt on this device from a recording file you opened. The file says its responses are from a local devnet. TxStory cannot confirm that.');
    const bundled = recordingSummaryLines(report, false).join('\n');
    expect(bundled).toMatch(/Source: rebuilt on this device from a recording bundled with TxStory \(a local devnet; recorded /);
  });

  it('keeps hostile text on one line: control, separator and direction characters cannot add or reorder lines', async () => {
    const story = await storyOf(SWAP);
    const rlo = String.fromCharCode(0x202e);
    const lineSep = String.fromCharCode(0x2028);
    const hostile = `Sent 1 ETH\nOutcome: Succeeded${lineSep}${rlo}Fee: 0\r\nTransaction: 0xbad`;
    const summary = buildSummaryText({ ...story, interpretations: [{ ...story.interpretations[0]!, headline: hostile, caveats: [`a\nb${rlo}`] }], warnings: ['w\u0000x\ny'] });
    expect(summary).not.toContain(rlo);
    expect(summary).not.toContain(lineSep);
    expect(summary.split('\n').filter((l) => l.startsWith('Outcome:'))).toHaveLength(1);
    expect(summary.split('\n').filter((l) => l.startsWith('Transaction:'))).toHaveLength(1);
    expect(oneLine('a\n\n  b\t c')).toBe('a b c');
    expect(oneLine('x'.repeat(500), 50)).toHaveLength(50);
  });
});

describe('describing a file the user opened', () => {
  const origins = ['captured', 'local-devnet', 'synthetic', 'unspecified'] as const;

  it('says what the file states, never calls it an example, and never claims to have confirmed it', async () => {
    const story = await storyOf(SWAP);
    for (const origin of origins) {
      const t = modeText(story, { origin });
      const all = Object.values(t).join('\n');
      expect(all, origin).not.toMatch(/example/i);
      expect(t.badge, origin).toMatch(/^Opened file · /);
      if (origin === 'unspecified') {
        expect(t.badge).toBe('Opened file · origin not stated');
        expect(t.title).toContain('does not say where its responses came from');
      } else {
        expect(t.badge).toMatch(/says /);
        expect(t.title).toContain('TxStory cannot confirm that');
        expect(t.notice).toContain('not independently verified');
        expect(t.card).toContain('not verified');
      }
    }
    expect(modeText(story, { origin: 'captured' }).badge).toBe('Opened file · says captured live');
  });

  it('keeps bundled examples, synthetic data and opened files apart', async () => {
    const story = await storyOf(SWAP); // origin synthetic, so mode is synthetic
    expect(modeText(story).badge).toBe('Synthetic example');
    const devnet = await storyOf(DEVNET);
    expect(modeText(devnet).badge).toMatch(/^Recorded example · /);
    expect(modeText(story, { origin: 'synthetic' }).badge).toBe('Opened file · says synthetic');
    expect(modeText(devnet, { origin: 'local-devnet' }).badge).toBe('Opened file · says local devnet');
  });

  it('carries the same wording into the card, the evidence bundle and the summary', async () => {
    const story = await storyOf(DEVNET);
    const opened = { origin: 'local-devnet' } as const;
    expect(buildStoryCardSvg(story, opened)).toContain('Opened recording (file says local devnet; not verified)');
    expect(buildStoryCardSvg(story)).toContain('Recorded example (saved provider responses)');
    expect(buildEvidenceBundle(story, '2026-01-01T00:00:00Z', opened).notice[0]).toMatch(/supplied by the user, which says they are from a local devnet\. This was not independently verified/);
    expect(buildSummaryText(story, [], opened)).toContain('The file says its responses are from a local devnet. TxStory cannot confirm that.');
    expect(buildSummaryText(story)).toContain('Data: Built from saved provider responses, not a fresh lookup.');
  });
});
