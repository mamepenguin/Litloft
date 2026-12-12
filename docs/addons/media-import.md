# media_import addon

The `media_import` addon turns a video URL into a small `.loft` file in your library. The video itself is not downloaded: a `.loft` plays through the provider's embedded player, or for X through Litloft's own player. The addon can also follow YouTube channels and playlists and import their new videos.

It runs inside the backend, is scoped to a drive, and appears in the sidebar as **YouTube & Feeds**, under **Sources**.

## What it provides

- **Import from URL** turns a video URL into a `.loft` file in the folder you choose.
- yt-dlp fetches the title, channel, description, publication date, duration, thumbnail and chapters.
- When the video has captions, one `.vtt` file in the video's language is saved next to the `.loft`. For a language with a region, such as `en-US`, captions listed under the base language (`en`) count too. A live stream's chat replay is not captions.
- With the [intelligence addon](intelligence.md), a video without captions can be transcribed with speech-to-text.
- YouTube and Vimeo play in embedded players inside Litloft, and a video posted on X plays in Litloft's player. Other sites show a link card.
- You can subscribe to a YouTube channel or playlist, and its new videos are imported on a schedule.

## Installation

media_import is built into the backend image whenever `addons/media_import/` is checked out. Rebuild after checking it out:

```bash
docker compose up -d --build
```

