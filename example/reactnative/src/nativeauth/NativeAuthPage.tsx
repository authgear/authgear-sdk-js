import React, {useCallback, useRef, useState} from 'react';
import {
  Button,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {type UserInfo} from '@authgear/react-native';
import {emailLinkFlow} from './emailLinkFlow';
import {emailPasswordFlow} from './emailPasswordFlow';
import {phoneOtpFlow} from './phoneOtpFlow';
import {promoteFlow} from './promoteFlow';
import {reauthFlow} from './reauthFlow';
import {resetPasswordFlow} from './resetPasswordFlow';
import {
  describeError,
  NativeAuthClosedError,
  type NativeAuthContainer,
  type NativeAuthFlow,
} from './screen';
import {useNativeAuthScreen} from './useNativeAuthScreen';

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
//
// The client must be a first-party client. If it has x_authentication_flow_allowlist,
// list these flow names in it. The server must support the Pushed Authorization Request
// endpoint (/oauth2/par).

interface Row {
  title: string;
  flow: NativeAuthFlow;
  // The user must be signed in as ...
  needs: 'signedOut' | 'any' | 'signedIn' | 'anonymous';
}

const rows: Row[] = [
  {
    title: 'Email + password + SMS 2FA: Login',
    flow: emailPasswordFlow('login'),
    needs: 'signedOut',
  },
  {
    title: 'Email + password + SMS 2FA: Signup',
    flow: emailPasswordFlow('signup'),
    needs: 'signedOut',
  },
  {
    title: 'Email + password + SMS 2FA: Signup or Login',
    flow: emailPasswordFlow('signupLogin'),
    needs: 'signedOut',
  },
  {title: 'Phone OTP: Login', flow: phoneOtpFlow(false), needs: 'signedOut'},
  {title: 'Phone OTP: Signup', flow: phoneOtpFlow(true), needs: 'signedOut'},
  {title: 'Email link: Login', flow: emailLinkFlow, needs: 'signedOut'},
  {
    title: 'Forgot password: email link',
    flow: resetPasswordFlow(true),
    needs: 'any',
  },
  {
    title: 'Forgot password: email code',
    flow: resetPasswordFlow(false),
    needs: 'any',
  },
  {title: 'Promote anonymous user', flow: promoteFlow, needs: 'anonymous'},
  {
    title: 'Reauthenticate with password',
    flow: reauthFlow,
    needs: 'signedIn',
  },
];

function enabled(row: Row, authenticated: boolean, anonymous: boolean) {
  switch (row.needs) {
    case 'signedOut':
      return !authenticated;
    case 'signedIn':
      return authenticated && !anonymous;
    case 'anonymous':
      return authenticated && anonymous;
    default:
      return true;
  }
}

const styles = StyleSheet.create({
  container: {padding: 16},
  title: {fontSize: 20, fontWeight: 'bold', marginBottom: 8},
  text: {marginVertical: 8},
  button: {marginVertical: 4},
  input: {
    borderWidth: 1,
    borderColor: 'gray',
    padding: 8,
    marginVertical: 8,
  },
  error: {color: 'red', marginVertical: 8},
});

export function NativeAuthPage(props: {
  authgear: NativeAuthContainer;
  authenticated: boolean;
  anonymous: boolean;
  onAuthenticated: (userInfo: UserInfo) => void;
  onClose: () => void;
}) {
  const {authgear, authenticated, anonymous, onAuthenticated, onClose} = props;
  const {screen, form, message, busy} = useNativeAuthScreen(authgear);
  const [running, setRunning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const values = useRef<{[key: string]: string}>({});

  const start = useCallback(
    (row: Row) => {
      setError(null);
      setRunning(row.title);
      row.flow(screen).then(
        userInfo => {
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
        },
      );
    },
    [screen, onAuthenticated],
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
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>Authenticate Natively</Text>
      {running == null ? (
        <View>
          {rows.map(row => (
            <View style={styles.button} key={row.title}>
              <Button
                title={row.title}
                disabled={!enabled(row, authenticated, anonymous)}
                onPress={() => start(row)}
              />
            </View>
          ))}
          <View style={styles.button}>
            <Button title="Close" onPress={onClose} />
          </View>
        </View>
      ) : (
        <View>
          <Text style={styles.text}>{running}</Text>
          <View style={styles.button}>
            <Button title="Close" onPress={onClose} />
          </View>
          {busy ? <Text style={styles.text}>Please wait...</Text> : null}
          {message != null ? (
            <View>
              <Text style={styles.text}>{message.text}</Text>
              <View style={styles.button}>
                <Button title="OK" onPress={message.dismiss} />
              </View>
            </View>
          ) : null}
          {form != null && message == null ? (
            <View key={form.id}>
              <Text style={styles.text}>{form.form.message}</Text>
              {form.form.fields.map(field => (
                <View key={field.key}>
                  <Text>{field.label}</Text>
                  <TextInput
                    style={styles.input}
                    secureTextEntry={field.secret === true}
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType={
                      field.kind === 'email'
                        ? 'email-address'
                        : field.kind === 'tel'
                          ? 'phone-pad'
                          : field.kind === 'number'
                            ? 'number-pad'
                            : field.kind === 'url'
                              ? 'url'
                              : 'default'
                    }
                    onChangeText={text => {
                      values.current[field.key] = text;
                    }}
                  />
                </View>
              ))}
              <View style={styles.button}>
                <Button
                  title={form.form.buttonTitle}
                  onPress={() => submit()}
                />
              </View>
              {(form.form.extraButtons ?? []).map(title => (
                <View style={styles.button} key={title}>
                  <Button title={title} onPress={() => submit(title)} />
                </View>
              ))}
            </View>
          ) : null}
        </View>
      )}
      {error != null ? <Text style={styles.error}>{error}</Text> : null}
    </ScrollView>
  );
}
