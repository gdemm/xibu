const BASE = "https://www2.ikanbot.com";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";

const CATEGORIES = [
  { id: "1", name: "电影" },
  { id: "2", name: "剧集" },
  { id: "18", name: "动漫" },
  { id: "19", name: "综艺" },
  { id: "20", name: "纪录片" },
];

function validCategory(category) {
  return category === "" || CATEGORIES.some(function (item) {
    return item.id === category;
  });
}

function decodeEntities(text) {
  return String(text || "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, function (all, code) {
      return String.fromCharCode(parseInt(code, 10));
    });
}

function cleanText(value) {
  return decodeEntities(String(value || "").replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

function absoluteUrl(value) {
  let url = String(value || "").trim();
  if (url === "") {
    return "";
  }
  if (url.startsWith("//")) {
    return "https:" + url;
  }
  if (/^https?:\/\//i.test(url)) {
    return url;
  }
  return BASE + (url.charAt(0) === "/" ? "" : "/") + url;
}

function fetchPage(url, referer) {
  const request = {
    url: url,
    referer: referer || BASE + "/",
    userAgent: UA,
  };
  if (url.indexOf("https://www2.ikanbot.com") === 0) {
    request.mirrors = [url.replace("https://www2.ikanbot.com", "https://www.ikanbot.com")];
  }
  return host.fetchText(request);
}

function makeDrama(sourceId, title, cover, desc) {
  return {
    id: host.dramaId(sourceId),
    source: host.source,
    sourceId: sourceId,
    title: title || "影视",
    name: title || "影视",
    desc: desc || "",
    intro: desc || "",
    cover: cover || "",
    coverUrl: cover || "",
  };
}

function parseList(html) {
  const items = [];
  const seen = {};
  const pattern = /<a[^>]*href="\/play\/(\d+)"[^>]*>([\s\S]*?)<\/a>/g;
  let match;
  while ((match = pattern.exec(html)) !== null) {
    const id = match[1];
    if (seen[id]) {
      continue;
    }
    const block = match[2];
    const altMatch = block.match(/alt="([^"]*)"/);
    let title = altMatch ? cleanText(altMatch[1]) : "";
    if (!title) {
      const paragraph = block.match(/<p[^>]*>([\s\S]*?)<\/p>/);
      title = paragraph ? cleanText(paragraph[1]) : "";
    }
    if (!title) {
      title = cleanText(block);
    }
    const coverMatch = block.match(/data-src="([^"]*)"/) || block.match(/<img[^>]*src="([^"]*)"/);
    const cover = coverMatch ? decodeEntities(coverMatch[1]) : "";
    seen[id] = true;
    items.push(makeDrama(id, title, cover, ""));
  }
  return items;
}

function nextPageUrl(html) {
  const match = html.match(/<a[^>]*href="([^"]*)"[^>]*>\s*下一页\s*<\/a>/);
  return match ? decodeEntities(match[1]) : "";
}

function catalogPage(page, category) {
  if (!validCategory(category)) {
    throw new Error("爱看机器人没有分类 " + category);
  }
  page = Math.max(1, parseInt(page, 10) || 1);
  const categoryId = category || "";
  const url = BASE + "/category/" + categoryId + "?p=" + page;
  const html = fetchPage(url, BASE + "/category/").body;
  return { items: parseList(html), hasMore: nextPageUrl(html) !== "" };
}

function search(page, query) {
  const text = String(query || "").trim();
  if (text === "") {
    return { items: [], hasMore: false };
  }
  const target = Math.max(1, parseInt(page, 10) || 1);
  let url = BASE + "/search?q=" + encodeURIComponent(text);
  let html = fetchPage(url, BASE + "/search").body;
  for (let current = 1; current < target; current++) {
    const next = nextPageUrl(html);
    if (next === "") {
      return { items: [], hasMore: false };
    }
    url = absoluteUrl(next);
    html = fetchPage(url, BASE + "/search").body;
  }
  return { items: parseList(html), hasMore: nextPageUrl(html) !== "" };
}

function hiddenValue(html, id) {
  const pattern = new RegExp('id="' + id + '"[^>]*value="([^"]*)"');
  const match = html.match(pattern);
  return match ? decodeEntities(match[1]) : "";
}

