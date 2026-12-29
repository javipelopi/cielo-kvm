package dev.cielo.kvm;

import org.json.JSONObject;

import okhttp3.MediaType;
import okhttp3.RequestBody;

/** Only named commands on the active, authenticated GL endpoint. */
final class GlTools {
    private GlTools() {}

    static JSONObject command(Link link, JSONObject args) throws Exception {
        if (link.isJet()) throw new Link.Failure("Esta función requiere GLKVM.");
        switch (args.getString("action")) {
            case "info": return link.get("info?fields=system");
            case "stream": return link.get("streamer");
            case "params": return link.get("system/get_param");
            case "capability": return link.get("system/capability");
            case "atx": return link.get("atx");
            case "finger": return link.get("fingerbot/exist");
            case "wol": return link.get("wol/list");
            case "keymaps": return link.get("hid/keymaps");
            case "ocr":
                JSONObject snap = link.get("streamer/snapshot?ocr=true");
                Object text = snap.opt("result");
                if (!(text instanceof String)) text = snap.optString("text", "");
                return new JSONObject().put("text", text);
            case "fingerClick": return link.get("fingerbot/click?press_time=500&angle_enum=1");
            case "wake":
                String mac = args.getString("mac");
                if (mac.matches("(?i)([a-f0-9]{2}:){5}[a-f0-9]{2}"))
                    return link.post("wol/wake?mac=" + mac);
                break;
            case "power":
                String button = args.getString("button");
                if (button.matches("power|power_long|reset"))
                    return link.post("atx/click?button=" + button);
                break;
            case "video":
                int fps = args.getInt("fps"), kbps = args.getInt("kbps");
                if (String.valueOf(fps).matches("15|24|30|50|60") && kbps >= 500 && kbps <= 20000)
                    return link.post("streamer/set_params?desired_fps=" + fps + "&h264_bitrate=" + kbps);
                break;
            case "privacy":
                if (args.get("value") instanceof Boolean)
                    return link.post("system/set_param?privacy_enable=" + args.getBoolean("value"));
                break;
            case "resetVideo": return link.post("streamer/reset");
            case "resetHid": return link.post("hid/reset");
            case "print":
                String input = args.getString("text");
                String map = args.optString("keymap", "");
                if (input.isEmpty() || input.length() > 4096 || !map.matches("[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,79}|")) break;
                String path = "/api/hid/print?limit=4096&slow=true" + (map.isEmpty() ? "" : "&keymap=" + map);
                return link.json(link.request(path, true)
                    .post(RequestBody.create(input, MediaType.get("text/plain; charset=utf-8"))).build());
            default: break;
        }
        throw new Link.Failure("Operación o parámetro no válido.");
    }
}
