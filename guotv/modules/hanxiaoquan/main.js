const BASE = "https://www.jennyhow.com";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

const CATEGORIES = [
  { id: "1", name: "最新韩剧" },
  { id: "2", name: "韩国电影" },
  { id: "3", name: "韩国综艺" },
  { id: "4", name: "韩国动漫" },
];

const FETCH_ATTEMPTS = 9;

function validCategory(category) {
  if (category === "") {
    return true;
  }
  return CATEGORIES.some(function (item) {
    return item.id === category;
  });
}

function cleanText(value) {
  return String(value || "").replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
}

function fetchText(url, referer) {
  let lastError;
  for (let attempt = 0; attempt < FETCH_ATTEMPTS; attempt++) {
    try {
      return host.fetchText({
        url: url,
        referer: referer || BASE + "/",
        userAgent: UA,
      }).body;
    } catch (error) {
      lastError = error;
      if (attempt + 1 < FETCH_ATTEMPTS) {
        host.sleep(500 * (attempt + 1));
      }
    }
  }
  throw lastError || new Error("韩小圈请求失败： " + url);
}

function makeDrama(sourceId, title, cover) {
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
    remark: "",
  };
}

function categoryPageUrl(categoryId, page) {
  if (!page || page <= 1) {
    return BASE + "/hxq/" + categoryId + ".html";
  }
  return BASE + "/hxq/" + categoryId + "-" + page + ".html";
}

function parseList(html) {
  const items = [];
  const seen = {};
  const startPattern = /<div class="module-item">/g;
  let match;
  while ((match = startPattern.exec(html)) !== null) {
    const chunk = html.substring(match.index, match.index + 900);
    const link = chunk.match(/href="\/hanxiaoquan\/(\d+)\.html"/);
    if (!link) {
      continue;
    }
    const id = link[1];
    if (seen[id]) {
      continue;
    }
    const titleMatch = chunk.match(/title="([^"]*)"/);
    if (!titleMatch || cleanText(titleMatch[1]) === "") {
      continue;
    }
    const coverMatch = chunk.match(/data-src="([^"]*)"/) || chunk.match(/<img[^>]*src="([^"]*)"/);
    seen[id] = true;
    items.push(makeDrama(id, cleanText(titleMatch[1]), coverMatch ? coverMatch[1] : ""));
  }
  return items;
}

function maxPage(html, categoryId) {
  let maximum = 0;
  const pattern = new RegExp("/hxq/" + categoryId + "-(\\d+)\\.html", "g");
  let match;
  while ((match = pattern.exec(html)) !== null) {
    const value = parseInt(match[1], 10) || 0;
    if (value > maximum) {
      maximum = value;
    }
  }
  return maximum;
}

function catalogPage(page, category) {
  if (!validCategory(category)) {
    throw new Error("韩小圈没有分类 " + category);
  }
  page = Math.max(1, parseInt(page, 10) || 1);
  const categoryId = category || CATEGORIES[0].id;
  const html = fetchText(categoryPageUrl(categoryId, page));
  const items = parseList(html);
  const maximum = maxPage(html, categoryId);
  return { items: items, hasMore: maximum > page };
}

function categoryForSearch(query) {
  const categories = [];
  for (let index = 0; index < CATEGORIES.length; index++) {
    categories.push(CATEGORIES[index]);
  }
  return categories;
}

function search(page, query) {
  page = Math.max(1, parseInt(page, 10) || 1);
  const text = String(query || "").trim();
  if (text === "" || page > 1) {
    return { items: [], hasMore: false };
  }
  const normalized = text.toLowerCase().replace(/\s+/g, "");
  if (normalized === "") {
    return { items: [], hasMore: false };
  }
  const matches = [];
  const seen = {};
  const list = categoryForSearch(query);
  for (let outer = 0; outer < list.length && matches.length < 30; outer++) {
    for (let inner = 1; inner <= 1; inner++) {
      const html = fetchText(categoryPageUrl(list[outer].id, inner));
      const items = parseList(html);
      for (let index = 0; index < items.length; index++) {
        const drama = items[index];
        const title = drama.title.toLowerCase().replace(/\s+/g, "");
        if (title.indexOf(normalized) >= 0 && !seen[drama.sourceId]) {
          seen[drama.sourceId] = true;
          matches.push(drama);
        }
      }
    }
  }
  return {
    items: matches,
    hasMore: false,
    warning: "站内搜索被反爬拦截，已用分类列表本地匹配，结果可能不完整",
  };
}

function chapterLine(html) {
  const counts = {};
  const pattern = /href="\/play\/\d+-(\d+)-\d+\.html"/g;
  let match;
  while ((match = pattern.exec(html)) !== null) {
    const line = match[1];
    counts[line] = (counts[line] || 0) + 1;
  }
  let bestLine = "1";
  let bestCount = 0;
  for (const line in counts) {
    if (counts[line] > bestCount) {
      bestLine = line;
      bestCount = counts[line];
    }
  }
  return bestLine;
}

