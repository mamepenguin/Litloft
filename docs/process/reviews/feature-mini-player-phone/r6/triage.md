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

## Read coverage

Product files:
- frontend/e2e-components/fixtures/app.tsx — partial: Only the two diff hunks (import at line 130, ARRANGEMENTS spread at line 2950).
- frontend/e2e-components/fixtures/miniPlayerBox.tsx — partial: Diff hunks only: the UploadProgress/useUpload imports, the __startUpload global, UploadStarter and the Shell additions.
- frontend/e2e-components/fixtures/miniPlayerMenuLayer.tsx — full: New file, read whole in the diff.
- frontend/e2e-components/mini-player-box-desktop.spec.ts — partial: The single diff hunk (the 767/768px test).
- frontend/e2e-components/mini-player-box-phone.spec.ts — full: New file, read whole in the diff.
- frontend/e2e-components/mini-player-menu-layer-phone.spec.ts — full: New file, read whole in the diff.
- frontend/e2e-components/mini-player-phone.measure.ts — full: New file, read whole in the diff.
- frontend/e2e-components/mini-player-swipe-phone.spec.ts — full: New file, read whole in the diff.
- frontend/e2e-components/spec-viewport.spec.ts — partial: The AT_THE_PHONE_WIDTH hunk only.
- frontend/e2e-components/stubs/next-navigation.ts — full: Every diff hunk with its enclosing useRouter function and the global declaration.
- frontend/src/components/AppShell.tsx — full: Lines 1-170 (imports and the minimizeHref hunk) read from the file. The PlayerLayerProvider hunk was read in the diff.
- frontend/src/components/VideoPlayer.tsx — full: Lines 60-319 read, which cover every changed hunk and its enclosing components. The imports were read in the diff.
- frontend/src/components/epub/EpubPreview.tsx — full: The single changed hunk (the useFullscreen call), read in the diff.
- frontend/src/components/player/ShellVideoPlayer.tsx — full: The changed hunk in the Controls function was read in the diff, plus a Grep confirming useMediaClock is still used at line 65.
- frontend/src/components/player/hooks/useFullscreen.ts — full: Lines 140-513 read from the file. The top-of-file hunks (swipeDownHandler, options) were read in the diff.
- frontend/src/components/player/layer/MiniPlayerBoxContext.tsx — full: Small file; the diff shows the whole of it.
- frontend/src/components/player/layer/PlayerLayer.tsx — full: Read the whole file (1-747).
- frontend/src/components/player/layer/PlayerLayerContext.ts — partial: Lines 27-36 and 90-529 read from the file, plus every diff hunk. The rest of the file (detach, closeSession) was not read.
- frontend/src/components/player/layer/index.ts — full: Whole file shown in the diff.
- frontend/src/lib/bottomChrome.ts — full: Read the whole file.
- frontend/src/lib/playerKeyGate.ts — full: Read the whole file.

Test files:
- frontend/src/__tests__/uploadDrawerPlacement.test.tsx — partial: Diff hunks only.
- frontend/src/components/__tests__/VideoPlayer.test.tsx — partial: The new I10 case, read in the diff.
- frontend/src/components/player/hooks/__tests__/useFullscreen.test.tsx — partial: Diff hunks only (the orientation cases and the removed carry case).
- frontend/src/components/player/hooks/__tests__/useFullscreenImmersive.test.tsx — partial: Diff hunks only.
- frontend/src/components/player/layer/__tests__/MiniPlayerMinimize.test.ts — full: New file, read whole in the diff.
- frontend/src/components/player/layer/__tests__/PlayerSession.test.ts — partial: The single diff hunk (the below-768px case).

## Unspecified behavior, recorded

- claude-read: The phone box's progress line is driven by a requestAnimationFrame loop that runs every frame while the box is shown, alongside the media clock.
  - F8 × I1 = 8, claude-read: Whenever a phone box is up, a per-frame loop runs. Spec §10 says the line updates from the existing media clock with no extra timer; the user sees nothing but battery use.
  - F8 × I1 = 8, claude-verify: While the phone box is shown and the sheet is not raised, PlayerLayer.tsx:443-465 writes the line's width on every animation frame. The user sees only a smooth line and possibly a slight battery cost.
- claude-read: The phone box uses z-index 15 instead of 40, so any page surface at z-15 or above (sticky bars, toasts, other fixed overlays) paints over it, not only the surfaces named in step 8.
  - F3 × I2 = 6, claude-read: Other bottom-anchored surfaces at z>=15 that overlap the bottom-right corner hide part of the box while it keeps playing.
  - F3 × I2 = 6, claude-verify: PlayerLayer.tsx:305 puts the phone box at z-15, so any fixed or sticky page surface at z-20 or above, such as a toast or a sticky bar, paints over the box. Part of the box is briefly hidden.
