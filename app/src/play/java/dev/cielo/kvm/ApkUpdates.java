package dev.cielo.kvm;

import android.content.Context;
import org.json.JSONObject;

/** Only Google Play can offer an update to the Play distribution. */
final class ApkUpdates {
    static String channel(Context context) { return "play"; }
    static JSONObject check(String installed) { throw new UnsupportedOperationException(); }
}
