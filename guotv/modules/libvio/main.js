const BASE = "https://www.libvio.cam";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

const CATEGORIES = [
  { id: "1", name: "电影" },
  { id: "2", name: "电视剧" },
  { id: "2~欧美", name: "欧美剧" },
  { id: "4", name: "动漫" },
  { id: "5", name: "综艺" },
  { id: "3", name: "纪录片" },
];

// 网盘线路不能在线播
const SKIP_FROM = { baidu: true, quark: true, uc: true, aliyun: true, xunlei: true, "115": true };

function validCategory(category) {
  if (category === "") {
    return true;
  }
  return CATEGORIES.some(function (item) {
    return item.id === String(category).split("?")[0];
  });
}

function cleanText(value) {
  return String(value || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function fetchText(url, referer) {
  let lastError;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return host.fetchText({ url: url, referer: referer || BASE + "/", userAgent: UA }).body;
    } catch (error) {
      lastError = error;
      if (attempt < 2) {
        host.sleep(600 * (attempt + 1));
      }
    }
  }
  throw lastError || new Error("LIBVIO 请求失败：" + url);
}

function makeDrama(sourceId, title, cover, remark) {
  return {
    id: host.dramaId(sourceId),
    source: host.source,
    sourceId: sourceId,
    title: title,
    name: title,
    desc: "",
    intro: "",
    cover: cover || "",
    coverUrl: cover || "",
    remark: remark || "",
  };
}

function parseList(html) {
  const items = [];
  const seen = {};
  const pattern = /<a class="stui-vodlist__thumb[^"]*" href="\/detail\/(\d+)\.html" title="([^"]*)" data-original="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g;
  let match;
  while ((match = pattern.exec(html)) !== null) {
    const id = match[1];
    if (seen[id]) {
      continue;
    }
    seen[id] = true;
    const remarkMatch = match[4].match(/<span class="pic-text[^"]*">([\s\S]*?)<\/span>/g);
    const remark = remarkMatch ? cleanText(remarkMatch[remarkMatch.length - 1]) : "";
    items.push(makeDrama(id, cleanText(match[2]), match[3].replace(/&amp;/g, "&"), remark));
  }
  return items;
}

function lastPage(html) {
  const match = html.match(/href="[^"]*?-(\d+)-*\.html"[^>]*>尾页</) || html.match(/[?&]page=(\d+)[^"]*"[^>]*>尾页</);
  return match ? parseInt(match[1], 10) || 1 : 1;
}

// 分类 id 形如「2」「2~欧美」，App 选了筛选时再接「?year=2026&by=time」
function parseCategory(category) {
  const text = String(category || "1");
  const bar = text.indexOf("?");
  const base = bar >= 0 ? text.slice(0, bar) : text;
  const query = {};
  if (bar >= 0) {
    text.slice(bar + 1).split("&").forEach(function (pair) {
      const eq = pair.indexOf("=");
      if (eq > 0) {
        query[decodeURIComponent(pair.slice(0, eq))] = decodeURIComponent(pair.slice(eq + 1));
      }
    });
  }
  const parts = base.split("~");
  return { type: parts[0] || "1", cls: parts[1] || "", year: /^\d{4}$/.test(query.year || "") ? query.year : "", by: /^(time|hits|score)$/.test(query.by || "") ? query.by : "" };
}

// 站点筛选地址：/show/类型-地区-排序-类别-语言-字母-等级-顺序-页码---年份.html
function showUrl(category, page) {
  const info = parseCategory(category);
  const fields = [info.type, "", info.by, info.cls ? encodeURIComponent(info.cls) : "", "", "", "", "", page > 1 ? String(page) : "", "", "", info.year];
  return BASE + "/show/" + fields.join("-") + ".html";
}

function yearOptions() {
  const now = new Date().getFullYear();
  const options = [{ id: "", name: "全部" }];
  for (let year = now; year >= now - 15; year--) {
    options.push({ id: String(year), name: String(year) });
  }
  return options;
}

const FILTERS = [
  { key: "by", name: "排序", options: [{ id: "time", name: "最新" }, { id: "hits", name: "人气" }, { id: "score", name: "评分" }] },
];