- claude-read: Whether the box is the phone box depends only on width (<768px via useIsMobile), so a narrow desktop window with a fine pointer gets the 192x108 box with no hover controls and inert player keys even with focus in it.
  - F2 × I2 = 4, claude-read: Shrinking a desktop browser below 768px turns the 320x180 box with keyboard-controllable focus into the tap-only phone box.
  - F2 × I3 = 6, claude-verify: A desktop window narrowed below 768px gets the 192x108 tap-to-restore box with no hover controls, and keyboard shortcuts do nothing on it. A mouse user notices this and can widen the window.
- claude-read: The minimize mark is held on the store, not the session, and is cleared only by a slot unregister, so if a swipe's push does not unmount the slot, every later swipe is ignored until some leave happens.
  - F0 × I3 = 0, claude-read: This would need a push that keeps the same slot mounted. None was found in ordinary use.
  - F0 × I4 = 0, claude-verify: The mark is only left stuck when the swipe's push does not unmount the slot. The pushed URL is never the current player page, so this needs an unusual navigation failure.
- claude-read: Any committed route without a `file=` query parameter is remembered as the swipe destination, including pages that host their own player under another URL shape, if any exist.
  - F1 × I3 = 3, claude-read: rememberableRoute only reads `file=`. /files/[id] redirects, so the only exposure would be an unread queue/player URL shape.
  - F1 × I2 = 2, claude-verify: A swipe can lead back to a remembered route that has no file= parameter but hosts its own player. The user lands there with the box shown over it, which is a confusing destination at worst.

## Findings

A: 1
B: 5
C: 0

### claude-read:F1 — bucket A, MEDIUM, open

