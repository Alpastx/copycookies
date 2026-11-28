# Copy Cookies Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Firefox toolbar button that copies the active tab's cookies to the clipboard as `name=value` lines.

**Architecture:** `lib/cookies.js` holds the pure lookup and formatting, with `getAll` and `writeText` injected so Node can test them. `background.js` is the only file that touches `browser` and `navigator.clipboard`. The toolbar button has no popup, so `browser.action.onClicked` runs the copy.

**Tech Stack:** Firefox Manifest V3 background scripts, Node's built-in test runner. No dependencies.

**Spec:** `docs/superpowers/specs/2026-11-28-copy-cookies-design.md`

## Global Constraints

- Firefox desktop, Manifest V3, `background.scripts`. No service worker.
- Extension id: `copy-cookies@alpastx.local`
- `strict_min_version`: `128.0`
- `data_collection_permissions.required`: `["none"]`
- Permissions: `cookies`, `tabs`, `clipboardWrite`. Host permission: `<all_urls>`.
- No default popup.
- Clipboard format is `name=value`, one cookie per line, no trailing newline after the last line.
- A carriage return or line feed inside a name or value is replaced with a single space.
- An equals sign inside a value stays as-is.
- Copy cookies for the active tab's `http:` or `https:` URL only, including HttpOnly cookies.
- Pass `tab.cookieStoreId` as `storeId` when it is present.
- Query unpartitioned cookies and cookies partitioned to `new URL(tab.url).origin`, then dedupe by `name`, `domain`, `path`, and `storeId`. The unpartitioned list comes first and the first occurrence wins.
- Do not write the clipboard when the URL is not `http:` or `https:`, or when there are zero cookies.
- Badge text is the count capped at `999`, or `0`, or `!`. Colors: copied `#2f6f4e`, empty `#5c5c5c`, error `#8c2f2f`. Clear the badge after 1500ms.
- The extension makes no network requests.

---

### Task 1: Cookie formatting and lookup

**Files:**
- Create: `package.json`
- Create: `lib/cookies.js`
- Test: `test/cookies.test.js`

**Interfaces:**
- Consumes: nothing
- Produces:
  - `formatCookieLines(cookies: {name: string, value: string}[]): string`
  - `mergeCookies(groups: {name: string, value: string, domain?: string, path?: string, storeId?: string}[][]):` same cookie objects, deduped
  - `isHttpUrl(url: unknown): boolean`
  - `topLevelSite(url: string): string`
  - `copySiteCookies(tab: {url?: string, cookieStoreId?: string} | null | undefined, deps: {getAll: (details: object) => Promise<Cookie[]>, writeText: (text: string) => Promise<void>}): Promise<{status: "copied" | "empty" | "unsupported" | "clipboard-failed", count?: number, text?: string}>`
  - `badgeForResult(result: {status: string, count?: number}): {text: string, color: string}`
  - `BADGE_COLORS` with `copied`, `empty`, and `error`

- [ ] **Step 1: Add the test script and the failing tests**

Create `package.json`:

```json
{
  "name": "copy-cookies",
  "private": true,
  "scripts": {
    "test": "node --test"
  }
}
```

Create `test/cookies.test.js`:

