import { type UserInfo } from "@authgear/capacitor";
import {
  nativeAuthFields,
  type NativeAuthFlow,
  type NativeAuthScreen,
} from "./screen";
import {
  askInput,
  authenticationOptionIndex,
  expectStep,
  expectedFinish,
  isFinished,
} from "./support";

// Phone number with a one-time password by SMS, and no password.
// Paste these items under `authentication_flow:` in authgear.yaml, with the
// project config in NativeAuthPage.tsx:
//
// signup_flows:
// - name: demo_phone_otp
//   steps:
//   - name: identify
//     type: identify
//     one_of:
//     - identification: phone
//       steps:
//       - type: verify
//         target_step: identify
//       # The phone was just verified, so this sends no second code.
//       - type: create_authenticator
//         one_of:
//         - authentication: primary_oob_otp_sms
//           target_step: identify
// login_flows:
// - name: demo_phone_otp
//   steps:
//   - name: identify
//     type: identify
//     one_of:
//     - identification: phone
//   - type: authenticate
//     one_of:
//     - authentication: primary_oob_otp_sms
//       target_step: identify
//   - type: check_account_status

const flowName = "demo_phone_otp";
const config = "phoneOtpFlow.ts";

export function phoneOtpFlow(signup: boolean): NativeAuthFlow {
  return async (screen) => run(screen, signup);
}

async function run(
  screen: NativeAuthScreen,
  signup: boolean
): Promise<UserInfo | undefined> {
  const authflow = screen.authgear.authflow;
  const started = await screen.run(async () =>
    signup
      ? authflow.signup({ name: flowName })
      : authflow.login({ name: flowName })
  );
  if (started == null) {
    return undefined;
  }
  expectStep(started, "identify", config);

  // Verifying the phone (signup) or choosing the SMS option (login) sends the code.
  let state = await askInput(screen, started, {
    message: "Enter your phone number.",
    field: nativeAuthFields.phone,
    buttonTitle: "Send code",
    toInput: (phone) => ({ identification: "phone", login_id: phone }),
    validate: (next) => {
      expectStep(next, signup ? "verify" : "authenticate", config);
    },
  });
  if (!signup) {
    const authenticate = state;
    const codeSent = await screen.run(async () => {
      const index = authenticationOptionIndex(
        authenticate,
        "primary_oob_otp_sms",
        config
      );
      const next = await authenticate.input({
        authentication: "primary_oob_otp_sms",
        index,
      });
      expectStep(next, "authenticate", config);
      return next;
    });
    if (codeSent == null) {
      return undefined;
    }
    state = codeSent;
  }

  state = await askInput(screen, state, {
    message: "Enter the code sent to your phone.",
    field: nativeAuthFields.code,
    buttonTitle: "Verify",
    canResend: true,
    toInput: (code) => ({ code }),
    validate: signup
      ? (next) => {
          expectStep(next, "create_authenticator", config);
        }
      : undefined,
  });
  if (signup && !isFinished(state)) {
    // The phone is verified; create the SMS authenticator for it.
    const created = state;
    state =
      (await screen.run(async () =>
        created.input({ authentication: "primary_oob_otp_sms" })
      )) ?? created;
  }
  if (!isFinished(state)) {
    throw expectedFinish(config);
  }
  const finished = state;
  return screen.run(async () =>
    signup ? authflow.finishSignup(finished) : authflow.finishLogin(finished)
  );
}
