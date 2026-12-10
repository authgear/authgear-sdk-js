import { type ServerError } from "../error";

/**
 * One of the strings `T`, or any other string, so a value a later server sends still type checks.
 * `string & Record<never, never>` stops TypeScript from collapsing the union into `string`, which
 * would drop the autocompletion of `T`.
 *
 * @public
 */
export type AuthflowOpen<T extends string> =
  | T
  | (string & Record<never, never>);

/**
 * The type of an Authentication Flow.
 *
 * Open: a later SDK may add members in a minor release. Keep a `default` branch.
 *
 * @public
 */
export type AuthflowType = AuthflowOpen<
  | "signup"
  | "promote"
  | "login"
  | "signup_login"
  | "reauth"
  | "account_recovery"
>;

/**
 * The type of the current step.
 *
 * Open: a later SDK may add members in a minor release. Keep a `default` branch.
 *
 * @public
 */
export type AuthflowActionType = AuthflowOpen<
  | "finished"
  | "identify"
  | "authenticate"
  | "create_authenticator"
  | "verify"
  | "fill_in_user_profile"
  | "fill_form"
  | "view_recovery_code"
  | "prompt_create_passkey"
  | "terminate_other_sessions"
  | "check_account_status"
  | "change_password"
  | "select_destination"
  | "verify_account_recovery_code"
  | "reset_password"
>;

/**
 * How the user identifies themselves.
 *
 * Open: a later SDK may add members in a minor release. Keep a `default` branch.
 *
 * @public
 */
export type AuthflowIdentification = AuthflowOpen<
  | "email"
  | "phone"
  | "username"
  | "oauth"
  | "passkey"
  | "id_token"
  | "ldap"
  | "select_account"
>;

/**
 * How the user authenticates.
 *
 * Open: a later SDK may add members in a minor release. Keep a `default` branch.
 *
 * @public
 */
export type AuthflowAuthentication = AuthflowOpen<
  | "primary_password"
  | "primary_passkey"
  | "primary_oob_otp_email"
  | "primary_oob_otp_sms"
  | "secondary_password"
  | "secondary_totp"
  | "secondary_oob_otp_email"
  | "secondary_oob_otp_sms"
  | "recovery_code"
  | "device_token"
>;

/**
 * Whether the user types a code or opens a link.
 *
 * Open: a later SDK may add members in a minor release. Keep a `default` branch.
 *
 * @public
 */
export type AuthflowOtpForm = AuthflowOpen<"code" | "link">;

/**
 * The channel a code or link is sent through.
 *
 * Open: a later SDK may add members in a minor release. Keep a `default` branch.
 *
 * @public
 */
export type AuthflowOobChannel = AuthflowOpen<"sms" | "email" | "whatsapp">;

/**
 * The delivery status of a code or link.
 *
 * Open: a later SDK may add members in a minor release. Keep a `default` branch.
 *
 * @public
 */
export type AuthflowDeliveryStatus = AuthflowOpen<
  "sending" | "failed" | "sent"
>;

/**
 * The status of an OAuth provider.
 *
 * Open: a later SDK may add members in a minor release. Keep a `default` branch.
 *
 * @public
 */
export type AuthflowOAuthProviderStatus = AuthflowOpen<
  "active" | "missing_credentials" | "using_demo_credentials"
>;

/**
 * The bot protection provider.
 *
 * Open: a later SDK may add members in a minor release. Keep a `default` branch.
 *
 * @public
 */
export type AuthflowBotProtectionProviderType = AuthflowOpen<
  "cloudflare" | "recaptchav2"
>;

/**
 * What to do with an account that can be linked.
 *
 * Open: a later SDK may add members in a minor release. Keep a `default` branch.
 *
 * @public
 */
export type AuthflowAccountLinkingAction = AuthflowOpen<"login_and_link">;

/**
 * Why the user must change their password.
 *
 * Open: a later SDK may add members in a minor release. Keep a `default` branch.
 *
 * @public
 */
export type AuthflowForceChangePasswordReason = AuthflowOpen<
  "policy" | "expiry"
>;

/**
 * The type of a form field.
 *
 * Open: a later SDK may add members in a minor release. Keep a `default` branch.
 *
 * @public
 */
export type AuthflowFormFieldType = AuthflowOpen<
  | "string"
  | "integer"
  | "number"
  | "boolean"
  | "enum"
  | "date"
  | "email"
  | "phone_number"
  | "url"
  | "country_code"
  | "timezone"
  | "address"
>;

/**
 * A JSON object as the server sent it. It cannot be modified.
 *
 * @public
 */
export type AuthflowJSONObject = Readonly<Record<string, unknown>>;

/**
 * @public
 */
export interface AuthflowBotProtection {
  readonly enabled: boolean;
  readonly providerType?: AuthflowBotProtectionProviderType;
}

/**
 * @public
 */
export interface AuthflowPasswordHistory {
  readonly enabled: boolean;
  readonly size?: number;
  readonly days?: number;
}

/**
 * @public
 */