function makeToken(currentId, token) {
  let remaining = String(token || "");
  const tail = String(currentId || "").slice(-4);
  const parts = [];
  for (let index = 0; index < tail.length; index++) {
    let value = parseInt(tail.charAt(index), 10);
    if (isNaN(value)) {
      value = 0;
    }
    const start = (value % 3) + 1;
    parts.push(remaining.substring(start, start + 8));
    remaining = remaining.substring(start + 8);
  }
  return parts.join("");
}

function parseEpisodes(value) {
  const episodes = [];
  const parts = String(value || "").split("#");
  for (let index = 0; index < parts.length; index++) {
    let part = parts[index].trim();
    if (part === "") {
      continue;
    }
    let name = "";
    let link = part;
    const split = part.indexOf("$");
    if (split >= 0) {
      name = part.substring(0, split).trim();
      link = part.substring(split + 1).trim();
    }
    if (!/^https?:\/\//i.test(link) && /^https?:\/\//i.test(name)) {
      const swap = name;
      name = link;
      link = swap;
    }
    if (!/^https?:\/\//i.test(link)) {
      continue;
    }
    episodes.push({ name: cleanText(name), url: link });
  }
  return episodes;
}

function episodesOfLine(line) {
  let resources = line.resData;
  if (typeof resources === "string") {
    try {
      resources = JSON.parse(resources);
    } catch (error) {
      return [];
    }
  }
  if (!resources || typeof resources.length !== "number") {
    return [];
  }
  let best = [];
  for (let index = 0; index < resources.length; index++) {
    const episodes = parseEpisodes(resources[index] && resources[index].url);
    if (episodes.length > best.length) {
      best = episodes;
    }
  }
  return best;
}

function hostnameOf(url) {
  try {
    return String(host.parseUrl(url).hostname || "");
  } catch (error) {
    const match = String(url).match(/^https?:\/\/([^\/]+)/i);
    return match ? match[1] : "";
  }
}

function hostScore(hostname) {
  const name = String(hostname || "").toLowerCase();
  if (name.indexOf("bfikuncdn") >= 0) {
    return 100;
  }
  if (name.indexOf("kuktxu") >= 0) {
    return 95;
  }
  if (name.indexOf("maowushi") >= 0) {
    return 90;
  }
  if (name.indexOf("ffzy") >= 0) {
    return 85;
  }
  if (name.indexOf("ryiplay") >= 0 || name.indexOf("ryplay") >= 0) {
    return 80;
  }
  if (name.indexOf("jisuzyv") >= 0 || name.indexOf("gsuus") >= 0 || name.indexOf("xluuss") >= 0) {
    return 70;
  }
  if (/^v\d+\./.test(name)) {
    return 10;
  }
  return 30;
}

function loadLines(html, sourceId) {
  const videoId = hiddenValue(html, "current_id") || sourceId;
  const token = hiddenValue(html, "e_token");
  const mtype = hiddenValue(html, "mtype") || "1";
  const apiUrl = BASE + "/api/getResN?videoId=" + encodeURIComponent(videoId) +
    "&mtype=" + encodeURIComponent(mtype) + "&token=" + encodeURIComponent(makeToken(videoId, token));
  const response = fetchPage(apiUrl, BASE + "/play/" + sourceId);
  let payload;
  try {
    payload = JSON.parse(response.body);
  } catch (error) {
    throw new Error("爱看机器人线路接口返回无效");
  }
  if (!payload || payload.state !== 1) {
    throw new Error("爱看机器人获取线路失败");
  }
  const list = (payload.data && payload.data.list) || [];
  const lines = [];
  for (let index = 0; index < list.length; index++) {
    const episodes = episodesOfLine(list[index]);
    if (episodes.length) {
      const hostname = hostnameOf(episodes[0].url);
      lines.push({ id: list[index].id, episodes: episodes, hostname: hostname, score: hostScore(hostname) });
    }
  }
  return lines;
}

function sortForDetail(lines) {
  lines.sort(function (left, right) {
    if (right.episodes.length !== left.episodes.length) {
      return right.episodes.length - left.episodes.length;
    }
    return right.score - left.score;
  });
  return lines;
}

function sortForResolve(lines) {
  lines.sort(function (left, right) {
    return right.score - left.score;
  });
  return lines;
}

