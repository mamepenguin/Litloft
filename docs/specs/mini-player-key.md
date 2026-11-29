# The i key minimizes the player and restores the mini player

SPEC-ID: SPEC-CORE-201

Approval: sha256:de4b9d6e944b0e39b7152d434a9d3b6393f91c76d797b4af36d391ab43808930 Yuichi Senga 2026-11-29

## Summary

Today a playing video reaches the mini player only by leaving its page, or on a touch
device by a swipe down on the player (SPEC-CORE-200). A mouse and keyboard user has no
explicit way to ask for it. This change adds the `i` key, as YouTube has it: on a file
page, `i` minimizes the attached video or YouTube `.loft` into the mini player box and
opens the page the viewer came from, exactly as the swipe does; while a box is shown, `i`
on any page returns it to its file page, as Restore does. The box's size stays decided by
the viewport's width (192x108 below 768px, 320x180 at or above). It is for the owner, who
uses Litloft with a keyboard on the desktop.

Agreed design: none new; no control is drawn. The key is listed in the shortcut sheet and
the user guide.

Decisions the owner made on 2026-11-29:

- Minimizing is an explicit action on every device: `i`, and on a touch device also the
  swipe down of SPEC-CORE-200.
- No mini-player button is added to the player's controls.
- While a box is shown, `i` restores it, from any page.
- Leaving a playing page still boxes it (SPEC-CORE-198, unchanged).
- This comes before the iOS app's mini player spec.

## Required items

### 1. Normal flow

