# Changelog

## Unreleased

### Added

- **web, react-native, capacitor:** `authgear.authflow` runs an Authentication Flow with your own UI instead of AuthUI. It needs a server that supports `POST /oauth2/par` and a first-party client. On web it also needs `sessionType: "refresh_token"` and CORS to allow your origin: list it in the project's `http.allowed_origins`, or use it in a redirect URI of one of the project's clients.
  - `login()`, `signup()`, `signupLogin()`, `reauth()`, `promote()` (not on capacitor), `accountRecovery()` and `accountRecoveryWithLink()` start a flow
  - `AuthflowState.input()`, `batchInput()`, `refresh()` and `serialize()`, and `Authflow.restore()`
  - `AuthflowLoginLinkState.waitForLoginLinkApproval()` waits for the user to open a login link, cancellable with an `AbortSignal`; `inspectLoginLink()` and `approveLoginLink()` handle a link opened in the app
  - `finishLogin()`, `finishSignup()`, `finishSignupLogin()`, `finishPromote()` and `finishReauth()` exchange the code of an `AuthflowFinishedState` for a session

### Fixed

- **react-native, capacitor:** `open()` and `openURL()` asked the server for an authorization code, which replaced the code verifier of a login started earlier. They now ask for no code, as on web and in the native SDKs.

<a name="v7.3.0"></a>
## [v7.3.0](https://github.com/authgear/authgear-sdk-js/compare/v7.2.0...v7.3.0) (2026-12-22)

### Added

- **react-native, capacitor:** `bridgeAllowedOrigins` in `WebKitWebViewUIImplementationOptions`: URLs whose origins may use the bridge besides the endpoint's, such as a Custom UI's URL. A URL is ignored unless its scheme is `https`, or it is `http` with the host `localhost`. A listed page can show the passkey sheet in the app, so list only origins you control.
- **capacitor:** Supports Capacitor 8, with CocoaPods and Swift Package Manager. Capacitor 6 and 7 are still supported.
- **react-native:** Swift Package Manager support. Apps on React Native 0.87 or later that use Swift Package Manager, the default for new apps since 0.89, can now add the SDK; before, `npx react-native spm` failed because the SDK had no `Package.swift`. Apps that use CocoaPods are not affected.

### Changed

- **react-native:** The default Android `minSdkVersion` of the library is now 23, up from 16, because `androidx.credentials:credentials` 1.5.0 requires 21 or higher. Apps that set `minSdkVersion` themselves are not affected.

### Fixed

- Settings actions without a login ID (change password, delete account, add email, phone or username) no longer send `q_login_id=undefined` to the server.
- **react-native, capacitor:** On Android, the WebView bridge no longer drops its reply when the page's URL has a character such as `|` in its path, query or fragment. Before, the page waited for the reply forever.
- **react-native, capacitor:** On Android, when a navigation cancels a pending passkey request, the bridge replies with the error `cancelled`, as on iOS. Before, it did not reply.
- **capacitor:** On Android 16 and later, in apps that target SDK 36, the back gesture in `WebKitWebViewUIImplementation` goes back one page instead of cancelling authentication.
- **react-native:** On iOS, the page in `WebKitWebViewUIImplementation` no longer extends under the navigation bar, where its sticky or fixed header could sit behind the back and close buttons.

<a name="v7.2.0"></a>
## [v7.2.0](https://github.com/authgear/authgear-sdk-js/compare/v7.1.0...v7.2.0) (2026-12-03)

### Added

- **react-native, capacitor:** `WebKitWebViewUIImplementation` lets AuthUI offer a passkey that is already on this device as soon as the login page loads, on iOS 16+ and where the Android WebView supports web message listeners. As in a browser, the request is refused unless its `rpId` is the page's host or a parent domain of it, compared without case. Adds the Android dependencies `androidx.credentials:credentials` and `androidx.credentials:credentials-play-services-auth` 1.5.0.

### Changed

