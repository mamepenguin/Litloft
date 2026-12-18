# Triage: r7

## Trajectory

This run:
- claude-read: The record has one fix round with product changes, d77495d66; the other two commits only add documents. r6 is the first review and lists no earlier runs, so there is no earlier round to compare against and no repeated patching pattern can be shown yet. In this round: CR-1 removed a regex exclusion ('=' from the unquoted value class), which takes logic away rather than adding a branch. CR-2 swapped one table value (euc_jp to euc_jis_2004) and added no branch. CR-3 added a new skip branch (the _is_text_encoding check -> continue) and also widened the existing except to LookupError, so there are two guards for one condition. The label-resolution loop now has four ways to skip a label (empty, unknown to codecs, non-text, decode raises). The EUC-JP swap fixes row 13 but may move the IBM-extension range from U+FFFD to wrong characters, so a later round may come back to the same table entry.

Earlier runs:
- none

C findings so far: 0

## Verdict

Verdict: PASS

Reasons:
- none

## Read coverage

Scope: full (ordinal 2)

Product files:
- addons/knowledge/app/services/fetcher.py — full: I read the whole file, lines 1-361.
- addons/knowledge/app/services/worker.py — full: I read lines 1-260: the import hunk and the whole of ClipWorker._process, which encloses the changed extract call, with the methods around it.

Test files:
- addons/knowledge/tests/test_clip_charset.py — full: I read the whole file, lines 1-318.

## Unspecified behavior, recorded

- claude-read: EUC-JP bytes in JIS rows 89-92 (lead 0xF9-0xFC), which browsers decode as NEC-selected IBM extension kanji, are decoded by euc_jis_2004 as JIS X 0213 level-3 kanji.
  - F1 × I5 = 5, claude-read: Clipping a CP51932-style EUC-JP page that uses a character such as 髙 shows a different, plausible kanji in its place, where the previous code showed U+FFFD.
  - F1 × I5 = 5, claude-verify: An EUC-JP page that uses an NEC-selected IBM extension kanji such as 髙 or 﨑 (lead byte 0xF9-0xFC) produces a clip with a different, valid kanji in its place and no replacement character. EUC-JP pages are rare today and these kanji are rarer still within them.
- claude-read: Encoding labels that WHATWG recognizes but Python does not, such as x-euc-jp or cseucpkdfmtjapanese, are ignored, and decoding falls through to the next rule and finally to UTF-8.
  - F1 × I5 = 5, claude-read: An old Japanese page that declares charset=x-euc-jp clips as replacement characters, as it did before the fix.
  - F1 × I5 = 5, claude-verify: A page that declares only x-euc-jp or cseucpkdfmtjapanese falls through to UTF-8 (fetcher.py:263-266), so the user sees a clip full of replacement characters. These labels are seldom seen in the wild.
- claude-read: Labels outside the table (for example gb2312, euc-kr, big5, latin-1) decode with Python's codec of that name instead of the browser's superset encoding (GBK, windows-949, Big5-HKSCS, windows-1252).
  - F1 × I3 = 3, claude-read: On a Chinese or Korean legacy page, or a page labelled latin-1, an occasional extended character becomes U+FFFD or a C1 control character in otherwise readable text.
  - F1 × I3 = 3, claude-verify: A Chinese or Korean page labelled gb2312, euc-kr or big5, or a Western page labelled iso8859-1, l1 or similar, decodes with Python's narrower codec. GBK-only characters become U+FFFD, and windows-1252 punctuation in 0x80-0x9F becomes C1 controls. This is rare for a Japanese-web user and the damage is local.
- claude-read: A <meta charset> inside an HTML comment or a <script> within the first 1024 bytes counts as a declaration, because the regex scan does not skip comments the way the WHATWG prescan does.
  - F1 × I5 = 5, claude-read: A UTF-8 page with no header charset whose head has a commented-out legacy <meta charset=shift_jis> clips as mojibake throughout.
  - F1 × I5 = 5, claude-verify: The regex scan at fetcher.py:230 also finds a <meta charset> left inside an HTML comment or script in the first 1024 bytes. The page decodes wrongly only when that stale declaration disagrees with the real encoding, which seldom happens.
