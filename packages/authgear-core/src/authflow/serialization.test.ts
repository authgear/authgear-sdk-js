import { AuthflowInvalidSerializedStateError } from "../error";
import { FakeDelegate } from "./test_support";
import { _decodeAuthflowResult, _decodeAuthflowState } from "./decoder";
import {
  _parseSerializedAuthflowState,
  _serializeAuthflowState,
} from "./serialization";
import {
  AuthflowFinishedState,
  AuthflowLoginLinkState,
  AuthflowState,
} from "./state";

const plain =
  '{"state_token":"t1","type":"login","name":"n","action":{"type":"identify","identification":"email","data":{"type":"identification_data","options":[{"identification":"email"}]}}}';
const link =
  '{"state_token":"t2","type":"login","name":"n","action":{"type":"authenticate","data":{"type":"verify_oob_otp_data","otp_form":"link","websocket_url":"ws://localhost/ws?channel=a","can_resend_at":"2026-12-08T03:04:05Z","can_check":false,"delivery_status":""}}}';
const finished =
  '{"state_token":"t3","type":"login","name":"n","action":{"type":"finished","data":{"code":"c1"}}}';

function roundTrip(resultJson: string, flowType: string): AuthflowState {
  const result = _decodeAuthflowResult({ result: JSON.parse(resultJson) });
  const text = _serializeAuthflowState(
    result,
    "container",
    flowType,
    flowType === "account_recovery" ? undefined : "verifier"
  );
  const saved = _parseSerializedAuthflowState(text);
  expect(saved.containerName).toEqual("container");
  expect(saved.createdFlowType).toEqual(flowType);
  expect(saved.codeVerifier).toEqual(
    flowType === "account_recovery" ? undefined : "verifier"
  );
  return _decodeAuthflowState(saved.result, {
    delegate: Object.assign(new FakeDelegate(), { name: "container" }),
    createdFlowType: flowType,
    codeVerifier: saved.codeVerifier,
  });
}

describe("serialization", () => {
  it("round trips a plain state", () => {
    const restored = roundTrip(plain, "login");
    expect(restored.constructor).toBe(AuthflowState);
    expect(restored.stateToken).toEqual("t1");
    expect(restored.name).toEqual("n");
    expect(restored.action.type).toEqual("identify");
    expect(restored.action.rawData).toEqual(JSON.parse(plain).action.data);
  });

  it("round trips a login link state and a finished state as the same class", () => {
    expect(roundTrip(link, "login")).toBeInstanceOf(AuthflowLoginLinkState);
    const s = roundTrip(finished, "login");
    expect(s).toBeInstanceOf(AuthflowFinishedState);
    expect((s as AuthflowFinishedState)._code).toEqual("c1");
  });

  it("round trips a finished account recovery state", () => {
    const s = roundTrip(
      '{"state_token":"t","type":"account_recovery","name":"n","action":{"type":"finished","data":{}}}',
      "account_recovery"
    );
    expect(s).toBeInstanceOf(AuthflowFinishedState);
  });

  it("writes the keys in order, and no code_verifier for account recovery", () => {
    const result = _decodeAuthflowResult({
      result: { state_token: "t", type: "login" },
    });
    for (const type of [
      "signup",
      "promote",
      "login",
      "signup_login",
      "reauth",
    ]) {
      expect(_serializeAuthflowState(result, "c", type, "v")).toEqual(
        `{"version":1,"container":"c","created_flow_type":"${type}","code_verifier":"v","result":{"state_token":"t","type":"login"}}`
      );
    }
    expect(
      _serializeAuthflowState(result, "c", "account_recovery", undefined)
    ).toEqual(
      '{"version":1,"container":"c","created_flow_type":"account_recovery","result":{"state_token":"t","type":"login"}}'
    );
  });

  it("rejects a string that cannot be read", () => {
    const bad = [
      "",
      "{}",
      "[]",
      "nope",
      '{"version":2,"container":"c","created_flow_type":"login","code_verifier":"v","result":{}}',
      '{"version":1,"container":"c","created_flow_type":"login","code_verifier":"v"}',
      '{"version":1,"container":"c","created_flow_type":"login","code_verifier":"v","result":1}',
      '{"version":1,"container":"c","created_flow_type":"nope","code_verifier":"v","result":{}}',
      '{"version":1,"container":"c","created_flow_type":"login","result":{}}',
      '{"version":1,"container":1,"created_flow_type":"login","code_verifier":"v","result":{}}',
      '{"version":1,"container":"c","created_flow_type":"login","code_verifier":1,"result":{}}',
      '{"version":1,"container":"c","created_flow_type":"login","code_verifier":null,"result":{}}',
    ];
    for (const text of bad) {
      expect(() => _parseSerializedAuthflowState(text)).toThrow(
        AuthflowInvalidSerializedStateError
      );
    }
  });
});
