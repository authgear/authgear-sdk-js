import { AuthflowInvalidSerializedStateError } from "../error";
import { isObject, type JSONObject } from "./json";
import { type AuthflowType } from "./types";

const FLOW_TYPES = [
  "signup",
  "promote",
  "login",
  "signup_login",
  "reauth",
  "account_recovery",
];

/**
 * The string `AuthflowState.serialize()` returns. The format is the one of the iOS, Android and Flutter SDKs.
 *
 * @internal
 */
export function _serializeAuthflowState(
  rawResult: JSONObject,
  containerName: string,
  createdFlowType: AuthflowType,
  codeVerifier: string | undefined
): string {
  // The key order is part of the format.
  const saved: Record<string, unknown> = {
    version: 1,
    container: containerName,
    created_flow_type: createdFlowType,
  };
  if (codeVerifier !== undefined) {
    saved["code_verifier"] = codeVerifier;
  }
  saved["result"] = rawResult;
  return JSON.stringify(saved);
}

/**
 * @internal
 */
export interface _SerializedAuthflowState {
  containerName: string;
  createdFlowType: AuthflowType;
  codeVerifier?: string;
  result: JSONObject;
}

/**
 * @internal
 */
// eslint-disable-next-line complexity
export function _parseSerializedAuthflowState(
  text: string
): _SerializedAuthflowState {
  const invalid = () =>
    new AuthflowInvalidSerializedStateError(
      "The saved state cannot be read. Start a new flow."
    );
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (e: unknown) {
    if (e instanceof SyntaxError) {
      throw invalid();
    }
    throw e;
  }
  if (!isObject(json) || json["version"] !== 1) {
    throw invalid();
  }
  const container = json["container"];
  const created = json["created_flow_type"];
  const verifier = json["code_verifier"];
  const result = json["result"];
  if (
    typeof container !== "string" ||
    typeof created !== "string" ||
    FLOW_TYPES.indexOf(created) < 0 ||
    (verifier !== undefined && typeof verifier !== "string") ||
    !isObject(result)
  ) {
    throw invalid();
  }
  if (created !== "account_recovery" && verifier === undefined) {
    throw invalid();
  }
  return {
    containerName: container,
    createdFlowType: created,
    codeVerifier: verifier,
    result,
  };
}
