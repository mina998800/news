/* ====== في لحظة — منطق الموقع ====== */
(function () {
"use strict";
const CFG = window.FILAHZA;
const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));

const store = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};

let items = [];
let sources = [];
let activeCat = "all";
let activeView = "home";
let query = "";
let hiddenSources = new Set(store.get("fl_hidden_sources", []));
let saved = store.get("fl_saved", {});
let lastSeenId = store.get("fl_last_seen", "");
let liveMap = {};

/* ---------- أدوات ---------- */
function hash(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) { h = ((h << 5) - h + str.charCodeAt(i)) | 0; }
  return "n" + Math.abs(h).toString(36);
}
function timeAgo(ts) {
  const d = Math.max(1, Math.floor((Date.now() - ts) / 60000));
  if (d < 60) return d === 1 ? "منذ دقيقة" : d === 2 ? "منذ دقيقتين" : d <= 10 ? `منذ ${d} دقائق` : `منذ ${d} دقيقة`;
  const h = Math.floor(d / 60);
  if (h < 24) return h === 1 ? "منذ ساعة" : h === 2 ? "منذ ساعتين" : h <= 10 ? `منذ ${h} ساعات` : `منذ ${h} ساعة`;
  const days = Math.floor(h / 24);
  return days === 1 ? "منذ يوم" : days === 2 ? "منذ يومين" : `منذ ${days} أيام`;
}
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg; t.hidden = false;
  clearTimeout(t._tm);
  t._tm = setTimeout(() => { t.hidden = true; }, 3200);
}
function esc(s) { const d = document.createElement("div"); d.textContent = s || ""; return d.innerHTML; }
const CAT_COLORS = { "مصر": "#22d3ee", "العالم": "#f0c83c", "اقتصاد": "#4ade80", "رياضة": "#fb923c", "تكنولوجيا": "#c084fc", "منوعات": "#f472b6" };

/* ---------- الانترو ---------- */
function setupIntro() {
  const intro = $("#intro"), video = $("#introVideo");
  const skip = new URLSearchParams(location.search).has("nointro") || sessionStorage.getItem("fl_intro_seen");
  if (skip) { intro.remove(); return; }
  intro.hidden = false;
  document.body.style.overflow = "hidden";
  let finished = false;
  const tickCover = $("#tickerCover"), titleCover = $("#titleCover");

  video.addEventListener("timeupdate", () => {
    const t = video.currentTime;
    tickCover.hidden = !(t < 7.7);
    titleCover.hidden = !(t >= 6.9);
  });
  function end() {
    if (finished) return; finished = true;
    sessionStorage.setItem("fl_intro_seen", "1");
    intro.style.transition = "opacity .6s"; intro.style.opacity = "0";
    setTimeout(() => { intro.remove(); document.body.style.overflow = ""; }, 620);
  }
  video.addEventListener("ended", end);
  $("#introSkip").addEventListener("click", end);
  $("#introSound").addEventListener("click", () => {
    video.muted = !video.muted;
    $("#introSound").textContent = video.muted ? "🔇 الصوت" : "🔊 الصوت";
    if (!video.muted) video.play().catch(() => {});
  });
  video.play().catch(() => {});
}

/* ---------- جلب الأخبار ---------- */
async function loadNews() {
  try {
    const r = await fetch(CFG.newsDataUrl + "?t=" + Date.now());
    const data = await r.json();
    liveMap = data.live || {};
    items = (data.items || []).map((it) => ({ ...it, id: hash(it.link || it.title) }));
    sources = [...new Set(items.map((i) => i.source))];
    $("#lastUpdated").textContent = data.updated ? "آخر تحديث: " + timeAgo(Date.parse(data.updated)) : "";
    notifyNew();
    renderAll();
  } catch (e) {
    $("#emptyState").hidden = false;
    $("#emptyState").textContent = "تعذر تحميل الأخبار حاليًا. حدّث الصفحة بعد قليل.";
  }
}
function notifyNew() {
  if (!items.length) return;
  const newest = items[0].id;
  if (lastSeenId && lastSeenId !== newest && document.visibilityState === "visible") {
    toast("🔴 خبر جديد: " + items[0].title.slice(0, 70));
  }
  lastSeenId = newest; store.set("fl_last_seen", newest);
}