- **react-native, capacitor:** Android apps must compile with `compileSdk` 35 or higher, because `androidx.credentials:credentials` and `androidx.credentials:credentials-play-services-auth` 1.5.0 require it.
- **react-native, capacitor:** On Android, the activity of `WebKitWebViewUIImplementation` handles rotation and window resizing itself instead of being recreated, so the page is no longer reloaded.

<a name="v7.1.0"></a>
## [v7.1.0](https://github.com/authgear/authgear-sdk-js/compare/v7.0.0...v7.1.0) (2026-11-11)

### Added

- `authenticate()` accepts an optional `resource` (RFC 8707 resource indicator). Access tokens of the resulting session, including refreshed ones, have `aud` set to that resource URI. On web it has no effect with `sessionType: "cookie"`.
- `authenticate()` accepts optional `scopes` to request the scopes of the API resource given in `resource`. They are merged with the scopes required by the SDK, so the scopes required by the SDK are always requested.
- `configure()` accepts optional `resource` and `scopes` as defaults for the calls below. A value given to a call replaces the default; the scopes required by the SDK are still always merged in. On web, the defaults are ignored with `sessionType: "cookie"`.
- **web:** `startPromoteAnonymousUser()` accepts optional `resource` and `scopes`. `authenticateAnonymously()` accepts an optional options object with `resource` and `scopes`.
- **react-native:** `promoteAnonymousUser()` accepts optional `resource` and `scopes`. `authenticateAnonymously()` accepts an optional options object with `resource` and `scopes`.
- **react-native, capacitor:** `authenticateBiometric()` accepts optional `resource` and `scopes`.
- **react-native, capacitor:** `makePreAuthenticatedURL()` accepts an optional `resource`, which defaults to `configure()`'s `resource`.

<a name="v7.0.0"></a>
## [v7.0.0](https://github.com/authgear/authgear-sdk-js/compare/v6.0.0...v7.0.0) (2026-09-03)

### Breaking

- **capacitor:** Capacitor 5 is no longer supported; `@capacitor/core` `peerDependencies` is now `^6.0.0 || ^7.0.0`. iOS plugin registration moved from the Objective-C `CAP_PLUGIN` macro to Swift (`CAPBridgedPlugin`), which requires Capacitor 6+. Upgrade your app to Capacitor 6 or 7 before upgrading.

### Added

- **capacitor:** The iOS plugin can now be consumed via Swift Package Manager. Apps using Capacitor's SPM integration pick it up automatically via `npx cap sync`; CocoaPods continues to work unchanged.

<a name="v6.0.0"></a>
## [v6.0.0](https://github.com/authgear/authgear-sdk-js/compare/v5.1.0...v6.0.0) (2026-07-23)

### Breaking

- **react-native:** No longer ships pre-generated native code. Native bindings are now generated by your app's own React Native build via standard autolinking/codegen. No JS API changes. If your app's native build bypasses autolinking, verify a clean build still generates `AuthgearReactNativeSpec` before upgrading.

<a name="v2.11.0"></a>
## [v2.11.0](https://github.com/authgear/authgear-sdk-js/compare/v2.11.0-rc.0...v2.11.0) (2024-07-23)


<a name="v2.11.0-rc.0"></a>
## [v2.11.0-rc.0](https://github.com/authgear/authgear-sdk-js/compare/v2.10.0...v2.11.0-rc.0) (2024-07-11)


<a name="v2.10.0"></a>
## [v2.10.0](https://github.com/authgear/authgear-sdk-js/compare/v2.9.0...v2.10.0) (2024-06-28)


<a name="v2.9.0"></a>
## [v2.9.0](https://github.com/authgear/authgear-sdk-js/compare/v2.8.1...v2.9.0) (2024-04-22)


<a name="v2.8.1"></a>
## [v2.8.1](https://github.com/authgear/authgear-sdk-js/compare/v2.8.0...v2.8.1) (2024-04-16)


