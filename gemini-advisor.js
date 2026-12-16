const args = typeof $argument === "string"
  ? Object.fromEntries($argument.split("&").map(p => p.split("=")))
  : ($argument || {});

const GEMINI_API_KEY = args.key || "";
const MODEL = "gemini-3.5-flash-lite";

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

function askGemini(realReport, ipData, gpt, claude) {
  return new Promise((resolve) => {
    // 本地保底结论：万一 API 节点抽风或地区受限，直接用本地规则总结，绝不报错
    const fallbackText = `${ipData.loc}出口(${ipData.ms}ms)，GPT${gpt.status}，Claude${claude.status}。`;

    if (!GEMINI_API_KEY) return resolve(fallbackText);

    const prompt = `根据以下真实网络探测与延迟结果(单位ms)，用极其精简的中文（严格25字以内，完整一句话，无换行无Markdown）做总结，严禁修改或编造实测状态：${JSON.stringify(realReport)}`;

    $httpClient.post(
      {
        url: `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${GEMINI_API_KEY}`,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.0, maxOutputTokens: 200 },
        }),
        timeout: 8000,
      },
      (error, response, data) => {
        if (error || !data) return resolve(fallbackText);
        try {
          const res = JSON.parse(data);
          if (res.error) return resolve(fallbackText);
          const text = (res.candidates?.[0]?.content?.parts?.[0]?.text || "").trim();
          resolve(text || fallbackText);
        } catch (e) {
          resolve(fallbackText);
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

    const realReport = {
      地区: ipData.loc,
      机房: ipData.colo,
      出口延迟: `${ipData.ms}ms`,
      ChatGPT: `${gpt.status}(${gpt.ms}ms)`,
      Claude: `${claude.status}(${claude.ms}ms)`
    };

    const aiSummary = await askGemini(realReport, ipData, gpt, claude);

    $done({
      title: `AI 实测 · ${ipData.loc} (${ipData.colo}) · ${ipData.ms}ms`,
      content: `${ipData.ip}\nGPT: ${gpt.status} (${gpt.ms}ms) | Claude: ${claude.status} (${claude.ms}ms)\n${aiSummary}`,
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
