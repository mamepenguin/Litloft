spec: docs/specs/loft-media-any-provider.md

## Revisions

I4. (r5) `pick_format` returns the tallest video-only format (ties: `avc1`, then mp4) when one exists; otherwise the tallest muxed format by the same ranking; otherwise the tallest `https` format whose video codec is unknown (`vcodec` null) and whose height is an integer in 1..720; otherwise `None`; it never returns a format that is not `https`, has `vcodec` `"none"`, has no URL, or a height that is not an integer in 1..720. (Approved by the owner on 2026-11-28 after R-5 found that a provider's lookup lists its progressive https mp4 formats with unknown codecs, so the approved rule closed every reference of that provider; "an unknown video codec" is no longer a case of "no usable video format".)
