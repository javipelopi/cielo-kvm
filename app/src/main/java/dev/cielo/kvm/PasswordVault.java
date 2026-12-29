package dev.cielo.kvm;

import android.content.SharedPreferences;

import okhttp3.HttpUrl;
import org.json.JSONObject;

import java.security.MessageDigest;
import java.util.Arrays;
import java.util.Base64;
import java.util.Timer;
import java.util.TimerTask;

import javax.crypto.Cipher;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import android.security.keystore.KeyPermanentlyInvalidatedException;

import static java.nio.charset.StandardCharsets.UTF_8;

/** Passwords never cross the bridge in the native-to-page direction. */
final class PasswordVault {
    interface Device {
        boolean available();
        SecretKey key(String alias, boolean create) throws Exception;
        void delete(String alias) throws Exception;
        void authorize(Cipher cipher, boolean save, String origin) throws Exception;
        boolean busy();
        void cancel();
    }

    private final Device device;
    private final SharedPreferences prefs;
    private PendingSave pending;
    private volatile int generation;

    PasswordVault(SharedPreferences prefs, Device device) {
        this.prefs = prefs;
        this.device = device;
    }

    boolean available() { return device.available(); }
    boolean busy() { return device.busy(); }

    private static String hash(String value) throws Exception {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(
                MessageDigest.getInstance("SHA-256").digest(value.getBytes(UTF_8)));
    }

    private static String prefix(HttpUrl url) throws Exception {
        return "cielo.password.v1." + hash(url.host().replaceFirst("[.]+$", "")) + ".";
    }

    // Scope by host, scheme, port, approved TLS leaf, detected KVM and user.
    // Neither the username nor the password appears in the preference key.
    private static String alias(Link link, String user) throws Exception {
        String binding = link.passwordBinding();
        return prefix(HttpUrl.get(link.origin())) + hash(binding + "\n" + (user.isEmpty() ? "admin" : user));
    }

    private void clear(String id) throws Exception {
        boolean removed = prefs.edit().remove(id).commit();
        device.delete(id);
        if (!removed) throw new Link.Failure("No se pudo borrar el registro de la contraseña.");
    }

    void forget(HttpUrl endpoint) throws Exception {
        String prefix = prefix(endpoint);
        for (String id : prefs.getAll().keySet())
            if (id.startsWith(prefix)) clear(id);
        String base = endpoint.toString();
        if (!prefs.edit().remove("pin:" + base.substring(0, base.length() - 1)).commit())
            throw new Link.Failure("No se pudo olvidar el KVM.");
    }

    JSONObject credential(Link link, JSONObject args) throws Exception {
        String id = alias(link, args.optString("user", "admin"));
        String action = args.optString("action");
        if ("clear".equals(action)) {
            cancel();
            clear(id);
        } else if (!"status".equals(action)) {
            throw new Link.Failure("Acción de contraseña desconocida.");
        }
        return new JSONObject().put("saved", prefs.contains(id));
    }

    // The GL approval flow can make several calls to /two_step_complete. Retain
    // only a wipeable copy for this login, for at most two minutes.
    private static final class PendingSave extends TimerTask {
        final Link link;
        final String id;
        final Timer timeout = new Timer("Cielo approval", true);
        private byte[] data;

        PendingSave(Link link, String id, byte[] data) {
            this.link = link;
            this.id = id;
            this.data = data;
            timeout.schedule(this, 120_000L);
        }

        synchronized byte[] take() {
            timeout.cancel();
            byte[] result = data;
            data = null;
            return result;
        }

        @Override public void run() { wipe(take()); }
    }

    private static void wipe(byte[] data) {
        if (data != null) Arrays.fill(data, (byte) 0);
    }

    private synchronized void discardPending() {
        if (pending != null) pending.run();
        pending = null;
    }

    synchronized void cancel() {
        generation++;
        discardPending();
        device.cancel();
    }

