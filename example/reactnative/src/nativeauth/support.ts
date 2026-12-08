import {
  type AuthflowActionType,
  type AuthflowAuthentication,
  type AuthflowState,
  AuthflowFinishedState,
} from '@authgear/react-native';
import {type NativeAuthField, type NativeAuthScreen} from './screen';

/** The server returned a step the example does not expect, usually because authgear.yaml lacks the config of the flow. */
export class NativeAuthUnexpectedStepError extends Error {}

export function expectStep(
  state: AuthflowState,
  type: AuthflowActionType,
  config: string,
): void {
  if (state.action.type !== type) {
    throw new NativeAuthUnexpectedStepError(
      'Expected the step ' +
        type +
        ', but the server returned ' +
        state.action.type +
        '. Check that authgear.yaml has the config in ' +
        config +
        '.',
    );
  }
}

export function expectedFinish(config: string): NativeAuthUnexpectedStepError {
  return new NativeAuthUnexpectedStepError(
    'Expected the flow to finish. Check that authgear.yaml has the config in ' +
      config +
      '.',
  );
}

/** The index of the option of `authentication` in the data of an `authenticate` step. */
export function authenticationOptionIndex(
  state: AuthflowState,
  authentication: AuthflowAuthentication,
  config: string,
): number {
  const data = state.action.data;
  if (data.type === 'authentication_data') {
    for (let i = 0; i < data.options.length; ++i) {
      if (data.options[i].authentication === authentication) {
        return i;
      }
    }
  }
  throw new NativeAuthUnexpectedStepError(
    'Expected the option ' +
      authentication +
      '. Check that authgear.yaml has the config in ' +
      config +
      '.',
  );
}

export function isFinished(
  state: AuthflowState,
): state is AuthflowFinishedState {
  return state instanceof AuthflowFinishedState;
}

/**
 * Shows a form until `toInput` of what the user typed is accepted, and returns the next state. `validate` checks the
 * state the server returned, and its error is shown like a server error. Resend passes `{ resend: true }` to `state`
 * and shows the form again.
 */
export async function askInput(
  screen: NativeAuthScreen,
  state: AuthflowState,
  options: {
    message: string;
    field: NativeAuthField;
    buttonTitle: string;
    toInput: (value: string) => {[key: string]: unknown};
    validate?: (next: AuthflowState) => void;
    canResend?: boolean;
  },
): Promise<AuthflowState> {
  let current = state;
  for (;;) {
    const submission = await screen.showForm({
      message: options.message,
      fields: [options.field],
      buttonTitle: options.buttonTitle,
      extraButtons: options.canResend === true ? ['Resend'] : [],
    });
    const from = current;
    if (submission.extraButton === 'Resend') {
      current =
        (await screen.run(async () => from.input({resend: true}))) ?? from;
      continue;
    }
    const next = await screen.run(async () => {
      const result = await from.input(options.toInput(submission.value));
      if (!isFinished(result) && options.validate != null) {
        options.validate(result);
      }
      return result;
    });
    if (next != null) {
      return next;
    }
  }
}
