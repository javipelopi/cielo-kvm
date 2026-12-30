//! Coordinates are signed HID positions across the entire decoded image.
//! The target's display, scaling and calibration are independent of the viewport.
#[no_mangle]
pub extern "C" fn pointer_fit(a: f64, b: f64) -> f64 {
    let scale = (b - a) / 0.6;
    if !(0.42..=1.7).contains(&scale) || (a - 0.2 * scale).abs() > 0.48 {
        return f64::NAN;
    }
    scale
}

#[no_mangle]
pub extern "C" fn pointer_position(unit: f64) -> i32 {
    (unit.clamp(0.0, 1.0) * 65535.0).round() as i32 - 32768
}

#[no_mangle]
pub extern "C" fn pointer_map(position: f64, offset: f64, scale: f64) -> i32 {
    let value = (position + 32768.) / 65535.;
    if !(0.42..=1.7).contains(&scale) || !(-0.48..=0.48).contains(&offset) {
        return pointer_position(value);
    }
    pointer_position((value - offset) / scale)
}

#[no_mangle]
pub extern "C" fn pointer_rotate(angle: i32, x: i32, y: i32) -> i32 {
    let x = x.clamp(-32768, 32767);
    let y = y.clamp(-32768, 32767);
    let (a, b) = match angle {
        90 => (y, -1 - x),
        180 => (-1 - x, -1 - y),
        270 => (-1 - y, x),
        _ => (x, y),
    };
    (a << 16) | (b & 0xffff)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn quarter_turns_are_lossless() {
        for i in -32768..=32767 {
            let rotated = pointer_rotate(90, i, -1 - i);
            let original = pointer_rotate(270, rotated >> 16, rotated as i16 as i32);
            assert_eq!(original >> 16, i);
            assert_eq!(original as i16 as i32, -1 - i);
        }
    }

    #[test]
    fn invalid_profiles_fall_back_to_raw_positions() {
        assert!(pointer_fit(0.4, 0.4).is_nan());
        assert!(pointer_fit(0.2, f64::NAN).is_nan());
        assert_eq!(pointer_map(456., f64::NAN, 1.), 456);
        assert_eq!(pointer_map(-100., 0., 0.), -100);
        assert_eq!(pointer_map(32767., -0.15, 0.5), 32767);
        assert_eq!(pointer_position(0.5), 0);
    }
}
