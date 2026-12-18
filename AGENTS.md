# AGENTS.md

This repository is the Authgear JavaScript SDKs (`@authgear/web`, `@authgear/react-native`, `@authgear/capacitor`, and the shared `@authgear/core`). Use the repo docs and skills below as the source of truth for agentic work.

## Repository structure

- `packages/`: one directory per npm package. `authgear-core` holds the shared OIDC and token logic; `authgear-web`, `authgear-react-native` and `authgear-capacitor` adapt it to each platform. The React Native and Capacitor packages also contain native iOS and Android code.
- `example/`: an example app for each platform.
- `website/`, `typedoc/`: the API reference site.
- `scripts/`, `fastlane/`, `.github/`: build, release and publish scripts, example-app builds, and CI.

## Where to look

- [README.md](README.md): overview, install, and how to release.
- [DEVELOPER.md](DEVELOPER.md): React Native New Architecture, which sets the minimum React Native version, and how to keep the native modules conformant to the codegen spec.
- [CHANGELOG.md](CHANGELOG.md): written with the `write-changelog` skill.
- `packages/*/README.md` and `example/*/README.md`: each package's npm README, and how to run each example app.
- `package.json` scripts and the `Makefile`: every build, test, docs and example-app command.
- `.github/workflows/*`: what CI runs. It is the source of truth for the checks a change must pass.
- `.tool-versions` and `flake.nix`: the toolchain versions to use.

## Commands

- `npm ci` at the root installs every package. `website/` and each `example/*` have their own `npm ci`.
- `npm run typecheck`, `npm run lint` and `npm run test` are the main checks. Tests are `*.test.ts` files next to the source they test; `npx jest <path>` runs one file or directory, and `npx jest <path> -t '<name>'` runs the tests whose name matches.
- `npm run format` rewrites files and exits 0 even when it changed something, so follow it with `git diff --exit-code`.
- `npm run build` bundles the packages and generates their type declarations; it fails on any API Extractor warning.
- `npm run verify` builds and tests the Capacitor plugin natively; it needs Xcode and an Android SDK.
- The example apps consume the SDK through `file:` dependencies, so run `npm run build` at the root before building one. The `Makefile` has the targets CI uses to build them.
- CI jobs that sign and upload the example apps need secrets; they cannot run locally or from a fork.

## Working rules

- Preserve user changes. Do not revert unrelated edits.
- Keep changes small and targeted.
- Prefer existing local patterns over inventing new ones. The platform packages are deliberately parallel; copy the shape of the sibling implementation.
- Keep comments short. Explain *why*, not *what*, and match the comment density of the surrounding file. Rationale belongs in the commit message, not in a paragraph-long comment.
- Reuse skills for repeatable workflows.
- Run the tests after every change to the SDK or its tests, starting with the narrowest file (`npx jest <path>`).
- If you change code, run the narrowest relevant check first (`npm run typecheck`, `npx jest <path>`), then broaden only if the change crosses package boundaries. A change is done only when every check in `.github/workflows/*` that the change affects passes locally.
- A mistake the developer must fix in the app's code, such as passing a value a method cannot accept or calling a method on the wrong state, rejects or throws `AuthgearError` with a message that says what is wrong and how to fix it. Add an error class only for a condition the app can catch at runtime and handle, such as `CancelError`. An error from the server keeps `ServerError` or `OAuthError`.
- Never silently drop an error. Pick one on purpose:
  - **The call should fail:** rethrow (or reject).
  - **The call should carry on:** do it knowingly, only where failure is expected and harmless (e.g. storage that can throw in private browsing), with a comment saying why. Do not add an empty `catch {}`; do not rely on lint to catch one.
  - **An error is expected:** match that one error and rethrow the rest.
  Await or explicitly handle every promise.
- Never hard-code a literal that an exported enum already defines: `PromptOption.Login`, not `"login"`. Before writing a scope list, use or extend the existing scope helpers in `@authgear/core` instead of copying `["openid", ...]` again. Tests are the exception: expected wire values are written out (see below).

### Unit tests for integration code

Integration code is whatever builds or reads what crosses a boundary: the authorization URL, token and other request bodies sent to the server, responses and redirect URLs read back, bridge messages exchanged with AuthUI, and the payloads passed between JS and native code (the React Native and Capacitor bridges). A mistake there compiles, passes review and only shows when the server or the other side disagrees, so it gets a unit test.

