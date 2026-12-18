# Triage: r6

## Trajectory

This run:
- none

Earlier runs:
- none

C findings so far: 0

## Verdict

Verdict: HUMAN_REVIEW_REQUIRED

Reasons:
- needs_human_record claude-read:CR-2

## Read coverage

Scope: full (ordinal 1)

Product files:
- addons/knowledge/app/services/fetcher.py — full: I read the whole file, lines 1-359.
- addons/knowledge/app/services/worker.py — full: I read both changed hunks with their context: the imports (lines 1-60) and the enclosing ClipWorker._process plus surrounding methods (lines 150-239).

Test files:
- addons/knowledge/tests/test_clip_charset.py — full: I read the whole file, lines 1-288.

## Needs a human

### needs_human_record (claude-read:CR-2)

Question: The label euc-jp maps to Python's euc_jp codec, which (unverified) has no NEC row-13 or IBM-extension characters such as ① and ㈱, so those characters become U+FFFD where a browser's EUC-JP decoder shows them.
Impact: An EUC-JP page that contains circled numbers, ㈱ and similar characters clips with scattered replacement characters. The rest of the text is readable. For Shift_JIS the change avoids the same problem by mapping to cp932.
Evidence: addons/knowledge/app/services/fetcher.py:202 maps "euc-jp" to "euc_jp". behavior.md says 'A label is read the way browsers read it' and lists `euc-jp` -> EUC-JP. The WHATWG EUC-JP decoder uses index-jis0208, which includes the NEC and IBM extensions. Test 3 (3-header-euc-jp) uses only JIS X 0208 base characters.
Recommendation: Check the behavior in the container. If it is confirmed, decode euc-jp with a superset codec (for example euc_jis_2004, after checking it against the WHATWG index) and add a test case that contains ①.
Note: The repository half holds. fetcher.py:202 maps 'euc-jp' to Python's 'euc_jp'. behavior.md:36 only says 'EUC-JP' and states the browser-reading principle at :31. Test 3 (test_clip_charset.py:104-110) encodes only base JIS X 0208 text with euc_jp, so it cannot catch a missing row-13 or IBM-extension mapping. Python's euc_jp repertoire is compiled C (_codecs_jp), and Read, Grep and Glob cannot inspect it. I believe euc_jp decodes only JIS X 0208, JIS X 0212 and half-width kana, with no NEC row 13, but I did not verify that. To settle it, run b'\xad\xa1'.decode('euc_jp') in the knowledge container. Those bytes are U+2460 ① in NEC row 13, which the WHATWG index-jis0208 includes. A UnicodeDecodeError confirms the claim, and decode(..., errors='replace') then yields U+FFFD. The aliases.py I read lists only eucjp, ujis and u_jis for euc_jp.

## Unspecified behavior, recorded

- claude-read: An EUC-JP page is decoded with Python's euc_jp codec, which probably turns NEC/IBM extension characters (①, ㈱, 髙) into U+FFFD where browsers show them.
  - F1 × I4 = 4, claude-read: Clipping a legacy EUC-JP Japanese site that uses circled numbers or company-symbol characters produces scattered replacement characters in otherwise readable text.
  - F1 × I4 = 4, claude-verify: Clipping an EUC-JP page that contains NEC/IBM-extension characters (①, ㈱, 髙) gives an otherwise readable clip in which those few characters are U+FFFD. This assumes Python's euc_jp lacks those rows, which I did not verify (see CR-2).
