import { WebContainer } from "./container";

describe("authorizeEndpoint responseType", () => {
  // authorizeEndpoint only reads sessionType and baseContainer, so call it
  // on a stub instead of a WebContainer, which needs window.
  const authorizeEndpoint = async (
    sessionType: "cookie" | "refresh_token",
    responseType?: "code" | "none"
  ) => {
    let actual: string | undefined;
    const baseContainer = {
      getAuthenticateScopes: () => ["openid"],
      authorizeEndpoint: async (o: { responseType: string }) => {
        actual = o.responseType;
        return "https://example.com";
      },
    };
    await WebContainer.prototype.authorizeEndpoint.call(
      { sessionType, baseContainer } as any,
      { redirectURI: "https://example.com/callback", responseType }
    );
    return actual;
  };

  it("defaults to none for cookie sessions", async () => {
    expect(await authorizeEndpoint("cookie")).toEqual("none");
  });

  it("defaults to code for refresh token sessions", async () => {
    expect(await authorizeEndpoint("refresh_token")).toEqual("code");
  });

  it("uses the given responseType for cookie sessions", async () => {
    expect(await authorizeEndpoint("cookie", "code")).toEqual("code");
  });

  it("uses the given responseType for refresh token sessions", async () => {
    expect(await authorizeEndpoint("refresh_token", "none")).toEqual("none");
  });
});
