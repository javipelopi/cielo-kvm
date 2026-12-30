**Cielo KVM 0.8.2 beta** adds display matching and 21 built-in HDMI profiles. The original JetKVM has 13 choices and Comet Pro has all 21. The Android APK updates 0.7.0, 0.8.0 and 0.8.1 in place.

## Match your display

1. Connect and open **More → Video and display → Monitor EDID**. Save the current EDID and keep another way to reach the remote computer. A change can interrupt HDMI and there is no timed rollback.
2. Under **Cielo presets**, choose **Match my display**. Compare the incoming picture with the proposed full-screen fit. Moving to another display updates the suggestion without changing the KVM.
3. Choose **Load into editor**, review the resolution, select **Apply custom profile** and confirm. On a remote Mac, check **System Settings → Displays**. macOS decides which modes and HiDPI options are available.

## What to test

- For a 2880 × 1800 display, try 1440 × 900 at 60 Hz on either KVM for 2× scaling.
- For a 3440 × 1440 ultrawide, preview the experimental 1720 × 720 at 60 Hz on JetKVM or 3440 × 1440 at 30 Hz on Comet Pro.
- Check the received resolution, pointer alignment and audio. Use **Restore previous profile** when available or import your saved EDID to revert.

All 21 profiles passed independent EDID validation. Physical KVM capture and Samsung DeX handoffs still need testing. Experimental modes are opt-in. The Mac packages use ad hoc signatures without notarization. The Windows package has no project signing certificate.

[Display profiles](https://github.com/javipelopi/cielo-kvm/blob/v0.8.2/docs/display-profiles.md) · [Hardware testing](https://github.com/javipelopi/cielo-kvm/blob/v0.8.2/docs/hardware-testing.md) · [Installation](https://github.com/javipelopi/cielo-kvm/blob/v0.8.2/docs/guide.md#install-the-client) · [Privacy](https://github.com/javipelopi/cielo-kvm/blob/v0.8.2/docs/privacy.md)
