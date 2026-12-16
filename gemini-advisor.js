const args = typeof $argument === "string"
  ? Object.fromEntries($argument.split("&").map(p => p.split("=")))
  : ($argument || {});

const GEMINI_API_KEY = args.key || "";
const MODEL = "gemini-3.5-flash-lite";

// 1. 实测出口 IP 与节点位置
function getExitIP() {
  return new Promise((resolve, reject) => {
    $httpClient.get(
      { url: "https://www.cloudflare.com/cdn-cgi/trace", timeout: 6000 },
      (error, response, data) => {
        if (error || !data) return reject(`IP请求失败: ${error || "超时"}`);
        try {
          const lines = Object.fromEntries(
            data.trim().split("\n").map(line => line.split("="))
          );
          resolve({
            ip: lines.ip || "未知IP",
            loc: lines.loc || "未知",
            colo: lines.colo || "未知"
          });
        } catch (e) {
          reject("出口数据解析失败");
        }
      }
    );
  });
}

// 2. 实测 ChatGPT 真实连通性（请求官方 ios.chat.openai.com 公开接口）
function probeChatGPT() {
  return new Promise((resolve) => {
    $httpClient.get(
      {
        url: "https://ios.chat.openai.com/public-api/mobile/server_status/v1",
        headers: { "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)" },
        timeout: 6000
      },
      (error, response, data) => {
        if (error || !response) return resolve("超时/不通");
        const status = response.status;
        const body = String(data || "");
        if (status === 200 && !body.includes("unsupported_country")) {
          resolve("解锁(200)");
        } else if (status === 403 || body.includes("unsupported_country")) {
          resolve("不支持/风控(403)");
        } else {
          resolve(`受限(${status})`);
        }
      }
    );
  });
}

// 3. 实测 Claude 真实连通性
function probeClaude() {
  return new Promise((resolve) => {
    $httpClient.get(
      {
        url: "https://claude.ai/login",
        headers: { "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)" },
        timeout: 6000
      },
      (error, response, data) => {
        if (error || !response) return resolve("超时/不通");
        const status = response.status;
        const body = String(data || "");
        if ((status === 200 || status === 302) && !body.includes("App unavailable")) {
          resolve("解锁(200)");
        } else {
          resolve(`不支持/拦截(${status})`);
        }
      }
    );
  });
}

// 4. 仅让 Gemini 根据实测数据进行客观总结
function askGemini(realReport) {
  return new Promise((resolve, reject) => {
    if (!GEMINI_API_KEY) return reject("未填入 Gemini API Key");

    const prompt = `根据以下真实网络探测结果，用极其精简的中文（严格35字以内，无换行无Markdown）做一句总结。严禁修改或编造实测状态：${JSON.stringify(realReport)}`;

    $httpClient.post(
      {
        url: `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${GEMINI_API_KEY}`,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.0, maxOutputTokens: 100 },
        }),
        timeout: 10000,
      },
      (error, response, data) => {
        if (error || !data) return reject(`Gemini连接失败: ${error || "超时"}`);
        try {
          const res = JSON.parse(data);
          if (res.error) return reject(`API错误: ${res.error.message}`);
          resolve((res.candidates?.[0]?.content?.parts?.[0]?.text || "无返回").trim());
        } catch (e) {
          reject("响应解析异常");
        }
      }
    );
  });
}

(async () => {
  try {
    // 并发执行真实探测
    const [ipData, gptStatus, claudeStatus] = await Promise.all([
      getExitIP(),
      probeChatGPT(),
      probeClaude()
    ]);

    const realReport = {
      地区: ipData.loc,
      机房: ipData.colo,
      ChatGPT实测: gptStatus,
      Claude实测: claudeStatus
    };

    const aiSummary = await askGemini(realReport);

    $done({
      title: `AI 实测 · ${ipData.loc} (${ipData.colo})`,
      content: `${ipData.ip}\nGPT: ${gptStatus} | Claude: ${claudeStatus}\n${aiSummary}`,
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
