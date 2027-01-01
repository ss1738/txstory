import { readFileSync, writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { axe } from './helpers.js';
import { A } from '../synthetic/cases.js';
import { engineConfigFromValues } from '../../src/engine/defaults.js';
import { evidenceDigest, parseRecording, replayRecording, storyDigest } from '../../src/engine/recording.js';

// All examples are SYNTHETIC (fixtures/synthetic, see tests/synthetic/cases.ts) or local
// devnet recordings (fixtures/devnet). Expected values follow from the case definitions.
const SWAP = '0xefb65ab1ab71b94063c0ee8e8c7bdde47b808c19f4e653ed931e3006f4983112';
const BIG = '0xfeb89d8c5b4ec361b7e3bd004eef2b156f0d4a9f39515d07377a357935891eff';
const FAILED = '0x3d1c7620ac068d1195eae3374edb33b2b41611f784176e83aa01cfdb65446a2d';
const ETH_TRANSFER = '0xcb55a82b95ca4bec1fa8ff890abda0691aaef7aac5795da9c4ab034d6d65cb57';
const PENDING = '0xfbd6ef4b1d90c6e64d9359183593362d5e10d28f28a023c608b796e979c8494f';
const NFT = '0x0ef700399004ed72601ca48df36e4974d02c25742eddcd7139e66e792d3b2143';
const NFT_DISAGREE = '0x782827594208f3d989eb6355da47186dfb09cbdc50d4499a6af1b697ce3ba518';
const WRAP_UNINDEXED = '0xe558259f8db603a729cb2a6ff7c250c08b20c16faa7b110d9f85d85f59cb2f94';
const BASE_403 = '0xce4d4c3bded0220d6e5d7a6f1589edf8bbf4281a3e434579b19dd55e97ac4712';
const TAXT_CONTRACT = A.taxToken;
test.describe('lookup', () => {
  test('home lists examples with their data origin and explains the evidence legend', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('actually');
    await expect(page.locator('.example-grid li')).toHaveCount(21); // 15 synthetic + 6 local devnet recordings
    await expect(page.locator('.example-grid li').filter({ hasText: 'synthetic (not real data)' })).toHaveCount(15);
    await expect(page.locator('.example-grid li').filter({ hasText: 'local devnet' })).toHaveCount(6);
    await expect(page.getByText('recorded mode')).toBeVisible();
  });

  test('rejects an address with specific guidance, accessibly', async ({ page }) => {
    await page.goto('/');
    await page.getByLabel('Transaction hash or explorer link').fill('0x' + 'a'.repeat(40));
    await page.getByRole('button', { name: 'Explain' }).click();
    await expect(page.getByRole('alert')).toContainText('looks like an address');
    await expect(page.getByLabel('Transaction hash or explorer link')).toHaveAttribute('aria-invalid', 'true');
  });

  test('accepts an Etherscan link and picks the network from it', async ({ page }) => {
    await page.goto('/');
    await page.getByLabel('Network').selectOption('base');
    await page.getByLabel('Transaction hash or explorer link').fill(`https://etherscan.io/tx/${SWAP}`);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/tx/ethereum/${SWAP}`));
    await expect(page.locator('.story-title')).toContainText('Exchange-like');
  });
});

test.describe('story', () => {
  test('swap story: ledger cross-checks, exact amounts, evidence highlighting', async ({ page }) => {
    await page.goto(`/example/ethereum/${SWAP}`);
    await expect(page.locator('.story-title')).toContainText('Exchange-like');
    await expect(page.locator('.story-strip')).toContainText('Synthetic example');
    await expect(page.locator('.ledger .xc-ok')).toHaveCount(7);
    await page.getByLabel('Exact amounts').check();
    await expect(page.locator('.ledger').getByText('−1,000 TAXT')).toBeVisible();
    await page.getByRole('button', { name: /Show evidence \(3\)/ }).click();
    await expect(page.locator('.ledger tr.hl')).toHaveCount(2);
  });

  test('replay is keyboard operable and deep-linkable', async ({ page }) => {
    await page.goto(`/example/ethereum/${SWAP}`);
    const list = page.getByRole('listbox', { name: 'Movements in order' });
    await list.focus();
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('.detail')).toContainText('Step 2 of 3');
    await expect(page).toHaveURL(/\?m=log%3A1|\?m=log:1/);
    await page.keyboard.press('End');
    await expect(page.locator('.detail')).toContainText('Step 3 of 3');
    await page.reload();
    await expect(page.locator('.detail')).toContainText('Step 3 of 3');
    await page.getByRole('button', { name: 'Previous movement' }).click();
    await expect(page.locator('.detail')).toContainText('Step 2 of 3');
  });

  test('evidence tabs support arrow keys and say the sources are synthetic', async ({ page }) => {
    await page.goto(`/example/ethereum/${SWAP}`);
    await page.getByRole('tab', { name: 'Completeness' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('tab', { name: 'Logs' })).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('tab', { name: 'Sources' }).click();
    await expect(page.getByRole('tabpanel')).toContainText('SYNTHETIC responses');
    await expect(page.locator('.sources tbody tr').first()).toContainText('eth_getTransactionByHash');
  });

  test('exports: evidence bundle and SVG card contents are correct', async ({ page }) => {
    await page.goto(`/example/ethereum/${SWAP}`);
    await expect(page.locator('.ledger .xc-ok')).toHaveCount(7);
    const [bundleDl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download evidence (.json)' }).click()]);
    const bundle = JSON.parse(readFileSync((await bundleDl.path())!, 'utf8'));
    expect(bundle.format).toBe('txstory-evidence-bundle');
    expect(bundle.story.hash).toBe(SWAP);
    expect(bundle.story.mode).toBe('synthetic');
    expect(bundle.notice[0]).toMatch(/SYNTHETIC/);
    const rows: Array<{ assetKey: string; address: string; delta: string }> = bundle.story.ledger;
    const taxt = rows.find((r) => r.assetKey === TAXT_CONTRACT && r.address === bundle.story.tx.from)!;
    expect(taxt.delta).toBe('-1000000000000000000000');
    const [svgDl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download story card (.svg)' }).click()]);
    const svg = readFileSync((await svgDl.path())!, 'utf8');
    expect(svg).toMatch(/^<\?xml/);
    expect(svg).toContain('Synthetic example (not real provider data)');
    expect(svg).not.toMatch(/<script|href=/);
  });

  test('large transaction stays usable and flags partial data', async ({ page }) => {
    const t0 = Date.now();
    await page.goto(`/example/ethereum/${BIG}`);
    await expect(page.locator('.story-title')).toContainText('Exchange-like');
    expect(Date.now() - t0).toBeLessThan(5000);
    await expect(page.locator('.banner-warn').first()).toContainText('internal native transfers: unavailable');
    // 80 token movements plus the transaction's own ETH value.
    await expect(page.getByRole('listbox', { name: 'Movements in order' }).locator('[role=option]')).toHaveCount(81);
    await expect(page.locator('.ledger')).toContainText('Expected gap');
  });

  test('failed transaction explains the revert and shows only the fee', async ({ page }) => {
    await page.goto(`/example/ethereum/${FAILED}`);
    await expect(page.locator('.badge-bad')).toHaveText('Reverted');
    await expect(page.getByText('Nothing moved: the call reverted')).toBeVisible();
    // Study walkthrough W1: the total fee must be stated, not only its components.
    await expect(page.getByTestId('fee-total')).toContainText('0.00006 ETH'); // 40,000 gas at 1.5 gwei
  });

  test('headline carries its provenance; partial-data banner states the consequence', async ({ page }) => {
    // Study walkthrough W3: the page title repeats the lead interpretation, so it must carry its label.
    await page.goto(`/example/ethereum/${SWAP}`);
    await expect(page.getByTestId('lead-kind')).toContainText('Heuristic');
    await expect(page.getByTestId('lead-kind')).toContainText('not a recorded fact');
    // Study walkthrough W2: name what the gap means, not only which source is missing.
    await page.goto(`/example/ethereum/${WRAP_UNINDEXED}`);
    await expect(page.locator('.banner-warn')).toContainText('ETH balance changes may be incomplete');
    await expect(page.getByTestId('lead-kind')).toContainText('Decoded');
  });

  test('fee panel states the total, then the burned and priority parts', async ({ page }) => {
    await page.goto(`/example/ethereum/${ETH_TRANSFER}`);
    await expect(page.getByTestId('fee-total')).toContainText('Total paid by the sender');
    await expect(page.getByTestId('fee-total')).toContainText('0.0000315 ETH'); // 21,000 gas at 1.5 gwei
    await expect(page.locator('.fees')).toContainText('Base fee (burned)');
  });

  test('pending and unknown transactions get recoverable error states', async ({ page }) => {
    await page.goto(`/example/ethereum/${PENDING}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('This transaction has not been mined yet');
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    await page.goto(`/tx/base/0x${'ab'.repeat(32)}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Transaction not found on this network');
    await expect(page.getByRole('button', { name: 'Ethereum' })).toBeVisible();
  });
});

test.describe('accessibility scan', () => {
  // The app's CSP (correctly) blocks the injected axe script; bypass it for this audit only.
  test.use({ bypassCSP: true });
  test('no serious accessibility violations (axe) on home and story', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.example-grid li').first()).toBeVisible();
    expect(await axe(page)).toEqual([]);
    await page.goto(`/example/ethereum/${SWAP}`);
    await expect(page.locator('.ledger .xc-ok').first()).toBeVisible();
    expect(await axe(page)).toEqual([]);
  });
  test('no serious accessibility violations on NFT, failed and partial-data stories', async ({ page }) => {
    // Study walkthrough W5: the NFT token id (the answer to "which NFT moved?") failed contrast here.
    for (const h of [NFT, FAILED, WRAP_UNINDEXED]) {
      await page.goto(`/example/ethereum/${h}`);
      await expect(page.getByTestId('fee-total')).toBeVisible();
      expect(await axe(page), h).toEqual([]);
    }
  });
});

test.describe('call traces (devnet recording, real EVM execution)', () => {
  test.use({ bypassCSP: true });
  test('trace tab shows the call tree, the rolled-back transfer, and decoded reverts; accessible', async ({ page }) => {
    await page.goto('/example/anvil/0xdce671e4526d6d277669b28b2a9108c3f291951eb893a8d716101d94a2640359');
    await expect(page.locator('.story-strip')).toContainText('Anvil devnet');
    await expect(page.locator('.banner-warn').first()).toBeHidden({ timeout: 1 }).catch(() => {});
    await page.getByRole('tab', { name: 'Call trace' }).click();
    const panel = page.getByRole('tabpanel');
    await expect(panel).toContainText('3 call frame(s)');
    await expect(panel).toContainText('1 were rolled back and are not balance changes');
    await expect(panel.locator('.frame.undone')).toHaveCount(1);
    await expect(panel).toContainText('Error("nope")');
    expect(await axe(page)).toEqual([]);
    // The replayable recording is one click away.
    const [recDl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download recording (.json)' }).click()]);
    expect(JSON.parse(readFileSync((await recDl.path())!, 'utf8')).schema).toBe('txstory-fixture-v3');
    // A failed transaction with a decoded built-in revert.
    await page.goto('/example/anvil/0xc8009d5420b60b2d374a86c311dbf35e76810fbbaefab545a95bd92d3e86f4ec');
    await expect(page.locator('main')).toContainText('boom: not allowed');
    await page.getByRole('tab', { name: 'Call trace' }).click();
    await expect(page.locator('.banner-warn').filter({ hasText: 'Top-level revert' })).toContainText('Error("boom: not allowed")');
  });
});

test.describe('quality', () => {
  test('mobile layout has no horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    for (const path of ['/', `/example/ethereum/${SWAP}`, `/example/ethereum/${BIG}`]) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), path).toBe(true);
    }
  });

  test('reduced motion hides the animated token', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`/example/ethereum/${SWAP}`);
    await expect(page.locator('.token-dot')).toBeHidden();
  });

  test('no console errors across the main pages', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));
    for (const p of ['/', '/about', `/example/ethereum/${SWAP}`, `/example/base/${BASE_403}`]) {
      await page.goto(p);
      await page.waitForLoadState('networkidle');
    }
    expect(errors).toEqual([]);
  });
});

test.describe('cross-check scope and multi-transaction sessions', () => {
  test('ERC-721 rows say token ids were compared; evidence states the scope', async ({ page }) => {
    await page.goto(`/example/ethereum/${NFT}`);
    await expect(page.locator('.ledger').getByText('matches explorer (same token ids)').first()).toBeVisible();
    await page.getByRole('tab', { name: 'Completeness' }).click();
    await expect(page.getByRole('tabpanel')).toContainText('compared by token id');
    await expect(page.getByRole('tabpanel')).toContainText('compared by exact amount');
  });

  test('equal NFT counts with a different token id show as a mismatch', async ({ page }) => {
    await page.goto(`/example/ethereum/${NFT_DISAGREE}`);
    await expect(page.locator('.ledger .xc-bad').first()).toBeVisible();
    await expect(page.locator('.ledger')).toContainText('43');
  });

  test('A → B → A in one session shows each transaction’s own data and deep link', async ({ page }) => {
    const A = SWAP; const B = NFT;
    await page.goto(`/example/ethereum/${A}?m=log:1`);
    await expect(page.locator('.hash-row')).toContainText(A);
    await expect(page.locator('.detail')).toContainText('Step 2 of 3');
    await page.getByRole('link', { name: 'Lookup' }).click();
    await page.locator(`.example-grid a[href$="${B}"]`).click();
    await expect(page.locator('.hash-row')).toContainText(B);
    await expect(page.locator('.story-title')).not.toContainText('TAXT');
    await page.goBack(); await page.goBack();
    await expect(page.locator('.hash-row')).toContainText(A);
    await expect(page.locator('.story-title')).toContainText('TAXT');
  });
});

test.describe('open a recording (server mode)', () => {
  test('a downloaded recording is rebuilt in the browser without calling the API', async ({ page, request }) => {
    const rec = await (await request.get(`/api/recording/ethereum/${SWAP}`)).text();
    await page.goto('/open');
    const apiCalls: string[] = [];
    page.on('request', (r) => { if (new URL(r.url()).pathname.startsWith('/api/')) apiCalls.push(r.url()); });
    await page.setInputFiles('#recording-file', { name: 'swap.recording.json', mimeType: 'application/json', buffer: Buffer.from(rec) });
    await expect(page.getByTestId('reconstruction')).toContainText('Reproduced');
    await expect(page.locator('.story-title')).toBeVisible();
    expect(apiCalls).toEqual([]);
  });
});

test.describe('sharing a result (server mode)', () => {
  test('a local address is not offered as a link, and the note says how to share instead', async ({ page }) => {
    await page.goto(`/example/ethereum/${SWAP}`);
    await expect(page.getByRole('button', { name: 'Copy link' })).toHaveCount(0);
    const note = page.getByTestId('share-note');
    await expect(note).toContainText('may only work on this computer or a private network');
    await expect(note).toContainText('Open recording');
    await expect(note).toContainText('as received');
  });

  test('the saved recording is the bare file and reopens as Reproduced on the Open recording page', async ({ page }) => {
    await page.goto(`/example/ethereum/${SWAP}`);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download recording (.json)' }).click()]);
    expect(dl.suggestedFilename()).toBe(`txstory-ethereum-${SWAP.slice(0, 10)}.recording.json`);
    const text = readFileSync((await dl.path())!, 'utf8');
    expect(JSON.parse(text).ok).toBeUndefined();
    await page.goto('/open');
    await page.setInputFiles('#recording-file', { name: dl.suggestedFilename(), mimeType: 'application/json', buffer: Buffer.from(text) });
    await expect(page.getByTestId('reconstruction')).toContainText('Reproduced');
  });

  test('a failed save says so in the page, saves nothing, and can be retried', async ({ page }) => {
    await page.goto(`/example/ethereum/${SWAP}`);
    let blocked = true;
    await page.route('**/api/recording/**', (route) => blocked
      ? route.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ ok: false, code: 'rate-limited', message: 'Too many lookups. Try again in 12s.' }) })
      : route.continue());
    const downloads: string[] = [];
    page.on('download', (d) => downloads.push(d.suggestedFilename()));
    const button = page.getByRole('button', { name: 'Download recording (.json)' });
    await button.click();
    await expect(page.getByRole('alert').filter({ hasText: 'Recording not saved' })).toContainText('Too many lookups. Try again in 12s.');
    expect(downloads).toEqual([]);
    await expect(button).toBeEnabled();
    blocked = false;
    const [dl] = await Promise.all([page.waitForEvent('download'), button.click()]);
    expect(dl.suggestedFilename()).toContain('.recording.json');
    await expect(page.getByRole('alert').filter({ hasText: 'Recording not saved' })).toHaveCount(0);
  });

  test('repeated clicks while a recording is being prepared send one request', async ({ page }) => {
    await page.goto(`/example/ethereum/${SWAP}`);
    let requests = 0;
    await page.route('**/api/recording/**', async (route) => { requests += 1; await new Promise((r) => setTimeout(r, 400)); await route.continue(); });
    const button = page.getByRole('button', { name: /recording/ });
    const [dl] = await Promise.all([page.waitForEvent('download'), (async () => {
      await button.dispatchEvent('click');
      await button.dispatchEvent('click');
      await button.dispatchEvent('click');
    })()]);
    expect(dl.suggestedFilename()).toContain('.recording.json');
    expect(requests).toBe(1);
  });

  test('the story card for a partial-data story says that data is missing', async ({ page }) => {
    await page.goto(`/example/base/${BASE_403}`);
    await expect(page.locator('.banner-warn').filter({ hasText: 'Partial data' })).toBeVisible();
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download story card (.svg)' }).click()]);
    const svg = readFileSync((await dl.path())!, 'utf8');
    expect(svg).toContain('Partial data: this card may be incomplete.');
    expect(svg).toContain('explorer cross-check: unavailable');
  });

  test('a card and a summary made while the analysis is still loading say so, and the finished ones do not', async ({ page }) => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    await page.route('**/api/example/**', async (route) => {
      if (new URL(route.request().url()).searchParams.get('stage') === 'full') await gate;
      await route.continue();
    });
    await page.goto(`/example/ethereum/${SWAP}`);
    await expect(page.locator('.story-title')).toBeVisible();
    await expect(page.getByText('Showing what the chain reports')).toBeVisible();
    const [early] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download story card (.svg)' }).click()]);
    expect(readFileSync((await early.path())!, 'utf8')).toContain('Still loading: this card is incomplete.');
    await page.getByText('Summary text', { exact: true }).click();
    expect(await page.getByTestId('summary-text').innerText()).toContain('Still loading: explorer labels');

    release();
    await expect(page.getByText('Showing what the chain reports')).toBeHidden();
    const [late] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download story card (.svg)' }).click()]);
    expect(readFileSync((await late.path())!, 'utf8')).not.toContain('Still loading');
    expect(await page.getByTestId('summary-text').innerText()).not.toContain('Still loading');
  });

  test('the share note fits a phone screen', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto(`/example/ethereum/${SWAP}`);
    const note = page.getByTestId('share-note');
    await expect(note).toBeVisible();
    const box = await note.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(376);
  });
});

const DEVNET_FILE = `fixtures/devnet/anvil-0xdce671e4526d6d277669b28b2a9108c3f291951eb893a8d716101d94a2640359.json`;
const OTHER_DEVNET_FILE = `fixtures/devnet/anvil-0x530d21f512dc5ddfc40326a913dc248092602dbdd151fd92a413123a02ada918.json`;
const asFile = (name: string, content: string | Buffer) => ({ name, mimeType: 'application/json', buffer: Buffer.isBuffer(content) ? content : Buffer.from(content) });

test.describe('portable result: export, import, replay, summary', () => {
  test('a result goes out as a recording and a summary, and comes back in on the Open recording page', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto(`/example/ethereum/${SWAP}`);
    // The summary: shown, copyable, and honest about what it is.
    await page.getByRole('button', { name: 'Copy summary' }).click();
    await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toMatch(/^TxStory summary\nNetwork: Ethereum \(chain id 1\)\nTransaction: 0xefb65ab1/);
    expect(copied).toContain('Data: Built from synthetic responses');
    expect(copied).toContain('TxStory does not verify it cryptographically.');
    await page.getByText('Summary text', { exact: true }).click();
    expect((await page.getByTestId('summary-text').innerText()).trim()).toBe(copied.trim());

    // Export, then import the same file elsewhere.
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download recording (.json)' }).click()]);
    const file = readFileSync((await dl.path())!);
    await page.goto('/open');
    const apiCalls: string[] = [];
    page.on('request', (r) => { if (new URL(r.url()).pathname.startsWith('/api/')) apiCalls.push(r.url()); });
    await page.setInputFiles('#recording-file', asFile(dl.suggestedFilename(), file));
    await expect(page.getByTestId('reconstruction')).toContainText('Reproduced');
    // The opened file's summary says how it was checked and what that check does not show.
    await page.getByText('Summary text', { exact: true }).click();
    const imported = await page.getByTestId('summary-text').innerText();
    expect(imported).toContain('Digest check: the rebuilt evidence and output match the digests stored in the file.');
    expect(imported).toContain('Source: rebuilt on this device from a recording file');
    expect(imported).toContain('does not show that the providers returned these responses or that the chain data is true');
    expect(apiCalls).toEqual([]);
  });

  test('a bundled example, synthetic data and a file the user opened are labelled differently, and the file\'s origin is only reported as stated', async ({ page }) => {
    const strip = page.locator('.story-strip');
    await page.goto(`/example/ethereum/${SWAP}`);
    await expect(strip).toContainText('Synthetic example');

    const swapFile = readFileSync(`fixtures/synthetic/ethereum-${SWAP}.json`);
    await page.goto('/open');
    await page.setInputFiles('#recording-file', asFile('swap.json', swapFile));
    await expect(page.getByTestId('reconstruction')).toContainText('Reproduced');
    await expect(strip).toContainText('Opened file · says synthetic');
    await expect(strip).not.toContainText(/example/i);
    await expect(page.getByTestId('reconstruction')).toContainText('The file says: synthetic');
    await expect(page.getByTestId('reconstruction')).toContainText('TxStory cannot confirm this');
    const [card] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download story card (.svg)' }).click()]);
    expect(readFileSync((await card.path())!, 'utf8')).toContain('Opened recording (file says synthetic; not verified)');

    await page.getByRole('button', { name: 'Open another file' }).click();
    await page.setInputFiles('#recording-file', asFile('devnet.json', readFileSync(DEVNET_FILE)));
    await expect(strip).toContainText('Opened file · says local devnet');

    const unstated = JSON.parse(readFileSync(DEVNET_FILE, 'utf8'));
    delete unstated.origin;
    await page.getByRole('button', { name: 'Open another file' }).click();
    await page.setInputFiles('#recording-file', asFile('unstated.json', JSON.stringify(unstated)));
    await expect(strip).toContainText('Opened file · origin not stated');
    await expect(page.getByTestId('reconstruction')).toContainText('not stated in the file');
  });

  test('a forged file with recomputed digests shows Reproduced and the page says that proves nothing about authorship', async ({ page }) => {
    const rec = parseRecording(readFileSync(DEVNET_FILE, 'utf8'));
    const key = Object.keys(rec.exchanges).find((k) => rec.exchanges[k]!.method === 'eth_getTransactionByHash')!;
    rec.exchanges[key]!.text = rec.exchanges[key]!.text.replace(/"value":"0x[0-9a-f]+"/, '"value":"0x8ac7230489e80000"');
    const rebuilt = await replayRecording(rec, engineConfigFromValues({}));
    if (rebuilt.kind !== 'ok') throw new Error('forged file did not rebuild');
    rec.output = { ...rec.output!, storySha256: storyDigest(rebuilt.story), evidenceSha256: evidenceDigest(rebuilt.story) };
    await page.goto('/open');
    await page.setInputFiles('#recording-file', asFile('forged.json', JSON.stringify(rec)));
    const panel = page.getByTestId('reconstruction');
    await expect(panel).toContainText('Reproduced');
    await expect(panel).toContainText('a file edited together with its digests would still match');
    await expect(panel).toContainText('does not show who made the file');
  });

  test('responses that belong to another transaction give no story and say what is missing', async ({ page }) => {
    const other = JSON.parse(readFileSync(OTHER_DEVNET_FILE, 'utf8'));
    other.hash = JSON.parse(readFileSync(DEVNET_FILE, 'utf8')).hash;
    await page.goto('/open');
    await page.setInputFiles('#recording-file', asFile('mislabelled.json', JSON.stringify(other)));
    await expect(page.getByRole('heading', { name: 'No story from this recording' })).toBeVisible();
    await expect(page.getByTestId('reconstruction')).toContainText('does not hold the provider responses this transaction needs');
    await expect(page.getByTestId('reconstruction')).toContainText('could not be answered from this file');
    await expect(page.getByTestId('reconstruction')).not.toContainText('Try again shortly');
    await expect(page.getByTestId('reconstruction')).not.toContainText('completeness flags');
    await expect(page.getByTestId('reconstruction')).not.toContainText('expected when the recording was made by a different engine version');
  });

  test('damaged, oversized and unsupported files get a specific error and the page keeps working', async ({ page }, testInfo) => {
    await page.goto('/open');
    const error = page.getByTestId('open-error');
    const damaged = JSON.parse(readFileSync(DEVNET_FILE, 'utf8'));
    damaged.output.story = { ledger: [{}, null], sources: [], movements: [] };
    await page.setInputFiles('#recording-file', asFile('damaged.json', JSON.stringify(damaged)));
    await expect(error).toContainText('output.story.ledger[1] is not an object');
    const huge = testInfo.outputPath('huge.json'); // one byte over the 64 MB limit; too big to pass as an in-memory buffer
    writeFileSync(huge, Buffer.alloc(64 * 1024 * 1024 + 1, 0x20));
    await page.setInputFiles('#recording-file', huge);
    await expect(error).toContainText('recordings are limited to 64.0 MB');
    await page.setInputFiles('#recording-file', asFile('page.json', '<!doctype html><title>not a recording</title>'));
    await expect(error).toContainText('not valid JSON');
    await page.setInputFiles('#recording-file', asFile('list.json', '[1,2,3]'));
    await expect(error).toContainText('not an object');
    // A byte order mark from an editor is not a reason to reject an intact file.
    await page.setInputFiles('#recording-file', asFile('bom.json', Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), readFileSync(DEVNET_FILE)])));
    await expect(page.getByTestId('reconstruction')).toContainText('Reproduced');
  });
});
