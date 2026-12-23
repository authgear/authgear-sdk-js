import React, { useCallback, useRef, useState } from "react";
import { type UserInfo } from "@authgear/web";
import { emailLinkFlow } from "./emailLinkFlow";
import { emailPasswordFlow } from "./emailPasswordFlow";
import { phoneOtpFlow } from "./phoneOtpFlow";
import { promoteFlow } from "./promoteFlow";
import { reauthFlow } from "./reauthFlow";
import { resetPasswordFlow } from "./resetPasswordFlow";
import {
  describeError,
  NativeAuthClosedError,
  type NativeAuthContainer,
  type NativeAuthFlow,
} from "./screen";
import { useNativeAuthScreen } from "./useNativeAuthScreen";

// Authenticate in the app's own UI with the Authentication Flow API, without AuthUI.
//
// Each flow file starts with the authgear.yaml config it needs. Paste the items of each
// file under the matching list of one `authentication_flow:` key, and add the project
// config below, which every flow needs:
//
// identity:
//   login_id:
//     keys:
//     - type: email
//     - type: phone
// authentication:
//   identities: [login_id, anonymous]
//   primary_authenticators: [password, oob_otp_email, oob_otp_sms]
//   secondary_authenticators: [oob_otp_sms]
//   secondary_authentication_mode: if_exists
// authenticator:
//   oob_otp:
//     email:
//       # Email OTP becomes a login link. This also affects Auth UI.
//       email_otp_mode: login_link
//     sms:
//       # Without this, SMS steps first ask to choose between WhatsApp and SMS.
//       phone_otp_mode: sms
// http:
//   # The browser calls the flow API and the PAR endpoint directly, so the origin of this page must be allowed.
//   allowed_origins:
//   - http://localhost:3000
//
// The client must be a first-party client. If it has x_authentication_flow_allowlist,
// list these flow names in it. The server must support the Pushed Authorization Request
// endpoint (/oauth2/par).

interface Row {
  title: string;
  flow: NativeAuthFlow;
  // The user must be signed in as ...
  needs: "signedOut" | "any" | "signedIn" | "anonymous";
}

const rows: Row[] = [
  {
    title: "Email + password + SMS 2FA: Login",
    flow: emailPasswordFlow("login"),
    needs: "signedOut",
  },
  {
    title: "Email + password + SMS 2FA: Signup",
    flow: emailPasswordFlow("signup"),
    needs: "signedOut",
  },
  {
    title: "Email + password + SMS 2FA: Signup or Login",
    flow: emailPasswordFlow("signupLogin"),
    needs: "signedOut",
  },
  { title: "Phone OTP: Login", flow: phoneOtpFlow(false), needs: "signedOut" },
  { title: "Phone OTP: Signup", flow: phoneOtpFlow(true), needs: "signedOut" },
  { title: "Email link: Login", flow: emailLinkFlow, needs: "signedOut" },
  {
    title: "Forgot password: email link",
    flow: resetPasswordFlow(true),
    needs: "any",
  },
  {
    title: "Forgot password: email code",
    flow: resetPasswordFlow(false),
    needs: "any",
  },
  { title: "Promote anonymous user", flow: promoteFlow, needs: "anonymous" },
  {
    title: "Reauthenticate with password",
    flow: reauthFlow,
    needs: "signedIn",
  },
];

function enabled(row: Row, authenticated: boolean, anonymous: boolean) {
  switch (row.needs) {
    case "signedOut":
      return !authenticated;
    case "signedIn":
      return authenticated && !anonymous;
    case "anonymous":
      return authenticated && anonymous;
    default:
      return true;
  }
}

export function NativeAuthPage(props: {
  authgear: NativeAuthContainer;
  authenticated: boolean;
  anonymous: boolean;
  onAuthenticated: (userInfo: UserInfo) => void;
  onClose: () => void;
}) {
  const { authgear, authenticated, anonymous, onAuthenticated, onClose } =
    props;
  const { screen, form, message, busy } = useNativeAuthScreen(authgear);
  const [running, setRunning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const values = useRef<{ [key: string]: string }>({});

  const start = useCallback(
    (row: Row) => {
      setError(null);
      setRunning(row.title);
      row.flow(screen).then(
        (userInfo) => {
          setRunning(null);
          if (userInfo != null) {
            onAuthenticated(userInfo);
          }
        },
        (e: unknown) => {
          // The page was closed while the flow waited.
          if (!(e instanceof NativeAuthClosedError)) {
            setRunning(null);
            setError(describeError(e));
          }
        }
      );
    },
    [screen, onAuthenticated]
  );

  const submit = (extraButton?: string) => {
    if (form == null) {
      return;
    }
    const submitted = values.current;
    values.current = {};
    form.submit(submitted, extraButton);
  };

  return (
    <div>
      <h3>Authenticate Natively</h3>
      {running == null ? (
        <div className="button-group">
          {rows.map((row) => (
            <button
              key={row.title}
              className="button"
              type="button"
              disabled={!enabled(row, authenticated, anonymous)}
              onClick={() => start(row)}
            >
              {row.title}
            </button>
          ))}
          <button className="button" type="button" onClick={onClose}>
            Close
          </button>
        </div>
      ) : (
        <div>
          <p>{running}</p>
          <button className="button" type="button" onClick={onClose}>
            Close
          </button>
          {busy ? <p>Please wait...</p> : null}
          {message != null ? (
            <div>
              <p>{message.text}</p>
              <button
                className="button"
                type="button"
                onClick={message.dismiss}
              >
                OK
              </button>
            </div>
          ) : null}
          {form != null && message == null ? (
            <form
              key={form.id}
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
            >
              <p>{form.form.message}</p>
              {form.form.fields.map((field) => (
                <label className="label" key={field.key}>
                  {field.label}
                  <input
                    className="input"
                    type={
                      field.secret === true ? "password" : field.kind ?? "text"
                    }
                    autoComplete="off"
                    onChange={(e) => {
                      values.current[field.key] = e.currentTarget.value;
                    }}
                  />
                </label>
              ))}
              <button className="button" type="submit">
                {form.form.buttonTitle}
              </button>
              {(form.form.extraButtons ?? []).map((title) => (
                <button
                  key={title}
                  className="button"
                  type="button"
                  onClick={() => submit(title)}
                >
                  {title}
                </button>
              ))}
            </form>
          ) : null}
        </div>
      )}
      {error != null ? <pre>{error}</pre> : null}
    </div>
  );
}