Claim: In the phone box, a YouTube `.loft` (Litloft-controls mode) still mounts and draws Litloft's MediaControls (touch controls when visible, otherwise the progress hairline), because only BrowserVideoPlayer reads the new phone-box context.
Impact: With a YouTube `.loft` in the 192x108 box, Litloft's play button / bar or its 2px hairline is painted inside the box, under the transparent tap layer and over the box's own progress line. Taps still restore, but the box does not look as specified, and the controls come back only after Restore.
Evidence: addons/media_import/frontend/players/YouTubeEmbed.tsx:566 renders `<MediaControls>` whenever `!youtubeUi && activeMc`, with no phone-box gate. A Grep for MiniPlayer/inMini/useContext in frontend/src/components/player/MediaControls/ finds nothing. useInPhoneMiniPlayerBox is used only at VideoPlayer.tsx:147/259/295. MediaControlsContainer.tsx is named in the touch points for exactly this purpose but is not edited. TouchControlsPresenter.tsx:66-113 paints the chrome while `visible` (paused), and ProgressHairline.tsx:18-33 is otherwise always painted. A Grep finds no `[data-mini-player-box]` CSS that hides them.
Repro: not_reproduced. By reading: box a playing YouTube `.loft` at 390x844 with Litloft controls, pause it with the box's play/pause button, and Litloft's touch chrome is drawn inside the box. The e2e I9 case (mini-player-box-phone.spec.ts 'Litloft's controls are not drawn in the box') runs on native video only. The iframe case checks only elementFromPoint hits, so it would pass with the controls painted.
Introduced: introduced
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> Read useInPhoneMiniPlayerBox in MediaControlsContainer (the touch point already named for it) and render nothing there, and add a YouTube `.loft` phone-box case that checks no `[data-player-chrome]` is visible inside the box.

</details>

### claude-read:F2 — bucket B, LOW, open

Claim: When the box crosses from 320x180 to the phone width while the player is in pseudo full screen, LitloftVideoControls unmounts and nothing resets VideoPlayer's `pseudoFullscreen` state, so the frame keeps `fixed inset-0 z-50` inside the phone box.
Impact: Reaching this takes a phone turned to landscape (>=768px), full screen entered from the 320x180 box, and then a turn back upright. The picture is left pinned over the viewport inside the box's stacking context with no Litloft controls and no way out except Restore or Close. In native full screen (Android), the controls also vanish while the browser keeps the element full screen.
Evidence: VideoPlayer.tsx:151 `pseudoFullscreen` is set only through `onPseudoFullscreenChange` from LitloftVideoControls (VideoPlayer.tsx:97-99) or reset by handleUseBrowserControls (160-163). VideoPlayer.tsx:295 unmounts LitloftVideoControls when `inPhoneBox` flips. The unmount cleanup in useFullscreen.ts:473-481 clears only the root dataset and the body lock, with no callback to the parent. PlayerLayer.tsx:422-424 calls leaveAllFullscreen only when `state`/`lastSessionKey` change, not when `mobile` flips.
Repro: not_reproduced. By reading: at 844x390 on a coarse pointer, box a playing video (320x180), enter full screen from the box's controls (pseudo on iOS Safari), then resize to 390x844 while still detached.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Call leaveAllFullscreen when phoneBox turns true, or reset pseudoFullscreen in VideoPlayer when inPhoneBox becomes true.

</details>

### claude-read:F3 — bucket B, LOW, open

Claim: frontend/src/lib/playerKeyGate.ts is edited (new setPhoneMiniPlayerBox and a phone branch in playerKeysHeld), but the touch-point list does not name it.
Impact: playerKeysHeld is read by ShortcutsProvider (ShortcutsProvider.tsx:114,141), so the change alters app-wide shortcut dispatch while a phone box is shown. A reader of the touch points would not look there.
Evidence: playerKeyGate.ts:13-15, 36-40 and 49 (`if (phoneBox) return true;`). This is absent from the Touch points section of docs/specs/mini-player-phone.md. An earlier review of SPEC-CORE-198 (docs/process/reviews/feature-mini-player-box/r6/claude-verify.json:24) flagged the same module as unnamed.
Repro: Compare the diff's file list with the Touch points list.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:F4 — bucket B, INFO, open

Claim: frontend/src/components/player/layer/index.ts (the layer barrel) is edited to export rememberableRoute, litloftControlsTakeSwipe and the phone-box context, but the touch points do not name it.
Impact: rememberableRoute is now public API that AppShell imports from the layer, a new coupling not in the plan. There is no user-visible effect.
Evidence: layer/index.ts:1-13. AppShell.tsx:38 imports rememberableRoute from './player/layer'.
Repro: Compare the diff's file list with the Touch points list.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:F5 — bucket B, INFO, open

Claim: The e2e infrastructure goes beyond the planned 'SPEC-CORE-198 fixture or a phone variant of it'. It adds the stub router change e2e-components/stubs/next-navigation.ts (a new __fixtureRouterCalls log and split push/replace), a separate new fixture fixtures/miniPlayerMenuLayer.tsx (ToolbarMenu in a sticky z-20 bar, not a variant of miniPlayerBox), and its registration in fixtures/app.tsx.
Impact: Shared test infrastructure used by other specs changed: every useRouter consumer in the component fixtures now records into a second global. There is no product effect.
Evidence: stubs/next-navigation.ts:21-22 and 68-83. fixtures/miniPlayerMenuLayer.tsx (new). fixtures/app.tsx:130 and 2950. None of these is in the Touch points list.
Repro: Compare the diff's file list with the Touch points list.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:F6 — bucket B, INFO, open

Claim: Test files outside the planned locations are changed: frontend/src/components/__tests__/VideoPlayer.test.tsx (a new I10 case) and e2e-components/mini-player-box-desktop.spec.ts (an existing SPEC-CORE-198 I3 case rewritten to box at 767px). The touch points name only the layer's __tests__, uploadDrawerPlacement, the hooks __tests__ and new phone e2e cases.
Impact: An existing desktop assertion ('at 767px no box') was inverted, so the SPEC-CORE-198 regression suite changed meaning in a file the plan did not list.
Evidence: mini-player-box-desktop.spec.ts:210-230 (diff hunk). VideoPlayer.test.tsx:184-220 (diff hunk).
Repro: Compare the diff's file list with the Touch points list.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

## Not verified

- claude-read: Did not run any test or browser. F1 and F2 are by reading only.
- claude-read: Did not read MediaControlsContainer.tsx in full, nor whether TouchControlsPresenter is the layout chosen inside a 192x108 frame.
- claude-read: Did not check whether the selection bar and the inspector peek sheet can be shown at the same time.
- claude-read: Did not enumerate all fixed surfaces at z>=15 that could overlap the phone box.
- claude-read: Did not read PlayerLayerContext.ts beyond line 529 (detach/closeSession), or the full fixtures/app.tsx and miniPlayerBox.tsx.
- claude-read: Did not verify queue-page URL shapes against rememberableRoute.
- claude-read: Read only .claude/rules/process.md's index, not the full process documents.
- claude-verify: I ran no tests and no browser, so the visual effect of F1 (whether the presenter's chrome is actually visible at 192x108) and of F2 (whether the fixed frame escapes the box's clipping) is inferred from the code.
- claude-verify: I did not read the diff hunks of VideoPlayer.test.tsx and mini-player-box-desktop.spec.ts. Their being changed is established from r6/test-files.txt and r6/product-files.txt.
- claude-verify: I did not check whether the addon's YouTubeEmbed reads any other phone-box signal through props.

TOTAL: 6 findings
