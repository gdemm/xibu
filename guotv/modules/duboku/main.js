const BASE = "https://www.dbku.tv";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";

const CATEGORIES = [
  { id: "21", name: "短剧" },
  { id: "2", name: "连续剧" },
  { id: "1", name: "电影" },
  { id: "4", name: "动漫" },
  { id: "3", name: "综艺" },
  { id: "13", name: "陆剧" },
  { id: "15", name: "日韩剧" },
  { id: "14", name: "台泰剧" },
];

function validCategory(category) {
  return category === "" || CATEGORIES.some(function (item) {
    return item.id === category;
  });
}

function fetchText(url, referer) {
  return host.fetchText({
    url: url,
    referer: referer || BASE + "/",
    userAgent: UA,
  }).body;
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

function episodeCount(remark) {
  const text = String(remark || "");
  const full = text.match(/全\s*(\d+)\s*集/);
  if (full) {
    return parseInt(full[1], 10) || 0;
  }
  const update = text.match(/(\d+)\s*集/);
  return update ? parseInt(update[1], 10) || 0 : 0;
}

function makeDrama(sourceId, title, cover, remark) {
  const drama = {
    id: host.dramaId(sourceId),
    source: host.source,
    sourceId: sourceId,
    title: title || "短剧",
    name: title || "短剧",
    desc: remark || "",
    intro: remark || "",
    cover: cover || "",
    coverUrl: cover || "",
    remark: remark || "",
  };
  const total = episodeCount(remark);
  if (total > 0) {
    drama.totalEpisode = total;
  }
  return drama;
}

function parseList(html) {
  const items = [];
  const seen = {};
  const blockPattern = /<li[^>]*>([\s\S]*?)<\/li>/g;
  let block;
  while ((block = blockPattern.exec(html)) !== null) {
    const inner = block[1];
    const link = inner.match(/href="\/voddetail\/(\d+)\.html"/);
    if (!link) {
      continue;
    }
    const id = link[1];
    if (seen[id]) {
      continue;
    }
    let title = "";
    const titleAttr = inner.match(/title="([^"]*)"/);
    if (titleAttr) {
      title = cleanText(titleAttr[1]);
    }
    if (!title) {
      const textLink = inner.match(/href="\/voddetail\/\d+\.html"[^>]*>([\s\S]*?)<\/a>/);
      if (textLink) {
        title = cleanText(textLink[1]);
      }
    }
    const coverMatch = inner.match(/data-original="([^"]*)"/) || inner.match(/<img[^>]*src="([^"]*)"/);
    const cover = coverMatch ? decodeEntities(coverMatch[1]) : "";
    let remark = "";
    const remarkMatch = inner.match(/<span class="pic-text[^"]*">([\s\S]*?)<\/span>/);
    if (remarkMatch) {
      remark = cleanText(remarkMatch[1]);
    }
    seen[id] = true;
    items.push(makeDrama(id, title, cover, remark));
  }
  return items;
}

function categoryPageUrl(categoryId, page) {
  return BASE + "/vodshow/" + categoryId + "--------" + page + "---.html";
}

function catalogPage(page, category) {
  if (!validCategory(category)) {
    throw new Error("独播库没有分类 " + category);
  }
  page = Math.max(1, parseInt(page, 10) || 1);
  const categoryId = category || "21";
  const html = fetchText(categoryPageUrl(categoryId, page), BASE + "/vodtype/" + categoryId + ".html");
  const items = parseList(html);
  let maxPage = 0;
  const pagePattern = new RegExp("/vodshow/" + categoryId + "--------(\\d+)---\\.html", "g");
  let match;
  while ((match = pagePattern.exec(html)) !== null) {
    const value = parseInt(match[1], 10) || 0;
    if (value > maxPage) {
      maxPage = value;
    }
  }
  return { items: items, hasMore: maxPage > page };
}

function search(page, query) {
  page = Math.max(1, parseInt(page, 10) || 1);
  const text = String(query || "").trim();
  if (text === "" || page > 1) {
    return { items: [], hasMore: false };
  }
  const url = BASE + "/vodsearch/-------------.html?wd=" + encodeURIComponent(text);
  return { items: parseList(fetchText(url, BASE + "/")), hasMore: false };
}

function parseChapters(html, sourceId) {
  const chapters = [];
  const seen = {};
  const routes = {};
  const pattern = /href="\/vodplay\/(\d+)-(\d+)-(\d+)\.html"[^>]*>([\s\S]*?)<\/a>/g;
  let match;
  while ((match = pattern.exec(html)) !== null) {
    if (match[1] !== sourceId) {
      continue;
    }
    const sid = match[2];
    const nid = parseInt(match[3], 10) || 0;
    if (nid <= 0 || seen[nid]) {
      continue;
    }
    seen[nid] = true;
    routes[String(nid)] = sid;
    const title = cleanText(match[4]) || "第" + nid + "集";
    chapters.push({
      id: host.chapterId(sourceId, String(nid)),
      source: host.source,
      title: title,
      currentEpisode: nid,
      pageUrl: BASE + "/vodplay/" + sourceId + "-" + sid + "-" + nid + ".html",
    });
  }
  chapters.sort(function (left, right) {
    return (parseInt(left.currentEpisode, 10) || 0) - (parseInt(right.currentEpisode, 10) || 0);
  });
  return { chapters: chapters, routes: routes };
}

