//! USB usage mapping and wire formats shared by both native shells.
//!
//! The caller writes ASCII key codes (never clipboard text) to the beginning
//! of the scratch page. Packet functions return a byte count, or zero for
//! invalid input. Motion returns a concatenation of complete four-byte frames.

use crate::with_buffer;

const MAX_NAME: usize = 32;
const JET: i32 = 1;
const GL: i32 = 0;
const BUTTON_MASK: i32 = 0x1f;

// Retries are scoped to the transport, not the sign-in flow. Never retry
// authenticated commands or keystrokes. A new link starts with empty input.
#[no_mangle]
pub extern "C" fn input_retry(device: i32, failures: i32) -> i32 {
    let initial = match device {
        GL => 500,
        JET => 600,
        _ => return 0,
    };
    (initial << failures.clamp(0, 5)).min(10_000)
}

// KVMD heartbeat policy: 0 retires the channel, 1 sends the single-octet
// binary ping, 2 sends a JSON ping supported even by older firmware.
#[no_mangle]
pub extern "C" fn input_heartbeat(age_ms: f64, legacy: i32) -> i32 {
    if !age_ms.is_finite() || !(0.0..=15_000.0).contains(&age_ms) {
        0
    } else if legacy != 0 || age_ms > 3_500.0 {
        2
    } else {
        1
    }
}

fn name(bytes: &[u8], len: i32) -> Option<&[u8]> {
    if !(1..=MAX_NAME as i32).contains(&len) {
        return None;
    }
    let key = &bytes[..len as usize];
    (key[0].is_ascii_alphabetic() && key.iter().all(u8::is_ascii_alphanumeric)).then_some(key)
}

fn button(key: &[u8]) -> i32 {
    match key {
        b"left" => 1,
        b"right" => 2,
        b"middle" => 4,
        b"up" => 8,
        b"down" => 16,
        _ => 0,
    }
}

#[no_mangle]
pub extern "C" fn input_button(len: i32) -> i32 {
    with_buffer(|buf| name(buf, len).map_or(0, button))
}

// HID usage page 0x07, indexed by KeyboardEvent.code. 0x32 is the USB
// non-US hash position, not a second spelling of the ISO backslash key.
fn usage(key: &[u8]) -> i32 {
    match key {
        [b'K', b'e', b'y', letter @ b'A'..=b'Z'] => return 4 + i32::from(*letter - b'A'),
        [b'D', b'i', b'g', b'i', b't', d @ b'0'..=b'9'] => {
            return 30 + i32::from((*d - b'0' + 9) % 10)
        }
        [b'N', b'u', b'm', b'p', b'a', b'd', d @ b'0'..=b'9'] => {
            return 89 + i32::from((*d - b'0' + 9) % 10)
        }
        [b'F', digit @ b'1'..=b'9', rest @ ..] if rest.len() <= 1 => {
            let n = i32::from(*digit - b'0');
            let n = match rest {
                [] => n,
                [d @ b'0'..=b'9'] => 10 * n + i32::from(*d - b'0'),
                _ => return 0,
            };
            return match n {
                1..=12 => 57 + n,
                13..=24 => 91 + n,
                _ => 0,
            };
        }
        _ => {}
    }
    const ROWS: &[(i32, &[&str])] = &[
        (
            40,
            &[
                "Enter",
                "Escape",
                "Backspace",
                "Tab",
                "Space",
                "Minus",
                "Equal",
                "BracketLeft",
                "BracketRight",
                "Backslash",
            ],
        ),
        (
            51,
            &[
                "Semicolon",
                "Quote",
                "Backquote",
                "Comma",
                "Period",
                "Slash",
                "CapsLock",
            ],
        ),
        (
            70,
            &[
                "PrintScreen",
                "ScrollLock",
                "Pause",
                "Insert",
                "Home",
                "PageUp",
                "Delete",
                "End",
                "PageDown",
                "ArrowRight",
                "ArrowLeft",
                "ArrowDown",
                "ArrowUp",
                "NumLock",
                "NumpadDivide",
                "NumpadMultiply",
                "NumpadSubtract",
                "NumpadAdd",
                "NumpadEnter",
            ],
        ),
        (
            99,
            &[
                "NumpadDecimal",
                "IntlBackslash",
                "ContextMenu",
                "Power",
                "NumpadEqual",
            ],
        ),
        (
            127,
            &["AudioVolumeMute", "AudioVolumeUp", "AudioVolumeDown"],
        ),
        (
            224,
            &[
                "ControlLeft",
                "ShiftLeft",
                "AltLeft",
                "MetaLeft",
                "ControlRight",
                "ShiftRight",
                "AltRight",
                "MetaRight",
            ],
        ),
    ];
    for &(first, keys) in ROWS {
        if let Some(i) = keys.iter().position(|s| s.as_bytes() == key) {
            return first + i as i32;
        }
    }
    0
}

