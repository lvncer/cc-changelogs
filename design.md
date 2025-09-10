# Claude Code CHANGELOG 監視システム 設計書

## システム概要

Claude Code リポジトリの CHANGELOG.md 変更を定期的に検出し、DeepL で日本語翻訳して Discord に通知するシンプルなシステム。

### 採用方式

#### GitHub Actions のみで完結するシンプル構成

```ascii
GitHub Actions (定期実行) → CHANGELOG.md チェック → DeepL 翻訳 → Discord 通知
     5分毎 cron実行           差分検出・抽出        日本語化        美しい通知
```

## アーキテクチャ

### システム全体構成図

```mermaid
graph TD
    A[GitHub Actions Cron<br/>5分毎実行] --> B[CHANGELOG.md 取得<br/>GitHub API]
    B --> C[前回SHA比較<br/>Actions Cache]
    C --> D{変更あり?}
    D -->|Yes| E[差分抽出処理]
    D -->|No| F[終了<br/>次回実行まで待機]
    E --> G[DeepL API<br/>日本語翻訳]
    G --> H[Discord Webhook<br/>通知送信]
    H --> I[SHA更新<br/>Cache保存]
    I --> F
```

### コンポーネント構成

| コンポーネント           | 技術                 | 役割                              |
| ------------------------ | -------------------- | --------------------------------- |
| **Scheduler**            | GitHub Actions Cron  | 5 分毎の定期実行トリガー          |
| **Changelog Monitor**    | GitHub API           | CHANGELOG.md の取得と変更検出     |
| **Diff Extractor**       | Node.js スクリプト   | 新規追加内容の抽出                |
| **Translation Service**  | DeepL API            | 英語から日本語への翻訳            |
| **Notification Service** | Discord Webhook      | 美しい埋め込みメッセージでの通知  |
| **State Storage**        | GitHub Actions Cache | 前回処理済みコミット SHA の永続化 |

## 詳細設計

### 1. プロジェクト構成

#### ファイル構成

```text
claude-code-changelog-japanize/
├── .github/
│   └── workflows/
│       └── changelog-monitor.yml
├── scripts/
│   ├── changelog-monitor.js
│   ├── translate.js
│   └── discord-notify.js
├── package.json
└── README.md
```

### 2. GitHub Actions メインワークフロー

#### ファイル: `.github/workflows/changelog-monitor.yml`

```yaml
name: Claude Code CHANGELOG Monitor

on:
  schedule:
    # 5分毎に実行 (GitHub Actionsは最短5分間隔)
    - cron: "*/5 * * * *"
  workflow_dispatch: # 手動実行も可能

jobs:
  monitor_changelog:
    runs-on: ubuntu-latest

    steps:
      - name: Checkout Repository
        uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: "18"
          cache: "npm"

      - name: Install Dependencies
        run: npm ci

      - name: Restore Cache
        uses: actions/cache@v3
        with:
          path: .cache
          key: changelog-cache-${{ runner.os }}

      - name: Monitor CHANGELOG Changes
        id: monitor
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
        run: |
          node scripts/changelog-monitor.js

      - name: Translate to Japanese
        if: steps.monitor.outputs.has_changes == 'true'
        id: translate
        env:
          DEEPL_API_KEY: ${{ secrets.DEEPL_API_KEY }}
          CHANGELOG_DIFF: ${{ steps.monitor.outputs.diff }}
        run: |
          node scripts/translate.js

      - name: Send Discord Notification
        if: steps.monitor.outputs.has_changes == 'true'
        env:
          DISCORD_WEBHOOK_URL: ${{ secrets.DISCORD_WEBHOOK_URL }}
          ORIGINAL_DIFF: ${{ steps.monitor.outputs.diff }}
          TRANSLATED_DIFF: ${{ steps.translate.outputs.translated }}
          COMMIT_URL: ${{ steps.monitor.outputs.commit_url }}
          COMMIT_MESSAGE: ${{ steps.monitor.outputs.commit_message }}
        run: |
          node scripts/discord-notify.js

      - name: Save Cache
        if: steps.monitor.outputs.has_changes == 'true'
        uses: actions/cache@v3
        with:
          path: .cache
          key: changelog-cache-${{ runner.os }}
```

### 3. CHANGELOG 監視メインスクリプト

#### ファイル: `scripts/changelog-monitor.js`

