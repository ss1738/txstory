# Releases

## 0.5.1: published 2027-01-01

- Merged through pull request #24 (merge commit `6b80058`) after its five CI
  jobs passed. All five jobs also passed on `6b80058`.
- Tag `v0.5.1` (annotated) on commit `6b80058`, with a GitHub release published
  at 10:53 UTC. See CHANGELOG.md, "0.5.1".
- Not published: no npm package (`"private": true`), no container image.
- The website was redeployed from `v0.5.1`. See "Website" below.
- Human usability is not measured.

The tree tagged `v0.5.1` still shows this file and CHANGELOG.md as they were
before publication ("prepared, not published"); this later commit corrects the
status without moving the tag.

Scope: clearer replay notes for a recording that cannot produce a story, and
dependency updates that meet the two-week adoption rule. Live lookups stay
local-run. There is no hosted viewer, no hosted lookup service and no public
storage.

### Review of the changes

- The assistant that wrote the change reviewed the committed diff for incorrect
  results, broken export and import, credential exposure, regressions and
  misleading claims. That was not an independent review.
- No other person reviewed the change. There was no comprehensive security audit
  and no formal GitHub approval; branch protection does not require one.

### Validation of the release candidate

Run on 2027-01-01 on macOS, Node 22.19.0, on the `release/0.5.1` working tree:

| Check | Result |
|---|---|
| Typecheck, build | Passed |
| `npm test` | 307 passed (19 files) |
| `npm run test:e2e`, `TXSTORY_E2E_BROWSER=chromium` | 53 passed |
| Synthetic regeneration | Only `engine.version` changes, `0.5.0` to `0.5.1`, in the 15 synthetic recordings; no digest changes; devnet recordings untouched |
| Shipped recordings rebuilt offline to their stored digests | Passed (the unit test runs with `fetch` disabled) |
| THIRD_PARTY_NOTICES.md vs generator | No difference |
| `npm audit` | 0 vulnerabilities |
| Static site build | Passed |
| Cloudflare site config against local `wrangler dev` | 24 passed |

Not run for this release: the container build (CI runs it), a re-run of the
live-provider checks, and the human usability study. The usability study is not
a condition of this release.

## 0.5.0: published 2026-12-02

- Merged through pull request #12 (the sharing work, merge commit `029f3c0`) and
  pull request #13 (the version and the release records, merge commit
  `acda084`), each with a merge commit after its five CI jobs passed, including
  the container build. All five jobs also passed on `acda084`.
- Tag `v0.5.0` (annotated) on commit `acda084`, with a GitHub release published
  at 10:33 UTC. See CHANGELOG.md, "0.5.0".
- Not published: no npm package (`"private": true`), no container image.
- The website was not redeployed. It still serves the `v0.4.0` build.
- Human usability is not measured.

The tree tagged `v0.5.0` still shows this file and CHANGELOG.md as they were
before publication ("prepared, not published"); this later commit corrects the
status without moving the tag.

Scope: sharing a result as a recording file. Live lookups stay local-run. There
is no hosted viewer, no hosted lookup service and no public storage.

The hosted website is not part of this release. It still runs the `v0.4.0`
build recorded under "Website" below, and `deploy/cloudflare/build.sh` still
defaults to `v0.4.0`. Redeploying is a separate decision.

### Review of the changes

- The assistant that wrote the change reviewed the committed diff for incorrect
  results, broken export and import, credential exposure, regressions and
  misleading claims. That was not an independent review. It found two
  misleading outputs, fixed in `fc1f03c`: a recording whose responses belong to
  another transaction still listed the engine's "try again shortly" message, and
  a summary copied before the explorer data had loaded listed no gaps. It found
  no other blocker. Two known issues were closed before publication, in
  `aa7e43d`: a card made before the explorer stage has loaded now says it is
  incomplete, and Copy link is also hidden for shared address space
  (100.64.0.0/10) and Tailscale names, as a list of recognised cases and not a
  test of public reachability.
- No other person reviewed the change. There was no comprehensive security audit
  and no formal GitHub approval; branch protection does not require one.
- The export check looks only for the credentials TxStory is configured with. It
  does not scan files that are opened, and it does not guarantee that a recording
  is free of secrets. Opening a recording whose digests match shows only that the
  file agrees with itself.

### Validation of the release candidate

Run on 2026-12-02 on macOS, Node 22.19.0, on the `release/0.5.0` working tree:

| Check | Result |
|---|---|
| Typecheck, build | Passed |
| `npm test` | 305 passed (19 files) |
| `npm run test:e2e`, `TXSTORY_E2E_BROWSER=chromium` | 53 passed |
| Synthetic regeneration | Only `engine.version` changes, `0.4.1` to `0.5.0`, in the 15 synthetic recordings; no digest changes; devnet recordings untouched |
| Shipped recordings rebuilt offline to their stored digests | Passed (the unit test runs with `fetch` disabled) |
| THIRD_PARTY_NOTICES.md vs generator | No difference |
| `npm audit` | 0 vulnerabilities |
| Static site build | Passed |

Not run for this release: the container build (CI runs it), a re-run of the
live-provider checks, and the human usability study. Export and import of one
Ethereum and one Base transaction against public providers was exercised by hand
on 2026-12-02, before the final wording changes. The usability study is not a
condition of this release.

