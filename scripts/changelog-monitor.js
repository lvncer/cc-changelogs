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

    const forceNotification = process.env.FORCE_NOTIFICATION === "true";
    if (forceNotification) {
      console.log("🧪 Force notification mode enabled - sending test notification");
      await sendTestNotification();
      return;
    }

    // 前回のコミットSHAを取得
    let lastCommitSha = null;
    if (fs.existsSync(LAST_SHA_FILE)) {
      lastCommitSha = fs.readFileSync(LAST_SHA_FILE, "utf8").trim();
    }
    console.log("📝 Last processed commit:", lastCommitSha || "None");

    // 最新のコミット情報を取得
    const latestCommitData = await getLatestCommitInfo();
    const latestCommitSha = latestCommitData.sha;

    console.log("🆕 Latest commit SHA:", latestCommitSha);
    console.log(
      "💬 Latest commit message:",
      latestCommitData.commit.message.split("\n")[0]
    );

    // 変更チェック
    if (latestCommitSha === lastCommitSha) {
      console.log("✅ No changes detected");
      setOutput("has_changes", "false");
      return;
    }

    // このコミットでCHANGELOG.mdが変更されているかチェック
    const hasChangelogChanges = await checkChangelogChanges(latestCommitSha);

    if (!hasChangelogChanges) {
      console.log("📝 Latest commit doesn't contain CHANGELOG.md changes");
      // SHAを更新（無限ループ防止）
      fs.writeFileSync(LAST_SHA_FILE, latestCommitSha);
      setOutput("has_changes", "false");
      return;
    }

    console.log("🚀 CHANGELOG.md has been updated in latest commit!");

    // コミット詳細は既に取得済み
    const commitData = latestCommitData;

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

async function getLatestCommitInfo() {
  const url = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/commits?per_page=1`;

  const headers = {
    "User-Agent": "claude-code-changelog-monitor",
    Accept: "application/vnd.github.v3+json",
  };

  // GitHub Tokenが利用可能な場合は追加（レート制限を緩和）
  if (process.env.GITHUB_TOKEN) {
    headers["Authorization"] = `token ${process.env.GITHUB_TOKEN}`;
  }

  const response = await fetch(url, { headers });

  if (!response.ok) {
    throw new Error(
      `GitHub API error: ${response.status} ${response.statusText}`
    );
  }

  const commits = await response.json();
  if (commits.length === 0) {
    throw new Error("No commits found in repository");
  }

  return commits[0]; // 最新のコミット
}

async function getChangelogContent() {
  const url = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/contents/${CHANGELOG_PATH}`;

  const headers = {
    "User-Agent": "claude-code-changelog-monitor",
    Accept: "application/vnd.github.v3+json",
  };

  // GitHub Tokenが利用可能な場合は追加（レート制限を緩和）
  if (process.env.GITHUB_TOKEN) {
    headers["Authorization"] = `token ${process.env.GITHUB_TOKEN}`;
  }

  const response = await fetch(url, { headers });

  if (!response.ok) {
    throw new Error(
      `GitHub API error: ${response.status} ${response.statusText}`
    );
  }

  return await response.json();
}