- **When you add or change an option, a parameter or a message, add or update a test that pins the exact wire format.** Set the option and assert the whole query, body or payload the other side receives (`toEqual` on the decoded object), not just that the new key is present, so an extra or dropped key fails too.
- **Read it the way the other side reads it.** Decode with the server's rules (in a query, `+` is a space, then percent-decoding, as in Go's `url.ParseQuery`), and use values with `+`, `&`, `=`, `%`, `#`, spaces and non-ASCII where a value comes from the app or the user.
- **Test what a public call sends over HTTP.** Drive the public API on a real container with a faked `fetch` (`configure({ fetch })`), and assert the URL, method, headers, query and body of each request, and what is decoded from the response. Fake only the transport and what the test environment can't provide (the native module, `window`), through a module mock or an internal seam that leaves the public API unchanged; keep everything between the public call and the transport real. A pure function test can cover a builder's edge cases, but does not replace this test.
- **Build the container through the package's shared test helper.** A test of any public method gets its real container, fake server and request recorder from the package's `createTestAuthgear()`. When a test needs a fake the helper lacks (a native method, a storage item, a response), add it to the helper or to the shared fakes in `@authgear/core`, keeping them free of any one feature; never copy fakes into a test file.
- **Take the expected values from the spec.** Copy parameter names and values from the server spec (`docs/specs/` in authgear-server, or its code where the spec is silent) into the test rather than from the SDK constant or helper under test, so a typo in the SDK fails the test.
- **A known bug stays visible.** If a test exposes a bug you are not fixing in the same change, keep the correct assertion in `it.failing(...)` with a `// Known bug: ...` comment, and mention it in the PR. When the bug is fixed, the test fails and must become a plain `it`.

### SDK rules

- **The public API is a contract.** Anything exported from a package's entry point ships in its type declarations and the API reference. Exported declarations carry a TSDoc `@public` or `@internal` tag; `@internal` items (by convention `_`-prefixed) are stripped from the declarations. Nothing flags an API change for you: a removed/renamed export, a narrowed parameter, or a newly required option is a breaking change (major bump, see `write-changelog`). Adding an enum member, or a member of a union documented as open (a string-literal union written with `AuthflowOpen`, or an object union such as `AuthflowData`), is additive too, although a `switch` that lists every one and relies on `never` needs a new branch to type check. It is breaking only if existing code then behaves differently, such as the SDK returning the new value where it returned another known one. A value an older SDK passed through as an unknown string may arrive as the new member after an upgrade, and the TSDoc of the union says so.
- **Shared logic lives in core.** OIDC/token behaviour goes in `@authgear/core`; the platform containers only adapt it. A feature that applies to every platform must land on all platform containers in the same PR. Types duplicated between React Native and Capacitor must stay identical.
- **JS and native must agree.** A native method change touches every side at once: the JS declaration of the bridge (the React Native codegen spec and its wrapper, or the Capacitor plugin interface), the iOS implementation, and the Android implementation (for React Native, under both the new and the old architecture). Follow DEVELOPER.md: a JS `number` is `double` natively, method labels must match the spec, resolve every spec-conformance warning, and do not use spec types newer than the minimum React Native version. Error codes rejected natively must still be recognised by that package's JS error wrapping.
- **Runtime support.** Bundles target `.browserslistrc` through Babel, and TypeScript targets ES5. Import `URL`/`URLSearchParams` from `core-js-pure` as the existing code does, not from the global. Browser globals (`window`, `localStorage`, `document`) belong only in `@authgear/web`, never in `@authgear/core`, which also runs in React Native.
- **No runtime dependencies.** Published packages bundle everything, and host frameworks are `peerDependencies`. Adding a library grows every app's bundle — justify it and prefer a `devDependency` that gets bundled. New native dependencies (CocoaPods, SPM, Gradle) need a CHANGELOG note.
- **Never log or expose secrets.** Do not log tokens, codes, code verifiers, device secrets, or user info, in JS (`console.*`) or native (`NSLog`, `Log.*`). Tokens on native go to Keychain / EncryptedSharedPreferences through the platform storage; on web, refresh tokens are in `localStorage` only with `sessionType: "refresh_token"` — do not add new places that persist them. Changing storage keys or format signs existing users out on upgrade unless migrated.
- **Keep the example apps building.** CI builds them on every push. Update them when you change an API they call.
- **The example apps do not throw SDK errors.** They are apps, not the SDK. Where their own code must signal a failure or a user cancel (for example around a platform API), they use their own error type, and their error display recognises that type. They still catch and show `AuthgearError`.
- **CHANGELOG in the same PR.** Any consumer-visible change gets a bullet under `## Unreleased` in `CHANGELOG.md` — use the `write-changelog` skill. A new API made of many methods is one bullet with a nested list of its public methods, and a new dependency is listed by name and version only.
- **Cross-SDK parity.** Features such as the WebView bridge, biometrics, DPoP and pre-authenticated URLs also exist in authgear-sdk-ios, authgear-sdk-android and authgear-sdk-flutter, and native code here is often synced with them. Check the sibling's behaviour before diverging. When changing a cross-SDK feature or wire format, match the server's spec (`docs/specs/` in authgear-server) and say in the PR whether the other SDKs need the same change.
- **The spec decides the public names and behaviour.** A feature that has a spec (`docs/specs/` in authgear-server) takes its method and type names, signatures, defaults, errors and behaviour from it. The only adaptation made without asking is the casing of a name and the language's own form of a call (a promise). Any other difference, such as a renamed method, a method on a different type, a changed default or a different error, needs the user's decision first, and the PR says so. Use the name the sibling SDKs use for the same thing.

