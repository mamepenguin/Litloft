# Keyboard shortcuts and gestures

Press `?` on any page to see the shortcuts that work there. Single-key shortcuts do nothing while you are typing in a field.

![Shortcut cheat sheet modal opened over the current page](../images/user-guide/shortcut-cheatsheet-modal.png)

`Cmd/Ctrl` means **Cmd** on a Mac and **Ctrl** on Windows and Linux. On a Mac the Control key does not work in its place.

## Global

| Key | Action |
|---|---|
| `?` | Show the shortcuts for this page |
| `Esc` | Close the topmost dialog |
| `Cmd/Ctrl+K` | Open search (press again to close) |
| `Cmd/Ctrl+Shift+F` | Open search (same as `Cmd/Ctrl+K`) |
| `N` | Open [Quick Note](quick-note.md) |

The search window also has a **Keyboard Shortcuts** button along its bottom edge. See [search](search.md#the-search-modal).

### In the search window

| Key | Action |
|---|---|
| `→` | On a folder row, browse into the folder |
| `/` | In an empty field, browse from the drive root (typed directly, not through an input method) |
| `←` or `Backspace` | While browsing, with the field empty: go up one level (from the drive root, stop browsing) |
| `Enter` | While browsing, open the picked row, or the folder you are in when no row is picked |
| `Cmd/Ctrl+V` with an image on the clipboard | Start an image search from the image (see [searching by an image](search.md#searching-by-an-image-intelligence-addon)) |

### On the search results page

| Key | Action |
|---|---|
| `Enter` | Search for the field's text (nothing happens when it is blank or unchanged) |
| `Esc` | Put the current query back in the field; with the condition menu open, close that first |
| `Enter` or `Space` on a chip's `×` | Remove that operator and search again; focus moves to the next chip's `×`, else the previous, else the field |
| `↑` / `↓` in the condition menu | Move through its items |
| `Enter` in the condition menu | Choose the highlighted item |
| `Esc` in the condition menu | Leave a value list for the first level, or close the menu |
| `Tab` in the condition menu | Close it |
| `Cmd/Ctrl+V` with an image on the clipboard | Start an image search from the image (see [searching by an image](search.md#searching-by-an-image-intelligence-addon)) |

### Quick Note panel

| Key | Action |
|---|---|
| `Cmd/Ctrl+Enter` | Save the note |
| `Esc` | Close the panel (asks first if there is unsaved text) |

## File browsing

In the Library and in folders, not on Home.

| Key | Action |
|---|---|
| `Cmd/Ctrl+C` | Copy the selected files |
| `Cmd/Ctrl+X` | Cut the selected files |
| `Cmd/Ctrl+V` | Paste into the current folder |
| `Cmd/Ctrl+N` | Create a new Markdown file in the current folder (see [Creating a new file](file-browsing.md#creating-a-new-file)) |

Copy and cut need a selection. Paste and `Cmd/Ctrl+N` need a folder, so they do nothing in search results, in views like **Favourites** or **All Files**, or under a tag at the drive root.

## Inbox

The inbox lists files that just arrived in the drive. See [inbox](inbox.md).

| Gesture | Action |
|---|---|
| Swipe left past a third of the row, or flick left | Mark the arrival done |
| Press and hold a row | Start selecting rows |

With a mouse, hover a row to reveal **Done** and right-click for the file menu. On a touch screen 768 px wide or wider, the **Done** button stays visible.

## Finding in a file

On a file's page, with the intelligence addon. See [finding in this file](viewers-and-players.md#finding-in-this-file).

| Key | Action |
|---|---|
| `Cmd/Ctrl+F` | Open the find bar (press again in the bar for the browser's find) |
| `Enter` | Next place |
| `Shift+Enter` | Previous place |
| `Esc` | Close the find bar |

`Cmd/Ctrl+F` stays the browser's find while you type in another field, while a dialog or a full-screen viewer is open, and on a phone.

## Renaming

| Key | Action |
|---|---|
| `F2` | Rename the focused folder card, or the focused folder or file in the folder tree |

`Enter` saves and `Esc` cancels. A file card in the grid is renamed from its right-click menu instead.

## Video and audio player

Also works for YouTube videos imported with the media_import addon.

| Key | Action |
|---|---|
| `Space` | Play / pause |
| `←` | Back 10 s |
| `→` | Forward 10 s |
| `↑` | Forward 60 s |
| `↓` | Back 60 s |
| `M` | Mute / unmute |
| `F` | Full screen |
| `P` | Jump to the next part you watched most |

Media keys on your keyboard and the lock screen also control playback.

These keys act on the player while it is on its page. In the mini player box only `Space` and `←` / `→` act, as below; `↑`, `↓`, `M`, `F` and `P` do nothing there. See [viewers and players](viewers-and-players.md#video-player).

### Scenes timeline (intelligence addon)

On a video's page, the ruler in the **Scenes** panel is one tab stop; these keys work while it has focus and stay out of the page's other shortcuts.

| Key | Action |
|---|---|
| `←` / `→` | Move the ruler point one frame back / forward and scroll the list to it (the first press starts from the playing frame while following, otherwise from the list's top row) |
| `Home` / `End` | Move the point to the first / last frame |
| `Enter` | Play from the ruler point; with none set, nothing happens |

## Mini player

Works on a file page and on any page while the mini player is shown; the box needs no focus of its own.

| Key | Action |
|---|---|
| `I` | Send the video to the mini player, or return it to its page |
| `Space` | Play / pause the box |
| `←` / `→` | Back / forward 10 s |

A text field, a dialog, a sheet or a menu keeps these keys. A control with keyboard focus keeps `Space`, which presses it instead. On a page that shows one file, `←` / `→` keep their page meaning (previous / next file, PDF pages, the spreadsheet grid).

## File navigation

| Key | Action |
|---|---|
| `←` | Previous file in the folder |
| `→` | Next file in the folder |

On video and audio pages the arrows seek instead. On PDF and EPUB pages they turn pages; use the previous / next buttons to change file. On an Excel file, after you click the grid the arrows move the selected cell; click outside the grid to step files again.

On a collection, folder or Smart Collection queue, `←` / `→` walk the queue on a file where they change file — images, Office and text files — exactly as the page row's previous / next do. On a player they still seek, and on a paged viewer they still turn pages.

## PDF viewer

| Key | Action |
|---|---|
| `PageUp` / `←` | Previous page |
| `PageDown` / `→` | Next page |
| `Enter` | Go to the page number you typed |
| `Esc` | Cancel the page number you typed |
| `f` | Open full screen |

In full screen:

| Key | Action |
|---|---|
| `←` / `→` | Previous / next page (follows the reading direction) |
| `PageUp` / `PageDown` | Previous / next page |
| `=` / `-` | Zoom in / out |
| `0` | Back to the whole page |
| `f` / `Esc` | Close |

Touch gestures are the same as in the image viewer below. A mouse selects text and never turns the page.

## EPUB reader

| Key | Action |
|---|---|
| `←` / `→` | Page to the left / right (follows the book's reading direction) |
| `PageUp` / `PageDown` | Previous / next page |
| `Space` / `Shift+Space` | Next / previous page |
| `f` | Open full screen |

In full screen:

| Key | Action |
|---|---|
| `←` / `→` | Page to the left / right (follows the book's reading direction) |
| `PageUp` / `PageDown` | Previous / next page |
| `f` / `Esc` | Close |

In the contents list:

| Key | Action |
|---|---|
| `↑` / `↓` | Previous / next entry |
| `Home` / `End` | First / last entry |
| `Enter` / `Space` | Go to the entry |
| `Esc` | Close the list |

## Image gallery and archive page-turner

While a full-screen viewer (image, archive, PDF or EPUB) is open, only its own keys work. Search and Quick Note wait until you close it.

| Key | Action |
|---|---|
| `←` / `→` | Previous / next page (follows the reading direction) |
| `Space` | Start / stop the slideshow |
| `=` / `-` | Zoom in / out |
| `0` | Back to the whole picture |
| `Esc` | Close the viewer |

With **Spread** on, a key turns what is on screen: half of a wide page, or two tall pages at once.

| Gesture | Action |
|---|---|
| Swipe right / left | Next / previous page |
| Tap left edge / right edge | Previous / next page |
| Tap centre | Show / hide the controls |
| Pinch, or Ctrl/⌘ + scroll | Zoom, up to 4x |
| Drag or scroll while zoomed | Move around the picture |

While zoomed, swipes and edge taps do not turn the page. In right-to-left mode the arrow keys and edge taps are mirrored; a swipe to the right is always next.

## File detail

| Key | Action |
|---|---|
| `Cmd/Ctrl+\` | Show / hide the inspector |
| `T` | Enter or leave focus mode on a file page |

Works on every file page, even while you are editing a note. On a phone there is no toggle in the row; press the sheet's resting strip instead.

### Markdown editor (Knowledge addon)

While editing a note:

| Key | Action |
|---|---|
| `Cmd/Ctrl+S` | Keep this version (see [version history](../addons/knowledge.md)) |
| `Cmd/Ctrl+B` | Bold |
| `Cmd/Ctrl+I` | Italic |
| `Cmd/Ctrl+K` | Insert link |
| `Cmd/Ctrl+E` | Inline code |
| `Cmd/Ctrl+Shift+K` | Code block |
| `Cmd/Ctrl+Shift+\` | Switch between Edit, Split and Preview (on a `.txt` file: between Edit and Preview) |

Notes save automatically. `Cmd/Ctrl+S` marks the current text as a version to keep. In the editor `Cmd/Ctrl+K` inserts a link instead of opening search. In the editor beside the list in the [Notes Library](notes.md#the-note-beside-the-list), `Cmd/Ctrl+Shift+\` does nothing: that editor has no Split or Preview.

### Connections graph (Knowledge addon)

| Key | Action |
|---|---|
| `+` or `=` / `-` | Zoom in / out |

## Ask

In the question field on a file page's Ask tab and on the Ask page.

| Key | Action |
|---|---|
| `Enter` | Send the question |
| `Shift+Enter` or `Option+Enter` | Insert a newline |

## Dialogs

| Key | Action |
|---|---|
| `Esc` | Cancel / close |
| `Enter` | Confirm |
| `Tab` / `Shift+Tab` | Move between fields and buttons |

## Mouse and touch in folders

| Action | Result |
|---|---|
| Right-click a file or folder | Menu (rename, move, copy, delete, pin, and more) |
| Right-click a card in Video or Reading | The file menu for that card |
| Long-press (touch) | Same as right-click |
| `Shift`+click a file | Select a range |
| `Cmd/Ctrl`+click a file | Add or remove it from the selection |
| Drag a file onto a folder | Move it there |
| Hold a drag over a closed folder in the tree | Open it, so you can drop inside |

On the video app's **Recommended** cards, right-click or long-press opens the addon's actions (**Not interested**) first, one divider, then the file menu instead of the browser's own.

## Video player gestures

**Touch**

| Gesture | Action |
|---|---|
| Tap | Show / hide the controls |
| Double-tap the left or right half | Back / forward 10 s, and show the seek bar with its watched band |
| Keep tapping the same side | Skip further (20 s, 30 s …) |
| Press and hold | Play at 2x until you let go |
| Swipe up or pinch | Enter full screen |
| Swipe up in full screen (iOS app) | Open a YouTube `.loft` in the iOS player |
| Swipe down | Leave full screen; outside full screen, minimize into the mini player |

Turning the phone no longer enters or leaves full screen.

**Mouse**

| Gesture | Action |
|---|---|
| Click | Play / pause |
| Double-click | Full screen |

With a mouse there is no tap-to-skip or 2x hold. Dragging on the progress bar always seeks.
