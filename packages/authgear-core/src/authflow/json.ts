import { AuthgearError } from "../error";

// The readers read a decoded JSON object the way the Authentication Flow API writes it.
// An absent key and a null are the same.

export type JSONObject = Readonly<Record<string, unknown>>;

export function invalidResponse(detail: string): never {
  throw new AuthgearError(
    "unexpected response from the server: " +
      detail +
      ". Contact Authgear support."
  );
}

export function isObject(v: unknown): v is JSONObject {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * Makes every object and array in `json` unmodifiable, so a state never changes under the app.
 *
 * @internal
 */
export function _authflowFreeze<T>(json: T): T {
  if (Array.isArray(json)) {
    const copy: unknown[] = [];
    for (let i = 0; i < json.length; ++i) {
      copy.push(_authflowFreeze(json[i]));
    }
    return Object.freeze(copy) as unknown as T;
  }
  if (isObject(json)) {
    const copy: Record<string, unknown> = {};
    for (const key of Object.keys(json)) {
      copy[key] = _authflowFreeze(json[key]);
    }
    return Object.freeze(copy) as unknown as T;
  }
  return json;
}

export function str(o: JSONObject, key: string): string | undefined {
  const v = o[key];
  return typeof v === "string" ? v : undefined;
}

export function requiredStr(o: JSONObject, key: string): string {
  const v = str(o, key);
  if (v === undefined) {
    return invalidResponse("missing " + key);
  }
  return v;
}

export function bool(
  o: JSONObject,
  key: string,
  defaultValue: boolean
): boolean {
  const v = o[key];
  return typeof v === "boolean" ? v : defaultValue;
}

export function num(o: JSONObject, key: string): number | undefined {
  const v = o[key];
  return typeof v === "number" && isFinite(v) ? v : undefined;
}

export function obj(o: JSONObject, key: string): JSONObject | undefined {
  const v = o[key];
  return isObject(v) ? v : undefined;
}

export function strList(o: JSONObject, key: string): ReadonlyArray<string> {
  const v = o[key];
  if (!Array.isArray(v)) {
    return [];
  }
  const result: string[] = [];
  for (let i = 0; i < v.length; ++i) {
    if (typeof v[i] === "string") {
      result.push(v[i]);
    }
  }
  return Object.freeze(result);
}

export function objectList<T>(
  o: JSONObject,
  key: string,
  decode: (item: JSONObject) => T
): ReadonlyArray<T> {
  const v = o[key];
  if (!Array.isArray(v)) {
    return [];
  }
  const result: T[] = [];
  for (let i = 0; i < v.length; ++i) {
    const item = v[i];
    if (!isObject(item)) {
      return invalidResponse(key + " has an item that is not an object");
    }
    result.push(decode(item));
  }
  return Object.freeze(result);
}

const RFC3339 =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(Z|[+-]\d{2}:\d{2})$/;

/**
 * Parses the RFC 3339 time of the server by hand: `new Date(string)` of an old browser,
 * which the bundles still target, reads fractions and offsets differently, and `Date.UTC`
 * reads the years 0 to 99 as 1900 to 1999, but the server sends `0001-01-01T00:00:00Z` for an unset time.
 *
 * @internal
 */
export function _authflowDecodeDate(text: string): Date {
  const m = RFC3339.exec(text);
  if (m == null) {
    return invalidResponse("invalid time");
  }
  const year = parseInt(m[1], 10);
  const month = parseInt(m[2], 10);
  const day = parseInt(m[3], 10);
  const hour = parseInt(m[4], 10);
  const minute = parseInt(m[5], 10);
  const second = parseInt(m[6], 10);
  // Digits beyond milliseconds are cut.
  const fraction = m[7] as string | undefined;
  const millisecond =
    fraction === undefined
      ? 0
      : parseInt((fraction + "00").substring(0, 3), 10);
  const d = new Date(0);
  d.setUTCFullYear(year, month - 1, day);
  d.setUTCHours(hour, minute, second, millisecond);
  if (
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    return invalidResponse("invalid time");
  }
  if (m[8] !== "Z") {
    const sign = m[8].charAt(0) === "-" ? -1 : 1;
    const offsetHours = parseInt(m[8].substring(1, 3), 10);
    const offsetMinutes = parseInt(m[8].substring(4, 6), 10);
    d.setTime(d.getTime() - sign * (offsetHours * 60 + offsetMinutes) * 60000);
  }
  return d;
}
