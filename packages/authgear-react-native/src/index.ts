/* global fetch, Request */
import URL from "core-js-pure/features/url";
import {
  _BaseAPIClient,
  ContainerOptions,
  TokenStorage,
  _BaseContainer,
  UserInfo,
  OAuthError,
  _ContainerStorage,
  _encodeUTF8,
  _base64URLEncode,
  SessionState,
  SessionStateChangeReason,
  AuthgearError,
  Authflow,
  _ContainerAuthflowDelegate,
  CancelError,
  Page,
  PromptOption,
  SettingsAction,
  type InterAppSharedStorage,
  _OIDCAuthenticationRequest,
  DPoPProvider,
  DefaultDPoPProvider,
} from "@authgear/core";
import { Platform } from "react-native";
import {
  PersistentContainerStorage,
  PersistentInterAppSharedStorage,
  PersistentTokenStorage,
} from "./storage";
import { generateCodeVerifier, computeCodeChallenge } from "./pkce";
import {
  createBiometricPrivateKey,
  checkBiometricSupported,
  removeBiometricPrivateKey,
  signWithBiometricPrivateKey,
  generateUUID,
  getDeviceInfo,
  createDPoPPrivateKey,
  signWithDPoPPrivateKey,
  checkDPoPPrivateKey,
  computeDPoPJKT,
  checkDPoPSupported,
} from "./nativemodule";
import {
  AuthenticateAnonymouslyOptions,
  AuthenticateBiometricOptions,
  BiometricOptions,
  ReactNativeContainerDelegate,
  AuthenticateOptions,
  ReauthenticateOptions,
  PromoteOptions,
  SettingOptions,
  AuthenticateResult,
  ReauthenticateResult,
  SettingsActionOptions,
  PreAuthenticatedURLOptions,
  _InternalSettingsActionOptions,
} from "./types";
import { getAnonymousJWK, signAnonymousJWT } from "./jwt";
import { BiometricPrivateKeyNotFoundError } from "./error";
import {
  UIImplementation,
  DeviceBrowserUIImplementation,
} from "./ui_implementation";
export * from "@authgear/core";
export * from "./types";
export * from "./storage";
export {
  BiometricPrivateKeyNotFoundError,
  BiometricNotSupportedOrPermissionDeniedError,
  BiometricNoPasscodeError,
  BiometricNoEnrollmentError,
  BiometricLockoutError,
} from "./error";
export * from "./ui_implementation";

/**
 * ConfigureOptions is options for configuring the Authgear SDK container.
 *
 * @public
 */
export interface ConfigureOptions {
  /**
   * The OAuth client ID. You may find this value in Authgear Portal (Your project \> Applications).
   */
  clientID: string;
  /**
   * The endpoint. You may find this value in Authgear Portal (Your project \> Applications).
   */
  endpoint: string;

  /**
   * An implementation of TokenStorage.
   */
  tokenStorage?: TokenStorage;

  /**
   * Single-sign-on (SSO) is defined as login once, logged in all apps.
   * When isSSOEnabled is true, users only need to enter their authentication credentials once.
   * When the user login the second app, they will see the continue screen so that they can log in with just a click.
   * Logout from one app will also logout from all the apps.
   * @defaultValue false
   */
  isSSOEnabled?: boolean;

  /**
   * When preAuthenticatedURLEnabled is true, native apps can share session with a web browser.
   * @defaultValue false
   */
  preAuthenticatedURLEnabled?: boolean;

  /**
   * The implementation of UIImplementation.
   */
  uiImplementation?: UIImplementation;

  /*
   * Override the fetch() function the SDK uses to access the endpoint.
   * If this is not specified, the global fetch() function is used.
   * Note that the fetch() function IS NOT used in the UIImplementation,
   * it is only used to access endpoints like the Token endpoint.
   * For example, you want to provide a custom fetch() function to include additional headers
   * in all requests that are sent to your self-hosted deployment.
   */
  fetch?: typeof fetch;

  /**
   * Default resource indicator (RFC 8707) for authenticate(), promoteAnonymousUser(), authenticateAnonymously(), authenticateBiometric() and makePreAuthenticatedURL().
   * It is used only when the call does not specify its own `resource`, which replaces this default.
   */
  resource?: string;

  /**
   * Default scopes of the API Resource given in `resource`, used by authenticate(), promoteAnonymousUser(), authenticateAnonymously() and authenticateBiometric().
   * They are used only when the call does not specify its own `scopes`, which replaces this default.
   *
   * They are always merged with the scopes required by the SDK.
   */
  scopes?: string[];
}

async function getXDeviceInfo(): Promise<string> {
  const deviceInfo = await getDeviceInfo();
  const deviceInfoJSON = JSON.stringify(deviceInfo);
  const xDeviceInfo = _base64URLEncode(_encodeUTF8(deviceInfoJSON));
  return xDeviceInfo;
}

