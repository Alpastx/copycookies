# Copy Cookies

Firefox toolbar button. Click it on an http or https tab and the clipboard receives that site's cookies, one `name=value` line per cookie.

HttpOnly cookies are included. Nothing is sent off this machine. A tab that is not http(s), and a site with no cookies, leave the clipboard as it was. The badge shows the number copied, `0`, or `!`.

## Tests

```bash
npm test
```

## Load in Firefox

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…**.
3. Choose `manifest.json` in this folder.
4. Pin **Copy Cookies** if the toolbar button is hidden.

Temporary add-ons unload when Firefox quits. To use it in a private window, open the extension's details and allow it to run in private windows.

## Check by hand

1. Copy some unrelated text, then open a site that has cookies and click the button.
2. Paste into a text editor. Expect one `name=value` line per cookie, and a badge with that count.
3. Click the button on `about:blank`. The badge shows `!` and a paste still shows the previous clipboard text.
4. Click the button on an http(s) page that has set no cookies. The badge shows `0` and the clipboard stays unchanged.