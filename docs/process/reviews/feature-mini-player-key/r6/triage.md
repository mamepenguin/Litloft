# Triage: r6

## Trajectory

This run:
- none

Earlier runs:
- none

C findings so far: 0

## Verdict

Verdict: PASS

Reasons:
- none

## Read coverage

Product files:
- frontend/e2e-components/fixture-origin.spec.ts — partial: Read the changed hunk (lines 23-29) in the diff only.
- frontend/e2e-components/fixtures/miniPlayerBox.tsx — partial: Read lines 1-60 and both changed hunks (the ja import, LOCALE and Shell) from the diff.
- frontend/e2e-components/mini-player-box-keys-desktop.spec.ts — partial: Read lines 1-115, including the changed SPEC-CORE-198 I6 sheet test and its sheetText helper.
- frontend/e2e-components/mini-player-box.measure.ts — partial: Read the changed hunk and its enclosing openMiniBox function from the diff only.
- frontend/e2e-components/mini-player-key-desktop.spec.ts — full: New file; read the whole file in the diff.
- frontend/e2e-components/mini-player-key-phone.spec.ts — full: New file; read the whole file in the diff.
- frontend/e2e-components/mini-player-key.measure.ts — full: New file; read the whole file in the diff.
- frontend/e2e-components/projects.ts — partial: Read the DESKTOP_ONLY hunk in the diff only.
- frontend/e2e-components/spec-viewport.spec.ts — partial: Read the two list hunks in the diff only.
- frontend/src/components/player/layer/PlayerLayer.tsx — full: Read lines 40-89 and 150-349 (imports, isFullscreenNow, surfaceBlocksMiniPlayerKey, the i binding) and 520-864 (render, the PlayerShortcutsScope placement, the provider); every changed hunk and its enclosing function.
- frontend/src/components/player/layer/PlayerLayerContext.ts — full: Read lines 150-609: the whole store class, including miniPlayerAction, minimize, getRestoreHref, createApi and canMinimize.
- frontend/src/messages-core/en.json — partial: Read the changed shortcuts hunk in the diff only.
- frontend/src/messages-core/ja.json — partial: Read the changed shortcuts hunk in the diff only.

Test files:
- frontend/src/components/player/layer/__tests__/MiniPlayerKey.test.tsx — full: New file; read the whole file in the diff.

## Unspecified behavior, recorded

- claude-read: On Windows/Linux, Meta(Win/Super)+I is normalized to a bare 'i' and minimizes or restores; the spec only names Shift and macOS Ctrl as ignored.
  - F0 × I2 = 0, claude-read: Only a user pressing Super+I with the page focused would see the box toggle; the OS usually takes that chord first.
  - F1 × I3 = 3, claude-verify: shortcuts.ts:108-109 treats only Ctrl (non-mac) and Alt as blocking modifiers. On Linux a Super+I chord that reaches the page minimizes or restores the box (Windows usually takes Win+I itself), which is a rare and mildly surprising navigation.
- claude-read: After `i` starts a minimize whose push never unmounts the file page (a navigation that is cancelled or does not commit), minimizingSince stays set until the slot unregisters, so `i` (and the swipe) do nothing and the Mini player section disappears from the sheet on the next publish until the page is left.
  - F0 × I3 = 0, claude-read: It needs a push that never commits, which the stub router and normal use do not produce; the user would see `i` stop working on that page until they navigate.
  - F0 × I4 = 0, claude-verify: This needs a router push that never commits or unmount the file page, which client-side navigation does not do in normal use. If it did happen, i and the swipe would stay inert until the page was left.