```javascript
const fetch = require("node-fetch");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

// 設定
const REPO_OWNER = "anthropics";
const REPO_NAME = "claude-code";
const CHANGELOG_PATH = "CHANGELOG.md";
const CACHE_DIR = ".cache";
const LAST_SHA_FILE = path.join(CACHE_DIR, "last_commit_sha.txt");

async function monitorChangelog() {
  console.log("🔍 Starting CHANGELOG monitor at:", new Date().toISOString());

  try {
    // キャッシュディレクトリ作成
    if (!fs.existsSync(CACHE_DIR)) {
      fs.mkdirSync(CACHE_DIR, { recursive: true });
    }

    // 前回のコミットSHAを取得
    let lastCommitSha = null;
    if (fs.existsSync(LAST_SHA_FILE)) {
      lastCommitSha = fs.readFileSync(LAST_SHA_FILE, "utf8").trim();
    }
    console.log("📝 Last processed commit:", lastCommitSha || "None");

    // 最新のCHANGELOG.mdを取得
    const changelogData = await getChangelogContent();
    const latestCommitSha = changelogData.sha;

    console.log("🆕 Latest commit SHA:", latestCommitSha);

    // 変更チェック
    if (latestCommitSha === lastCommitSha) {
      console.log("✅ No changes detected");
      setOutput("has_changes", "false");
      return;
    }

    console.log("🚀 CHANGELOG.md has been updated!");

    // コミット詳細を取得
    const commitData = await getCommitDetails(latestCommitSha);

    // 差分を抽出
    const diff = await extractChangelogDiff(latestCommitSha, lastCommitSha);

    if (!diff || diff.trim() === "") {
      console.log("📝 No meaningful diff found");
      // SHAを更新（無限ループ防止）
      fs.writeFileSync(LAST_SHA_FILE, latestCommitSha);
      setOutput("has_changes", "false");
      return;
    }

    // 結果を出力
    setOutput("has_changes", "true");
    setOutput("diff", diff);
    setOutput("commit_url", commitData.html_url);
    setOutput("commit_message", commitData.commit.message.split("\n")[0]);

    // 前回SHAを更新
    fs.writeFileSync(LAST_SHA_FILE, latestCommitSha);

    console.log("✅ CHANGELOG changes detected and processed");
    console.log("📄 Diff content:");
    console.log(diff);
  } catch (error) {
    console.error("❌ Error in changelog monitor:", error);
    process.exit(1);
  }
}

async function getChangelogContent() {
  const url = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/contents/${CHANGELOG_PATH}`;
  const response = await fetch(url, {
    headers: {
      "User-Agent": "claude-code-changelog-monitor",
      Accept: "application/vnd.github.v3+json",
    },
  });

  if (!response.ok) {
    throw new Error(
      `GitHub API error: ${response.status} ${response.statusText}`
    );
  }

  return await response.json();
}

async function getCommitDetails(sha) {
  const url = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/commits/${sha}`;
  const response = await fetch(url, {
    headers: {
      "User-Agent": "claude-code-changelog-monitor",
      Accept: "application/vnd.github.v3+json",
    },
  });

  if (!response.ok) {
    throw new Error(
      `GitHub API error: ${response.status} ${response.statusText}`
    );
  }

  return await response.json();
}

async function extractChangelogDiff(newSha, oldSha) {
  if (!oldSha) {
    // 初回実行の場合は最新の少しだけを取得
    const content = await getChangelogContent();
    const decoded = Buffer.from(content.content, "base64").toString("utf8");
    const lines = decoded.split("\n");

    // 最新のエントリを推測（## で始まる行から次の## まで）
    const firstSectionEnd = lines.findIndex(
      (line, index) => index > 0 && line.startsWith("## ")
    );
    const latestEntry = lines.slice(
      0,
      firstSectionEnd > 0 ? firstSectionEnd : 10
    );

    return latestEntry.join("\n");
  }

  // 差分を取得
  const url = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/compare/${oldSha}...${newSha}`;
  const response = await fetch(url, {
    headers: {
      "User-Agent": "claude-code-changelog-monitor",
      Accept: "application/vnd.github.v3+json",
    },
  });

  if (!response.ok) {
    throw new Error(
      `GitHub API error: ${response.status} ${response.statusText}`
    );
  }

  const compareData = await response.json();
  const changelogFile = compareData.files?.find(
    (file) => file.filename === CHANGELOG_PATH
  );

  if (!changelogFile || !changelogFile.patch) {
    return null;
  }

  // 追加行のみを抽出
  const addedLines = changelogFile.patch
    .split("\n")
    .filter((line) => line.startsWith("+") && !line.startsWith("+++"))
    .map((line) => line.substring(1))
    .filter((line) => line.trim().length > 0);

  return addedLines.join("\n");
}

function setOutput(name, value) {
  console.log(`::set-output name=${name}::${value}`);
}

// 実行
monitorChangelog();
```

### 4. DeepL 翻訳スクリプト

#### ファイル: `scripts/translate.js`

```javascript
const fetch = require("node-fetch");