function parseDetail(html, sourceId, pageUrl) {
  const titleMatch = html.match(/<h1[^>]*class="[^"]*page-title[^"]*"[^>]*>([\s\S]*?)<\/h1>/)
    || html.match(/<meta property="og:title" content="([^"]*)"/);
  const title = titleMatch ? cleanText(titleMatch[1]).replace(/^《|》$/g, "") : "";
  const coverMatch = html.match(/<meta property="og:image" content="([^"]*)"/)
    || html.match(/data-src="([^"]*)"[^>]*>/);
  const cover = coverMatch ? coverMatch[1] : "";
  const descMatch = html.match(/<meta name="description" content="([^"]*)"/);
  const desc = descMatch ? cleanText(descMatch[1]).replace(/^[^剧情介绍：]*剧情介绍：/, "") : "";

  const line = chapterLine(html);
  const chapters = [];
  const seen = {};
  const pattern = new RegExp("href=\"/play/" + sourceId + "-(\\d+)-(\\d+)\\.html\"[^>]*>([\\s\\S]*?)</a>", "g");
  let match;
  while ((match = pattern.exec(html)) !== null) {
    if (match[1] !== line || seen[match[2]]) {
      continue;
    }
    seen[match[2]] = true;
    const nid = match[2];
    const episodeTitle = cleanText(match[3]) || "第" + (parseInt(nid, 10) + 1) + "集";
    chapters.push({
      id: host.chapterId(sourceId, nid),
      source: host.source,
      title: episodeTitle,
      currentEpisode: parseInt(nid, 10) + 1,
      pageUrl: BASE + "/play/" + sourceId + "-" + line + "-" + nid + ".html",
    });
  }
  chapters.sort(function (left, right) {
    return (parseInt(left.currentEpisode, 10) || 0) - (parseInt(right.currentEpisode, 10) || 0);
  });
  return { title: title, cover: cover, desc: desc, line: line, chapters: chapters, pageUrl: pageUrl };
}

function detail(sourceId) {
  sourceId = String(sourceId || "").trim();
  if (sourceId === "") {
    throw new Error("韩小圈剧集 ID 为空");
  }
  const pageUrl = BASE + "/hanxiaoquan/" + sourceId + ".html";
  const html = fetchText(pageUrl, BASE + "/");
  const parsed = parseDetail(html, sourceId, pageUrl);
  if (parsed.chapters.length === 0) {
    throw new Error("韩小圈未找到可播放的剧集");
  }
  host.cacheSet("line:" + sourceId, parsed.line, 0);
  const drama = makeDrama(sourceId, parsed.title, parsed.cover);
  if (parsed.desc) {
    drama.desc = parsed.desc;
    drama.intro = parsed.desc;
  }
  drama.totalEpisode = parsed.chapters.length;
  return { drama: drama, chapters: parsed.chapters };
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

function nidOf(task) {
  const chapterId = String((task && task.chapter && task.chapter.id) || "");
  const parts = chapterId.split(":");
  if (parts.length >= 3) {
    return parts[2].trim();
  }
  const current = parseInt(task && task.chapter && task.chapter.currentEpisode, 10);
  if (current > 0) {
    return String(current - 1);
  }
  const index = parseInt(task && task.index, 10);
  return String(index >= 0 ? index : 0);
}

function lineFor(sourceId) {
  const stored = host.cacheGet("line:" + sourceId);
  if (stored) {
    try {
      const line = String(stored).trim();
      if (line === "0" || line === "1") {
        return line;
      }
    } catch (error) {
    }
  }
  return "1";
}

function playNow(html) {
  const match = html.match(/var now="([^"]+)"/);
  return match ? match[1] : "";
}

function resolveMedia(task) {
  const sourceId = sourceIdOf(task);
  if (sourceId === "") {
    throw new Error("韩小圈剧集 ID 为空");
  }
  const nid = nidOf(task);
  const line = lineFor(sourceId);
  const referer = BASE + "/hanxiaoquan/" + sourceId + ".html";
  const pageUrl = BASE + "/play/" + sourceId + "-" + line + "-" + nid + ".html";
  const html = fetchText(pageUrl, referer);
  const mediaUrl = playNow(html) || (line === "1" ? "" : "");
  if (mediaUrl !== "") {
    return { url: mediaUrl, referer: pageUrl };
  }
  const otherLine = line === "1" ? "0" : "1";
  const otherUrl = BASE + "/play/" + sourceId + "-" + otherLine + "-" + nid + ".html";
  const otherHtml = fetchText(otherUrl, referer);
  const fallback = playNow(otherHtml);
  if (fallback === "") {
    throw new Error("韩小圈未解析到播放地址");
  }
  return { url: fallback, referer: otherUrl };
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