function categoryList() {
  const filters = [{ key: "year", name: "年份", options: yearOptions() }].concat(FILTERS);
  return CATEGORIES.map(function (item) {
    return { id: item.id, name: item.name, filters: filters };
  });
}

function catalogPage(page, category) {
  page = Math.max(1, parseInt(page, 10) || 1);
  const url = showUrl(category, page);
  const html = fetchText(url, BASE + "/");
  const items = parseList(html);
  return { items: items, page: page, hasMore: page < lastPage(html) };
}

function search(page, query) {
  page = Math.max(1, parseInt(page, 10) || 1);
  const keyword = String(query || "").trim();
  if (keyword === "") {
    return { items: [], page: page, hasMore: false };
  }
  const url = BASE + "/search/" + encodeURIComponent(keyword) + "----------" + (page > 1 ? page : "") + "---.html";
  let html = fetchText(url, BASE + "/");
  if (parseList(html).length === 0 && page === 1) {
    html = fetchText(BASE + "/search/-------------.html?wd=" + encodeURIComponent(keyword), BASE + "/");
  }
  const items = parseList(html);
  return { items: items, page: page, hasMore: page < lastPage(html) };
}

function parseDetail(html, sourceId) {
  const titleMatch = html.match(/<h1 class="title">([\s\S]*?)<\/h1>/) || html.match(/<title>([^<]*?)(?:高清)?\s*-\s*LIBVIO/);
  const title = titleMatch ? cleanText(titleMatch[1]).replace(/<span[\s\S]*$/, "") : "";
  const coverMatch = html.match(/class="stui-vodlist__thumb[^"]*"[^>]*data-original="([^"]*)"/) || html.match(/data-original="([^"]*)"/);
  const cover = coverMatch ? coverMatch[1].replace(/&amp;/g, "&") : "";
  const descMatch = html.match(/<span class="detail-content"[^>]*>([\s\S]*?)<\/span>/) || html.match(/<meta name="description" content="([^"]*)"/);
  const desc = descMatch ? cleanText(descMatch[1]) : "";

  // 按线路分组，每条线路一个列表
  const groups = [];
  const listPattern = /<h3 class="iconfont[^"]*">([\s\S]*?)<\/h3>[\s\S]*?<ul class="stui-content__playlist[^"]*">([\s\S]*?)<\/ul>/g;
  let block;
  while ((block = listPattern.exec(html)) !== null) {
    const name = cleanText(block[1]);
    const eps = [];
    const epPattern = new RegExp("href=\"/play/" + sourceId + "-(\\d+)-(\\d+)\\.html\">([\\s\\S]*?)</a>", "g");
    let ep;
    while ((ep = epPattern.exec(block[2])) !== null) {
      eps.push({ line: ep[1], nid: ep[2], title: cleanText(ep[3]) });
    }
    if (eps.length > 0) {
      groups.push({ name: name, line: eps[0].line, eps: eps });
    }
  }
  return { title: title, cover: cover, desc: desc, groups: groups };
}

function detail(sourceId) {
  sourceId = String(sourceId || "").trim();
  if (sourceId === "") {
    throw new Error("LIBVIO 剧集 ID 为空");
  }
  const pageUrl = BASE + "/detail/" + sourceId + ".html";
  const parsed = parseDetail(fetchText(pageUrl, BASE + "/"), sourceId);
  // 网盘线路标题一般含“网盘”，排在后面；在线线路优先
  const online = parsed.groups.filter(function (g) {
    return !/网盘|百度|夸克|UC|迅雷/.test(g.name);
  });
  const pool = online.length > 0 ? online : parsed.groups;
  if (pool.length === 0) {
    throw new Error("LIBVIO 未找到可播放的剧集");
  }
  let main = pool[0];
  pool.forEach(function (g) {
    if (g.eps.length > main.eps.length) {
      main = g;
    }
  });
  const lines = pool.map(function (g) {
    return g.line;
  });
  host.cacheSet("lines:" + sourceId, JSON.stringify(lines), 0);
  const chapters = main.eps.map(function (ep, index) {
    return {
      id: host.chapterId(sourceId, ep.nid),
      source: host.source,
      title: ep.title || "第" + ep.nid + "集",
      currentEpisode: index + 1,
      pageUrl: BASE + "/play/" + sourceId + "-" + main.line + "-" + ep.nid + ".html",
    };
  });
  const drama = makeDrama(sourceId, parsed.title, parsed.cover, "");
  drama.desc = parsed.desc;
  drama.intro = parsed.desc;
  drama.totalEpisode = chapters.length;
  return { drama: drama, chapters: chapters };
}

