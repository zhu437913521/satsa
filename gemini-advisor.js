function getExitIP() {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    $httpClient.get(
      {
        url: "http://ip-api.com/json?lang=zh-CN",
        timeout: 8000
      },
      (error, response, data) => {
        const ms = Date.now() - start;
        if (error || !data) return reject(`IP超时(${ms}ms): ${error || "无响应"}`);
        try {
          const info = JSON.parse(data);
          resolve({
            ip: info.query || "未知IP",
            loc: info.countryCode || "未知",
            city: info.city || info.country || "未知",
            isp: info.isp || "未知运营商",
            ms
          });
        } catch (e) {
          reject("IP数据解析失败");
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
        timeout: 8000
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
        timeout: 8000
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
    const summary = `${ipData.city} (${ipData.isp}) · 响应${speedTag}`;

    $done({
      title: `AI 实测 · ${ipData.loc} · ${ipData.ms}ms`,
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
