import URL from "core-js-pure/features/url";
import { AuthgearError, ServerError } from "../error";
import { type _AuthflowStateContext } from "./context";
import {
  AuthflowFinishedState,
  AuthflowLoginLinkState,
  AuthflowState,
  type _AuthflowStateFields,
} from "./state";
import {
  type AuthflowAccountLinkingOption,
  type AuthflowAction,
  type AuthflowAuthenticationOption,
  type AuthflowBotProtection,
  type AuthflowCreateAuthenticatorOption,
  type AuthflowData,
  type AuthflowForm,
  type AuthflowFormField,
  type AuthflowIdentificationOption,
  type AuthflowJSONObject,
  type AuthflowPasswordPolicy,
  type AuthflowVerifyOobOtpData,
} from "./types";
import {
  _authflowDecodeDate,
  _authflowFreeze,
  bool,
  invalidResponse,
  isObject,
  num,
  obj,
  objectList,
  requiredStr,
  str,
  strList,
  type JSONObject,
} from "./json";

// Decodes the `result` of a response of the Authentication Flow API.
//
// It is written by hand rather than with a schema library, because the shape of `action.data`
// is chosen by `action.type` and `data.type` together, and some keys have a legacy twin.
// It never converts keys from snake case: the raw WebAuthn JSON must keep its keys.

/**
 * The `result` object of a parsed response body.
 *
 * @internal
 */
export function _decodeAuthflowResult(body: unknown): AuthflowJSONObject {
  if (!isObject(body) || !isObject(body["result"])) {
    throw new AuthgearError("invalid authentication flow response");
  }
  return _authflowFreeze(body["result"]);
}

/**
 * @internal
 */
// eslint-disable-next-line complexity
export function _decodeAuthflowState(
  result: unknown,
  context: _AuthflowStateContext
): AuthflowState {
  if (!isObject(result)) {
    throw new AuthgearError("invalid authentication flow response");
  }
  const frozen: JSONObject = _authflowFreeze(result);
  const fields: _AuthflowStateFields = {
    stateToken: requiredStr(frozen, "state_token"),
    type: str(frozen, "type") ?? "",
    name: str(frozen, "name") ?? "",
    action: decodeAction(obj(frozen, "action")),
    rawResult: frozen,
    context,
  };
  const data = fields.action.data;
  if (fields.action.type === "finished") {
    // Account recovery issues no code; every other flow does.
    const code = str(fields.action.rawData, "code");
    if (code === undefined && context.createdFlowType !== "account_recovery") {
      return invalidResponse("a finished flow has no code");
    }
    return new AuthflowFinishedState(fields, code);
  }
  if (
    data.type === "verify_oob_otp_data" &&
    data.otpForm === "link" &&
    data.websocketUrl !== undefined
  ) {
    if (!isValidURL(data.websocketUrl)) {
      return invalidResponse("invalid websocket_url");
    }
    return new AuthflowLoginLinkState(fields, data);
  }
  return new AuthflowState(fields);
}

/** The URL is only checked here; the login link wait connects to it. */
function isValidURL(text: string): boolean {
  try {
    return new URL(text).href !== "";
  } catch {
    return false;
  }
}

/** `action` is absent when the server's input pointer is the flow root. */
function decodeAction(action: JSONObject | undefined): AuthflowAction {
  if (action === undefined) {
    return Object.freeze({
      type: "",
      data: Object.freeze({ type: "empty" as const }),
      rawData: Object.freeze({}),
    });
  }
  const type = str(action, "type") ?? "";
  const rawData = obj(action, "data") ?? Object.freeze({});
  return Object.freeze({
    type,
    identification: str(action, "identification"),
    authentication: str(action, "authentication"),
    data: decodeData(type, rawData),
    rawData,
  });
}

/**
 * The shape is chosen in this order, because `data.type` alone cannot choose it:
 * a finished action first (its data has no `type`), then an absent `data.type`, then the known types.
 */
