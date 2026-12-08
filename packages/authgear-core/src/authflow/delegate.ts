/**
 * What `Authflow` and an `AuthflowState` use of the container, so a test can fake it. The containers implement it.
 *
 * @internal
 */
export interface _AuthflowDelegate {
  /** The container name. */
  readonly name: string;
}