## 0.4.1: published 2026-11-30

- Merged through pull request #10 (the fixes, merge commit `8a91b44`) and pull
  request #11 (the version and these records, merge commit `43f81d1`), each
  after its required checks passed. All five CI jobs passed on `43f81d1`.
- Tag `v0.4.1` (annotated) on commit `43f81d1`, with a GitHub release published
  at 19:02 UTC. See CHANGELOG.md, "0.4.1".
- Not published: no npm package (`"private": true`), no container image.
- Human usability is not measured.

The tree tagged `v0.4.1` still shows this file and CHANGELOG.md as they were
before publication ("prepared, not published"); this later commit corrects the
status without moving the tag.

The hosted website is not part of this release. It still runs the `v0.4.0`
build recorded under "Website" below, and `deploy/cloudflare/build.sh` still
defaults to `v0.4.0`. Redeploying is a separate decision.

### Review of the changes

- A separate assistant performed a focused review of pull request #10. It
  reproduced a defect in the first version of the provider-error sanitization
  (a successful JSON-RPC result with a field named `error` was modified),
  verified the fix in `42ffccf`, and ran the 37 tests in
  `tests/unit/credentials.test.ts` (19) and `tests/unit/reconstruct.test.ts`
  (18) independently.
- There was no comprehensive security audit and no formal GitHub approval;
  branch protection does not require one.

### Validation of the release candidate

Run on 2026-11-27 on macOS, Node 22.19.0, on the `release/0.4.1` working tree:

| Check | Result |
|---|---|
| Typecheck, build | Passed |
| `npm test` | 268 passed (17 files) |
| `npm run test:e2e`, `TXSTORY_E2E_BROWSER=chromium` | 40 passed |
| Synthetic regeneration | Only `engine.version` changes, `0.4.0` to `0.4.1`, in the 15 synthetic recordings |
| Offline replay of all 21 shipped recordings, outbound network denied | 20 reproduce both evidence and output digests, including the 6 devnet recordings made by TxStory 0.3.0; the pending case gives its expected "no story" result |
| THIRD_PARTY_NOTICES.md vs generator | No difference |

The version bump does not change provider evidence or output digests: the
engine version is reported but is not part of the story digest.

## Website

Redeployed 2027-01-01 at https://txstory-site.satyawansinghinuk.workers.dev.

- Cloudflare Workers Static Assets, project `txstory-site`, assets only: no
  Worker script, bindings, secrets or backend.
- Application built from `v0.5.1` (commit `6b80058`) with `deploy/cloudflare`
  from that same commit; `source-commit.txt` on the site names the application
  commit.
- Cloudflare version `592b8ff4-f6b7-4c8f-931c-4176cf178b00`, deployment
  `8e0cc0cb-2c05-431a-bc9e-7a284ea365ec`.
- Checked against the live site after deployment: response headers, `/open`
  and a missing asset both returning the app shell, and these pages in Chrome:
  the example list, one rebuilt devnet story whose stored digests matched, the
  Open recording page, and the pending example that produces no story.
- Six live responses were compared with the local build and matched exactly:
  `/` (`index.html`), the two application scripts, `recordings/index.json`, one
  devnet recording, and `source-commit.txt`. This covers only those six
  responses; other files were not compared byte for byte.
- The previous 2026-11-27 deployment was the `v0.4.0` build (commit `57b2608`,
  Cloudflare version `e7c01508-ed17-4173-8962-5c2b02d727ac`).
- The site serves the included example recordings and rebuilds recordings a
  visitor opens, in the browser. It has no RPC backend and does not look up
  live transactions.
- Missing files return the app shell with 200, as described in
  `deploy/cloudflare/README.md`. Human usability is not measured, and the site
  performs no cryptographic verification.

## 0.4.0: published 2026-11-27

- Merged through pull requests #3 (Node 22.23.5 for the container and CI),
  #4 (Dependabot cooldown and separate major tooling updates) and #5 (browser
  reconstruction, static developer site, network isolation fix), each after
  its four required checks passed.
- Tag `v0.4.0` on commit `57b2608`, with a GitHub release. All four CI jobs
  passed on that commit.
- The static site (`npm run build:site`) was not deployed at release time. It
  was deployed afterwards from the unchanged `v0.4.0` tag; see "Website"
  below.
- Not published: no npm package (`"private": true`), no container image.
- Human usability is not measured. Traces are tested only via dRPC and a local
  anvil node.

The validation run before publication is recorded in the descriptions and CI
runs of pull requests #3, #4 and #5. The tree tagged `v0.4.0` still shows this
file and CHANGELOG.md as they were before publication ("prepared, not
published"); this later commit corrects the status without moving the tag.

## 0.3.0: published 2026-11-27

- Repository `ss1738/txstory` created and pushed by its owner's account; tag
  `v0.3.0` on commit `7e441c5`, with a GitHub release.
- The first CI run failed in the container job, which requested a captured
  example no longer shipped. Fixed in `7e441c5`; all four checks then passed on
  GitHub.
- Settings applied: private vulnerability reporting, Dependabot alerts and
  security updates, secret scanning with push protection, read-only default
  workflow permissions, and branch protection on `main` (pull requests and the
  four checks required, no force pushes or deletion).
- Not published: no npm package (`"private": true`), no container image, no
  hosted site.