#[no_mangle]
pub extern "C" fn input_usage(len: i32) -> i32 {
    with_buffer(|buf| name(buf, len).map_or(0, usage))
}

// GL accepts physical codes beyond the keyboard page (e.g. vendor-specific
// keys). Keep its syntax independent from the more restrictive Jet table.
#[no_mangle]
pub extern "C" fn input_gl_switch(op: i32, pressed: i32, len: i32) -> i32 {
    with_buffer(|buf| {
        let Some(key) = name(buf, len) else {
            return 0;
        };
        if !(op == 1 || op == 2 && button(key) != 0) || !(0..=1).contains(&pressed) {
            return 0;
        }
        buf.copy_within(..len as usize, 2);
        buf[0] = op as u8;
        buf[1] = pressed as u8;
        len + 2
    })
}

fn jet_usage(n: i32) -> bool {
    matches!(n, 4..=49 | 51..=115 | 127..=129 | 224..=231)
}

#[no_mangle]
pub extern "C" fn input_jet_key(code: i32, down: i32) -> i32 {
    if !jet_usage(code) || !(0..=1).contains(&down) {
        return 0;
    }
    with_buffer(|buf| buf[..3].copy_from_slice(&[5, code as u8, down as u8]));
    3
}

// A complete keyboard report contains one modifier octet and six regular
// usages. Reject rollover instead of silently dropping a pressed key.
#[no_mangle]
pub extern "C" fn input_jet_chord(len: i32) -> i32 {
    if !(0..=14).contains(&len) {
        return 0;
    }
    with_buffer(|buf| {
        let mut report = [2, 0, 0, 0, 0, 0, 0, 0];
        let mut next = 2;
        for &code in &buf[..len as usize] {
            if !jet_usage(i32::from(code)) {
                return 0;
            }
            if code >= 224 {
                report[1] |= 1 << (code - 224);
            } else {
                if next == report.len() {
                    return 0;
                }
                report[next] = code;
                next += 1;
            }
        }
        buf[..report.len()].copy_from_slice(&report);
        report.len() as i32
    })
}

// Match Math.round at negative half steps. Rust's round() breaks ties away
// from zero and would shift alternating movements by a pixel.
fn rounded(value: f64) -> i32 {
    let low = value.floor();
    low as i32 + i32::from(value >= low + 0.5)
}

fn valid_device(device: i32, mask: i32) -> bool {
    match device {
        GL => mask == 0,
        JET => (0..=BUTTON_MASK).contains(&mask),
        _ => false,
    }
}

#[no_mangle]
pub extern "C" fn input_absolute(device: i32, x: f64, y: f64, mask: i32) -> i32 {
    if !valid_device(device, mask) || !x.is_finite() || !y.is_finite() {
        return 0;
    }
    let signed = |v: f64| rounded(v.clamp(-32768.0, 32767.0));
    // Jet's absolute tablet exposes [0, 32767] as big-endian i32 axes.
    let tablet = |v: f64| ((signed(v) + 32768) * 32767 + 32767) / 65535;
    with_buffer(|buf| {
        buf[0] = 3;
        if device == JET {
            buf[1..5].copy_from_slice(&tablet(x).to_be_bytes());
            buf[5..9].copy_from_slice(&tablet(y).to_be_bytes());
            buf[9] = mask as u8;
            10
        } else {
            buf[1..3].copy_from_slice(&(signed(x) as i16).to_be_bytes());
            buf[3..5].copy_from_slice(&(signed(y) as i16).to_be_bytes());
            5
        }
    })
}