/**
 * ReactNativeContainer is the entrypoint of the SDK.
 * An instance of a container allows the user to authenticate, reauthenticate, etc.
 *
 * Every container has a name.
 * The default name of a container is `default`.
 * If your app supports multi login sessions, you can use multiple containers with different names.
 * You are responsible for managing the list of names in this case.
 *
 * @public
 */
export class ReactNativeContainer {
  /**
   * @internal
   */
  baseContainer: _BaseContainer<_BaseAPIClient>;

  /**
   * @internal
   */
  storage: _ContainerStorage;

  /**
   * implements _BaseContainerDelegate
   *
   * @internal
   */
  tokenStorage: TokenStorage;

  /**
   * implements _BaseContainerDelegate
   *
   * @internal
   */
  sharedStorage: InterAppSharedStorage;

  /**
   * @internal
   */
  uiImplementation: UIImplementation;

  private dpopProvider: DPoPProvider;

  /**
   * Delegation for customizing the behavior of your application.
   * You can implement your own delegation and the container will evaluate them if needed.
   *
   * @public
   */
  delegate?: ReactNativeContainerDelegate;

  /**
   * The name of the container. The name is used as the namespace of `TokenStorage`.
   * One use case is to use multiple containers with different names to support signing in multiple accounts.
   * @defaultValue "default"
   *
   * @public
   */
  public get name(): string {
    return this.baseContainer.name;
  }

  public set name(name: string) {
    this.baseContainer.name = name;
  }

  /**
   * OIDC client ID
   *
   * @public
   */
  public get clientID(): string | undefined {
    return this.baseContainer.clientID;
  }

  public set clientID(clientID: string | undefined) {
    this.baseContainer.clientID = clientID;
  }

  /**
   * Is SSO enabled
   *
   * @public
   */
  public get isSSOEnabled(): boolean {
    return this.baseContainer.isSSOEnabled;
  }

  public set isSSOEnabled(isSSOEnabled: boolean) {
    this.baseContainer.isSSOEnabled = isSSOEnabled;
  }

  /**
   * Is Pre Authenticated URL enabled
   *
   * @public
   */
  public get preAuthenticatedURLEnabled(): boolean {
    return this.baseContainer.preAuthenticatedURLEnabled;
  }

  public set preAuthenticatedURLEnabled(preAuthenticatedURLEnabled: boolean) {
    this.baseContainer.preAuthenticatedURLEnabled = preAuthenticatedURLEnabled;
  }

  /**
   * The current SessionState of this container.
   *
   * @public
   */
  public get sessionState(): SessionState {
    return this.baseContainer.sessionState;
  }

  public set sessionState(sessionState: SessionState) {
    this.baseContainer.sessionState = sessionState;
  }

  /**
   * The access token of this container.
   *
   * @public
   */
  public get accessToken(): string | undefined {
    return this.baseContainer.accessToken;
  }

  public set accessToken(accessToken: string | undefined) {
    this.baseContainer.accessToken = accessToken;
  }

  /**
   * Runs an Authentication Flow with your own UI instead of AuthUI.
   *
   * @public
   */
  readonly authflow: Authflow;

  constructor(options?: ContainerOptions) {
    const o = {
      ...options,
    } as ContainerOptions;

    const sharedStorage = new PersistentInterAppSharedStorage();
    const namespaceGetter = () => this.baseContainer.name;
    const dpopProvider = new DefaultDPoPProvider({
      getNamespace: namespaceGetter,
      sharedStorage,
      plugin: {
        generateUUID,
        checkDPoPSupported,
        createDPoPPrivateKey,
        signWithDPoPPrivateKey,
        checkDPoPPrivateKey,
        computeDPoPJKT,
      },
    });

    this.dpopProvider = dpopProvider;
    const apiClient = new _BaseAPIClient({
      fetch: fetch,
      Request: Request,
      dpopProvider: dpopProvider,
    });

    this.baseContainer = new _BaseContainer<_BaseAPIClient>(o, apiClient, this);
    this.baseContainer.apiClient._delegate = this;

    this.storage = new PersistentContainerStorage();
    this.tokenStorage = new PersistentTokenStorage();
    this.sharedStorage = sharedStorage;
    this.uiImplementation = new DeviceBrowserUIImplementation();

    this.authflow = new Authflow(
      new _ContainerAuthflowDelegate(this.baseContainer, {
        platform: () => Platform.OS,
        computeDPoPJKT: async () => this.dpopProvider.computeJKT(),
        makeAnonymousPromotionLoginHint: async () =>
          this._makeAnonymousPromotionLoginHint(),
        tokenRequestExtras: async () => ({
          x_device_info: await getXDeviceInfo(),
        }),
        didAuthenticate: async () => this.disableBiometric(),
        didPromote: async () => this.storage.delAnonymousKeyID(this.name),
      })
    );
  }

