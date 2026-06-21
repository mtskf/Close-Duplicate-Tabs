# Close Duplicate Tabs

Detect and remove duplicate tabs across all Chrome windows.

## Features

- Badge shows the number of closable duplicate tabs in real-time
- Click the icon or press `Ctrl+Shift+D` on Mac / `Alt+Shift+D` on Windows/Linux to close all duplicates
- Keeps the tab you're viewing (or the most recently active one), closes the rest
- Pinned tabs are never closed
- Works across all browser windows

## Install

> Requires Chrome 121 or later.

1. Open `chrome://extensions`
2. Enable "Developer mode"
3. Click "Load unpacked" and select this folder

## How it works

Tabs with the same URL are considered duplicates. When cleaning:

- If no tabs are pinned → keeps the tab you triggered the clean from, otherwise the most recently active one
- If a pinned and unpinned tab share a URL → closes all unpinned tabs
- If all duplicates are pinned → no tabs are closed
- Normal and incognito tabs are never treated as duplicates of each other
- `chrome://newtab/` and `about:blank` are excluded from detection
