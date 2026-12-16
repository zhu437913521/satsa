const args = typeof $argument === "string"
  ? Object.fromEntries($argument.split("&").map(p => p.split("=")))
  : ($argument || {});

const GEMINI_API_KEY = args.key || "";
const MODEL = "gemini-3.5-flash-lite";

function getExitIP() {
  return new Promise((resolve, reject) => {
    $httpClient.get(
      {
        url: "https://ipwho.is/?lang=zh-CN",
        timeout: 8000,
      },
      (error, response, data) => {
        if (error || !data) reject("出口 IP 获取超时");
        else {
          try {
            const res = JSON.parse(data);
            if (!res.success) reject("IP 接口返回异常");
            else resolve({
              country: res.country,
              city: res.city,
              isp: res.connection?.isp || res.connection?.org || "未知运营商",
              type: res.type,
              query: res.ip
            });
          } catch (e) { reject("IP 数据解析失败"); }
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
    const prompt = `用极其精简的中文（严格40字以内，无换行无Markdown）点评此出口IP：说明地区、原生住宅还是机房、是否适合AI与流媒体。\n${JSON.stringify(ipInfo)}`;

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
        if (error || !data) { reject("Gemini 连接超时"); return; }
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
      title: `AI 诊断 · ${ipData.country}`,
      content: `${ipData.query} (${ipData.isp})\n${aiAdvice}`,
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