  /**
   * implements _APIClientDelegate
   *
   * @internal
   */
  getAccessToken(): string | undefined {
    return this.baseContainer.accessToken;
  }

  /**
   * implements _APIClientDelegate
   *
   * @internal
   */
  shouldRefreshAccessToken(): boolean {
    return this.baseContainer.shouldRefreshAccessToken();
  }

  /**
   * implements _BaseContainerDelegate
   *
   * @internal
   */
  onSessionStateChange(
    reason: SessionStateChangeReason,
    error?: unknown
  ): void {
    this.delegate?.onSessionStateChange(this, reason, error);
  }

  /**
   * getIDTokenHint() returns the ID token for the OIDC id_token_hint parameter.
   *
   * @public
   */
  getIDTokenHint(): string | undefined {
    return this.baseContainer.getIDTokenHint();
  }

  /**
   * canReauthenticate() reports whether the current user can reauthenticate.
   * The information comes from the ID token and the ID token is NOT verified.
   *
   * @public
   */
  canReauthenticate(): boolean {
    return this.baseContainer.canReauthenticate();
  }

  /**
   * getAuthTime() reports the last time the user was authenticated.
   * The information comes from the ID token and the ID token is NOT verified.
   *
   * @public
   */
  getAuthTime(): Date | undefined {
    return this.baseContainer.getAuthTime();
  }

  /**
   * refreshIDToken() asks the server to issue an ID token with latest claims.
   * After refreshing, getIDTokenHint() and canReauthenticate() may return up-to-date value.
   *
   * @public
   */
  async refreshIDToken(): Promise<void> {
    await this.refreshAccessTokenIfNeeded();
    return this.baseContainer.refreshIDToken();
  }

  /**
   * configure() configures the container with the client ID and the endpoint.
   * It also does local IO to retrieve the refresh token.
   * It only obtains the refresh token locally and no network call will
   * be triggered. So the session state maybe outdated for some reason, e.g.
   * user session is revoked. fetchUserInfo should be called to obtain the
   * latest user session state.
   *
   * configure() can be called more than once if it failed.
   * Otherwise, it is NOT recommended to call it more than once.
   *
   * @public
   */
  async configure(options: ConfigureOptions): Promise<void> {
    this.isSSOEnabled = options.isSSOEnabled ?? false;
    this.baseContainer.defaultResource = options.resource;
    this.baseContainer.defaultScopes = options.scopes;
    this.preAuthenticatedURLEnabled =
      options.preAuthenticatedURLEnabled ?? false;
    if (options.tokenStorage != null) {
      this.tokenStorage = options.tokenStorage;
    } else {
      this.tokenStorage = new PersistentTokenStorage();
    }
    if (options.uiImplementation != null) {
      this.uiImplementation = options.uiImplementation;
    } else {
      this.uiImplementation = new DeviceBrowserUIImplementation();
    }

    // TODO: verify if we need to support configure for second time
    // and guard if initialized
    const refreshToken = await this.tokenStorage.getRefreshToken(this.name);

    this.clientID = options.clientID;
    this.baseContainer.apiClient._fetch = options.fetch ?? fetch;
    this.baseContainer.apiClient.endpoint = options.endpoint;
    this.baseContainer.refreshToken = refreshToken ?? undefined;
    this.baseContainer.accessToken = undefined;

    if (this.baseContainer.refreshToken != null) {
      // consider user as logged in if refresh token is available
      this.baseContainer._updateSessionState(
        SessionState.Authenticated,
        SessionStateChangeReason.FoundToken
      );
    } else {
      this.baseContainer._updateSessionState(
        SessionState.NoSession,
        SessionStateChangeReason.NoToken
      );
    }
  }

  /**
   * implements _BaseContainerDelegate
   *
   * @internal
   */
  // eslint-disable-next-line class-methods-use-this
  async _setupCodeVerifier(): Promise<{ verifier: string; challenge: string }> {
    const codeVerifier = await generateCodeVerifier();
    const codeChallenge = await computeCodeChallenge(codeVerifier);
    return {
      verifier: codeVerifier,
      challenge: codeChallenge,
    };
  }

