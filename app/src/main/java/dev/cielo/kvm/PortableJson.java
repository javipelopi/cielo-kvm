package dev.cielo.kvm;

import java.io.*;
import java.nio.ByteBuffer;
import static java.nio.charset.StandardCharsets.UTF_8;

/** Limits are in bytes. Document providers need not advertise a length. */
final class PortableJson {
    private static final int LIMIT = 256 * 1024;

    static byte[] encode(String text) throws IOException {
        if (text == null || text.isEmpty() || text.length() > LIMIT) throw new IOException();
        byte[] data = text.getBytes(UTF_8);
        if (data.length > LIMIT) throw new IOException();
        return data;
    }

    static String read(InputStream stream) throws IOException {
        if (stream == null) throw new IOException();
        ByteArrayOutputStream buffer = new ByteArrayOutputStream();
        byte[] chunk = new byte[8192];
        for (int count; (count = stream.read(chunk)) != -1;) {
            if (count <= 0 || count > LIMIT - buffer.size()) throw new IOException();
            buffer.write(chunk, 0, count);
        }
        if (buffer.size() == 0) throw new IOException();
        return UTF_8.newDecoder().decode(ByteBuffer.wrap(buffer.toByteArray())).toString();
    }
}