// eslint-disable-next-line complexity
function decodeData(actionType: string, data: JSONObject): AuthflowData {
  if (actionType === "finished") {
    return Object.freeze({
      type: "finished" as const,
      finishRedirectUri: str(data, "finish_redirect_uri"),
    });
  }
  const dataType = str(data, "type");
  if (dataType === undefined) {
    return Object.freeze({ type: "empty" as const });
  }
  switch (dataType) {
    case "identification_data":
      return Object.freeze({
        type: dataType,
        options: objectList(data, "options", decodeIdentificationOption),
      });
    case "authentication_data":
      return Object.freeze({
        type: dataType,
        options: objectList(data, "options", decodeAuthenticationOption),
        deviceTokenEnabled: bool(data, "device_token_enabled", false),
      });
    case "oauth_data":
      return Object.freeze({
        type: dataType,
        oauthProviderAlias:
          str(data, "oauth_provider_alias") ?? str(data, "alias"),
        oauthProviderType: str(data, "oauth_provider_type"),
        oauthAuthorizationUrl: str(data, "oauth_authorization_url"),
        wechatAppType: str(data, "wechat_app_type"),
        providerStatus: str(data, "provider_status"),
      });
    case "account_linking_identification_data":
      return Object.freeze({
        type: dataType,
        options: objectList(data, "options", decodeAccountLinkingOption),
      });
    case "create_authenticator_data":
      return Object.freeze({
        type: dataType,
        options: objectList(data, "options", decodeCreateAuthenticatorOption),
      });
    case "view_recovery_code_data":
      return Object.freeze({
        type: dataType,
        recoveryCodes: strList(data, "recovery_codes"),
      });
    case "fill_form_data": {
      const form = obj(data, "form");
      if (form === undefined) {
        return invalidResponse("missing form");
      }
      return Object.freeze({ type: dataType, form: decodeForm(form) });
    }
    case "select_oob_otp_channels_data":
      return Object.freeze({
        type: dataType,
        channels: strList(data, "channels"),
        maskedClaimValue: str(data, "masked_claim_value"),
      });
    case "verify_oob_otp_data":
      return decodeVerifyOobOtpData(data);
    case "create_passkey_data":
      return Object.freeze({
        type: dataType,
        creationOptions: obj(data, "creation_options"),
        allowDoNotAskAgain: bool(data, "allow_do_not_ask_again", false),
      });
    case "create_totp_data":
      return Object.freeze({
        type: dataType,
        secret: requiredStr(data, "secret"),
        otpauthUri: requiredStr(data, "otpauth_uri"),
      });
    case "new_password_data": {
      const policy = obj(data, "password_policy");
      return Object.freeze({
        type: dataType,
        passwordPolicy: policy === undefined ? undefined : decodePolicy(policy),
        maskedTarget: str(data, "masked_target"),
        forceChangeReason: str(data, "force_change_reason"),
      });
    }
    case "account_recovery_identification_data":
      return Object.freeze({
        type: dataType,
        options: objectList(data, "options", (o) =>
          Object.freeze({
            identification: requiredStr(o, "identification"),
            botProtection: decodeBotProtection(o),
          })
        ),
      });
    case "account_recovery_select_destination_data":
      return Object.freeze({
        type: dataType,
        options: objectList(data, "options", (o) =>
          Object.freeze({
            maskedDisplayName: requiredStr(o, "masked_display_name"),
            channel: requiredStr(o, "channel"),
            otpForm: requiredStr(o, "otp_form"),
          })
        ),
      });
    case "account_recovery_verify_code_data":
      return Object.freeze({
        type: dataType,
        maskedDisplayName: requiredStr(data, "masked_display_name"),
        channel: requiredStr(data, "channel"),
        otpForm: requiredStr(data, "otp_form"),
        codeLength: num(data, "code_length"),
        canResendAt: _authflowDecodeDate(requiredStr(data, "can_resend_at")),
        failedAttemptRateLimitExceeded: bool(
          data,
          "failed_attempt_rate_limit_exceeded",
          false
        ),
      });
    default:
      return Object.freeze({ type: "unknown" as const, rawType: dataType });
  }
}

function decodeVerifyOobOtpData(data: JSONObject): AuthflowVerifyOobOtpData {
  // The server always sends delivery_status, as "" when there is none.
  const status = str(data, "delivery_status") ?? "";
  const deliveryError = obj(data, "delivery_error");
  return Object.freeze({
    type: "verify_oob_otp_data" as const,
    channel: str(data, "channel"),
    otpForm: str(data, "otp_form"),
    websocketUrl: str(data, "websocket_url"),
    maskedClaimValue: str(data, "masked_claim_value"),
    codeLength: num(data, "code_length"),
    canResendAt: _authflowDecodeDate(requiredStr(data, "can_resend_at")),
    canCheck: bool(data, "can_check", false),
    failedAttemptRateLimitExceeded: bool(
      data,
      "failed_attempt_rate_limit_exceeded",
      false
    ),
    deliveryStatus: status === "" ? undefined : status,
    deliveryError:
      deliveryError === undefined
        ? undefined
        : new ServerError(
            requiredStr(deliveryError, "message"),
            requiredStr(deliveryError, "name"),
            requiredStr(deliveryError, "reason"),
            deliveryError["info"]
          ),
  });
}

