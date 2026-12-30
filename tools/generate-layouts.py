#!/usr/bin/env python3
"""Regenerate desktop XKB layouts offline using Python 3, libxkbcommon0,
xkb-data and iso-codes on Debian. Inspect the generated diff before release.
Only the generator needs these packages. No native code runs in the app.
"""
import ctypes as c
import json
from pathlib import Path
import unicodedata
from xml.etree import ElementTree

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "web/extra-layouts.ts"
NOTICE = ROOT / "THIRD_PARTY/xkeyboard-config.txt"
XKB = Path("/usr/share/X11/xkb")
CREDIT = Path("/usr/share/doc/xkb-data/copyright")
ISO = Path("/usr/share/iso-codes/json/iso_639-2.json")

# Include compact PC layouts. No IME, braille, special function rows, JIS,
# country-specific keys outside the 48 positions, or nonstandard layers.
SKIP = {"brai", "custom", "jp", "cn", "kr", "et", "md"}
CORE = set("us es ch de fr gb dk no fi se it pt pl latam".split())
# XKB variants have stable IDs in evdev.xml. Keep common international,
# ergonomic and multilingual variants, including regional scripts.
VARIANTS = {
    "us": "intl alt-intl altgr-intl colemak_dh colemak_dh_iso dvorak-intl dvorak-l dvorak-r dvp workman norman haw chr",
    "gb": "extd intl dvorak colemak gla",
    "es": "nodeadkeys cat dvorak winkeys", "latam": "nodeadkeys colemak",
    "de": "nodeadkeys qwerty dvorak", "ch": "fr fr_nodeadkeys de_nodeadkeys",
    "fr": "oss nodeadkeys afnor bepo bepo_afnor", "be": "oss nodeadkeys",
    "ca": "fr-legacy multix", "br": "nodeadkeys dvorak", "pt": "nodeadkeys",
    "it": "nodeadkeys winkeys", "nl": "std", "fi": "classic smi",
    "se": "nodeadkeys", "dk": "nodeadkeys", "no": "nodeadkeys",
    "gr": "simple polytonic", "ru": "phonetic typewriter tt", "bg": "phonetic",
    "by": "latin", "rs": "latin", "ua": "phonetic", "sk": "qwerty",
    "cz": "qwerty winkeys", "pl": "qwertz", "hu": "qwerty",
    "lt": "std", "ro": "std winkeys", "tr": "f intl", "il": "phonetic",
    "ara": "digits azerty", "iq": "ku", "ma": "tifinagh", "am": "phonetic western",
    "az": "cyrillic", "ir": "winkeys", "af": "ps", "kz": "latin",
    "bd": "probhat", "in": "bolnagri guj kan mal marathi ori guru tam tel urd-phonetic",
    "th": "pat", "vn": "us", "nz": "mao", "ng": "yoruba igbo hausa",
}
# English clarifications for names that would otherwise hide the variant.
TITLES = {
    "CA-MULTIX": "Canadian multilingual (CSA)",
    "BR": "Portuguese (Brazil, ABNT2)", "TR": "Turkish (Q)",
    "US-INTL": "English (US International, dead keys)",
    "GB-EXTD": "English (UK Extended)",
    "IN": "Hindi (InScript)", "BE": "Belgian (AZERTY)",
}
# Several multilingual sources list languages alphabetically or start with
# the base layout's fallback. Prefer the selected profile's search language.
LANGUAGES = {"BE": "fr", "GB-GLA": "gd", "IE": "ga", "PH": "fil", "MY": "ms"}
DEAD = {
    "dead_grave": "`", "dead_acute": "´", "dead_circumflex": "^",
    "dead_tilde": "~", "dead_diaeresis": "¨", "dead_caron": "ˇ",
    "dead_abovering": "˚", "dead_breve": "˘", "dead_cedilla": "¸",
    "dead_ogonek": "˛", "dead_abovedot": "˙", "dead_doubleacute": "˝",
}
# USB order shared with keys.js. LSGT is the ISO key next to left Shift.
POSITIONS = ["TLDE", *[f"AE{i:02d}" for i in range(1, 13)],
             *[f"AD{i:02d}" for i in range(1, 13)],
             *[f"AC{i:02d}" for i in range(1, 12)], "BKSL", "LSGT",
             *[f"AB{i:02d}" for i in range(1, 11)]]
assert len(POSITIONS) == 48


class Names(c.Structure):
    _fields_ = [(f, c.c_char_p) for f in ("rules", "model", "layout", "variant", "options")]


lib = c.CDLL("libxkbcommon.so.0")
ptr, uint, string = c.c_void_p, c.c_uint32, c.c_char_p


def binding(name, result, *arguments):
    function = getattr(lib, "xkb_" + name)
    function.argtypes = arguments
    function.restype = result
    return function


new_context = binding("context_new", ptr, uint)
include = binding("context_include_path_append", c.c_int, ptr, string)
free_context = binding("context_unref", None, ptr)
compile_map = binding("keymap_new_from_names", ptr, ptr, c.POINTER(Names), uint)
free_map = binding("keymap_unref", None, ptr)
code = binding("keymap_key_by_name", uint, ptr, string)
new_state = binding("state_new", ptr, ptr)
free_state = binding("state_unref", None, ptr)
press = binding("state_update_key", uint, ptr, uint, c.c_int)
symbol = binding("state_key_get_one_sym", uint, ptr, uint)
level = binding("state_key_get_level", uint, ptr, uint, uint)
unicode_value = binding("keysym_to_utf32", uint, uint)
keysym = binding("keysym_from_name", uint, string, uint)
DEAD_KEYS = {keysym(k.encode(), 0): glyph for k, glyph in DEAD.items()}
LEVEL3 = keysym(b"ISO_Level3_Shift", 0)


