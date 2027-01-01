# Move text between Cielo and the remote computer

## Keyboard toolbar and shortcuts

These shortcuts and toolbar buttons are in the development build. In Cielo 0.11.0, use the two tools under **More** described below.

Open **Shortcuts** with the lightning bolt at the top right. Under **Local clipboard**, **Paste to remote** sends text from this device and **Copy from screen** brings visible text back. Both actions also appear above the on-screen keyboard, even if you remove all your favorites.

Use **Remote copy** and **Remote paste** under **Remote shortcuts** to move text between two apps on the remote computer. Those favorites send the remote system’s usual key combinations and leave your local clipboard alone.

| Action | Windows, Linux and Android with a physical keyboard, including DeX | macOS |
| --- | --- | --- |
| Paste local text on the remote computer | Ctrl + left Alt + V | Command + Option + V |
| Copy text from the remote screen | Ctrl + left Alt + C | Command + Option + C |

The shortcuts follow the device running Cielo. They work with the on-screen keyboard closed. While controlling the remote computer, Ctrl+C, Ctrl+V, Command+C, Command+V, Ctrl+Shift+C, Ctrl+Shift+V and AltGr still go to that computer. Use a custom shortcut to send a combination that Cielo reserves. See **More → Keys and shortcuts** for the local combinations.

1. Click the destination field in the remote video. Check that the keyboard layout shown in Cielo matches the remote computer.
2. Select **Paste to remote** (clipboard icon) in Shortcuts or on the keyboard. Cielo reads your local clipboard once and types a short, supported line immediately. It uses the remote OS and layout to convert characters into keystrokes. It never adds Enter.
3. Review the preview for tabs and line breaks before confirming. Text longer than 256 UTF-16 units, unsupported characters and some common shell commands open an editable draft. Cielo cannot recognize every command or see which field has focus on the target. For sensitive text or a terminal, use **More → Type text** to review first.
4. For the other direction, select **Copy from screen** (framed T icon). If the keyboard is open, Cielo hides it while you select text on a frozen frame. Follow the recognition steps below. Close the panel to return to the same keyboard view.

On the narrowest screens, only the two icons appear. Small keyboards shorten the labels to **Paste** and **Copy**. Wide windows also show the shortcuts. Cielo reads no clipboard data in offline practice.

## Type local text on the remote computer

1. Click the destination field in the remote video. Open **More → Type text**.
2. Select **Paste from clipboard** to insert plain text into the draft. You can also type or paste directly into the field. Nothing is sent while you edit.
3. Check **Remote keyboard layout** against the input source on the remote computer. Changing it here applies to this draft. Cielo can flag characters its selected layout can’t type, but it can’t see which layout the remote OS is using.
4. Choose a typing speed. Use **Slow** if the remote app misses keystrokes. Select **Type on remote device**. If the draft contains tabs or line breaks, check the marked preview before you confirm. A tab can move to another field. Enter can run a command.
5. Watch the keystroke count. Select **Cancel** or close the panel to stop. Text already typed remains in the remote app. If you lose the video or control connection, check the remote field before trying again. Cielo never retries your text.

The limit is 1,024 characters on JetKVM and 4,096 on Comet, counted in UTF-16 code units. Cielo refuses overlong drafts instead of trimming them. Some characters require several keystrokes. The progress count tracks keys sent, without checking what appeared in the remote app.

On Comet, keep **KVM keyboard** set to **Cielo** for character checks, speed control and cancellation. If you need the firmware’s keymap, choose **Comet** for the default or select a specific Comet map. The firmware receives the text in one request and controls the typing speed. Cielo can’t check that map’s characters or cancel a job once it has been sent.

## Copy text from the screen

In the development build, select **Copy from screen** in Shortcuts or above the keyboard, use the keyboard shortcut, or choose **More → Copy text from an area**. Cielo freezes the incoming video without your camera preview or local controls. Recognition starts automatically and runs on your phone or computer. The remote computer keeps running.

1. Tap or double-click a word, or drag across several lines with a finger, pen or mouse. Drag the handles to adjust the first and last characters. Use **Select all** for the entire recognized text.
2. For small print, pinch or use **+** and **−**. Drag an empty part of the zoomed image to move around. If words are missing, choose **Read area** and draw a rectangle. Cielo reads that part of the same frame again. **Whole image** restores the full selection layer.
3. Check the preview, especially punctuation, numbers, commands and URLs. Use **Edit text** to correct mistakes. In the editor you can highlight just the part you want. With no highlight, **Copy** takes the whole draft.
4. Choose **Copy** to put the text on your local clipboard. Close the panel to discard the frame and return to the live session.

With the selection layer focused, use the left and right arrow keys to move between words and Shift with either arrow to adjust the selection by character. Ctrl+A and Ctrl+C (Command+A and Command+C on Mac) select and copy locally while the panel is open. In the live session they go to the remote computer.

### Languages and offline use

The app includes recognition models for Latin, Cyrillic, Greek, Arabic, Hebrew, Devanagari, Thai, simplified and traditional Chinese, Japanese and Korean. There is no language picker or first-use download. Recognition can combine languages such as English, Spanish, French and German on one screen. Accuracy depends on the font, size, contrast and compression. Mixed scripts, spacing and similar-looking characters can be misread. The model does not translate text.

In version 0.11.0, **More → Copy text from an area** uses an English model. Drag a rectangle and choose **Read selection**, or choose **Read image** for the entire frame. Comet’s separate **Read text on screen** tool uses the KVM’s recognition engine where available.

## Privacy

Cielo reads local clipboard text only when you ask it to paste. It never monitors the clipboard or synchronizes it with the other computer. The remote computer receives keystrokes, or text through the KVM if you choose a firmware map. Drafts, captured frames and recognized text aren’t saved in Cielo preferences or reports. Your operating system may keep clipboard history or sync copied text to other devices.
