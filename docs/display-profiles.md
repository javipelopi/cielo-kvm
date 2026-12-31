# Cielo KVM display profiles

The EDID tells the remote computer which HDMI signals the KVM accepts. The computer still chooses which signal to send. Even if it accepts your preferred timing, you’ll only see a picture if the KVM can capture that signal and Cielo can decode it.

## Try a profile

1. Keep a second way to access the remote computer. Open **More → Video and display → Advanced settings → Monitor EDID** and save the current EDID first. A change affects every client and may leave the screen blank.
2. If you use 0.8.1 with an exported profile pack, extract it, choose **Import .bin, .edid or .txt** and select one file. The binary and text versions describe the same monitor. Start in **Both-KVMs → Standard**. Only use **Comet-Pro-only** with a GL-RM10.
3. In Cielo 0.8.2 or later, move Cielo to the display you plan to use. Choose **Match my display** and check the full-screen preview. You can preview experimental modes separately. Select **Load into editor** to copy a profile into the custom field. Moving the window afterwards won’t change the draft or the KVM.
4. Check the summary, choose **Apply custom profile** and confirm. If the remote computer is a Mac, open **System Settings → Displays**, select the KVM screen and check the resolution and refresh rate. Try **Show all resolutions** if available. For the closest match, extend your desktop and use Cielo full screen. Mirroring can limit the available modes.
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

At 2×, each pixel in the incoming video covers two pixels across and two down on your display. The proportions stay the same. Scaling can’t add detail, guarantee sharp nearest-neighbor rendering or turn on macOS HiDPI.

The scale figures assume Cielo fills the screen. Toolbars, a camera cutout, display scaling, window size and video rotation can all affect how much space you have.

On supported Android devices, including those using DeX, Cielo reads the display mode for the current task. Otherwise it estimates the display size from the screen dimensions and pixel density the system reports. Desktop scaling can throw off the estimate.

Cielo uses landscape dimensions and looks for an exact or whole-number match first. If neither fits, it compares shape and size. Choose a profile yourself if the estimate is wrong. Cielo never changes the HDMI signal automatically.

## Limits and evidence

Cielo generates these profiles for the original JetKVM and Comet Pro GL-RM10. They haven’t been tested on physical KVMs. **Standard** profiles use common DMT or CTA timings. **Experimental** profiles include custom timings for laptops and ultrawide displays, plus some higher Comet modes. Firmware, adapters and operating systems can reject either type.

Each 256-byte file includes a preferred progressive timing, a CTA extension, basic stereo LPCM audio and a VGA fallback. Profiles at least 720 pixels high also advertise 720p. Nominal refresh rates are rounded.

- [JetKVM hardware capture](https://jetkvm.com/jetkvm) is rated for 1080p60. Cielo keeps its generated JetKVM timings inside 1920 × 1080. The original device also has [vendor presets](https://jetkvm.com/docs/using-jetkvm/video) including 1920 × 1200. A custom EDID cannot upgrade the capture hardware.
- [Comet Pro supported resolutions](https://static.gl-inet.com/www/images/products/user-guide/rm10_user-guide.pdf) include 1920 × 1200 at 60 Hz, 2560 × 1440 at 60 Hz and 3840 × 2160 at 30 Hz. See [GL.iNet custom EDID requirements](https://docs.gl-inet.com/kvm/en/tutorials/how_to_set_edid_for_glkvm/). [Ultrawide results](https://forum.gl-inet.com/t/screen-size-21-9-ultrawide-in-general/58769) vary. No vendor guarantee applies to Cielo's generated profiles.
- [Apple display settings](https://support.apple.com/guide/mac-help/mchl86d72b76/mac) control which resolution macOS actually selects.
