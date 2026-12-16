const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function req(options) {
  return new Promise((resolve) => {
    const start = Date.now();
    $httpClient.get({ timeout: 3500, ...options }, (error, response, data) => {
      resolve({
        ok: !error && !!response,
        status: response ? response.status : 0,
        data: String(data || ""),
        ms: Date.now() - start,
        error: error || "超时"
      });
    });
  });
}

(async () => {
  // 避开 Stash 刚启动/切节点瞬间的 network changed 断流窗口
  await sleep(1200);

  const [ipRes, gptRes, claudeRes] = await Promise.all([
    req({ url: "http://ip-api.com/json?lang=zh-CN" }),
    req({
      url: "https://ios.chat.openai.com/public-api/mobile/server_status/v1",
      headers: { "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)" }
    }),
    req({
      url: "https://claude.ai/login",
      headers: { "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)" }
    })
  ]);

  if (!ipRes.ok || !ipRes.data) {
    return $done({
      title: "AI 实测 · 节点无响应",
      content: `出口连接失败(${ipRes.error})\n请确认当前节点网络正常后再刷新`,
      icon: "exclamationmark.triangle.fill",
      "background-color": "#EA4335",
    });
  }

  let ipInfo = {};
  try { ipInfo = JSON.parse(ipRes.data); } catch (e) {}

  const gptStatus = !gptRes.ok ? "超时"
    : (gptRes.status === 200 && !gptRes.data.includes("unsupported_country")) ? "解锁"
    : `禁用(${gptRes.status})`;

  const claudeStatus = !claudeRes.ok ? "超时"
    : ((claudeRes.status === 200 || claudeRes.status === 302) && !claudeRes.data.includes("App unavailable")) ? "解锁"
    : `禁用(${claudeRes.status})`;

  const speedTag = ipRes.ms < 300 ? "极快" : ipRes.ms < 700 ? "流畅" : "偏慢";

  $done({
    title: `AI 实测 · ${ipInfo.countryCode || "未知"} · ${ipRes.ms}ms`,
    content: `${ipInfo.query || "未知IP"}\nGPT: ${gptStatus} (${gptRes.ms}ms) | Claude: ${claudeStatus} (${claudeRes.ms}ms)\n${ipInfo.city || ""} (${ipInfo.isp || ""}) · ${speedTag}`,
    icon: "checkmark.shield.fill",
    "background-color": "#4285F4",
  });
})();