async function checkChangelogChanges(commitSha) {
  console.log(
    `🔍 Checking if commit ${commitSha.substring(
      0,
      7
    )} contains CHANGELOG.md changes...`
  );

  try {
    const url = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/commits/${commitSha}`;

    const headers = {
      "User-Agent": "claude-code-changelog-monitor",
      Accept: "application/vnd.github.v3+json",
    };

    if (process.env.GITHUB_TOKEN) {
      headers["Authorization"] = `token ${process.env.GITHUB_TOKEN}`;
    }

    const response = await fetch(url, { headers });

    if (!response.ok) {
      throw new Error(
        `GitHub API error: ${response.status} ${response.statusText}`
      );
    }

    const commit = await response.json();
    const files = commit.files || [];

    // CHANGELOG.md が変更されているかチェック
    const hasChanges = files.some(
      (file) =>
        file.filename === CHANGELOG_PATH ||
        file.filename.endsWith(`/${CHANGELOG_PATH}`)
    );

    console.log(`📊 Files changed in commit: ${files.length}`);
    if (hasChanges) {
      const changelogFile = files.find(
        (file) =>
          file.filename === CHANGELOG_PATH ||
          file.filename.endsWith(`/${CHANGELOG_PATH}`)
      );
      console.log(
        `📝 CHANGELOG.md changes: +${changelogFile.additions} -${changelogFile.deletions}`
      );
    }

    return hasChanges;
  } catch (error) {
    console.error("❌ Error checking changelog changes:", error);
    return false;
  }
}

async function getCommitDetails(sha) {
  const url = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/commits/${sha}`;

  const headers = {
    "User-Agent": "claude-code-changelog-monitor",
    Accept: "application/vnd.github.v3+json",
  };

  if (process.env.GITHUB_TOKEN) {
    headers["Authorization"] = `token ${process.env.GITHUB_TOKEN}`;
  }

  const response = await fetch(url, { headers });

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
    console.log("📋 First run: extracting latest changelog entry");
    const content = await getChangelogContent();
    const decoded = Buffer.from(content.content, "base64").toString("utf8");
    const lines = decoded.split("\n");

    // 最新のエントリを推測（## で始まる行から次の## まで）
    let firstSectionEnd = lines.findIndex(
      (line, index) =>
        index > 0 && line.startsWith("## ") && !line.includes("Unreleased")
    );

    // セクションが見つからない場合は最初の20行を返す
    if (firstSectionEnd === -1) {
      firstSectionEnd = Math.min(20, lines.length);
    }

    const latestEntry = lines.slice(0, firstSectionEnd);
    return latestEntry.join("\n").trim();
  }

  // 差分を取得
  console.log(
    `📊 Comparing ${oldSha.substring(0, 7)}...${newSha.substring(0, 7)}`
  );
  const url = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/compare/${oldSha}...${newSha}`;

  const headers = {
    "User-Agent": "claude-code-changelog-monitor",
    Accept: "application/vnd.github.v3+json",
  };

  if (process.env.GITHUB_TOKEN) {
    headers["Authorization"] = `token ${process.env.GITHUB_TOKEN}`;
  }

  const response = await fetch(url, { headers });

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
    console.log("📝 No CHANGELOG.md changes in this commit range");
    return null;
  }

  console.log(
    `📈 Found CHANGELOG.md changes: +${changelogFile.additions} -${changelogFile.deletions}`
  );

  // 追加行のみを抽出
  const addedLines = changelogFile.patch
    .split("\n")
    .filter((line) => line.startsWith("+") && !line.startsWith("+++"))
    .map((line) => line.substring(1))
    .filter((line) => line.trim().length > 0);

  return addedLines.join("\n");
}

async function sendTestNotification() {
  console.log("🧪 Sending test notification...");
  
  const testDiff = `## Test Notification

This is a test notification to verify the Discord webhook is working correctly.

### Changes:
- ✅ GitHub Actions output format updated to use $GITHUB_OUTPUT
- ✅ Monitoring logic improved
- ✅ Test notification feature added

Generated at: ${new Date().toISOString()}`;

  setOutput("has_changes", "true");
  setOutput("diff", testDiff);
  setOutput("commit_url", "https://github.com/anthropics/claude-code");
  setOutput("commit_message", "Test notification - System verification");
  
  console.log("✅ Test notification data prepared");
}

function setOutput(name, value) {
  const escapedValue = value.replace(/\n/g, "%0A").replace(/\r/g, "%0D");
  
  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${escapedValue}\n`);
  } else {
    console.log(`${name}=${escapedValue}`);
  }
}

// メイン実行
if (require.main === module) {
  monitorChangelog();
}

module.exports = { monitorChangelog };
