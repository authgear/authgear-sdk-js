package com.authgear.capacitor;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.net.Uri;
import android.os.CancellationSignal;
import android.util.Log;
import android.webkit.WebView;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.core.content.ContextCompat;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.GetPublicKeyCredentialOption;
import androidx.credentials.PublicKeyCredential;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.credentials.exceptions.GetCredentialProviderConfigurationException;
import androidx.credentials.exceptions.GetCredentialUnsupportedException;
import androidx.credentials.exceptions.NoCredentialException;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.json.JSONTokener;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

// The bridge between AuthUI and the app, as window.authgearBridge in the WebView.
// See docs/specs/webview-bridge.md in authgear-server for the messages.
//
// RequiresFeature: a JavaScriptReplyProxy exists only when WEB_MESSAGE_LISTENER is supported,
// which install() checks.
@SuppressLint("RequiresFeature")
class WebViewBridge {
    static final String OBJECT_NAME = "authgearBridge";
    private static final String LOGTAG = "Authgear";

    static final String TYPE_CAPABILITIES = "bridge.capabilities";
    static final String TYPE_CREDENTIALS_GET = "credentials.get";

    // The capabilities listed in the reply to bridge.capabilities.
    static final List<String> CAPABILITIES = Collections.unmodifiableList(Arrays.asList(
            "credentials.get",
            "credentials.get:publicKey",
            "credentials.get:immediate"
    ));

    private final Activity activity;

    // The pending credentials.get. Only one runs at a time.
    @Nullable
    private CancellationSignal pendingGet;
    // The id and reply proxy of pendingGet, so that cancelPending() can reply.
    @Nullable
    private String pendingId;
    @Nullable
    private JavaScriptReplyProxy pendingReplyProxy;

    WebViewBridge(@NonNull Activity activity) {
        this.activity = activity;
    }

