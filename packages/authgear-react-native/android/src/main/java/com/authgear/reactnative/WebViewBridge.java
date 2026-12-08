package com.authgear.reactnative;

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

import org.json.JSONObject;

import java.net.URI;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

// The bridge between AuthUI and the app, as window.authgearBridge in the WebView.
// See docs/specs/webview-bridge.md in authgear-server for the messages.
// Everything here runs on the main thread.
final class WebViewBridge {
    static final String OBJECT_NAME = "authgearBridge";
    private static final String LOGTAG = "AuthgearReactNative";

    // A credentials.get waiting for Credential Manager. Only one runs at a time.
    private static final class PendingGet {
        final CancellationSignal cancellationSignal = new CancellationSignal();
        final String id;
        final JavaScriptReplyProxy replyProxy;
        boolean cancelled = false;

        PendingGet(@NonNull String id, @NonNull JavaScriptReplyProxy replyProxy) {
            this.id = id;
            this.replyProxy = replyProxy;
        }
    }

    private final Activity activity;
    @Nullable
    private PendingGet pendingGet;

    WebViewBridge(@NonNull Activity activity) {
        this.activity = activity;
    }

    void install(@NonNull WebView webView, @NonNull List<Uri> allowedOrigins) {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            return;
        }
        Set<String> rules = new HashSet<>();
        for (Uri allowedOrigin : allowedOrigins) {
            if (allowedOrigin == null) {
                continue;
            }
            URI origin = WebViewBridgeMessages.parseOrigin(allowedOrigin.toString());
            String rule = origin == null ? null : WebViewBridgeMessages.allowedOriginRule(origin);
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
                    WebViewBridgeMessages.Request request = WebViewBridgeMessages.parseRequest(data);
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
    // Cancelling it also cancels the request of Credential Manager.
    //
    // onPageStarted calls this when a new page commits, which is before the new page's scripts
    // run. So a request of the new page always comes after, and it is not cancelled.
    void cancelPending() {
        PendingGet pendingGet = this.pendingGet;
        this.pendingGet = null;
        if (pendingGet != null) {
            pendingGet.cancelled = true;
            pendingGet.cancellationSignal.cancel();
            pendingGet.replyProxy.postMessage(new BridgeReply(pendingGet.id, BridgeStatus.ERROR).setMessage("cancelled").encode());
        }
    }

    private void handle(
        WebView webView,
        WebViewBridgeMessages.Request request,
        Uri sourceOrigin,
        JavaScriptReplyProxy replyProxy
    ) {
        if (request.type == null) {
            replyProxy.postMessage(new BridgeReply(request.id, BridgeStatus.UNSUPPORTED).encode());
            return;
        }
        switch (request.type) {
            case WebViewBridgeMessages.TYPE_CAPABILITIES:
                replyProxy.postMessage(WebViewBridgeMessages.capabilitiesReply(request.id).encode());
                break;
            case WebViewBridgeMessages.TYPE_CREDENTIALS_GET:
                credentialsGet(webView, request, sourceOrigin, replyProxy);
                break;
            default:
                replyProxy.postMessage(new BridgeReply(request.id, BridgeStatus.UNSUPPORTED).encode());
                break;
        }
    }

    private void credentialsGet(
        WebView webView,
        WebViewBridgeMessages.Request request,
        Uri sourceOrigin,
        JavaScriptReplyProxy replyProxy
    ) {
        String id = request.id;
        Object mediation = request.json.opt("mediation");
        Object publicKey = request.json.opt("publicKey");
        // publicKey is the only member supported. Other members, such as password, are ignored.
        if (!"immediate".equals(mediation) || publicKey == null || publicKey == JSONObject.NULL) {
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
        if (!(rpId instanceof String) || host == null || !WebViewBridgeMessages.isRpIdAllowed((String) rpId, host)) {
            replyProxy.postMessage(new BridgeReply(id, BridgeStatus.ERROR).setMessage("rpId is not allowed for this page").encode());
            return;
        }

        final PendingGet pendingGet = new PendingGet(id, replyProxy);
        this.pendingGet = pendingGet;
        getPublicKeyCredential(id, (JSONObject) publicKey, pendingGet.cancellationSignal, new ReplyCallback() {
            @Override
            public void onReply(BridgeReply reply) {
                // cancelPending() has replied to a cancelled request.
                if (pendingGet.cancelled) {
                    return;
                }
                if (WebViewBridge.this.pendingGet == pendingGet) {
                    WebViewBridge.this.pendingGet = null;
                }
                // onPageStarted is not called for every navigation, so cancelPending() may not have
                // been called. Drop the reply if the WebView no longer shows the page that asked.
                if (!WebViewBridgeMessages.isSameOrigin(webView.getUrl(), sourceOrigin.toString())) {
                    return;
                }
                replyProxy.postMessage(reply.encode());
            }
        });
    }

    private interface ReplyCallback {
        void onReply(BridgeReply reply);
    }

    private void getPublicKeyCredential(
        String id,
        JSONObject publicKey,
        CancellationSignal cancellationSignal,
        ReplyCallback callback
    ) {
        try {
            JSONObject options = WebViewBridgeMessages.credentialManagerRequestJson(publicKey);
            GetCredentialRequest request = new GetCredentialRequest.Builder()
                .addCredentialOption(new GetPublicKeyCredentialOption(options.toString()))
                .setPreferImmediatelyAvailableCredentials(true)
                .build();
            // The activity is the context, so that the sheet is shown over it.
            CredentialManager.create(this.activity).getCredentialAsync(
                this.activity,
                request,
                cancellationSignal,
                ContextCompat.getMainExecutor(this.activity),
                new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                    @Override
                    public void onResult(GetCredentialResponse result) {
                        callback.onReply(replyToResult(id, result));
                    }

                    @Override
                    public void onError(@NonNull GetCredentialException e) {
                        callback.onReply(replyToError(id, e));
                    }
                }
            );
        } catch (Exception e) {
            callback.onReply(new BridgeReply(id, BridgeStatus.ERROR).setMessage(e.toString()));
        }
    }

    private static BridgeReply replyToResult(String id, GetCredentialResponse result) {
        try {
            Credential credential = result.getCredential();
            if (credential instanceof PublicKeyCredential) {
                // Credential Manager already returns AuthenticationResponseJSON.
                String json = ((PublicKeyCredential) credential).getAuthenticationResponseJson();
                return new BridgeReply(id, BridgeStatus.OK)
                    .setCredential(BridgePublicKeyCredential.fromAuthenticationResponseJson(json));
            }
            return new BridgeReply(id, BridgeStatus.ERROR).setMessage("unexpected credential type: " + credential.getType());
        } catch (Exception e) {
            return new BridgeReply(id, BridgeStatus.ERROR).setMessage(e.toString());
        }
    }

    private static BridgeReply replyToError(String id, GetCredentialException e) {
        if (e instanceof NoCredentialException) {
            return new BridgeReply(id, BridgeStatus.NO_CREDENTIAL);
        }
        if (e instanceof GetCredentialCancellationException) {
            return new BridgeReply(id, BridgeStatus.CANCELLED);
        }
        if (e instanceof GetCredentialProviderConfigurationException || e instanceof GetCredentialUnsupportedException) {
            return new BridgeReply(id, BridgeStatus.UNSUPPORTED);
        }
        // GetCredentialException.getType() is restricted to androidx.credentials, so the class name is used.
        return new BridgeReply(id, BridgeStatus.ERROR).setMessage(e.getClass().getSimpleName() + ": " + e.getMessage());
    }
}
