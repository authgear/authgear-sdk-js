import {
  type AuthflowState,
  type UserInfo,
  AuthflowLoginLinkState,
  CancelError,
} from "@authgear/capacitor";
import {
  describeError,
  nativeAuthFields,
  type NativeAuthFlow,
  type NativeAuthScreen,
} from "./screen";
import {
  NativeAuthUnexpectedStepError,
  askInput,
  authenticationOptionIndex,
  expectStep,
  expectedFinish,
  isFinished,
} from "./support";

// Email link: the user opens the link that was sent to their email, and the app
// goes on. Add this item under `login_flows:` in authgear.yaml, with the project
// config in NativeAuthPage.tsx (which sets `email_otp_mode: login_link`):
//
// login_flows:
// - name: demo_email_link
//   steps:
//   - name: identify
//     type: identify
//     one_of:
//     - identification: email
//   - type: authenticate
//     one_of:
//     - authentication: primary_oob_otp_email
//       target_step: identify
//   - type: check_account_status
//
// Any user with an email login ID can use it, such as one from the email + password
// signup: the server creates the email OTP authenticator when it is first used.
//
// The link opens Auth UI's approval page in the browser by default, where the user
// taps to approve. To open the app instead, set `ui.custom_ui_endpoints.login_link`
// to a URL of the app (this needs the `custom_ui_enabled` feature), and pass the
// URL the app was opened with to `authgear.authflow.approveLoginLink(url)`.

const flowName = "demo_email_link";
const config = "emailLinkFlow.ts";

const stop = "Stop waiting";
const again = "Wait again";
const resend = "Resend";

// One wait. It settles with the next state, or with an error.
interface Wait {
  controller: AbortController;
  promise: Promise<AuthflowState>;
}

function startWait(state: AuthflowLoginLinkState): Wait {
  const controller = new AbortController();
  const promise = state.waitForLoginLinkApproval({
    signal: controller.signal,
  });
  // The flow reads the result when the form ends, so an error before that is not unhandled.
  promise.catch(() => {});
  return { controller, promise };
}

// The state a stopped wait returned, or undefined when it was stopped before the check.
async function settle(
  screen: NativeAuthScreen,
  wait: Wait
): Promise<AuthflowState | undefined> {
  try {
    return await wait.promise;
  } catch (e: unknown) {
    if (e instanceof CancelError) {
      return undefined;
    }
    // The wait failed before it was stopped: tell the user, then carry on as if it was stopped.
    await screen.showMessage(describeError(e));
    return undefined;
  }
}

export const emailLinkFlow: NativeAuthFlow = async (screen) => run(screen);

async function run(screen: NativeAuthScreen): Promise<UserInfo | undefined> {
  const authflow = screen.authgear.authflow;
  const started = await screen.run(async () =>
    authflow.login({ name: flowName })
  );
  if (started == null) {
    return undefined;
  }
  expectStep(started, "identify", config);

  const authenticate = await askInput(screen, started, {
    message: "Enter your email.",
    field: nativeAuthFields.email,
    buttonTitle: "Continue",
    toInput: (email) => ({ identification: "email", login_id: email }),
    validate: (next) => {
      expectStep(next, "authenticate", config);
    },
  });

  // Choosing the email option sends the link.
  let current = await screen.run(async () => {
    const index = authenticationOptionIndex(
      authenticate,
      "primary_oob_otp_email",
      config
    );
    const next = await authenticate.input({
      authentication: "primary_oob_otp_email",
      index,
    });
    if (!(next instanceof AuthflowLoginLinkState)) {
      throw new NativeAuthUnexpectedStepError(
        "Expected a login link. Check that authgear.yaml has email_otp_mode: login_link, as in NativeAuthPage.tsx."
      );
    }
    return next;
  });
  if (current == null) {
    return undefined;
  }

  let wait: Wait | undefined = startWait(current);
  let approved: AuthflowState | undefined;
  try {
    while (approved == null) {
      const active: Wait | undefined = wait;
      const link: AuthflowLoginLinkState = current;
      const submission = await screen.showFormUntil({
        // Never settles when there is no wait: the form stays until the user taps.
        until: active?.promise ?? new Promise<never>(() => {}),
        message:
          "A link was sent to " +
          String(link.data.maskedClaimValue) +
          ". Open it to log in. To approve it in this app instead, paste it here.",
        fields: [nativeAuthFields.link],
        buttonTitle: "Approve pasted link",
        extraButtons: [active == null ? again : stop, resend],
      });
      if (submission === undefined) {
        // The wait ended: with the next state, or with an error.
        wait = undefined;
        approved = await settle(screen, active as Wait);
        continue;
      }
      switch (submission.extraButton) {
        case stop:
          active?.controller.abort();
          approved = active == null ? undefined : await settle(screen, active);
          wait = undefined;
          break;
        case again:
          wait = startWait(link);
          break;
        case resend: {
          active?.controller.abort();
          // A cancelled wait can still return a state, when its link was approved just before: the flow has moved on.
          approved = active == null ? undefined : await settle(screen, active);
          if (approved == null) {
            const sent = await screen.run(async () =>
              link.input({ resend: true })
            );
            if (sent instanceof AuthflowLoginLinkState) {
              current = sent;
            }
            wait = startWait(current);
          } else {
            wait = undefined;
          }
          break;
        }
        default:
          // Approve the pasted link in this app, and the pending wait goes on by itself.
          await screen.run(async () => {
            await authflow.inspectLoginLink(submission.value);
            await authflow.approveLoginLink(submission.value);
          });
      }
    }
  } finally {
    // Leaving the screen ends the flow, and the wait must not outlive it.
    wait?.controller.abort();
  }

  if (!isFinished(approved)) {
    throw expectedFinish(config);
  }
  const finished = approved;
  return screen.run(async () => authflow.finishLogin(finished));
}