<a name="v2.8.0"></a>
## [v2.8.0](https://github.com/authgear/authgear-sdk-js/compare/v2.7.0...v2.8.0) (2024-04-03)


<a name="v2.7.0"></a>
## [v2.7.0](https://github.com/authgear/authgear-sdk-js/compare/v2.6.0...v2.7.0) (2024-03-08)


<a name="v2.6.0"></a>
## [v2.6.0](https://github.com/authgear/authgear-sdk-js/compare/v2.5.1...v2.6.0) (2024-03-05)


<a name="v2.5.1"></a>
## [v2.5.1](https://github.com/authgear/authgear-sdk-js/compare/v2.5.0...v2.5.1) (2024-02-08)


<a name="v2.5.0"></a>
## [v2.5.0](https://github.com/authgear/authgear-sdk-js/compare/v2.4.1...v2.5.0) (2024-02-07)


<a name="v2.4.1"></a>
## [v2.4.1](https://github.com/authgear/authgear-sdk-js/compare/v2.4.0...v2.4.1) (2024-01-24)


<a name="v2.4.0"></a>
## [v2.4.0](https://github.com/authgear/authgear-sdk-js/compare/v2.3.2...v2.4.0) (2024-01-18)


<a name="v2.3.2"></a>
## [v2.3.2](https://github.com/authgear/authgear-sdk-js/compare/v2.3.1...v2.3.2) (2024-01-09)


<a name="v2.3.1"></a>
## [v2.3.1](https://github.com/authgear/authgear-sdk-js/compare/v2.3.0...v2.3.1) (2024-01-09)


<a name="v2.3.0"></a>
## [v2.3.0](https://github.com/authgear/authgear-sdk-js/compare/v2.2.0...v2.3.0) (2024-01-09)


<a name="v2.2.0"></a>
## [v2.2.0](https://github.com/authgear/authgear-sdk-js/compare/v2.1.0...v2.2.0) (2023-06-30)


<a name="v2.1.0"></a>
## [v2.1.0](https://github.com/authgear/authgear-sdk-js/compare/latte-178-r...v2.1.0) (2023-03-29)


<a name="latte-178-r"></a>
## [latte-178-r](https://github.com/authgear/authgear-sdk-js/compare/v2.0.0...latte-178-r) (2023-03-16)


<a name="v2.0.0"></a>
## [v2.0.0](https://github.com/authgear/authgear-sdk-js/compare/v1.0.1...v2.0.0) (2023-01-10)


<a name="v1.0.1"></a>
## [v1.0.1](https://github.com/authgear/authgear-sdk-js/compare/v1.0.0...v1.0.1) (2022-08-09)


<a name="v1.0.0"></a>
## [v1.0.0](https://github.com/authgear/authgear-sdk-js/compare/v0.22.0...v1.0.0) (2022-07-25)


<a name="v0.22.0"></a>
## [v0.22.0](https://github.com/authgear/authgear-sdk-js/compare/v0.21.0...v0.22.0) (2022-06-21)


<a name="v0.21.0"></a>
## [v0.21.0](https://github.com/authgear/authgear-sdk-js/compare/v0.20.0...v0.21.0) (2022-05-27)


<a name="v0.20.0"></a>
## [v0.20.0](https://github.com/authgear/authgear-sdk-js/compare/v0.19.0...v0.20.0) (2022-05-27)


<a name="v0.19.0"></a>
## [v0.19.0](https://github.com/authgear/authgear-sdk-js/compare/v0.0.0...v0.19.0) (2022-05-11)


<a name="v0.0.0"></a>
## [v0.0.0](https://github.com/authgear/authgear-sdk-js/compare/v1.8.0-fixed-credentials...v0.0.0) (2022-03-01)


<a name="v1.8.0-fixed-credentials"></a>
## [v1.8.0-fixed-credentials](https://github.com/authgear/authgear-sdk-js/compare/v0.18.0...v1.8.0-fixed-credentials) (2022-02-24)


