# Fix Plan

## Task #1: README.md — Chrome 121 requirement

manifest.json の `minimum_chrome_version: "121"` が README の Install セクションに記載されていない。

Changes:
- README.md L13 (## Install の直後) に `> Requires Chrome 121 or later.` を追加

Before:
```markdown
## Install

1. Open `chrome://extensions`
```

After:
```markdown
## Install

> Requires Chrome 121 or later.

1. Open `chrome://extensions`
```

## Task #2: background.js — updateBadge race condition + Promise.allSettled logging

### 2a: updateBadge race condition (L39)

現状: `updateBadge()` は debounce (200ms) されているが、前回の実行が完了する前に再度呼ばれた場合、並行実行され badge 値が競合する可能性がある。

Fix: `badgeRunning` / `badgePending` ガードを追加。実行中に呼ばれたら pending フラグを立て、完了後に再実行する。

Before (L3-47):
```js
let badgeTimer = null;

async function updateBadge() {
  const tabIds = await findDuplicates();
  if (tabIds.length > 0) {
    await chrome.action.setBadgeText({ text: String(tabIds.length) });
    await chrome.action.setBadgeBackgroundColor({ color: "#E53935" });
  } else {
    await chrome.action.setBadgeText({ text: "" });
  }
}
```

After:
```js
let badgeTimer = null;
let badgeRunning = false;
let badgePending = false;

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
```

### 2b: Promise.allSettled logging (L57)

現状: `cleanDuplicates()` で `Promise.allSettled` の結果を完全に無視しており、タブ削除の失敗がサイレントになっている。

Fix: results を検査し、rejected があれば `console.warn` でログ出力。

Before (L54-59):
```js
async function cleanDuplicates() {
  const tabIds = await findDuplicates();
  if (tabIds.length === 0) return;
  await Promise.allSettled(tabIds.map((id) => chrome.tabs.remove(id)));
  await updateBadge();
}
```

After:
```js
async function cleanDuplicates() {
  const tabIds = await findDuplicates();
  if (tabIds.length === 0) return;
  const results = await Promise.allSettled(tabIds.map((id) => chrome.tabs.remove(id)));
  const failures = results.filter((r) => r.status === "rejected");
  if (failures.length > 0) {
    console.warn(`Failed to remove ${failures.length} tab(s):`, failures.map((r) => r.reason));
  }
  await updateBadge();
}
```