/* ---------- الفلاتر ---------- */
function visibleItems() {
  return items.filter((it) =>
    !hiddenSources.has(it.source) &&
    (activeCat === "all" || it.category === activeCat) &&
    (!query || (it.title + " " + (it.summary || "")).includes(query))
  );
}
function renderCats() {
  const cats = ["all", ...new Set(items.map((i) => i.category))];
  $("#catPills").innerHTML = cats.map((c) =>
    `<button class="cat-pill ${c === activeCat ? "active" : ""}" data-cat="${esc(c)}">${c === "all" ? "الكل" : esc(c)}</button>`).join("");
  $$("#catPills .cat-pill").forEach((b) => b.addEventListener("click", () => { activeCat = b.dataset.cat; renderAll(); }));
}
function renderSources() {
  $("#srcChips").innerHTML = sources.map((s) =>
    `<button class="src-chip ${hiddenSources.has(s) ? "off" : ""}" data-src="${esc(s)}">${esc(s)}</button>`).join("");
  $$("#srcChips .src-chip").forEach((b) => b.addEventListener("click", () => {
    const s = b.dataset.src;
    hiddenSources.has(s) ? hiddenSources.delete(s) : hiddenSources.add(s);
    store.set("fl_hidden_sources", [...hiddenSources]);
    renderAll();
  }));
}