  /**
   * authenticate() starts the authentication process in a {@link UIImplementation}.
   * After authentication, the {@link UIImplementation} will be closed and the user is logged in.
   * After this method resolves, biometric authentication is disabled.
   * Call enableBiometric() again to enable biometric authentication for the new signed in user.
   *
   * You can refer to {@link AuthenticateOptions} for more customization.
   *
   * @public
   */
  async authenticate(
    options: AuthenticateOptions
  ): Promise<AuthenticateResult> {
    const platform = Platform.OS;
    const authorizeURL = await this.authorizeEndpoint({
      ...options,
      resource: this.baseContainer.resolveResource(options.resource),
      scopes: this.baseContainer.resolveScopes(options.scopes),
      platform,
    });
    const redirectURL = await this.uiImplementation.openAuthorizationURL({
      url: authorizeURL,
      redirectURI: options.redirectURI,
      shareCookiesWithDeviceBrowser: this._shareCookiesWithDeviceBrowser(),
    });
    const xDeviceInfo = await getXDeviceInfo();
    const result = await this.baseContainer._finishAuthentication(
      redirectURL,
      true,
      {
        x_device_info: xDeviceInfo,
      }
    );
    await this.disableBiometric();
    return result;
  }

  /**
   * Opens the settings page with given action.
   *
   * @internal
   */
  async _openSettingsAction(
    action: SettingsAction,
    options: _InternalSettingsActionOptions
  ): Promise<void> {
    const idToken = this.getIDTokenHint();
    if (idToken == null) {
      throw new Error(
        "You can only trigger settings action when authenticated"
      );
    }

    const refreshToken = await this.tokenStorage.getRefreshToken(this.name);
    if (!refreshToken) {
      throw new AuthgearError("refresh token not found");
    }

    // Use app session token to copy session into webview.
    const appSessionToken = await this.baseContainer._getAppSessionToken(
      refreshToken
    );

    const loginHint = `https://authgear.com/login_hint?type=app_session_token&app_session_token=${encodeURIComponent(
      appSessionToken
    )}`;

    const platform = Platform.OS;
    const authorizeURL = await this.baseContainer.authorizeEndpoint({
      ...options,
      platform,
      loginHint,
      idTokenHint: idToken,
      responseType: "urn:authgear:params:oauth:response-type:settings-action",
      scope: this.baseContainer.getSettingsActionScopes(),
      xSettingsAction: action,
      xSettingsActionQuery: {
        q_login_id: options.qLoginID,
      },
    });
    const redirectURL = await this.uiImplementation.openAuthorizationURL({
      url: authorizeURL,
      redirectURI: options.redirectURI,
      shareCookiesWithDeviceBrowser: this._shareCookiesWithDeviceBrowser(),
    });
    const xDeviceInfo = await getXDeviceInfo();
    await this.baseContainer._finishSettingsAction(redirectURL, {
      x_device_info: xDeviceInfo,
    });
  }

  /**
   * changePassword() opens the settings page in a {@link UIImplementation} for the user to change their password.
   * After changing the password, the {@link UIImplementation} will be closed.
   *
   * You can refer to {@link SettingsActionOptions} for more customization.
   *
   * @public
   */
  async changePassword(options: SettingsActionOptions): Promise<void> {
    return this._openSettingsAction(SettingsAction.ChangePassword, options);
  }

  /**
   * addEmail() opens the settings page in a {@link UIImplementation} for the user to add an email.
   * After adding the email, the {@link UIImplementation} will be closed.
   *
   * You can refer to {@link SettingsActionOptions} for more customization.
   *
   * @public
   */
  async addEmail(options: SettingsActionOptions): Promise<void> {
    return this._openSettingsAction(SettingsAction.AddEmail, options);
  }

  /**
   * addPhone() opens the settings page in a {@link UIImplementation} for the user to add a phone number.
   * After adding the phone number, the {@link UIImplementation} will be closed.
   *
   * You can refer to {@link SettingsActionOptions} for more customization.
   *
   * @public
   */
  async addPhone(options: SettingsActionOptions): Promise<void> {
    return this._openSettingsAction(SettingsAction.AddPhone, options);
  }

  /**
   * addUsername() opens the settings page in a {@link UIImplementation} for the user to add a username.
   * After adding the username, the {@link UIImplementation} will be closed.
   *
   * You can refer to {@link SettingsActionOptions} for more customization.
   *
   * @public
   */
  async addUsername(options: SettingsActionOptions): Promise<void> {
    return this._openSettingsAction(SettingsAction.AddUsername, options);
  }

  /**
   * changeEmail() opens the settings page in a {@link UIImplementation} for the user to change their email.
   * After changing the email, the {@link UIImplementation} will be closed.
   *
   * You can refer to {@link SettingsActionOptions} for more customization.
   *
   * @public
   */
  async changeEmail(
    originalEmail: string,
    options: SettingsActionOptions
  ): Promise<void> {
    return this._openSettingsAction(SettingsAction.ChangeEmail, {
      ...options,
      qLoginID: originalEmail,
    });
  }

