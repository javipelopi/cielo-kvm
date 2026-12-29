package dev.cielo.kvm;

import android.app.Activity;
import android.content.res.Resources;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.os.Build;
import android.os.CancellationSignal;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;

import dev.cielo.kvm.client.R;

import java.security.KeyStore;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;
import java.util.function.Supplier;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;

/** Android Keystore keys require a fresh strong biometric for each cipher operation. */
final class AndroidBiometrics implements PasswordVault.Device {
    private final Activity activity;
    private final BooleanSupplier foreground;
    private final Supplier<Resources> resources;
    private volatile Prompt active;

    AndroidBiometrics(Activity activity, BooleanSupplier foreground, Supplier<Resources> resources) {
        this.activity = activity;
        this.foreground = foreground;
        this.resources = resources;
    }

    @Override public boolean available() {
        if (Build.VERSION.SDK_INT < 30) return false;
        try {
            BiometricManager manager = activity.getSystemService(BiometricManager.class);
            return manager != null && manager.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG)
                    == BiometricManager.BIOMETRIC_SUCCESS;
        } catch (RuntimeException e) { return false; }
    }

    private KeyStore store() throws Exception {
        KeyStore vault = KeyStore.getInstance("AndroidKeyStore");
        vault.load(null);
        return vault;
    }

    @Override public SecretKey key(String alias, boolean create) throws Exception {
        SecretKey existing = (SecretKey) store().getKey(alias, null);
        if (existing != null || !create || Build.VERSION.SDK_INT < 30) return existing;
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(alias,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setKeySize(256)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setUserAuthenticationRequired(true)
                .setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG)
                .setInvalidatedByBiometricEnrollment(true)
                .build());
        return generator.generateKey();
    }

    @Override public void delete(String alias) throws Exception {
        KeyStore vault = store();
        if (vault.containsAlias(alias)) vault.deleteEntry(alias);
    }

    private static final class Prompt {
        final CancellationSignal cancellation = new CancellationSignal();
        final CompletableFuture<Cipher> result = new CompletableFuture<>();
        void cancel() {
            result.complete(null);
            cancellation.cancel();
        }
    }

    @Override public boolean busy() { return active != null; }
    @Override public void cancel() {
        Prompt prompt = active;
        if (prompt != null) prompt.cancel();
    }

    // The network worker waits off the UI thread. Activity stop, disconnect,
    // rotation or a prompt error must never authorize another operation.
    @Override public void authorize(Cipher cipher, boolean save, String origin) throws Exception {
        if (!available() || !foreground.getAsBoolean())
            throw new Link.Failure("La identificación biométrica no está disponible.");
        Prompt prompt = new Prompt();
        active = prompt;
        try {
            activity.runOnUiThread(() -> {
                if (active != prompt || !foreground.getAsBoolean() || prompt.result.isDone()) {
                    prompt.cancel();
                    return;
                }
                try {
                    Resources strings = resources.get();
                    BiometricPrompt system = new BiometricPrompt.Builder(activity)
                            .setTitle(strings.getString(save ? R.string.bio_save : R.string.bio_sign_in))
                            .setSubtitle(origin)
                            .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG)
                            .setNegativeButton(strings.getString(save ? R.string.bio_skip : R.string.cancel),
                                    activity.getMainExecutor(), (dialog, which) -> prompt.cancel())
                            .build();
                    system.authenticate(new BiometricPrompt.CryptoObject(cipher),
                            prompt.cancellation, activity.getMainExecutor(),
                            new BiometricPrompt.AuthenticationCallback() {
                                @Override public void onAuthenticationSucceeded(
                                        BiometricPrompt.AuthenticationResult result) {
                                    BiometricPrompt.CryptoObject operation = result.getCryptoObject();
                                    prompt.result.complete(operation == null ? null : operation.getCipher());
                                }
                                @Override public void onAuthenticationError(int code, CharSequence reason) {
                                    prompt.result.complete(null);
                                }
                            });
                } catch (RuntimeException error) {
                    prompt.cancel();
                }
            });
            Cipher approved = prompt.result.get(90, TimeUnit.SECONDS);
            if (approved != cipher || !foreground.getAsBoolean())
                throw new Link.Failure("Identificación cancelada. Puedes escribir la contraseña.");
        } finally {
            active = null;
            if (!prompt.result.isDone()) prompt.cancel();
        }
    }
}
