# Tab Cleaner - Chrome Extension 実装プラン

## Context

重複タブを検出・削除する Chrome 拡張機能を新規作成する。アイコンバッジに重複数をリアルタイム表示し、クリックまたはショートカットで一括削除する。

## Tech Stack

- Chrome Extension Manifest V3
- Vanilla JS（外部依存なし、ビルドステップなし）
- テスト: 手動検証のみ（~90行の小規模拡張のため）

## 仕様

- 重複判定: URL完全一致
- 残すタブ: 最後にアクティブだったタブ（`tab.lastAccessed` を使用）
- 対象範囲: 全ウィンドウ
- ピン留めタブ: 閉じない。ピン留め+非ピン留めの重複は常に非ピン留め側を閉じる。全タブがピン留めなら何もしない
- 除外: `chrome://newtab/`, `about:blank`

## Architecture

```
tabCleaner/
  manifest.json       # MV3 マニフェスト
  background.js       # Service Worker（全ロジック）
  icons/
    icon16.png
    icon48.png
    icon128.png
```

popup なし、content script なし。Service Worker がタブイベントを監視し、バッジ更新とクリーンアップを行う。

background.js の関数構成:
- `findDuplicates()` → 閉じるべきタブ ID の配列を返す（コアロジック）
- `updateBadge()` → `findDuplicates()` の結果数をバッジ表示
- `cleanDuplicates()` → `findDuplicates()` の結果を `chrome.tabs.remove()` で一括削除
- `debouncedUpdateBadge()` → 200ms デバウンス付き `updateBadge()`

## Tasks

### Task 1: manifest.json 作成

Files: `manifest.json`

- `manifest_version`: 3
- `permissions`: `["tabs"]`
- `background.service_worker`: `background.js`
- `action`: popup なし、`default_title` のみ
- `commands.clean-duplicates`: `Ctrl+Shift+D` / `Command+Shift+D`

検証: `chrome://extensions` で読み込みエラーがないこと（background.js は空ファイルで OK）
→ commit

### Task 2: findDuplicates() 実装

Files: `background.js`

- `chrome.tabs.query({})` で全タブ取得
- URL でグルーピング（`Map<url, Tab[]>`）、`chrome://newtab/` と `about:blank` は除外
- 各グループの処理:
  - グループサイズ < 2 → スキップ
  - 全ピン留め → スキップ
  - ピン留めなし → `lastAccessed` 降順ソート、先頭以外を返す
  - 混在 → 非ピン留めタブを全て返す
- 戻り値: 閉じるべきタブ ID の配列

検証: Service Worker コンソールで `findDuplicates()` を呼び出し、重複タブの ID が返ることを確認
→ commit

### Task 3: cleanDuplicates() + アクションクリック

Files: `background.js`

- `cleanDuplicates()`: `findDuplicates()` → `chrome.tabs.remove()`（try-catch でレース対策）
- `chrome.action.onClicked.addListener(() => cleanDuplicates())`

検証: 同じ URL のタブを 3 つ開く → アイコンクリック → 2 つ閉じ、最後にアクティブだったタブが残ること
→ commit

### Task 4: バッジ表示 + イベントリスナー

Files: `background.js`

- `updateBadge()`: 重複数 > 0 なら赤バッジ(`#E53935`)、0 なら非表示
- `debouncedUpdateBadge()`: 200ms デバウンス
- イベントリスナー登録:
  - `tabs.onCreated` → `debouncedUpdateBadge()`
  - `tabs.onRemoved` → `debouncedUpdateBadge()`
  - `tabs.onActivated` → `debouncedUpdateBadge()`
  - `tabs.onUpdated`（`changeInfo.url` or `changeInfo.pinned` 変更時）→ `debouncedUpdateBadge()`
- 初期化: トップレベルで `updateBadge()` 呼び出し

検証: 重複タブを開く → バッジに数字表示 → タブを閉じる → バッジ消える
→ commit

### Task 5: ショートカット対応

Files: `background.js`

- `chrome.commands.onCommand` リスナーで `clean-duplicates` → `cleanDuplicates()`

検証: `Cmd+Shift+D` で重複タブが閉じること（`chrome://extensions/shortcuts` で確認）
→ commit

### Task 6: アイコン作成

Files: `icons/icon16.png`, `icons/icon48.png`, `icons/icon128.png`

- シンプルなタブクリーナーアイコンを 16/48/128px で作成

検証: 拡張機能をリロード → ツールバーにアイコンが表示されること
→ commit

## 最終検証

1. 同じ URL のタブを複数開く → バッジに数字が表示される
2. アイコンクリック → 重複タブが閉じ、最後にアクティブだったタブが残る
3. ピン留め+非ピン留めの重複 → 非ピン留めが閉じる
4. 全ピン留めの重複 → 何も閉じない
5. `Cmd+Shift+D` でショートカット動作
6. Service Worker 再起動後もバッジが正しく更新される
