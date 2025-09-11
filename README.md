# Claude Code CHANGELOG 監視システム 🚀

Claude Code リポジトリの CHANGELOG.md 変更を 5 分毎に監視し、DeepL で日本語翻訳して Discord に美しい通知を送るシステムです。

## ✨ 特徴

- 🔄 **完全自動化**: GitHub Actions のみで完結するシンプル構成
- 🌏 **高品質翻訳**: DeepL API による自然な日本語翻訳
- 💬 **美しい通知**: Discord の埋め込み形式で見やすく表示
- 💰 **低コスト**: パブリックリポジトリなら基本無料
- ⚡ **リアルタイム**: 5 分以内に変更を検出・通知

## 🏗️ システム構成

```text
GitHub Actions (5分毎実行)
├── CHANGELOG.md 監視
├── DeepL 翻訳
└── Discord 通知
```

## 🚀 セットアップ手順

### 1. リポジトリの準備

```bash
# このリポジトリをフォークまたはクローン
git clone https://github.com/lvncer/cc-changelogs.git
cd cc-changelogs
```

### 2. DeepL API キーの取得

1. [DeepL API](https://www.deepl.com/pro-api) にアクセス
2. 無料アカウントを作成（月 50 万文字まで無料）
3. API キーを取得（`:fx` で終わる無料版キー）

### 3. Discord Webhook の作成

1. Discord でチャンネルを開く
2. チャンネル設定 > 連携サービス > ウェブフックを作成
3. Webhook URL をコピー

### 4. GitHub Secrets の設定

リポジトリの `Settings > Secrets and variables > Actions` で以下を設定：

| Secret 名             | 説明                | 例                                         |
| --------------------- | ------------------- | ------------------------------------------ |
| `DEEPL_API_KEY`       | DeepL API キー      | `xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx:fx`  |
| `DISCORD_WEBHOOK_URL` | Discord Webhook URL | `https://discord.com/api/webhooks/xxx/yyy` |

### 5. GitHub Actions の有効化

1. リポジトリの `Actions` タブを開く
2. `Claude Code CHANGELOG Monitor` ワークフローを確認
3. 必要に応じて `Run workflow` で手動実行してテスト

## 📁 プロジェクト構成

```text
claude-code-changelog-japanize/
├── .github/workflows/
│   └── changelog-monitor.yml    # メインワークフロー
├── scripts/
│   ├── changelog-monitor.js     # CHANGELOG監視スクリプト
│   ├── translate.js             # DeepL翻訳スクリプト
│   └── discord-notify.js        # Discord通知スクリプト
├── package.json                 # Node.js依存関係
└── README.md                    # このファイル
```

## 🔧 動作の仕組み

### 1. 定期監視 (5 分毎)

- GitHub Actions が `anthropics/claude-code` の CHANGELOG.md を監視
- 前回のコミット SHA と比較して変更を検出

### 2. 差分抽出

- 変更が見つかった場合、追加された内容のみを抽出
- コミット情報（URL、メッセージ）も同時に取得

### 3. 日本語翻訳

- DeepL API で英語から日本語に高品質翻訳
- エラー時は英語のまま通知継続

### 4. Discord 通知

- 美しい埋め込み形式で Discord に通知送信
- 英語原文と日本語翻訳を両方表示

## 📊 コスト試算

| サービス       | 料金             | 備考                       |
| -------------- | ---------------- | -------------------------- |
| GitHub Actions | 無料〜$5/月      | パブリックリポジトリは無料 |
| DeepL API      | 無料〜€5.99/月   | 月 50 万文字まで無料       |
| Discord        | 無料             | -                          |
| **合計**       | **無料〜$10/月** | **基本的にほぼ無料**       |

## 🐛 トラブルシューティング

### ワークフローが実行されない

- リポジトリの Actions タブで実行状況を確認
- `workflow_dispatch` で手動実行してテスト
- GitHub Actions の使用量制限を確認

### 翻訳が失敗する

```bash
❌ DeepL API authentication failed
```

- DeepL API キーが正しく設定されているか確認
- API キーの使用量上限をチェック
- 無料版は `:fx` で終わるキーを使用

### Discord 通知が届かない

```bash
❌ Discord API error: 404 Not Found
```

- Webhook URL が正しく設定されているか確認
- Discord チャンネルの権限を確認
- Webhook が削除されていないかチェック

### 変更が検出されない

- `.cache/last_commit_sha.txt` の状態を確認（手動実行時）
- GitHub API のレート制限を確認
- `debug: true` で手動実行してログを確認

## 🔍 ログの確認方法

### GitHub Actions ログ

1. リポジトリの `Actions` タブを開く
2. 最新の実行ログをクリック
3. 各ステップのログを確認

### デバッグモード

```yaml
# 手動実行時にdebugをtrueに設定
debug: true
```

## ⚙️ カスタマイズ

### 監視間隔の変更

```yaml
# .github/workflows/changelog-monitor.yml
schedule:
  - cron: "*/10 * * * *" # 10分毎に変更
```

### 他のリポジトリの監視

```javascript
// scripts/changelog-monitor.js
const REPO_OWNER = "your-username";
const REPO_NAME = "your-repository";
```

### Discord 通知のカスタマイズ

```javascript
// scripts/discord-notify.js
const embed = {
  title: "カスタムタイトル",
  color: 0xff0000, // 色を変更
  // ...
};
```

## 📈 メトリクス

- **監視頻度**: 5 分毎 (月間約 8,640 回)
- **GitHub Actions 使用量**: 約 4,320 分/月
- **翻訳 API 使用量**: 変更時のみ（月数回程度）
- **成功率**: 99%+ (GitHub インフラに依存)

## 🤝 コントリビューション

バグ報告や機能要求は [Issues](https://github.com/lvncer/claude-code-changelog-japanize/issues) からお願いします。

## 📄 ライセンス

MIT License - 詳細は [LICENSE](LICENSE) を参照してください。

## 🙏 謝辞

- [Anthropic](https://github.com/anthropics) - Claude Code の開発
- [DeepL](https://www.deepl.com/) - 高品質な翻訳 API の提供
- [GitHub](https://github.com/) - Actions プラットフォームの提供

---

**🎉 Claude Code の最新情報を日本語でいち早くキャッチしましょう！**
