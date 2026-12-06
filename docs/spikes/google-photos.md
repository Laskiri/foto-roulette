# Spike: Google Photos import (#60)

Epic #58, task #60. Sources checked **2026-12-05 and 2026-12-06**.

## Recommendation: no-go for #61

Do not build a Google Photos integration. Keep the native file picker (#30) as the only photo source.

1. **The photo bytes probably cannot be read in the browser.** Picker media URLs require an `Authorization` header, and in our test Google's image host rejected the browser's CORS preflight for that header (see [CORS](#can-the-bytes-reach-sanitizeimagefile-cors)). If this holds for real picker URLs, the only fix is to proxy unsanitized photos and a Google token through our server, which breaks the privacy promise. The test did not use a real picker URL, so this is strong evidence and not proof.
2. **Every guest who uses it must sign in to Google** and grant our app access. That cuts against "no login for guests".
3. **Public launch needs Google's sensitive-scope verification**: our own domain, home page, privacy policy, demo video and review.
4. **The flow is long and fragile on a phone**: consent popup, then a second tab or the Google Photos app, then a manual return to a live game.
5. **The native picker already covers much of the need**, especially on Android, with no code, no login and no verification. The gap is mainly iPhone users whose photos exist only in Google Photos.

Reasons 2–5 stand even if reason 1 turns out to be wrong.

## What changed in the Google Photos APIs

- Since 31 March 2025 the Library API scopes `photoslibrary.readonly`, `photoslibrary.sharing` and `photoslibrary` are removed. The Library API now only reads content that our own app created, so it is useless for us. ([Updates][updates])
- The replacement for reading a user's existing photos is the **Photos Picker API**: the user selects items inside Google Photos and the app gets only those. ([Get started][start])
- The [API policy][policy] requires the Picker API for limited, time-bound access such as social use cases.

## Picker API facts

| Topic            | Finding                                                                                                                                                                                                                                                                                 |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Scope            | `https://www.googleapis.com/auth/photospicker.mediaitems.readonly` ([scopes][scopes])                                                                                                                                                                                                   |
| Client-side only | OAuth and the API calls: yes. The [GIS token model][token] gives a short-lived access token in the browser with only a client ID, no secret and no refresh token. `photospicker.googleapis.com` answers CORS preflights for `authorization` (tested). Downloading the bytes: see below. |
| Session flow     | `sessions.create` → open `pickerUri` → poll `sessions.get` at `pollingConfig.pollInterval` until `mediaItemsSet` or `timeoutIn` → `mediaItems.list` → fetch bytes → `sessions.delete` ([sessions][sessions])                                                                            |
| `pickerUri`      | Cannot be shown in an iframe. The browser must be signed in to the same Google account. Appending `/autoclose` closes the tab after picking. ([reference][sessref], [picking experience][picking])                                                                                      |
| Selection limit  | `pickingConfig.maxItemCount`, default and maximum 2000. We would send `100`. ([reference][sessref])                                                                                                                                                                                     |
| Paging           | `mediaItems.list` returns 50 per page by default, at most 100. ([list][list])                                                                                                                                                                                                           |
| Media type       | Items can be photos or videos. `pickingConfig` only has a count limit, so videos must be filtered out client-side.                                                                                                                                                                      |
| Fetching         | `mediaFile.baseUrl` plus a size, e.g. `=w1280-h1280`, with `Authorization: Bearer …`. `=d` returns the file with EXIF except location. ([media items][media])                                                                                                                           |
| Expiry           | `baseUrl` lasts 60 minutes, less if access is revoked. The session has its own `expireTime`.                                                                                                                                                                                            |
| Search UX        | The picker shows recent photos first. Albums and favourites are not shown directly; the user has to search. ([picking experience][picking])                                                                                                                                             |
| Quotas           | 100,000 API requests and 1,000,000 media requests per minute per project. Not a constraint for us. ([quotas][quotas])                                                                                                                                                                   |
| Errors           | `FAILED_PRECONDITION` if the account has no active Google Photos; `RESOURCE_EXHAUSTED` after too many sessions per user. ([sessions.create][create])                                                                                                                                    |

## Can the bytes reach `sanitizeImageFile()`? (CORS)

To sanitize on the device, JavaScript must read the image bytes: `fetch(baseUrl)` → `Blob` → `File` → `sanitizeImageFile()`. An `<img>` tag cannot send the required header, and a `no-cors` fetch cannot be read.

Test on 2026-12-06 with headless Chromium from an `http://localhost` page, against a public image on the same host that serves media (`https://lh3.googleusercontent.com/a/default-user=s64`, `s65` for the second request):

| Request                                                                     | Result                                                                                                                  |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Plain `fetch` of the image                                                  | OK, 200, bytes readable                                                                                                 |
| `fetch` with an `Authorization` header                                      | **Blocked**: `Request header field authorization is not allowed by Access-Control-Allow-Headers in preflight response.` |
| `fetch` to `photospicker.googleapis.com` with `Authorization` (dummy token) | Readable response (401), so CORS is fine on the API host                                                                |

`curl` preflights show the same: the image host sends `Access-Control-Allow-Origin: *` but no `Access-Control-Allow-Headers`.

**Limit of this test:** it did not use a real picker `baseUrl` (that needs a Cloud project and a signed-in account). Preflights to made-up picker-style paths returned 400, which also fails a preflight but says nothing about real ones. Google's docs do not state that `baseUrl` supports browser CORS. An older [issue tracker report][cors-issue] (Library API, seen only through a search summary) describes browser fetches of `baseUrl` being blocked.

If the owner ever wants to reopen this, test this first (about half a day): create a test-mode Cloud project, pick one photo, and fetch its `baseUrl` with the header from a browser page.

## Flow (if it were built)

```text
Phone browser (our page)                Google                              Our server
------------------------                ------                              ----------
[Vælg fra Google Fotos]
  -> privacy disclosure, accept
  -> GIS requestAccessToken() --popup-> account chooser / sign-in / consent
  <- access token (memory only) <------
  -> POST /v1/sessions (maxItemCount=100)
  <- id, pickerUri, pollingConfig
[Åbn Google Fotos]  (new user tap)
  -> open pickerUri + /autoclose -----> user searches, selects, taps Done
     (our tab is in the background)     tab closes, or user switches back
  -> poll GET /v1/sessions/{id} until mediaItemsSet
  -> GET /v1/mediaItems (paged)
  -> random draw (16 of the picked)
  -> GET baseUrl=w1280-h1280 + Bearer   *** blocked by CORS in our test ***
  -> Blob -> sanitizeImageFile() ----------------------------------------> sanitized JPEG, RAM only
  -> DELETE session; revoke token; forget token                            deleted after game
```

The token and the original bytes never reach our server in this design. A proxy workaround would send both through it.

## Phone UX

These steps are derived from the documentation; nothing was run with a real account.

| Step                                                                     | Taps              |
| ------------------------------------------------------------------------ | ----------------- |
| Our button, then the required [in-app disclosure][policy]                | 2                 |
| Google popup: choose account, consent                                    | 2–3               |
| Unverified-app or tester warning (before verification only)              | 1–2 more          |
| Open the picker (separate tap so the browser does not block the new tab) | 1                 |
| Select photos, then Done                                                 | one per photo + 1 |
| Return to the game if the tab did not close itself                       | 0–1               |

That is roughly 6–10 taps plus selection, against about 2 plus selection for the native picker. A guest who is not signed in to Google in that browser also has to type email, password and often a second factor.

- **Popup or redirect:** the token model [only supports a popup/dialog][token]. The picker opens in a new tab or window. If we ever send `Cross-Origin-Opener-Policy`, it must allow popups.
- **Returning:** `/autoclose` is meant for web flows that open a new tab. The docs also say the link opens the Google Photos app; whether iOS Safari or Android Chrome hands off to the app, and how the player then gets back, is **not verified**. Our page must rely on polling, not on the tab closing.
- **Background tab:** mobile browsers can suspend our tab while the player is in the picker, so polling and the game's WebSocket must survive and reconnect.
- **In-app browsers:** Google [forbids OAuth in embedded webviews][oauth-policy] and [does not support sign-in there][browsers]. Guests who open the join link inside a chat app's built-in browser would get an error.

## OAuth verification, consent screen and cost

- **Scope class:** treat it as **sensitive**, not restricted. We found no Google page that states this for the picker scope; third-party projects report it, and the Cloud Console shows the class when the scope is added. Confirm there.
- **Testing mode:** at most 100 listed test users, a tester warning, and authorizations expire after 7 days. ([audience][audience])
- **In production but unverified:** unverified-app warning and a cap of 100 new users over the project's whole lifetime. ([unverified apps][unverified], [audience][audience])
- **Verification** ([sensitive scope verification][sensitive], [requirements][reqs]):
  - Home page on a domain we own, verified in Google Search Console, describing the app and linking the privacy policy.
  - Privacy policy on the same domain, saying how Google user data is accessed, used, stored and shared, including a [Limited Use][policy] statement. Help text on managing and deleting data.
  - Scope justification and an unlisted YouTube video showing the whole consent flow in English and the feature.
  - Buttons that follow the [Google Photos UX and branding rules][ux]; show the connected account and a way to disconnect.
- **Time:** brand verification typically 2–3 business days when reviewed manually; sensitive-scope verification up to 10 days according to Google, and the [unverified apps][unverified] page warns it can take much longer.
- **Cost:** we found no fee for sensitive-scope verification. The paid annual security assessment applies to [restricted scopes only][reqs]. Real costs are the domain and the owner's time.
- **Policy fit:** approved uses include sharing images, and the integration must add to Google Photos rather than recreate it. A party game seems to fit, but Google's reviewer decides.

### Owner setup that would be needed

1. Google Cloud project; enable the Photos Picker API (not the similarly named "Google Picker API").
2. Google Auth Platform: external audience, app name, support and developer contact email.
3. OAuth client of type _Web application_ with our HTTPS origins ([configure][configure]).
4. Add the picker scope under Data Access.
5. Buy or use a domain, verify it in Search Console, publish home page and privacy policy.
6. Add test users; later record the video and submit for verification.

## The alternative: do nothing

`<input type="file" multiple accept="image/*">`, as planned in #30. **No physical device was tested**; this is from vendor docs and browser source code.

### Android (Chrome)

- Chrome's [file dialog code][chromium] uses a photo picker when all accepted types are images or video and no `capture` is requested; on Android 13+ it prefers the Android system media picker. Our input qualifies.
- The Android photo picker [merges backed-up cloud photos and albums with local ones][android-blog], with Google Photos as the supporting app.
- Conditions: the blog says Android 12+; Google's [help page][photos-help] says Android 13+. Photos must be backed up, and Google Photos must be allowed as the cloud media app (Google Photos settings → Apps & devices → Google Photos access → photo picker, or system Settings → Apps → Cloud media settings).
- Cloud-only photos have to download when picked, so processing progress should tolerate slow files.
- Other browsers and older Android versions may show a different chooser.

### iOS (Safari)

- WebKit's [upload panel][webkit] offers **Photo Library**, **Take Photo** and **Choose File** for an image-only input.
- Photo Library is Apple's [PHPicker][phpicker], which shows the device's photo library only. Google Photos is **not** a source there.
- Photos that were taken on the iPhone and are still in Apple Photos are available even if also backed up to Google. Photos that exist only in Google Photos must first be saved to the device from the Google Photos app.
- **Choose File** opens the Files picker. We found nothing showing that Google Photos appears there; assume it does not.

### Five-minute device check (owner)

1. Android phone with Google Photos backup: open any web page with such an input, and look for a photo that exists only in the cloud.
2. iPhone: repeat, and check both Photo Library and Choose File → Browse for Google Photos.

### Optional cheap improvement

A short Danish hint under the pick button, e.g. _"Mangler dine Google Fotos-billeder på iPhone? Gem dem først på telefonen fra Google Fotos-appen."_ This fits in #30 and needs no Google setup.

## Risks if the decision is overridden

| Risk                                         | Effect                                                                                |
| -------------------------------------------- | ------------------------------------------------------------------------------------- |
| Browser cannot fetch `baseUrl`               | Feature is impossible without a server proxy that sees tokens and unsanitized photos  |
| Verification rejected or slow                | Warning screen and 100-user cap; feature not usable publicly                          |
| Guest not signed in, or in an in-app browser | Flow fails or takes minutes while others wait                                         |
| Tab suspended or app hand-off                | Player drops out of the room or the pick is lost                                      |
| Token handling bug                           | A guest's Google token leaks; must stay in memory, never logged or sent to our server |
| Google changes the API again                 | Rework, as with the 2025 scope removal                                                |
| Policy obligations                           | Ongoing privacy policy, disclosures and contact upkeep for a P2 feature               |

## Effort estimate for #61

Not recommended. For comparison, if the CORS test on a real `baseUrl` passed:

| Work                                                                                          | Estimate                                        |
| --------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Sign-in, disclosure, session and polling, paging, download into the #30 pipeline, Danish copy | 2–3 developer days                              |
| Mocked mobile E2E and real-device testing on iOS and Android                                  | 1–2 developer days                              |
| Owner setup: domain, home page, privacy policy, video, submission                             | 1–2 days                                        |
| Google review                                                                                 | up to about 2 weeks of waiting, possibly longer |

If CORS fails, a proxy adds a few more days and requires changing the privacy promise. We would not do that.

**Suggested follow-up:** close #61 and #59 / #58 as not planned, or leave them parked until the device check shows a real gap.

[updates]: https://developers.google.com/photos/support/updates
[start]: https://developers.google.com/photos/picker/guides/get-started-picker
[scopes]: https://developers.google.com/photos/overview/authorization
[configure]: https://developers.google.com/photos/overview/configure-your-app
[sessions]: https://developers.google.com/photos/picker/guides/sessions
[sessref]: https://developers.google.com/photos/picker/reference/rest/v1/sessions
[create]: https://developers.google.com/photos/picker/reference/rest/v1/sessions/create
[list]: https://developers.google.com/photos/picker/reference/rest/v1/mediaItems/list
[media]: https://developers.google.com/photos/picker/guides/media-items
[picking]: https://developers.google.com/photos/picker/guides/picking-experience
[quotas]: https://developers.google.com/photos/overview/api-limits-quotas
[policy]: https://developers.google.com/photos/support/api-policy
[ux]: https://developers.google.com/photos/support/ux-guidelines
[token]: https://developers.google.com/identity/oauth2/web/guides/use-token-model
[oauth-policy]: https://developers.google.com/identity/protocols/oauth2/policies
[browsers]: https://developers.google.com/identity/gsi/web/guides/supported-browsers
[sensitive]: https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification
[unverified]: https://support.google.com/cloud/answer/7454865
[audience]: https://support.google.com/cloud/answer/15549945
[reqs]: https://support.google.com/cloud/answer/13464321
[cors-issue]: https://issuetracker.google.com/issues/118662029
[chromium]: https://github.com/chromium/chromium/blob/main/ui/android/java/src/org/chromium/ui/base/SelectFileDialog.java
[webkit]: https://github.com/WebKit/WebKit/blob/main/Source/WebKit/UIProcess/ios/forms/WKFileUploadPanel.mm
[phpicker]: https://developer.apple.com/documentation/photosui/phpickerviewcontroller
[android-blog]: https://android-developers.googleblog.com/2024/02/cloud-photos-now-available-in-android-photo-picker.html
[photos-help]: https://support.google.com/photos/answer/14442861?co=GENIE.Platform%3DAndroid