    private void checkCurrent(int attempt) throws Link.Failure {
        if (attempt != generation) throw new Link.Failure("Identificación cancelada.");
    }

    private byte[] unlock(Link link, String id, int attempt) throws Exception {
        String stored = prefs.getString(id, null);
        if (stored == null) throw new Link.Failure("No hay una contraseña guardada para este equipo.");
        if (!available()) throw new Link.Failure("Activa la biometría fuerte en Android o escribe la contraseña.");
        try {
            String[] fields = stored.split("[.]", -1);
            SecretKey key = device.key(id, false);
            if (fields.length != 2 || key == null) {
                clear(id);
                throw new Link.Failure("Vuelve a guardar la contraseña de este equipo.");
            }
            byte[] iv = Base64.getDecoder().decode(fields[0]);
            byte[] ciphertext = Base64.getDecoder().decode(fields[1]);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, iv));
            checkCurrent(attempt);
            device.authorize(cipher, false, link.origin());
            checkCurrent(attempt);
            cipher.updateAAD(id.getBytes(UTF_8));
            return cipher.doFinal(ciphertext);
        } catch (Link.Failure e) {
            throw e;
        } catch (KeyPermanentlyInvalidatedException | javax.crypto.AEADBadTagException e) {
            clear(id);
            throw new Link.Failure("La clave ya no es válida. Vuelve a guardar la contraseña.");
        } catch (Exception e) {
            throw new Link.Failure("No se pudo desbloquear la contraseña. Puedes escribirla.");
        }
    }

    private boolean store(Link link, String id, byte[] data, int attempt) {
        if (data == null || data.length == 0 || !link.usedPassword() || !available()) return false;
        try {
            checkCurrent(attempt);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, device.key(id, true));
            device.authorize(cipher, true, link.origin());
            checkCurrent(attempt);
            link.passwordBinding();
            cipher.updateAAD(id.getBytes(UTF_8));
            Base64.Encoder encoder = Base64.getEncoder();
            String record = encoder.encodeToString(cipher.getIV()) + "."
                    + encoder.encodeToString(cipher.doFinal(data));
            synchronized (this) {
                checkCurrent(attempt);
                return prefs.edit().putString(id, record).commit();
            }
        } catch (KeyPermanentlyInvalidatedException e) {
            try { clear(id); } catch (Exception ignored) {}
        } catch (Exception e) {
            // A cancelled optional save must not turn a successful login into a failure.
        } finally {
            if (!prefs.contains(id)) {
                try { device.delete(id); } catch (Exception ignored) {}
            }
        }
        return false;
    }

    JSONObject login(Link link, JSONObject args, boolean complete) throws Exception {
        int attempt = generation;
        String user = args.optString("user", "admin");
        boolean use = !complete && Boolean.TRUE.equals(args.opt("usePassword"));
        boolean save = !complete && Boolean.TRUE.equals(args.opt("savePassword"));
        if (!complete) discardPending();
        String id = (use || save) ? alias(link, user) : null;
        byte[] data = null;
        try {
            String password = args.optString("pass", "");
            args.remove("pass");
            if (use) {
                data = unlock(link, id, attempt);
                password = new String(data, UTF_8);
                save = false;
            } else if (save && !password.isEmpty()) {
                data = password.getBytes(UTF_8);
            }
            checkCurrent(attempt);
            JSONObject result = link.login(user, password, complete);
            if (result.optBoolean("pending")) {
                synchronized (this) {
                    if (save && data != null && generation == attempt) {
                        pending = new PendingSave(link, id, data);
                        data = null;
                    }
                }
                return result;
            }
            synchronized (this) {
                if (complete && pending != null && pending.link == link) {
                    id = pending.id;
                    save = true;
                    data = pending.take();
                    pending = null;
                }
            }
            if (save) result.put("saved", store(link, id, data, attempt));
            return result;
        } catch (Exception e) {
            discardPending();
            throw e;
        } finally {
            wipe(data);
        }
    }
}
