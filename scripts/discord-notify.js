const fetch = require("node-fetch");

async function sendDiscordNotification() {
  const webhookUrl = process.env.DISCORD_WEBHOOK_URL;
  // URLエンコードされた改行コードをデコード
  const originalDiff = decodeURIComponent((process.env.ORIGINAL_DIFF || "").replace(/\+/g, ' '));
  const translatedDiff = decodeURIComponent((process.env.TRANSLATED_DIFF || "").replace(/\+/g, ' '));
  const commitUrl = process.env.COMMIT_URL || "";
  const commitMessage = decodeURIComponent((process.env.COMMIT_MESSAGE || "").replace(/\+/g, ' '));
  const translationError = decodeURIComponent((process.env.TRANSLATION_ERROR || "").replace(/\+/g, ' '));

  if (!webhookUrl) {
    console.error("❌ DISCORD_WEBHOOK_URL environment variable is not set");
    process.exit(1);
  }

  console.log("📢 Sending Discord notification...");
  console.log("🔗 Webhook URL:", webhookUrl.substring(0, 50) + "...");
  console.log("📄 Original diff length:", originalDiff.length);
  console.log("🇯🇵 Translated diff length:", translatedDiff.length);

  try {
    const embed = createDiscordEmbed({
      originalDiff,
      translatedDiff,
      commitUrl,
      commitMessage,
      translationError,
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
      const errorText = await response.text();
      console.error("❌ Discord API Error Response:", errorText);
      throw new Error(
        `Discord API error: ${response.status} ${response.statusText}`
      );
    }

    console.log("✅ Discord notification sent successfully!");
    console.log("🎉 Notification delivered to Discord channel");
  } catch (error) {
    console.error("❌ Discord notification error:", error);

    // リトライ機能（最大3回）
    let retryCount = 0;
    const maxRetries = 3;

    while (retryCount < maxRetries) {
      retryCount++;
      console.log(
        `🔄 Retry attempt ${retryCount}/${maxRetries} in 5 seconds...`
      );

      await new Promise((resolve) => setTimeout(resolve, 5000));

      try {
        const retryResponse = await fetch(webhookUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            username: "Claude Code Monitor",
            avatar_url: "https://github.com/anthropics.png",
            content: `❌ 通知送信エラーが発生しましたが、Claude Codeの更新を検出しました。\n\n**コミット**: ${decodeURIComponent((process.env.COMMIT_MESSAGE || "").replace(/\+/g, ' '))}\n**URL**: ${commitUrl}`,
          }),
        });

        if (retryResponse.ok) {
          console.log(`✅ Retry ${retryCount} successful!`);
          return;
        }
      } catch (retryError) {
        console.error(`❌ Retry ${retryCount} failed:`, retryError.message);
      }
    }

    console.error("❌ All retry attempts failed");
    process.exit(1);
  }
}

function createDiscordEmbed({
  originalDiff,
  translatedDiff,
  commitUrl,
  commitMessage,
  translationError = "",
}) {
  const now = new Date().toISOString();

  // 文字数制限対応（Discordの埋め込みフィールドは1024文字まで）
  const maxLength = 1000;

  const truncatedOriginal =
    originalDiff.length > maxLength
      ? originalDiff.substring(0, maxLength) +
        "...\n\n*（内容が長いため省略されています）*"
      : originalDiff;

  let truncatedTranslated =
    translatedDiff.length > maxLength
      ? translatedDiff.substring(0, maxLength) +
        "...\n\n*（内容が長いため省略されています）*"
      : translatedDiff;

  // 翻訳エラーがある場合は追加
  if (translationError) {
    truncatedTranslated += translationError;
  }

  // コミットメッセージの短縮
  const shortCommitMessage =
    commitMessage.length > 100
      ? commitMessage.substring(0, 100) + "..."
      : commitMessage;

  const embed = {
    title: "🚀 Claude Code CHANGELOG 更新通知",
    description: `**コミット**: [${shortCommitMessage}](${commitUrl})`,
    color: 0x00ff88, // 明るい緑色
    fields: [],
    footer: {
      text: "Claude Code Changelog Monitor",
      icon_url: "https://github.com/anthropics.png",
    },
    timestamp: now,
    url: commitUrl,
  };

  // オリジナル（英語）フィールドを追加
  if (truncatedOriginal && truncatedOriginal.trim()) {
    embed.fields.push({
      name: "🇺🇸 Original (English)",
      value: "```\n" + truncatedOriginal + "\n```",
      inline: false,
    });
  }

  // 日本語翻訳フィールドを追加
  if (truncatedTranslated && truncatedTranslated.trim()) {
    embed.fields.push({
      name: "🇯🇵 日本語翻訳",
      value: truncatedTranslated,
      inline: false,
    });
  }

  // フィールドが空の場合のフォールバック
  if (embed.fields.length === 0) {
    embed.fields.push({
      name: "📝 更新情報",
      value:
        "CHANGELOGが更新されましたが、内容の取得に失敗しました。直接リポジトリをご確認ください。",
      inline: false,
    });
  }

  return embed;
}

// メイン実行
if (require.main === module) {
  sendDiscordNotification();
}

module.exports = { sendDiscordNotification };
