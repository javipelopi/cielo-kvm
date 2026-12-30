# Cielo KVM display profiles

An EDID tells the remote computer which HDMI signals it can send. The preferred timing is a request. The computer chooses the output, the KVM must capture it and the app must decode it. An accepted EDID alone does not establish a working signal.

## Try a profile

1. Keep a second way to access the remote computer. Open **More → Video and display → Monitor EDID** and save the current EDID first. A change affects every client and may leave the screen blank.
2. If you use 0.8.1 with an exported profile pack, extract it, choose **Import .bin, .edid or .txt** and select one file. The binary and text versions describe the same monitor. Start in **Both-KVMs → Standard**. Only use **Comet-Pro-only** with a GL-RM10.
3. In Cielo 0.8.2 or later, put the client on the intended display and choose **Match my display**. Review the full-screen preview. If an experimental mode fits better, you can preview it separately. **Load into editor** copies the profile to the custom field. Moving the window leaves a loaded draft and the KVM unchanged.
4. Check the custom profile summary, choose **Apply custom profile** and confirm. On the remote Mac, open **System Settings → Displays**, select the KVM screen and check the resolution and refresh rate. Try **Show all resolutions** if offered. For the closest match, use an extended display and view Cielo full screen. Mirroring can constrain the available modes.
5. Check the incoming video size in Cielo. Verify sound, pointer alignment and all four edges. If the image disappears, use **Restore previous profile** when available, import the saved file or use the manufacturer's console. Original JetKVM also offers **Restore factory EDID**. There is no timed rollback.

## Choose a size

| Client display in pixels | Original JetKVM | Comet Pro |
| --- | --- | --- |
| 2560 × 1600 | 1280 × 800 at 60 Hz, 2× | Same or experimental 2560 × 1600 at 30 Hz |
| 2880 × 1800 | 1440 × 900 at 60 Hz, 2× | Same or experimental 2880 × 1800 at 40 Hz |
| 3024 × 1964 | Experimental 1512 × 982 at 60 Hz, 2× | Same |
| 3360 × 2100 | 1680 × 1050 at 60 Hz, 2× | Same |
| 3840 × 2160 | 1920 × 1080 at 60 Hz, 2× | 3840 × 2160 at 30 Hz or 1080p60 for smoother motion |
| 2560 × 1080 | Experimental 1920 × 810 at 60 Hz, 4/3× | Experimental 2560 × 1080 at 60 Hz |
| 3440 × 1440 | Experimental 1720 × 720 at 60 Hz, 2× | Experimental 3440 × 1440 at 30 Hz or 1720 × 720 at 60 Hz |
| 3840 × 1600 | Experimental 1920 × 800 at 60 Hz, 2× | Same |
| 5120 × 1440 | Experimental 1920 × 540 at 60 Hz, 8/3× | Experimental 2560 × 720 at 60 Hz, 2× |

Scale describes the geometry when the entire client display is available. At 2×, one incoming pixel spans two display pixels on each axis. This preserves proportions but cannot add detail, ensure sharp nearest-neighbor rendering or enable macOS HiDPI. Toolbars, a camera cutout, display scaling, window size and a rotated video can change the visible area.

The picker reads the Android task's display mode on supported devices, including DeX. Otherwise it estimates the display from the reported screen size and pixel density. On a scaled desktop that estimate can differ from the physical panel. It considers the landscape dimensions, favors exact and whole-number matches and otherwise compares shape and size. Use a manual selection if the estimate is wrong. It never changes HDMI on its own.

## Limits and evidence

These profiles are generated for the original JetKVM and Comet Pro GL-RM10. They have not been tested on physical KVMs. **Standard** uses common DMT or CTA timings. **Experimental** includes custom laptop and ultrawide timings and some higher Comet modes. Firmware, adapters and operating systems can reject either group. Each 256-byte file has a preferred progressive timing, a CTA extension, basic stereo LPCM audio and a VGA fallback. Profiles at least 720 pixels high also advertise 720p. Nominal refresh rates are rounded.

- [JetKVM hardware capture](https://jetkvm.com/jetkvm) is rated for 1080p60. Cielo keeps its generated JetKVM timings inside 1920 × 1080. The original device also has [vendor presets](https://jetkvm.com/docs/using-jetkvm/video) including 1920 × 1200. A custom EDID cannot upgrade the capture hardware.
- [Comet Pro supported resolutions](https://static.gl-inet.com/www/images/products/user-guide/rm10_user-guide.pdf) include 1920 × 1200 at 60 Hz, 2560 × 1440 at 60 Hz and 3840 × 2160 at 30 Hz. See [GL.iNet custom EDID requirements](https://docs.gl-inet.com/kvm/en/tutorials/how_to_set_edid_for_glkvm/). [Ultrawide results](https://forum.gl-inet.com/t/screen-size-21-9-ultrawide-in-general/58769) vary. No vendor guarantee applies to Cielo's generated profiles.
- [Apple display settings](https://support.apple.com/guide/mac-help/mchl86d72b76/mac) control which resolution macOS actually selects.
