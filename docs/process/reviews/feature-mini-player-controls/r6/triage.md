# Triage: r6

## Trajectory

This run:
- none

Earlier runs:
- none

C findings so far: 0

## Verdict

Verdict: FAIL

Reasons:
- open finding claude-read:F1 is bucket A or BLOCKER
- open finding claude-read:F5 is bucket A or BLOCKER
- open finding claude-read:F6 is bucket A or BLOCKER

## Read coverage

Product files:
- frontend/e2e-components/fixtures/app.tsx — partial: Only the two changed hunks in the diff (import and ARRANGEMENTS spread).
- frontend/e2e-components/fixtures/miniPlayerBox.tsx — partial: Changed hunks in the diff only (UNTITLED id, video, SEEDED and STREAMED).
- frontend/e2e-components/fixtures/miniPlayerControls.tsx — full: New file, read in full in the diff.
- frontend/e2e-components/mini-player-box-desktop.spec.ts — partial: Changed hunks in the diff only.
- frontend/e2e-components/mini-player-box-keys-desktop.spec.ts — partial: Changed hunks in the diff only.
- frontend/e2e-components/mini-player-box-phone.spec.ts — partial: Changed hunk around lines 461-512 in the diff only.
- frontend/e2e-components/mini-player-chrome-desktop.spec.ts — partial: Changed hunks in the diff only.
- frontend/e2e-components/mini-player-controls-desktop.spec.ts — full: New file, read in full in the diff.
- frontend/e2e-components/mini-player-controls-phone.spec.ts — full: New file, read in full in the diff.
- frontend/e2e-components/mini-player-controls.measure.ts — full: New file, read in full in the diff.
- frontend/e2e-components/mini-player-key-desktop.spec.ts — partial: Changed hunks in the diff only.
- frontend/e2e-components/mini-player-resize-fullscreen-phone.spec.ts — partial: Changed hunks in the diff, which cover most of the single test.
- frontend/e2e-components/projects.ts — partial: The one changed hunk in the diff.
- frontend/e2e-components/spec-viewport.spec.ts — partial: The two changed list hunks in the diff.
- frontend/src/components/FilePreview.tsx — partial: The two diff hunks that pass title to PlayerSlot.
- frontend/src/components/ShortcutsProvider.tsx — full: Read the whole file.
- frontend/src/components/VideoPlayer.tsx — partial: Lines 60-320 (LitloftVideoControls and BrowserVideoPlayer), which contain every changed hunk.
- frontend/src/components/player/MediaControls/MediaControlsContainer.tsx — partial: Lines 220-350 and the diff hunks (import, the inMiniBox hook, the early return).
- frontend/src/components/player/ShellMediaHost.tsx — partial: Lines 60-140 and 280-370, which include the changed useLayoutEffect and the overlay logic.
- frontend/src/components/player/layer/MiniPlayerBoxContext.tsx — full: Read the whole file.
- frontend/src/components/player/layer/PlayerLayer.tsx — partial: Lines 150-790 from the file plus the render hunks (about lines 930-1140) in the diff; lines 1-150 and 790-930 not read.
- frontend/src/components/player/layer/PlayerLayerContext.ts — partial: The three diff hunks (registration title, session title, its assignment).
- frontend/src/components/player/layer/PlayerSlot.tsx — partial: The four diff hunks adding the title prop and passing it through.
- frontend/src/components/player/layer/index.ts — full: Read the whole file.
- frontend/src/lib/bottomChrome.ts — full: Read the whole file.
- frontend/src/lib/playerKeyGate.ts — full: Read the whole file.
- frontend/src/lib/shortcuts.ts — full: Read the whole file.
- ios/Litloft/Media/MiniPlayerBoxView.swift — partial: The layoutSubviews hunk in the diff only.
- ios/LitloftTests/MiniPlayerBoxTests.swift — partial: The added cornerButtons test in the diff only.

