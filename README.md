# Overhead

A laptop-driven smart TV for a ceiling projector: the wall app (Windows, in `desktop/`), and the phone remote (Android, in `android/`, plus a web version any phone can open).

## What it does

- **Apps that remember where you were.** Up to three apps stay open in the background. YouTube, the web and Netflix (through Edge) reopen on the page you left, even after a restart.
- **Open now.** The Continue folder lists the apps that are still open. Hold OK (or press O) on any app for options: go back, start from the beginning, close it, pin it.
- **More places to watch:** WATCH IT, OSN+, STARZPLAY, Apple TV+, Kick, next to YouTube, Netflix, Shahid, Crunchyroll and the rest.
- **News:** world headlines from the BBC, Al Jazeera, the Guardian and NPR, with stocks, gold, oil, Bitcoin and the dollar in pounds. A spoken morning briefing, also after the alarm if you like.
- **Photos:** share a photo or video from the phone and it opens on the wall. Slideshow included.
- **Listen:** the Quran from five reciters, and rain, waves, wind, a fireplace and deep noise made live on the laptop.
- **Ramadan:** suhoor and iftar countdowns, an iftar notice and an optional suhoor alarm.
- **Phone notifications on the wall:** WhatsApp, Instagram, calls and more, through the Android app.
- **Now playing** on the home screen and the phone.
- **Arcade:** 41 games with levels, four of them for two players (player two uses the phone gamepad or W A S D).
- **Updates by themselves.** Both the laptop app and the Android app check GitHub, download in the background, and the laptop installs while the wall sits idle.

## The phone app

- Finds your laptop on the Wi-Fi by itself. No address, no QR code.
- Apps tab: open anything on the wall, long-press an open app to close it.
- The phone's volume buttons change the laptop's volume (turn it off under More > This app).
- Share a link, photo or video from any app, choose Overhead, and it plays on the wall.
- Native vibration on every press. Nothing runs after you leave the app, except the notification relay if you turn it on.

On an iPhone, open the remote's address in Safari and choose Share > Add to Home Screen. It runs full screen like an app.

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
