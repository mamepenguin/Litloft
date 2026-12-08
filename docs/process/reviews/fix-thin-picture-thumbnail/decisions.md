# Decisions

decision:
ran_in_app: yes
at: 084a76d119d4edb2f95a8cada275261b59e27b49
by: agent
evidence: Isolated stack (scripts/dev/r5_stack.py clone --with-drives), backend rebuilt with --pull --no-cache; `ffmpeg -version` in the backend container: "ffmpeg version 7.1.6-0+deb13u1" (dpkg: ffmpeg, libavfilter10 7:7.1.6-0+deb13u1). Uploaded three JPEGs to drive テスト画像, folder r5-thin-thumb, through POST /api/drives/{drive}/upload/init, /chunk and /complete: 4000x6 (id lnsEBCvYFwy3), 6x4000 (nm8E8GCQu9BW), 1920x1080 (9fdOlbojw7xY). GET /api/files/{id}/thumbnail returned 200 image/jpeg for all three: 320x6, 6x320, 320x180. In the browser, the folder listing (/drive/テスト画像/r5-thin-thumb, Grid view) showed all three thumbnails loaded (naturalWidth x naturalHeight 320x180, 6x320, 320x6). Screenshot: /private/tmp/claude-502/s/924659900222/scratchpad/r5img/folder-listing.jpg. Old and new filter run side by side with the container ffmpeg: on 7.1.5 both give 320x6, 6x320, 320x180; on 7.1.6 the old filter fails with "Rescaled dimensions 320x0 are invalid" (0x320 for the tall one) and the new one gives 320x6, 6x320, 320x180.
pending: none