Test files:
- frontend/src/__tests__/popup-dismissal.test.ts — partial: The GLOBAL_POINTER_EXCEPTIONS hunk in the diff.
- frontend/src/__tests__/row-action-reveal.test.ts — partial: The count hunk in the diff.
- frontend/src/components/__tests__/ShortcutsProvider.player.test.tsx — partial: Diff hunks only.
- frontend/src/components/player/MediaControls/__tests__/MediaControlsContainer.test.tsx — partial: The replaced describe block in the diff.
- frontend/src/components/player/layer/__tests__/PlayerLayer.test.tsx — partial: The added harness and test in the diff.

## Needs a human

### needs_human_record (claude-read:F5)

Question: For a version-5 shell native video, the box keys are gated by the frame's surfaceOpen() and boxShown, not by the ShellMediaHost overlay check that actually hides the native box, so a `[data-dismiss-scrim]` surface with no dialog/menu role hides the iOS box but leaves Space and ← / → acting on it.
Impact: On the iPad app with a hardware keyboard, a scrim-backed popup whose panel is not role=menu or role=dialog (for example the EditableTagChips listbox) hides the native box, yet Space still toggles the hidden video when focus is not in an editing element.
Evidence: ShellMediaHost.tsx:94-104 overlayIsOpen counts any [data-dismiss-scrim]. PlayerLayer.tsx:305 boxShown ignores that overlay. PlayerLayer.tsx:227-238 surfaceOpen recognises only aria-modal and the dialog/alertdialog/menu/menuitem roles. EditableTagChips.tsx:354/433 uses role=listbox inside a DismissScrim.
Note: The code gap is real. ShellMediaHost.tsx:94-104 hides the native box for any [data-dismiss-scrim], and the hidden state goes to the shell (ShellMediaHost.tsx:298, 311, 330-337). PlayerLayer's boxShown (PlayerLayer.tsx:305) and surfaceOpen (PlayerLayer.tsx:227-238) do not read that state or chrome.nativeBox (bottomChrome.ts:66). However, the cited example does not reproduce. EditableTagChips wraps its listbox in DismissScrim only while typing (EditableTagChips.tsx:426-438), and focus is then on the autoFocus input (EditableTagChips.tsx:406-409), so ShortcutsProvider.tsx:86-91 and 121-122 treat the key as editing and the box keys never match. Every other core DismissScrim surface I checked carries role=menu or role=dialog (AddButton, FileActions, OverflowMenu, SelectionBar, ToolbarMenu, FilterField, FilterMenu, FolderToolbar, TrashToolbar, ArchiveToolbar, ConditionMenu, SortButton, FolderPicker, and the EPUB panels at EpubTocPanel.tsx:64 and EpubTypographyPanel.tsx:50), so surfaceOpen covers them. Unchecked: OverFrameSettingsPanel and first-party addons. Whether this latent divergence from I7 counts as a defect needs a human decision.

## Unspecified behavior, recorded

- claude-read: An element that a script focuses after the last input was a pointer press (for example focus moved programmatically after an async load) counts as pointer focus, so Space toggles the box instead of activating that element.
  - F2 × I3 = 6, claude-read: After clicking something that later moves focus by script, the user presses Space and the box pauses instead of the focused control activating.
  - F2 × I3 = 6, claude-verify: After a click, a script moves focus to an element (for example after an async load). Pressing Space then toggles the mini player instead of activating the focused control, and the user has to click the control or Tab to it.
- claude-read: ← / → in the box call watchedRangesStore.reportSkip, which fires skip listeners in the mounted-but-hidden MediaControlsContainer of the boxed player.
  - F3 × I1 = 3, claude-read: Seeking from the box with the arrows notifies the hidden controls' skip window. Nothing visible happens unless that state outlives the restore.
  - F3 × I1 = 3, claude-verify: ← / → in the box fire noteSkip (useMediaControlsState.ts:262-270), which only sets the hidden controls' visible and skip-window state. This is not the most-watched sequence, and nothing is drawn while boxed.
- claude-read: The box's background changes from bg-black to bg-bg-card, so on the touch layout any letterboxing around a non-16:9 picture now shows the card colour instead of black wherever the player frame does not fill the box.
  - F2 × I1 = 2, claude-read: A slight visual difference behind the picture in some sizes.
  - F3 × I1 = 3, claude-verify: For a non-16:9 video in the box, any area the player frame leaves uncovered shows the card colour (PlayerLayer.tsx:991) instead of black, a purely cosmetic difference.