```javascript
const test = require("node:test");
const assert = require("node:assert/strict");
const {
  BADGE_COLORS,
  badgeForResult,
  copySiteCookies,
  formatCookieLines,
  isHttpUrl,
  mergeCookies,
  topLevelSite,
} = require("../lib/cookies.js");

test("formats cookies as name=value lines without a trailing newline", () => {
  const text = formatCookieLines([
    { name: "session", value: "abc" },
    { name: "theme", value: "dark" },
  ]);
  assert.equal(text, "session=abc\ntheme=dark");
});

test("keeps equals signs inside values", () => {
  assert.equal(
    formatCookieLines([{ name: "token", value: "a=b=c" }]),
    "token=a=b=c",
  );
});

test("replaces newlines in names and values with a space", () => {
  assert.equal(
    formatCookieLines([{ name: "na\nme", value: "li\r\nne" }]),
    "na me=li ne",
  );
});

test("format of an empty list is an empty string", () => {
  assert.equal(formatCookieLines([]), "");
});

test("merges lists and keeps the first cookie for each identity", () => {
  const merged = mergeCookies([
    [{ name: "a", value: "1", domain: ".ex.test", path: "/", storeId: "firefox-default" }],
    [
      { name: "a", value: "2", domain: ".ex.test", path: "/", storeId: "firefox-default" },
      { name: "a", value: "3", domain: ".ex.test", path: "/app", storeId: "firefox-default" },
    ],
  ]);
  assert.deepEqual(
    merged.map((cookie) => cookie.value),
    ["1", "3"],
  );
});

test("accepts only http and https urls", () => {
  assert.equal(isHttpUrl("https://example.com/path"), true);
  assert.equal(isHttpUrl("http://example.com"), true);
  assert.equal(isHttpUrl("about:blank"), false);
  assert.equal(isHttpUrl("moz-extension://abc/page.html"), false);
  assert.equal(isHttpUrl(""), false);
  assert.equal(isHttpUrl(undefined), false);
});

test("topLevelSite is the origin", () => {
  assert.equal(
    topLevelSite("https://example.com:444/a?b=1"),
    "https://example.com:444",
  );
});

test("copies merged cookies for an https tab and forwards the cookie store", async () => {
  const calls = [];
  const result = await copySiteCookies(
    { url: "https://example.com/dashboard", cookieStoreId: "firefox-container-1" },
    {
      async getAll(details) {
        calls.push(details);
        if (details.partitionKey) {
          return [
            {
              name: "session",
              value: "from-partition",
              domain: "example.com",
              path: "/",
              storeId: "firefox-container-1",
            },
            {
              name: "extra",
              value: "1",
              domain: "example.com",
              path: "/",
              storeId: "firefox-container-1",
            },
          ];
        }
        return [
          {
            name: "session",
            value: "from-jar",
            domain: "example.com",
            path: "/",
            storeId: "firefox-container-1",
          },
        ];
      },
      async writeText() {},
    },
  );

  assert.deepEqual(calls, [
    {
      url: "https://example.com/dashboard",
      storeId: "firefox-container-1",
    },
    {
      url: "https://example.com/dashboard",
      storeId: "firefox-container-1",
      partitionKey: { topLevelSite: "https://example.com" },
    },
  ]);
  assert.equal(result.status, "copied");
  assert.equal(result.count, 2);
  assert.equal(result.text, "session=from-jar\nextra=1");
});

test("does not write the clipboard for a non-http tab", async () => {
  let wrote = false;
  const result = await copySiteCookies(
    { url: "about:blank" },
    {
      async getAll() {
        throw new Error("getAll should not run");
      },
      async writeText() {
        wrote = true;
      },
    },
  );
  assert.equal(result.status, "unsupported");
  assert.equal(wrote, false);
});

test("does not write the clipboard when the site has no cookies", async () => {
  let wrote = false;
  const result = await copySiteCookies(
    { url: "https://example.com/" },
    {
      async getAll() {
        return [];
      },
      async writeText() {
        wrote = true;
      },
    },
  );
  assert.equal(result.status, "empty");
  assert.equal(wrote, false);
});

test("keeps unpartitioned cookies when the partitioned lookup throws", async () => {
  const result = await copySiteCookies(
    { url: "https://example.com/" },
    {
      async getAll(details) {
        if (details.partitionKey) throw new Error("partition unsupported");
        return [{ name: "ok", value: "yes", domain: "example.com", path: "/", storeId: "firefox-default" }];
      },
      async writeText() {},
    },
  );
  assert.equal(result.status, "copied");
  assert.equal(result.text, "ok=yes");
});

test("reports clipboard failure without throwing", async () => {
  const result = await copySiteCookies(
    { url: "https://example.com/" },
    {
      async getAll() {
        return [{ name: "ok", value: "yes", domain: "example.com", path: "/", storeId: "firefox-default" }];
      },
      async writeText() {
        throw new Error("clipboard blocked");
      },
    },
  );
  assert.equal(result.status, "clipboard-failed");
  assert.equal(result.count, 1);
});

test("maps results to badge text and color", () => {
  assert.deepEqual(badgeForResult({ status: "copied", count: 2 }), {
    text: "2",
    color: BADGE_COLORS.copied,
  });
  assert.deepEqual(badgeForResult({ status: "copied", count: 2400 }), {
    text: "999",
    color: BADGE_COLORS.copied,
  });
  assert.deepEqual(badgeForResult({ status: "empty" }), {
    text: "0",
    color: BADGE_COLORS.empty,
  });
  assert.deepEqual(badgeForResult({ status: "unsupported" }), {
    text: "!",
    color: BADGE_COLORS.error,
  });
  assert.deepEqual(badgeForResult({ status: "clipboard-failed" }), {
    text: "!",
    color: BADGE_COLORS.error,
  });
  assert.equal(BADGE_COLORS.copied, "#2f6f4e");
  assert.equal(BADGE_COLORS.empty, "#5c5c5c");
  assert.equal(BADGE_COLORS.error, "#8c2f2f");
});
```