function decodeBotProtection(o: JSONObject): AuthflowBotProtection | undefined {
  const b = obj(o, "bot_protection");
  if (b === undefined) {
    return undefined;
  }
  const provider = obj(b, "provider");
  return Object.freeze({
    enabled: bool(b, "enabled", false),
    providerType: provider === undefined ? undefined : str(provider, "type"),
  });
}

function decodePolicy(o: JSONObject): AuthflowPasswordPolicy {
  const history = obj(o, "history");
  return Object.freeze({
    minimumLength: num(o, "minimum_length"),
    uppercaseRequired: bool(o, "uppercase_required", false),
    lowercaseRequired: bool(o, "lowercase_required", false),
    alphabetRequired: bool(o, "alphabet_required", false),
    digitRequired: bool(o, "digit_required", false),
    symbolRequired: bool(o, "symbol_required", false),
    minimumZxcvbnScore: num(o, "minimum_zxcvbn_score"),
    history:
      history === undefined
        ? undefined
        : Object.freeze({
            enabled: bool(history, "enabled", false),
            size: num(history, "size"),
            days: num(history, "days"),
          }),
    excludedKeywords: strList(o, "excluded_keywords"),
  });
}

function decodeForm(o: JSONObject): AuthflowForm {
  return Object.freeze({
    name: str(o, "name"),
    fields: objectList(o, "fields", decodeFormField),
  });
}

function decodeFormField(o: JSONObject): AuthflowFormField {
  const constraints = obj(o, "constraints");
  return Object.freeze({
    key: requiredStr(o, "key"),
    type: requiredStr(o, "type"),
    required: bool(o, "required", false),
    value: o["value"],
    // Each option is an object, `{ "value": ... }`.
    options: objectList(o, "options", (v) => requiredStr(v, "value")),
    suggestions: strList(o, "suggestions"),
    constraints:
      constraints === undefined
        ? undefined
        : Object.freeze({
            minLength: num(constraints, "min_length"),
            maxLength: num(constraints, "max_length"),
            allowedCharacters:
              constraints["allowed_characters"] == null
                ? undefined
                : strList(constraints, "allowed_characters"),
            pattern: str(constraints, "pattern"),
            minimum: num(constraints, "minimum"),
            maximum: num(constraints, "maximum"),
          }),
  });
}

function decodeIdentificationOption(
  o: JSONObject
): AuthflowIdentificationOption {
  const form = obj(o, "form");
  return Object.freeze({
    identification: requiredStr(o, "identification"),
    botProtection: decodeBotProtection(o),
    // provider_type and alias are legacy twins of oauth_provider_type and oauth_provider_alias.
    oauthProviderType: str(o, "oauth_provider_type") ?? str(o, "provider_type"),
    oauthProviderAlias: str(o, "oauth_provider_alias") ?? str(o, "alias"),
    wechatAppType: str(o, "wechat_app_type"),
    providerStatus: str(o, "provider_status"),
    requestOptions: obj(o, "request_options"),
    serverName: str(o, "server_name"),
    displayName: str(o, "display_name"),
    userId: str(o, "user_id"),
    form: form === undefined ? undefined : decodeForm(form),
  });
}

function decodeAuthenticationOption(
  o: JSONObject
): AuthflowAuthenticationOption {
  return Object.freeze({
    authentication: requiredStr(o, "authentication"),
    botProtection: decodeBotProtection(o),
    otpForm: str(o, "otp_form"),
    maskedDisplayName: str(o, "masked_display_name"),
    channels: strList(o, "channels"),
    requestOptions: obj(o, "request_options"),
  });
}

function decodeCreateAuthenticatorOption(
  o: JSONObject
): AuthflowCreateAuthenticatorOption {
  const policy = obj(o, "password_policy");
  const target = obj(o, "target");
  return Object.freeze({
    authentication: requiredStr(o, "authentication"),
    botProtection: decodeBotProtection(o),
    otpForm: str(o, "otp_form"),
    channels: strList(o, "channels"),
    passwordPolicy: policy === undefined ? undefined : decodePolicy(policy),
    target:
      target === undefined
        ? undefined
        : Object.freeze({
            maskedDisplayName: requiredStr(target, "masked_display_name"),
            verificationRequired: bool(target, "verification_required", false),
          }),
  });
}

function decodeAccountLinkingOption(
  o: JSONObject
): AuthflowAccountLinkingOption {
  return Object.freeze({
    identification: requiredStr(o, "identification"),
    maskedDisplayName: str(o, "masked_display_name"),
    action: requiredStr(o, "action"),
    botProtection: decodeBotProtection(o),
    oauthProviderType: str(o, "oauth_provider_type") ?? str(o, "provider_type"),
    oauthProviderAlias: str(o, "oauth_provider_alias") ?? str(o, "alias"),
    providerStatus: str(o, "provider_status"),
  });
}
