# Google Play preparation

The Android release job builds a separate HTTPS-only Android App Bundle for internal testing. Building and validating the bundle leaves it unpublished.

## Build and check the Play bundle

On Linux, follow the [Android build instructions](../DEVELOPMENT.md), set `ANDROID_HOME` to the full SDK and run `bash tools/play-bundle.sh`. The script creates a temporary Gradle project to merge the Play SDK’s Android libraries, manifests and resources. It downloads Gradle 8.14.9 and bundletool 1.18.3 unless you supply their local files through `GRADLE_ZIP` and `BUNDLETOOL`. It checks both downloads, the four shared Android libraries and the Play In-App Updates library against pinned SHA-256 digests. Gradle resolves Android Gradle Plugin 8.13.2 and transitive dependencies from Google Maven and Maven Central.

The script replaces the APK updater, removes the installer permissions and receiver, then checks the resulting manifest, assets and compiled code. The unsigned bundle appears in `build/` with the suffix `-Play-unsigned.aab`.

## How updates work

Open **Cielo updates** and choose **Check for updates**. Cielo asks Google Play whether this account and device can install a newer version. Finish any active KVM sessions, then choose **Update and restart**. Play asks for confirmation, installs the update and restarts Cielo.

If you leave during an update, Cielo checks for an unfinished installation when you return. Cancelling the Play prompt leaves the current version installed. If Play cannot start the in-app update, **Open Google Play** takes you to the listing. The Play build never offers an APK download.

## Candidate listing

**Cielo KVM**

Control your computer from Android through a Comet Pro or JetKVM.

Use your phone or tablet to see the remote screen, move the mouse, send shortcuts or mount an installation image. If your device supports multiple windows, you can work on two computers side by side.

Match the keyboard layout to the remote computer, choose the video quality and align the pointer for each display. With a compatible KVM, you can use your phone’s camera and microphone in a meeting on the remote computer.

You can try the controls offline without a KVM. To connect over your LAN or Tailscale, you’ll need a GL.iNet Comet Pro or original JetKVM with HTTPS, HDMI and a USB data connection. Set up Tailscale first if you plan to use it. The tools available depend on the KVM, its firmware and the hardware you connect. Cielo KVM is an independent project.

## Internal test checklist

1. Use the `play-unsigned` Actions artifact from a reviewed release. Check the package `dev.cielo.kvm.client`, version code and version name. The bundle is unsigned. Never substitute it for the APK in the GitHub download list.
2. Before enrolling, decide whether a Play installation should update a GitHub installation and vice versa. To keep the same identity, follow Play Console’s instructions to import the existing app signing key securely. Check the certificate against `release/android/signer.sha256` before enrolling. An unrelated signing identity for the same package would break updates. Register a separate upload key and keep its private material out of source control.
3. Sign with the registered upload key in a protected release environment. Use a new, increasing version code for each uploaded build. Verify the generated APK certificate and test upgrading an existing installation with saved profiles.
4. Confirm your developer identity, support email and public [privacy policy](privacy.md) URL. Check the build you’re submitting, including optional camera, microphone, file and network features. Review the [Play Core terms](https://developer.android.com/guide/playcore#license) and [in-app updates data safety guidance](https://developer.android.com/guide/playcore/in-app-updates#data-safety). Complete Data safety, app access, content rating, target audience, ads and any testing requirements in Play Console.
5. Capture current phone and tablet screenshots using fictitious data. Provide an icon and feature graphic. Test the internal track on physical devices, including a device without a camera or biometrics. Check denial and revocation of permissions, offline practice, two windows and a network transition. Verify that HTTP is blocked before login.
6. Give reviewers the practice steps below. Identify the hardware needed for live sessions. Arrange a dedicated review environment if requested. Never include personal KVM credentials in the listing or public repository.
7. Use a tester account to install a build with in-app updates from Google Play. Make a second build with a higher version code available to that account on the same track. Keep the package name and signing key unchanged. See [Test in-app updates](https://developer.android.com/guide/playcore/in-app-updates/test).
8. Follow the update steps above. Cancel once and check that you can retry. Accept, leave Cielo during the download and return. Verify that Play resumes the update, restarts Cielo and preserves saved profiles. Check again on the new version. Test the fallback separately and verify that it opens the listing for `dev.cielo.kvm.client`.

## Reviewer path without hardware

1. Tap the sliders on the connection screen. Choose **Testing assistant**, select the keyboard check and tap **Try now**.
2. Type a few keys. Open **Settings → Pointer challenge** and tap all four targets.
3. Open **USB**, mount the sample ISO and eject it. In the video tools, change the simulated rate. You can also try the camera and microphone locally.
4. Leave practice to try **Set up step by step**.

Practice never signs in to a KVM, sends power commands to a remote computer or changes its USB devices.

[Android App Bundles](https://developer.android.com/guide/app-bundle) · [Play App Signing](https://developer.android.com/studio/publish/app-signing) · [Data safety](https://support.google.com/googleplay/android-developer/answer/10787469)
