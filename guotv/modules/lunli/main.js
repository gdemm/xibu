// 伦理片模块：聚合多个苹果 CMS 采集站的伦理片分类（adult 模块，受「隐藏限制级站源」开关控制）
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

const SOURCES = [
  { key: "gs", name: "光速", api: "https://api.guangsuapi.com/api.php/provide/vod", types: [{ id: "25", name: "伦理片" }] },
  { key: "hh", name: "豪华", api: "https://hhzyapi.com/api.php/provide/vod", types: [{ id: "8", name: "伦理片" }] },
  { key: "js", name: "极速", api: "https://jszyapi.com/api.php/provide/vod", types: [{ id: "8", name: "伦理片" }] },
  { key: "md", name: "魔都", api: "https://caiji.moduapi.cc/api.php/provide/vod", types: [{ id: "39", name: "伦理片" }, { id: "6", name: "里番动漫" }] },
];

function sourceByKey(key) {
  for (let i = 0; i < SOURCES.length; i++) {
    if (SOURCES[i].key === key) return SOURCES[i];
  }
  return null;
}

function categoryList() {
  const list = [];
  SOURCES.forEach(function (src) {
    src.types.forEach(function (t) {
      list.push({ id: src.key + "~" + t.id, name: t.name + "·" + src.name });
    });
  });
  return list;
}

function validCategory(category) {
  if (category === "") return true;
  const base = String(category).split("?")[0];
  return categoryList().some(function (item) { return item.id === base; });
}

function fetchJson(url) {
  let lastError;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const body = host.fetchText({ url: url, userAgent: UA }).body;
      return JSON.parse(body);
    } catch (error) {
      lastError = error;
      if (attempt < 2) host.sleep(600 * (attempt + 1));
    }
  }
  throw lastError || new Error("请求失败：" + url);
}

