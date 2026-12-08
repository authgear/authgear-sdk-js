import { type AuthflowState, type UserInfo } from "@authgear/capacitor";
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

// Email + password, with SMS as the second factor.
// Paste these items under `authentication_flow:` in authgear.yaml, with the
// project config in NativeAuthPage.tsx:
//
// signup_flows:
// - name: demo_email_password_sms_2fa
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
//       - type: create_authenticator
//         one_of:
//         - authentication: secondary_oob_otp_sms
// login_flows:
// - name: demo_email_password_sms_2fa
//   steps:
//   - type: identify
//     one_of:
//     - identification: email
//   - type: authenticate
//     one_of:
//     - authentication: primary_password
//   # Optional, so a user without SMS 2FA, such as a promoted user, can log in.
//   - type: authenticate
//     optional: true
//     one_of:
//     - authentication: secondary_oob_otp_sms
//   - type: check_account_status
// signup_login_flows:
// - name: demo_email_password_sms_2fa
//   steps:
//   - type: identify
//     one_of:
//     - identification: email
//       signup_flow: demo_email_password_sms_2fa
//       login_flow: demo_email_password_sms_2fa

const flowName = "demo_email_password_sms_2fa";
const config = "emailPasswordFlow.ts";

export type NativeAuthEmailPasswordMode = "login" | "signup" | "signupLogin";

export function emailPasswordFlow(
  mode: NativeAuthEmailPasswordMode
): NativeAuthFlow {
  return async (screen) => run(screen, mode);
}

async function run(
  screen: NativeAuthScreen,
  mode: NativeAuthEmailPasswordMode
): Promise<UserInfo | undefined> {
  const authflow = screen.authgear.authflow;
  const started = await screen.run(async () => {
    switch (mode) {
      case "login":
        return authflow.login({ name: flowName });
      case "signup":
        return authflow.signup({ name: flowName });
      default:
        return authflow.signupLogin({ name: flowName });
    }
  });
  if (started == null) {
    return undefined;
  }
  expectStep(started, "identify", config);

  // The email. A signupLogin flow becomes a login or a signup flow once the email is entered.
  let state = await askInput(screen, started, {
    message: "Enter your email.",
    field: nativeAuthFields.email,
    buttonTitle: "Continue",
    toInput: (email) => ({ identification: "email", login_id: email }),
    validate: (next) => {
      expectStep(
        next,
        next.type === "login" ? "authenticate" : "verify",
        config
      );
    },
  });

  if (!isFinished(state)) {
    state =
      state.type === "login"
        ? await login(screen, state)
        : await signup(screen, state);
  }
  if (!isFinished(state)) {
    throw expectedFinish(config);
  }
  const finished = state;
  return screen.run(async () => {
    switch (mode) {
      case "login":
        return authflow.finishLogin(finished);
      case "signup":
        return authflow.finishSignup(finished);
      default:
        return authflow.finishSignupLogin(finished);
    }
  });
}

async function signup(screen: NativeAuthScreen, verifyEmail: AuthflowState) {
  let state = await askInput(screen, verifyEmail, {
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
    buttonTitle: "Continue",
    toInput: (password) => ({
      authentication: "primary_password",
      new_password: password,
    }),
    validate: (next) => {
      expectStep(next, "create_authenticator", config);
    },
  });
  state = await askInput(screen, state, {
    message: "Enter the phone number that receives your two-factor codes.",
    field: nativeAuthFields.phone,
    buttonTitle: "Send code",
    toInput: (phone) => ({
      authentication: "secondary_oob_otp_sms",
      target: phone,
    }),
    validate: (next) => {
      expectStep(next, "create_authenticator", config);
    },
  });
  return askInput(screen, state, {
    message: "Enter the code sent to your phone.",
    field: nativeAuthFields.code,
    buttonTitle: "Verify",
    canResend: true,
    toInput: (code) => ({ code }),
  });
}

async function login(screen: NativeAuthScreen, authenticate: AuthflowState) {
  const state = await askInput(screen, authenticate, {
    message: "Enter your password.",
    field: nativeAuthFields.password,
    buttonTitle: "Log in",
    toInput: (password) => ({
      authentication: "primary_password",
      password,
    }),
    validate: (next) => {
      expectStep(next, "authenticate", config);
    },
  });
  if (isFinished(state)) {
    // The second factor is optional, so a user without one is done.
    return state;
  }
  // The second factor: pick the SMS option, which sends the code.
  const codeSent = await screen.run(async () => {
    const index = authenticationOptionIndex(
      state,
      "secondary_oob_otp_sms",
      config
    );
    const next = await state.input({
      authentication: "secondary_oob_otp_sms",
      index,
    });
    expectStep(next, "authenticate", config);
    return next;
  });
  if (codeSent == null) {
    throw expectedFinish(config);
  }
  return askInput(screen, codeSent, {
    message: "Enter the code sent to your phone.",
    field: nativeAuthFields.code,
    buttonTitle: "Verify",
    canResend: true,
    toInput: (code) => ({ code }),
  });
}
