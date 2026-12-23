import { type AuthflowState, type UserInfo } from "@authgear/capacitor";
import {
  nativeAuthFields,
  type NativeAuthFlow,
  type NativeAuthScreen,
} from "./screen";
import { askInput, expectStep, expectedFinish, isFinished } from "./support";

// Forgot password: reset it with a link or a code sent by email.
// Paste these items under `authentication_flow:` in authgear.yaml, with the
// project config in NativeAuthPage.tsx:
//
// account_recovery_flows:
// - name: demo_reset_password_link
//   steps:
//   - type: identify
//     one_of:
//     - identification: email
//       on_failure: ignore
//       steps:
//       - type: select_destination
//         allowed_channels:
//         - channel: email
//           otp_form: link
//   - type: verify_account_recovery_code
//   - type: reset_password
// - name: demo_reset_password_code
//   steps:
//   - type: identify
//     one_of:
//     - identification: email
//       on_failure: ignore
//       steps:
//       - type: select_destination
//         allowed_channels:
//         - channel: email
//           otp_form: code
//   - type: verify_account_recovery_code
//   - type: reset_password
//
// The link opens Auth UI's reset page by default, so this example asks the user to
// paste it. To open the app instead, set `ui.custom_ui_endpoints.account_recovery`
// to a URL of the app (this needs the `custom_ui_enabled` feature), and pass
// the URL the app was opened with to `authgear.authflow.accountRecoveryWithLink(url)`.

const config = "resetPasswordFlow.ts";

export function resetPasswordFlow(byLink: boolean): NativeAuthFlow {
  return async (screen) => run(screen, byLink);
}

async function run(
  screen: NativeAuthScreen,
  byLink: boolean
): Promise<UserInfo | undefined> {
  const authflow = screen.authgear.authflow;
  const started = await screen.run(async () =>
    authflow.accountRecovery({
      name: byLink ? "demo_reset_password_link" : "demo_reset_password_code",
    })
  );
  if (started == null) {
    return undefined;
  }
  expectStep(started, "identify", config);

  // The config allows one destination, so choosing it sends the link or the code.
  const email = await screen.showForm({
    message: "Enter the email of your account.",
    fields: [nativeAuthFields.email],
    buttonTitle: "Continue",
  });
  const state = await screen.run(async () => {
    const destinations = await started.input({
      identification: "email",
      login_id: email.value,
    });
    expectStep(destinations, "select_destination", config);
    const sent = await destinations.input({ index: 0 });
    expectStep(sent, "verify_account_recovery_code", config);
    return sent;
  });
  if (state == null) {
    return undefined;
  }

  let resetStep: AuthflowState;
  if (byLink) {
    resetStep = await pasteLink(screen, state);
  } else {
    resetStep = await askInput(screen, state, {
      message: "If the account exists, an email with a code was sent.",
      field: nativeAuthFields.code,
      buttonTitle: "Continue",
      canResend: true,
      toInput: (code) => ({ account_recovery_code: code }),
      validate: (next) => {
        expectStep(next, "reset_password", config);
      },
    });
  }

  const done = await askInput(screen, resetStep, {
    message: "Set a new password.",
    field: nativeAuthFields.newPassword,
    buttonTitle: "Reset password",
    toInput: (password) => ({ new_password: password }),
  });
  // Account recovery issues no token, so there is no finish method.
  if (!isFinished(done)) {
    throw expectedFinish(config);
  }
  await screen.showMessage(
    "Your password is reset. Log in with the new password."
  );
  return undefined;
}

// The link finds the flow, so this works even after the app was reloaded.
async function pasteLink(
  screen: NativeAuthScreen,
  sent: AuthflowState
): Promise<AuthflowState> {
  const authflow = screen.authgear.authflow;
  let state = sent;
  for (;;) {
    const submission = await screen.showForm({
      message:
        "If the account exists, an email with a link was sent. Copy the link from the email, and paste it here.",
      fields: [nativeAuthFields.link],
      buttonTitle: "Continue",
      extraButtons: ["Resend"],
    });
    const current = state;
    if (submission.extraButton === "Resend") {
      state =
        (await screen.run(async () => current.input({ resend: true }))) ??
        current;
      continue;
    }
    const next = await screen.run(async () => {
      const result = await authflow.accountRecoveryWithLink(submission.value);
      expectStep(result, "reset_password", config);
      return result;
    });
    if (next != null) {
      return next;
    }
  }
}