Terms are SPEC-CORE-198's and SPEC-CORE-200's: boxable file, session, Attached, Pending,
Detached, the phone box, the minimize destination (the most recent route this tab committed
that is not a player page, else the file's folder).

Minimize:

1. On a file page in a browser, with the session Attached, the viewer presses `i` while:
   - the key is a bare `i` as the shortcut matcher reads it (`normalizeKey`): the
     platform's primary modifier (Cmd on macOS, Ctrl elsewhere) or Alt makes it another
     key; Shift is ignored; this is how `T`, `M` and `F` match today;
   - it is not a repeat of a held key: a held `i` acts once, and its repeats do nothing and
     are not consumed;
   - focus is not in an editing element (an input, a textarea, a select, a content-editable
     element) and not inside an iframe (the provider's, the EPUB reader's, a preview's),
     which takes the key itself;
   - no blocking surface is open: a dialog or sheet with `aria-modal="true"` (the search
     palette, the quick note, the shortcut sheet, confirm dialogs), a menu opened from the
     header (`isHeaderMenuOpen`), or the player's settings panel. The overlay sidebar does
     not block (as for focus mode's `T`), and pseudo and system full screen do not block.
2. The key does what the swipe of SPEC-CORE-200 step 9 does, through the same path:
   - checked first: the file is boxable and its controller is present; otherwise the key
     does nothing and is not consumed;
   - the destination is pushed client-side, the session is marked minimizing, and the
     first route commit within 1 second goes through Pending with the playing gate waived,
     so a paused file is boxed paused;
   - the box is the one the viewport's width picks.
3. In pseudo or system full screen, `i` first leaves full screen (as leaving the page in
   full screen does, SPEC-CORE-198 step 4), then minimizes.
4. `i` acts for a native video and a YouTube `.loft` alike, in Litloft's controls, the
   browser-controls mode and YouTube UI mode, while focus is on the page. A key pressed
   while focus is inside a YouTube iframe goes to the iframe, as every key does today.

Restore:

5. While the session is Detached (a box is shown, hidden under a raised inspector sheet, or
   in Picture-in-Picture), `i` on any page, under the same conditions as step 1 (a bare,
   unrepeated `i`, focus outside editing elements and iframes, no blocking surface),
   does what Restore does (SPEC-CORE-198 step 5): it navigates client-side to the last URL
   that showed the file, without `t` and `find`, and the player attaches there with its
   time and play state. This holds in both box sizes, with focus on the page or on the
   box's own buttons or frame (not inside its provider iframe).
6. While Pending (the destination not yet known), `i` does nothing.

Listing:

7. The shortcut sheet lists the key in its own section, "Mini player"
   (`shortcuts.miniPlayerSection`), separate from the player's section: as "Send to the
   mini player" (`shortcuts.miniPlayerMinimize`) while `i` would minimize (the session is
   Attached on a boxable file with a controller), and as "Return the mini player"
   (`shortcuts.miniPlayerReturn`) while the session is Detached. Neither row, and not the
   section, is listed otherwise.

### 2. Failure cases

- The file is not boxable (audio, Vimeo, a link or restricted card) or has no controller
  yet: `i` does nothing on its page.
- In the iOS shell there is no layer: `i` does nothing.
- Restore's URL no longer shows the file: as SPEC-CORE-198 §2.
- As SPEC-CORE-200 §2 for the minimize path (a failing destination, a late commit).

### 3. States

SPEC-CORE-198's and SPEC-CORE-200's tables hold. `i` is one more way into the minimize
path from Attached (like the swipe) and one more way out of Detached (like Restore); it adds
no state.

### 4. Data read and written

None new. The same requests as the swipe and Restore (SPEC-CORE-200 §4): none on minimize,
attach or restore beyond the page's own. No storage key.

### 5. External services

None.

### 6. Authorization

Unchanged.

### 7. Effect on existing features

- `i` is not bound anywhere today (`T` is focus mode; `M`, `F`, `P` are the player's).
- The key is registered outside the player's own shortcut contexts, so SPEC-CORE-198's
  hold-back of the player's keys (focus outside the box) and the phone box's rule that the
  player's keys act nowhere (SPEC-CORE-200) do not apply to it; the player's other keys are
  unchanged.
- The swipe down of SPEC-CORE-200 is unchanged.
- No addon file is edited; the media_import YouTube embed's own `loft-player` keys are
  unchanged.

### 8. Error behavior

No message. A key that does nothing is not consumed.

### 9. User-visible behavior

- On a file page, `I` sends the playing (or paused) video into the mini player and opens the
  page the viewer came from.
- With the mini player shown, `I` returns it to its page.
- The shortcut sheet lists the key.
- User docs: `docs/user-guide/keyboard-shortcuts.md` (an `I` row of its own, "Mini player":
  sends the video to the mini player, and returns it), `docs/user-guide/viewers-and-players.md` (the Mini
  player bullet: `I` minimizes and returns it).

### 10. Non-functional

No request, no timer. One more shortcut context while a session exists.

## Touch points

- `frontend/src/components/player/layer/PlayerLayer.tsx`,
  `frontend/src/components/player/layer/PlayerLayerContext.ts` (the `i` binding, through
  `minimize` and `getRestoreHref`)
- `frontend/src/hooks/useShortcuts.ts`, `frontend/src/components/ShortcutsProvider.tsx`,
  `frontend/src/lib/shortcuts.ts`, `frontend/src/lib/playerKeyGate.ts` (read: the key is
  registered outside `PlayerShortcutsScope`, so it is not one of the held-back player
  contexts; the matcher and the provider are not changed)
- `frontend/src/lib/findShortcut.ts` (read: `isHeaderMenuOpen` and the `aria-modal` check
  that focus mode's `T` uses)
- `frontend/src/components/player/hooks/useFullscreen.ts` (read: `leaveAllFullscreen` before
  minimizing from full screen)
- `frontend/src/messages-core/en.json`, `frontend/src/messages-core/ja.json`
  (`shortcuts.miniPlayerSection`, `shortcuts.miniPlayerMinimize`, `shortcuts.miniPlayerReturn`)
- Unit tests beside the layer (`frontend/src/components/player/layer/__tests__/`) and the
  shortcut provider's tests.
- Real-browser tests: new desktop and phone cases in `frontend/e2e-components/` using the
  mini-player fixture (`frontend/e2e-components/fixtures/miniPlayerBox.tsx`), registered in
  `frontend/e2e-components/projects.ts` / `frontend/e2e-components/spec-viewport.spec.ts`.
- R-5 in the running app: desktop Chrome (native video and YouTube `.loft`), and a
  phone-width Chrome with a keyboard.
- `docs/user-guide/keyboard-shortcuts.md`, `docs/user-guide/viewers-and-players.md`
- Rules passed through: `.claude/rules/frontend-conventions.md` (i18n: core keys only in
  `messages-core/`).

No protected path is edited.

## Invariants

I1. On a file page in a browser with a boxable file's player attached and focus on the page
(not in an editing element), pressing `i` pushes the same destination the swipe of
SPEC-CORE-200 would (the most recent route this tab committed that is not a player page,
else the file's folder), and afterwards the box the viewport's width picks (192x108 below
768px, 320x180 at or above) is drawn with the same `<video>` element or provider iframe,
its time (within 0.5 s) and its play state, playing or paused, for native video and YouTube
`.loft` alike, on a fine and a coarse pointer alike.

I2. With the session Detached, pressing `i` with focus on the page or on the box's own
buttons or frame, on any page and in either box size, navigates to the last URL that
showed the file without `t` and `find`, and the player there keeps its element, its
`currentTime` (within 0.5 s) and its play state.

I3. Pressing `i` in pseudo or system full screen on a file page ends with
`document.fullscreenElement` null, no pseudo-full-screen frame, and the box drawn with the
same element.

I4. `i` changes neither the URL nor the player, and is not consumed, when focus is in an
input, a textarea, a select or a content-editable element; with the platform's primary
modifier or Alt held; for a repeated keydown of a held `i` (a held `i` acts exactly once);
while an `aria-modal` dialog or sheet, a header menu or the player's settings panel is
open; on the page of an audio, Vimeo, link-card or restricted-card file, or before its
controller exists; while the session is Pending; and in the iOS shell. With the overlay
sidebar open, and in pseudo or system full screen, it acts.

I5. The shortcut sheet shows a "Mini player" section, apart from the player's section, with
`I` as "Send to the mini player" exactly while `i` would minimize and as "Return the mini
player" exactly while the session is Detached, in ja and en, and shows no such section
otherwise.
Every other key the sheet lists and every other key's effect is the same as before this
change.

## Revises

SPEC-CORE-198 I3. A navigation away from a boxable file's page while it is paused (other than by the swipe of SPEC-CORE-200 or the `i` key of SPEC-CORE-201), or in the iOS shell, and any navigation away from an audio, Vimeo, link-card or restricted-card page, leaves no box and no mounted `<video>` or provider iframe for that file.

## Checked, no action

- **A mini-player button in the control bar.** Declined by the owner; `i` and the swipe are
  the explicit ways in.
- **`i` while focus is inside a YouTube iframe.** The iframe takes the key, as it takes
  every key today (SPEC-CORE-198 I6's YouTube note).
- **Shift+I, and Ctrl+I on macOS.** Treated as `i`, as the matcher does for `T`, `M` and
  `F` today; making the matcher stricter would change every letter key.
- **`i` with focus inside an iframe** (the box in YouTube UI mode after a click on it, the
  EPUB reader, HTML and Office previews). The frame takes the key; forwarding it as the EPUB
  frame forwards the find key is not added.
- **The iOS app.** Its own spec next; there is no layer in the shell yet.
- **Earlier invariants.** SPEC-CORE-198 I6 and SPEC-CORE-200 I9 name the player's keys
  (space, the arrows, `m`, `f`, `p`); `i` is not among them, so both hold as written.
  SPEC-CORE-194 I6's list of keys that act on the attached player is unchanged.
- **Backend, iOS, `mcp-server/` and addons.** Untouched.
