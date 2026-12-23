import { type UserInfo } from "@authgear/capacitor";
import {
  nativeAuthFields,
  type NativeAuthFlow,
  type NativeAuthScreen,
} from "./screen";
import { askInput, expectStep, expectedFinish, isFinished } from "./support";

// Authenticate the signed-in user again with their password.
// Paste this item under `authentication_flow:` in authgear.yaml, with the
// project config in NativeAuthPage.tsx:
//
// reauth_flows:
// - name: demo_reauth_password
//   steps:
//   # The server identifies the user from the ID token, so the app never sees this step.
//   - type: identify
//     one_of:
//     - identification: id_token
//   - type: authenticate
//     one_of:
//     - authentication: primary_password

const flowName = "demo_reauth_password";
const config = "reauthFlow.ts";

export const reauthFlow: NativeAuthFlow = async (screen) => run(screen);

async function run(screen: NativeAuthScreen): Promise<UserInfo | undefined> {
  const authgear = screen.authgear;
  // As the browser reauthentication: refresh the ID token first.
  const started = await screen.run(async () => {
    await authgear.refreshIDToken();
    return authgear.authflow.reauth({ name: flowName });
  });
  if (started == null) {
    return undefined;
  }
  expectStep(started, "authenticate", config);
  const state = await askInput(screen, started, {
    message: "Enter your password to continue.",
    field: nativeAuthFields.password,
    buttonTitle: "Continue",
    toInput: (password) => ({
      authentication: "primary_password",
      password,
    }),
  });
  if (!isFinished(state)) {
    throw expectedFinish(config);
  }
  const finished = state;
  await screen.run(async () => authgear.authflow.finishReauth(finished));
  await screen.showMessage(
    "Reauthenticated. auth_time: " + String(authgear.getAuthTime())
  );
  return undefined;
}
