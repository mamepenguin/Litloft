# iOS app

The iOS app shows the same Litloft you use in a browser, but plays audio and video itself. A file keeps playing with the screen locked or another app in front, and a video moves into a picture-in-picture window when you leave the app.

It is not on the App Store. You build it from `ios/` in this repository.

## Building and installing

1. Open `ios/Litloft.xcodeproj` in Xcode.
2. To install on a phone, copy `ios/Config/Local.xcconfig.example` to `ios/Config/Local.xcconfig` and fill in your Apple Developer team id and a bundle id that team owns. A paid Apple Developer Program team is required: the app and its share extension both use App Groups, which a free Personal Team cannot provision. The simulator builds without it.
3. Select your phone and run.

## Sharing to Litloft

Litloft appears in the iPhone share menu. What you share becomes:

- a single YouTube, Vimeo or X video → a `.loft` that plays in Litloft, labelled **動画** / **Video**, when the media_import addon is installed and **Import from URL** is on for the drive. A YouTube watch page is saved as the video alone, without its playlist or start time. An X post that turns out to have no video is saved as the web page below;
- any other web page → a **Web クリップ** when the knowledge addon is installed and on for the drive, otherwise a **link note** (a Markdown file holding the title and the URL);
- text → a plain-text `.txt` note, named from its first line, shown exactly as written;
- photos, movies and files → uploads in their original format.

A post on X without a video becomes a web clip of its text and up to four photos. An X article cannot be clipped from its link: the clip fails, and you can paste the page's HTML into a new web clip instead.

When a video cannot be imported (private, removed, or the site refuses the server for now), the sheet says **この動画は取り込めませんでした** / **This video could not be imported** and offers to save it as a web clip or link note instead.

Everything goes to the drive and folder shown in the sheet, by default the last pair you saved to, in that drive's `Inbox` folder. Change either before pressing **保存**. Keep the sheet open until it finishes: uploads run while the sheet is open, and closing it early abandons the items that have not been sent. A locked drive is not offered; unlock it in Litloft first. On the first share, iOS may ask for local network access — allow it, or the sheet says **ローカルネットワークへのアクセスが許可されていません** / **Local network access is off for Litloft** and offers **設定を開く** / **Open Settings**.

## Connecting

On first launch, enter your server's address with its port, for example `192.168.1.50:3000`, and press **Connect**. The phone must be on the same network. The app remembers the address.

If the server cannot be reached, the app shows **Cannot reach Litloft** with **Try again** and **Change server**.

## Listening to audio

An audio file gets Litloft's own controls: play / pause, a seek bar, and a speed button that steps from 1× to 2×. Playback continues when you leave the app or lock the phone, and the lock screen and Control Center show the file and control it. Choose AirPlay and other outputs from the system controls.

Resume, history and autoplay work as in a browser. See [Viewers and players](viewers-and-players.md#audio-player).

## Watching video

The controls, gestures and chapters are the same as in a browser, including the swipe down and `I` to minimize into the mini player.

- Leaving a playing video's page, swiping it down or pressing `I` keeps it playing in a small box at the bottom right. Tap the box to return to the file's page; play / pause sits at the top left and Close at the top right, and a progress line runs along the bottom.
- Leaving the app while the box is shown continues the video in a picture-in-picture window. With the sidebar or a menu over the box, only the sound continues.
- **Picture-in-Picture** in the settings sheet opens that window without leaving the app.
- **Full screen** on a landscape video turns the app sideways even when the phone's rotation lock is on, and keeps it sideways until you close full screen. Portrait videos and YouTube Shorts stay upright. A YouTube video (`.loft`) turns sideways only after it has started playing, because the app learns its shape from the picture.
- Locking the screen keeps the sound but stops the picture.
- The box hides while the sidebar, a menu, a dialog, a raised inspector sheet or a full-screen viewer is open, and keeps playing; notices at the bottom right move above it.

### Messages under the controls

- **Loading…**: waiting for data. If the server stops answering (the Mac sleeps, a drive is unmounted), it stays, and playback resumes by itself when the server is back.
- **Could not load this file**: open the file again later to retry.

### When playback stops

Leaving an audio file's page, or pressing **Lock** in the sidebar, stops playback. A video in the mini player keeps playing while you move around the app; its Close button, or opening another video, `.loft` or audio file, stops it. If iOS closes the page while the app is in the background, the audio keeps playing, but it stops when you return and the page reloads.

## Links and downloads

- Links to other sites, `mailto:` and `tel:` links open in Safari, Mail or Phone. Playback carries on meanwhile.
- Litloft's own pages open in the app. **Open in new tab** opens the page where you are, because the app has no tabs.
- **Download** hands the file to iOS: choose Save to Files, or send it to another app.

## Limitations

- YouTube and other web videos (`.loft` files) play in the page and stop when you leave the app. For a YouTube video, use **Open in the iOS player** in the settings sheet, or swipe up on the picture in full screen: from there, leaving the app moves it into picture in picture. Litloft's controls and subtitles are not shown there.
- Subtitles are not shown in picture in picture or in the iOS full-screen player.
- A long press on text starts a text selection, as in Safari.
