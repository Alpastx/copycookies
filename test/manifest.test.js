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