The image build installs yt-dlp from the addon's `requirements.txt`, and Node.js for yt-dlp's JavaScript challenges. To stop the addon loading, leave the submodule uninitialised; see [Enabling and disabling addons](overview.md#enabling-and-disabling-addons).

## Per-drive policy

In `drives.json`, or in **Addon policy** at `/admin/settings`:

```json
{
  "name": "YouTube",
  "addons": {
    "media_import": { "url_import": true }
  }
}
```

| Feature | Default | Effect when `false` |
|---|---|---|
| `url_import` | `true` | Hides **Import from URL** in the **Add** menu for this drive. The **YouTube & Feeds** page and the API still import. |

## Importing a video

There are two ways in:

- **Add** menu: on Home or in a Library folder, open **Add** and choose **Import from URL**. The dialog starts at the current folder (the drive root on Home) and imports one video. If the import fails, the URL and folder stay filled in so you can try again. A channel, playlist or feed URL is not imported here; the dialog offers **Open Media Import**, which opens the **YouTube & Feeds** page.
- **YouTube & Feeds** page: open **Manage** and paste the URL into **Add a source**. For a single video you can also choose **Speech-to-text**: **Use captions**, **If no captions**, or **Always**. The choice is remembered.

A single video shared from the iOS app's share menu is imported the same way, and it also arrives in the drive's inbox as **共有** / **Shared**. Imports from the dialog, the **YouTube & Feeds** page and subscriptions do not arrive in the inbox.

If the URL has no video yt-dlp can read (a site it does not support, a page without a video, or an X post without a video), or the video is private, removed or region-locked, the import is refused with that reason and no file is created. `POST /api/addons/media_import/link` then answers 422 with `detail` `unsupported_url` or `unavailable`, or 500 with `failed` for any other error. The request body is `{ "url", "drive", "folder_path", "stt_mode" }`; an optional `arrival` object (`{ "source", "i18n_key" }`, the same shape as on `POST /api/drives/{drive}/files`) also records an inbox row for the new `.loft` in the same transaction.

The `.loft` file is created at once, named after the video title. If a file with that name exists, a number is added, for example `Title (1).loft`. The metadata, thumbnail and captions are then fetched in the background, so they appear a moment later.

Caption downloads that failed for a temporary reason, such as rate limiting, are tried again when the backend starts.

## The `.loft` file

A `.loft` file is JSON and holds only the provider and the URL:

```json
{
  "provider": "youtube",
  "url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
}
```

The fetched metadata is stored in Litloft's database, not in the file. The captions are a separate file with the same name and a `.vtt` extension, in the same folder.

The provider is `youtube`, `vimeo` or `soundcloud` when the URL matches one of those sites, `x` for the URL of a post on X (`x.com` or `twitter.com`, `/<name>/status/<number>`, optionally followed by `/video/<n>`), and `generic` otherwise. A `.loft` made before X was supported keeps `generic`; import the post again to play it.

## Watching

| Provider | Player |
|---|---|
| YouTube | Embedded YouTube player. **Player** switches between the **Litloft** and **YouTube** controls. |
| Vimeo | Embedded Vimeo player. A Vimeo URL with no video number, such as a profile or showcase page, shows the link card. |
| X | Litloft's player, streamed through the backend. Your position is saved and the video appears under **Continue**. |
| SoundCloud and others | A link card that opens the original page. |

When the YouTube player cannot load, a YouTube video also shows the link card.

Your position in a YouTube video is saved like a local video's, so it appears under **Continue** on Home. The Vimeo player does not report its position.

A post that X shows only to a signed-in account (sensitive media, a protected account) cannot be imported: Litloft does not sign in to X. A post with several videos plays its first video and has no duration or thumbnail; import `…/status/<number>/video/<n>` to play another one. When an X video cannot be played, the page says so and links to the post.

The X stream is `GET /api/addons/media_import/files/{file_id}/stream`. It answers for a file on a drive you can open, whatever the drive's `media_import` policy, and resolves the video with yt-dlp when you play it.

If the owner has disabled embedding, the page says **Embedded playback is disabled for this video** and offers **Watch on YouTube**.

In the [iOS app](../user-guide/ios-app.md), the YouTube player's settings have **Open in the iOS player**, which plays the video in iOS's own full-screen player; a swipe up on the picture in full screen does the same. From there the video can continue in picture-in-picture when you leave the app. A browser does not show this button.

## Where the details are

The addon adds a panel at the top of the file's **Info** tab, under the title, with:

- the channel name, publication date and the start of the description. The channel name is a link to that channel's videos;
- the caption status, for example **This video has no captions**. When a download failed, click the status to try again.

Two actions for a `.loft` are in the file's menus:

- **Refresh metadata**, in the `...` menu, fetches the metadata and captions again.
- **Generate captions with speech-to-text**, in the **AI** menu, downloads the audio for the intelligence addon to transcribe. The AI menu is part of the intelligence addon.

Both show their result as a notification.

## A channel's videos

Clicking the channel name in the **Info** tab opens `/drive/{drive}/addons/media_import?provider=<provider>&channel=<channel>`: every `.loft` in the same drive whose channel and provider match exactly, newest publication first. A video with no publication date sorts by the date it was imported. The header has a link back to **YouTube & Feeds**, and each card shows the publication date under the title. Videos load as you scroll.

Right-click a card, or press and hold it on a touch screen, for the same menu as the file list: open in a new tab, download, add to a collection, copy, cut, copy ID, rename, move and move to trash. After a rename, move or move to trash, the list reloads.

The list comes from `GET /api/addons/media_import/channel-videos?provider=&channel=` with the `X-Lit-Drive` header. It answers `{"items": [{"file_id", "published_at"}]}` with every match, in that order. A missing header is `400`, a locked or unknown drive `404`, and a missing or blank `provider` or `channel` `422`.

## Search and Ask

Core search finds a `.loft` by its filename, which is the video title. With the [intelligence addon](intelligence.md), the captions and speech-to-text transcripts are indexed too, so semantic search and Ask can find a video by what is said in it.

## YouTube & Feeds

The page is at `/drive/{drive}/addons/media_import`. It has the **Add a source** form, your subscriptions, and **Recent activity**. In the form, a single video URL becomes a `.loft`, and a YouTube channel or playlist URL becomes a subscription.

You watch subscription videos in the drive's [Video](../user-guide/video.md) app. Its **Discover** face shows two shelves between Recommended and New:

- **よく見るソース** / **Regular sources**: subscriptions set to **Regular source**, at most the two newest videos from each.
- **購読の新着** / **New from subscriptions**: subscriptions set to **購読の新着に表示** / **Show in New from subscriptions**, newest first.

Each card shows the channel and the publish date under the title. A shelf shows up to 12 videos, and its **See all** opens the whole lane in the Video app, under the same type and Smart Collection as Discover, with more videos loading as you scroll. A video that two subscriptions share appears once.

Each subscription has a **Show in the video app** setting, chosen when you add it and changeable in its details:

- **Library only**: videos are imported and searchable, including by Ask, but are not shown on Discover.
- **Show in New from subscriptions**
- **Regular source**

## Subscriptions

Paste a YouTube channel or playlist URL into **Add a source** and choose **Subscribe**. Under **Advanced** you can set how many existing videos to import first (**Backfill (initial import count)**).

Litloft checks each subscription for new videos about once an hour. The interval is the subscription's **Cooldown (min)**, 60 by default. New videos are saved as `.loft` files in the subscription's destination folder.

A subscription's details show its schedule, destination and imported items, with:

- **Pause** / **Resume**, and **Sync now** to check immediately;
- **Fetch more** to import older videos;
- **Retry** and **Ignore** for failed items;
- **Resolve…** for an item whose filename is already taken;
- **Delete subscription**, which stops tracking new videos. Files already imported stay.

Every item shows its title and a link to the video, including items that were not imported. Members-only, age-restricted, private and removed videos are listed under **Unavailable** and are not tried again unless you choose **Retry**. Live streams and premieres that have not started, and videos that failed for another reason, are listed under **Retrying** and are tried again on the next syncs. An item appears under **Needs attention**, and marks the subscription, only after it fails three times in a row for a reason Litloft cannot classify. When YouTube rate-limits a sync, the sync stops and the remaining items wait under **Retrying** for the next one; an open subscription panel says so.

A video that an in-process addon converted from a `.loft` into the media file it points at stays listed under its title, keeps its subscription entry, and is no longer refreshed.

## Limits

- The addon never saves the video file. Only the speech-to-text audio is downloaded, temporarily, for transcription. With the [intelligence addon](intelligence.md), the video itself is also downloaded once, without sound, to read the text shown on screen, and deleted right after.
- yt-dlp reads public web pages, and the provider may throttle many imports made in a short time. Throttled caption downloads are retried later.
- Encrypted (DRM) streams are not supported.
- Some videos cannot be embedded outside the provider's site.

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| Import fails for a URL that used to work | yt-dlp is out of date. Rebuild the backend image without the layer cache (`docker compose build --no-cache backend`, then `docker compose up -d backend`). |
| No captions | The video has none, or they could not be downloaded. The caption status under the player says which. |
| **Embedded playback is disabled for this video** | The owner does not allow embedding. Use **Watch on YouTube**. |
| **Refresh metadata** changes nothing | The fetch failed. Check `docker compose logs backend`. |
| A subscription shows **Backoff active** | Listing the channel's videos is failing. Check `docker compose logs backend`; if the provider is down, wait. |

## See also

- [yt-dlp](https://github.com/yt-dlp/yt-dlp) for supported sites.
- [Addon overview](overview.md) for per-drive policy.