- [ ] **Step 2: Run the tests and confirm they fail**

Run: `node --test test/cookies.test.js`

Expected: FAIL because `../lib/cookies.js` cannot be found.

- [ ] **Step 3: Implement the cookie module**

Create `lib/cookies.js`:

```javascript
const BADGE_COLORS = {
  copied: "#2f6f4e",
  empty: "#5c5c5c",
  error: "#8c2f2f",
};

function flattenLine(text) {
  return String(text).replace(/[\r\n]+/g, " ");
}

function formatCookieLines(cookies) {
  return cookies
    .map((cookie) => `${flattenLine(cookie.name)}=${flattenLine(cookie.value)}`)
    .join("\n");
}

function mergeCookies(groups) {
  const seen = new Set();
  const merged = [];
  for (const group of groups) {
    for (const cookie of group) {
      const key = [cookie.name, cookie.domain, cookie.path, cookie.storeId].join("\0");
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(cookie);
    }
  }
  return merged;
}

function isHttpUrl(url) {
  if (typeof url !== "string" || url.length === 0) return false;
  try {
    const protocol = new URL(url).protocol;
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

function topLevelSite(url) {
  return new URL(url).origin;
}

function badgeForResult(result) {
  if (result.status === "copied") {
    const count = result.count > 999 ? 999 : result.count;
    return { text: String(count), color: BADGE_COLORS.copied };
  }
  if (result.status === "empty") {
    return { text: "0", color: BADGE_COLORS.empty };
  }
  return { text: "!", color: BADGE_COLORS.error };
}

async function copySiteCookies(tab, deps) {
  if (!tab || !isHttpUrl(tab.url)) {
    return { status: "unsupported" };
  }

  const base = { url: tab.url };
  if (tab.cookieStoreId) base.storeId = tab.cookieStoreId;

  const unpartitioned = await deps.getAll(base);
  let partitioned = [];
  try {
    partitioned = await deps.getAll({
      ...base,
      partitionKey: { topLevelSite: topLevelSite(tab.url) },
    });
  } catch {
    partitioned = [];
  }

  const cookies = mergeCookies([unpartitioned, partitioned]);
  if (cookies.length === 0) {
    return { status: "empty" };
  }

  const text = formatCookieLines(cookies);
  try {
    await deps.writeText(text);
  } catch {
    return { status: "clipboard-failed", count: cookies.length };
  }
  return { status: "copied", count: cookies.length, text };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    BADGE_COLORS,
    badgeForResult,
    copySiteCookies,
    formatCookieLines,
    isHttpUrl,
    mergeCookies,
    topLevelSite,
  };
}
```

- [ ] **Step 4: Run the tests and confirm they pass**

Run: `node --test test/cookies.test.js`

Expected: PASS, 13 tests.

- [ ] **Step 5: Commit**

```bash
git add package.json lib/cookies.js test/cookies.test.js
git commit -m "$(cat <<'EOF'
Add cookie formatting and lookup for the Firefox copy button.

EOF
)"
```

---

### Task 2: Firefox toolbar button

**Files:**
- Create: `manifest.json`
- Create: `background.js`
- Create: `icons/icon.svg`
- Test: `test/manifest.test.js`

**Interfaces:**
- Consumes: `copySiteCookies(tab, deps)` and `badgeForResult(result)` from `lib/cookies.js`, loaded as the first background script so those names are global.
- Produces: a temporary Firefox add-on whose toolbar click copies cookies. `background.js` exposes no new library functions.

- [ ] **Step 1: Write the failing manifest and wiring tests**

Create `test/manifest.test.js`:

