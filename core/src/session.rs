//! Window-local session policy. TypeScript owns effects, including confirmation
//! dialogs and device I/O. Rust never receives the user's address or password.
const AUTO: i32 = 0;
#[cfg(test)]
const COMET: i32 = 1;
const JET: i32 = 2;

/// Resolve manual/automatic selection while enforcing a saved model and any
/// second probe performed after the user confirmed a device fingerprint.
/// 0 means unknown/incompatible, -1 means the device identity changed.
#[no_mangle]
pub extern "C" fn session_provider(
    selected: i32,
    saved: i32,
    observed: i32,
    confirmed: i32,
    http: i32,
) -> i32 {
    if [selected, saved, observed, confirmed]
        .iter()
        .any(|v| !(AUTO..=JET).contains(v))
    {
        return 0;
    }
    let resolved = if selected == AUTO { observed } else { selected };
    if resolved == AUTO || (http != 0 && resolved != JET) {
        return 0;
    }
    if [saved, observed, confirmed]
        .iter()
        .any(|&model| model != AUTO && model != resolved)
    {
        return -1;
    }
    resolved
}

// Values cross the Android display hand-off boundary. A capture flag only
// requests a notice. No flag ever grants camera or microphone access.
const LIVE: u32 = 1;
const PRACTICE: u32 = 2;
const FULLSCREEN: u32 = 4;
const PLAYBACK: u32 = 8;
const CAPTURE_NOTICE: u32 = 16;
const KNOWN: u32 = LIVE | PRACTICE | FULLSCREEN | PLAYBACK | CAPTURE_NOTICE;

#[no_mangle]
pub extern "C" fn session_resume(flags: u32) -> u32 {
    if flags & !KNOWN != 0 {
        return 0;
    }
    match flags & (LIVE | PRACTICE) {
        LIVE => flags,
        PRACTICE => flags & !PLAYBACK,
        _ => 0,
    }
}

#[no_mangle]
pub extern "C" fn session_retry(attempts: i32, down_ms: f64, since_retry_ms: f64) -> i32 {
    i32::from((0..2).contains(&attempts) && down_ms > 24_000. && since_retry_ms > 30_000.)
}

/// A weekly schedule uses local wall time. The part after midnight belongs
/// to yesterday, including when the week wraps from Saturday to Sunday.
#[no_mangle]
pub extern "C" fn session_scheduled(days: u32, start: u32, end: u32, day: u32, now: u32) -> i32 {
    if day > 6 || now >= 1440 || start >= 1440 || end >= 1440 || start == end || days > 127 {
        return 0;
    }
    let active = |day| days & (1u32 << day) != 0;
    i32::from(if start < end {
        active(day) && (start..end).contains(&now)
    } else {
        (now >= start && active(day)) || (now < end && active((day + 6) % 7))
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn protocol_selection() {
        assert_eq!(session_provider(AUTO, AUTO, COMET, COMET, 0), COMET);
        assert_eq!(session_provider(COMET, AUTO, AUTO, AUTO, 0), COMET);
        assert_eq!(session_provider(AUTO, AUTO, AUTO, AUTO, 0), 0);
        assert_eq!(session_provider(AUTO, JET, COMET, AUTO, 0), -1);
        assert_eq!(session_provider(AUTO, AUTO, JET, COMET, 0), -1);
        assert_eq!(session_provider(COMET, AUTO, JET, AUTO, 0), -1);
        assert_eq!(session_provider(AUTO, AUTO, JET, JET, 1), JET);
        assert_eq!(session_provider(AUTO, AUTO, COMET, AUTO, 1), 0);
        assert_eq!(session_provider(AUTO, AUTO, 3, AUTO, 0), 0);
    }

    #[test]
    fn resume_only_known_states() {
        for flags in 0..=255 {
            let safe = session_resume(flags);
            assert!(safe == 0 || matches!(safe & 3, LIVE | PRACTICE));
            assert!((safe & PRACTICE == 0) || (safe & PLAYBACK == 0));
            assert_eq!(session_resume(safe), safe);
            assert_eq!(safe & !flags, 0);
        }
        assert_eq!(session_resume(29), 29);
        assert_eq!(session_resume(31), 0);
        assert_eq!(session_resume(u32::MAX), 0);
    }

    #[test]
    fn retry_budget() {
        assert_eq!(session_retry(0, 24_001., 30_001.), 1);
        assert_eq!(session_retry(1, 24_000., 30_001.), 0);
        assert_eq!(session_retry(1, 24_001., 30_000.), 0);
        assert_eq!(session_retry(2, 50_000., 50_000.), 0);
        assert_eq!(session_retry(0, f64::NAN, 40_000.), 0);
    }

    #[test]
    fn overnight_week_boundary() {
        assert_eq!(session_scheduled(1 << 6, 1380, 60, 6, 1380), 1);
        assert_eq!(session_scheduled(1 << 6, 1380, 60, 0, 59), 1);
        assert_eq!(session_scheduled(1 << 6, 1380, 60, 0, 60), 0);
        assert_eq!(session_scheduled(1 << 6, 1380, 60, 1, 0), 0);
        assert_eq!(session_scheduled(127, 0, 0, 0, 0), 0);
    }
}
