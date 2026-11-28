# Copy Cookies

Firefox toolbar button that copies the active tab's cookies to the clipboard as `name=value` lines. Cookie values stay on this machine.

## Behavior

Clicking the toolbar button reads cookies for the active tab and writes them to the clipboard. There is no popup and no second click.

The lookup includes HttpOnly cookies, because it uses the extension cookies API. A page script reading `document.cookie` is out of scope.

Only `http:` and `https:` tabs are copied. For any other address, including `about:blank`, the clipboard is left untouched and the button badge shows `!`.

When the page has zero matching cookies, the clipboard is left untouched and the badge shows `0`.

When cookies are copied, the badge shows how many lines were written. Counts above 999 display as `999`. The badge clears after 1500ms.

A second click before the badge clears replaces the previous badge and its timer.

## Clipboard format

One cookie per line:

```
session=abc
theme=dark
```

Rules:

- The line is `name=value` with no added quotes and no trailing newline after the last line.
- An equals sign inside a value stays as-is.
- A carriage return or line feed inside a name or value is replaced with a single space, so each cookie remains one line.
- Two cookies with the same name and different paths both appear, in the order they survive merging.

## Cookie lookup

Use the tab the user is looking at: `tabs.query({ active: true, currentWindow: true })`.

Build the cookies query from `tab.url`. When `tab.cookieStoreId` is present, pass it as `storeId` so container tabs and private windows use the jar for that tab.

Call `cookies.getAll` twice:

1. Without `partitionKey`, which returns unpartitioned cookies for that URL.
2. With `partitionKey: { topLevelSite }` set to `new URL(tab.url).origin`.

If the partitioned call throws, keep the unpartitioned result.

Merge the two lists. The identity of a cookie is `name`, `domain`, `path`, and `storeId`. The first occurrence wins, so the unpartitioned list comes first.

## Feedback colors

- Copied: badge background `#2f6f4e`
- Empty: badge background `#5c5c5c`
- Unsupported URL, clipboard failure, or any other error: badge background `#8c2f2f` and badge text `!`

## Permissions and privacy

Manifest V3, Firefox desktop, background scripts. No service worker.

```json
"permissions": ["cookies", "tabs", "clipboardWrite"],
"host_permissions": ["<all_urls>"]
```

`<all_urls>` is required so the cookies API can read whichever site is in the active tab. Firefox will show that access when the extension is installed.

```json
"browser_specific_settings": {
  "gecko": {
    "id": "copy-cookies@alpastx.local",
    "strict_min_version": "128.0",
    "data_collection_permissions": {
      "required": ["none"]
    }
  }
}
```

The extension makes no network requests. It does not store cookies, and it does not read the clipboard.

## Files

- `manifest.json` declares the button, permissions, and Firefox id.
- `lib/cookies.js` formats lines, merges cookie lists, and performs the lookup through injected `getAll` and `writeText` functions.
- `background.js` handles the button click, calls into `lib/cookies.js`, and draws the badge.
- `icons/icon.svg` is the toolbar icon.
- `test/cookies.test.js` and `test/manifest.test.js` run under `node --test`.
- `README.md` explains how to load the temporary add-on and check it by hand.

## Out of scope

- Cookies for every site in the browser.
- A popup, options page, or cookie editor.
- Chrome, Safari, and Firefox for Android.
- Publishing to addons.mozilla.org.

## Testing

Unit tests cover formatting, merging, unsupported URLs, an empty result that does not write the clipboard, a partitioned lookup that throws, `storeId` being forwarded, and badge text. A manifest test checks the Firefox settings and that the extension scripts contain no `fetch`, `XMLHttpRequest`, `WebSocket`, clipboard reads, or `browser.storage`.

The Firefox check is manual: load the temporary add-on, copy cookies on an `https` page, and confirm `about:blank` and a cookieless page do not change the clipboard.
