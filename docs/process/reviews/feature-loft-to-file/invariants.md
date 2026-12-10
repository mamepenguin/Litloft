spec: docs/specs/replace-file-content.md

## Revisions

I9. (r4) After a successful renaming replace the old path holds no file unless deleting the old file failed (then one ERROR line names the file id and that leftover's drive-relative path, and the call still returns the replaced row), the final path holds the bytes of `source`, and the drive has exactly one row for the file (at the final path). No sidecar is moved, renamed, copied or deleted by any call; when the stem is unchanged, `Title.vtt` beside `Title.loft` is served for `Title.mp4`.
I24. (r4) `sidecar_errors` is accepted for compatibility and always left empty: the call carries no sidecar.
I25. (r4) A call is refused with `sidecar_owner_change` and changes nothing when (a) the stem changes and any sidecar file of the folder is owned, before the call, by the old stem (this row or another row sharing it), or (b) the row owns a sidecar and the new type does not serve subtitles, or (c) the new name and type would make this row the owner of a sidecar file another row or no row owned before. After any successful call every sidecar file of the folder is owned by exactly the rows that owned it before, this row counted under its new name. The decision never depends on directory listing order.
I36. (r4) `sidecar_owner_change` is raised exactly in the cases of I25 (r4), before any file is written; `ReplaceNameTaken` is raised only for a held final name or an active row at the final path.
(Approved by the owner on 2026-11-29 after review r4: four rounds found edge cases of carrying sidecars across a stem change, which the only caller never does (it keeps the stem); the replace now carries nothing and refuses a stem change that involves a sidecar.)
