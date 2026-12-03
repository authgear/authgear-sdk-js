package com.authgear.reactnative;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.json.JSONTokener;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Locale;

// The pure parts of WebViewBridge, kept apart from WebView and Credential Manager.
// See docs/specs/webview-bridge.md in authgear-server for the messages.
final class WebViewBridgeMessages {

    static final String TYPE_CAPABILITIES = "bridge.capabilities";
    static final String TYPE_CREDENTIALS_GET = "credentials.get";

    // The capabilities listed in the reply to bridge.capabilities.
    static final List<String> CAPABILITIES = Collections.unmodifiableList(Arrays.asList(
        "credentials.get",
        "credentials.get:publicKey",
        "credentials.get:immediate"
    ));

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

    private WebViewBridgeMessages() {}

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
        if (uri.getScheme() == null || uri.getHost() == null) {
            return false;
        }
        String scheme = uri.getScheme().toLowerCase(Locale.ROOT);
        String host = uri.getHost().toLowerCase(Locale.ROOT);
        return scheme.equals("https") || (scheme.equals("http") && host.equals("localhost"));
    }

    static boolean sameOrigin(@NonNull URI a, @NonNull URI b) {
        if (a.getScheme() == null || b.getScheme() == null || a.getHost() == null || b.getHost() == null) {
            return false;
        }
        String schemeA = a.getScheme().toLowerCase(Locale.ROOT);
        String schemeB = b.getScheme().toLowerCase(Locale.ROOT);
        String hostA = a.getHost().toLowerCase(Locale.ROOT);
        String hostB = b.getHost().toLowerCase(Locale.ROOT);
        return schemeA.equals(schemeB) && hostA.equals(hostB) && portOf(a, schemeA) == portOf(b, schemeB);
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

    private static int portOf(URI url, String scheme) {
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
        Object value;
        try {
            JSONTokener tokener = new JSONTokener(text);
            value = tokener.nextValue();
            // Text after the object makes the message invalid, as in the other SDKs.
            if (tokener.nextClean() != 0) {
                return null;
            }
        } catch (JSONException e) {
            return null;
        }
        if (!(value instanceof JSONObject)) {
            return null;
        }
        JSONObject json = (JSONObject) value;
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
