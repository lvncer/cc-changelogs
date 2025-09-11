const fetch = require("node-fetch");
const fs = require("fs");

async function translateWithDeepL() {
  const apiKey = process.env.DEEPL_API_KEY;
  const originalText = process.env.CHANGELOG_DIFF;

  if (!apiKey) {
    console.error("❌ DEEPL_API_KEY environment variable is not set");
    process.exit(1);
  }

  if (!originalText || originalText.trim() === "") {
    console.log("📭 No content to translate");
    setOutput("translated", "");
    return;
  }

  console.log("🌏 Starting DeepL translation...");
  console.log("📝 Original text length:", originalText.length);

  try {
    // DeepL API URL (free版かpro版かを自動判定)
    const apiUrl = apiKey.endsWith(":fx")
      ? "https://api-free.deepl.com/v2/translate"
      : "https://api.deepl.com/v2/translate";

    console.log("🔗 Using DeepL API:", apiUrl);

    const response = await fetch(apiUrl, {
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
      const errorText = await response.text();
      console.error("❌ DeepL API Error Response:", errorText);

      if (response.status === 456) {
        throw new Error(
          "DeepL API quota exceeded. Please check your usage limits."
        );
      } else if (response.status === 403) {
        throw new Error(
          "DeepL API authentication failed. Please check your API key."
        );
      } else {
        throw new Error(
          `DeepL API error: ${response.status} ${response.statusText}`
        );
      }
    }

    const result = await response.json();

    if (!result.translations || result.translations.length === 0) {
      throw new Error("No translations returned from DeepL API");
    }

    const translatedText = result.translations[0].text;

    console.log("✅ Translation completed");
    console.log("📝 Translated text length:", translatedText.length);
    console.log("🇯🇵 Translated content:");
    console.log("─".repeat(50));
    console.log(translatedText);
    console.log("─".repeat(50));

    // GitHub Actionsの出力に設定
    setOutput("translated", translatedText);

    // 使用量情報をログ出力
    if (result.usage) {
      console.log(`📊 DeepL usage: ${result.usage.character_count} characters`);
    }

    // 翻訳品質のメタ情報
    if (result.translations[0].detected_source_language) {
      console.log(
        `🔍 Detected language: ${result.translations[0].detected_source_language}`
      );
    }
  } catch (error) {
    console.error("❌ Translation error:", error);
    console.log("🔄 Fallback: Using original English text");

    // エラー時は元のテキストを使用
    setOutput("translated", originalText);

    // エラー情報も追加で出力
    const fallbackMessage = `\n\n⚠️ **翻訳エラー**: ${error.message}\n上記は英語原文のままです。`;
    setOutput("translation_error", fallbackMessage);
  }
}

function setOutput(name, value) {
  // GitHub Actionsの出力形式（新形式）
  const fs = require("fs");
  const escapedValue = value.replace(/\n/g, "%0A").replace(/\r/g, "%0D");
  
  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${escapedValue}\n`);
  } else {
    console.log(`${name}=${escapedValue}`);
  }
}

// メイン実行
if (require.main === module) {
  translateWithDeepL();
}

module.exports = { translateWithDeepL };
