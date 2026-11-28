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