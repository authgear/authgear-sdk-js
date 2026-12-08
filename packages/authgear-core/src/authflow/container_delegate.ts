import { type _BaseAPIClient } from "../client";
import { type _BaseContainer } from "../container";
import {
  SessionStateChangeReason,
  type UserInfo,
  type _OIDCTokenRequest,
} from "../types";
import { type _AuthflowDelegate } from "./delegate";

/**
 * What differs between the containers.
 *
 * @internal
 */
export interface _ContainerAuthflowAdapter {
  platform?: () => string | undefined;
  checkTokenFlowSupported?: () => void;
  computeDPoPJKT: () => Promise<string | null>;
  makeAnonymousPromotionLoginHint: () => Promise<string | undefined>;
  /** `x_device_info` on native. */
  tokenRequestExtras: () => Promise<Partial<_OIDCTokenRequest>>;
  /** After a session is saved: `disableBiometric()` on native. */
  didAuthenticate: () => Promise<void>;
  /** After a promotion: deletes the anonymous key on React Native. */
  didPromote: () => Promise<void>;
}

/**
 * The delegate of the three containers, which differ in five small things only.
 *
 * @internal
 */
export class _ContainerAuthflowDelegate implements _AuthflowDelegate {
  private baseContainer: _BaseContainer<_BaseAPIClient>;
  private adapter: _ContainerAuthflowAdapter;

  constructor(
    baseContainer: _BaseContainer<_BaseAPIClient>,
    adapter: _ContainerAuthflowAdapter
  ) {
    this.baseContainer = baseContainer;
    this.adapter = adapter;
  }

  get name(): string {
    return this.baseContainer.name;
  }

  get clientID(): string | undefined {
    return this.baseContainer.clientID;
  }

  get idTokenHint(): string | undefined {
    return this.baseContainer.getIDTokenHint();
  }

  get platform(): string | undefined {
    return this.adapter.platform?.();
  }

  resolveResource(resource: string | undefined): string | undefined {
    return this.baseContainer.resolveResource(resource);
  }

  resolveScopes(scopes: string[] | undefined): string[] | undefined {
    return this.baseContainer.resolveScopes(scopes);
  }

  getAuthenticateScopes(additionalScopes: string[] | undefined): string[] {
    return this.baseContainer.getAuthenticateScopes({
      requestOfflineAccess: true,
      additionalScopes,
    });
  }

  getReauthenticateScopes(additionalScopes: string[] | undefined): string[] {
    return this.baseContainer.getReauthenticateScopes(additionalScopes);
  }

  checkTokenFlowSupported(): void {
    this.adapter.checkTokenFlowSupported?.();
  }

  async newCodeVerifier(): Promise<{ verifier: string; challenge: string }> {
    return this.baseContainer._delegate._setupCodeVerifier();
  }

  async computeDPoPJKT(): Promise<string | null> {
    return this.adapter.computeDPoPJKT();
  }

  async makeAnonymousPromotionLoginHint(): Promise<string | undefined> {
    return this.adapter.makeAnonymousPromotionLoginHint();
  }

  async pushedAuthorizationRequest(
    body: string
  ): Promise<{ request_uri: string }> {
    return this.baseContainer.apiClient._pushedAuthorizationRequest(body);
  }

  async authflowRequest(path: string, body: string): Promise<unknown> {
    return this.baseContainer.apiClient._authflowRequest(path, body);
  }

  async exchangeCode(code: string, codeVerifier: string): Promise<UserInfo> {
    const { userInfo, tokenResponse } = await this.baseContainer._exchangeCode({
      code,
      codeVerifier,
      tokenRequest: await this.adapter.tokenRequestExtras(),
    });
    await this.baseContainer._persistTokenResponse(
      tokenResponse,
      SessionStateChangeReason.Authenticated
    );
    await this.adapter.didAuthenticate();
    return userInfo;
  }

  async exchangeCodeForReauthentication(
    code: string,
    codeVerifier: string
  ): Promise<UserInfo> {
    return this.baseContainer._exchangeCodeForReauthentication({
      code,
      codeVerifier,
      tokenRequest: await this.adapter.tokenRequestExtras(),
    });
  }

  async didPromote(): Promise<void> {
    return this.adapter.didPromote();
  }
}
