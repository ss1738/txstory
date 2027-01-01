# Formats

Every serialized format carries its own version. Consumers should check it.

## Story (`schemaVersion` 3)

A story is produced by the engine and returned by the API (`story`), by
`txstory explain --json`, and by the library. Integers (amounts, fees, block
numbers, gas) are **decimal strings**, so no precision is lost.

| Field | Meaning |
|---|---|
| `schemaVersion` | `3` |
| `chain`, `network` | Network key and `{key, chainId, name, nativeSymbol, explorerUi, builtin}` |
| `hash`, `outcome` | `success` or `reverted` (receipt status) |
| `tx` | from, to, createdContract, value, nonce, type, input selector and size, explorer-decoded method or input (`source: "explorer"`), explorer revert reason |
| `block` | number, hash, timestamp, baseFeePerGas, feeRecipient |
| `fees` | total and components (burned/tip/L1 data/blob), gasUsed, effectiveGasPrice, notes |
| `assets` | Per asset key (`native`, contract, or `contract#id` for ERC-1155): kind, symbol, decimals, metadata source, `metadataAltered` |
| `participants` | Roles, explorer labels (not verified identity), contract-ness and its source |
| `movements` | Every value movement with `provenance` (`chain`, `derived`, `explorer`, `heuristic`) and `sourceIds` |
| `ledger` | Net signed delta per address and asset. ERC-721 rows include `tokenIdsIn` / `tokenIdsOut`. |
| `crossCheck` | Rows comparing the ledger with explorer state changes, with a `scope` (`amount`, `token-ids`, `count`, `none`) and `status` |
| `logs` | Every receipt log: raw topics and data, the TxStory decoding, and the explorer name |
| `interpretations` | `{id, kind, confidence: decoded\|heuristic\|explorer, headline, detail, evidence[], caveats[]}`. Decoder modules add `kind: "protocol"` with ids `<module>:<id>`. |
| `completeness` | `logs`, `tokenTransfers`, `nativeInternal`, `explorerTokenTransfers`, `stateChanges`, `tokenMetadata`, `trace` |
| `trace` | Status, provider, frames, revertedFrames and `valueMoves` (see below). Frames: pre-order, each with `{id: "0.2.1", depth, type, from, to, value, input (≤ 4 KiB), output, error, reverted, undone, call?, revert?}`. Value moves: `{frameId, type, from, to, value, committed}`. |
| `revert` | `null`, or `{source: "trace", frameId, data, decoded, summary}` for a failed top-level call |
| `abiDecoding` | Libraries used (label, source, entries), calldata decoding, logs whose topic 0 matched, and the count of unmatched logs. Decodings: `{status, id, candidates: [{signature, sources[], ok, params?, error?, notes[]}]}`. Long values are shortened; full raw data stays in `logs` and `trace`. |
| `warnings` | Human-readable caveats (partial data, rolled-back transfers, disagreements) |
| `sources` | Every request: provider, shareable URL (see [Provider URLs in shareable output](configuration.md#provider-urls-in-shareable-output)), method, status, HTTP status, retrievedAt, sha256, note |
| `generatedAt`, `mode`, `stage` | Build time; `live`, `recorded`, `synthetic` or `mixed`; `fast` or `full` |

**History:**

- **v3** added `network`, `trace`, `revert`, `abiDecoding`, `completeness.trace`
  and interpretation kind `protocol`.
- **v2** added cross-check `scope` and ERC-721 id sets.

## Recording (`txstory-fixture-v3`)

A recording is the replayable form of an analysis. It is written by
`txstory record`, `/api/recording`, the devnet scenario and the synthetic
generator (`scripts/synthetic-fixtures.ts`).

| Field | Meaning |
|---|---|
| `schema` | `txstory-fixture-v3` (v1 and v2 are still read) |
| `chain`, `hash`, `description`, `recordedAt`, `recorder` | Identity |
| `origin` | `captured` (real providers; the default when absent), `local-devnet` (a node you ran), or `synthetic` (generated responses, not real provider data). Replay of a synthetic recording marks every source and the story `synthetic`. |
| `engine` | `{name, version, storySchema}` at recording time |
| `endpoints` | The RPC and explorer URLs used, in shareable form: trusted endpoints (exact built-in public endpoints, bare loopback origins, explicitly trusted URLs) as they are, others withheld (`https://rpc-<n>.withheld.invalid/`). Replay issues requests to these same strings. |
| `options` | `{trace}`. v1/v2 recordings have no traces, so replay uses `off`. |
| `config` | `{maxExplorerPages, maxTokenMetadataCalls, explorerApiKeyUsed}`. The key itself is never stored. |
| `network` | The network definition, for custom networks (validated on read). Replay analyses the recording with exactly this definition, independently of other recordings and of networks registered under the same key. |
| `exchanges` | Keyed by request digest: `{kind, provider, method, url (shareable form), body, httpStatus, retrievedAt, failure?, text}`. `text` is the **full response body**; error bodies have known credential fragments replaced with `REDACTED`. Export refuses if a configured credential appears anywhere (see [configuration](configuration.md#provider-urls-in-shareable-output)); an imported file is not scanned. |
| `output` | `{stage, kind, storySha256, evidenceSha256, story?}`. `story` is present only with `--embed-story`, or from `/api/recording`. |

What a recording is enough for:

- **Rebuilding offline.** Recordings contain the actual inputs, not only hashes.
- **Distinguishing two checks:**
  - `sameEvidence`: the replayed sources have the same response digests;
  - `sameOutput`: the normalised story (excluding build time and live/recorded
    labels) has the same SHA-256.

What it excludes:

- configured endpoint URLs that are not trusted (withheld; see [Provider URLs in shareable output](configuration.md#provider-urls-in-shareable-output)),
  and the explorer API key (reduced to a boolean);
- the local environment;
- anything not requested by the analysis.

Bounds and failure behaviour (`parseRecording`, used by `readRecording`, the
CLI, the server and the browser):

- rejects files over 64 MiB, text that is not JSON, unknown schemas, malformed
  exchanges and redefinitions of built-in networks;
- rejects structure nested deeper than 64 levels (response bodies are strings
  and are not counted), labels over 2,000 characters, URLs over 2,048
  characters, more than 20 RPC endpoints and more than 10,000 exchanges;
- rejects `config` values outside the bounds of the matching environment
  settings (`maxExplorerPages` 1 to 50, `maxTokenMetadataCalls` 0 to 200), so a
  recording cannot request unbounded work;
- treats URLs in a recording as data. Replay never uses the network: a request
  the recording cannot answer fails as "not present in the recording";
- a missing `recordedAt` is reported as `unknown`, not invented;
- accepts a leading byte order mark, and rejects an embedded story whose
  `ledger`, `sources` or `movements` contain anything but objects, naming the row.

**What matching digests mean.** The stored digests live in the same file as the
responses. A match shows that the file agrees with itself and that rebuilding is
deterministic. A file edited together with its digests would still match, so a
match does not show who made the file or that the providers returned those
responses, and it says nothing about whether the chain data is true.

### Reconstruction report

`reconstruct()` (`src/engine/reconstruct.ts`) rebuilds a recording and returns
a report. `txstory replay --json` includes it as `report`, and the browser's
"Open recording" page shows it.

| Field | Meaning |
|---|---|
| `recording` | What the file holds: schema, network, hash, origin, description, `recordedAt`, recorder, engine version and story schema at recording time, exchange counts by kind, providers, recorded stage and result kind, whether it embeds the story |
| `engine` | The engine version and story schema that rebuilt it |
| `withoutUserAbis` | With user ABIs only: the same recording rebuilt without them, compared with the stored digests (`sameEvidence`, `sameOutput`, `replayDigest`). This is the answer to "does the original output still reproduce?" |
| `userAbisChangedOutput` | With user ABIs only: whether they changed any decoding or interpretation. Listing a supplied ABI among the ABI sources does not count. |
| `differsOnlyByUserAbis` | `true` only when the verdict is `differs`, the evidence is the same, and `withoutUserAbis` reproduces both stored digests. The difference is then the requested reinterpretation: `txstory replay` exits 0 and the browser shows "Decoded with your ABIs". Any other difference, including one that also occurs without the ABIs, stays a failure. |
| `userAbis` | ABIs supplied for this rebuild (`--abi`, or "Decode with ABI files" in the browser), with entry counts. They are not part of the recording, so they can change the output digest while the evidence stays the same; the notes say so. |
| `verdict` | `reproduced` (both digests equal), `differs` (at least one differs), `no-digest` (nothing stored to compare with), `no-story` (the responses do not produce a story, for example a pending transaction) |
| `check` | `sameEvidence`, `sameOutput`, the recorded and rebuilt output digests |
| `missing` | Requests the analysis made that the recording cannot answer |
| `unusedExchanges` | Recorded responses the analysis did not request. A different engine version is one possible cause; a file whose responses belong to another transaction, or an edited file, can also leave exchanges unused. |
| `differences` | Field-level comparison with the embedded story, when there is one and the output differs |
| `notes` | Plain-English explanation of the verdict and how to investigate it |

Reconstruction reruns TxStory's analysis on the recorded responses. It does not
re-execute EVM code and does not verify chain history: the responses are trusted
as recorded. A `reproduced` verdict shows determinism over those responses, not
that they are true.

Investigating `differs`:

1. Compare engine versions in the report. A different version that changed the
   analysis is the usual cause.
2. If `sameEvidence` is false, the analysis read different responses: the file
   was edited, or the engine now requests different data (see `missing` and
   `unusedExchanges`).
3. With an embedded story (`record --embed-story`, or `/api/recording`),
   `differences` lists each changed field. Without one, compare two
   `txstory explain --json` outputs with `txstory compare`.

## Evidence bundle (`formatVersion` 2)

The browser's "Download evidence (.json)" produces `{format:
"txstory-evidence-bundle", formatVersion: 2, appVersion, exportedAt, notice,
story}`. `appVersion` is the TxStory version that wrote the file. The provider
requests are in `story.sources`.

- **Contents:** a report of one analysis, with the story at its current schema
  version (now 3), which consumers should check.
- **Not replayable.** It does not contain provider response bodies. For a
  replayable artifact use a recording (`/api/recording/...`, or `txstory record`).

## Chain file

```json
{ "chains": [ { "key": "anvil", "chainId": 31337, "name": "Anvil devnet", "nativeSymbol": "ETH",
                "feeModel": "ethereum-l1", "rpc": ["http://127.0.0.1:8545"], "explorerApi": null,
                "explorerUi": null, "wrappedNative": [] } ] }
```

The file is data only. Unknown fields are rejected, and so are built-in keys.
URLs must be http(s).
