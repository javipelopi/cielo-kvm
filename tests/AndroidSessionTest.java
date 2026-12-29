package dev.cielo.kvm;

import java.io.*;
import java.nio.charset.StandardCharsets;

/** Runs against the same Link and document codec as the Android application. */
public final class AndroidSessionTest {
    private interface Invalid { void run() throws IOException; }

    private static void reject(Invalid action) throws Exception {
        try { action.run(); }
        catch (IOException expected) { return; }
        throw new AssertionError("Invalid file accepted");
    }

    public static void main(String[] args) throws Exception {
        for (String provider : new String[]{"auto", "jet"}) {
            for (String raw : new String[]{"http://jet.local", "  HTTP://192.168.12.3:81/"}) {
                // The explicit opt-in on GitHub editions still parses these addresses.
                assert !Link.parseAddress(raw, provider).isHttps();
                // This branch must fail before accessing preferences, DNS or any socket.
                try {
                    new Link(raw, null, null, "", provider, true);
                    throw new AssertionError("Play accepted an HTTP connection");
                } catch (Link.Failure blocked) {
                    assert blocked.getMessage().equals("Esta versión requiere HTTPS.");
                }
            }
            assert Link.parseAddress("jet.local", provider).isHttps();
        }
        String text = "é".repeat(128 * 1024);
        byte[] bytes = PortableJson.encode(text);
        assert bytes.length == 256 * 1024;
        assert PortableJson.read(new ByteArrayInputStream(bytes)).equals(text);
        reject(() -> PortableJson.encode(text + "x"));
        reject(() -> PortableJson.read(new ByteArrayInputStream(
                (text + "x").getBytes(StandardCharsets.UTF_8))));
        reject(() -> PortableJson.read(new ByteArrayInputStream(new byte[]{(byte)0x80})));
        reject(() -> PortableJson.read(new ByteArrayInputStream(new byte[0])));
        reject(() -> PortableJson.read(null));
        System.out.println("OK • Play transport policy, UTF-8 document limits");
    }
}
