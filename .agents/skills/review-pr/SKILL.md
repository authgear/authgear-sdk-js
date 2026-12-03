---
name: review-pr
description: Produce a structured code review report for the current branch's PR (purpose, API interface changes, code quality, bugs, behavior changes, security, performance), with a mandatory second verification pass. Use when the user asks "what does this PR do", "review this branch/PR", or asks to confirm/double-check review findings and look for more issues.
argument-hint: "[remote/branch to compare against, defaults to upstream master]"
---

Produce a code review report for the commits on the current branch that are not yet on the upstream `master` branch. This skill has three phases: scoping, an initial report, and a mandatory verification pass that re-derives every finding with an objective check (not re-reading the same code and nodding along).

## Phase 1: Scope the PR correctly

Do NOT assume the local `master` branch is up to date. Establish the true upstream base first:

1. Run `git remote -v` and identify the canonical upstream remote (the one pointing at `authgear/authgear-sdk-js`, conventionally named `authgear`; `origin` is usually the user's fork). Ask the user if ambiguous or absent.
2. `git fetch <upstream-remote> master --quiet`
3. `git merge-base HEAD <upstream-remote>/master` — this is the true base, regardless of what local `master` points at.
4. `git log --oneline <base>..HEAD` to enumerate exactly the commits in scope. Sanity-check the top commits against what the user expects; if they don't match, stop and re-check the remote/branch choice.
5. `git diff --stat <base>..HEAD`, then `git show --stat <commit>` for each commit in step 4 to get the true per-commit file list. Upstream merges Dependabot PRs constantly (`chore(deps): bump ...`); a diff against `<upstream-remote>/master` instead of the merge-base will show that churn as if it were the PR's. Don't let it inflate the scope.

## Phase 2: Write the report

Structure the report under these seven headings. Base every claim on an actual diff read (`git show <commit>`, `git diff <base>..HEAD -- <path>`), not on commit message text alone — commit messages describe intent, not necessarily what the code does.

### Give every finding an ID and a name

Every finding under **Code quality**, **Bugs**, **Behavior changes**, **Security** and **Performance** gets an ID, a severity, and a short name.

Format: `**<ID> (<severity>) — <short name>**`, then the body.

| Heading | ID prefix | Example |
|---|---|---|
| Code quality issues | `Q` | `**Q3 (low) — Comment contradicts the code**` |
| Bugs | `B` | `**B1 (high) — Android rejects with a code _wrapError does not know**` |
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
   - TypeScript public API: new/changed exports from each package's `src/index.ts` (and everything re-exported from `@authgear/core`), method signatures on `WebContainer` / `ReactNativeContainer` / `CapacitorContainer`, option types (`ConfigureOptions`, `AuthenticateOptions`, ...), enums and error classes. No API Extractor report is committed, so diff the generated `packages/*/index.d.ts` yourself: run `npm run build` on the base and on HEAD (e.g. in a `git worktree`) and `diff` the two `index.d.ts` files.
   - Classify each change: additive (minor), or breaking (major): removed/renamed export, narrowed parameter type, new required option, changed return shape, changed thrown error class, raised `peerDependencies` floor (React Native, Capacitor), removed install method. A raised minimum iOS/Android/`compileSdk` version can be minor (`### Changed`) when the raise is common practice, per `write-changelog`.
   - TSDoc release tags: a new export without `@public`/`@internal`, or an `_`-prefixed internal helper tagged `@public`.
   - Native bridge contract: methods added/changed in `packages/authgear-react-native/src/NativeAuthgearReactNative.ts` or the `AuthgearPlugin` interface in `packages/authgear-capacitor/src/plugin.ts` (cross-check under Bugs).
   - CHANGELOG: every consumer-visible change needs a bullet under `## Unreleased` in `CHANGELOG.md`, in this PR, following the `write-changelog` skill (scope prefix, category, `### Breaking` with a migration note for breaking changes, one line per bullet). A missing, misfiled, hard-wrapped or inaccurate entry is a finding under this heading.
   - Cross-SDK parity: if the diff changes a feature shared with `authgear-sdk-ios`, `authgear-sdk-android` or `authgear-sdk-flutter` (WebView bridge, biometrics, DPoP, pre-authenticated URL, authenticate/settings options), note whether the sibling SDKs already behave this way or need a follow-up.

3. **Code quality issues** — look specifically for:
   - Format/lint/type violations (full CI parity is mandatory in Phase 3).
   - Dead or unreachable code introduced by the diff.
   - Regressions in refactors: a check or option that existed on one path and disappeared on the new path the diff introduced.
   - Literals restating an existing enum or helper: `"login"` where `PromptOption.Login` exists, a session-state string where `SessionState` / `SessionStateChangeReason` exists, a hand-written scope array where `getAuthenticateScopes` / `getReauthenticateScopes` / `getSettingsActionScopes` in `packages/authgear-core/src/container.ts` should be used or extended. Check with `git grep -n '"<value>"' -- 'packages/*/src/*.ts'`. File under Bugs if the copy already disagrees with the original.
   - Divergent copies across packages: types duplicated between `packages/authgear-react-native/src/types.ts` and `packages/authgear-capacitor/src/types.ts` (e.g. `BiometricLAPolicy`, `BiometricAccessConstraintIOS`) or between the RN and Capacitor native files (`WebViewBridge.java`, `AGWKWebViewBridge`) that the diff updated in one place only.
   - Logic added to a platform container that belongs in `_BaseContainer` / `_BaseAPIClient` because every platform needs it.
   - Comments that restate the code or run longer than the code they introduce.

   Before filing anything here, ask what an app developer or end user would see. If there is a symptom, it is not code quality.

4. **Bugs** — trace actual runtime behavior. Prioritize:
   - **JS ↔ native bridge mismatch**: for every native method the diff adds or changes, the name, argument order, argument types and resolved value must agree across every side:
     - React Native: `NativeAuthgearReactNative.ts` spec, `nativemodule.ts` wrapper, `ios/AGAuthgearReactNative.mm` `RCT_EXPORT_METHOD` (labels `resolve:`/`reject:` must match the spec; a JS `number` is `double`, see DEVELOPER.md), `android/.../AuthgearReactNativeModuleImpl.java`, and both `android/src/newarch/` and `android/src/oldarch/` `AuthgearReactNativeModule.java`.
     - Capacitor: `AuthgearPlugin` interface in `src/plugin.ts`, `pluginMethods` in `ios/Sources/AuthgearPlugin/AuthgearPlugin.swift`, the `@PluginMethod` in `android/.../AuthgearPlugin.java`, and the key names in the resolved object (`{ jwt }`, `{ value }`, `{ ok }`).
     - Booleans: RN passes some booleans as `"true"`/`"false"` strings because Objective-C reads a `BOOL` from `NSDictionary` as always true (`BooleanString` in `nativemodule.ts`). A new boolean option sent as a real boolean to iOS is a bug.
   - **Error mapping**: every code a native side rejects with must be recognised by `_wrapError` in that package's `src/error.ts` (`CANCEL`, `errSecItemNotFound`, `KeyPermanentlyInvalidatedException`, biometric codes) so the app gets `CancelError` / `BiometricPrivateKeyNotFoundError` etc. A new native error path that falls through to a generic error, or iOS and Android mapping the same situation to different classes, is a bug.
   - **Platform parity**: a feature added to one container/platform but not its siblings when the API is shared (a new `authenticate()` option honoured on web but ignored on React Native; Android implemented, iOS not).
   - **Swallowed errors and unhandled rejections**: every new `catch`, `.catch()` and promise. Each must rethrow, deliberately carry on, or match one expected error and rethrow the rest (see `_exchangeForPreAuthenticatedURLToken` and `_refreshAccessToken` in `packages/authgear-core/src/container.ts`). An empty `catch {}` outside `_SafeStorageDriver` is a finding (ESLint's `no-empty` is off). A promise that is not awaited is caught by `@typescript-eslint/no-floating-promises` only if lint runs on that file.
   - **Async races**: concurrent `refreshAccessTokenIfNeeded()` calls must share `refreshAccessTokenTask`; a new path that calls `_delegate.refreshAccessToken()` or `_refreshAccessToken()` directly bypasses that and can spend a refresh token twice. Also look for state read before an `await` and written after it (session state, `accessToken`, stored code verifier) and native callbacks that can resolve a promise twice or never (dismissed browser, rotated activity).
   - **Session-state transitions**: `_clearSession` / `_persistTokenResponse` / `onSessionStateChange` must fire with the right `SessionStateChangeReason`; `invalid_grant` must still clear the session.
   - **Runtime-only globals**: `window`, `document`, `localStorage`, global `URL`/`URLSearchParams`, `TextEncoder`, or newer-than-ES5 built-ins in `@authgear/core` or React Native code. Core and RN code must import `URL`/`URLSearchParams` from `core-js-pure/features/...`; `window` belongs only in `@authgear/web`. Web code must still run on the `.browserslistrc` targets (IE 11).
   - **Storage keys and migration**: a renamed key in `_KeyMaker` (`packages/authgear-core/src/storage.ts`) or a changed storage format logs every existing user out on upgrade unless migrated.

   For each bug, state the concrete failure scenario (platform, inputs/state → wrong output).

5. **Behavior changes** — what the diff changes about what apps or users get, where it looks deliberate. Include the heading even for pure refactoring; say explicitly that behavior is unchanged. Look for:
   - Changed defaults (`sessionType`, `isSSOEnabled`, `prefersEphemeralWebBrowserSession`, requested scopes, `prompt`).
   - A UI implementation that now behaves differently (`WebKitWebViewUIImplementation`, `DeviceBrowserUIImplementation`: rotation, dismissal, inspectability, navigation bar).
   - New native dependencies or raised minimum versions (iOS deployment target, `compileSdk`, `minSdkVersion`, React Native, Capacitor) that force app changes.
   - Errors that change class or message for an existing failure.

   For each, state before → after in consumer-visible terms and the upgrade consequence. Then stop — a finding here is a question, not a defect claim.

6. **Security issues** — this is an OAuth/OIDC client; check every touched path for:
   - **Token storage**: refresh tokens, device secrets and keys go only to Keychain (`kSecClassGenericPassword` / `kSecClassKey`) and EncryptedSharedPreferences on native, and to `localStorage` on web only with `sessionType: "refresh_token"`. New persistence (plain `SharedPreferences`, `UserDefaults`, `sessionStorage`, cookies set by the SDK, files) of a secret is a finding. Keychain accessibility and biometric access-control flags (`BiometricAccessConstraintIOS`, `BiometricLAPolicy`) must not be weakened.
   - **PKCE / state / nonce**: the code verifier is generated per authorize request (`pkce.ts` in each package) and stored per container name; it must not be reused, logged, or derived from non-cryptographic randomness (use `window.crypto.getRandomValues` / native `randomBytes`). `state` is returned to the app unmodified from `_finishAuthentication`; a change that drops or rewrites it breaks the app's CSRF check.
   - **Redirect URI matching**: the native side completes only on the configured redirect URI (e.g. `withoutQuery.toString().equals(redirectURI.toString())` in Capacitor `WebKitWebViewActivity.java`, `callbackURLScheme` in `AuthgearPluginImpl.swift`). A looser match (prefix, host-only, scheme-only where it was full URI) lets another page deliver a code.
   - **WebView bridge / postMessage origin**: `authgearBridge` must be installed only for allowed origins (`WebViewBridge.install(webView, allowedOrigins)`) and passkey requests refused unless `rpId` is the page's host or a parent domain (`WebViewBridgeMessages.isRpIdAllowed`, the Swift equivalent in `AGWKWebViewBridge.swift`). Check every platform copy, since they are maintained separately. WebView inspectability (`isInspectable` / `iosIsInspectable`) must stay opt-in.
   - **Logging and exposure**: no token, code, code verifier, device secret, ID token, JWK private part or user info in `console.*`, `NSLog`, `Log.*`, error messages, or URLs that end up in logs.
   - **DPoP / biometric keys**: private keys stay non-exportable in the Secure Enclave/Keystore; JWT signing payloads are built by the SDK, not passed through from untrusted input.
   - **Dependencies**: a new runtime dependency is bundled into every app; check provenance, maintenance and `npm audit`.
   - State explicitly when a check found nothing ("no redirect-URI matching touched by this diff") rather than omitting the section.

7. **Performance issues** — check for:
   - Bundle size: new imports pulled into `@authgear/web` (check `ls -l packages/authgear-web/dist/*.js` on base vs HEAD after `npm run build`), a new runtime dependency, or a polyfill imported where the existing `core-js-pure` feature import would do.
   - Extra network round-trips on hot paths: `fetch` wrappers that refresh or fetch OIDC configuration per call instead of using the cached/shared task; repeated `_fetchOIDCConfiguration` calls.
   - Native work on the main/UI thread (Keychain, Keystore, biometric key generation) that blocks the app.
   - Repeated storage reads/writes in a loop where one would do.

## Phase 3: Verification pass (mandatory, do not skip)

Re-derive every reported bug, security issue, and objective quality issue with an independent check — do not just re-read the code and confirm your own reasoning:

- **CI parity (mandatory)**: run what `.github/workflows/ci.yaml` runs for what the diff touches, and quote the real result (exit code) of each. Run each command separately; never pipe it through `tail`/`grep`, which hides its exit code.
  - Any `packages/*/src` change: `npm run check-tidy`, `npm run format` (it rewrites files and exits 0 — follow with `git diff --exit-code`), `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build`, `make docs`.
  - Capacitor native (`packages/authgear-capacitor/ios|android`): `npm run verify` (needs Xcode and `ANDROID_HOME`), and if the example is affected `make sdk-build capacitor-npm-ci capacitor-build-js` then `make capacitor-build-ios-simulator` / `make capacitor-build-unsigned-aab`.
  - React Native native (`packages/authgear-react-native/ios|android`): `make sdk-build react-native-npm-ci react-native-build-unsigned-aab` for Android. CI does not build RN iOS on PRs; build `example/reactnative` in Xcode if you can and check for spec-conformance warnings (DEVELOPER.md).
  - `example/*` touched: that example's `npm run typecheck` / `npm run build` / `npm run lint`.
  - Dependency changes: `npm audit --audit-level=critical` at the root and in `website/`.
  - If a command cannot run locally (no simulator, Android SDK, signing credentials), say so explicitly and list it as unverified — do not report it as passing. If a command fails because of the diff, fix it and re-run before reporting the PR as clean.
- **Bridge-mismatch claims**: grep the method name in every side and quote each signature together: `git grep -n '<method>' -- packages/authgear-react-native packages/authgear-capacitor`. For a type claim, cite DEVELOPER.md's `number` → `double` rule next to the native declaration.
- **Error-mapping claims**: quote the native `reject(...)` / `call.reject(...)` code and the `_wrapError` branch (or its absence) in `src/error.ts`.
- **Logic, race and URL claims**: reproduce with `node -e` against the built bundle or the real library from `node_modules` (e.g. `require('./packages/authgear-web/dist/authgear-web.cjs.js')`, or `require('core-js-pure/features/url')` to test a redirect-URI comparison) and print the actual result. For a race, show the interleaving with two concurrent calls on a stub delegate and print how many refreshes happen.
- **Public API claims**: show the `diff` of the base and HEAD `packages/*/index.d.ts` lines, not a reading of the source.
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
