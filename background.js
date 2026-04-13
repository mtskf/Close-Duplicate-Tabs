const EXCLUDED_URLS = new Set(["chrome://newtab/", "about:blank"]);

let badgeTimer = null;
let badgeRunning = false;
let badgePending = false;

async function findDuplicates() {
  const tabs = await chrome.tabs.query({});
  const groups = new Map();

  for (const tab of tabs) {
    if (!tab.url || EXCLUDED_URLS.has(tab.url)) continue;
    const list = groups.get(tab.url);
    if (list) list.push(tab);
    else groups.set(tab.url, [tab]);
  }

  const toClose = [];

  for (const [, tabs] of groups) {
    if (tabs.length < 2) continue;

    const pinned = tabs.filter((t) => t.pinned);
    const unpinned = tabs.filter((t) => !t.pinned);

    if (unpinned.length === 0) continue; // all pinned → skip

    if (pinned.length > 0) {
      // mixed: close all unpinned
      for (const t of unpinned) toClose.push(t.id);
    } else {
      // none pinned: keep most recently accessed
      unpinned.sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0) || b.id - a.id);
      for (let i = 1; i < unpinned.length; i++) toClose.push(unpinned[i].id);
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

async function cleanDuplicates() {
  const tabIds = await findDuplicates();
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

chrome.action.onClicked.addListener(() => cleanDuplicates().catch(console.error));
chrome.commands.onCommand.addListener((command) => {
  if (command === "clean-duplicates") cleanDuplicates().catch(console.error);
});
chrome.tabs.onCreated.addListener(debouncedUpdateBadge);
chrome.tabs.onRemoved.addListener(debouncedUpdateBadge);
chrome.tabs.onActivated.addListener(debouncedUpdateBadge);
chrome.tabs.onUpdated.addListener((_tabId, changeInfo) => {
  if (changeInfo.url !== undefined || changeInfo.pinned !== undefined) {
    debouncedUpdateBadge();
  }
});

chrome.runtime.onStartup.addListener(() => updateBadge().catch(console.error));
chrome.runtime.onInstalled.addListener(() => updateBadge().catch(console.error));
updateBadge().catch(console.error);
