//! Apply Comet playback preferences to a browser-generated local WebRTC
//! description. No remote offer or answer is rewritten. Keep the sender's
//! camera codecs and the browser's ICE attributes intact.
use crate::with_buffer;
use std::io::Write;
use std::str;

const MAX_SDP: usize = 32 * 1024;
const CRLF: &[u8] = b"\r\n";

/// Choose an unoccupied payload across *all* media sections, including senders
/// that follow the screen in a BUNDLE. None means leave FEC as negotiated.
fn available_payload(sdp: &str) -> Option<Option<u8>> {
    let mut used = [false; 128];
    let mut media = false;
    for line in sdp.lines() {
        let bytes = line.as_bytes();
        if !bytes.first()?.is_ascii_lowercase()
            || bytes.get(1) != Some(&b'=')
            || line.contains(['\r', '\0'])
        {
            return None;
        }
        let Some(description) = line.strip_prefix("m=") else {
            continue;
        };
        let mut fields = description.split_ascii_whitespace();
        let kind = fields.next()?;
        let port = fields.next()?.split('/').next()?.parse::<u16>().ok()?;
        fields.next()?; // protocol
        let first = fields.next()?;
        if !matches!(kind, "audio" | "video") {
            continue;
        }
        media |= port != 0;
        for raw in std::iter::once(first).chain(fields) {
            let pt = raw.parse::<usize>().ok()?;
            *used.get_mut(pt)? = true;
        }
    }
    if !media {
        return None;
    }
    Some(
        std::iter::once(123)
            .chain(96..=127)
            .chain(35..=65)
            .find(|&p| !used[p as usize]),
    )
}

fn attribute<'a>(line: &'a str, key: &str) -> Option<(&'a str, &'a str)> {
    let (name, rest) = line.split_once(':')?;
    if !name.eq_ignore_ascii_case(key) {
        return None;
    }
    rest.split_once(' ')
}

fn codec(line: &str, name: &str) -> Option<u8> {
    let (id, value) = attribute(line, "a=rtpmap")?;
    let codec = value.split_ascii_whitespace().next()?;
    let exact = codec.eq_ignore_ascii_case(name);
    if exact
        || codec.rsplit_once('/').is_some_and(|(base, channels)| {
            base.eq_ignore_ascii_case(name) && channels.parse::<u8>().is_ok()
        })
    {
        return id.parse::<u8>().ok().filter(|&p| p < 128);
    }
    None
}

fn write_opus(out: &mut &mut [u8], pt: u8, options: &str) -> Option<()> {
    write!(out, "a=fmtp:{pt} ").ok()?;
    for option in options.split(';') {
        let key = option.split_once('=').map_or(option, |x| x.0).trim();
        if key.is_empty()
            || key.eq_ignore_ascii_case("stereo")
            || key.eq_ignore_ascii_case("sprop-stereo")
        {
            continue;
        }
        out.write_all(option.as_bytes()).ok()?;
        out.write_all(b";").ok()?;
    }
    out.write_all(b"stereo=1;sprop-stereo=1\r\n").ok()
}

/// Return None for invalid or oversized input/output. No partial description
/// is ever exposed to the WebRTC implementation.
fn rewrite(input: &[u8], offer: bool, mut output: &mut [u8]) -> Option<usize> {
    let capacity = output.len();
    let mut rest = str::from_utf8(input).ok()?.trim_end();
    if rest.lines().next()? != "v=0" {
        return None;
    }
    let mut free = available_payload(rest)?.filter(|_| offer);
    while !rest.is_empty() {
        let end = rest.find("\nm=").map_or(rest.len(), |i| i + 1);
        let (section, tail) = rest.split_at(end);
        rest = tail;
        let mut lines = section.trim_end().lines();
        let first = lines.next()?;
        let disabled = first.split_ascii_whitespace().nth(1) == Some("0");
        let mut fec = None;
        if !disabled && first.starts_with("m=video ") && lines.clone().any(|s| s == "a=recvonly") {
            // At most the first receiving screen, never the USB camera.
            fec = free.take().filter(|_| {
                !lines
                    .clone()
                    .any(|s| codec(s, "flexfec-03/90000").is_some())
            });
        }
        output.write_all(first.as_bytes()).ok()?;
        if let Some(pt) = fec {
            write!(output, " {pt}").ok()?;
        }
        output.write_all(CRLF).ok()?;
        let mut opus = if !disabled && first.starts_with("m=audio ") {
            lines.clone().find_map(|s| codec(s, "opus/48000"))
        } else {
            None
        };
        for line in lines {
            if let (Some(pt), Some((id, options))) = (opus, attribute(line, "a=fmtp")) {
                if id.parse::<u8>().ok() == Some(pt) {
                    write_opus(&mut output, pt, options)?;
                    opus = None;
                    continue;
                }
            }
            output.write_all(line.as_bytes()).ok()?;
            output.write_all(CRLF).ok()?;
        }
        if let Some(pt) = opus {
            write_opus(&mut output, pt, "")?;
        }
        if let Some(pt) = fec {
            write!(
                output,
                "a=rtpmap:{pt} flexfec-03/90000\r\na=fmtp:{pt} repair-window=10000000\r\n"
            )
            .ok()?;
        }
    }
    Some(capacity - output.len())
}

