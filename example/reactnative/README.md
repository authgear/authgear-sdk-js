# Authgear React Native Demo App

This app is for demonstrating the usage of functions supportted by @authgear/react-native SDK.

# Package manager

This app uses npm (see `package-lock.json`). It previously used Yarn Classic; the switch
required two things beyond the usual `resolutions` -> `overrides` conversion:

- `metro.config.js` sets `resolver.unstable_enableSymlinks` and `watchFolders`/
  `resolver.nodeModulesPaths` so Metro can resolve the `@authgear/react-native` symlink
  (a local `../../packages/authgear-react-native` dependency) and the hoisted
  workspace `node_modules` it depends on. Without this, `npm start`/bundling fails with
  `Unable to resolve module @authgear/react-native`.
- `npm audit fix` works natively here now, so no workaround script is needed.

# Initial setup

## Prerequisite

Please make sure the sdk is built by running

```bash
npm run build
```

in project root in **authgear-sdk-js** repo

## Install dependencies

```bash
# In root of React Native demo app
npm ci
```

## Start Metro server

```bash
# In root of React Native demo app
npm start
```

NOTE: the server is started on port 8082 instead of the default 8081 as it is taken by Authgear server

## Build Android app

As we need to configure the port for metro server, we can

1. Run command `npx react-native run-android --port 8082`

or

2. Change the default port number in corresponding node module, then build in Android Studio
   i. go to file `node_modules/@react-native-community/cli-platform-android/build/commands/runAndroid/index.js`
   ii. replace `default: process.env.RCT_METRO_PORT || 8081` with `default: process.env.RCT_METRO_PORT || 8082`
   iii. click `Run` in Android Studio (play button)

## Build iOS App

1. Install CocoaPods dependencies

```bash
cd ios
pod install
```

NOTE: make sure you enabled XCode command line tools (XCode Preference -> Location -> Command Line Tools)

2. Configure `Signing and Capabilities` in XCode for signing the app

3. Click `Build` button in XCode (play button)

4. As we need to configure the port for metro server

   a. If you are using physical device, you need to go to AppDelegate.m, change the jsLocation to
   local IP address leaving port number as 8082
   b. If you are using simulator, you do not need to do extra configuration

# Key points for setting up your React Native app with Authgear

## Deep-link / custom scheme (for redirection back to app after authorization)

For iOS:
Refers to Info.plist (in XCode -> Project -> Info -> URL Types) in demo app

For Android:
Refers to AndroidManifest.xml in demo app

## Authenticate Natively

The "Authenticate Natively" button opens a list of flows that run in the app's own UI with `authgear.authflow`, without AuthUI. Each flow is in `src/nativeauth/`, with the `authgear.yaml` config it needs in a comment at the top of its file; `NativeAuthPage.tsx` has the project config that every flow needs.