function detail(sourceId) {
  sourceId = String(sourceId || "").trim();
  if (sourceId === "") {
    throw new Error("独播库剧集 ID 为空");
  }
  const pageUrl = BASE + "/voddetail/" + sourceId + ".html";
  const html = fetchText(pageUrl, BASE + "/");
  const titleMatch = html.match(/<h1[^>]*class="[^"]*title[^"]*"[^>]*>([\s\S]*?)<\/h1>/) || html.match(/<title>([\s\S]*?)<\/title>/);
  const title = titleMatch ? cleanText(titleMatch[1]).replace(/\s*线上看\s*-\s*独播库.*$/, "") : "";
  const thumbMatch = html.match(/<div[^>]*class="[^"]*myui-content__thumb[^"]*"[^>]*>([\s\S]*?)<\/div>/);
  const coverMatch = (thumbMatch && thumbMatch[1].match(/data-original="([^"]*)"/)) || html.match(/data-original="([^"]*)"/);
  const cover = coverMatch ? decodeEntities(coverMatch[1]) : "";
  const descMatch = html.match(/<meta[^>]*name="description"[^>]*content="([^"]*)"/);
  const desc = descMatch ? cleanText(descMatch[1]) : "";
  const parsed = parseChapters(html, sourceId);
  if (!parsed.chapters.length) {
    throw new Error("独播库未找到可播放的剧集");
  }
  host.cacheSet("routes:" + sourceId, JSON.stringify(parsed.routes), 0);
  const drama = makeDrama(sourceId, title, cover, "");
  if (desc) {
    drama.desc = desc;
    drama.intro = desc;
  }
  drama.totalEpisode = parsed.chapters.length;
  return { drama: drama, chapters: parsed.chapters };
}

function extractPlayerData(html) {
  let index = html.indexOf("var player_data");
  if (index < 0) {
    index = html.indexOf("var player_aaaa");
  }
  if (index < 0) {
    throw new Error("独播库播放页缺少播放配置");
  }
  const start = html.indexOf("{", index);
  const end = html.lastIndexOf("}", html.indexOf("</script>", start));
  if (start < 0 || end <= start) {
    throw new Error("独播库播放配置无效");
  }
  return JSON.parse(html.substring(start, end + 1));
}

function tryPlainUrl(value) {
  let text = String(value || "").trim();
  if (text.startsWith("//")) {
    text = "https:" + text;
  }
  if (/^https?:\/\//i.test(text)) {
    return text;
  }
  if (text.indexOf("%3A") >= 0 || text.indexOf("%3a") >= 0) {
    try {
      const decoded = decodeURIComponent(text);
      if (/^https?:\/\//i.test(decoded)) {
        return decoded;
      }
    } catch (error) {
    }
  }
  return "";
}

function decodePlayUrl(raw) {
  const text = String(raw || "").trim();
  if (text === "") {
    return "";
  }
  let result = tryPlainUrl(text);
  if (result) {
    return result;
  }
  try {
    result = tryPlainUrl(host.utf8Decode(host.base64Decode(text)));
    if (result) {
      return result;
    }
  } catch (error) {
  }
  try {
    result = tryPlainUrl(decodeURIComponent(text));
    if (result) {
      return result;
    }
  } catch (error) {
  }
  return "";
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

function chapterKeyOf(task) {
  const chapter = (task && task.chapter) || {};
  const chapterId = String(chapter.id || "");
  const parts = chapterId.split(":");
  if (parts.length >= 3) {
    return parts[2].trim();
  }
  const current = parseInt(chapter.currentEpisode, 10);
  if (current > 0) {
    return String(current);
  }
  const index = parseInt(task && task.index, 10);
  return String((index >= 0 ? index : 0) + 1);
}

function routeFor(sourceId, key) {
  const stored = host.cacheGet("routes:" + sourceId);
  if (stored) {
    try {
      const routes = JSON.parse(String(stored));
      if (routes[key]) {
        return String(routes[key]);
      }
    } catch (error) {
    }
  }
  try {
    const html = fetchText(BASE + "/voddetail/" + sourceId + ".html", BASE + "/");
    const pattern = new RegExp("/vodplay/" + sourceId + "-(\\d+)-" + key + "\\.html");
    const match = html.match(pattern);
    if (match) {
      return match[1];
    }
  } catch (error) {
  }
  return "1";
}

function resolveMedia(task) {
  const sourceId = sourceIdOf(task);
  if (sourceId === "") {
    throw new Error("独播库剧集 ID 为空");
  }
  const key = chapterKeyOf(task);
  const sid = routeFor(sourceId, key);
  const pageUrl = BASE + "/vodplay/" + sourceId + "-" + sid + "-" + key + ".html";
  const html = fetchText(pageUrl, BASE + "/voddetail/" + sourceId + ".html");
  const data = extractPlayerData(html);
  const mediaUrl = decodePlayUrl(data.url) || decodePlayUrl(data.url_next);
  if (mediaUrl === "") {
    throw new Error("独播库未解析到播放地址");
  }
  return { url: mediaUrl, referer: pageUrl };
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
