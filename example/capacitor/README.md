# Ionic Capacitor Example App

Example app of ionic app using capacitor.

## Project config

Add these redirect URIs to the client application in the portal:

```
http://localhost:8100/reauth-redirect
http://localhost:8100/oauth-redirect
com.authgear.exampleapp.capacitor://host/path
https://localhost
capacitor://localhost
```

`https://localhost` (Android) and `capacitor://localhost` (iOS) are the
origins of the app's WebView. Authgear derives the allowed CORS origins from
the redirect URIs, so without them the token exchange fails with
"Failed to fetch".

The "Pre Authenticated URL" button also needs the client to allow it. In the
portal, open Advanced > Edit Config and set
`x_pre_authenticated_url_enabled: true` on the client.

## Run the app

Before running the app, build the latest sdk at project root.

```sh
npm i
npm run build
```

Then, in this directory, run the example app.

```sh
cd example/capacitor
npm i
# Build the example app
npm run build
# Run it in ios device
npm run run-ios
# OR, run it in android device
npm run run-android
```

## Authenticate Natively

On iOS and Android, the "Authenticate Natively" button opens a list of flows that run in the app's own UI with `authgear.authflow`, without AuthUI. Each flow is in `src/pages/nativeauth/`, with the `authgear.yaml` config it needs in a comment at the top of its file; `NativeAuthPage.tsx` has the project config that every flow needs. There is no promote flow, because `@authgear/capacitor` has no anonymous users.
