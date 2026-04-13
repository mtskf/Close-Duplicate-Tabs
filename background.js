const EXCLUDED_URLS = new Set(["chrome://newtab/", "about:blank"]);

let badgeTimer = null;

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
      unpinned.sort((a, b) => b.lastAccessed - a.lastAccessed);
      for (let i = 1; i < unpinned.length; i++) toClose.push(unpinned[i].id);
    }
  }

  return toClose;
}

async function updateBadge() {
  const tabIds = await findDuplicates();
  if (tabIds.length > 0) {
    await chrome.action.setBadgeText({ text: String(tabIds.length) });
    await chrome.action.setBadgeBackgroundColor({ color: "#E53935" });
  } else {
    await chrome.action.setBadgeText({ text: "" });
  }
}

function debouncedUpdateBadge() {
  clearTimeout(badgeTimer);
  badgeTimer = setTimeout(updateBadge, 200);
}

async function cleanDuplicates() {
  const tabIds = await findDuplicates();
  if (tabIds.length === 0) return;
  try {
    await chrome.tabs.remove(tabIds);
  } catch (_) {
    // tab may have been closed between query and remove
  }
  await updateBadge();
}

chrome.action.onClicked.addListener(cleanDuplicates);
chrome.commands.onCommand.addListener((command) => {
  if (command === "clean-duplicates") cleanDuplicates();
});
chrome.tabs.onCreated.addListener(debouncedUpdateBadge);
chrome.tabs.onRemoved.addListener(debouncedUpdateBadge);
chrome.tabs.onActivated.addListener(debouncedUpdateBadge);
chrome.tabs.onUpdated.addListener((_tabId, changeInfo) => {
  if (changeInfo.url !== undefined || changeInfo.pinned !== undefined) {
    debouncedUpdateBadge();
  }
});

updateBadge();
