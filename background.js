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