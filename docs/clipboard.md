# Move text between Cielo and the remote computer

## Type local text on the remote computer

1. Click the destination field in the remote video. Open **More → Type text**.
2. Select **Paste from clipboard** to insert plain text into the draft. You can also type or paste directly into the field. Nothing is sent while you edit.
3. Check **Remote keyboard layout** against the input source on the remote computer. Changing it here applies to this draft. Cielo can flag characters its selected layout can’t type, but it can’t see which layout the remote OS is using.
4. Choose a typing speed. Use **Slow** if the remote app misses keystrokes. Select **Type on remote device**. If the draft contains tabs or line breaks, check the marked preview before you confirm. A tab can move to another field. Enter can run a command.
5. Watch the keystroke count. Select **Cancel** or close the panel to stop. Text already typed remains in the remote app. If you lose the video or control connection, check the remote field before trying again. Cielo never retries your text.

The limit is 1,024 characters on JetKVM and 4,096 on Comet, counted in UTF-16 code units. Cielo refuses overlong drafts instead of trimming them. Some characters require several keystrokes. The progress count tracks keys sent, without checking what appeared in the remote app.

On Comet, keep **KVM keyboard** set to **Cielo** for character checks, speed control and cancellation. If you need the firmware’s keymap, choose **Comet** for the default or select a specific Comet map. The firmware receives the text in one request and controls the typing speed. Cielo can’t check that map’s characters or cancel a job once it has been sent.

## Copy text from the screen

1. Open **More → Copy text from an area**. Cielo freezes one frame of the incoming video. Your camera preview and the local controls are left out.
2. Drag a rectangle around a block of English text and choose **Read selection**, or choose **Read image** for the entire frame. Try a smaller rectangle if words run together.
3. Correct any mistakes, especially numbers and punctuation. Select the part you need and press **Copy**, or leave the selection empty to copy all the text.

Cielo runs English text recognition locally on Android and desktop. The engine and language data ship with the app. No model download or KVM OCR support is required. Close the panel to stop recognition and discard the image and result. Comet’s separate **Read text on screen** tool still uses the KVM’s own recognition engine where available.

## Privacy

Cielo reads local clipboard text only when you ask it to paste. It never monitors the clipboard or synchronizes it with the other computer. The remote computer receives keystrokes, or text through the KVM if you choose a firmware map. Drafts, captured frames and recognized text aren’t saved in Cielo preferences or reports. Your operating system may keep clipboard history or sync copied text to other devices.