/// Input and output occupy disjoint halves of a shared page. Clear all
/// transient SDP, including ICE credentials, except the returned output.
/// The caller clears that final range immediately after decoding it.
#[no_mangle]
pub extern "C" fn sdp_rewrite(length: i32, offer: i32) -> i32 {
    with_buffer(|page| {
        let (input, output) = page.split_at_mut(MAX_SDP);
        let count = match (input.get(..length as usize), offer) {
            (Some(bytes), 0 | 1) => rewrite(bytes, offer == 1, output).unwrap_or(0),
            _ => 0,
        };
        input[..count].copy_from_slice(&output[..count]);
        input[count..].fill(0);
        output.fill(0);
        count as i32
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn transform(sdp: &str, offer: bool) -> String {
        let mut out = [0; MAX_SDP];
        let size = rewrite(sdp.as_bytes(), offer, &mut out).unwrap();
        String::from_utf8(out[..size].to_vec()).unwrap()
    }

    #[test]
    fn screen_respects_later_video_audio_and_application_sections() {
        let sdp="v=0\ns=Québec 🎥\nm=video 9 UDP/TLS/RTP/SAVPF 96 97\na=recvonly\nm=video 9 UDP/TLS/RTP/SAVPF 98\na=sendonly\nm=audio 9 UDP/TLS/RTP/SAVPF 123\na=recvonly\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\n";
        let offer = transform(sdp, true);
        assert!(offer.contains("96 97 99\r\na=recvonly\r\na=rtpmap:99 flexfec-03/90000\r\na=fmtp:99 repair-window=10000000\r\n"));
        assert!(offer.contains("s=Québec 🎥\r\n"));
        assert!(offer.contains(" 98\r\na=sendonly\r\n"));
        assert_eq!(transform(&offer, true), offer);
        assert_eq!(transform(sdp, false), sdp.replace('\n', "\r\n"));
    }

    #[test]
    fn no_fec_for_disabled_camera_existing_or_exhausted_profiles() {
        let occupied = (96..=127)
            .chain(35..=65)
            .map(|p| p.to_string())
            .collect::<Vec<_>>()
            .join(" ");
        for section in [
            "m=video 9 RTP/SAVPF 96\na=sendonly".to_string(),
            "m=video 0 RTP/SAVPF 96\na=recvonly\nm=audio 9 RTP/SAVPF 8".to_string(),
            "m=video 9 RTP/SAVPF 96 123\na=recvonly\na=rtpmap:123 FlexFEC-03/90000".to_string(),
            format!("m=video 9 RTP/SAVPF {occupied}\na=recvonly"),
        ] {
            let text = format!("v=0\n{section}\n");
            assert_eq!(transform(&text, true), text.replace('\n', "\r\n"));
        }
    }

    #[test]
    fn opus_stereo_is_scoped_and_idempotent_for_offers_and_answers() {
        let sdp="v=0\nm=audio 9 RTP/SAVPF 111 8\na=rtpmap:111 OPUS/48000/2\na=fmtp:8 stereo=0\na=fmtp:111 minptime=10;STEREO=0;useinbandfec=1; sprop-stereo=0\nm=audio 9 RTP/SAVPF 97\na=rtpmap:97 opus/48000\n";
        for offer in [false, true] {
            let result = transform(sdp, offer);
            assert!(result.contains("a=fmtp:8 stereo=0\r\n"));
            assert!(result
                .contains("a=fmtp:111 minptime=10;useinbandfec=1;stereo=1;sprop-stereo=1\r\n"));
            assert!(result.ends_with("a=fmtp:97 stereo=1;sprop-stereo=1\r\n"));
            assert_eq!(transform(&result, offer), result);
        }
    }

    #[test]
    fn invalid_bounds_and_utf8_fall_back_without_leaving_partial_sdp() {
        for bytes in [
            b"\xff".as_slice(),
            b"v=0\nm=video 9 RTP/SAVPF 128",
            b"v=0\nmalformed",
            b"v=0\nm=video 9 RTP 96\na=\0",
        ] {
            with_buffer(|buf| buf[..bytes.len()].copy_from_slice(bytes));
            assert_eq!(sdp_rewrite(bytes.len() as i32, 1), 0);
            assert!(with_buffer(|buf| buf.iter().all(|b| *b == 0)));
        }
        let base = "v=0\nm=video 9 RTP 96\na=recvonly\ns=";
        with_buffer(|buf| {
            buf[..base.len()].copy_from_slice(base.as_bytes());
            buf[base.len()..MAX_SDP].fill(b'x');
        });
        for len in [MAX_SDP as i32, MAX_SDP as i32 + 1, -1] {
            assert_eq!(sdp_rewrite(len, 1), 0);
            assert!(with_buffer(|buf| buf.iter().all(|b| *b == 0)));
        }
    }
}
