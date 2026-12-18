---
name: review-pr
description: Produce a structured code review report for the current branch's PR (purpose, API interface changes, code quality, bugs, behavior changes, security, performance), with a mandatory second verification pass. Use when the user asks "what does this PR do", "review this branch/PR", or asks to confirm/double-check review findings and look for more issues.
argument-hint: "[remote/branch to compare against, defaults to authgear/master]"
---

Produce a code review report for the commits on the current branch that are not yet on the upstream `master` branch. This skill has three phases: scoping, an initial report, and a mandatory verification pass that re-derives every finding with an objective check (not re-reading the same code and nodding along).

## Phase 1: Scope the PR correctly

Do NOT assume the local `master` branch is up to date. Establish the true upstream base first:

1. Run `git remote -v` and identify the upstream remote (the one pointing at `authgear/authgear-sdk-js`, conventionally named `authgear`; `origin` is usually the user's fork). Ask the user if it is ambiguous or absent. If an argument was given, use it as `<upstream-remote>/<branch>` instead.
2. `git fetch <upstream-remote> master --quiet`
3. `git merge-base HEAD <upstream-remote>/master` — this is the true base, regardless of what local `master` points at.
4. `git log --oneline <base>..HEAD` to enumerate exactly the commits in scope. Sanity-check the top commits against what the user expects; if they don't match, stop and re-check the remote/branch choice.
5. `git diff --stat <base>..HEAD`, then `git show --stat <commit>` for each commit in step 4 to get the true per-commit file list. Upstream merges dependency bumps often; a diff against `<upstream-remote>/master` instead of the merge-base will show that churn as if it were the PR's. Don't let it inflate the scope.

## Phase 2: Write the report

Structure the report under these seven headings. Base every claim on an actual diff read (`git show <commit>`, `git diff <base>..HEAD -- <path>`), not on commit message text alone — commit messages describe intent, not necessarily what the code does.

### Give every finding an ID and a name

Every finding under **Code quality**, **Bugs**, **Behavior changes**, **Security** and **Performance** gets an ID, a severity, and a short name.

Format: `**<ID> (<severity>) — <short name>**`, then the body.

| Heading | ID prefix | Example |
|---|---|---|
| Code quality issues | `Q` | `**Q3 (low) — Comment contradicts the code**` |
| Bugs | `B` | `**B1 (high) — Android rejects with a code the JS error wrapping does not know**` |
| Behavior changes | `BC` | `**BC2 (medium) — Default scopes no longer include offline_access**` |
| Security issues | `S` | `**S1 (high) — Bridge accepts messages from any origin**` |
| Performance issues | `P` | `**P1 (medium) — Token refresh on every fetch**` |

Severity is `high` / `medium` / `low`. Number within each heading, most severe first. The name is a noun phrase naming the defect, not the fix — it is what the user will type back ("fix Q3", "BC2 is intended"), so keep it short and distinct.

### Classifying a finding: bug vs. behavior change vs. code quality

These are decided by **what the change does to the consumer of the SDK (the app developer) or the end user**, not by how the code looks.

- **Bug** — the code produces a wrong result nobody chose: a rejected promise with the wrong error class, a method that works on iOS but crashes on Android, two platforms disagreeing about the same value, a dropped option. **Anything consumer-visible and unintended is a bug, never code quality.**
- **Behavior change** — the diff deliberately changes what apps or users get: a new default, a changed scope list, a removed option, a WebView that now behaves differently. The author may answer "accepted as intended" — state the consequence and let them decide. Report it even when clearly intentional; this is where upgrade impact gets surfaced.
- **Code quality** — no consumer-visible effect at all: readability, dead code, duplication, a misleading comment, an inconsistent-but-equivalent idiom.

When a finding could be two of these, file it under the more user-facing one (Bug > Behavior change > Code quality) and say in one clause why.

1. **Major purpose** — 3-6 sentences on what the commits accomplish and why, grouped by theme (and by platform: web / React Native / Capacitor × iOS / Android) if they span several.

2. **API interface changes** — enumerate concretely:
   - TypeScript public API: new/changed exports from each package's entry point (and everything re-exported from `@authgear/core`), method signatures on the platform containers, option types, enums and error classes. Nothing in the repo flags an API change for you, so diff the generated type declarations yourself: run `npm run build` on the base and on HEAD (e.g. in a `git worktree`) and `diff` each package's declaration file.
   - Classify each change: additive (minor), or breaking (major): removed/renamed export, narrowed parameter type, new required option, changed return shape, changed thrown error class, raised `peerDependencies` range (React Native, Capacitor), removed install method. A raised minimum iOS/Android version can be minor (`### Changed`) when the raise is common practice, per `write-changelog`.
   - TSDoc release tags: a new export without `@public`/`@internal`, or an `_`-prefixed internal helper tagged `@public`.
   - Native bridge contract: methods added/changed in the React Native codegen spec or the Capacitor plugin interface (cross-check under Bugs).
   - Wire format: new or changed authorization URL parameters, token request fields, or bridge message types. These must match the server's spec (`docs/specs/` in authgear-server); a name that differs from the spec is a Bug.
   - Spec names: a public method or type name, signature, default, error or behaviour that differs from the spec (`docs/specs/` in authgear-server), or a name that differs from the sibling SDKs' for the same thing, without a deviation the user approved and the PR states, is a Bug.
   - CHANGELOG: every consumer-visible change needs a bullet under `## Unreleased` in `CHANGELOG.md`, in this PR, following the `write-changelog` skill (scope prefix, category, `### Breaking` with a migration note for breaking changes, one line per bullet). A missing, misfiled, hard-wrapped or inaccurate entry is a finding under this heading.
   - Cross-SDK parity: if the diff changes a feature shared with authgear-sdk-ios, authgear-sdk-android or authgear-sdk-flutter (WebView bridge, biometrics, DPoP, pre-authenticated URL, authenticate/settings options), note whether the sibling SDKs already behave this way or need a follow-up.

3. **Code quality issues** — look specifically for:
   - Format/lint/type violations (full CI parity is mandatory in Phase 3).
   - Example app code that throws `AuthgearError` or `CancelError` to signal its own failure or cancel. The example uses its own error type, and its error display recognises it (AGENTS.md).
   - Dead or unreachable code introduced by the diff.
   - Regressions in refactors: a check or option that existed on one path and disappeared on the new path the diff introduced.
   - Literals restating an existing enum or helper: `"login"` where `PromptOption.Login` exists, a session-state string where an enum exists, a hand-written scope array where an existing scope helper in `@authgear/core` should be used or extended. Check with `git grep -n '"<value>"' -- 'packages/*/src'`. File under Bugs if the copy already disagrees with the original.
   - Divergent copies across packages: types or native code duplicated between React Native and Capacitor that the diff updated in one place only.
   - Logic added to a platform container that belongs in `@authgear/core` because every platform needs it.
   - Comments that restate the code or run longer than the code they introduce.
   - Integration code changed without a test (AGENTS.md, "Unit tests for integration code"): a new or changed authorization URL parameter, request body, redirect parsing, bridge message or JS↔native payload with no test in the diff that asserts the exact wire format. For a request sent over HTTP, check that a test drives the public call on a real container with only `fetch` (and what the test environment lacks) faked; a test of the pure builder alone does not count, and fakes copied into a test file instead of the package's shared `createTestAuthgear()` helper are a finding. Check that the test asserts the whole decoded query, body or payload, not only the new key, that it decodes as the other side does, and that it would fail without the change (revert the source hunk, run `npx jest <path> -t '<name>'`, restore).

   Before filing anything here, ask what an app developer or end user would see. If there is a symptom, it is not code quality.

4. **Bugs** — trace actual runtime behavior. Prioritize:
   - **JS ↔ native bridge mismatch**: for every native method the diff adds or changes, the name, argument order, argument types and resolved value must agree across every side:
     - React Native: the codegen spec, its JS wrapper, the iOS module (labels must match the spec; a JS `number` is `double`, see DEVELOPER.md), and the Android module under both the new and the old architecture.
     - Capacitor: the plugin interface, the iOS plugin's method list, the Android `@PluginMethod`, and the key names in the resolved object.
     - Booleans: Objective-C reads a `BOOL` from an `NSDictionary` as always true, which is why React Native passes some booleans as `"true"`/`"false"` strings. A new boolean option sent as a real boolean to iOS is a bug.
   - **Error mapping**: every code a native side rejects with (cancellation, missing keychain item, invalidated key, biometric errors) must be recognised by that package's JS error wrapping, so the app gets the specific error class. A new native error path that falls through to a generic error, or iOS and Android mapping the same situation to different classes, is a bug.
   - **Platform parity**: a feature added to one container/platform but not its siblings when the API is shared (a new `authenticate()` option honoured on web but ignored on React Native; Android implemented, iOS not).
   - **Swallowed errors and unhandled rejections**: every new `catch`, `.catch()` and promise. Each must rethrow, deliberately carry on, or match one expected error and rethrow the rest (AGENTS.md, Working rules). An empty `catch {}` is a finding; do not rely on lint to have caught it. A promise that is not awaited or handled is a finding.
   - **Async races**: concurrent token refreshes must share one in-flight refresh; a new path that refreshes directly bypasses that and can spend a refresh token twice. Also look for state read before an `await` and written after it (session state, access token, stored code verifier) and native callbacks that can resolve a promise twice or never (dismissed browser, rotated activity).
   - **Session-state transitions**: clearing and persisting the session must fire the session-state change with the right `SessionStateChangeReason`; `invalid_grant` must still clear the session.
   - **Runtime-only globals**: `window`, `document`, `localStorage`, global `URL`/`URLSearchParams`, `TextEncoder`, or newer-than-ES5 built-ins in `@authgear/core` or React Native code. Core and React Native code must import `URL`/`URLSearchParams` from `core-js-pure`; `window` belongs only in `@authgear/web`. Web code must still run on the `.browserslistrc` targets.
   - **Storage keys and migration**: a renamed storage key or a changed storage format logs every existing user out on upgrade unless migrated.

   For each bug, state the concrete failure scenario (platform, inputs/state → wrong output).

5. **Behavior changes** — what the diff changes about what apps or users get, where it looks deliberate. Include the heading even for pure refactoring; say explicitly that behavior is unchanged. Look for:
   - Changed defaults (`sessionType`, `isSSOEnabled`, `prefersEphemeralWebBrowserSession`, requested scopes, `prompt`).
   - A UI implementation that now behaves differently (rotation, dismissal, inspectability, navigation bar).
   - New native dependencies or raised minimum versions (iOS deployment target, Android SDK levels, React Native, Capacitor) that force app changes.
   - Errors that change class or message for an existing failure.

   For each, state before → after in consumer-visible terms and the upgrade consequence. Then stop — a finding here is a question, not a defect claim.

6. **Security issues** — this is an OAuth/OIDC client; check every touched path for:
   - **Token storage**: refresh tokens, device secrets and keys go only to Keychain and EncryptedSharedPreferences on native, and to `localStorage` on web only with `sessionType: "refresh_token"`. New persistence (plain `SharedPreferences`, `UserDefaults`, `sessionStorage`, cookies set by the SDK, files) of a secret is a finding. Keychain accessibility and biometric access-control flags must not be weakened.
   - **PKCE / state / nonce**: the code verifier is generated per authorize request from a CSPRNG (`crypto.getRandomValues` on web, the native secure random elsewhere) and stored per container name; it must not be reused or logged. `state` is returned to the app unmodified; a change that drops or rewrites it breaks the app's CSRF check.
   - **Redirect URI matching**: the native side completes only on the configured redirect URI, compared in full after stripping the query. A looser match (prefix, host-only, scheme-only where it was full URI) lets another page deliver a code.
   - **WebView bridge / postMessage origin**: the bridge answers only main-frame messages from allowed origins, and passkey requests are refused unless `rpId` is the page's host or a parent domain. A new message type must be gated the same way. Check every platform copy, since they are maintained separately. WebView inspectability must stay opt-in.
   - **Logging and exposure**: no token, code, code verifier, device secret, ID token, JWK private part or user info in `console.*`, `NSLog`, `Log.*`, error messages, or URLs that end up in logs.
   - **DPoP / biometric keys**: private keys stay non-exportable in the Secure Enclave/Keystore; JWT signing payloads are built by the SDK, not passed through from untrusted input.
   - **Dependencies**: a new runtime dependency is bundled into every app; check provenance, maintenance and `npm audit`.
   - State explicitly when a check found nothing ("no redirect-URI matching touched by this diff") rather than omitting the section.

7. **Performance issues** — check for:
   - Bundle size: new imports pulled into `@authgear/web` (compare the built bundle sizes on base vs HEAD after `npm run build`), a new runtime dependency, or a polyfill imported where the existing `core-js-pure` import would do.
   - Extra network round-trips on hot paths: `fetch` wrappers that refresh or fetch the OIDC configuration per call instead of using the cached/shared task.
   - Native work on the main/UI thread (Keychain, Keystore, biometric key generation) that blocks the app.
   - Repeated storage reads/writes in a loop where one would do.

## Phase 3: Verification pass (mandatory, do not skip)

Re-derive every reported bug, security issue, and objective quality issue with an independent check — do not just re-read the code and confirm your own reasoning:

- **CI parity (mandatory)**: read `.github/workflows/*` and run what it runs for what the diff touches, and quote the real result (exit code) of each. Run each command separately; never pipe it through `tail`/`grep`, which hides its exit code.
  - `npm run format` rewrites files and exits 0 — follow it with `git diff --exit-code`.
  - Native code: run the CI steps that build that platform (the `npm run` scripts and `Makefile` targets the workflow uses). CI may not build every platform on PRs; build what it skips yourself if you can (for React Native, check for spec-conformance warnings, DEVELOPER.md).
  - `example/*` touched: that example's own typecheck, lint and build scripts.
  - If a command cannot run locally (no simulator, Android SDK, signing credentials), say so explicitly and list it as unverified — do not report it as passing. If a command fails because of the diff, fix it and re-run before reporting the PR as clean.
- **Bridge-mismatch claims**: grep the method name in every side and quote each signature together: `git grep -n '<method>' -- packages`. For a type claim, cite DEVELOPER.md's `number` → `double` rule next to the native declaration.
- **Error-mapping claims**: quote the native reject code and the JS error-wrapping branch (or its absence).
- **Logic, race and URL claims**: reproduce with `node -e` against the built bundle or the real library from `node_modules` (e.g. `require('core-js-pure/features/url')` to test a redirect-URI comparison) and print the actual result. For a race, show the interleaving with two concurrent calls on a stub delegate and print how many refreshes happen.
- **Public API claims**: show the `diff` of the base and HEAD declaration lines, not a reading of the source.
- **Spec claims**: quote the server spec or server code (authgear-server) beside the SDK line.
- **Parity claims**: grep the sibling SDK in the workspace (`../authgear-sdk-ios`, `../authgear-sdk-android`, `../authgear-sdk-flutter`) and cite what it does; do not assume.
- **Runtime-global claims**: cite the import (or its absence) and the file's package; for browser support, name the `.browserslistrc` target that lacks the API.
- **Every `file:line` citation**: re-derive each one against the file on disk after the report is drafted, and quote the line's text beside the number. `grep -n '<exact text>' <file>` is the check; if the text is gone, the finding is stale.
- **Behavior-change claims**: show before and after (`git show <base>:<path>` vs the working file), don't assert the delta.
- **Classification check**: re-read each finding's heading against the classification rule. Look for a consumer-visible wrong result filed as Code quality, and a deliberate redesign filed as a Bug.
- **Scope re-check**: compare the files your findings cite against `git show --stat` per commit so no claim is about upstream churn rather than this PR.

While verifying, spend one pass on any file in the per-commit `--stat` you have not fully read — new bugs are often in the files that got the least attention, and native files on the platform you did not focus on are the usual suspect.

## Output format

- The seven Phase 2 headings, each finding carrying its `<ID> (<severity>) — <name>` label and a `file:line` reference with the cited line's text quoted. Include Behavior changes, Security and Performance even when empty — say none were found.
- A CI-parity block listing each command run and its exit code, plus each command that could not run locally and why.
- For a follow-up verification request: original claim → verification method → outcome (confirmed / refined / retracted), keeping original IDs; then any new findings numbered after the existing ones.
- Close with what blocks merge and what does not, by ID.
- Keep prose tight — this is a report to act on, not an essay.