/* ---------- العرض ---------- */
function cardHTML(it, i) {
  const color = CAT_COLORS[it.category] || "#22d3ee";
  const fallback = `<div class="media-fallback" style="background:linear-gradient(135deg,${color}33,#0a141f)">${esc(it.source.slice(0, 2))}</div>`;
  const media = it.image
    ? fallback + `<img src="${esc(it.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">`
    : fallback;
  const isSaved = !!saved[it.id];
  return `<article class="news-card" style="animation-delay:${Math.min(i * 60, 600)}ms">
    <div class="card-media">${media}<span class="card-cat">${esc(it.category)}</span></div>
    <div class="card-body">
      <h3 class="card-title"><a href="${esc(it.link)}" target="_blank" rel="noopener">${esc(it.title)}</a></h3>
      <div class="card-meta"><span>${esc(it.source)}</span><span>${timeAgo(it.published)}</span></div>
      <div class="card-actions">
        <button data-act="share" data-id="${it.id}">🖼️ كارت شير</button>
        <button data-act="save" data-id="${it.id}" class="${isSaved ? "saved-on" : ""}">${isSaved ? "🔖 محفوظ" : "🔖 حفظ"}</button>
        <button data-act="open" data-id="${it.id}">↗ اقرأ</button>
      </div>
    </div>
  </article>`;
}
function renderHome() {
  const list = visibleItems();
  $("#emptyState").hidden = list.length > 0;
  if (!list.length) { $("#heroArea").innerHTML = ""; $("#newsGrid").innerHTML = ""; return; }
  const top = list[0];
  $("#heroArea").innerHTML = query || activeCat !== "all" ? "" : `
    <div class="hero" data-id="${top.id}">
      ${top.image ? `<img class="hero-img" src="${esc(top.image)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ""}
      <div class="hero-body">
        <span class="hero-badge">الخبر الأهم الآن</span>
        <h1>${esc(top.title)}</h1>
        <div class="hero-meta"><span>📰 ${esc(top.source)}</span><span>🕐 ${timeAgo(top.published)}</span></div>
      </div>
    </div>`;
  $("#newsGrid").innerHTML = list.slice(query || activeCat !== "all" ? 0 : 1, 60).map(cardHTML).join("");
  const hero = $(".hero");
  if (hero) hero.addEventListener("click", () => window.open(top.link, "_blank", "noopener"));
}
function renderSaved() {
  const list = Object.values(saved).sort((a, b) => b.published - a.published);
  $("#savedEmpty").hidden = list.length > 0;
  $("#savedGrid").innerHTML = list.map(cardHTML).join("");
}
function renderTicker() {
  const tops = items.filter((i) => !hiddenSources.has(i.source)).slice(0, 8);
  const html = tops.map((i) => `<span><a href="${esc(i.link)}" target="_blank" rel="noopener">${esc(i.title)}</a></span>`).join("");
  $("#breakingMove").innerHTML = html + html;
}
function renderAll() {
  renderCats(); renderSources(); renderTicker();
  if (activeView === "home") renderHome();
  if (activeView === "saved") renderSaved();
}

/* ---------- التنقل بين الأقسام ---------- */
function switchView(v) {
  activeView = v;
  ["home", "live", "saved", "subscribe"].forEach((x) => { $("#view-" + x).hidden = x !== v; });
  $$(".nav-link").forEach((a) => a.classList.toggle("active", a.dataset.view === v));
  $("#mainNav").classList.remove("open");
  if (v === "saved") renderSaved();
  if (v === "live" && !$("#liveTabs").children.length) setupLive();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

/* ---------- البث المباشر ---------- */
function setupLive() {
  const tabs = $("#liveTabs");
  tabs.innerHTML = CFG.liveChannels.map((c, i) =>
    `<button class="live-tab ${i === 0 ? "active" : ""}" data-i="${i}">📡 ${esc(c.name)}</button>`).join("");
  function show(i) {
    const c = CFG.liveChannels[i];
    $$(".live-tab").forEach((t, j) => t.classList.toggle("active", j === i));
    const yt = `<a class="yt-link" href="https://www.youtube.com/channel/${c.channelId}/live" target="_blank" rel="noopener">شاهد على يوتيوب ↗</a>`;
    const entry = liveMap[c.channelId];
    if (entry && entry.videoId) {
      $("#livePlayer").innerHTML =
        `<iframe src="https://www.youtube-nocookie.com/embed/${entry.videoId}?rel=0"
          title="بث مباشر ${esc(c.name)}" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>`;
      $("#liveMeta").innerHTML = `<b>📡 ${esc(c.name)} — بث مباشر</b> ${yt}`;
    } else {
      $("#livePlayer").innerHTML =
        `<div style="display:flex;align-items:center;justify-content:center;height:100%;color:#9db4cc;font-weight:700;text-align:center;padding:20px">البث المباشر لقناة ${esc(c.name)} متوقف حاليًا.<br>تقدر تتابعه من زر يوتيوب لو رجع.</div>`;
      $("#liveMeta").innerHTML = `<b>📡 ${esc(c.name)} — غير متاح حاليًا</b> ${yt}`;
    }
  }
  tabs.addEventListener("click", (e) => { const b = e.target.closest(".live-tab"); if (b) show(+b.dataset.i); });
  show(0);
}

/* ---------- الحفظ ---------- */
document.addEventListener("click", (e) => {
  const b = e.target.closest("button[data-act]");
  if (!b) return;
  const it = items.find((x) => x.id === b.dataset.id) || saved[b.dataset.id];
  if (!it) return;
  if (b.dataset.act === "open") window.open(it.link, "_blank", "noopener");
  if (b.dataset.act === "save") {
    if (saved[it.id]) { delete saved[it.id]; toast("اتشال من المحفوظات"); }
    else { saved[it.id] = it; toast("🔖 اتحفظ في أخبارك"); }
    store.set("fl_saved", saved); renderAll();
  }
  if (b.dataset.act === "share") openShare(it);
});

/* ---------- كارت المشاركة ---------- */
let shareItem = null;
function wrapText(ctx, text, maxW) {
  const words = (text || "").split(/\s+/), lines = [];
  let line = "";
  for (const w of words) {
    const test = line ? line + " " + w : w;
    if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = w; }
    else line = test;
  }
  if (line) lines.push(line);
  return lines.slice(0, 4);
}
async function drawShareCard(it) {
  await document.fonts.ready;
  const cv = $("#shareCanvas"), ctx = cv.getContext("2d");
  const W = cv.width, H = cv.height;
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, "#0e1c2c"); g.addColorStop(1, "#081220");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "rgba(34,211,238,.25)"; ctx.lineWidth = 2;
  for (let r = 260; r < 700; r += 110) { ctx.beginPath(); ctx.arc(W - 90, 90, r, 0, Math.PI * 2); ctx.stroke(); }
  ctx.direction = "rtl"; ctx.textAlign = "right";
  ctx.fillStyle = "#f0c83c"; ctx.font = "700 54px Amiri, serif";
  ctx.fillText("في لحظة", W - 60, 105);
  ctx.fillStyle = "#9db4cc"; ctx.font = "700 26px Cairo, sans-serif";
  ctx.fillText("الخبر في لحظة", W - 62, 150);
  ctx.fillStyle = "#f0c83c"; ctx.fillRect(W - 460, 185, 400, 4);
  const color = CAT_COLORS[it.category] || "#22d3ee";
  ctx.fillStyle = color;
  const catW = ctx.measureText(it.category).width + 56;
  ctx.beginPath(); ctx.roundRect(W - 60 - catW, 215, catW, 46, 10); ctx.fill();
  ctx.fillStyle = "#081220"; ctx.font = "800 26px Cairo, sans-serif";
  ctx.fillText(it.category, W - 88, 248);
  ctx.fillStyle = "#eef4fb"; ctx.font = "800 44px Cairo, sans-serif";
  const lines = wrapText(ctx, it.title, W - 140);
  lines.forEach((l, i) => ctx.fillText(l, W - 70, 340 + i * 62));
  ctx.fillStyle = "#9db4cc"; ctx.font = "700 28px Cairo, sans-serif";
  ctx.fillText(`📰 ${it.source}   •   ${timeAgo(it.published)}`, W - 70, H - 70);
  ctx.fillStyle = "rgba(240,200,60,.9)"; ctx.fillRect(0, H - 18, W, 18);
}
function openShare(it) {
  shareItem = it;
  $("#shareModal").hidden = false;
  drawShareCard(it);
}
$("#shareClose").addEventListener("click", () => { $("#shareModal").hidden = true; });
$("#shareModal").addEventListener("click", (e) => { if (e.target.id === "shareModal") $("#shareModal").hidden = true; });
$("#shareDownload").addEventListener("click", () => {
  const a = document.createElement("a");
  a.download = "fi-lahza-news.png";
  a.href = $("#shareCanvas").toDataURL("image/png");
  a.click();
});
$("#shareCopy").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(shareItem.link); toast("🔗 الرابط اتحفظ في الحافظة"); }
  catch (e) { toast("تعذر النسخ"); }
});
$("#shareNative").addEventListener("click", async () => {
  const cv = $("#shareCanvas");
  try {
    const blob = await new Promise((r) => cv.toBlob(r, "image/png"));
    const file = new File([blob], "fi-lahza.png", { type: "image/png" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: shareItem.title, text: shareItem.title + "\n" + shareItem.link });
    } else if (navigator.share) {
      await navigator.share({ title: shareItem.title, text: shareItem.title, url: shareItem.link });
    } else { toast("المشاركة غير مدعومة هنا، حمّل الصورة بدلًا منها"); }
  } catch (e) { /* ألغى المستخدم */ }
});

/* ---------- الاشتراك ---------- */
$("#subscribeForm").addEventListener("submit", async (e) => {
  const ep = CFG.newsletter.endpoint;
  if (!ep) return; // النموذج هيتبعت عادي لو مفيش endpoint
  e.preventDefault();
  const email = $("#subEmail").value.trim();
  if (!email) return;
  try {
    await fetch(ep, { method: "POST", mode: "no-cors", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "email=" + encodeURIComponent(email) });
    $("#subNote").textContent = "✅ تم الاشتراك! هيوصلك جديد الأخبار على بريدك.";
    $("#subEmail").value = "";
  } catch (err) { $("#subNote").textContent = "حصلت مشكلة، جرّب تاني."; }
});

/* ---------- الهيدر ---------- */
$("#themeToggle").addEventListener("click", () => {
  const cur = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = cur;
  $("#themeToggle").textContent = cur === "dark" ? "🌙" : "☀️";
  store.set("fl_theme", cur);
});
$("#menuToggle").addEventListener("click", () => $("#mainNav").classList.toggle("open"));
$("#mainNav").addEventListener("click", (e) => {
  const a = e.target.closest(".nav-link"); if (!a) return;
  e.preventDefault(); switchView(a.dataset.view);
});
$("#brandHome").addEventListener("click", (e) => { e.preventDefault(); switchView("home"); });
$("#srcPickerBtn").addEventListener("click", () => { const p = $("#srcPicker"); p.hidden = !p.hidden; });
let searchTm;
$("#searchInput").addEventListener("input", (e) => {
  clearTimeout(searchTm);
  searchTm = setTimeout(() => { query = e.target.value.trim(); if (activeView !== "home") switchView("home"); renderHome(); }, 250);
});

/* ---------- تشغيل ---------- */
const urlTheme = new URLSearchParams(location.search).get("theme");
const savedTheme = urlTheme === "light" || urlTheme === "dark" ? urlTheme : store.get("fl_theme", "dark");
document.documentElement.dataset.theme = savedTheme;
$("#themeToggle").textContent = savedTheme === "dark" ? "🌙" : "☀️";
setupIntro();
loadNews().then(() => {
  const h = location.hash.replace("#", "");
  if (["live", "saved", "subscribe"].includes(h)) switchView(h);
  if (new URLSearchParams(location.search).has("sharetest") && items[0]) openShare(items[0]);
  if (new URLSearchParams(location.search).has("picker")) $("#srcPicker").hidden = false;
});
setInterval(loadNews, (CFG.refreshMinutes || 15) * 60000);
})();