- claude-read: LitloftVideoControls is now mounted in the phone box as well (before, only the 320 box mounted it), so useFullscreen and useReassertCaptions run while boxed at 192 wide.
  - F5 × I1 = 5, claude-read: Hooks now run for the phone box with no visible effect, as the content is inert.
  - F5 × I1 = 5, claude-verify: Every phone-box session now runs the fullscreen and caption-reassert hooks while boxed. They keep the chosen caption track, as I1 requires, and the user sees no difference.

## Findings

A: 3
B: 3
C: 0

### claude-read:F1 — bucket A, MEDIUM, open

Claim: With keyboard focus on the box's seek bar on a real one-file page, ← / → are taken by the page's file-nav (or PDF/EPUB) shortcut context instead of seeking the box, because the mini-player context is pushed at priority 0 and the page's arrow context is pushed after it.
Impact: On /files/{id} or a drive page with ?file=, a user who Tabs to the box's seek bar and presses → moves to the next file instead of seeking +10 s, so the press silently does something other than I6 promises.
Evidence: PlayerLayer.tsx:502-509 calls useShortcuts with no priority. Its arrow `when` (PlayerLayer.tsx:482-486) returns true when document.activeElement === seekBarRef.current. useFileNav.ts:110-133 pushes 'file-nav' with arrowleft/arrowright and no `when`, enabled only after the async /neighbors fetch resolves (useFileNav.ts:93-97), so it is pushed after the mini context re-pushes on the route change. ShortcutsProvider.tsx:111-128 with orderContexts (shortcuts.ts:46-60) tries later pushes first at equal priority, so file-nav matches, calls preventDefault and navigates. The e2e case 'with keyboard focus on the seek bar, ← / → seek 10 s even on a page that shows one file' uses the mini-controls fixture (fixtures/miniPlayerControls.tsx), which mounts no file-nav context, so it cannot catch this.
Repro: not_reproduced. By reading: box a video, open an image or text file at /files/{id} whose folder has neighbours, wait for the neighbours to load, Tab to the box's seek bar, press →. file-nav runs first and goes to the next file. Mutation check: the existing e2e test stays green whether or not the mini context outranks page contexts.
Introduced: introduced
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> Give the box's seek-bar arrows precedence over page contexts while the seek bar has focus, for example by pushing the mini-player context at a tier above page contexts (below OVERLAY_PRIORITY), or by handling the arrows in the seek bar's own onKeyDown with stopPropagation. Then add an e2e case on a one-file page that has a file-nav context.

</details>

### claude-read:F5 — bucket A, LOW, open

Claim: For a version-5 shell native video, the box keys are gated by the frame's surfaceOpen() and boxShown, not by the ShellMediaHost overlay check that actually hides the native box, so a `[data-dismiss-scrim]` surface with no dialog/menu role hides the iOS box but leaves Space and ← / → acting on it.
Impact: On the iPad app with a hardware keyboard, a scrim-backed popup whose panel is not role=menu or role=dialog (for example the EditableTagChips listbox) hides the native box, yet Space still toggles the hidden video when focus is not in an editing element.
Evidence: ShellMediaHost.tsx:94-104 overlayIsOpen counts any [data-dismiss-scrim]. PlayerLayer.tsx:305 boxShown ignores that overlay. PlayerLayer.tsx:227-238 surfaceOpen recognises only aria-modal and the dialog/alertdialog/menu/menuitem roles. EditableTagChips.tsx:354/433 uses role=listbox inside a DismissScrim.
Repro: not_reproduced. It needs the iOS shell and a hardware keyboard, and focus is often inside the tag input, which already blocks the keys.
Introduced: introduced
Reviewer bucket: A | Author bucket: 

### claude-read:F6 — bucket A, LOW, open

