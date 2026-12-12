# Viewers and players

Opening a file shows its page. Every kind of file uses the same page: the path at the top, the viewer in the middle, and the **inspector** down the right-hand side. A file Litloft cannot show, such as a spreadsheet, gets the same page with a *cannot be shown* panel where the viewer would be.

## The page row

The row at the top is the app's own top row, and it shows the path from the drive down to the file. Every step above the file is a link, so this is how you go back up. On a phone the folder's name, with `‹`, sits on the first line and the file's name under it.

Controls for the kind of file sit to its right (a Markdown note puts its save indicator and **Edit / Split / Preview** switch there; on a phone that switch is one button showing the mode it changes to). On a wide window the inspector toggle sits at the right end of the header. On a phone there is no inspector toggle; the sheet is raised from its resting strip ([On a phone](#on-a-phone)), and the row has no quick-note button and no avatar.

During collection playback the row also keeps a way back to the collection you were playing.

On a file page at 768 px or wider, the **Focus mode** button at the right end of the header (or `T`) hides the header, the sidebar and the folder tree so the file and its panes get the room. The header comes back when you move the pointer to the top edge of the window; on a touch screen, tap the handle at the top centre. Press the button in the revealed header, or `T`, to leave focus mode. It also ends when you leave the file for a folder or another screen.

## The inspector

The tab strip is the top of the inspector. The first tab, **Info**, starts with the file's title, one fact about the file (see [the table in *Browsing files*](file-browsing.md#file-grid-and-list-modes)), the like, favourite, **AI** and `⋮` buttons, and the tags; all of it scrolls away with the rest of Info.

The tabs are the inspector's first row, shown only when there is more than one:

- **Info**: the description, cut to three lines until **Show more**; EXIF where the file has it; comments; and addon sections such as AI summaries. On a file without a player (a PDF, an EPUB, an archive, an image, a text preview or a file Litloft cannot show), the file's summary note, when it has one, is the last block before the comments.
- **Related**: the file's relations, and similar files with the intelligence addon.
- **Chapters**: on media with chapters.
- **Pages**: the contents and page thumbnails of a PDF, or an index of an archive.
- **Detailed summary**: on a file without a player, once intelligence has generated one. While it is selected beside the page the inspector widens, so the summary reads at a comfortable line length; it narrows again when you pick another tab. Its citations move the PDF or EPUB to the cited page or chapter without leaving the page.
- **検索**: the places found by [finding in this file](#finding-in-this-file), while the find bar is open.

On a player file in a narrow window or on a phone, the [panels under the player](#panels-under-the-player) — Transcript, Scenes, Detailed summary and Note — are tabs here instead, after Chapters. A file without a player draws its addon tabs after **Pages**.

A tab appears only when it has something in it, so a video that was never transcribed has no Transcript tab.

**Correcting a transcript.** In the **Transcript** panel (or tab, in a narrow window), the **分割テキスト** (Text chunks) view offers **修正** (Edit) on each line. Enter or **保存** saves, Escape or **キャンセル** cancels, and an emptied line disappears. On a touch screen, tap a line to show **修正** and **引用** (Quote) under it, and **修正** opens a dialog that saves only with **保存**. A corrected line is marked **修正済み** (Edited). **元の結果に戻す** (Restore original) in the same header puts the whole transcript back to what the machine produced before the first correction. A corrected file is not transcribed again by automatic indexing; only **Index details** → **再生成** replaces it, after a confirmation. The player's subtitles show a correction the next time the file's page is opened.

AI sections (intelligence addon) appear once they have been generated. To generate one, use the **AI** menu in the inspector.

On a wide window, open and close the inspector with the toggle at the right end of the header, or `Cmd/Ctrl+\`. A video, audio or `.loft` file starts with the inspector open unless you closed it before; every other kind starts the way it always has.

When the window is too narrow for the inspector beside the page, it changes places instead of narrowing:

- For a video, audio or `.loft` file it moves **under the player**, which shrinks to at most half of the page's height and stays centred, so nothing covers the picture. The toggle then shows a bottom-panel icon, and the panels under the player become tabs in the inspector.
- For every other kind it covers the right side of the page.

### On a phone

The inspector is a bottom sheet. While it rests, a strip along the bottom shows the file's name with like, favourite and `⋮`. Press the name, or drag the sheet's handle, to raise it; the full set of buttons is at the top of the **Info** tab.

- Dragging anywhere else in the sheet scrolls it. Once you are at the top of the sheet, pull down or press `Esc` to send it back to the strip.
- The page above stays usable while the sheet is up: you can pause and seek the video.
- On a video, the sheet first rises only to the bottom of the player, so the whole picture stays visible.
- The tab strip is the top of the sheet from the start and stays there while the tab scrolls under it.
- The video player sticks to the top of the page as you scroll.

## Finding in this file

With the intelligence addon, the search button in the page row (or `Cmd/Ctrl+F` on a computer) opens a find bar over the file. Type a word, and the **検索** tab lists every place it occurs in this file, in order: speech with its time, text on screen in a video, PDF pages, EPUB chapters, body text and the text in a picture. Click a place, or press `Enter` / `Shift+Enter`, to go there.

- A video or audio file seeks to that moment and keeps playing or stays paused.
- A PDF opens that page with the word marked. Markdown and text files mark the word too.
- An EPUB opens the chapter, without marking the word inside it.
- Office files are listed, but there is no place to go to. A picture's hits outline the lines over the picture.

A picture read before its lines were kept, or one whose text was corrected, shows the hits without an outline until it is read again or its original text is restored.

The chips at the top of the tab narrow the list to one kind. Matching is exact text; case is ignored for Latin letters only.

Only what the addon has already read is found. A file that has not been indexed yet says so instead of showing no results. Text shown in a video and the text of a scanned PDF page are read too: a video's frame text is listed under 「画面内の文字」 with its time, and a scanned page's hits as 「p. N」, which opens the page (a scanned page has no text layer, so no word is marked on it).

`Cmd/Ctrl+F` a second time, while the find bar has focus, opens the browser's own find. `Esc` closes the bar and puts the inspector back as it was.

## Panels under the player

On video, audio and `.loft` files, the things you use for a while as you watch sit under the player. A row of buttons there turns each panel on and off: **Transcript**, **Scenes**, **Detailed summary** and **Note**. A panel that has nothing for the file has no button — no transcript, no scenes, no summary, no note.

- Up to two panels are shown at once. Turning a third on closes the one you turned on first, unless that one has nothing on this file.
- Each panel has a close button. With every panel off, nothing is drawn under the row and the player is at its full size.
- The choice is remembered on this device and applies to every file you play. Nothing is on until you turn it on.
- On a wide window the panels sit side by side, and a video takes half of the page's height so they reach the bottom; **Enlarge panels** in that row makes the player smaller, about a third of the height, so the panels are taller. With less room they sit one above the other, and each panel scrolls inside itself.
- On a wide window the row also has **Show panels beside the player**, which puts the panels in a column to the right of the player at full height. It needs room for both columns; closing the inspector makes room, and below that the panels stay under the player.
- In a narrow window the inspector moves under the player and the panels become tabs in it. On a phone they are tabs in the bottom sheet.

Transcript and Scenes come from the [intelligence addon](../addons/intelligence.md), and the Note from the [knowledge addon](../addons/knowledge.md).

## Chapters

Click a chapter to jump to it. The chapter you are in is highlighted, and collapsing the list leaves just its name.

Chapters come from the file itself, from a `.loft` import ([media_import addon](../addons/media-import.md)), or from **AI chapter candidates** in the intelligence addon, which you approve or dismiss. Once you approve a set, a rescan does not replace it. There is no chapter editor.

During collection playback, Chapters is a panel under the player, next to the other panels.

## Timestamps in a description

On a video or audio file, timestamps in the description you wrote (`⋮` → **Edit**) become links that jump the player there. They can be `M:SS` or `H:MM:SS`, anywhere in the text. A time longer than the file stays plain text.

## Video player

![Video player with hover preview, subtitles menu, and autoplay controls](../images/user-guide/video-player-subtitles-preview.png)

Litloft draws its own control bar over the video. It looks different with a mouse and on a touch screen.

- Gestures: on touch, tap to show the controls, double-tap the left or right half to skip 10 s (keep tapping to skip further; the seek bar comes up with it), press and hold to play at 2x, and swipe up or pinch for full screen. Swipe down to leave full screen, or, outside full screen, to minimize into the mini player. With a mouse, click to play or pause and double-click for full screen. See [keyboard shortcuts and gestures](keyboard-shortcuts.md).
- **Settings**: subtitles and playback speed, plus **Picture-in-Picture**, **Autoplay** (off by default), a subtitle track picker when there is more than one, and **Browser controls**. On an iPhone there is also **Open in the iOS player**, and in the iOS app a swipe up on the picture in full screen does the same.
- **Browser controls** hands the video to the browser's own bar, which is where AirPlay lives. **Use Litloft controls**, under the player, switches back.
- **Subtitles**: put `movie.srt` or `movie.vtt` next to `movie.mp4`, or `movie.en.srt`, `movie.ja.vtt` and so on for several languages. They load automatically, for `.loft` files too, and do not appear in the file list. On a video's **Info** tab, **字幕** lists each track; **字幕を追加** adds one, and each row can replace or delete it. Renaming or moving the video in Litloft takes them along. Without one, the intelligence addon's generated track is offered.
- Resume: a video starts where you left off. A link with a time in it, such as an Ask citation, starts there instead.
- The lock screen and media keys control playback. Next and previous walk a collection, except while the video is in the mini player (below).
- **Mini player**: in a browser, on a phone as well as a tablet or a desktop, leaving the page of a playing video or YouTube `.loft` keeps it playing in a box at the bottom right. Play / pause sits at its top left and Close at its top right; a press anywhere else returns to the file's page at the current time. On a mouse, the two buttons appear while the pointer is over the box or the keyboard focus is inside it, and a seek bar along the picture's bottom edge is always there to click or drag; a strip under the picture shows the file's title. On a touch screen both buttons and a progress line are always shown, and the line is for display only. The box has no full screen and no remaining time. On a touch screen, swipe down on the player to minimize it into the box. Press `I` to minimize the video, and `I` again to return it to its page. Opening another video, `.loft` or audio file closes the box, and so does trashing or purging the file in this tab; leaving a paused video by any other means closes it too. A queue does not advance from the box, and its next / previous media keys do nothing. On a phone, the inspector sheet covers the box while it is pulled up. In the [iOS app](ios-app.md) the same mini player works, drawn by the app; leaving the app while the box is shown continues in picture-in-picture.
- **Cast**: a Chromecast button appears when one is found.
- `.mts` files have no player, because that extension also names a TypeScript module. For footage from a camcorder, rename them to `.m2ts`.

In the [iOS app](ios-app.md), the mini player draws its box natively at the bottom right, and leaving the app while the box is shown moves the video into picture-in-picture. Web players (a YouTube or other `.loft` video, or a `src` video) use the browser's box as here, and stop when the app is left.

## Audio player

Audio uses the browser's own player bar, with Cast and **Autoplay** below it. It resumes where you left off, and the lock screen shows the file's title and thumbnail. In the [iOS app](ios-app.md) audio keeps playing with the screen locked, and Litloft shows its own play, seek and speed controls.

## Image viewer

An image's page has **previous / next** buttons in the page row, which walk the images in the folder in the order the listing used. When you came from the plain folder listing, the image's place (`12 / 995`) is shown between them.

The maximise button opens the full-screen viewer, which turns through the folder's images.

![Image viewer in two-page spread mode with right-to-left reading enabled](../images/user-guide/image-viewer-spread-rtl.png)

- Turn the page: swipe (right always means next), tap or click the left or right edge, or use the arrow keys. A mouse drag does not turn the page.
- Controls: tap the centre. They hide themselves after two seconds; move the mouse or tap to bring them back.
- Zoom: pinch, Ctrl/⌘ + scroll, or `=` / `-`, up to 4x. `0` shows the whole picture. While zoomed, drag to move around; swipes and edge taps no longer turn the page.
- **Slideshow**: the play button, with an interval of 3, 5 or 10 seconds.
- **Spread**: reads the images as a book. A wide page is shown one half at a time (`3 / 190 A`, then `B`); two tall pages are shown side by side (`7–8 / 190`). The first page is always alone. Pages pair only when the window is at least as wide as it is tall.
- **Reading direction**: **LTR** or **RTL**, shown while **Spread** is on. RTL mirrors the edge taps, arrows and keys, not the swipe.
- HEIC photos from an iPhone are shown too.

## Highlights

In a PDF, a Markdown note or a text file, select text and choose **Highlight** to keep a mark that is there when you open the file again. Click a mark and choose **Remove** to take it away.

## Markdown viewer

![Markdown viewer with frontmatter chips and a rendered Mermaid diagram](../images/user-guide/markdown-viewer-frontmatter-mermaid.png)

Notes show highlighted code blocks, Mermaid diagrams, task lists, and the frontmatter (`title`, `tags` and so on) as chips you can edit. Editing the tag chips changes the file. A `loft://<file id>` link opens that file, and the linked file shows up under **Related**.

With the [knowledge addon](../addons/knowledge.md) and its editor enabled for the drive, you can edit the note in the page with **Edit / Split / Preview**. Changes save as you type. Without it, notes are read-only apart from the chips.

A note longer than two screens reopens where you left it, and one you read nearly to the end (the last tenth) opens at the top.

## PDF viewer

- Select text as on any page. With the intelligence addon, Ask can quote the page you are on.
- **Zoom mode**: **Fit width** (the default), **Whole page** or **Actual size**, plus zoom buttons. Choosing a mode resets the zoom to 100%.
- **Page number**: type a page and press `Enter`. `PageUp` / `PageDown` and `←` / `→` turn pages.
- **Pages** tab: the table of contents and page thumbnails. Click one to go there.
- **Full screen**: the button beside **Open in new tab**, or `f`. It works like the [image viewer](#image-viewer), including **Spread** and zoom, but mouse clicks and drags select text instead of turning pages. A PDF that declares right-to-left reading opens that way. With the knowledge addon, the quote button is in the full-screen bar.
- Links inside the PDF to its own pages work.

## EPUB reader

- A book reflows to fit the page. A vertical Japanese book reads top to bottom, right to left.
- `←` / `→` turn pages in the book's reading direction; `PageUp` / `PageDown` or `Space` turn to the next or previous page, and a swipe turns them on a touch screen.
- **Full screen**: the button at the top right of the book, or `f`. The arrows, swipes and taps on the left or right edge turn pages in the book's reading direction. The same button, `f` or `Esc` closes it.
- The bar under the book shows how far you are, the chapter, and how many pages are left in it. Drag it to jump anywhere in the book.
- In full screen the bar hides while you read. Tap the middle of the page, or move the mouse, to bring it back.
- The contents button, at the left end of the bar, lists the book's chapters; pick one to go there. Headings without a page of their own are shown but cannot be picked.
- **Aa**, beside it, sets the text size, line spacing, margins and font. The setting is kept on this device and applies to every book. **Original** leaves the book's own style; the font it shows depends on whether the book carries one.
- Your place is kept, per profile, and the book reopens there. A book you left on its last page reopens at the start.
- Fixed-layout books (pages laid out as pictures, common for technical and illustrated books) cannot be shown yet; the page offers **Download** instead.
- Links to web pages open in a new tab. Scripts inside a book never run.

## Office files (DOCX / XLSX / PPTX)

A `.docx` opens as pages in the page, and a `.xlsx` as a spreadsheet grid with row and column headings and sheet tabs along the bottom. Both are read-only: cells can be selected but not changed, and a row or column edge can be dragged as a view change that lasts while the page is open. On a phone the drawing scrolls inside its frame. Web links in a Word document open in a new tab. A large workbook takes a few seconds to appear.

What the viewers draw is what their libraries draw. A cell's text runs on into empty cells to its right, as in Excel, unless it is centred or right-aligned, or the cell or a neighbour has a border or a fill; then it is cut at its own cell. Shapes and charts in a workbook are not shown, and a Word document can lay out differently from Word. Dates and numbers follow the library's formatting.

**PowerPoint** (`.pptx`) and the old `.doc` / `.xls` / `.ppt` formats have no viewer: the page offers **Download** and **Open in new tab**, and for `.pptx` shows the first lines of the document's text, which also makes the file findable in search. Files over 20 MB and files missing from the drive keep that panel.

## ZIP archives

An archive opens as a listing of its contents, without extracting it on the server. It has its own grid and list views, sorting, a type filter, and a path for folders inside it.

- Click an image to open it in a page-turner that works like the [image viewer](#image-viewer), with a **Download** button. Click a text file to read it under the listing.
- Closing an archive remembers the image you were on. When you open the archive again, a **Resume (12 / 80)** button above the listing opens that image, moving to its folder first. The viewer never opens on its own.
- An entry that cannot be shown says **No preview** and offers **Download** instead.
- Source files such as `main.rs`, `Cargo.toml` or `Makefile` open as text; unknown files like `app.bin` do not.
- The **Pages** tab lists every entry at every depth, with a filter by path, so you can find a file without opening folders.
- Entries over 50 MB cannot be opened, and only the first 10,000 entries are listed.

## Text files

Text and source files are shown read-only, with line numbers. Copying the text leaves the numbers out. Source code is coloured when the file's extension names its language. Arriving from a search highlights the term you searched for.

Like a long note, a long text or source file reopens where you left it.

A file over 1 MB asks before it loads. A very large file is shown without numbers or colour.

Markdown notes can be edited in the app (see above), and so can a `.txt` file up to 1 MB when the knowledge editor is on. A `.txt` opens in **Preview** and has an **Edit** switch beside the name; see [the editor](../addons/knowledge.md#the-editor). A `.txt` that is not UTF-8 text, or whose line endings are mixed, opens read-only. Other text and source files stay read-only.

## Imported videos (media_import addon)

A `.loft` file from the [media_import addon](../addons/media-import.md) plays the original:

- **YouTube**: in Litloft's own player, with the channel, publication date, description and caption status in the **Info** tab. The channel name opens that channel's videos in this drive. The **Player** setting switches between **Litloft** and **YouTube** controls. During an ad, Litloft's controls step aside. If the owner does not allow embedding, you get **Watch on YouTube** instead.
- **Vimeo**: in Vimeo's player.
- **X**: in Litloft's own player, with your position saved. A post that needs a signed-in X account cannot be imported.
- **Other sites**: a link to the original.

## Watch progress

Your position is saved every few seconds, and a video resumes where you left off unless you were within a few seconds of the start or end. Reaching the end keeps the record, so the file drops out of **Continue**. Live streams are not resumed. See [comments and watch history](comments-history.md).

## The `⋮` menu

Every file page has a `⋮` menu with **Edit** (title and description), **Download**, **Add to collection**, **Copy**, **Cut**, **Rename**, **Move** and **Move to Trash**. Addons add entries below a line; the intelligence addon adds **Index details**, which shows what has been indexed for the file and lets you **Regenerate** it.

To restore a file, use [Trash](trash-and-missing.md).

## Missing files

A file that is no longer on disk cannot be opened, but Litloft keeps its tags, comments and history. Everything comes back when the file does. See [trash and missing files](trash-and-missing.md).