  /**
   * changePhone() opens the settings page in a {@link UIImplementation} for the user to change their phone number.
   * After changing the phone number, the {@link UIImplementation} will be closed.
   *
   * You can refer to {@link SettingsActionOptions} for more customization.
   *
   * @public
   */
  async changePhone(
    originalPhone: string,
    options: SettingsActionOptions
  ): Promise<void> {
    return this._openSettingsAction(SettingsAction.ChangePhone, {
      ...options,
      qLoginID: originalPhone,
    });
  }

  /**
   * changeUsername() opens the settings page in a {@link UIImplementation} for the user to change their username.
   * After changing the username, the {@link UIImplementation} will be closed.
   *
   * You can refer to {@link SettingsActionOptions} for more customization.
   *
   * @public
   */
  async changeUsername(
    originalUsername: string,
    options: SettingsActionOptions
  ): Promise<void> {
    return this._openSettingsAction(SettingsAction.ChangeUsername, {
      ...options,
      qLoginID: originalUsername,
    });
  }

  /**
   * deleteAccount() opens the settings page in a {@link UIImplementation} for the user to delete their account.
   * After deletion, the {@link UIImplementation} will be closed and the user is logged out.
   *
   * You can refer to {@link SettingsActionOptions} for more customization.
   *
   * @public
   */
  async deleteAccount(options: SettingsActionOptions): Promise<void> {
    await this._openSettingsAction(SettingsAction.DeleteAccount, options);
    await this.baseContainer._clearSession(SessionStateChangeReason.Invalid);
  }

  /**
   * reauthenticate() starts the reauthentication process via biometric or in the {@link UIImplementation}.
   *
   * If biometricOptions is given, biometric is used when possible.
   *
   * You can refer to {@link ReauthenticateOptions} and {@link BiometricOptions} for more customization.
   *
   * @public
   */
  async reauthenticate(
    options: ReauthenticateOptions,
    biometricOptions?: BiometricOptions
  ): Promise<ReauthenticateResult> {
    // Use biometric to reauthenticate if the developer instructs us to do so.
    const biometricEnabled = await this.isBiometricEnabled();
    if (biometricEnabled && biometricOptions != null) {
      return this.authenticateBiometric(biometricOptions);
    }

    const platform = Platform.OS;

    const idToken = this.getIDTokenHint();
    if (idToken == null || !this.canReauthenticate()) {
      throw new Error(
        "You can only trigger reauthentication when canReauthenticate() returns true"
      );
    }

    const maxAge = options.maxAge ?? 0;
    const endpoint = await this.baseContainer.authorizeEndpoint({
      ...options,
      platform,
      maxAge,
      idTokenHint: idToken,
      responseType: "code",
      scope: this.baseContainer.getReauthenticateScopes(),
    });

    const redirectURL = await this.uiImplementation.openAuthorizationURL({
      url: endpoint,
      redirectURI: options.redirectURI,
      shareCookiesWithDeviceBrowser: this._shareCookiesWithDeviceBrowser(),
    });
    const xDeviceInfo = await getXDeviceInfo();
    const result = await this.baseContainer._finishReauthentication(
      redirectURL,
      {
        x_device_info: xDeviceInfo,
      }
    );
    return result;
  }

  /**
   * Open the URL with the user agent authenticated with current user.
   *
   * @internal
   */

  // eslint-disable-next-line class-methods-use-this
  async openURL(url: string, options?: SettingOptions): Promise<void> {
    const u = new URL(url);
    const q = u.searchParams;
    if (options?.uiLocales != null) {
      q.set("ui_locales", options.uiLocales.join(" "));
    }
    if (options?.colorScheme != null) {
      q.set("x_color_scheme", options.colorScheme);
    }
    u.search = "?" + q.toString();

    let targetURL = u.toString();

    const refreshToken = await this.tokenStorage.getRefreshToken(this.name);
    if (!refreshToken) {
      throw new AuthgearError("refresh token not found");
    }

    // Use app session token to copy session into webview.
    const appSessionToken = await this.baseContainer._getAppSessionToken(
      refreshToken
    );

    const loginHint = `https://authgear.com/login_hint?type=app_session_token&app_session_token=${encodeURIComponent(
      appSessionToken
    )}`;

    const platform = Platform.OS;
    targetURL = await this.authorizeEndpoint({
      redirectURI: targetURL,
      prompt: PromptOption.None,
      responseType: "none",
      loginHint,
      platform,
      ...(options?.wechatRedirectURI
        ? { wechatRedirectURI: options.wechatRedirectURI }
        : {}),
    });

    try {
      await this.uiImplementation.openAuthorizationURL({
        url: targetURL,
        redirectURI: "nocallback://nocallback",
        shareCookiesWithDeviceBrowser: false,
      });
    } catch (e: unknown) {
      if (e instanceof CancelError) {
        // Ignore CancelError.
        return;
      }
      throw e;
    }
  }