## Skills

Use repo skills (`.agents/skills/`, also reachable as `.claude/skills/`) instead of one-off instructions:

- `review-pr` — **mandatory before marking any code change complete** (see Verification), also usable on demand for "review this PR/branch".
- `write-changelog` — **use for every consumer-visible change** and when cutting a release.
- `update-deps` — audit and fix vulnerable npm dependencies across every install root.

## Git workflow

- Remotes in this workspace: `authgear` is upstream, `origin` is your fork. Branch off `authgear/master`, push to `origin`, and open the PR against `authgear/authgear-sdk-js:master`.
- PRs are **merged with a merge commit**, not squashed, and the merge commit's subject is the PR title plus ` #N`. So every commit on the branch must stand on its own, and the PR title is written in the same style as a commit subject.
- Commit subjects are imperative, sentence-case, no trailing period, no type prefix, naming the platform when it matters: `Keep the Capacitor WebKitWebViewActivity on rotation`, `Respect the safe area in the React Native example`.
- One platform/concern per commit; a feature across React Native/Capacitor × iOS/Android is a series of commits, one per platform.
- Body: explain why and what is observable, wrapped prose; add `ref DEV-XXXX` when there is a Linear ticket.
- Dependency audits use `chore(deps): ...` / "Update vulnerable dependencies". `chore(deps): bump ...` commits come from Dependabot and are not a model to copy.

## Release

All packages share one version. Follow README.md "Releasing" and `write-changelog`: stamp `## Unreleased` in CHANGELOG.md, run `npm run set-version X.Y.Z`, open a PR ("Release vX.Y.Z"), and after merge tag the merge commit `vX.Y.Z` on upstream. CI publishes to npm from the tag.

## Verification

- Consumer-visible change: `CHANGELOG.md` has a bullet under `## Unreleased` (`write-changelog`).
- TypeScript changes: `npm run typecheck`, `npm run lint`, `npx jest <touched dir>`; then `npm run build` if exports or types changed.
- Integration code changes: a test in the same diff that fails without the change, and for a request, one that drives the public call (see "Unit tests for integration code").
- Native changes: `npm run verify` for Capacitor; for React Native, build the example app. State plainly which platforms you could not build.
- Public API change: update the example apps that call it and the other platform containers.
- Run what `.github/workflows/*` runs for what you touched. If a command cannot run locally (no simulator, SDK or credentials), say so instead of claiming it passed.
- **Before marking any code change complete, run the `review-pr` skill on the diff and resolve every Bugs/Security/Performance/Code quality finding it reports** (or say why a finding is a false positive). `review-pr` also runs the CI-equivalent commands for what the diff touches — a change isn't complete until those pass.
