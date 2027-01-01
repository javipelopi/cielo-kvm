## Desktop updates

Cielo 0.13.1 fixes a problem on macOS, Windows and Linux where the app could find an update and then reject its signature before downloading the ZIP. If an update fails verification, Cielo now explains what happened and keeps your sessions open.

**Install 0.13.1 manually on desktop.** The app you have today checks the signature, so it needs this fix before it can install future updates.

1. Download and extract the ZIP for your computer. On Mac, choose **arm64** for Apple silicon or **x64** for Intel. Windows and Linux use **x64**.
2. Finish any transfers, save your work and quit Cielo. Move the previous app or folder somewhere safe.
3. Put the new `Cielo KVM.app` on macOS or the entire `Cielo KVM` folder on Windows or Linux in its place. Use a writable location. Open the app and check the version under **Cielo updates**. Your devices and settings stay in your profile.

For future releases, choose **Cielo updates → Check for updates → Update and restart**. See the [desktop guide](https://github.com/javipelopi/cielo-kvm/blob/v0.13.1/mac/README.md#update-the-app) for installation details. Apple hasn’t notarized the Mac builds. Windows may warn that the publisher is unknown.

## Android

The Android updater is unchanged. On GitHub builds from 0.10.0 onward, use **Cielo updates → Check for updates**. You can also install the signed APK over 0.7.0 or later. If you have 0.4.0 through 0.6.0, follow the [migration guide](https://github.com/javipelopi/cielo-kvm/blob/v0.13.1/docs/guide.md#install-the-client).