  /**
   * Open the path in authorization endpoint returned from oidc config,
   * with the user agent authenticated with current user.
   *
   * @internal
   */

  // eslint-disable-next-line class-methods-use-this
  async openAuthgearURL(path: string, options?: SettingOptions): Promise<void> {
    const endpoint = await this.baseContainer.getAuthorizationEndpoint();
    await this.openURL(`${endpoint.origin}${path}`, options);
  }

  /**
   * Open Authgear pages. Currently only settings pages are available.
   *
   * You can refer to {@link SettingOptions} for more customization.
   *
   * @public
   */
  async open(page: Page, options?: SettingOptions): Promise<void> {
    await this.openAuthgearURL(page, options);
  }

  /**
   * logout() signs out the user without showing any UI. The refresh token will be cleared.
   * The biometric authentication is kept, so the user can authenticateBiometric again.
   *
   * @remarks
   * If `force` parameter is set to `true`, all potential errors (e.g. network
   * error) would be ignored.
   *
   * @param options - Logout options
   *
   * @public
   */
  async logout(
    options: {
      force?: boolean;
    } = {}
  ): Promise<void> {
    const refreshToken =
      (await this.tokenStorage.getRefreshToken(this.name)) ?? "";
    if (refreshToken !== "") {
      try {
        await this.baseContainer.apiClient._oidcRevocationRequest(refreshToken);
      } catch (error: unknown) {
        if (!options.force) {
          throw error;
        }
      }
      await this.baseContainer._clearSession(SessionStateChangeReason.Logout);
    }
  }

  /**
   * authenticateAnonymously() creates an anonymous user without showing any UI.
   * You may first enable Anonymous Users in Authgear Portal (Your project \> Authentication \> Anonymous Users \> Enable anonymous users).
   *
   * @public
   */
  async authenticateAnonymously(
    options?: AuthenticateAnonymouslyOptions
  ): Promise<AuthenticateResult> {
    const clientID = this.clientID;
    if (clientID == null) {
      throw new AuthgearError("missing client ID");
    }

    const { token } = await this.baseContainer.apiClient.oauthChallenge(
      "anonymous_request"
    );

    const keyID = await this.storage.getAnonymousKeyID(this.name);
    const key = await getAnonymousJWK(keyID);

    const now = Math.floor(+new Date() / 1000);
    const header = { typ: "vnd.authgear.anonymous-request", ...key };
    const payload = {
      iat: +now,
      exp: +now + 60,
      challenge: token,
      action: "auth",
    };
    const jwt = await signAnonymousJWT(key.kid, header, payload);

    const tokenResponse = await this.baseContainer.apiClient._oidcTokenRequest({
      grant_type: "urn:authgear:params:oauth:grant-type:anonymous-request",
      client_id: clientID,
      jwt,
      scope: this.getAnonymousScopes(options?.scopes),
      resource: this.baseContainer.resolveResource(options?.resource),
    });

    const userInfo = await this.baseContainer.apiClient._oidcUserInfoRequest(
      tokenResponse.access_token
    );

    await this.baseContainer._persistTokenResponse(
      tokenResponse,
      SessionStateChangeReason.Authenticated
    );
    await this.storage.setAnonymousKeyID(this.name, key.kid);
    await this.disableBiometric();
    return { userInfo };
  }

  // The server requires scope, when given, to include the scopes required by the SDK.
  private getAnonymousScopes(
    scopes: string[] | undefined
  ): string[] | undefined {
    const resolved = this.baseContainer.resolveScopes(scopes);
    if (resolved == null) {
      return undefined;
    }
    return this.baseContainer.getAuthenticateScopes({
      requestOfflineAccess: true,
      additionalScopes: resolved,
    });
  }

  /**
   * promoteAnonymousUser() opens the anonymous user promotion page in the {@link UIImplementation} and the user has to authenticate.
   * The flow is similar to authenticate(), the {@link UIImplementation} will be closed and the user is logged in after authentication.
   * After this method resolves, biometric authentication is disabled.
   * Call enableBiometric() again to enable biometric authentication for the new signed in user.
   *
   * You can refer to {@link PromoteOptions} for more customization.
   *
   * @public
   */
  async promoteAnonymousUser(
    options: PromoteOptions
  ): Promise<AuthenticateResult> {
    const loginHint = await this._makeAnonymousPromotionLoginHint();
    if (loginHint == null) {
      throw new AuthgearError("anonymous user credentials not found");
    }

    const platform = Platform.OS;
    const authorizeURL = await this.authorizeEndpoint({
      ...options,
      resource: this.baseContainer.resolveResource(options.resource),
      scopes: this.baseContainer.resolveScopes(options.scopes),
      prompt: PromptOption.Login,
      loginHint,
      platform,
    });
    const redirectURL = await this.uiImplementation.openAuthorizationURL({
      url: authorizeURL,
      redirectURI: options.redirectURI,
      shareCookiesWithDeviceBrowser: this._shareCookiesWithDeviceBrowser(),
    });
    const result = await this.baseContainer._finishAuthentication(
      redirectURL,
      true
    );
    await this.storage.delAnonymousKeyID(this.name);
    await this.disableBiometric();
    return result;
  }

