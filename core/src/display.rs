//! Cielo's HDMI timing catalog and EDID 1.3 codec.
//!
//! The renderer can select a known size or import a complete EDID. It cannot
//! construct a new timing by changing the clock on a catalog entry.
use crate::with_buffer;
use std::io::Write;

const HEADER: [u8; 8] = [0, 255, 255, 255, 255, 255, 255, 0];
const BLOCK: usize = 128;
const EDID_LEN: usize = 2 * BLOCK;

#[derive(Clone, Copy)]
struct Timing {
    width: u16,
    height: u16,
    hz: u16,
    vic: u16,             // CTA video identification code, zero for reduced blanking
    clock: u16,           // 10 kHz units
    horizontal: [u16; 3], // blanking, front porch, sync width
    vertical: [u16; 3],
    experimental: bool,
}

impl Timing {
    const fn cta(
        size: [u16; 2],
        hz: u16,
        vic: u16,
        clock: u16,
        horizontal: [u16; 3],
        vertical: [u16; 3],
        experimental: bool,
    ) -> Self {
        Self {
            width: size[0],
            height: size[1],
            hz,
            vic,
            clock,
            horizontal,
            vertical,
            experimental,
        }
    }

    const fn reduced(width: u16, height: u16, clock: u16, blank: u16, sync: u16) -> Self {
        Self {
            width,
            height,
            hz: 60,
            vic: 0,
            clock,
            horizontal: [160, 48, 32],
            vertical: [blank, 3, sync],
            experimental: false,
        }
    }

    // CVT reduced blanking v1: reserve >460 us for vertical blanking, then
    // round the clock down to a multiple of 250 kHz. Use exact integer math.
    const fn custom(width: u16, height: u16, hz: u16, sync: u16) -> Self {
        let lines_per_second = height as u64 * hz as u64;
        let active = 1_000_000 - 460 * hz as u64;
        let blank = lines_per_second * 460 / active + 1;
        let clock = 25 * ((width as u64 + 160) * lines_per_second * 4 / active);
        Self {
            hz,
            experimental: true,
            ..Self::reduced(width, height, clock as u16, blank as u16, sync)
        }
    }

    fn words(self) -> [u16; 12] {
        let [hb, hf, hs] = self.horizontal;
        let [vb, vf, vs] = self.vertical;
        [
            self.width,
            self.height,
            self.hz,
            self.vic,
            self.clock,
            hb,
            hf,
            hs,
            vb,
            vf,
            vs,
            self.experimental.into(),
        ]
    }
}

// Order determines product IDs on already paired computers. Append only.
const BOTH: usize = 13;
const MODES: &[Timing] = &[
    Timing::reduced(1280, 800, 7100, 23, 6),
    Timing::reduced(1440, 900, 8875, 26, 6),
    Timing::reduced(1680, 1050, 11900, 30, 6),
    Timing::cta([1280, 720], 60, 4, 7425, [370, 110, 40], [30, 5, 5], false),
    Timing::cta(
        [1920, 1080],
        60,
        16,
        14850,
        [280, 88, 44],
        [45, 4, 5],
        false,
    ),
    Timing::custom(1280, 832, 60, 10),
    Timing::custom(1440, 932, 60, 10),
    Timing::custom(1512, 982, 60, 10),
    Timing::custom(1728, 1080, 60, 6),
    Timing::custom(1720, 720, 60, 10),
    Timing::custom(1920, 800, 60, 10),
    Timing::custom(1920, 810, 60, 10),
    Timing::custom(1920, 540, 60, 10),
    // Comet Pro only
    Timing::reduced(1920, 1200, 15400, 35, 6),
    Timing::reduced(2560, 1440, 24150, 41, 5),
    Timing::cta(
        [3840, 2160],
        30,
        95,
        29700,
        [560, 176, 88],
        [90, 8, 10],
        false,
    ),
    Timing::custom(2560, 1600, 30, 6),
    Timing::custom(2880, 1800, 40, 6),
    Timing::cta(
        [2560, 1080],
        60,
        90,
        19800,
        [440, 248, 44],
        [20, 4, 5],
        true,
    ),
    Timing::custom(3440, 1440, 30, 10),
    Timing::custom(2560, 720, 60, 10),
];

/// Return a contiguous table of 12 little-endian u16 fields per timing.
#[no_mangle]
pub extern "C" fn display_profiles(jet: i32) -> i32 {
    let modes = match jet {
        0 => MODES,
        1 => &MODES[..BOTH],
        _ => return 0,
    };
    with_buffer(|buf| {
        for (dst, word) in buf
            .as_chunks_mut::<2>()
            .0
            .iter_mut()
            .zip(modes.iter().flat_map(|m| m.words()))
        {
            dst.copy_from_slice(&word.to_le_bytes());
        }
    });
    modes.len() as i32
}

fn high(a: u16, b: u16) -> u8 {
    (((a >> 8) << 4) | (b >> 8)) as u8
}

