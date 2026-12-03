# AGENTS.md

This repository is the Authgear JavaScript SDKs (`@authgear/web`, `@authgear/react-native`, `@authgear/capacitor`, and the shared `@authgear/core`). Use the repo docs and skills below as the source of truth for agentic work.

## Repository layout

```
authgear-sdk-js/
├── packages/                       # npm workspaces (root package.json)
│   ├── authgear-core/              # @authgear/core (private, never published): OIDC client,
│   │   └── src/                      _BaseContainer, errors, types, storage, DPoP. Bundled
│   │                                 into each published package.
│   ├── authgear-web/src/           # @authgear/web: WebContainer, localStorage storage, PKCE via window.crypto
│   ├── authgear-react-native/      # @authgear/react-native
│   │   ├── src/                    # ReactNativeContainer; NativeAuthgearReactNative.ts is the codegen spec
│   │   ├── ios/                    # Objective-C native module (AGAuthgearReactNative.mm, WebView bridge)
│   │   ├── android/src/main/java/  # Java native module (AuthgearReactNativeModuleImpl, WebViewBridge)
│   │   ├── android/src/{newarch,oldarch}/  # TurboModule / legacy module wrappers
│   │   └── scripts/check_tidy.sh   # Fails if `git status` is dirty (run in CI)
│   └── authgear-capacitor/         # @authgear/capacitor
│       ├── src/                    # CapacitorContainer; plugin.ts is the JS side of the bridge
│       ├── ios/Sources/AuthgearPlugin/   # Swift plugin (AuthgearPlugin.swift, AuthgearPluginImpl.swift)
│       └── android/src/{main,test}/java/ # Java plugin + unit tests (Gradle)
├── example/
│   ├── reactweb/                   # Vite + React demo of @authgear/web (Docker image built in CI)
│   ├── reactnative/                # React Native demo app
│   └── capacitor/                  # Ionic Capacitor demo app
├── scripts/                        # dts.js (API Extractor rollup), set-version.js, npm-publish.sh, docs scripts
├── typedoc/                        # typedoc config + landing pages for the API reference
├── website/                        # Docusaurus site for https://authgear.github.io/authgear-sdk-js/ (docs/ is generated)
├── fastlane/Fastfile               # Example-app iOS/Android builds and store uploads
├── rollup.config.mjs, babel.config.js, .browserslistrc, tsconfig.json, .eslintrc, jest.config.js
└── Makefile                        # docs, example-app builds, ruby-audit
```

**Key mappings:**

