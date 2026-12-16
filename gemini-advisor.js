function getExitIP() {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    $httpClient.get(
      { url: "https://www.cloudflare.com/cdn-cgi/trace", timeout: 5000 },
      (error, response, data) => {
        const ms = Date.now() - start;
        if (error || !data) return reject(`IP请求失败: ${error || "超时"}`);
        try {
          const lines = Object.fromEntries(
            data.trim().split("\n").map(line => line.split("="))
          );
          resolve({
            ip: lines.ip || "未知IP",
            loc: lines.loc || "未知",
            colo: lines.colo || "未知",
            ms
          });
        } catch (e) {
          reject("出口数据解析失败");
        }
      }
    );
  });
}

function probeChatGPT() {
  return new Promise((resolve) => {
    const start = Date.now();
    $httpClient.get(
      {
        url: "https://ios.chat.openai.com/public-api/mobile/server_status/v1",
        headers: { "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)" },
        timeout: 5000
      },
      (error, response, data) => {
        const ms = Date.now() - start;
        if (error || !response) return resolve({ status: "超时", ms });
        const status = response.status;
        const body = String(data || "");
        if (status === 200 && !body.includes("unsupported_country")) {
          resolve({ status: "解锁", ms });
        } else if (status === 403 || body.includes("unsupported_country")) {
          resolve({ status: "禁用(403)", ms });
        } else {
          resolve({ status: `受限(${status})`, ms });
        }
      }
    );
  });
}

function probeClaude() {
  return new Promise((resolve) => {
    const start = Date.now();
    $httpClient.get(
      {
        url: "https://claude.ai/login",
        headers: { "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)" },
        timeout: 5000
      },
      (error, response, data) => {
        const ms = Date.now() - start;
        if (error || !response) return resolve({ status: "超时", ms });
        const status = response.status;
        const body = String(data || "");
        if ((status === 200 || status === 302) && !body.includes("App unavailable")) {
          resolve({ status: "解锁", ms });
        } else {
          resolve({ status: `禁用(${status})`, ms });
        }
      }
    );
  });
}

(async () => {
  try {
    const ipData = await getExitIP();
    const gpt = await probeChatGPT();
    const claude = await probeClaude();

    const speedTag = ipData.ms < 300 ? "极快" : ipData.ms < 700 ? "流畅" : "偏慢";
    const summary = `${ipData.loc}机房(${ipData.colo}) · 响应${speedTag} · GPT${gpt.status} / Claude${claude.status}`;

    $done({
      title: `AI 实测 · ${ipData.loc} (${ipData.colo}) · ${ipData.ms}ms`,
      content: `${ipData.ip}\nGPT: ${gpt.status} (${gpt.ms}ms) | Claude: ${claude.status} (${claude.ms}ms)\n${summary}`,
      icon: "checkmark.shield.fill",
      "background-color": "#4285F4",
    });
  } catch (err) {
    $done({
      title: "AI 实测 · 异常",
      content: String(err),
      icon: "exclamationmark.triangle.fill",
      "background-color": "#EA4335",
    });
  }
})();