fn checksum(bytes: &[u8]) -> u8 {
    bytes.iter().copied().fold(0, u8::wrapping_add)
}

fn encode(index: usize) -> [u8; EDID_LEN] {
    let mode = MODES[index];
    let Timing {
        width: w,
        height: h,
        hz,
        clock,
        vic,
        horizontal: [hb, hf, hs],
        vertical: [vb, vf, vs],
        ..
    } = mode;
    let physical_w = 520u16;
    let physical_h =
        ((u32::from(physical_w) * u32::from(h) + u32::from(w) / 2) / u32::from(w)) as u16;
    let mut data = [0u8; EDID_LEN];
    data[..8].copy_from_slice(&HEADER);
    // CKV product, EDID 1.3, digital RGB, gamma 2.2 and sRGB.
    data[8..12].copy_from_slice(&[0x0d, 0x76, index as u8 + 1, 0xc1]);
    data[16..25].copy_from_slice(&[
        1,
        36,
        1,
        3,
        0x80,
        52,
        ((physical_h + 5) / 10) as u8,
        120,
        0x0e,
    ]);
    data[25..36].copy_from_slice(&[
        0xee, 0x91, 0xa3, 0x54, 0x4c, 0x99, 0x26, 0x0f, 0x50, 0x54, 0x20,
    ]);
    data[38..54].fill(1);
    data[54..56].copy_from_slice(&clock.to_le_bytes());
    data[56..72].copy_from_slice(&[
        w as u8,
        hb as u8,
        high(w, hb),
        h as u8,
        vb as u8,
        high(h, vb),
        hf as u8,
        hs as u8,
        ((vf << 4) | vs) as u8,
        (((hf >> 8) << 6) | ((hs >> 8) << 4) | ((vf >> 4) << 2) | (vs >> 4)) as u8,
        physical_w as u8,
        physical_h as u8,
        high(physical_w, physical_h),
        0,
        0,
        if vic == 0 { 0x1a } else { 0x1e },
    ]);
    data[75] = 0xfc;
    // Four digits per dimension fit the descriptor exactly. Append LF only
    // when there is room and pad the rest with spaces per EDID 1.3.
    let mut name = &mut data[77..90];
    write!(name, "CKV {w}x{h}").expect("catalog dimensions fit the descriptor");
    if let Some((lf, pad)) = name.split_first_mut() {
        *lf = b'\n';
        pad.fill(b' ');
    }
    let max_h = (u32::from(clock) * 10).div_ceil(u32::from(w + hb)).max(45);
    let max_clock = clock.max(7425).div_ceil(1000);
    data[93] = 0xfd;
    data[95..100].copy_from_slice(&[(hz - 1) as u8, 61, 30, max_h as u8, max_clock as u8]);
    data[101] = b'\n';
    data[102..108].fill(b' ');
    data[111] = 0x10;
    data[126] = 1;

    // CTA: only block zero has a native detailed timing. Keep fallback modes
    // within the native height to avoid having a fallback supersede it.
    let video: &[u8] = match (vic, h >= 720) {
        (0, false) => &[1],
        (0, true) | (4, _) => &[4, 1],
        (_, false) => &[vic as u8, 1],
        (_, true) => &[vic as u8, 4, 1],
    };
    let tmds = clock.div_ceil(500).max(33) as u8;
    let hdmi = [3, 12, 0, 0x10, 0, 0, tmds, 0x20, 0, 0x20, 1];
    let hdmi_len = if vic == 95 { 11 } else { 7 }; // HDMI VIC 1 for UHD
    let cta = &mut data[BLOCK..];
    cta[..4].copy_from_slice(&[2, 3, 0, 0xc1]); // underscan, basic audio and one native DTD
    let mut pos = 4;
    for (tag, payload) in [
        (2, video),
        (1, &[9, 7, 1]),
        (4, &[1, 0, 0]),
        (3, &hdmi[..hdmi_len]),
        (7, &[0, 0x4a]),
    ] {
        cta[pos] = (tag << 5) | payload.len() as u8;
        pos += 1;
        cta[pos..pos + payload.len()].copy_from_slice(payload);
        pos += payload.len();
    }
    cta[2] = pos as u8;
    for block in data.as_chunks_mut::<BLOCK>().0 {
        block[BLOCK - 1] = checksum(&block[..BLOCK - 1]).wrapping_neg();
    }
    data
}

/// Always resolve the requested dimensions against the catalog.
#[no_mangle]
pub extern "C" fn display_encode(width: i32, height: i32) -> i32 {
    let Some(index) = MODES
        .iter()
        .position(|m| i32::from(m.width) == width && i32::from(m.height) == height)
    else {
        return 0;
    };
    with_buffer(|buf| buf[..EDID_LEN].copy_from_slice(&encode(index)));
    EDID_LEN as i32
}

