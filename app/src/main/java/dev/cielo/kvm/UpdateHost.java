package dev.cielo.kvm;

import org.json.JSONObject;

/** Route update responses to the activity that requested them. */
interface UpdateHost {
    void reply(int id, JSONObject result);
    void error(int id);
    void progress(long written, long total);
    boolean foreground();
}
