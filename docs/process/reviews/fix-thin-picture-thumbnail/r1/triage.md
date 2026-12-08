# Triage: r1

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
- backend/app/services/thumbnail.py — full: Read the whole file (lines 1-697), including image_scale_filter and all of its callers.

Test files:
- backend/tests/test_thumbnail.py — partial: Read lines 440-640, which cover the changed hunk and all of TestPictureThumbnailBox.

## Unspecified behavior, recorded

- claude-read: A picture whose thumbnail generation failed on ffmpeg 7.1.6 before this fix gets its thumbnail on the next scan, because the scanner regenerates any empty or missing slot.
  - F1 × I2 = 2, claude-read: It needs a very thin picture (an edge under about 1/53 of the other) imported while the broken filter was deployed. The user sees a missing thumbnail until the next scan.
  - F1 × I2 = 2, claude-verify: After the upgrade, a thin picture (a banner or a divider strip) whose thumbnail failed on ffmpeg 7.1.6 gets its thumbnail on the next scan, so the user sees a missing thumbnail appear. That is the intended recovery.
- claude-read: A very thin picture's thumbnail is not proportional: the short edge keeps its source size (for example 4000x6 becomes 320x6, not 320x0 or 320x1).
  - F1 × I1 = 1, claude-read: Only extreme aspect ratios trigger it, and the user sees a strip a few pixels thicker than the true proportion. The existing prediction already models this, so it is not new.
  - F1 × I1 = 1, claude-verify: A rare extremely thin source, such as a 4000x6 strip, gets a 320x6 thumbnail that is not proportional, and the user sees only a slightly thicker sliver than the true geometry would give.

## Findings

A: 0
B: 2
C: 0

### claude-read:CR-2 — bucket B, LOW, open

Claim: The new regression shapes (4000x6 and 6x4000) only tell the old filter from the new one when the test host's ffmpeg is 7.1.6 or later. On an older ffmpeg, reverting image_scale_filter to force_original_aspect_ratio=decrease still passes every parametrised case.
Impact: On a CI or developer machine with ffmpeg 7.1.5 or older, a revert of this fix stays green and only fails in the deployed container (7.1.6). In that container, thin pictures then silently get no thumbnail.
Evidence: backend/tests/test_thumbnail.py:498-499 and :510-526 run the real ffmpeg. docs/process/reviews/fix-thin-picture-thumbnail/decisions.md records that on 7.1.5 the old and new filters both give 320x6 and 6x320, and that only 7.1.6 rejects the old filter. test_the_filter_pads_nothing (:502-508) asserts only that 'min(320,iw)' and 'min(320,ih)' appear, and both filters contain them.
Repro: Mutation in my head: restore the old return value (min box plus force_original_aspect_ratio=decrease). With ffmpeg 7.1.5, every SHAPES case still produces the expected size, so the mutant survives. With 7.1.6, the 4000x6 and 6x4000 cases fail.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Add a version-independent assertion that the filter string does not contain 'force_original_aspect_ratio'. Or pin or record the ffmpeg version used in CI.

</details>

### claude-read:CR-1 — bucket B, INFO, open

Claim: No invariants file declares a touch-point list. Every place the diff reaches is therefore unlisted: image_scale_filter, both picture generators that call it through _run_image_ffmpeg (the JPEG path in generate_image_thumbnail and the WebP-with-alpha path in generate_webp_image_thumbnail), and, indirectly, the scanner's retry and regeneration decisions that rely on generator output matching image_thumbnail_size.
Impact: No behavioural defect. Every non-HEIC picture thumbnail, JPEG or WebP, passes through the changed filter, so the reach is wider than the one 'thin picture' case the branch name suggests. HEIC pictures, video, PDF and EPUB are not reached.
Evidence: backend/app/services/thumbnail.py:382-384 builds the new filter. backend/app/services/thumbnail.py:457 is the only caller (_run_image_ffmpeg), which generate_webp_image_thumbnail (:477) and generate_image_thumbnail (:494) use. backend/app/services/scanner.py:202 compares stored thumbnails with image_thumbnail_size, which this diff leaves unchanged. backend/app/services/scanner.py:560-570 regenerates a missing slot on each scan. CANDIDATE_SCALE_FILTER (:162) still uses force_original_aspect_ratio=decrease for video, but its box is a fixed 320x180, and video frames are not this case.
Repro: not_reproduced. I traced the callers with Grep for image_scale_filter, image_thumbnail_size and force_original_aspect_ratio.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

## Not verified

- claude-read: I did not run ffmpeg or the tests. I did not confirm from ffmpeg source that scale_eval in 7.1.6 still maps an expression result of 0 to the input edge; I took that from decisions.md.
- claude-read: I did not check which ffmpeg version CI uses.
- claude-read: I did not check whether Python's width*(min(box,h)/h) in image_thumbnail_size can differ from ffmpeg's exact half rounding for some shape. This is pre-existing and outside the diff.
- claude-read: I read only lines 440-640 of backend/tests/test_thumbnail.py, not the whole file.
- claude-verify: I did not run the tests or ffmpeg. The output sizes come from hand calculation and from decisions.md.
- claude-verify: I did not read the git diff itself. The exact text of the old filter is inferred from the docstring and from decisions.md.
- claude-verify: I did not check how WebP output with yuva420p behaves when an edge has odd dimensions, such as 6 or 320x181.

TOTAL: 2 findings
