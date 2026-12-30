# Google Play preparation

The Android release job builds a separate HTTPS-only Android App Bundle. This is preparation for internal testing. Building or validating the bundle does not publish it.

## Candidate listing

**Cielo KVM**

Control Comet Pro and JetKVM computers over your LAN or Tailscale.

Use your phone or tablet to see the connected screen, send keyboard shortcuts, move the mouse and mount virtual installation media. Keep two computers open in separate windows on supported devices. Choose the remote keyboard layout, adjust video quality and calibrate the pointer for each display. Supported KVM hardware can forward your camera and microphone to a meeting on the target computer.

Try the controls offline without a KVM. Live sessions require a compatible GL.iNet Comet Pro or original JetKVM with HTTPS, HDMI and a USB data connection. Tailscale must already be set up if you use it. Firmware and connected hardware determine which tools are available. Cielo KVM is an independent project.

## Internal test checklist

1. Use the `play-unsigned` Actions artifact from a reviewed release. Check the package `dev.cielo.kvm.client`, version code and version name. The bundle is unsigned. Never substitute it for the APK in the GitHub download list.
2. Before enrollment, decide how Play and GitHub installations should update each other. To keep the same identity, arrange secure import of the existing app signing key using the Play Console instructions and verify the certificate against `release/android/signer.sha256`. Register a separate upload key and keep its private material out of source control. Do not enroll an unrelated signing identity for the same package by accident.
3. Sign with the registered upload key in a protected release environment. Use a new, increasing version code for each uploaded build. Verify the generated APK certificate and test upgrading an existing installation with saved profiles.
4. Confirm the developer identity, support email and accessible [privacy policy](privacy.md) URL. Review the actual build and complete Data safety, app access, content rating, target audience, ads and any testing requirements shown in Play Console. Review all optional camera, microphone, file and network flows. Local operation alone is insufficient to decide the declarations.
5. Capture current phone and tablet screenshots using fictitious data. Provide an icon and feature graphic. Test the internal track on physical devices, including a device without a camera or biometrics. Check denial and revocation of permissions, offline practice, two windows and a network transition. Verify that HTTP is blocked before login.
6. Give reviewers the practice steps below. Identify the hardware needed for live sessions. Arrange a dedicated review environment if requested. Never include personal KVM credentials in the listing or public repository.

## Reviewer path without hardware

Open the sliders on the connection screen, choose **Testing assistant**, select the keyboard check and tap **Try now**. Enter a few keys, open **Settings → Pointer challenge** and tap all four targets. Choose **USB** and mount the sample ISO, then eject it. Open the video tools and change the simulated rate. Camera and microphone are optional local tests. Leave practice to try **Set up step by step**. The demo performs no remote power, USB or login operations.

[Android App Bundles](https://developer.android.com/guide/app-bundle) · [Play App Signing](https://developer.android.com/studio/publish/app-signing) · [Data safety](https://support.google.com/googleplay/android-developer/answer/10787469)