  /**
   * The login hint that proves the anonymous user of this device, or undefined when there is none.
   *
   * @internal
   */
  async _makeAnonymousPromotionLoginHint(): Promise<string | undefined> {
    const keyID = await this.storage.getAnonymousKeyID(this.name);
    if (!keyID) {
      return undefined;
    }
    const key = await getAnonymousJWK(keyID);

    const { token } = await this.baseContainer.apiClient.oauthChallenge(
      "anonymous_request"
    );

    const now = Math.floor(+new Date() / 1000);
    const header = { typ: "vnd.authgear.anonymous-request", ...key };
    const payload = {
      iat: +now,
      exp: +now + 60,
      challenge: token,
      action: "promote",
    };
    const jwt = await signAnonymousJWT(key.kid, header, payload);
    return `https://authgear.com/login_hint?type=anonymous&jwt=${encodeURIComponent(
      jwt
    )}`;
  }

  /**
   * @internal
   */
  _shareCookiesWithDeviceBrowser(): boolean {
    if (this.isSSOEnabled) {
      return true;
    }
    return false;
  }

  /**
   * @internal
   */
  async authorizeEndpoint(options: AuthenticateOptions): Promise<string> {
    const { scopes, ...rest } = options;
    const oidcRequest: _OIDCAuthenticationRequest = {
      ...rest,
      // openURL asks for "none": opening a settings page must not issue a code.
      responseType: rest.responseType ?? "code",
      scope: this.baseContainer.getAuthenticateScopes({
        requestOfflineAccess: true,
        additionalScopes: scopes,
      }),
    };
    const dpopJKT = await this.dpopProvider.computeJKT();
    if (dpopJKT) {
      oidcRequest.dpopJKT = dpopJKT;
    }
    return this.baseContainer.authorizeEndpoint(oidcRequest);
  }

  /**
   * fetchUserInfo() fetches the up-to-date user info.
   *
   * @public
   */
  async fetchUserInfo(): Promise<UserInfo> {
    await this.refreshAccessTokenIfNeeded();
    return this.baseContainer._fetchUserInfo(this.accessToken);
  }

  /**
   * implements _BaseContainerDelegate
   *
   * @internal
   */
  async refreshAccessToken(): Promise<void> {
    const xDeviceInfo = await getXDeviceInfo();
    await this.baseContainer._refreshAccessToken({
      x_device_info: xDeviceInfo,
    });
  }

  /**
   * refreshAccessTokenIfNeeded() refreshes the access token if needed.
   * After the task has completed, the updated access token will be stored in this.accessToken.
   *
   * @public
   */
  async refreshAccessTokenIfNeeded(): Promise<void> {
    return this.baseContainer.refreshAccessTokenIfNeeded();
  }