- claude-read: For an application/xhtml+xml page, the encoding in an <?xml ... encoding=...?> declaration is not consulted.
  - F1 × I4 = 4, claude-read: A non-UTF-8 XHTML page that declares its encoding only in its XML declaration clips as replacement characters.
  - F1 × I5 = 5, claude-verify: fetcher.py:35 accepts application/xhtml+xml, but no code reads an <?xml encoding=...?> declaration. A non-UTF-8 XHTML page with no header charset and no meta would therefore come out garbled. Such pages are almost nonexistent today.
- claude-read: The meta-only UTF-16-to-UTF-8 rule checks only the spellings utf-16, utf-16le and utf-16be, so a meta that declares a Python alias such as utf16 or utf-32 decodes an ASCII-compatible page as UTF-16 or UTF-32.
  - F0 × I6 = 0, claude-read: Only a malformed meta label such as 'utf16' triggers this, and the clip is then garbled throughout.
  - F0 × I5 = 0, claude-verify: fetcher.py:258 rewrites only the three spellings utf-16, utf-16le and utf-16be. A real ASCII-compatible page that declares utf16 or utf-32 in a meta tag is not an ordinary condition, so the garbled UTF-16/32 decode practically never happens.
- claude-read: Shift_JIS-family labels decode with cp932, which maps 0x8160 to U+FF5E and 0x817C to U+FF0D where browsers give U+301C WAVE DASH and U+2212 MINUS SIGN.
  - F3 × I2 = 6, claude-read: On Shift_JIS pages, wave dashes and minus signs in a clip are the full-width forms. The difference is visible only in text search or comparison against browser-copied text.
  - F0 × I1 = 0, claude-verify: The premise is wrong. The WHATWG-derived shiftjis.json table (iconv-lite@0.7.3 tables/shiftjis.json:4, row "8140") gives U+FF5E at 0x8160 and U+FF0D at 0x817C, the same as cp932, so the user sees no divergence from browsers on the Shift_JIS path.
- claude-verify: On the EUC-JP path, euc_jis_2004 decodes 0xA1C1, 0xA1DD and 0xA1C2 as U+301C, U+2212 and U+2016. Browsers, per the WHATWG-derived eucjp.json:4 row "a1a1", give U+FF5E, U+FF0D and U+2225. The Python side is recalled, not executed.
  - F1 × I2 = 2, claude-verify: An EUC-JP page with 〜, － or ∥ gets a look-alike code point in the clip, so a search for the browser's character may miss it. The text stays readable.
  - single-scored

## Findings

A: 0
B: 2
C: 0

### claude-read:CR-1 — bucket B, LOW, open

Claim: Mapping the euc-jp label to Python's euc_jis_2004 decodes EUC-JP lead bytes 0xF9-0xFC (JIS rows 89-92) as JIS X 0213 level-3 kanji. A browser's EUC-JP decoder (WHATWG index-jis0208) reads that range as the NEC-selected IBM extension kanji, so the user gets different but valid characters where the old euc_jp mapping gave a visible U+FFFD.
Impact: An EUC-JP page written by a Windows-side tool (CP51932/eucJP-ms style) that uses NEC-selected IBM extension kanji, for example 髙 in the common surname 髙橋, may clip with a different, plausible-looking kanji in that position. Nothing marks it as wrong, so the user is unlikely to notice. Before this round the same byte became U+FFFD, which is visible. The r6 CR-2 finding named both NEC row 13 and the IBM extensions; this fix demonstrates only row 13.
Evidence: addons/knowledge/app/services/fetcher.py:202 maps "euc-jp" to "euc_jis_2004". JIS X 0213 plane 1 fills rows 85-94 with level-3 kanji, while the WHATWG EUC-JP decoder looks up (lead-0xA1)*94+(trail-0xA1) in index-jis0208, whose rows 89-92 hold the NEC-selected IBM extensions (the cp932 0xED40-0xEEFC block). Example: 髙 is cp932 0xEEE0, which is JIS row 92 cell 66, or EUC bytes 0xFC 0xE2. A browser decodes those bytes to U+9AD9; euc_jis_2004 decodes them to whatever JIS X 0213 assigns at 1-92-66. In the test, addons/knowledge/tests/test_clip_charset.py:231-239 (case 15) encodes its text with euc_jis_2004 itself and decodes it with the same codec. That round trip cannot show agreement with a browser, and it uses ①㈱Ⅰ but not 髙, unlike case 2.
Repro: not_reproduced (no command execution). Probes for the knowledge container: (1) b'\xfc\xe2'.decode('euc_jis_2004') compared with a browser's new TextDecoder('euc-jp').decode(new Uint8Array([0xfc,0xe2])), which should give 髙 U+9AD9; (2) b'\xad\xa1'.decode('euc_jis_2004') == '①', to confirm row 13 at the NEC byte positions rather than by round trip; (3) the NEC row-13 duplicates of row-2 symbols (≒≡∫√⊥∠∵∩∪ at 0xADF0-0xADFC), to check whether JIS X 0213 leaves them unassigned; (4) a JIS X 0212 character encoded with euc_jp (3-byte 0x8F sequence), to check that euc_jis_2004 still decodes it identically and does not read it as JIS X 0213 plane 2.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Run probe (1) in the container. If it confirms the mismatch, either decode EUC-JP with a WHATWG-conformant table, or post-check rows 89-92 against cp932's NEC-selected block by re-encoding the JIS row/cell as Shift_JIS and decoding with cp932. Then add a test case built from the literal browser bytes (b'\xad\xa1', b'\xfc\xe2') rather than from euc_jis_2004.encode.

