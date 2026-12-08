import {
  type Authflow,
  type UserInfo,
  AuthflowInvalidLinkError,
  AuthgearError,
  OAuthError,
  ServerError,
} from "@authgear/capacitor";

export interface NativeAuthField {
  key: string;
  label: string;
  secret?: boolean;
  kind?: "text" | "email" | "tel" | "number" | "url";
}

export const nativeAuthFields: {
  email: NativeAuthField;
  phone: NativeAuthField;
  code: NativeAuthField;
  password: NativeAuthField;
  newPassword: NativeAuthField;
  link: NativeAuthField;
} = {
  email: { key: "value", label: "Email", kind: "email" },
  phone: {
    key: "value",
    label: "Phone number, such as +85212345678",
    kind: "tel",
  },
  code: { key: "value", label: "Code", kind: "number" },
  password: { key: "value", label: "Password", secret: true },
  newPassword: { key: "value", label: "New password", secret: true },
  link: { key: "value", label: "Link", kind: "url" },
};

export interface NativeAuthForm {
  message: string;
  fields: NativeAuthField[];
  buttonTitle: string;
  extraButtons?: string[];
}

export interface NativeAuthSubmission {
  values: { [key: string]: string };
  /** The label of the extra button the user tapped, or undefined for the main button. */
  extraButton?: string;
  /** The text of the first field. */
  value: string;
}

/** The screen was closed while a flow was waiting for the user. */
export class NativeAuthClosedError extends Error {}

/** What a flow uses of the container. */
export interface NativeAuthContainer {
  readonly authflow: Authflow;
  refreshIDToken(): Promise<void>;
  getAuthTime(): Date | undefined;
}

/** What a flow uses of the screen that shows it. */
export interface NativeAuthScreen {
  readonly authgear: NativeAuthContainer;

  /** Shows a form and resolves when the user taps a button. Rejects with NativeAuthClosedError when the screen is gone. */
  showForm: (form: NativeAuthForm) => Promise<NativeAuthSubmission>;

  /** Like showForm, and resolves undefined when `until` settles first (with a value or an error), which also removes the form. */
  showFormUntil: (
    form: NativeAuthForm & { until: Promise<unknown> }
  ) => Promise<NativeAuthSubmission | undefined>;

  /** Shows progress while `task` runs. An error is shown and the result is undefined, so the flow can show the same step again. */
  run: <T>(task: () => Promise<T>) => Promise<T | undefined>;

  showMessage: (message: string) => Promise<void>;
}

/** A flow in the list. It resolves to the user when it signed one in. */
export type NativeAuthFlow = (
  screen: NativeAuthScreen
) => Promise<UserInfo | undefined>;

export function describeError(e: unknown): string {
  if (e instanceof ServerError) {
    return e.reason + ": " + e.message;
  }
  if (e instanceof OAuthError) {
    return e.error + ": " + (e.error_description ?? "");
  }
  if (e instanceof AuthflowInvalidLinkError) {
    return "The link cannot be used: it has no code.";
  }
  if (e instanceof AuthgearError) {
    return e.message;
  }
  return String(e);
}