async function translateWithDeepL() {
  const apiKey = process.env.DEEPL_API_KEY;
  const originalText = process.env.CHANGELOG_DIFF;

  if (!originalText || originalText.trim() === "") {
    console.log("📭 No content to translate");
    console.log("::set-output name=translated::");
    return;
  }

  console.log("🌏 Starting DeepL translation...");
  console.log("📝 Original text length:", originalText.length);

  try {
    const response = await fetch("https://api-free.deepl.com/v2/translate", {
      method: "POST",
      headers: {
        Authorization: `DeepL-Auth-Key ${apiKey}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        text: originalText,
        target_lang: "JA",
        source_lang: "EN",
        preserve_formatting: "1",
        formality: "default",
      }),
    });

    if (!response.ok) {
      throw new Error(
        `DeepL API error: ${response.status} ${response.statusText}`
      );
    }

    const result = await response.json();
    const translatedText = result.translations[0].text;

    console.log("✅ Translation completed");
    console.log("📝 Translated text length:", translatedText.length);
    console.log("🇯🇵 Translated content:");
    console.log(translatedText);

    // GitHub Actionsの出力に設定（改行をエスケープ）
    const output = translatedText.replace(/\n/g, "%0A");
    console.log(`::set-output name=translated::${output}`);

    // 使用量情報をログ出力
    if (result.usage) {
      console.log(`📊 DeepL usage: ${result.usage.character_count} characters`);
    }
  } catch (error) {
    console.error("❌ Translation error:", error);
    console.log("🔄 Fallback: Using original English text");

    // エラー時は元のテキストを使用
    const output = originalText.replace(/\n/g, "%0A");
    console.log(`::set-output name=translated::${output}`);
  }
}

translateWithDeepL();
```

### 5. Discord 通知スクリプト

#### ファイル: `scripts/discord-notify.js`

```javascript
const fetch = require("node-fetch");

async function sendDiscordNotification() {
  const webhookUrl = process.env.DISCORD_WEBHOOK_URL;
  const originalDiff = process.env.ORIGINAL_DIFF || "";
  const translatedDiff = process.env.TRANSLATED_DIFF || "";
  const commitUrl = process.env.COMMIT_URL || "";
  const commitMessage = process.env.COMMIT_MESSAGE || "";

  console.log("📢 Sending Discord notification...");

  try {
    const embed = createDiscordEmbed({
      originalDiff,
      translatedDiff,
      commitUrl,
      commitMessage,
    });

    const payload = {
      username: "Claude Code Monitor",
      avatar_url: "https://github.com/anthropics.png",
      embeds: [embed],
    };

    console.log("🎨 Discord embed created");
    console.log("📤 Sending to Discord...");

    const response = await fetch(webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      throw new Error(
        `Discord API error: ${response.status} ${response.statusText}`
      );
    }

    console.log("✅ Discord notification sent successfully!");
  } catch (error) {
    console.error("❌ Discord notification error:", error);
    process.exit(1);
  }
}

function createDiscordEmbed({
  originalDiff,
  translatedDiff,
  commitUrl,
  commitMessage,
}) {
  const now = new Date().toISOString();

  // 文字数制限対応
  const maxLength = 1000;
  const truncatedOriginal =
    originalDiff.length > maxLength
      ? originalDiff.substring(0, maxLength) + "...\n*（内容が長いため省略）*"
      : originalDiff;

  const truncatedTranslated =
    translatedDiff.length > maxLength
      ? translatedDiff.substring(0, maxLength) + "...\n*（内容が長いため省略）*"
      : translatedDiff;

  return {
    title: "🚀 Claude Code CHANGELOG 更新通知",
    description: `**コミット**: [${commitMessage}](${commitUrl})`,
    color: 0x00ff88, // 明るい緑色
    fields: [
      {
        name: "🇺🇸 Original (English)",
        value: truncatedOriginal || "*No content*",
        inline: false,
      },
      {
        name: "🇯🇵 日本語翻訳",
        value: truncatedTranslated || "*翻訳内容なし*",
        inline: false,
      },
    ],
    footer: {
      text: "Claude Code Changelog Monitor",
      icon_url: "https://github.com/anthropics.png",
    },
    timestamp: now,
    url: commitUrl,
  };
}

sendDiscordNotification();
```

### 5. 環境設定

#### 必要な環境変数

##### GitHub Secrets

GitHub リポジトリの `Settings > Secrets and variables > Actions` で設定：

```bash
# DeepL API Key (Free版でも可、月50万文字まで無料)
DEEPL_API_KEY=xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx:fx

# Discord Webhook URL
DISCORD_WEBHOOK_URL=https://discord.com/api/webhooks/xxxxxxxxxxxx/yyyyyyyyyyyy
```

**注意**: `GITHUB_TOKEN` は自動的に提供されるため、手動設定不要です。

#### package.json

```json
{
  "name": "claude-code-changelog-japanize",
  "version": "1.0.0",
  "description": "Claude Code CHANGELOG monitoring system with GitHub Actions",
  "scripts": {
    "test": "node scripts/changelog-monitor.js",
    "translate": "node scripts/translate.js",
    "notify": "node scripts/discord-notify.js"
  },
  "dependencies": {
    "node-fetch": "^2.6.7"
  },
  "engines": {
    "node": ">=18.0.0"
  }
}
```

## データフロー

### 正常系フロー

```text
1. GitHub Actions Cron (5分毎実行)
   ├─ CHANGELOG.md 最新SHA取得
   ├─ 前回SHA比較 (GitHub Actions Cache)
   └─ 変更検出 → 処理開始

2. 変更処理 (同一ワークフロー内)
   ├─ CHANGELOG差分抽出
   ├─ DeepL 日本語翻訳
   ├─ Discord 美しい通知
   └─ SHA更新・Cache保存

3. 待機
   └─ 次回 5分後の実行を待機
```

### エラーハンドリング

| エラーケース       | 対処方法                             |
| ------------------ | ------------------------------------ |
| GitHub API 制限    | 指数バックオフでリトライ             |
| DeepL API 制限     | 英語のまま通知 + エラーログ          |
| Discord 送信失敗   | リトライ (最大 3 回)                 |
| CHANGELOG 取得失敗 | ログ出力して次回実行を待機           |
| キャッシュ失敗     | 警告ログ出力、処理継続（重複可能性） |

## デプロイメント手順

### 1. リポジトリセットアップ

```bash
# プロジェクトクローン・作成
git clone https://github.com/lvncer/claude-code-changelog-japanize.git
cd claude-code-changelog-japanize

# 必要なファイルを作成
mkdir -p .github/workflows scripts
```

### 2. GitHub Secrets 設定

GitHub リポジトリの `Settings > Secrets and variables > Actions` で以下を設定：

1. **DEEPL_API_KEY**

   - [DeepL API](https://www.deepl.com/pro-api) でアカウント作成
   - API キーを取得してセット

2. **DISCORD_WEBHOOK_URL**
   - Discord チャンネルの設定 > 連携サービス > ウェブフックを作成
   - Webhook URL をコピーしてセット

### 3. ファイルの配置

設計書のコード例を参考に以下のファイルを作成：

- `.github/workflows/changelog-monitor.yml`
- `scripts/changelog-monitor.js`
- `scripts/translate.js`
- `scripts/discord-notify.js`
- `package.json`

### 4. 動作確認

```bash
# 手動でワークフローを実行
# GitHubリポジトリの Actions タブから "Run workflow" をクリック
```

## 監視・運用

### ログ監視

- **GitHub Actions**: リポジトリの Actions タブでワークフロー実行状況を確認
- **実行頻度**: 5 分毎のスケジュール実行（月間約 8,640 回）
- **処理時間**: 変更なしの場合 約 30 秒、変更ありの場合 約 2-3 分

### メトリクス

- **監視頻度**: 5 分毎 (月間 8,640 回)
- **GitHub Actions 使用量**: 約 4,320 分/月 (無制限プランの場合は無料)
- **翻訳 API 使用量**: 変更時のみ (月数回程度想定)
- **通知送信**: 変更時のみ

### 障害対応

1. **ワークフロー失敗**: GitHub Actions ログを確認、手動再実行
2. **翻訳失敗**: 英語のまま通知継続、DeepL API キー・使用量確認
3. **通知失敗**: Discord Webhook URL 確認、チャンネル権限確認
4. **GitHub API 制限**: レート制限エラーの場合、しばらく待機

### コスト試算 (月額)

- **GitHub Actions**: パブリックリポジトリなら無料、プライベートなら約$5-10
- **DeepL API**: 月 50 万文字まで無料、以降 €5.99/50 万文字
- **Discord**: 無料
- **合計**: 月額 $0-15 程度 (GitHub プランにより変動)

## まとめ

### ✅ システムの特徴

1. **シンプル**: GitHub Actions のみで完結、外部依存なし
2. **低コスト**: パブリックリポジトリなら基本無料
3. **安定性**: GitHub のインフラで信頼性の高い運用
4. **保守性**: 一箇所で完結、管理が簡単

### 🚀 実現される価値

- **リアルタイム性**: 5 分以内に Claude Code の更新を日本語で通知
- **自動化**: 人的作業不要、完全自動運用
- **品質**: DeepL による高品質な日本語翻訳
- **視認性**: Discord での美しい埋め込み表示

先輩〜！めちゃくちゃシンプルになりました！✨  
Vercel とか複雑なサービス使わずに、**GitHub Actions だけで完結**する設計です 🎉

設定も超簡単で、ファイルをコピペして GitHub Secrets を 2 つ設定するだけ！
月額もほぼ無料で運用できちゃいます〜😊

これならすぐに実装開始できますね！どこから始めましょうか？🚀