function sourceIdOf(task) {
  const dramaId = String((task && task.dramaId) || "");
  const colon = dramaId.indexOf(":");
  if (colon >= 0) {
    return dramaId.substring(colon + 1).trim();
  }
  const parts = String((task && task.chapter && task.chapter.id) || "").split(":");
  return parts.length >= 2 ? parts[1].trim() : "";
}

function nidOf(task) {
  const parts = String((task && task.chapter && task.chapter.id) || "").split(":");
  if (parts.length >= 3 && parts[2].trim() !== "") {
    return parts[2].trim();
  }
  const current = parseInt(task && task.chapter && task.chapter.currentEpisode, 10);
  return String(current > 0 ? current : 1);
}

function linesFor(sourceId) {
  try {
    const stored = host.cacheGet("lines:" + sourceId);
    if (stored) {
      const lines = JSON.parse(String(stored));
      if (lines && lines.length) {
        return lines;
      }
    }
  } catch (error) {
  }
  return ["4", "3", "7", "5", "1", "2"];
}

function playerData(html) {
  const match = html.match(/player_aaaa\s*=\s*(\{[\s\S]*?\})\s*<\/script>/);
  if (!match) {
    return null;
  }
  try {
    return JSON.parse(match[1]);
  } catch (error) {
    return null;
  }
}

// 播放器脚本只用到 CryptoJS 的 MD5、Utf8/Hex/Base64 和 AES-CBC 解密，这里用宿主函数实现同样的接口
function wordArray(bytes) {
  return {
    __bytes: bytes,
    sigBytes: bytes.length,
    toString: function (encoder) {
      return encoder && encoder.stringify ? encoder.stringify(this) : host.hexEncode(bytes);
    },
  };
}

function bytesOfWords(value) {
  if (value && value.__bytes) {
    return value.__bytes;
  }
  return host.utf8Encode(String(value));
}

function pkcs7Unpad(bytes) {
  const pad = bytes.length > 0 ? bytes[bytes.length - 1] : 0;
  if (pad < 1 || pad > 16 || pad > bytes.length) {
    return bytes;
  }
  return bytes.subarray ? bytes.subarray(0, bytes.length - pad) : bytes.slice(0, bytes.length - pad);
}

const CryptoShim = {
  MD5: function (value) {
    return wordArray(host.md5(bytesOfWords(value)));
  },
  enc: {
    Utf8: { parse: function (text) { return wordArray(host.utf8Encode(String(text))); }, stringify: function (wa) { return host.utf8Decode(bytesOfWords(wa)); } },
    Latin1: { parse: function (text) { const s = String(text); const out = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) { out[i] = s.charCodeAt(i) & 0xff; } return wordArray(out); }, stringify: function (wa) { const b = bytesOfWords(wa); let s = ""; for (let i = 0; i < b.length; i++) { s += String.fromCharCode(b[i]); } return s; } },
    Hex: { parse: function (text) { return wordArray(host.hexDecode(String(text))); }, stringify: function (wa) { return host.hexEncode(bytesOfWords(wa)); } },
    Base64: { parse: function (text) { return wordArray(host.base64Decode(String(text))); }, stringify: function (wa) { return host.base64Encode(bytesOfWords(wa)); } },
  },
  mode: { CBC: { name: "CBC" }, ECB: { name: "ECB" } },
  pad: { Pkcs7: { name: "Pkcs7" }, NoPadding: { name: "NoPadding" } },
  AES: {
    decrypt: function (cipherText, key, cfg) {
      cfg = cfg || {};
      if (!key || !key.__bytes || !cfg.iv) {
        throw new Error("LIBVIO 解密参数不支持");
      }
      const data = cipherText && cipherText.ciphertext ? bytesOfWords(cipherText.ciphertext) : host.base64Decode(String(cipherText));
      let plain = host.aesCbcDecrypt(key.__bytes, bytesOfWords(cfg.iv), data);
      if (cfg.padding !== CryptoShim.pad.NoPadding) {
        plain = pkcs7Unpad(new Uint8Array(plain));
      }
      return wordArray(plain);
    },
    encrypt: function () {
      throw new Error("LIBVIO 不支持加密");
    },
  },
  lib: { WordArray: { create: function (bytes) { return wordArray(new Uint8Array(bytes || [])); } } },
};

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function atobPolyfill(input) {
  const str = String(input).replace(/[\s=]+/g, "");
  let output = "";
  let buffer = 0;
  let bits = 0;
  for (let i = 0; i < str.length; i++) {
    const value = B64.indexOf(str.charAt(i));
    if (value < 0) {
      continue;
    }
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      output += String.fromCharCode((buffer >> bits) & 0xff);
    }
  }
  return output;
}

