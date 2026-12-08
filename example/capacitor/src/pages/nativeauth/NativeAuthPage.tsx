import { useCallback, useRef, useState } from "react";
import { IonButton, IonInput, IonLabel, IonText } from "@ionic/react";
import { type UserInfo } from "@authgear/capacitor";
import { emailLinkFlow } from "./emailLinkFlow";
import { emailPasswordFlow } from "./emailPasswordFlow";
import { phoneOtpFlow } from "./phoneOtpFlow";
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
//
// The client must be a first-party client. If it has x_authentication_flow_allowlist,
// list these flow names in it. The server must support the Pushed Authorization Request
// endpoint (/oauth2/par). There is no promote row, because the Capacitor SDK has no
// anonymous users.

interface Row {
  title: string;
  flow: NativeAuthFlow;
  // The user must be signed in as ...
  needs: "signedOut" | "any" | "signedIn";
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
  {
    title: "Reauthenticate with password",
    flow: reauthFlow,
    needs: "signedIn",
  },
];

function enabled(row: Row, authenticated: boolean) {
  switch (row.needs) {
    case "signedOut":
      return !authenticated;
    case "signedIn":
      return authenticated;
    default:
      return true;
  }
}

export function NativeAuthPage(props: {
  authgear: NativeAuthContainer;
  authenticated: boolean;
  onAuthenticated: (userInfo: UserInfo) => void;
  onClose: () => void;
}) {
  const { authgear, authenticated, onAuthenticated, onClose } = props;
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
    <div className="container">
      <h1>Authenticate Natively</h1>
      {running == null ? (
        <>
          {rows.map((row) => (
            <IonButton
              key={row.title}
              className="button"
              disabled={!enabled(row, authenticated)}
              onClick={() => start(row)}
            >
              {row.title}
            </IonButton>
          ))}
          <IonButton className="button" onClick={onClose}>
            Close
          </IonButton>
        </>
      ) : (
        <>
          <p>{running}</p>
          <IonButton className="button" onClick={onClose}>
            Close
          </IonButton>
          {busy ? <p>Please wait...</p> : null}
          {message != null ? (
            <>
              <p>{message.text}</p>
              <IonButton className="button" onClick={message.dismiss}>
                OK
              </IonButton>
            </>
          ) : null}
          {form != null && message == null ? (
            <div key={form.id}>
              <p>{form.form.message}</p>
              {form.form.fields.map((field) => (
                <div key={field.key}>
                  <IonLabel>{field.label}</IonLabel>
                  <IonInput
                    type={
                      field.secret === true ? "password" : field.kind ?? "text"
                    }
                    autocapitalize="off"
                    onIonInput={(e) => {
                      values.current[field.key] = String(e.detail.value ?? "");
                    }}
                  />
                </div>
              ))}
              <IonButton className="button" onClick={() => submit()}>
                {form.form.buttonTitle}
              </IonButton>
              {(form.form.extraButtons ?? []).map((title) => (
                <IonButton
                  key={title}
                  className="button"
                  onClick={() => submit(title)}
                >
                  {title}
                </IonButton>
              ))}
            </div>
          ) : null}
        </>
      )}
      {error != null ? (
        <IonText color="danger">
          <pre>{error}</pre>
        </IonText>
      ) : null}
    </div>
  );
}
