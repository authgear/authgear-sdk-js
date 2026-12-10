import { useEffect, useMemo, useRef, useState } from "react";
import {
  describeError,
  NativeAuthClosedError,
  type NativeAuthContainer,
  type NativeAuthForm,
  type NativeAuthScreen,
  type NativeAuthSubmission,
} from "./screen";

export interface PendingForm {
  // A new form is a new element, so the fields start empty.
  id: number;
  form: NativeAuthForm;
  submit: (values: { [key: string]: string }, extraButton?: string) => void;
}

export interface PendingMessage {
  text: string;
  dismiss: () => void;
}

export interface NativeAuthScreenState {
  screen: NativeAuthScreen;
  form: PendingForm | null;
  message: PendingMessage | null;
  busy: boolean;
}

// The state of the page, behind the NativeAuthScreen that a flow uses.
export function useNativeAuthScreen(
  authgear: NativeAuthContainer
): NativeAuthScreenState {
  const [form, setForm] = useState<PendingForm | null>(null);
  const [message, setMessage] = useState<PendingMessage | null>(null);
  const [busy, setBusy] = useState(false);
  const closed = useRef(false);
  const nextID = useRef(0);
  // Ends whatever the flow waits for when the page goes away.
  const closers = useRef<Array<() => void>>([]);

  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
      for (const close of closers.current) {
        close();
      }
      closers.current = [];
    };
  }, []);

  const screen = useMemo<NativeAuthScreen>(() => {
    const showForm = async (
      f: NativeAuthForm,
      until?: Promise<unknown>
    ): Promise<NativeAuthSubmission | undefined> => {
      if (closed.current) {
        throw new NativeAuthClosedError();
      }
      return new Promise<NativeAuthSubmission | undefined>(
        (resolve, reject) => {
          const done = () => {
            setForm(null);
            closers.current = closers.current.filter((c) => c !== close);
          };
          const close = () => {
            done();
            reject(new NativeAuthClosedError());
          };
          closers.current.push(close);
          setForm({
            id: nextID.current++,
            form: f,
            submit: (values, extraButton) => {
              done();
              resolve({
                values,
                extraButton,
                value: values[f.fields[0].key] ?? "",
              });
            },
          });
          if (until != null) {
            const end = () => {
              done();
              resolve(undefined);
            };
            until.then(end, end);
          }
        }
      );
    };

    const showMessage = async (text: string): Promise<void> => {
      if (closed.current) {
        throw new NativeAuthClosedError();
      }
      return new Promise<void>((resolve) => {
        const dismiss = () => {
          setMessage(null);
          closers.current = closers.current.filter((c) => c !== dismiss);
          resolve();
        };
        closers.current.push(dismiss);
        setMessage({ text, dismiss });
      });
    };

    return {
      authgear,
      showForm: async (f) => {
        const s = await showForm(f);
        return s as NativeAuthSubmission;
      },
      showFormUntil: async (f) => showForm(f, f.until),
      run: async <T>(task: () => Promise<T>) => {
        setBusy(true);
        try {
          return await task();
        } catch (e: unknown) {
          if (e instanceof NativeAuthClosedError) {
            throw e;
          }
          setBusy(false);
          await showMessage(describeError(e));
          return undefined;
        } finally {
          setBusy(false);
        }
      },
      showMessage,
    };
  }, [authgear]);

  return { screen, form, message, busy };
}
