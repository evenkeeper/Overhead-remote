# Overhead remote for Android

The phone remote for Overhead as a real Android app (Android 7 and newer).

- Finds your laptop on the Wi-Fi by itself. No address, no QR code.
- The phone's volume buttons change the laptop's volume (turn it off under More > This app).
- Back closes sheets, then goes back to the remote, then leaves the app.
- Share a link from YouTube, Netflix, Spotify or any app, choose "Play on the wall", and it opens on the projector.
- Native vibration on every press. The screen stays on while the app is open.
- Nothing runs after you leave the app.

## Get the APK: the easy way (GitHub, nothing to install)

1. Make a free account at github.com and create a new **private** repository.
2. On the repository page, choose **uploading an existing file**, and drag in everything inside this folder
   (including the hidden `.github` folder). Commit.
3. Open the **Actions** tab. A build named "Build the Overhead remote" starts by itself and takes about 4 minutes.
4. When it shows a green tick, open it and download **Overhead-remote** at the bottom. Unzip it: inside is `Overhead-remote.apk`.

## Get the APK: with Android Studio

1. Install Android Studio and open this folder.
2. Wait for it to finish syncing, then **Build > Build App Bundle(s) / APK(s) > Build APK(s)**.
3. The APK is in `app/build/outputs/apk/debug/`.

## Install it on the phone

1. Send `Overhead-remote.apk` to the phone (WhatsApp to yourself, Google Drive, or a cable).
2. Tap it. Android asks to allow installs from that app: allow it, then tap **Install**.
3. If Play Protect warns that it doesn't know the app, choose **Install anyway**. It's yours and isn't on the Play Store.

The signing key is not in this repo, because the repo is public. Each build makes a fresh key unless the repo has two secrets,
`OVERHEAD_KEYSTORE` (the .jks file in base64) and `OVERHEAD_KEY_PASSWORD`. Without them, uninstall the old app before installing a newer APK.