function btoaPolyfill(input) {
  const str = String(input);
  let output = "";
  for (let i = 0; i < str.length; i += 3) {
    const a = str.charCodeAt(i);
    const b = i + 1 < str.length ? str.charCodeAt(i + 1) : NaN;
    const c = i + 2 < str.length ? str.charCodeAt(i + 2) : NaN;
    const n = (a << 16) | ((b || 0) << 8) | (c || 0);
    output += B64.charAt((n >> 18) & 63) + B64.charAt((n >> 12) & 63) + (isNaN(b) ? "=" : B64.charAt((n >> 6) & 63)) + (isNaN(c) ? "=" : B64.charAt(n & 63));
  }
  return output;
}

function utf8Decode(bytes) {
  let out = "";
  let i = 0;
  while (i < bytes.length) {
    const c = bytes[i++];
    if (c < 0x80) {
      out += String.fromCharCode(c);
    } else if (c < 0xe0) {
      out += String.fromCharCode(((c & 0x1f) << 6) | (bytes[i++] & 0x3f));
    } else if (c < 0xf0) {
      out += String.fromCharCode(((c & 0x0f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f));
    } else {
      let cp = ((c & 0x07) << 18) | ((bytes[i++] & 0x3f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f);
      cp -= 0x10000;
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
    }
  }
  return out;
}

function TextDecoderPolyfill() {}
TextDecoderPolyfill.prototype.decode = function (input) {
  if (!input) {
    return "";
  }
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input.buffer || input);
  return utf8Decode(bytes);
};

function TextEncoderPolyfill() {}
TextEncoderPolyfill.prototype.encode = function (input) {
  const s = unescape(encodeURIComponent(String(input)));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) {
    out[i] = s.charCodeAt(i);
  }
  return out;
};

// 运行播放器页里的脚本：它会算签名并 POST 换取加密地址，再用页内 execB 解密
function smartPlay(playerHtml, vodId, referer) {
  const scripts = playerHtml.match(/<script type="text\/javascript">([\s\S]*?)<\/script>/g) || [];
  let code = "";
  scripts.forEach(function (s) {
    if (s.length > code.length) {
      code = s;
    }
  });
  code = code.replace(/^<script[^>]*>/, "").replace(/<\/script>$/, "");
  if (code.indexOf("execB") < 0) {
    throw new Error("LIBVIO 播放器页结构变了");
  }
  let captured = null;
  const never = { then: function () { return never; }, catch: function () { return never; }, finally: function () { return never; } };
  const noop = function () {};
  const element = { style: {}, appendChild: noop, addEventListener: noop, setAttribute: noop, classList: { add: noop, remove: noop } };
  function FakeArt() {
    this.on = noop;
    this.notice = {};
    this.plugins = {};
    this.template = {};
    this.events = {};
    this.storage = { get: noop, set: noop };
  }
  const env = {
    CryptoJS: CryptoShim,
    parent: { MacPlayer: { Id: vodId } },
    window: {},
    document: { getElementById: function () { return element; }, querySelector: function () { return element; }, createElement: function () { return element; }, addEventListener: noop, body: element },
    navigator: { userAgent: UA, language: "zh-CN" },
    localStorage: (function () { const store = {}; return { getItem: function (k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; }, setItem: function (k, v) { store[k] = String(v); }, removeItem: function (k) { delete store[k]; } }; })(),
    location: { hostname: "www.libvio.cam", host: "www.libvio.cam", protocol: "https:", href: referer },
    Artplayer: FakeArt,
    Hls: function () {},
    setTimeout: function (fn) { try { fn(); } catch (error) {} return 0; },
    setInterval: function () { return 0; },
    clearTimeout: noop,
    atob: atobPolyfill,
    btoa: btoaPolyfill,
    TextDecoder: TextDecoderPolyfill,
    TextEncoder: TextEncoderPolyfill,
    fetch: function (url, options) {
      captured = { url: String(url), options: options || {} };
      return never;
    },
  };
  env.window = env;
  env.self = env;
  env.top = env;
  env.globalThis = env;
  env.console = { log: noop, error: noop, warn: noop, info: noop, debug: noop };
  const names = Object.keys(env);
  const args = names.map(function (name) { return env[name]; });
  const runner = Function.apply(null, names.concat([code + "\n;return typeof execB === 'function' ? execB : null;"]));
  // 混淆代码会用 Function("return this")() 拿真正的全局对象，临时把环境挂上去，用完恢复
  const realGlobal = Function("return this")();
  const saved = {};
  names.forEach(function (name) {
    saved[name] = Object.prototype.hasOwnProperty.call(realGlobal, name) ? { v: realGlobal[name] } : null;
    realGlobal[name] = env[name];
  });
  try {
    return runSmartPlay(runner, env, args, () => captured, referer);
  } finally {
    names.forEach(function (name) {
      if (saved[name]) {
        realGlobal[name] = saved[name].v;
      } else {
        delete realGlobal[name];
      }
    });
  }
}

