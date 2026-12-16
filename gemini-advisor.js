// 带自动重试的 HTTP 请求封装（专治切节点瞬间断流超时）
function fetchWithRetry(options, retries = 1, delayMs = 1500) {
  return new Promise((resolve) => {
    const attempt = (left) => {
      const start = Date.now();
      $httpClient.get(options, (error, response, data) => {
        const ms = Date.now() - start;
        if (!error && response && data !== undefined) {
          return resolve({ ok: true, response, data, ms });
        }
        if (left > 0) {
          return setTimeout(() => attempt(left - 1), delayMs);
        }
        resolve({ ok: false, error: error || "超时", response, data, ms });
      });
    };
    attempt(retries);
  });
}

async function getExitIP() {
  const res = await fetchWithRetry(
    { url: "http://ip-api.com/json?lang=zh-CN", timeout: 6000 },
    1,
    1500
  );
  if (!res.ok || !res.data) {
    throw new Error(`IP连接失败: ${res.error}`);
  }
  try {
    const info = JSON.parse(res.data);
    return {
      ip: info.query || "未知IP",
      loc: info.countryCode || "未知",
      city: info.city || info.country || "未知",
      isp: info.isp || "未知运营商",
      ms: res.ms
    };
  } catch (e) {
    throw new Error("IP数据解析失败");
  }
}

async function probeChatGPT() {
  const res = await fetchWithRetry(
    {
      url: "https://ios.chat.openai.com/public-api/mobile/server_status/v1",
      headers: { "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)" },
      timeout: 6000
    },
    1,
    1000
  );
  if (!res.ok || !res.response) return { status: "超时", ms: res.ms };
  const status = res.response.status;
  const body = String(res.data || "");
  if (status === 200 && !body.includes("unsupported_country")) {
    return { status: "解锁", ms: res.ms };
  } else if (status === 403 || body.includes("unsupported_country")) {
    return { status: "禁用(403)", ms: res.ms };
  } else {
    return { status: `受限(${status})`, ms: res.ms };
  }
}

async function probeClaude() {
  const res = await fetchWithRetry(
    {
      url: "https://claude.ai/login",
      headers: { "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)" },
      timeout: 6000
    },
    1,
    1000
  );
  if (!res.ok || !res.response) return { status: "超时", ms: res.ms };
  const status = res.response.status;
  const body = String(res.data || "");
  if ((status === 200 || status === 302) && !body.includes("App unavailable")) {
    return { status: "解锁", ms: res.ms };
  } else {
    return { status: `禁用(${status})`, ms: res.ms };
  }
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
      content: String(err.message || err),
      icon: "exclamationmark.triangle.fill",
      "background-color": "#EA4335",
    });
  }
})();