    void install(@NonNull WebView webView, @NonNull List<Uri> allowedOrigins) {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            return;
        }
        Set<String> rules = new HashSet<>();
        for (Uri uri : allowedOrigins) {
            if (uri == null) {
                continue;
            }
            URI origin = parseOrigin(uri.toString());
            String rule = origin == null ? null : allowedOriginRule(origin);
            if (rule == null) {
                Log.w(LOGTAG, "authgearBridge skips an invalid URL");
                continue;
            }
            rules.add(rule);
        }
        if (rules.isEmpty()) {
            Log.w(LOGTAG, "authgearBridge is not installed: no allowed origin");
            return;
        }
        // The WebView rejects a rule it cannot parse. Then the page has no bridge.
        try {
            WebViewCompat.addWebMessageListener(webView, OBJECT_NAME, rules, new WebViewCompat.WebMessageListener() {
                @Override
                public void onPostMessage(
                        @NonNull WebView view,
                        @NonNull WebMessageCompat message,
                        @NonNull Uri sourceOrigin,
                        boolean isMainFrame,
                        @NonNull JavaScriptReplyProxy replyProxy
                ) {
                    String data = message.getData();
                    if (!isMainFrame || data == null) {
                        return;
                    }
                    Request request = parseRequest(data);
                    if (request == null) {
                        return;
                    }
                    if (activity.isFinishing() || activity.isDestroyed()) {
                        return;
                    }
                    handle(view, request, sourceOrigin, replyProxy);
                }
            });
        } catch (IllegalArgumentException e) {
            Log.w(LOGTAG, "authgearBridge is not installed: invalid origin rule", e);
        }
    }

    // Cancels the pending request and replies error "cancelled", as iOS does.
    // Usually the page that sent it is gone, and the reply goes nowhere.
    // Cancelling the signal also cancels the request of Credential Manager.
    //
    // onPageStarted calls this when a new page commits, which is before the new page's scripts
    // run. So a request of the new page always comes after, and it is not cancelled.
    void cancelPending() {
        CancellationSignal signal = this.pendingGet;
        String id = this.pendingId;
        JavaScriptReplyProxy replyProxy = this.pendingReplyProxy;
        this.clearPending();
        if (signal != null) {
            signal.cancel();
        }
        if (id != null && replyProxy != null) {
            replyProxy.postMessage(new BridgeReply(id, BridgeStatus.ERROR).setMessage("cancelled").encode());
        }
    }

    private void clearPending() {
        this.pendingGet = null;
        this.pendingId = null;
        this.pendingReplyProxy = null;
    }

    private void handle(
            @NonNull WebView webView,
            @NonNull Request request,
            @NonNull Uri sourceOrigin,
            @NonNull JavaScriptReplyProxy replyProxy
    ) {
        if (TYPE_CAPABILITIES.equals(request.type)) {
            replyProxy.postMessage(capabilitiesReply(request.id).encode());
        } else if (TYPE_CREDENTIALS_GET.equals(request.type)) {
            credentialsGet(webView, request, sourceOrigin, replyProxy);
        } else {
            replyProxy.postMessage(new BridgeReply(request.id, BridgeStatus.UNSUPPORTED).encode());
        }
    }

    private void credentialsGet(
            @NonNull WebView webView,
            @NonNull Request request,
            @NonNull Uri sourceOrigin,
            @NonNull JavaScriptReplyProxy replyProxy
    ) {
        String id = request.id;
        Object publicKey = request.json.opt("publicKey");
        // publicKey is the only member supported. Other members, such as password, are ignored.
        if (!"immediate".equals(request.json.opt("mediation")) || publicKey == null || publicKey == JSONObject.NULL) {
            replyProxy.postMessage(new BridgeReply(id, BridgeStatus.UNSUPPORTED).encode());
            return;
        }
        if (this.pendingGet != null) {
            replyProxy.postMessage(new BridgeReply(id, BridgeStatus.ERROR).setMessage("a passkey request is in progress").encode());
            return;
        }
        if (!(publicKey instanceof JSONObject)) {
            replyProxy.postMessage(new BridgeReply(id, BridgeStatus.ERROR).setMessage("publicKey must be an object").encode());
            return;
        }
        // As in a browser, rpId must be the page's host or a parent domain of it.
        Object rpId = ((JSONObject) publicKey).opt("rpId");
        String host = sourceOrigin.getHost();
        if (!(rpId instanceof String) || host == null || !isRpIdAllowed((String) rpId, host)) {
            replyProxy.postMessage(new BridgeReply(id, BridgeStatus.ERROR).setMessage("rpId is not allowed for this page").encode());
            return;
        }

        CancellationSignal signal = new CancellationSignal();
        this.pendingGet = signal;
        this.pendingId = id;
        this.pendingReplyProxy = replyProxy;
        CredentialManagerCallback<GetCredentialResponse, GetCredentialException> callback =
                new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                    @Override
                    public void onResult(GetCredentialResponse result) {
                        finish(signal, webView, sourceOrigin, replyProxy, credentialReply(id, result.getCredential()));
                    }

                    @Override
                    public void onError(@NonNull GetCredentialException e) {
                        finish(signal, webView, sourceOrigin, replyProxy, errorReply(id, e));
                    }
                };
        try {
            JSONObject options = credentialManagerRequestJson((JSONObject) publicKey);
            GetCredentialRequest getCredentialRequest = new GetCredentialRequest.Builder()
                    .addCredentialOption(new GetPublicKeyCredentialOption(options.toString()))
                    .setPreferImmediatelyAvailableCredentials(true)
                    .build();
            // The activity is the context, so that the sheet is shown over it.
            CredentialManager.create(this.activity).getCredentialAsync(
                    this.activity,
                    getCredentialRequest,
                    signal,
                    ContextCompat.getMainExecutor(this.activity),
                    callback
            );
        } catch (Exception e) {
            finish(signal, webView, sourceOrigin, replyProxy, new BridgeReply(id, BridgeStatus.ERROR).setMessage(e.toString()));
        }
    }

    private void finish(
            @NonNull CancellationSignal signal,
            @NonNull WebView webView,
            @NonNull Uri sourceOrigin,
            @NonNull JavaScriptReplyProxy replyProxy,
            @NonNull BridgeReply reply
    ) {
        // cancelPending() has replied to a cancelled request.
        if (signal.isCanceled()) {
            return;
        }
        if (this.pendingGet == signal) {
            this.clearPending();
        }
        // onPageStarted is not called for every navigation, so cancelPending() may not have
        // been called. Drop the reply if the WebView no longer shows the page that asked.
        if (!isSameOrigin(webView.getUrl(), sourceOrigin.toString())) {
            return;
        }
        replyProxy.postMessage(reply.encode());
    }

    @NonNull
    private static BridgeReply credentialReply(@NonNull String id, @NonNull Credential credential) {
        if (!(credential instanceof PublicKeyCredential)) {
            return new BridgeReply(id, BridgeStatus.ERROR).setMessage("unexpected credential type: " + credential.getType());
        }
        // Credential Manager already returns AuthenticationResponseJSON.
        String json = ((PublicKeyCredential) credential).getAuthenticationResponseJson();
        try {
            return new BridgeReply(id, BridgeStatus.OK).setCredential(BridgePublicKeyCredential.fromAuthenticationResponseJson(json));
        } catch (JSONException e) {
            return new BridgeReply(id, BridgeStatus.ERROR).setMessage(e.toString());
        }
    }

    @NonNull
    private static BridgeReply errorReply(@NonNull String id, @NonNull GetCredentialException e) {
        if (e instanceof NoCredentialException) {
            return new BridgeReply(id, BridgeStatus.NO_CREDENTIAL);
        }
        if (e instanceof GetCredentialCancellationException) {
            return new BridgeReply(id, BridgeStatus.CANCELLED);
        }
        if (e instanceof GetCredentialProviderConfigurationException || e instanceof GetCredentialUnsupportedException) {
            return new BridgeReply(id, BridgeStatus.UNSUPPORTED);
        }
        // GetCredentialException.getType() is restricted to its library group, so the class name is used.
        return new BridgeReply(id, BridgeStatus.ERROR).setMessage(e.getClass().getSimpleName() + ": " + e.getMessage());
    }

    static final class Request {
        @NonNull
        final String id;
        @Nullable
        final String type;
        @NonNull
        final JSONObject json;

        Request(@NonNull String id, @Nullable String type, @NonNull JSONObject json) {
            this.id = id;
            this.type = type;
            this.json = json;
        }
    }

    // The rule of WebViewCompat.addWebMessageListener that allows the origin of url,
    // or null when url has no scheme or host. The authority is not used because it can carry user info.
    @Nullable
    static String allowedOriginRule(@NonNull URI url) {
        String scheme = url.getScheme();
        String host = url.getHost();
        if (scheme == null || host == null) {
            return null;
        }
        String rule = scheme + "://" + host;
        if (url.getPort() != -1) {
            return rule + ":" + url.getPort();
        }
        return rule;
    }

    // Whether a URL of bridgeAllowedOrigins may be allowed:
    // https, or http with the host localhost, as browsers treat localhost as a secure context.
    static boolean isBridgeAllowedOrigin(@NonNull String url) {
        URI uri = parseOrigin(url);
        if (uri == null) {
            return false;
        }
        String scheme = uri.getScheme();
        String host = uri.getHost();
        if (scheme == null || host == null) {
            return false;
        }
        scheme = scheme.toLowerCase(Locale.ROOT);
        host = host.toLowerCase(Locale.ROOT);
        return scheme.equals("https") || (scheme.equals("http") && host.equals("localhost"));
    }

    static boolean sameOrigin(@NonNull URI a, @NonNull URI b) {
        String schemeA = a.getScheme();
        String schemeB = b.getScheme();
        String hostA = a.getHost();
        String hostB = b.getHost();
        if (schemeA == null || schemeB == null || hostA == null || hostB == null) {
            return false;
        }
        schemeA = schemeA.toLowerCase(Locale.ROOT);
        schemeB = schemeB.toLowerCase(Locale.ROOT);
        return schemeA.equals(schemeB) &&
                hostA.toLowerCase(Locale.ROOT).equals(hostB.toLowerCase(Locale.ROOT)) &&
                portOf(a, schemeA) == portOf(b, schemeB);
    }

    // False when the origin of either is not valid.
    static boolean isSameOrigin(@Nullable String a, @Nullable String b) {
        URI originA = parseOrigin(a);
        URI originB = parseOrigin(b);
        if (originA == null || originB == null) {
            return false;
        }
        return sameOrigin(originA, originB);
    }

    // The scheme and authority of url, as a URI, or null when they are not valid.
    // Only they are parsed, because java.net.URI rejects characters that browsers leave
    // in the path, query and fragment, such as "|", "{", "}" and "^".
    @Nullable
    static URI parseOrigin(@Nullable String url) {
        if (url == null) {
            return null;
        }
        int authorityStart = url.indexOf("://");
        if (authorityStart < 0) {
            return null;
        }
        authorityStart += 3;
        int end = url.length();
        for (char c : new char[]{'/', '?', '#'}) {
            int i = url.indexOf(c, authorityStart);
            if (i >= 0 && i < end) {
                end = i;
            }
        }
        try {
            return new URI(url.substring(0, end));
        } catch (URISyntaxException e) {
            return null;
        }
    }

    private static int portOf(@NonNull URI url, @NonNull String scheme) {
        if (url.getPort() != -1) {
            return url.getPort();
        }
        switch (scheme) {
            case "http":
                return 80;
            case "https":
                return 443;
            default:
                return -1;
        }
    }

    // True when rpId is host or a parent domain of host, compared without case,
    // as a browser checks the rpId of a WebAuthn request against the page's origin.
    static boolean isRpIdAllowed(@NonNull String rpId, @NonNull String host) {
        if (rpId.isEmpty()) {
            return false;
        }
        String r = rpId.toLowerCase(Locale.ROOT);
        String h = host.toLowerCase(Locale.ROOT);
        return h.equals(r) || h.endsWith("." + r);
    }

    // Returns null when text is not a JSON object with a string id.
    @Nullable
    static Request parseRequest(@NonNull String text) {
        JSONObject json;
        try {
            JSONTokener tokener = new JSONTokener(text);
            Object value = tokener.nextValue();
            if (!(value instanceof JSONObject) || tokener.nextClean() != 0) {
                return null;
            }
            json = (JSONObject) value;
        } catch (JSONException e) {
            return null;
        }
        Object id = json.opt("id");
        if (!(id instanceof String)) {
            return null;
        }
        Object type = json.opt("type");
        return new Request((String) id, type instanceof String ? (String) type : null, json);
    }

    // The fields of publicKey that the spec lets the app use, so that both platforms
    // handle the same request the same way. A later field needs its own capability.
    @NonNull
    static JSONObject credentialManagerRequestJson(@NonNull JSONObject publicKey) throws JSONException {
        JSONObject fields = new JSONObject();
        for (String key : Arrays.asList("challenge", "rpId", "userVerification")) {
            if (publicKey.has(key)) {
                fields.put(key, publicKey.get(key));
            }
        }
        Object allowCredentials = publicKey.opt("allowCredentials");
        if (allowCredentials instanceof JSONArray && ((JSONArray) allowCredentials).length() > 0) {
            fields.put("allowCredentials", allowCredentials);
        }
        return fields;
    }

    @NonNull
    static BridgeReply capabilitiesReply(@NonNull String id) {
        return new BridgeReply(id, BridgeStatus.OK).setCapabilities(CAPABILITIES);
    }
}