export interface AuthflowPasswordPolicy {
  readonly minimumLength?: number;
  readonly uppercaseRequired: boolean;
  readonly lowercaseRequired: boolean;
  readonly alphabetRequired: boolean;
  readonly digitRequired: boolean;
  readonly symbolRequired: boolean;
  readonly minimumZxcvbnScore?: number;
  readonly history?: AuthflowPasswordHistory;
  readonly excludedKeywords: ReadonlyArray<string>;
}

/**
 * @public
 */
export interface AuthflowFormFieldConstraints {
  readonly minLength?: number;
  readonly maxLength?: number;
  readonly allowedCharacters?: ReadonlyArray<string>;
  readonly pattern?: string;
  readonly minimum?: number;
  readonly maximum?: number;
}

/**
 * @public
 */
export interface AuthflowFormField {
  readonly key: string;
  readonly type: AuthflowFormFieldType;
  readonly required: boolean;
  /** A string, boolean, number, object, array or `null`. It cannot be modified. */
  readonly value?: unknown;
  readonly options: ReadonlyArray<string>;
  readonly suggestions: ReadonlyArray<string>;
  readonly constraints?: AuthflowFormFieldConstraints;
}

/**
 * @public
 */
export interface AuthflowForm {
  readonly name?: string;
  readonly fields: ReadonlyArray<AuthflowFormField>;
}

/**
 * @public
 */
export interface AuthflowIdentificationOption {
  readonly identification: AuthflowIdentification;
  readonly botProtection?: AuthflowBotProtection;
  readonly oauthProviderType?: string;
  readonly oauthProviderAlias?: string;
  readonly wechatAppType?: string;
  readonly providerStatus?: AuthflowOAuthProviderStatus;
  /** The raw WebAuthn request options. It cannot be modified. */
  readonly requestOptions?: AuthflowJSONObject;
  readonly serverName?: string;
  readonly displayName?: string;
  readonly userId?: string;
  readonly form?: AuthflowForm;
}

/**
 * @public
 */
export interface AuthflowAuthenticationOption {
  readonly authentication: AuthflowAuthentication;
  readonly botProtection?: AuthflowBotProtection;
  readonly otpForm?: AuthflowOtpForm;
  readonly maskedDisplayName?: string;
  readonly channels: ReadonlyArray<AuthflowOobChannel>;
  /** The raw WebAuthn request options. It cannot be modified. */
  readonly requestOptions?: AuthflowJSONObject;
}

/**
 * @public
 */
export interface AuthflowCreateAuthenticatorTarget {
  readonly maskedDisplayName: string;
  readonly verificationRequired: boolean;
}

/**
 * @public
 */
export interface AuthflowCreateAuthenticatorOption {
  readonly authentication: AuthflowAuthentication;
  readonly botProtection?: AuthflowBotProtection;
  readonly otpForm?: AuthflowOtpForm;
  readonly channels: ReadonlyArray<AuthflowOobChannel>;
  readonly passwordPolicy?: AuthflowPasswordPolicy;
  readonly target?: AuthflowCreateAuthenticatorTarget;
}

/**
 * @public
 */
export interface AuthflowAccountLinkingOption {
  readonly identification: AuthflowIdentification;
  readonly maskedDisplayName?: string;
  readonly action: AuthflowAccountLinkingAction;
  readonly botProtection?: AuthflowBotProtection;
  readonly oauthProviderType?: string;
  readonly oauthProviderAlias?: string;
  readonly providerStatus?: AuthflowOAuthProviderStatus;
}

/**
 * @public
 */
export interface AuthflowAccountRecoveryIdentificationOption {
  readonly identification: AuthflowIdentification;
  readonly botProtection?: AuthflowBotProtection;
}

/**
 * @public
 */
export interface AuthflowAccountRecoveryDestinationOption {
  readonly maskedDisplayName: string;
  readonly channel: AuthflowOobChannel;
  readonly otpForm: AuthflowOtpForm;
}

/**
 * @public
 */
export interface AuthflowIdentificationData {
  readonly type: "identification_data";
  readonly options: ReadonlyArray<AuthflowIdentificationOption>;
}

/**
 * @public
 */
export interface AuthflowAuthenticationData {
  readonly type: "authentication_data";
  readonly options: ReadonlyArray<AuthflowAuthenticationOption>;
  readonly deviceTokenEnabled: boolean;
}

/**
 * @public
 */
export interface AuthflowOAuthData {
  readonly type: "oauth_data";
  readonly oauthProviderAlias?: string;
  readonly oauthProviderType?: string;
  readonly oauthAuthorizationUrl?: string;
  readonly wechatAppType?: string;
  readonly providerStatus?: AuthflowOAuthProviderStatus;
}

/**
 * @public
 */
export interface AuthflowAccountLinkingIdentificationData {
  readonly type: "account_linking_identification_data";
  readonly options: ReadonlyArray<AuthflowAccountLinkingOption>;
}

/**
 * @public
 */
export interface AuthflowCreateAuthenticatorData {
  readonly type: "create_authenticator_data";
  readonly options: ReadonlyArray<AuthflowCreateAuthenticatorOption>;
}