</details>

### claude-read:CR-2 — bucket B, INFO, open

Claim: The non-text-codec fix adds two guards for the same condition, the _is_text_encoding check at fetcher.py:267 and LookupError in the except at fetcher.py:272, so the one test for it (case 16) kills neither guard's removal on its own.
Impact: There is no user-visible defect today. Either guard alone keeps the clip from failing. A future edit that removes one guard because the other covers it passes the suite, and so does one that removes the other. The behavior then depends on whichever guard is left, and nothing pins it. fetcher.py:267 also reads CodecInfo._is_text_encoding, a private CPython attribute.
Evidence: fetcher.py:263-273: when codecs.lookup('hex') succeeds, line 267 skips the label because it is not a text encoding. If line 267 were deleted, body.decode('hex') would raise LookupError, which line 272 now catches, and the loop would continue in the same way. Test 16 (test_clip_charset.py:240-249, header charset=hex with a meta shift_jis) therefore passes under either single deletion.
Repro: not_reproduced. Mutant A: delete lines 267-268; test 16 is predicted to pass through the except at 272. Mutant B: change line 272 back to `except UnicodeError:`; test 16 is predicted to pass because line 267 skips first. Only deleting both makes test 16 fail.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Keep one guard: either the except (LookupError, UnicodeError), which uses no private attribute, or the _is_text_encoding check. Or keep both and accept that the test pins only their union.

</details>

## Not verified

- claude-read: I did not run any Python or tests. The codec claims in CR-1 are inferred from the structure of JIS X 0213 and the WHATWG index and were not executed: what b'\xfc\xe2' and b'\xad\xa1' decode to under euc_jis_2004, whether the NEC row-13 duplicate symbols (0xADF0-0xADFC) are assigned in JIS X 0213, and whether euc_jis_2004 decodes euc_jp-encoded JIS X 0212 3-byte sequences identically.
- claude-read: I did not confirm that the test suite passes at e2430619e, or check the predicted survival of the single-guard mutants in CR-2.
- claude-read: I did not read docs/process/review.md, testing-and-comments.md or the other .claude/rules files beyond process.md.
- claude-read: I did not check that submodule commit e2430619e is reachable on the addon's remote.
- claude-read: I could not compare against earlier fix rounds before r6, because the record contains none.
- claude-verify: Did not execute bytes([0xFC,0xE2]).decode('euc_jis_2004') or any other codec call; the Python-side results are inferred from the JIS X 0213 structure and memory of CPython's codec.
- claude-verify: Did not run git diff against origin/develop, so the claim that the previous mapping was euc_jp is not confirmed from history.
- claude-verify: Did not verify whether CPython's euc_jis_2004 decodes JIS X 0212 three-byte (0x8F) sequences.
- claude-verify: Did not run the test suite or build mutants for CR-2; the survival of both single deletions is from reading the code.
- claude-verify: Assumed the iconv-lite eucjp.json and shiftjis.json tables faithfully reflect the WHATWG indexes.

TOTAL: 2 findings