#[no_mangle]
pub extern "C" fn input_relative(device: i32, dx: f64, dy: f64, mask: i32) -> i32 {
    if !valid_device(device, mask) || !dx.is_finite() || !dy.is_finite() {
        return 0;
    }
    let delta = |v: f64| rounded(v.clamp(-2048.0, 2048.0));
    let (mut dx, mut dy) = (delta(dx), delta(dy));
    // Jet also uses relative reports with zero movement for button edges.
    let count = ((dx.abs().max(dy.abs()) + 126) / 127).max(i32::from(device == JET));
    with_buffer(|buf| {
        // Divide the remainder among the remaining frames, preserving the
        // total displacement and keeping each axis in [-127, 127].
        for (packet, remaining) in buf.as_chunks_mut::<4>().0.iter_mut().zip((1..=count).rev()) {
            let x = rounded(f64::from(dx) / f64::from(remaining));
            let y = rounded(f64::from(dy) / f64::from(remaining));
            dx -= x;
            dy -= y;
            if device == JET {
                packet.copy_from_slice(&[6, x as u8, y as u8, mask as u8]);
            } else {
                packet.copy_from_slice(&[4, 0, x as u8, y as u8]);
            }
        }
    });
    count * 4
}

#[no_mangle]
pub extern "C" fn input_wheel(x: f64, y: f64) -> i32 {
    if !x.is_finite() || !y.is_finite() {
        return 0;
    }
    let delta = |v: f64| rounded(v.clamp(-127.0, 127.0)) as u8;
    let (x, y) = (delta(x), delta(y));
    if x == 0 && y == 0 {
        return 0;
    }
    with_buffer(|buf| buf[..4].copy_from_slice(&[5, 0, x, y]));
    4
}

#[cfg(test)]
mod tests {
    use super::*;

    fn write(data: &[u8]) -> i32 {
        with_buffer(|buf| buf[..data.len()].copy_from_slice(data));
        data.len() as i32
    }

    fn packet(len: i32) -> Vec<u8> {
        with_buffer(|buf| buf[..len as usize].to_vec())
    }

    #[test]
    fn retries_are_bounded_even_after_a_prolonged_outage() {
        for (device, schedule) in [
            (GL, [500, 1000, 2000, 4000, 8000, 10000]),
            (JET, [600, 1200, 2400, 4800, 9600, 10000]),
        ] {
            for (attempt, delay) in schedule.into_iter().enumerate() {
                assert_eq!(input_retry(device, attempt as i32), delay);
            }
            assert_eq!(input_retry(device, i32::MAX), 10_000);
        }
        assert_eq!(input_retry(2, 4), 0);
    }

    #[test]
    fn heartbeat_negotiates_before_disconnect() {
        assert_eq!(input_heartbeat(0., 0), 1);
        assert_eq!(input_heartbeat(3500., 0), 1);
        assert_eq!(input_heartbeat(3500.1, 0), 2);
        assert_eq!(input_heartbeat(0., 1), 2);
        assert_eq!(input_heartbeat(15000., 1), 2);
        assert_eq!(input_heartbeat(15000.1, 1), 0);
        assert_eq!(input_heartbeat(f64::NAN, 0), 0);
    }

    #[test]
    fn physical_codes_do_not_alias_or_wrap() {
        for (name, expected) in [
            ("KeyA", 4),
            ("KeyZ", 29),
            ("Digit1", 30),
            ("Digit0", 39),
            ("Enter", 40),
            ("Backslash", 49),
            ("Semicolon", 51),
            ("F1", 58),
            ("F12", 69),
            ("PrintScreen", 70),
            ("NumpadEnter", 88),
            ("Numpad1", 89),
            ("Numpad0", 98),
            ("IntlBackslash", 100),
            ("F13", 104),
            ("F24", 115),
            ("AudioVolumeMute", 127),
            ("AudioVolumeDown", 129),
            ("ControlLeft", 224),
            ("MetaRight", 231),
        ] {
            assert_eq!(input_usage(write(name.as_bytes())), expected, "{name}");
        }
        for bad in [
            "F0", "F01", "F25", "F1x", "F120", "Keya", "DigitA", "NumPad0", "Key1", "KeyZz",
        ] {
            assert_eq!(input_usage(write(bad.as_bytes())), 0, "{bad}");
        }
        for n in [-1, 0, 33, i32::MAX] {
            assert_eq!(input_usage(n), 0);
            assert_eq!(input_gl_switch(1, 0, n), 0);
        }
    }

