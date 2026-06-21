const EXCLUDED_URLS = new Set(["chrome://newtab/", "about:blank"]);

let badgeTimer = null;
let badgeRunning = false;
let badgePending = false;

async function findDuplicates(preferredTabId) {
  const tabs = await chrome.tabs.query({});
  const groups = new Map();

  for (const tab of tabs) {
    if (!tab.url || EXCLUDED_URLS.has(tab.url)) continue;
    // Keep normal and incognito tabs in separate buckets: in spanning mode a
    // single worker sees both, and they are distinct browsing contexts.
    const key = `${tab.incognito}:${tab.url}`;
    const list = groups.get(key);
    if (list) list.push(tab);
    else groups.set(key, [tab]);
  }

  const toClose = [];

  for (const [, group] of groups) {
    if (group.length < 2) continue;

    const pinned = group.filter((t) => t.pinned);
    const unpinned = group.filter((t) => !t.pinned);

    if (unpinned.length === 0) continue; // all pinned → skip

    if (pinned.length > 0) {
      // mixed: pinned wins, close all unpinned
      for (const t of unpinned) toClose.push(t.id);
    } else {
      // none pinned: keep the tab the user triggered the clean from, else the
      // most recently active one (ties broken by higher id for determinism)
      const keep =
        unpinned.find((t) => t.id === preferredTabId) ??
        unpinned.reduce((best, t) => {
          const ta = t.lastAccessed ?? 0;
          const ba = best.lastAccessed ?? 0;
          return ta > ba || (ta === ba && t.id > best.id) ? t : best;
        });
      for (const t of unpinned) {
        if (t.id !== keep.id) toClose.push(t.id);
      }
    }
  }

  return toClose;
}

async function updateBadge() {
  if (badgeRunning) {
    badgePending = true;
    return;
  }
  badgeRunning = true;
  try {
    const tabIds = await findDuplicates();
    if (tabIds.length > 0) {
      await chrome.action.setBadgeText({ text: String(tabIds.length) });
      await chrome.action.setBadgeBackgroundColor({ color: "#E53935" });
    } else {
      await chrome.action.setBadgeText({ text: "" });
    }
  } finally {
    badgeRunning = false;
    if (badgePending) {
      badgePending = false;
      updateBadge().catch(console.error);
    }
  }
}

function debouncedUpdateBadge() {
  clearTimeout(badgeTimer);
  badgeTimer = setTimeout(() => updateBadge().catch(console.error), 200);
}

async function cleanDuplicates(preferredTabId) {
  const tabIds = await findDuplicates(preferredTabId);
  if (tabIds.length === 0) return;
  const results = await Promise.allSettled(tabIds.map((id) => chrome.tabs.remove(id)));
  const failures = results
    .map((r, i) => ({ result: r, tabId: tabIds[i] }))
    .filter(({ result }) => result.status === "rejected");
  if (failures.length > 0) {
    console.warn(
      `Failed to remove ${failures.length} tab(s):`,
      failures.map(({ tabId, result }) => ({ tabId, reason: result.reason }))
    );
  }
  await updateBadge();
}

chrome.action.onClicked.addListener((tab) =>
  cleanDuplicates(tab?.id).catch(console.error)
);
chrome.commands.onCommand.addListener((command, tab) => {
  if (command === "clean-duplicates") cleanDuplicates(tab?.id).catch(console.error);
});
chrome.tabs.onCreated.addListener(debouncedUpdateBadge);
chrome.tabs.onRemoved.addListener(debouncedUpdateBadge);
chrome.tabs.onReplaced.addListener(debouncedUpdateBadge);
chrome.tabs.onUpdated.addListener((_tabId, changeInfo) => {
  if (changeInfo.url !== undefined || changeInfo.pinned !== undefined) {
    debouncedUpdateBadge();
  }
});

chrome.runtime.onStartup.addListener(() => updateBadge().catch(console.error));
chrome.runtime.onInstalled.addListener(() => updateBadge().catch(console.error));
updateBadge().catch(console.error);