function cachedLines(sourceId) {
  const raw = host.cacheGet("lines:" + sourceId);
  if (!raw) {
    return null;
  }
  try {
    const lines = JSON.parse(String(raw));
    return lines && typeof lines.length === "number" ? lines : null;
  } catch (error) {
    return null;
  }
}

function detail(sourceId) {
  sourceId = String(sourceId || "").trim();
  if (sourceId === "") {
    throw new Error("爱看机器人剧集 ID 为空");
  }
  const pageUrl = BASE + "/play/" + sourceId;
  const html = fetchPage(pageUrl, BASE + "/").body;
  const titleMatch = html.match(/<h2[^>]*class="[^"]*title[^"]*"[^>]*>([\s\S]*?)<\/h2>/) ||
    html.match(/<h1[^>]*id="video_title"[^>]*>([\s\S]*?)<\/h1>/);
  const title = titleMatch ? cleanText(titleMatch[1]) : "";
  if (title === "") {
    throw new Error("爱看机器人未找到该剧集");
  }
  const coverMatch = html.match(/<meta[^>]*property="og:image"[^>]*content="([^"]*)"/);
  const cover = coverMatch ? decodeEntities(coverMatch[1]) : "";
  const descMatch = html.match(/<meta[^>]*name="description"[^>]*content="([^"]*)"/);
  const desc = descMatch ? cleanText(descMatch[1]) : "";
  const lines = sortForDetail(loadLines(html, sourceId));
  if (!lines.length) {
    throw new Error("爱看机器人未找到可播放线路");
  }
  host.cacheSet("lines:" + sourceId, JSON.stringify(lines), 5 * 60 * 1000);
  const chosen = lines[0];
  const chapters = [];
  for (let index = 0; index < chosen.episodes.length; index++) {
    const episode = chosen.episodes[index];
    chapters.push({
      id: host.chapterId(sourceId, String(index + 1)),
      source: host.source,
      title: episode.name || "第" + (index + 1) + "集",
      currentEpisode: index + 1,
    });
  }
  const drama = makeDrama(sourceId, title, cover, desc);
  drama.totalEpisode = chapters.length;
  return { drama: drama, chapters: chapters };
}

function sourceIdOf(task) {
  const dramaId = String((task && task.dramaId) || "");
  const colon = dramaId.indexOf(":");
  if (colon >= 0) {
    return dramaId.substring(colon + 1).trim();
  }
  const chapterId = String((task && task.chapter && task.chapter.id) || "");
  const parts = chapterId.split(":");
  return parts.length >= 2 ? parts[1].trim() : "";
}

function episodeIndex(task) {
  let index = parseInt(task && task.index, 10);
  if (isNaN(index) || index < 0) {
    const current = parseInt(task && task.chapter && task.chapter.currentEpisode, 10);
    index = current > 0 ? current - 1 : 0;
  }
  return index;
}

function resolveMedia(task) {
  const sourceId = sourceIdOf(task);
  if (sourceId === "") {
    throw new Error("爱看机器人剧集 ID 为空");
  }
  const index = episodeIndex(task);
  const pageUrl = BASE + "/play/" + sourceId;
  let lines = cachedLines(sourceId);
  if (!lines) {
    const html = fetchPage(pageUrl, BASE + "/").body;
    lines = loadLines(html, sourceId);
  }
  if (!lines.length) {
    throw new Error("爱看机器人未找到可播放线路");
  }
  sortForResolve(lines);
  const variants = [];
  const seen = {};
  for (let line = 0; line < lines.length; line++) {
    const episode = lines[line].episodes[index];
    if (!episode || seen[episode.url]) {
      continue;
    }
    seen[episode.url] = true;
    variants.push(episode.url);
  }
  if (!variants.length) {
    throw new Error("该集没有可用的播放线路");
  }
  const media = { url: variants[0], referer: pageUrl };
  if (variants.length > 1) {
    media.variants = [];
    for (let index = 1; index < variants.length; index++) {
      media.variants.push({ url: variants[index], referer: pageUrl });
    }
  }
  return media;
}

module.exports = {
  validCategory: validCategory,
  categories: function () {
    return CATEGORIES;
  },
  catalogPage: catalogPage,
  search: search,
  detail: detail,
  resolveMedia: resolveMedia,
};