- claude-read: Encoding labels that WHATWG recognizes but Python does not, such as x-euc-jp, x-user-defined or cseucpkdfmtjapanese, are ignored, and decoding falls to the next rule and finally to UTF-8.
  - F1 × I5 = 5, claude-read: An old Japanese page that declares charset=x-euc-jp clips as replacement characters, as it did before the fix.
  - F1 × I5 = 5, claude-verify: A page whose only declaration is x-euc-jp (Python's euc_jp aliases are only eucjp, ujis and u_jis) or another WHATWG-only label falls to UTF-8, and the whole clip is replacement characters that the user sees on opening it.
- claude-read: Labels outside the table (for example gb2312, euc-kr, big5, iso8859-1, latin-1) decode with Python's codec of that name instead of the browser's superset encoding (GBK, windows-949, Big5-HKSCS, windows-1252).
  - F1 × I3 = 3, claude-read: Clipping a Chinese or Korean legacy page, or a latin-1 page whose label differs slightly from the table, gives occasional U+FFFD or C1 control characters where a browser shows the right glyph.
  - F1 × I3 = 3, claude-verify: A gb2312, euc-kr, big5 or latin-1-labelled page decodes with Python's strict codec instead of the browser's superset, so the occasional extended character becomes U+FFFD or a C1 control in an otherwise readable clip.
- claude-read: A <meta charset> found inside an HTML comment or a <script> within the first 1024 bytes counts as a declaration, because the regex scan does not skip comments the way the WHATWG prescan does.
  - F1 × I5 = 5, claude-read: A UTF-8 page with no header charset whose head contains a commented-out legacy <meta charset=shift_jis> is clipped as mojibake.
  - F1 × I5 = 5, claude-verify: A commented-out <meta charset> in the first 1024 bytes of a page with no header charset becomes the first candidate, and when it names a different valid encoding the clip is garbled throughout.
- claude-read: For an application/xhtml+xml page the encoding in an <?xml ... encoding=...?> declaration is not consulted.
  - F1 × I4 = 4, claude-read: A non-UTF-8 XHTML page that declares its encoding only in the XML declaration still clips as replacement characters.
  - F1 × I4 = 4, claude-verify: A non-UTF-8 application/xhtml+xml page that declares its encoding only in <?xml encoding=...?> is decoded as UTF-8 and the clip is garbled. Such pages are very rare because XHTML is almost always UTF-8.
- claude-read: A charset label naming a non-text Python codec (hex, base64, rot13) raises LookupError out of decode_body and fails the clip permanently.
  - F0 × I5 = 0, claude-read: Only a page that declares a nonsense charset triggers this, which is outside the threat model; the user would see a failed clip with an 'extract:' reason.
  - F0 × I3 = 0, claude-verify: Only a page that declares a non-text codec name such as hex, base64 or rot13 as its charset triggers this, which does not happen in ordinary use. The clip then fails permanently with an 'extract: ... is not a text encoding' error, and pasting the HTML is the way around it.
- claude-verify: The meta-only UTF-16 -> UTF-8 rule (fetcher.py:258) checks only the spellings utf-16, utf-16le and utf-16be. A meta that declares a Python alias such as utf16, u16, utf-32 or utf32 (aliases.py:522-535) decodes an ASCII-compatible page as UTF-16 or UTF-32, where browsers ignore those labels.
  - F0 × I6 = 0, claude-verify: Only a page with a malformed meta charset such as 'utf16' triggers this, which practically never happens, and the clip is then garbled throughout.
  - single-scored
- claude-verify: iso-2022-jp maps to Python's iso2022_jp (fetcher.py:203). It probably rejects half-width katakana escapes and NEC row-13 characters, which the WHATWG ISO-2022-JP decoder accepts.
  - F0 × I3 = 0, claude-verify: ISO-2022-JP web pages are almost non-existent today. When one carries those characters, they show as U+FFFD in an otherwise readable clip.
  - single-scored

## Findings

A: 0
B: 3
C: 0

### claude-read:CR-1 — bucket B, LOW, open

Claim: An unquoted http-equiv content value such as content=text/html;charset=Shift_JIS loses its charset, because the attribute-value regex stops at the first '='.
Impact: A page that declares its encoding only through an unquoted <meta http-equiv=Content-Type content=text/html;charset=Shift_JIS> is decoded as UTF-8, so the clip body and file name come out as U+FFFD replacement characters. That is the failure this change exists to fix. behavior.md rule 3 says the value may be in double quotes, single quotes or none.
Evidence: addons/knowledge/app/services/fetcher.py:233-234: the unquoted alternative is ([^\s"'=<>`]+), so for `content=text/html;charset=Shift_JIS` it captures only `text/html;charset`. The remaining `=Shift_JIS>` does not match the name=value pattern. At fetcher.py:243-247 the content regex then finds no `charset\s*=`, no candidate is appended, and fetcher.py:273 falls back to UTF-8. The browser prescan reads an unquoted value up to whitespace or '>', '=' included. Test 9a covers unquoted <meta charset=...> only, and test 9b covers a single-quoted content value; no test covers an unquoted content value.
Repro: not_reproduced (no command execution). Trace by hand: decode_body(b'<html><head><meta http-equiv=Content-Type content=text/html;charset=Shift_JIS></head><body>' + '日本語'.encode('shift_jis') + b'</body></html>', 'text/html'). The attrs dict becomes {'http-equiv': 'Content-Type', 'content': 'text/html;charset'}, there are no candidates, and the result is a UTF-8 decode with U+FFFD.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> For the unquoted alternative in the attribute regex, allow '=' (for example [^\s"'<>`]+), or read the content attribute up to whitespace or '>' the way the WHATWG prescan does. Add a test case for an unquoted content value.

</details>

### claude-read:CR-2 — bucket B, LOW, open

Claim: The label euc-jp maps to Python's euc_jp codec, which (unverified) has no NEC row-13 or IBM-extension characters such as ① and ㈱, so those characters become U+FFFD where a browser's EUC-JP decoder shows them.
Impact: An EUC-JP page that contains circled numbers, ㈱ and similar characters clips with scattered replacement characters. The rest of the text is readable. For Shift_JIS the change avoids the same problem by mapping to cp932.
Evidence: addons/knowledge/app/services/fetcher.py:202 maps "euc-jp" to "euc_jp". behavior.md says 'A label is read the way browsers read it' and lists `euc-jp` -> EUC-JP. The WHATWG EUC-JP decoder uses index-jis0208, which includes the NEC and IBM extensions. Test 3 (3-header-euc-jp) uses only JIS X 0208 base characters.
Repro: not_reproduced: I could not run Python to confirm that '①'.encode('euc_jp') / b'\xad\xa1'.decode('euc_jp') fails.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Check the behavior in the container. If it is confirmed, decode euc-jp with a superset codec (for example euc_jis_2004, after checking it against the WHATWG index) and add a test case that contains ①.

</details>

### claude-read:CR-3 — bucket B, INFO, open

Claim: A charset label that names a Python non-text codec (for example hex, base64 or rot13) passes codecs.lookup, but bytes.decode then raises LookupError rather than UnicodeError, so the exception escapes decode_body.
Impact: The clip fails permanently with 'extract: ...' instead of falling through to the next rule. behavior.md says 'Decoding never fails the clip'. Only a page that declares such a label can reach this, which is outside the threat model.
Evidence: addons/knowledge/app/services/fetcher.py:263-271: codecs.lookup(label) succeeds for 'hex' and 'base64', and body.decode(codec, errors='replace') raises LookupError ('is not a text encoding'). Only UnicodeError is caught. worker.py:199-205 wraps the call in `except Exception` and calls _fail(permanent=True).
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Catch LookupError as well as UnicodeError around body.decode, or require codecs.lookup(label)._is_text_encoding.

</details>

## Not verified

- claude-read: I did not run the tests or any Python, so codec behavior is inferred and not confirmed: Python euc_jp's lack of NEC row 13, Python's ignorance of x-euc-jp, and LookupError from bytes.decode('hex').
- claude-read: I did not check whether lxml/trafilatura re-sniff a <meta charset> inside an already-decoded str. The R-5 in-app run and the e2e test suggest they do not on the generic path.
- claude-read: I did not read .claude/rules/*.md, docs/process/testing-and-comments.md or the rest of docs/process/review.md in full.
- claude-read: I did not check that the submodule pin 6260aec is reachable on the addon's remote.
- claude-verify: I did not run the tests or any Python code; the tools allowed no execution.
- claude-verify: I did not diff against origin/develop; I read the files at the worktree HEAD, assumed to be 25f55558b.
- claude-verify: I did not confirm at runtime that Python's euc_jp codec lacks NEC row 13 and the IBM extensions (CR-2); scored index 0 assumes it does.
- claude-verify: I did not confirm at runtime that bytes.decode raises LookupError for a non-text codec. I read only the stdlib registration (_is_text_encoding=False), not the C path.
- claude-verify: I did not check how extract_article handles the decoded string, for example whether it re-detects the encoding.

TOTAL: 3 findings
