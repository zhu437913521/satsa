const args = typeof $argument === "string"
  ? Object.fromEntries($argument.split("&").map(p => p.split("=")))
  : ($argument || {});

const GEMINI_API_KEY = args.key || "";
const MODEL = "gemini-3.5-flash-lite";

function getExitIP() {
  return new Promise((resolve, reject) => {
    $httpClient.get(
      {
        url: "https://www.cloudflare.com/cdn-cgi/trace",
        timeout: 6000,
      },
      (error, response, data) => {
        if (error || !data) {
          reject(`IP请求失败: ${error || "无响应"}`);
          return;
        }
        try {
          const lines = Object.fromEntries(
            data.trim().split("\n").map(line => line.split("="))
          );
          resolve({
            query: lines.ip || "未知IP",
            country: lines.loc || "未知地区",
            colo: lines.colo || "未知节点"
          });
        } catch (e) {
          reject("Cloudflare 数据解析失败");
        }
      }
    );
  });
}

function askGemini(ipInfo) {
  return new Promise((resolve, reject) => {
    if (!GEMINI_API_KEY) {
      reject("未填入 Gemini API Key");
      return;
    }
    const prompt = `用极其精简的中文（严格40字以内，无换行无Markdown）根据此出口信息点评节点质量：说明地区(loc)、接入数据中心(colo)及AI/流媒体适用性。\n${JSON.stringify(ipInfo)}`;

    $httpClient.post(
      {
        url: `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${GEMINI_API_KEY}`,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.2, maxOutputTokens: 120 },
        }),
        timeout: 10000,
      },
      (error, response, data) => {
        if (error || !data) { reject(`Gemini连接失败: ${error || "超时"}`); return; }
        try {
          const res = JSON.parse(data);
          if (res.error) { reject(`API错误: ${res.error.message}`); return; }
          resolve((res.candidates?.[0]?.content?.parts?.[0]?.text || "无返回").trim());
        } catch (e) { reject("响应解析异常"); }
      }
    );
  });
}

(async () => {
  try {
    const ipData = await getExitIP();
    const aiAdvice = await askGemini(ipData);
    $done({
      title: `AI 诊断 · ${ipData.country} (${ipData.colo})`,
      content: `${ipData.query}\n${aiAdvice}`,
      icon: "sparkles",
      "background-color": "#4285F4",
    });
  } catch (err) {
    $done({
      title: "AI 诊断 · 异常",
      content: String(err),
      icon: "exclamationmark.triangle.fill",
      "background-color": "#EA4335",
    });
  }
})();