| What you want to change | Where to look |
|---|---|
| OIDC / token logic shared by all platforms (authorize URL, code exchange, refresh, scopes, userinfo) | `packages/authgear-core/src/container.ts`, `client.ts` |
| Public types, enums, error classes | `packages/authgear-core/src/types.ts`, `error.ts` (platform-specific ones in each package's `types.ts` / `error.ts`) |
| Web-only behaviour (`sessionType`, redirects, cookie sessions) | `packages/authgear-web/src/container.ts` |
| React Native JS API | `packages/authgear-react-native/src/index.ts`; native calls go through `nativemodule.ts` |
| React Native native code | iOS: `packages/authgear-react-native/ios/`; Android: `packages/authgear-react-native/android/src/` |
| Capacitor JS API | `packages/authgear-capacitor/src/index.ts`; native calls go through `plugin.ts` |
| Capacitor native code | iOS: `packages/authgear-capacitor/ios/Sources/AuthgearPlugin/`; Android: `packages/authgear-capacitor/android/src/main/java/com/authgear/capacitor/` |
| AuthUI-in-WebView bridge (`authgearBridge`, passkeys) | `WebViewBridge.java` / `AGWKWebViewBridge.*` in both RN and Capacitor native dirs |
| Bundles / published `.d.ts` | `rollup.config.mjs`, `scripts/dts.js`, `api-extractor.json` |
| API reference site | `typedoc/`, `website/`, `make docs` |

## Documentation map

| Doc | Contents |
|---|---|
| [README.md](README.md) | Overview, clone/install, **Releasing** steps |
| [DEVELOPER.md](DEVELOPER.md) | React Native New Architecture: codegen version (0.80.2 = minimum RN), keeping `AGAuthgearReactNative.mm` and the Android module conformant to the generated spec |
| [CHANGELOG.md](CHANGELOG.md) | Hand-maintained changelog for all packages — see the `write-changelog` skill |
| `packages/*/README.md` | Per-package npm README (web, react-native, capacitor) |
| `example/*/README.md` | How to run each example app and the redirect URIs it needs |
| https://authgear.github.io/authgear-sdk-js/ | Generated API reference (`make docs`) |

## Common commands

Toolchain: `.tool-versions` (asdf) pins Node and Ruby; `flake.nix` offers a Nix dev shell. Ruby/Bundler is only needed for CocoaPods and fastlane.

| Command | What it does |
|---|---|
| `npm ci` | Install root workspace deps (all four packages). `website/` and each `example/*` have their own `npm ci`. |
| `npm run typecheck` | `tsc --noEmit` over `packages/**` |
| `npm run lint` | ESLint on `packages/*/src` |
| `npm run format` | Prettier **writes** `packages/*/src`; it does not fail on unformatted files, so check `git diff` afterwards |
| `npm run test` | Jest (`*.test.ts` in `packages/`) |
| `npm run build` | Clean, Rollup bundles to `packages/*/dist/`, then `npm run dts` (tsc declarations + API Extractor rollup into `packages/*/index.d.ts`) |
| `npm run verify` | Native build/test of the Capacitor plugin: `xcodebuild` (iOS) and `./gradlew clean build test` (Android). Needs Xcode and an Android SDK |
| `npm run check-tidy` | Fails if the working tree is dirty (e.g. a lockfile drifted after `npm ci`) |
| `make docs` | Build declarations, typedoc markdown, and the Docusaurus site |
| `npm run set-version X.Y.Z` | Release only: bump every package, `VERSION` in `authgear-core/src/index.ts`, and example lockfiles/Pods |

Example apps link the SDK through `file:` deps, so run `npm run build` at the root first, then: `example/reactweb`: `npm start`; `example/reactnative`: `npm start` + `npm run ios`/`npm run android`; `example/capacitor`: `npm run build && npx cap sync`, then `npm run run-ios`/`npm run run-android`. CI-equivalent native builds: `make react-native-build-unsigned-aab`, `make capacitor-build-ios-simulator`, `make capacitor-build-unsigned-aab` (after `make sdk-build` and the matching `*-npm-ci`).

## Working rules

- Preserve user changes. Do not revert unrelated edits.
- Keep changes small and targeted.
- Prefer existing local patterns over inventing new ones. The platform packages are deliberately parallel; copy the shape of the sibling implementation.
- Keep comments short. Explain *why*, not *what*, and match the comment density of the surrounding file. Rationale belongs in the commit message, not in a paragraph-long comment.
- Reuse skills for repeatable workflows.
- If you change code, run the narrowest relevant check first (`npm run typecheck`, `npx jest <path>`), then broaden only if the change crosses package boundaries.
- Never silently drop an error. Pick one on purpose:
  - **The call should fail:** rethrow (or reject).
  - **The call should carry on:** do it knowingly, as `_SafeStorageDriver` in `packages/authgear-core/src/storage.ts` does for storage that can throw (e.g. private browsing); do not add new empty `catch {}` elsewhere. ESLint's `no-empty` is off, so lint will not catch it.
  - **An error is expected:** match that one error and rethrow the rest, as `_exchangeForPreAuthenticatedURLToken` in `packages/authgear-core/src/container.ts` maps only `OAuthError` `insufficient_scope`.
  `@typescript-eslint/no-floating-promises` is on: await or explicitly handle every promise.
- Never hard-code a literal that an exported enum already defines: `PromptOption.Login`, not `"login"`; `SessionStateChangeReason.Invalid`, not `"invalid"` (enums in `packages/authgear-core/src/types.ts`). Before writing a scope list, use or extend the helpers in `_BaseContainer` (`getAuthenticateScopes`, `getReauthenticateScopes`, `getSettingsActionScopes`) instead of copying `["openid", ...]` again.

### SDK-specific rules

- **The public API is a contract.** Anything exported from a package's `src/index.ts` ships in `packages/*/index.d.ts` and the API reference. Exported declarations carry a TSDoc `@public` or `@internal` tag; `@internal` items (by convention `_`-prefixed) are stripped by `stripInternal`. There are no committed API Extractor reports (`apiReport.enabled: false`), so nothing flags an API change for you: a removed/renamed export, a narrowed parameter, or a newly required option is a breaking change (major bump, see `write-changelog`). `scripts/dts.js` fails the build on any API Extractor warning.
- **Shared logic lives in core.** OIDC/token behaviour goes in `@authgear/core` (`_BaseContainer`, `_BaseAPIClient`); platform containers (`WebContainer`, `ReactNativeContainer`, `CapacitorContainer`) only adapt it. A feature that applies to every platform must land on all three containers in the same PR, as the `resource`/`scopes` options did in v7.1.0. RN and Capacitor duplicate types such as `BiometricLAPolicy`; keep both copies identical.
- **JS and native must agree.** A native method change touches every side at once:
  - React Native: `NativeAuthgearReactNative.ts` (codegen spec), `nativemodule.ts`, `ios/AGAuthgearReactNative.mm` (`RCT_EXPORT_METHOD`), `android/.../AuthgearReactNativeModuleImpl.java` and both `newarch/` and `oldarch/` `AuthgearReactNativeModule.java`. Follow DEVELOPER.md: a JS `number` is `double` natively; method labels must match the spec; resolve every spec-conformance warning.
  - Capacitor: `AuthgearPlugin` interface in `src/plugin.ts`, `pluginMethods` in `ios/Sources/AuthgearPlugin/AuthgearPlugin.swift`, and the `@PluginMethod` in `android/.../AuthgearPlugin.java`.
  - Error codes rejected natively must still be recognised by `_wrapError` in that package's `src/error.ts`.
  - Do not use spec types newer than RN 0.80 in `NativeAuthgearReactNative.ts` (DEVELOPER.md).
- **Runtime support.** Bundles target `.browserslistrc` (includes IE 11) through Babel; `tsconfig.json` targets ES5. Import `URL`/`URLSearchParams` from `core-js-pure/features/...` as the existing code does, not from the global. Browser globals (`window`, `localStorage`, `document`) belong only in `@authgear/web`, never in `@authgear/core`, which also runs in React Native.
- **No runtime dependencies.** Published packages bundle everything; `rollup.config.mjs` refuses `dependencies` in `@authgear/react-native`, and host frameworks are `peerDependencies`. Adding a library grows every app's bundle — justify it and prefer a `devDependency` that gets bundled, as `core-js-pure` is. New native dependencies (CocoaPods, SPM, Gradle) need a CHANGELOG note, as `androidx.credentials` got.
- **Never log or expose secrets.** Do not log tokens, codes, code verifiers, device secrets, or user info, in JS (`console.*`) or native (`NSLog`, `Log.*`). Tokens on native go to Keychain / EncryptedSharedPreferences through the platform storage; on web, refresh tokens are in `localStorage` only with `sessionType: "refresh_token"` — do not add new places that persist them.
- **Keep the example apps building.** They consume the SDK via `file:` deps and CI builds the RN Android and Capacitor iOS/Android apps on every push. Update them when you change an API they call.
- **CHANGELOG in the same PR.** Any consumer-visible change gets a bullet under `## Unreleased` in `CHANGELOG.md` — use the `write-changelog` skill. History shows this as a separate commit inside the PR (e.g. "Add the WebView bridge to the changelog").
- **Cross-SDK parity.** Features like the WebView bridge, biometrics, DPoP, and pre-authenticated URLs also exist in `authgear-sdk-ios`, `authgear-sdk-android` and `authgear-sdk-flutter`. Native code here is often synced with them ("Sync the Capacitor iOS bridge with the iOS SDK"); check the sibling's behaviour before diverging.

## Automated checks

CI is `.github/workflows/ci.yaml`. A change is done only when these pass locally (the `test` job, in order):

```bash
npm ci
npm run check-tidy
npm run format        # then confirm git diff is empty
npm run lint
npm run typecheck
npm run test
npm run verify        # Capacitor native; needs Xcode + Android SDK
npm run build
make docs
```

The `test` job also runs `make ruby-audit` and `npm audit --audit-level=critical` (root and `website/`). Separate jobs build the example apps: `test_react_native_android`, `test_capacitor_ios`, `test_capacitor_android` (Makefile targets above). React Native iOS is not built on PRs (WeChat SDK blocks simulator builds); it runs only on pushes to upstream with signing secrets. If a command cannot run locally (no simulator, SDK or credentials), say so instead of claiming it passed.

## Skills

Use repo skills (`.agents/skills/`, also reachable as `.claude/skills/`) instead of one-off instructions:

- `review-pr` — **mandatory before marking any code change complete** (see Verification), also usable on demand for "review this PR/branch"
- `write-changelog` — **use for every consumer-visible change** and when cutting a release
- `update-deps` — audit and fix vulnerable npm dependencies across every install root

## Git workflow

### Branching and PRs

- Remotes: `authgear` is upstream (`authgear/authgear-sdk-js`), `origin` is your personal fork.
- Branch off `authgear/master`. Push to `origin` and open the PR from `<you>:<branch>` against `authgear/authgear-sdk-js:master`.
- PRs are merged with a **merge commit** (not squash): the branch commits stay in history and GitHub writes the merge subject as the PR title plus `#N` (`Ask for a passkey when AuthUI loads in WebKitWebViewUIImplementation #556`). So every commit on the branch must stand on its own.

### Commit messages

- Imperative, sentence-case subject, no trailing period, no type prefix, naming the platform when it matters: `Refuse a passkey request whose rpId does not match the page on React Native iOS`, `Keep the Capacitor WebKitWebViewActivity on rotation`, `Respect the safe area in the React Native example`.
- One platform/concern per commit; a feature across RN/Capacitor × iOS/Android is a series of commits, one per platform.
- Body: explain why and what is observable, wrapped prose; add `ref DEV-XXXX` when there is a Linear ticket.
- Dependency audits use `chore(deps): ...` / "Update vulnerable dependencies". `chore(deps): bump ...` commits come from Dependabot and are not a model to copy.

## Releasing

Per README.md "Releasing" and the `write-changelog` skill: stamp `## Unreleased` in CHANGELOG.md, run `npm run set-version X.Y.Z`, open a PR ("Release vX.Y.Z"), and after merge tag the merge commit `vX.Y.Z` on upstream. The CI `publish` job publishes web, react-native and capacitor to npm (tag `latest` for `vX.Y.Z`, `prerelease` for any other tag name). All packages share one version.

## Verification

- Consumer-visible change: `CHANGELOG.md` has a bullet under `## Unreleased` (`write-changelog`).
- TypeScript changes: `npm run typecheck`, `npm run lint`, `npx jest <touched dir>`; then `npm run build` if exports or types changed (the `dts` step catches API Extractor problems).
- Native changes: `npm run verify` for Capacitor; for React Native, build the example app (`make react-native-build-unsigned-aab`, or Xcode for iOS). State plainly which platforms you could not build.
- Public API change: update the example apps that call it and the other platform containers.
- **Before marking any code change complete, run the `review-pr` skill on the diff and resolve every Bugs/Security/Performance/Code quality finding it reports** (or say why a finding is a false positive). `review-pr` also runs the CI-equivalent commands for what the diff touches — a change isn't complete until those pass.