  /**
   * Fetch function for you to call your application server.
   * The fetch function will include Authorization header in your application
   * request, and handle refresh access token automatically.
   *
   * @public
   */
  async fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    return this.baseContainer.fetch(input, init);
  }

  /**
   * WeChat auth callback function. In WeChat login flow, after returning from the WeChat SDK,
   * this function should be called to complete the authorization.
   *
   * @param code - WeChat Authorization code.
   * @param state - WeChat Authorization state.
   *
   * @public
   */
  async wechatAuthCallback(code: string, state: string): Promise<void> {
    return this.baseContainer.apiClient._wechatAuthCallbackRequest(
      code,
      state,
      Platform.OS
    );
  }

  /**
   * Check whether biometric is supported on the current device.
   * If biometric is not supported, then a platform specific error is thrown.
   *
   * @public
   */
  // eslint-disable-next-line class-methods-use-this
  async checkBiometricSupported(options: BiometricOptions): Promise<void> {
    await checkBiometricSupported(options);
  }

  /**
   * Check whether biometric was enabled for the signed in user.
   *
   * @public
   */
  async isBiometricEnabled(): Promise<boolean> {
    const keyID = await this.storage.getBiometricKeyID(this.name);
    return keyID != null;
  }

  /**
   * Disable biometric authentication for the signed in user.
   * After disabling, the user may not be able to authenticate with biometric until it is enabled again.
   *
   * @public
   */
  async disableBiometric(): Promise<void> {
    const keyID = await this.storage.getBiometricKeyID(this.name);
    if (keyID != null) {
      await removeBiometricPrivateKey(keyID);
      await this.storage.delBiometricKeyID(this.name);
    }
  }

  /**
   * Enable biometric authentication for the signed in user.
   * Platform specific biometric authentication UI will be shown.
   * You may first enable biometric authentication in Authgear Portal (Your Project \> Authentication \> Biometric \> Enable biometric authentication).
   *
   * You can refer to {@link BiometricOptions} for more customization.
   *
   * @public
   */
  async enableBiometric(options: BiometricOptions): Promise<void> {
    const clientID = this.clientID;
    if (clientID == null) {
      throw new AuthgearError("missing client ID");
    }
    await this.refreshAccessTokenIfNeeded();
    const accessToken = this.accessToken;
    if (accessToken == null) {
      throw new AuthgearError("enableBiometric requires authenticated user");
    }

    const kid = await generateUUID();
    const deviceInfo = await getDeviceInfo();
    const { token } = await this.baseContainer.apiClient.oauthChallenge(
      "biometric_request"
    );
    const now = Math.floor(+new Date() / 1000);
    const payload = {
      iat: now,
      exp: now + 300,
      challenge: token,
      action: "setup",
      device_info: deviceInfo,
    };
    const jwt = await createBiometricPrivateKey({
      ...options,
      kid,
      payload,
    });
    await this.baseContainer.apiClient._setupBiometricRequest({
      access_token: accessToken,
      client_id: clientID,
      jwt,
    });
    await this.storage.setBiometricKeyID(this.name, kid);
  }

  /**
   * Authenticate with biometric authentication.
   * Platform specific biometric authentication UI will be shown.
   * You may first enable biometric authentication in Authgear Portal (Your Project \> Authentication \> Biometric \> Enable biometric authentication).
   *
   * You can refer to {@link AuthenticateBiometricOptions} for more customization.
   *
   * @public
   */
  async authenticateBiometric(
    options: AuthenticateBiometricOptions
  ): Promise<AuthenticateResult> {
    const { resource, scopes, ...biometricOptions } = options;
    const kid = await this.storage.getBiometricKeyID(this.name);
    if (kid == null) {
      throw new AuthgearError("biometric key ID not found");
    }
    const clientID = this.clientID;
    if (clientID == null) {
      throw new AuthgearError("missing client ID");
    }
    const deviceInfo = await getDeviceInfo();
    const { token } = await this.baseContainer.apiClient.oauthChallenge(
      "biometric_request"
    );
    const now = Math.floor(+new Date() / 1000);
    const payload = {
      iat: now,
      exp: now + 300,
      challenge: token,
      action: "authenticate",
      device_info: deviceInfo,
    };

    try {
      const jwt = await signWithBiometricPrivateKey({
        ...biometricOptions,
        kid,
        payload,
      });
      const tokenResponse =
        await this.baseContainer.apiClient._oidcTokenRequest({
          grant_type: "urn:authgear:params:oauth:grant-type:biometric-request",
          client_id: clientID,
          jwt,
          scope: this.baseContainer.getAuthenticateScopes({
            requestOfflineAccess: true,
            additionalScopes: this.baseContainer.resolveScopes(scopes),
          }),
          resource: this.baseContainer.resolveResource(resource),
        });

      const userInfo = await this.baseContainer.apiClient._oidcUserInfoRequest(
        tokenResponse.access_token
      );
      await this.baseContainer._persistTokenResponse(
        tokenResponse,
        SessionStateChangeReason.Authenticated
      );
      return { userInfo };
    } catch (e: unknown) {
      if (e instanceof BiometricPrivateKeyNotFoundError) {
        await this.disableBiometric();
      }
      if (
        e instanceof OAuthError &&
        e.error === "invalid_grant" &&
        e.error_description === "InvalidCredentials"
      ) {
        await this.disableBiometric();
      }
      throw e;
    }
  }

  /**
   * Share the current authenticated session to a web browser.
   *
   * `ConfigureOptions.preAuthenticatedURLEnabled` must be set to true to use this method.
   *
   * You can refer to {@link PreAuthenticatedURLOptions} for more customization.
   *
   * @public
   */
  async makePreAuthenticatedURL(
    options: PreAuthenticatedURLOptions
  ): Promise<string> {
    return this.baseContainer._makePreAuthenticatedURL({ ...options });
  }
}

/**
 * Default container.
 *
 * @remarks
 * This is a global shared container, provided for convenience.
 *
 * @public
 */
const defaultContainer: ReactNativeContainer = new ReactNativeContainer();

export default defaultContainer;