- claude-read: Menus or popovers that are open outside the header and not aria-modal (for example a file row's context menu on the listing) do not block `i`, so `i` restores the box and navigates away while such a menu is open.
  - F2 × I2 = 4, claude-read: Pressing `i` with a non-header menu open on a page while the box is shown navigates to the file page; the menu goes with the old page.
  - F2 × I3 = 6, claude-verify: With a non-modal menu such as a listing row's context menu open while the box is detached, pressing i restores the file page and navigates away from the menu. The user can easily go back.
- claude-read: The Mini player section is pushed with priority 0 and a new id on each action change, so its position in the shortcut sheet relative to other sections moves (it lands last-pushed) whenever the session flips between attached and detached.
  - F5 × I1 = 5, claude-read: Opening the sheet before and after boxing shows the Mini player section in a different place among the sections.
  - F3 × I1 = 3, claude-verify: When the session flips between attached and detached, the Mini player section moves to a different spot in the shortcut sheet, a purely visual reordering.
- claude-read: Any change to the session's controller (arrival or loss, in any state) now publishes the layer store and re-renders the frame and the shortcut stack.
  - F8 × I1 = 8, claude-read: Every video load or source change triggers one extra layer render; nothing visible to the user.
  - F8 × I1 = 8, claude-verify: Each time a player's controller arrives or goes away, the layer store publishes and causes an extra re-render. The user sees nothing beyond a negligible cost.

## Findings

A: 0
B: 5
C: 0

### claude-read:TC-1 — bucket B, LOW, open

Claim: No automated test exercises `i` on a YouTube `.loft` session. I1 and I2 require native video and YouTube `.loft` alike, but every e2e case uses the native <video> fixture and every unit case uses the default kind 'video'.
Impact: A regression specific to `.loft` (for example the provider iframe not following into the box after the key, or the kind check in canMinimize/miniPlayerAction excluding 'loft') would pass CI and only be caught by the manual R-5 run.
Evidence: MiniPlayerKey.test.tsx declares `kind?: "video" | "loft" | "audio"` in tree(), but no case passes kind: 'loft'. mini-player-key-desktop.spec.ts and mini-player-key-phone.spec.ts only open VIDEO / OTHER_VIDEO / AUDIO / LATE_VIDEO / PENDING.
Repro: Mutation: in PlayerLayerContext.miniPlayerAction, return null when session.kind === 'loft'. I expect no test in this diff to fail. canMinimize is shared with the swipe, whose own tests may still cover it; not verified.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Add a unit case with kind: 'loft' asserting the minimize row and the navigate call, or an e2e case on a YouTube .loft stub.

</details>

### claude-read:TP-2 — bucket B, LOW, open

Claim: The diff changes an existing SPEC-CORE-198 I6 test in frontend/e2e-components/mini-player-box-keys-desktop.spec.ts, replacing a strict sheet-equality assertion with one that first removes the new Mini player text. The touch-point list does not name this file.
Impact: There is no runtime effect. The earlier spec's guard that the boxed sheet equals the no-session sheet is now weaker: it passes as long as the boxed sheet minus exactly 'Mini player Return the mini player I' equals the old text. A reader of the touch points would not know an earlier spec's test was edited.
Evidence: frontend/e2e-components/mini-player-box-keys-desktop.spec.ts:101-107. Before the change it was `expect(await sheetText(page)).toBe(withoutSession)`. Now it is `boxed.replace(miniPlayer, "")…toBe(withoutSession)` plus `toContain(miniPlayer)`. The touch points name only 'new desktop and phone cases'.
Repro: not_reproduced (read of the diff)
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Name mini-player-box-keys-desktop.spec.ts (SPEC-CORE-198 I6 sheet test) in the touch points as an adjusted existing test.

</details>

### claude-read:TP-1 — bucket B, INFO, open

Claim: The diff edits frontend/e2e-components/fixture-origin.spec.ts, a cross-suite guard that the touch-point list does not name.
Impact: None for a user. It is a planning gap: the guard's allow-list of specs that cross documents now includes mini-player-key-desktop.spec.ts, and the touch points only name projects.ts and spec-viewport.spec.ts as registries.
Evidence: frontend/e2e-components/fixture-origin.spec.ts:26 adds "mini-player-key-desktop.spec.ts" to the expected crossing list. The touch points list fixtures/miniPlayerBox.tsx, projects.ts and spec-viewport.spec.ts only.
Repro: not_reproduced (read of the diff against the Touch points section)
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Add fixture-origin.spec.ts to the list of e2e registries in the touch points.

</details>

### claude-read:TP-3 — bucket B, INFO, open

Claim: The diff changes the shared helper frontend/e2e-components/mini-player-box.measure.ts and adds a `locale` query switch to the shared mini-player fixture, both used by every earlier mini-player spec. The touch points do not list the helper.
Impact: None for a user. Every SPEC-CORE-198/200 e2e spec goes through openMiniBox, so a defect in the new locale plumbing would reach them. Today it defaults to en and is only set when `locale` is passed.
Evidence: mini-player-box.measure.ts:35,40,55 add `locale` to OpenOptions and set `params.set("locale", locale)`. fixtures/miniPlayerBox.tsx:214-218 picks ja messages when `?locale=ja`.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> List mini-player-box.measure.ts among the e2e touch points.

</details>

### claude-read:TP-4 — bucket B, INFO, open

Claim: Inside a listed file, the change makes the session API's onMediaController publish a store version on every controller report for the current session in any state (attached, pending or detached). Before, it published nothing. The touch-point note scopes the file to 'the i binding, through minimize and getRestoreHref'.
Impact: Every arrival or loss of a controller now re-renders PlayerLayerFrame and its subscribers. This is needed for the sheet row to appear when a late controller arrives. Players call onMediaController from effects keyed on stable deps, so I found no render loop, but the effect reaches every session, not only the key.
Evidence: frontend/src/components/player/layer/PlayerLayerContext.ts:399-408: `if (currentSession() !== session) return; … this.publish();`. Call sites: VideoPlayer.tsx:167-176, LoftPlayer.tsx:56-62, AudioPlayer.tsx:63-66, ShellVideoPlayer.tsx:200-203. All are effect-scoped.
Repro: not_reproduced. Mutation: removing the publish should fail MiniPlayerKey.test.tsx 'an attached boxable player lists the section with the minimize row only', because nothing else re-renders the frame after the Controller effect.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

## Not verified

- claude-read: I did not run any test; whether the unit and e2e suites are green is unverified.
- claude-read: Whether the addon Vimeo .loft player emits a MediaController (which would make canMinimize/miniPlayerAction treat Vimeo as boxable) was not checked; the addon code is outside the frontend src I read.
- claude-read: rememberableRoute in AppShell.tsx (what counts as 'not a player page' for the destination) was not read; it is pre-existing SPEC-CORE-200 logic.
- claude-read: ShortcutCheatSheet rendering (section ordering, key-cap formatting) was not read.
- claude-read: Swipe tests that might already cover canMinimize for kind 'loft' were not checked.
- claude-verify: The base (origin/develop) form of mini-player-box-keys-desktop.spec.ts and the other files, because git history is not readable with my tools.
- claude-verify: Runtime behavior in a browser: no tests or R-5 were run.
- claude-verify: Whether Win+I actually reaches the page on Windows browsers.

TOTAL: 5 findings