function runSmartPlay(runner, env, args, getCaptured, referer) {
  const execB = runner.apply(env, args);
  const captured = getCaptured();
  if (!execB) {
    throw new Error("LIBVIO 未找到解密函数");
  }
  if (!captured) {
    throw new Error("LIBVIO 未拿到取址请求");
  }
  const response = host.fetch({
    method: "POST",
    url: captured.url,
    headers: { "Content-Type": "application/json", Referer: referer, Origin: BASE, "User-Agent": UA },
    body: captured.options.body || "{}",
    timeoutMs: 15000,
  });
  const data = JSON.parse(response.body);
  if (!data || !data.url) {
    throw new Error("LIBVIO 取址失败");
  }
  const url = String(execB(data.url) || "");
  if (!/^https?:\/\//.test(url) || /notice\.libvio/.test(url)) {
    throw new Error("LIBVIO 这条线路没有片源");
  }
  return url;
}

function resolveLine(sourceId, line, nid) {
  const pageUrl = BASE + "/play/" + sourceId + "-" + line + "-" + nid + ".html";
  const data = playerData(fetchText(pageUrl, BASE + "/detail/" + sourceId + ".html"));
  if (!data || !data.url) {
    throw new Error("LIBVIO 播放页无地址");
  }
  if (SKIP_FROM[String(data.from || "")] || /^https?:\/\/pan\./.test(String(data.url))) {
    throw new Error("网盘线路");
  }
  let raw = String(data.url);
  if (String(data.encrypt) === "1") {
    raw = unescape(raw);
  } else if (String(data.encrypt) === "2") {
    raw = unescape(host.base64Decode(raw));
  }
  if (/\.(m3u8|mp4)(\?|$)/.test(raw)) {
    return { url: raw, referer: pageUrl };
  }
  const playerUrl = BASE + "/static/player/artplayer/?url=" + encodeURIComponent(raw) + "&next=";
  const playerHtml = fetchText(playerUrl, pageUrl);
  return { url: smartPlay(playerHtml, String(data.id || sourceId), playerUrl), referer: BASE + "/" };
}

function resolveMedia(task) {
  const sourceId = sourceIdOf(task);
  if (sourceId === "") {
    throw new Error("LIBVIO 剧集 ID 为空");
  }
  const nid = nidOf(task);
  const lines = linesFor(sourceId);
  let lastError;
  for (let i = 0; i < lines.length; i++) {
    try {
      return resolveLine(sourceId, lines[i], nid);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error("LIBVIO 未解析到播放地址");
}

module.exports = {
  validCategory: validCategory,
  categories: categoryList,
  catalogPage: catalogPage,
  search: search,
  detail: detail,
  resolveMedia: resolveMedia,
};
