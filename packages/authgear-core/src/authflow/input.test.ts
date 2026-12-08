import { AuthgearError } from "../error";
import { _checkAuthflowInput } from "./input";

describe("_checkAuthflowInput", () => {
  it("accepts every JSON value", () => {
    const input = _checkAuthflowInput({
      s: "text",
      b: true,
      n: null,
      i: 1,
      d: 1.5,
      list: [1, "a", null, true],
      map: { k: "v" },
    });
    expect(JSON.stringify(input)).toEqual(
      '{"s":"text","b":true,"n":null,"i":1,"d":1.5,"list":[1,"a",null,true],"map":{"k":"v"}}'
    );
  });

  it("leaves out an undefined property, as JSON.stringify does", () => {
    expect(
      JSON.stringify(
        _checkAuthflowInput({ a: 1, b: undefined, c: { d: undefined } })
      )
    ).toEqual('{"a":1,"c":{}}');
  });

  it("rejects undefined in an array", () => {
    expect(() => _checkAuthflowInput({ a: [1, undefined] })).toThrow(
      AuthgearError
    );
  });

  it("accepts a frozen object, such as the raw WebAuthn JSON of a state", () => {
    const raw = Object.freeze({ challenge: "abc", list: Object.freeze([1]) });
    expect(JSON.stringify(_checkAuthflowInput({ raw }))).toEqual(
      '{"raw":{"challenge":"abc","list":[1]}}'
    );
  });

  it("returns a copy that a later change of the source does not reach", () => {
    const list = [1];
    const source: any = { list };
    const input = _checkAuthflowInput(source);
    list.push(2);
    source.x = 1;
    expect(JSON.stringify(input)).toEqual('{"list":[1]}');
    expect(input).not.toBe(source);
  });

  it("rejects a value that is not JSON, naming the type and not the value", () => {
    class Custom {
      x = 1;
    }
    const bad: [unknown, string][] = [
      [new Date(0), "Date"],
      [() => 1, "function"],
      [new Map(), "Map"],
      [new Custom(), "Custom"],
      [Symbol("s"), "symbol"],
      [NaN, "number"],
      [Infinity, "number"],
    ];
    for (const [value, name] of bad) {
      try {
        _checkAuthflowInput({ k: "SECRET", v: value });
        throw new Error("must throw");
      } catch (e: any) {
        expect(e).toBeInstanceOf(AuthgearError);
        expect(e.message).toContain("value of type " + name);
        expect(e.message).not.toContain("SECRET");
      }
    }
  });

  it("rejects a bigint", () => {
    // eslint-disable-next-line no-undef
    expect(() => _checkAuthflowInput({ k: BigInt(1) })).toThrow(AuthgearError);
  });

  it("rejects a cycle", () => {
    const a: any = {};
    a.self = a;
    expect(() => _checkAuthflowInput(a)).toThrow(AuthgearError);
    const list: any[] = [];
    list.push(list);
    expect(() => _checkAuthflowInput({ list })).toThrow(AuthgearError);
  });

  it("must be an object at the top", () => {
    expect(() => _checkAuthflowInput([] as any)).toThrow(AuthgearError);
    expect(() => _checkAuthflowInput(null as any)).toThrow(AuthgearError);
    expect(() => _checkAuthflowInput("x" as any)).toThrow(AuthgearError);
  });
});