<a name="v0.18.0"></a>
## [v0.18.0](https://github.com/authgear/authgear-sdk-js/compare/v0.17.1...v0.18.0) (2022-02-21)


<a name="v0.17.1"></a>
## [v0.17.1](https://github.com/authgear/authgear-sdk-js/compare/v0.17.0...v0.17.1) (2021-11-30)


<a name="v0.17.0"></a>
## [v0.17.0](https://github.com/authgear/authgear-sdk-js/compare/v0.16.0...v0.17.0) (2021-11-30)


<a name="v0.16.0"></a>
## [v0.16.0](https://github.com/authgear/authgear-sdk-js/compare/v0.15.0...v0.16.0) (2021-11-30)


<a name="v0.15.0"></a>
## [v0.15.0](https://github.com/authgear/authgear-sdk-js/compare/v0.14.0...v0.15.0) (2021-11-30)


<a name="v0.14.0"></a>
## [v0.14.0](https://github.com/authgear/authgear-sdk-js/compare/v0.13.0...v0.14.0) (2021-09-08)

### Reverts

* Avoid unnecessary export *


<a name="v0.13.0"></a>
## [v0.13.0](https://github.com/authgear/authgear-sdk-js/compare/v0.12.2...v0.13.0) (2021-07-13)


<a name="v0.12.2"></a>
## [v0.12.2](https://github.com/authgear/authgear-sdk-js/compare/v0.12.1...v0.12.2) (2021-05-28)


<a name="v0.12.1"></a>
## [v0.12.1](https://github.com/authgear/authgear-sdk-js/compare/v0.12.0...v0.12.1) (2021-05-21)


<a name="v0.12.0"></a>
## [v0.12.0](https://github.com/authgear/authgear-sdk-js/compare/v0.11.0...v0.12.0) (2021-05-21)


<a name="v0.11.0"></a>
## [v0.11.0](https://github.com/authgear/authgear-sdk-js/compare/v0.10.0...v0.11.0) (2021-05-14)


<a name="v0.10.0"></a>
## [v0.10.0](https://github.com/authgear/authgear-sdk-js/compare/v0.9.0...v0.10.0) (2021-05-06)


<a name="v0.9.0"></a>
## [v0.9.0](https://github.com/authgear/authgear-sdk-js/compare/v0.8.0...v0.9.0) (2021-04-29)


<a name="v0.8.0"></a>
## [v0.8.0](https://github.com/authgear/authgear-sdk-js/compare/v0.7.0...v0.8.0) (2021-04-09)


<a name="v0.7.0"></a>
## [v0.7.0](https://github.com/authgear/authgear-sdk-js/compare/v0.6.2...v0.7.0) (2021-03-31)


<a name="v0.6.2"></a>
## [v0.6.2](https://github.com/authgear/authgear-sdk-js/compare/v0.6.1...v0.6.2) (2021-02-08)


<a name="v0.6.1"></a>
## [v0.6.1](https://github.com/authgear/authgear-sdk-js/compare/v0.6.0...v0.6.1) (2021-02-05)


<a name="v0.6.0"></a>
## [v0.6.0](https://github.com/authgear/authgear-sdk-js/compare/v0.5.0...v0.6.0) (2021-02-02)


<a name="v0.5.0"></a>
## [v0.5.0](https://github.com/authgear/authgear-sdk-js/compare/v0.4.0...v0.5.0) (2020-12-24)


<a name="v0.4.0"></a>
## [v0.4.0](https://github.com/authgear/authgear-sdk-js/compare/v0.3.0...v0.4.0) (2020-12-18)


<a name="v0.3.0"></a>
## [v0.3.0](https://github.com/authgear/authgear-sdk-js/compare/v0.2.0...v0.3.0) (2020-12-04)


<a name="v0.2.0"></a>
## [v0.2.0](https://github.com/authgear/authgear-sdk-js/compare/v0.1.0...v0.2.0) (2020-11-17)


<a name="v0.1.0"></a>
## v0.1.0 (2020-07-06)

### Features

* Rename name references