function cleanText(value) {
  return String(value || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function makeDrama(src, vod) {
  const sourceId = src.key + "~" + vod.vod_id;
  const title = cleanText(vod.vod_name);
  return {
    id: host.dramaId(sourceId),
    source: host.source,
    sourceId: sourceId,
    title: title,
    name: title,
    desc: cleanText(vod.vod_content || vod.vod_blurb || ""),
    intro: cleanText(vod.vod_content || vod.vod_blurb || ""),
    cover: vod.vod_pic || "",
    coverUrl: vod.vod_pic || "",
    remark: cleanText(vod.vod_remarks || vod.vod_year || ""),
  };
}

function catalogPage(page, category) {
  page = Math.max(1, parseInt(page, 10) || 1);
  const base = String(category || "").split("?")[0];
  const parts = base.split("~");
  const src = sourceByKey(parts[0]) || SOURCES[0];
  const typeId = parts[1] || src.types[0].id;
  const data = fetchJson(src.api + "?ac=videolist&t=" + typeId + "&pg=" + page);
  const list = data.list || [];
  return {
    items: list.map(function (vod) { return makeDrama(src, vod); }),
    page: page,
    hasMore: page < (parseInt(data.pagecount, 10) || 1),
  };
}

function search(page, query) {
  page = Math.max(1, parseInt(page, 10) || 1);
  const keyword = String(query || "").trim();
  if (keyword === "") return { items: [], page: page, hasMore: false };
  const items = [];
  const seen = {};
  let hasMore = false;
  let ok = 0;
  SOURCES.forEach(function (src) {
    try {
      const data = fetchJson(src.api + "?ac=videolist&wd=" + encodeURIComponent(keyword) + "&pg=" + page);
      ok++;
      (data.list || []).forEach(function (vod) {
        // 只保留伦理/里番分类的结果，避免普通片混进来
        const typeIds = src.types.map(function (t) { return t.id; });
        if (typeIds.indexOf(String(vod.type_id)) < 0) return;
        const drama = makeDrama(src, vod);
        if (seen[drama.title]) return;
        seen[drama.title] = true;
        items.push(drama);
      });
      if (page < (parseInt(data.pagecount, 10) || 1)) hasMore = true;
    } catch (error) { /* 单个源失败不影响其他源 */ }
  });
  if (ok === 0) throw new Error("伦理片搜索：所有采集站都请求失败");
  return { items: items, page: page, hasMore: hasMore };
}

// 解析 vod_play_from / vod_play_url：线路 $$$ 分隔，集 # 分隔，集名$地址
function parsePlayGroups(vod) {
  const froms = String(vod.vod_play_from || "").split("$$$");
  const urls = String(vod.vod_play_url || "").split("$$$");
  const groups = [];
  urls.forEach(function (block, gi) {
    const eps = [];
    block.split("#").forEach(function (part) {
      const dollar = part.indexOf("$");
      if (dollar < 0) return;
      const name = part.slice(0, dollar).trim();
      const url = part.slice(dollar + 1).trim();
      if (/^https?:\/\//.test(url)) eps.push({ name: name, url: url });
    });
    if (eps.length > 0) groups.push({ from: froms[gi] || ("线路" + (gi + 1)), eps: eps });
  });
  return groups;
}

// 优先 m3u8 直出线路，集数多的优先
function pickGroup(groups) {
  let best = null;
  groups.forEach(function (g) {
    const m3u8 = g.eps.some(function (ep) { return /\.m3u8(\?|$)/.test(ep.url); });
    const score = (m3u8 ? 10000 : 0) + g.eps.length;
    if (!best || score > best.score) best = { group: g, score: score };
  });
  return best ? best.group : null;
}

function fetchVod(src, vodId) {
  const data = fetchJson(src.api + "?ac=videolist&ids=" + encodeURIComponent(vodId));
  const vod = (data.list || [])[0];
  if (!vod) throw new Error("伦理片详情为空");
  return vod;
}

function detail(sourceId) {
  const parts = String(sourceId || "").split("~");
  const src = sourceByKey(parts[0]);
  if (!src || !parts[1]) throw new Error("伦理片剧集 ID 无效");
  const vod = fetchVod(src, parts[1]);
  const group = pickGroup(parsePlayGroups(vod));
  if (!group) throw new Error("伦理片未找到可播放的线路");
  host.cacheSet("play:" + sourceId, JSON.stringify(group.eps.map(function (ep) { return ep.url; })), 0);
  const chapters = group.eps.map(function (ep, index) {
    return {
      id: host.chapterId(sourceId, String(index + 1)),
      source: host.source,
      title: ep.name || ("第" + (index + 1) + "集"),
      currentEpisode: index + 1,
    };
  });
  const drama = makeDrama(src, vod);
  drama.totalEpisode = chapters.length;
  return { drama: drama, chapters: chapters };
}

function resolveMedia(task) {
  const dramaId = String((task && task.dramaId) || "");
  const colon = dramaId.indexOf(":");
  let sourceId = colon >= 0 ? dramaId.substring(colon + 1).trim() : "";
  const chapterParts = String((task && task.chapter && task.chapter.id) || "").split(":");
  if (!sourceId && chapterParts.length >= 2) sourceId = chapterParts[1].trim();
  let episode = parseInt(chapterParts.length >= 3 ? chapterParts[2] : "", 10);
  if (!episode) episode = parseInt(task && task.chapter && task.chapter.currentEpisode, 10) || 1;

  let urls = null;
  try {
    const cached = host.cacheGet("play:" + sourceId);
    if (cached) urls = JSON.parse(cached);
  } catch (error) { urls = null; }
  if (!urls || !urls[episode - 1]) {
    const parts = sourceId.split("~");
    const src = sourceByKey(parts[0]);
    if (!src || !parts[1]) throw new Error("伦理片剧集 ID 无效");
    const group = pickGroup(parsePlayGroups(fetchVod(src, parts[1])));
    if (!group) throw new Error("伦理片未找到可播放的线路");
    urls = group.eps.map(function (ep) { return ep.url; });
    host.cacheSet("play:" + sourceId, JSON.stringify(urls), 0);
  }
  const url = urls[episode - 1];
  if (!url) throw new Error("伦理片没有这一集");
  return { url: url };
}

module.exports = {
  validCategory: validCategory,
  categories: categoryList,
  catalogPage: catalogPage,
  search: search,
  detail: detail,
  resolveMedia: resolveMedia,
};
