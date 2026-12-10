import { _authflowLinkCode } from "./link";

describe("_authflowLinkCode", () => {
  it("reads a code", () => {
    expect(_authflowLinkCode("https://example.com/reset?code=ABC123")).toEqual(
      "ABC123"
    );
    expect(
      _authflowLinkCode("https://example.com/reset?x=1&code=ABC123&y=2")
    ).toEqual("ABC123");
  });

  it("reads a + as a space and %2B as a plus", () => {
    expect(_authflowLinkCode("https://example.com/p?code=a+b%2Bc")).toEqual(
      "a b+c"
    );
  });

  it("reads a non-ASCII code", () => {
    expect(_authflowLinkCode("https://example.com/p?code=%E4%BD%A0")).toEqual(
      "你"
    );
  });

  it("uses the first non-empty code", () => {
    expect(
      _authflowLinkCode("https://example.com/p?code=&code=second")
    ).toEqual("second");
  });

  it("has no code", () => {
    expect(_authflowLinkCode("https://example.com/p")).toBeUndefined();
    expect(_authflowLinkCode("https://example.com/p?x=1")).toBeUndefined();
    expect(_authflowLinkCode("https://example.com/p?code")).toBeUndefined();
    expect(_authflowLinkCode("https://example.com/p?code=")).toBeUndefined();
  });

  it("does not read the fragment", () => {
    expect(_authflowLinkCode("https://example.com/p#code=abc")).toBeUndefined();
  });

  it("keeps a malformed escape as text, and the server rejects the code", () => {
    expect(_authflowLinkCode("https://example.com/p?code=a%zzb")).toEqual(
      "a%zzb"
    );
  });

  it("has no code for a string that is not a URL", () => {
    expect(_authflowLinkCode("a b")).toBeUndefined();
    expect(_authflowLinkCode("")).toBeUndefined();
  });
});