/**
 * @public
 */
export interface AuthflowViewRecoveryCodeData {
  readonly type: "view_recovery_code_data";
  readonly recoveryCodes: ReadonlyArray<string>;
}

/**
 * @public
 */
export interface AuthflowFillFormData {
  readonly type: "fill_form_data";
  readonly form: AuthflowForm;
}

/**
 * @public
 */
export interface AuthflowSelectOobOtpChannelsData {
  readonly type: "select_oob_otp_channels_data";
  readonly channels: ReadonlyArray<AuthflowOobChannel>;
  readonly maskedClaimValue?: string;
}

/**
 * @public
 */
export interface AuthflowVerifyOobOtpData {
  readonly type: "verify_oob_otp_data";
  readonly channel?: AuthflowOobChannel;
  readonly otpForm?: AuthflowOtpForm;
  /** The URL of the websocket of a login link, as the server sent it. */
  readonly websocketUrl?: string;
  readonly maskedClaimValue?: string;
  readonly codeLength?: number;
  readonly canResendAt: Date;
  readonly canCheck: boolean;
  readonly failedAttemptRateLimitExceeded: boolean;
  /** Absent when the server sent no status. */
  readonly deliveryStatus?: AuthflowDeliveryStatus;
  readonly deliveryError?: ServerError;
}

/**
 * @public
 */
export interface AuthflowCreatePasskeyData {
  readonly type: "create_passkey_data";
  /** The raw WebAuthn creation options. It cannot be modified. */
  readonly creationOptions?: AuthflowJSONObject;
  readonly allowDoNotAskAgain: boolean;
}

/**
 * @public
 */
export interface AuthflowCreateTotpData {
  readonly type: "create_totp_data";
  readonly secret: string;
  readonly otpauthUri: string;
}

/**
 * @public
 */
export interface AuthflowNewPasswordData {
  readonly type: "new_password_data";
  readonly passwordPolicy?: AuthflowPasswordPolicy;
  readonly maskedTarget?: string;
  readonly forceChangeReason?: AuthflowForceChangePasswordReason;
}

/**
 * @public
 */
export interface AuthflowAccountRecoveryIdentificationData {
  readonly type: "account_recovery_identification_data";
  readonly options: ReadonlyArray<AuthflowAccountRecoveryIdentificationOption>;
}

/**
 * @public
 */
export interface AuthflowAccountRecoverySelectDestinationData {
  readonly type: "account_recovery_select_destination_data";
  readonly options: ReadonlyArray<AuthflowAccountRecoveryDestinationOption>;
}

/**
 * @public
 */
export interface AuthflowAccountRecoveryVerifyCodeData {
  readonly type: "account_recovery_verify_code_data";
  readonly maskedDisplayName: string;
  readonly channel: AuthflowOobChannel;
  readonly otpForm: AuthflowOtpForm;
  readonly codeLength?: number;
  readonly canResendAt: Date;
  readonly failedAttemptRateLimitExceeded: boolean;
}

/**
 * The data of a finished step. The server sends no `type` for it.
 *
 * @public
 */
export interface AuthflowFinishedData {
  readonly type: "finished";
  /** The finish redirect URI the server sent, if any. */
  readonly finishRedirectUri?: string;
}

/**
 * The step has no data. `action.identification` or `action.authentication` names the branch.
 *
 * @public
 */
export interface AuthflowEmptyData {
  readonly type: "empty";
}

/**
 * A `data.type` this SDK does not know, in `rawType`. The fields are in `action.rawData`.
 *
 * @public
 */
export interface AuthflowUnknownData {
  readonly type: "unknown";
  readonly rawType: string;
}

/**
 * The data of a step, chosen by `data.type`.
 *
 * Open: a later SDK may add members in a minor release. Keep a `default` branch.
 *
 * @public
 */
export type AuthflowData =
  | AuthflowIdentificationData
  | AuthflowAuthenticationData
  | AuthflowOAuthData
  | AuthflowAccountLinkingIdentificationData
  | AuthflowCreateAuthenticatorData
  | AuthflowViewRecoveryCodeData
  | AuthflowFillFormData
  | AuthflowSelectOobOtpChannelsData
  | AuthflowVerifyOobOtpData
  | AuthflowCreatePasskeyData
  | AuthflowCreateTotpData
  | AuthflowNewPasswordData
  | AuthflowAccountRecoveryIdentificationData
  | AuthflowAccountRecoverySelectDestinationData
  | AuthflowAccountRecoveryVerifyCodeData
  | AuthflowFinishedData
  | AuthflowEmptyData
  | AuthflowUnknownData;

/**
 * The current step of a flow.
 *
 * @public
 */
export interface AuthflowAction {
  readonly type: AuthflowActionType;
  readonly identification?: AuthflowIdentification;
  readonly authentication?: AuthflowAuthentication;
  readonly data: AuthflowData;
  /** `action.data` as the server sent it, with every field. It cannot be modified. */
  readonly rawData: AuthflowJSONObject;
}