#[repr(i32)]
#[derive(Debug, PartialEq)]
enum Invalid {
    Format = -1,
    Header = -2,
    Extensions = -3,
    FirstChecksum = -4,
    SecondChecksum = -5,
}

#[derive(Debug, PartialEq)]
struct Summary {
    width: u16,
    height: u16,
    title: [u8; 13],
}

fn parse(bytes: &[u8]) -> Result<Summary, Invalid> {
    if !matches!(bytes.len(), BLOCK | EDID_LEN) {
        return Err(Invalid::Format);
    }
    if !bytes.starts_with(&HEADER) {
        return Err(Invalid::Header);
    }
    if bytes[126] as usize != bytes.len() / BLOCK - 1 {
        return Err(Invalid::Extensions);
    }
    if checksum(&bytes[..BLOCK]) != 0 {
        return Err(Invalid::FirstChecksum);
    }
    if checksum(&bytes[BLOCK..]) != 0 {
        return Err(Invalid::SecondChecksum);
    }
    let mut title = [0; 13];
    for d in bytes[54..126].as_chunks::<18>().0 {
        if d.starts_with(&[0, 0, 0, 0xfc]) {
            title.copy_from_slice(&d[5..]);
        }
    }
    let mut width = 0;
    let mut height = 0;
    if bytes[54] != 0 || bytes[55] != 0 {
        width = u16::from(bytes[56]) | (u16::from(bytes[58] & 0xf0) << 4);
        height = u16::from(bytes[59]) | (u16::from(bytes[61] & 0xf0) << 4);
    }
    Ok(Summary {
        width,
        height,
        title,
    })
}

fn decode_hex(buf: &mut [u8], len: usize) -> Result<usize, Invalid> {
    if !matches!(len, 256 | 512) || len > buf.len() {
        return Err(Invalid::Format);
    }
    for i in 0..(len / 2) {
        let hex = |b: u8| (b as char).to_digit(16).ok_or(Invalid::Format);
        buf[i] = ((hex(buf[2 * i])? << 4) | hex(buf[2 * i + 1])?) as u8;
    }
    let bytes = len / 2;
    let summary = parse(&buf[..bytes])?;
    // Preferred dimensions as u16 LE and raw 13-byte monitor descriptor.
    let meta = buf.get_mut(bytes..bytes + 17).ok_or(Invalid::Format)?;
    meta[..2].copy_from_slice(&summary.width.to_le_bytes());
    meta[2..4].copy_from_slice(&summary.height.to_le_bytes());
    meta[4..17].copy_from_slice(&summary.title);
    Ok(bytes)
}

/// Read compact ASCII hex, return decoded length or a stable negative error.
#[no_mangle]
pub extern "C" fn display_decode(len: i32) -> i32 {
    with_buffer(|buf| match decode_hex(buf, len as usize) {
        Ok(n) => n as i32,
        Err(reason) => reason as i32,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn generated_profiles_are_valid_and_consistent() {
        for (index, mode) in MODES.iter().enumerate() {
            let bytes = encode(index);
            let info = parse(&bytes).unwrap();
            assert_eq!((info.width, info.height), (mode.width, mode.height));
            assert_eq!(bytes[10] as usize, index + 1);
            assert!(mode.clock <= 29700);
            if index < BOTH {
                assert!(mode.width <= 1920 && mode.height <= 1080 && mode.clock <= 14850);
            }
            for [blank, front, sync] in [mode.horizontal, mode.vertical] {
                assert!(front > 0 && sync > 0 && front + sync < blank);
            }
            for i in 0..EDID_LEN {
                let mut damaged = bytes;
                damaged[i] ^= 0x80;
                assert!(parse(&damaged).is_err());
            }
        }
    }

    #[test]
    fn single_block_and_hex_errors() {
        let mut bytes = [0; BLOCK];
        bytes[..8].copy_from_slice(&HEADER);
        bytes[BLOCK - 1] = checksum(&bytes).wrapping_neg();
        assert_eq!(parse(&bytes).unwrap().width, 0);
        let mut hex = vec![b'0'; BLOCK * 2];
        hex[..16].copy_from_slice(b"00FfFfFfFfFfFf00");
        hex[254..].copy_from_slice(b"06");
        let mut bad = hex.clone();
        bad[32] = b'X';
        assert_eq!(decode_hex(&mut bad, 256), Err(Invalid::Format));
        assert_eq!(decode_hex(&mut hex, 256), Ok(BLOCK));
        assert_eq!(hex[..BLOCK], bytes);
        assert_eq!(decode_hex(&mut hex, usize::MAX), Err(Invalid::Format));
    }

    #[test]
    fn api_rejects_unknown_modes_and_invalid_input() {
        assert_eq!(display_profiles(-1), 0);
        assert_eq!(display_encode(1024, 768), 0);
        assert_eq!(display_encode(-1, 1080), 0);
        assert_eq!(display_decode(-1), Invalid::Format as i32);
        assert_eq!(display_decode(513), Invalid::Format as i32);
    }
}
