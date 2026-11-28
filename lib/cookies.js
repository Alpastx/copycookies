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