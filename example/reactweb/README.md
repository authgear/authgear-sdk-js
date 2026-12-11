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