Claim: The shortcut sheet lists the Space and ← / → rows only while the controller is non-null (boxKeys), while I9 lists them whenever the session is Detached and the box is not hidden by a sheet or Picture-in-Picture.
Impact: While a backend switch has dropped the controller, the Mini player section loses its Space and arrow rows. This is cosmetic and brief.
Evidence: PlayerLayer.tsx:310 boxKeys = boxShown && controller !== null; PlayerLayer.tsx:437 and 457 add the rows only when boxKeys is true; PlayerLayer.tsx:501 keyRows.
Repro: not_reproduced. Box a video, then call __miniDrop() in the mini-controls fixture and open the sheet.
Introduced: introduced
Reviewer bucket: A | Author bucket: 

### claude-read:F2 — bucket B, LOW, open

Claim: The diff changes frontend/src/lib/shortcuts.ts (ShortcutDef.when now takes the KeyboardEvent), a shared shortcut API that is not in the touch-point list.
Impact: Every shortcut context in the app goes through this type. The change is backward compatible because the parameter is optional, but a shared contract changed without being planned.
Evidence: shortcuts.ts:17 `when?: (event?: KeyboardEvent) => boolean`; ShortcutsProvider.tsx:120 now calls `s.when(e)`. The touch-point list names ShortcutsProvider.tsx but not lib/shortcuts.ts.
Repro: Compare the diff's file list with the Touch points section.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:F4 — bucket B, LOW, open

Claim: Two repository-wide guard tests outside the touch-point list are relaxed: popup-dismissal.test.ts adds PlayerLayer.tsx to GLOBAL_POINTER_EXCEPTIONS, and row-action-reveal.test.ts raises its expected reveal count from 15 to 16.
Impact: The touch points say 'no other assertion is loosened'. The popup-dismissal exception now permits a document-level capture pointerdown listener in PlayerLayer, so a later dismissal-style misuse of that listener in the file would not be flagged.
Evidence: popup-dismissal.test.ts hunk at line 306 adds the PlayerLayer.tsx exception. row-action-reveal.test.ts:141 expects 16. The listener is at PlayerLayer.tsx:319-363.
Repro: Read the two hunks in the diff.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:F3 — bucket B, INFO, open

Claim: The diff adds or edits test infrastructure that is not in the touch-point list: fixtures/app.tsx, fixtures/miniPlayerBox.tsx (seeds an untitled video), the new fixtures/miniPlayerControls.tsx, mini-player-controls-desktop.spec.ts, mini-player-controls-phone.spec.ts, mini-player-controls.measure.ts, projects.ts and spec-viewport.spec.ts.
Impact: No user impact. The list names other fixtures and specs (miniPlayerChrome.tsx, miniPlayerControlsBox.tsx, mini-player-box.measure.ts, mini-player-phone.measure.ts) that the diff leaves unchanged, and does not name these new ones.
Evidence: The diff headers for these files. Touch points name only the replaced specs and fixtures.
Repro: Compare the diff's file list with the Touch points section.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

## Not verified

- claude-read: Did not run any test or browser; F1 and F5 are derived by reading the code.
- claude-read: Did not confirm the React passive-effect order between PlayerLayerFrame's push and the page contexts on every route; F1 relies on file-nav enabling only after its async neighbours fetch.
- claude-read: Did not read PdfPreview.tsx or EpubPreview.tsx to confirm their arrow contexts also outrank the box on one-file pages.
- claude-read: Did not open the design artifacts under docs/process/reviews/.../design/ or DESIGN.md.
- claude-read: Did not read the whole of PlayerLayerContext.ts, PlayerSlot.tsx or FilePreview.tsx beyond the diff hunks.
- claude-verify: The base (origin/develop) contents of shortcuts.ts, popup-dismissal.test.ts and row-action-reveal.test.ts, and the actual diff hunks: no git access.
- claude-verify: Runtime reproduction of F1 in a browser; the claim was verified by reading the code only.
- claude-verify: DismissScrim usages in first-party addons and in OverFrameSettingsPanel, for F5.
- claude-verify: Whether the controller is ever null while Detached with the box shown in ordinary use (F6).

TOTAL: 6 findings
