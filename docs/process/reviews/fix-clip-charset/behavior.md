# Correct behavior: a clipped web page is read in the encoding it declares

No spec covered this. It is the unspecified-behavior entry for a bug fix
(`docs/process/spec-and-design.md`). In tests, cite it as
`UNSPEC fix-clip-charset`.

## Where

The Knowledge addon's web clip from a URL: `POST /api/addons/knowledge/clips` queues a
job, the worker fetches the page (`fetch_html`) and turns its bytes into text before
extraction. The pasted-HTML clip (`POST /clips/pasted`) receives text from the browser
and is not changed.

## Behavior

The fetched page's bytes are turned into text in the first encoding these rules find, in
this order:

1. A byte order mark at the start of the body: UTF-8 (`EF BB BF`), UTF-16LE (`FF FE`),
   UTF-16BE (`FE FF`). The mark itself is not part of the text.
2. The `charset` parameter of the response's `Content-Type` header, e.g.
   `text/html; charset=EUC-JP`.
3. A declaration within the first 1024 bytes of the body, in either form:
   - `<meta charset="X">`
   - `<meta http-equiv="Content-Type" content="text/html; charset=X">`

   Tag, attribute names and values match without regard to case, and the value may be in
   double quotes, single quotes or none.
4. Otherwise UTF-8.

A label is read the way browsers read it:

| Label (any case) | Decoded as |
|---|---|
| `shift_jis`, `shift-jis`, `sjis`, `x-sjis`, `ms_kanji`, `windows-31j`, `csshiftjis` | Windows-31J (cp932), so `①`, `㈱`, `髙` survive |
| `euc-jp` | EUC-JP with the JIS X 0213 additions (euc_jis_2004), so NEC row 13 characters such as `①`, `㈱`, `Ⅰ` survive |
| `iso-2022-jp` | ISO-2022-JP |
| `iso-8859-1`, `latin1`, `us-ascii`, `ascii` | windows-1252 |
| `utf-8`, `utf8` | UTF-8 |
| a `<meta>` declaring `utf-16`, `utf-16le` or `utf-16be` with no byte order mark | UTF-8 |
| any other label Python's codecs know as a text encoding | that codec |
| a label naming a codec that is not a text encoding (`hex`, `base64`, `rot13`) | ignored: the next rule applies |
| a label that is not an encoding | ignored: the next rule applies |

A byte that is not valid in the chosen encoding becomes U+FFFD. Decoding never fails the
clip; the job goes on to extraction as today.

## User-visible result

Clipping a page that declares Shift_JIS only in a `<meta>` tag and sends
`Content-Type: text/html` with no charset (ITmedia business articles such as
`https://www.itmedia.co.jp/business/articles/2612/18/news041.html`, @IT, MONOist) gives a
clip whose body and file name are readable Japanese. Today both are replacement characters.

A UTF-8 page, declared or not, clips exactly as it does today.
