import { AuthgearError } from "../error";

/**
 * The input of a step: a JSON object. The fields are those of the Authentication Flow API.
 *
 * @public
 */
export type AuthflowInput = Record<string, unknown>;

function typeName(v: unknown): string {
  if (typeof v === "object" && v !== null) {
    const proto = Object.getPrototypeOf(v);
    const ctor = proto == null ? undefined : proto.constructor;
    if (ctor != null && typeof ctor.name === "string" && ctor.name !== "") {
      return ctor.name;
    }
  }
  return typeof v;
}

function unsupported(v: unknown): AuthgearError {
  return new AuthgearError(
    "AuthflowInput does not accept a value of type " +
      typeName(v) +
      ". Use string, number, boolean, null, an array or a plain object."
  );
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  if (typeof v !== "object" || v === null) {
    return false;
  }
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

// eslint-disable-next-line complexity
function copyValue(v: unknown, seen: unknown[]): unknown {
  if (v === null || typeof v === "string" || typeof v === "boolean") {
    return v;
  }
  if (typeof v === "number") {
    if (!isFinite(v)) {
      throw unsupported(v);
    }
    return v;
  }
  if (Array.isArray(v)) {
    if (seen.indexOf(v) >= 0) {
      throw unsupported(v);
    }
    const next = seen.concat([v]);
    const copy: unknown[] = [];
    for (let i = 0; i < v.length; ++i) {
      // undefined in an array has no JSON form, unlike an absent property.
      if (v[i] === undefined) {
        throw unsupported(v[i]);
      }
      copy.push(copyValue(v[i], next));
    }
    return copy;
  }
  if (isPlainObject(v)) {
    return copyObject(v, seen);
  }
  throw unsupported(v);
}

function copyObject(
  o: Record<string, unknown>,
  seen: unknown[]
): Record<string, unknown> {
  if (seen.indexOf(o) >= 0) {
    throw unsupported(o);
  }
  const next = seen.concat([o]);
  const copy: Record<string, unknown> = {};
  for (const key of Object.keys(o)) {
    // An undefined property is left out, as JSON.stringify does.
    if (o[key] !== undefined) {
      copy[key] = copyValue(o[key], next);
    }
  }
  return copy;
}

/**
 * Checks that `input` is JSON and returns a copy to send, so a mistake fails at the call that caused it
 * and a later change of the app's object does not change what is sent.
 * It throws AuthgearError for a value that is not JSON.
 *
 * @internal
 */
export function _checkAuthflowInput(input: AuthflowInput): AuthflowInput {
  if (!isPlainObject(input)) {
    throw unsupported(input);
  }
  return copyObject(input, []);
}
