import { type _AuthflowDelegate } from "./delegate";
import { type AuthflowType } from "./types";

/**
 * What a state carries so that it can send its own requests.
 *
 * @internal
 */
export interface _AuthflowStateContext {
  readonly delegate: _AuthflowDelegate;
  /** The flow type the SDK created the flow with. A signup_login flow's `type` changes as it runs; this does not. */
  readonly createdFlowType: AuthflowType;
  /** Absent for an account recovery flow. */
  readonly codeVerifier?: string;
}