def glyph(sym):
    if sym in DEAD_KEYS:
        return DEAD_KEYS[sym]
    value = unicode_value(sym)
    # One visible BMP character per position. Do not embed controls, layout
    # switches, directional marks or unsupported dead keys as printable text.
    if 32 < value < 65536 and unicodedata.category(chr(value))[0] not in "CZ":
        return chr(value)
    return " "


def read_profile(ctx, layout, variant):
    iso = layout != "us" or variant.endswith("_iso")
    names = Names(b"evdev", b"pc105" if iso else b"pc104", layout.encode(), variant.encode(), b"")
    keymap = compile_map(ctx, c.byref(names), 0)
    if not keymap:
        raise ValueError(f"Unknown layout {layout} {variant}")
    try:
        codes = [code(keymap, k.encode()) for k in POSITIONS]
        shift, alt = (code(keymap, k) for k in (b"LFSH", b"RALT"))
        layers, dead = [], []
        for n in range(4):
            state = new_state(keymap)
            if not state:
                raise MemoryError()
            try:
                # Query the actual state after each modifier press. Some maps
                # define further levels without assigning them to right Alt.
                row = [" "] * 48
                if n < 2 or symbol(state, alt) == LEVEL3:
                    if n >= 2:
                        press(state, alt, 1)
                    if n % 2:
                        press(state, shift, 1)
                    for i, key in enumerate(codes):
                        if (not iso and i == 37) or (n >= 2 and level(state, key, 0) < 2):
                            continue
                        sym = symbol(state, key)
                        row[i] = glyph(sym)
                        if sym in DEAD_KEYS:
                            dead.append(48 * n + i)
                layers.append("".join(row))
            finally:
                free_state(state)
        return layers, dead, iso
    finally:
        free_map(keymap)


def profiles(ctx):
    langs = {v["alpha_3"]: v["alpha_2"] for v in json.loads(ISO.read_text())["639-2"] if "alpha_2" in v}
    registry = ElementTree.parse(XKB / "rules/evdev.xml")
    seen = set()
    entries = []
    for item in registry.findall("./layoutList/layout"):
        layout = item.findtext("configItem/name")
        if layout in SKIP:
            continue
        for variant in ["", *VARIANTS.get(layout, "").split()]:
            if layout == "us" and not variant:
                # ANSI US is identical to the built-in profile.
                continue
            record = item if not variant else next(node for node in item.findall("variantList/variant")
                                                    if node.findtext("configItem/name") == variant)
            lang = record.findtext("configItem/languageList/iso639Id") or item.findtext("configItem/languageList/iso639Id")
            label = record.findtext("configItem/description")
            ident = "-".join(filter(None, [layout, variant])).upper().replace("_", "-")
            if layout in CORE and variant in ("", "fr"):
                ident += "-XKB"
                label += " (XKB)"
            layers, dead, iso = read_profile(ctx, layout, variant)
            # Skip layouts that rely too heavily on other keys or an IME.
            if len(set(layers[0]) - {" "}) < 32 or len(set("".join(layers[:2])) - {" "}) < 42:
                continue
            signature = (tuple(layers), tuple(dead))
            if signature in seen:
                continue
            seen.add(signature)
            language = LANGUAGES.get(ident, LANGUAGES.get(layout.upper(), langs.get(lang, lang)))
            entries.append([ident, TITLES.get(ident, label), language,
                            *(layer.rstrip() for layer in layers), dead, iso])
    return sorted(entries)


def main():
    # Use only the installed data root, ignoring any personal XKB overrides.
    ctx = new_context(1 | 2)
    if not ctx or include(ctx, bytes(XKB)) != 1:
        raise RuntimeError("The system XKB directory is missing")
    try:
        rows = profiles(ctx)
    finally:
        free_context(ctx)
    notice = """Cielo KVM extra keyboard profiles
Generated from xkeyboard-config by tools/generate-layouts.py.
The generator selects standard PC character positions and four modifier
states, excludes unsupported symbols, and records dead-key positions.
Original package notices follow.

""" + "\n".join(line.rstrip() for line in CREDIT.read_text().splitlines()) + "\n"
    if "*/" in notice:
        raise ValueError("Unsupported comment delimiter in notice")
    NOTICE.write_text(notice)
    serialized = ",\n".join(json.dumps(row, ensure_ascii=False, separators=(",", ":")) for row in rows)
    CATALOG.write_text("/*\n" + notice + "*/\n" + """(() => {
  "use strict";
  const rows: [string,string,string,string,string,string,string,number[],boolean][] = [
""" + serialized + """
  ];
  window.CieloExtraLayouts = Object.freeze(Object.fromEntries(rows.map(
    ([id, name, lang, base, caps, option, both, deadPositions, iso]) => {
      const [plain, shift, alt, altShift] = [base,caps,option,both].map(s => s.padEnd(48, " "));
      const glyphs = plain + shift + alt + altShift;
      const dead = [...new Set(deadPositions.map(i => glyphs[i]))].join("");
      return [id, Object.freeze({name, lang, plain, shift, alt, altShift, dead, deadPositions, iso})];
    }
  )));
})();
""")
    print(f"{len(rows)} extended layouts, {CATALOG.stat().st_size} bytes")


if __name__ == "__main__":
    main()