    #[test]
    fn switch_validation_and_protocol_specific_names() {
        assert_eq!(
            packet(input_gl_switch(1, 1, write(b"MetaRight"))),
            b"\x01\x01MetaRight"
        );
        assert_eq!(
            packet(input_gl_switch(2, 0, write(b"down"))),
            b"\x02\x00down"
        );
        for s in ["bad code", "1Left", "Key\0Z", "keyñ", ""] {
            assert_eq!(input_gl_switch(1, 0, write(s.as_bytes())), 0);
        }
        assert_eq!(input_gl_switch(2, 1, write(b"Left")), 0);
        assert_eq!(input_gl_switch(3, 1, write(b"KeyA")), 0);
        assert_eq!(input_gl_switch(1, 2, write(b"KeyA")), 0);
        assert_eq!(input_button(write(b"right")), 2);
        assert_eq!(input_button(write(b"middle")), 4);
    }

    #[test]
    fn jet_holds_and_boot_keyboard_rollover() {
        assert_eq!(packet(input_jet_key(231, 0)), [5, 231, 0]);
        assert_eq!(input_jet_key(50, 1), 0);
        assert_eq!(input_jet_key(232, 1), 0);
        assert_eq!(
            packet(input_jet_chord(write(&[224, 225, 231, 11, 4]))),
            [2, 131, 11, 4, 0, 0, 0, 0]
        );
        assert_eq!(packet(input_jet_chord(0)), [2, 0, 0, 0, 0, 0, 0, 0]);
        assert_eq!(input_jet_chord(write(&[4, 5, 6, 7, 8, 9, 10])), 0);
        assert_eq!(input_jet_chord(write(&[224, 0])), 0);
        assert_eq!(input_jet_chord(i32::MAX), 0);
    }

    #[test]
    fn pointer_boundaries_and_endianness() {
        assert_eq!(
            packet(input_absolute(GL, -90000., 90000., 0)),
            [3, 128, 0, 127, 255]
        );
        assert_eq!(
            packet(input_absolute(JET, -32768., 32767., 17)),
            [3, 0, 0, 0, 0, 0, 0, 127, 255, 17]
        );
        assert_eq!(
            packet(input_absolute(JET, 0., 0., 0)),
            [3, 0, 0, 64, 0, 0, 0, 64, 0, 0]
        );
        assert_eq!(packet(input_wheel(-127.9, 500.0)), [5, 0, 129, 127]);
        assert_eq!(packet(input_wheel(-1.5, 1.5)), [5, 0, 255, 2]);
        assert_eq!(input_wheel(-0.5, 0.4), 0);
        assert_eq!(input_absolute(GL, f64::NAN, 0., 0), 0);
        assert_eq!(input_absolute(JET, 0., 0., 32), 0);
        assert_eq!(input_relative(GL, 0., f64::INFINITY, 0), 0);
        assert_eq!(input_relative(-1, 0., 0., 0), 0);
        assert_eq!(packet(input_relative(JET, 0., 0., 3)), [6, 0, 0, 3]);
    }

    #[test]
    fn signed_relative_steps_conserve_every_clamped_displacement() {
        for device in [GL, JET] {
            let mask = if device == JET { 5 } else { 0 };
            for dx in -2050i32..=2050 {
                let dy = -dx / 3;
                let report = packet(input_relative(device, f64::from(dx), f64::from(dy), mask));
                let mut sum = (0, 0);
                for p in report.as_chunks::<4>().0 {
                    let [x, y] = if device == GL {
                        assert_eq!(&p[..2], [4, 0]);
                        [p[2], p[3]]
                    } else {
                        assert_eq!((p[0], p[3]), (6, 5));
                        [p[1], p[2]]
                    };
                    assert!(x != 128 && y != 128);
                    sum.0 += i32::from(x as i8);
                    sum.1 += i32::from(y as i8);
                }
                assert_eq!(sum, (dx.clamp(-2048, 2048), dy));
            }
        }
    }
}