```javascript
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");

const root = path.join(__dirname, "..");

test("manifest is a Firefox MV3 extension with no popup", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.name, "Copy Cookies");
  assert.equal(manifest.version, "1.0.0");
  assert.deepEqual(manifest.permissions, ["cookies", "tabs", "clipboardWrite"]);
  assert.deepEqual(manifest.host_permissions, ["<all_urls>"]);
  assert.deepEqual(manifest.background.scripts, ["lib/cookies.js", "background.js"]);
  assert.equal(manifest.background.service_worker, undefined);
  assert.equal(manifest.action.default_popup, undefined);
  assert.equal(manifest.action.default_title, "Copy cookies for this site");
  assert.equal(manifest.browser_specific_settings.gecko.id, "copy-cookies@alpastx.local");
  assert.equal(manifest.browser_specific_settings.gecko.strict_min_version, "128.0");
  assert.deepEqual(manifest.browser_specific_settings.gecko.data_collection_permissions, {
    required: ["none"],
  });
  assert.equal(manifest.icons["48"], "icons/icon.svg");
});

test("extension scripts do not open network connections", () => {
  for (const file of ["lib/cookies.js", "background.js"]) {
    const source = fs.readFileSync(path.join(root, file), "utf8");
    assert.doesNotMatch(source, /\bfetch\s*\(/);
    assert.doesNotMatch(source, /XMLHttpRequest/);
    assert.doesNotMatch(source, /WebSocket/);
    assert.doesNotMatch(source, /clipboard\.read/);
    assert.doesNotMatch(source, /browser\.storage/);
  }
});

test("background click handler uses the cookie library and clears the badge", () => {
  const source = fs.readFileSync(path.join(root, "background.js"), "utf8");
  assert.match(source, /browser\.action\.onClicked\.addListener/);
  assert.match(source, /copySiteCookies/);
  assert.match(source, /badgeForResult/);
  assert.match(source, /navigator\.clipboard\.writeText/);
  assert.match(source, /setBadgeText\(\{ text: "" \}\)/);
  assert.match(source, /1500/);
});
```

- [ ] **Step 2: Run the new tests and confirm they fail**

Run: `node --test test/manifest.test.js`

Expected: FAIL because `manifest.json` cannot be found.

- [ ] **Step 3: Add the manifest, icon, and background script**

Create `manifest.json`:

```json
{
  "manifest_version": 3,
  "name": "Copy Cookies",
  "version": "1.0.0",
  "description": "Copy the active tab's cookies to the clipboard as name=value lines.",
  "browser_specific_settings": {
    "gecko": {
      "id": "copy-cookies@alpastx.local",
      "strict_min_version": "128.0",
      "data_collection_permissions": {
        "required": ["none"]
      }
    }
  },
  "permissions": ["cookies", "tabs", "clipboardWrite"],
  "host_permissions": ["<all_urls>"],
  "background": {
    "scripts": ["lib/cookies.js", "background.js"]
  },
  "action": {
    "default_title": "Copy cookies for this site",
    "default_icon": "icons/icon.svg"
  },
  "icons": {
    "48": "icons/icon.svg",
    "96": "icons/icon.svg"
  }
}
```

Create `icons/icon.svg`:

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">
  <rect width="48" height="48" rx="10" fill="#2f6f4e"/>
  <rect x="12" y="14" width="24" height="4" rx="2" fill="#f4f1ea"/>
  <rect x="12" y="22" width="18" height="4" rx="2" fill="#f4f1ea"/>
  <rect x="12" y="30" width="24" height="4" rx="2" fill="#f4f1ea"/>
</svg>
```

Create `background.js`:

```javascript
const BADGE_MS = 1500;
let badgeTimer = 0;
let badgeGeneration = 0;

function flashBadge(badge) {
  const generation = ++badgeGeneration;
  browser.action.setBadgeBackgroundColor({ color: badge.color });
  browser.action.setBadgeText({ text: badge.text });
  clearTimeout(badgeTimer);
  badgeTimer = setTimeout(() => {
    if (generation !== badgeGeneration) return;
    browser.action.setBadgeText({ text: "" });
  }, BADGE_MS);
}

async function onToolbarClick() {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  const result = await copySiteCookies(tab, {
    getAll: (details) => browser.cookies.getAll(details),
    writeText: (text) => navigator.clipboard.writeText(text),
  });
  flashBadge(badgeForResult(result));
}

browser.action.onClicked.addListener(() => {
  onToolbarClick().catch((error) => {
    console.error(error);
    flashBadge(badgeForResult({ status: "unsupported" }));
  });
});
```

- [ ] **Step 4: Run the full test suite**

Run: `npm test`

Expected: PASS for both `test/cookies.test.js` and `test/manifest.test.js`.

- [ ] **Step 5: Commit**

```bash
git add manifest.json background.js icons/icon.svg test/manifest.test.js
git commit -m "$(cat <<'EOF'
Add the Firefox button that copies the active tab's cookies.

EOF
)"
```

---

### Task 3: Load instructions

**Files:**
- Create: `README.md`

**Interfaces:**
- Consumes: the extension files from Task 2
- Produces: the steps to load and manually check the add-on

- [ ] **Step 1: Write the load and check instructions**

Create `README.md`:

```markdown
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
```

- [ ] **Step 2: Confirm the suite still passes**

Run: `npm test`

Expected: PASS, same tests as Task 2.

- [ ] **Step 3: Commit**

```bash
git add README.md
git commit -m "$(cat <<'EOF'
Document how to load the cookie copy extension in Firefox.

EOF
)"
```
