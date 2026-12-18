# Authgear React Web Demo App

This app demonstrates the functions of the `@authgear/web` SDK.

## Set up an Authgear application

In the Authgear Portal, create an application of type **Public Client** (for single-page apps), and add this URI to its **Authorized Redirect URIs**:

```
http://localhost:4000/auth-redirect
```

The app uses it for sign-in, reauthentication and settings actions.

## Run the app

Build the SDK first, in the root of this repository:

```bash
npm ci
npm run build
```

Then, in this directory:

```bash
npm ci
npm start
```

Open http://localhost:4000, enter the application's Client ID and your project's Endpoint, and click **Configure**.

## Authenticate Natively

The "Authenticate Natively" button opens a list of flows that run in the page's own UI with `authgear.authflow`, without AuthUI. It needs `sessionType: "refresh_token"` and the origin of the page in `http.allowed_origins` of the project. Each flow is in `src/nativeauth/`, with the `authgear.yaml` config it needs in a comment at the top of its file; `NativeAuthPage.tsx` has the project config that every flow needs.
