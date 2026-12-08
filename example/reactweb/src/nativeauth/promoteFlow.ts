import { type UserInfo } from "@authgear/web";
import {
  nativeAuthFields,
  type NativeAuthFlow,
  type NativeAuthScreen,
} from "./screen";
import { askInput, expectStep, expectedFinish, isFinished } from "./support";

// Promote the anonymous user of this device to an email + password user.
// Paste this item under `authentication_flow:` in authgear.yaml, with the
// project config in NativeAuthPage.tsx:
//
// promote_flows:
// - name: demo_promote_email_password
//   steps:
//   - name: identify
//     type: identify
//     one_of:
//     - identification: email
//       steps:
//       - type: verify
//         target_step: identify
//       - type: create_authenticator
//         one_of:
//         - authentication: primary_password

const flowName = "demo_promote_email_password";
const config = "promoteFlow.ts";

export const promoteFlow: NativeAuthFlow = async (screen) => run(screen);

async function run(screen: NativeAuthScreen): Promise<UserInfo | undefined> {
  const authflow = screen.authgear.authflow;
  // Rejects with AuthgearError when this device has no anonymous user.
  const started = await screen.run(async () =>
    authflow.promote({ name: flowName })
  );
  if (started == null) {
    return undefined;
  }
  expectStep(started, "identify", config);
  let state = await askInput(screen, started, {
    message: "Enter an email to keep your account.",
    field: nativeAuthFields.email,
    buttonTitle: "Continue",
    toInput: (email) => ({ identification: "email", login_id: email }),
    validate: (next) => {
      expectStep(next, "verify", config);
    },
  });
  state = await askInput(screen, state, {
    message: "Enter the code sent to your email.",
    field: nativeAuthFields.code,
    buttonTitle: "Verify",
    canResend: true,
    toInput: (code) => ({ code }),
    validate: (next) => {
      expectStep(next, "create_authenticator", config);
    },
  });
  state = await askInput(screen, state, {
    message: "Set a password.",
    field: nativeAuthFields.newPassword,
    buttonTitle: "Save",
    toInput: (password) => ({
      authentication: "primary_password",
      new_password: password,
    }),
  });
  if (!isFinished(state)) {
    throw expectedFinish(config);
  }
  const finished = state;
  return screen.run(async () => authflow.finishPromote(finished));
}
