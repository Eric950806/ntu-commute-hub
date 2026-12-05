/**
 * NTU Campus Commute & Schedule Hub
 * React + Tailwind CSS + lucide-react，行動端優先。
 *
 * 資料說明：
 * - 校車時刻：臺大總務處「校區間交通車時刻表（115.02）」傅鐘 → 醫學院方向（真實）。
 * - YouBike：臺北市 YouBike 2.0 即時資料（每分鐘更新）；抓不到時（例如預覽環境）改用模擬資料。
 *   在 Vite 專案中請在 vite.config.js 加上 /youbike 代理（見 README）。
 * - 天氣、捷運、公車、人潮：模擬資料（之後可換成 中央氣象署 / TDX API）。
 *
 * 通勤規則（依專題設定）：
 * - 腳踏車只用在「出發地 → 車站」或同一校區內的移動，不會直接從校總區騎到醫學院。
 * - 下雨（降雨機率 > 60% 或手動切換成雨天）時，YouBike 停用，全部改成步行。
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle, ArrowUpDown, Crosshair, LocateFixed, Bike, Bus, CalendarDays, ChevronDown, ChevronRight, Clock,
  Cloud, CloudRain, Droplets, Footprints, MapPin, Minus, Moon, Navigation, Pencil, Plus, RefreshCw, Sun, X,
  Thermometer, Timer, TrainFront, Trash2, Umbrella, Users, Zap,
} from "lucide-react";

/* ============================== 基本資料 ============================== */

// 座標為約略位置，可自行修正
const NODES = [
  { id: "boya", name: "博雅教學館", campus: "main", lat: 25.0162, lon: 121.5383, bike: { station: "博雅館", cap: 30 } },
  { id: "putong", name: "普通教學館", campus: "main", lat: 25.0187, lon: 121.5368, bike: { station: "普通教學館", cap: 24 } },
  { id: "xinsheng", name: "新生教學館", campus: "main", lat: 25.0196, lon: 121.5345, bike: { station: "新生教學館", cap: 20 } },
  { id: "zonghe", name: "綜合教學館", campus: "main", lat: 25.0160, lon: 121.5410, bike: { station: "綜合教學館", cap: 26 } },
  { id: "gongtong", name: "共同教學館", campus: "main", lat: 25.0183, lon: 121.5392, bike: { station: "共同教學館", cap: 22 } },
  { id: "soclib", name: "社科圖", campus: "main", lat: 25.0147, lon: 121.5424, bike: { station: "社科院", cap: 28 } },
  { id: "mainlib", name: "總圖書館", campus: "main", lat: 25.0174, lon: 121.5405, bike: { station: "總圖", cap: 40 } },
  { id: "changxing", name: "長興 BOT", campus: "main", lat: 25.0137, lon: 121.5447, bike: { station: "長興宿舍", cap: 30 } },
  { id: "shuiyuan", name: "水源 BOT", campus: "main", lat: 25.0128, lon: 121.5302, bike: { station: "水源宿舍", cap: 32 } },
  { id: "ntuhE", name: "臺大醫院東址", campus: "med", lat: 25.0420, lon: 121.5190, bike: { station: "臺大醫院", cap: 30 } },
  { id: "ntuhW", name: "臺大醫院西址", campus: "med", lat: 25.0406, lon: 121.5172, bike: { station: "捷運臺大醫院站", cap: 36 } },
  { id: "medgym", name: "醫學院體育館", campus: "med", lat: 25.0396, lon: 121.5224, bike: { station: "醫學院", cap: 24 } },
  { id: "ph", name: "公衛學院", campus: "med", lat: 25.0391, lon: 121.5212, bike: { station: "公衛學院", cap: 20 } },
  { id: "pharm", name: "藥學專業學院", campus: "med", lat: 25.0401, lon: 121.5200, bike: { station: "基醫大樓", cap: 22 } },
];
const CAMPUS = { main: "校總區", med: "醫學院／城中" };
const nodeById = (id) => NODES.find((n) => n.id === id);

/* ---------- GPS 定位 ---------- */
const DEMO_POS = { lat: 25.0181, lon: 121.5360, acc: 30, demo: true }; // 示範位置：普通教學館與傅鐘之間
// 定位失敗的原因與解法
function geoHelp(code) {
  const inFrame = (() => { try { return window.self !== window.top; } catch { return true; } })();
  if (typeof window !== "undefined" && !window.isSecureContext)
    return "這個網址不能定位：瀏覽器只允許 https 或 http://localhost 使用定位。請在電腦上用 http://localhost:5173 開啟。";
  if (code === 1 && inFrame) return "這個預覽網頁不允許定位。請在 VS Code 用 npm run dev 開啟的網站（http://localhost:5173）使用。";
  if (code === 1) return "位置權限被拒絕。請點網址列左邊的圖示 →「位置」改成「允許」，再重新整理；Windows 也要在「設定 → 隱私權與安全性 → 位置」開啟位置服務。";
  if (code === 2) return "取得不到位置。桌機通常靠 Wi-Fi 定位，請確認 Windows 的位置服務已開啟、電腦有連 Wi-Fi。";
  if (code === 3) return "定位逾時。請確認位置服務已開啟後再試一次。";
  return "無法取得位置。";
}
function useGeo() {
  const [state, setState] = useState({ pos: null, status: "idle", msg: "" });
  const locate = useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setState({ pos: null, status: "error", msg: "這個瀏覽器不支援定位。" });
      return;
    }
    if (!window.isSecureContext) { setState({ pos: null, status: "error", msg: geoHelp(0) }); return; }
    setState((s) => ({ ...s, status: "loading", msg: "" }));
    const ok = (p) => setState({ pos: { lat: p.coords.latitude, lon: p.coords.longitude, acc: Math.round(p.coords.accuracy) }, status: "ok", msg: "" });
    const fail = (e) => setState({ pos: null, status: "error", msg: geoHelp(e && e.code) });
    try {
      // 先試高精度（手機 GPS）；桌機常會失敗或逾時，再改用一般精度（Wi-Fi 定位）
      navigator.geolocation.getCurrentPosition(ok, (e) => {
        if (e.code === 1) return fail(e);
        navigator.geolocation.getCurrentPosition(ok, fail, { enableHighAccuracy: false, timeout: 15000, maximumAge: 300000 });
      }, { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 });
    } catch { fail({ code: 1 }); }
  }, []);
  const useDemo = useCallback(() => setState({ pos: DEMO_POS, status: "ok", msg: "" }), []);
  return { ...state, locate, useDemo };
}
function gpsNode(pos) {
  const near = NODES.reduce((b, n) => (dist(pos, n) < dist(pos, b) ? n : b), NODES[0]);
  return { id: "gps", name: pos.demo ? "目前位置（示範）" : "目前位置", lat: pos.lat, lon: pos.lon, campus: near.campus,
    nearNode: near, offCampus: dist(pos, near) > 1500, bike: { station: "目前位置", cap: 0 } };
}

const POINTS = {
  fubell: { name: "傅鐘", lat: 25.0175, lon: 121.5370 },
  medStop: { name: "醫學院站", lat: 25.0399, lon: 121.5208 },
  gongguan: { name: "捷運公館站", lat: 25.0148, lon: 121.5343 },
  ntuhMrt: { name: "捷運臺大醫院站", lat: 25.0413, lon: 121.5163 },
};

// 校區間交通車（115.02）傅鐘 → 醫學院
const SHUTTLE = [
  { no: "R2", dep: "07:35", arr: "08:00" },
  { no: "R5", dep: "10:05", arr: "10:25" },
  { no: "R7", dep: "12:20", arr: "12:40" },
  { no: "R8", dep: "12:45", arr: "13:05" },
  { no: "R9", dep: "12:55", arr: "13:10" },
  { no: "R12", dep: "17:35", arr: "18:00" },
  { no: "R13", dep: "22:12", arr: "22:40" },
];

const SPEED = { walk: 75, bike: 220 };   // 公尺/分
const DETOUR = 1.3;                       // 實際路程 ÷ 直線距離
const BIKE_DOCK = 2;                      // 借車＋還車（分）
const MRT = { enter: 2, wait: 3, ride1: 7, transfer: 3, ride2: 2, exit: 1 }; // 公館→中正紀念堂→臺大醫院

/* ============================== 小工具 ============================== */

const pad = (n) => String(n).padStart(2, "0");
const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const toMin = (s) => { const [h, m] = s.split(":").map(Number); return h * 60 + m; };
const minOfDay = (d) => d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
const clock = (m) => { const x = ((Math.round(m) % 1440) + 1440) % 1440; return `${pad(Math.floor(x / 60))}:${pad(x % 60)}`; };
const ceil = (x) => Math.max(1, Math.ceil(x));
const fmtCountdown = (sec) => (sec <= 30 ? "進站中" : sec < 3600 ? `${Math.floor(sec / 60)} 分 ${pad(Math.floor(sec % 60))} 秒` : `${Math.floor(sec / 3600)} 小時 ${Math.floor((sec % 3600) / 60)} 分`);

function dist(a, b) {
  const R = 6371000, r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}
// 穩定的偽亂數（同一個種子每次結果一樣，畫面不會亂跳）
function seeded(seed) { let h = 2166136261; for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return ((h >>> 0) % 10000) / 10000; }

const store = {
  get(k, d) { try { const v = localStorage.getItem("ntuhub." + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem("ntuhub." + k, JSON.stringify(v)); } catch { /* 預覽環境可能不能存 */ } },
};

function useNow(ms = 1000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}

/* ============================== 模擬資料 ============================== */

function mockWeather(now, forceRain) {
  const h = now.getHours();
  const base = 19 + 5 * Math.sin(((h - 9) / 24) * 2 * Math.PI);
  const rainProb = forceRain === "rain" ? 80 : forceRain === "sun" ? 10 : Math.round(25 + 50 * seeded("rain" + now.toDateString() + Math.floor(h / 3)));
  const temp = Math.round(base * 10) / 10;
  return {
    districts: [{ name: "大安區", temp }, { name: "中正區", temp: Math.round((temp + 0.4) * 10) / 10 }],
    rainProb, feels: Math.round((temp + (rainProb > 60 ? -1.5 : 1.2)) * 10) / 10,
    humidity: Math.round(65 + rainProb / 4), raining: rainProb > 60,
  };
}

/* ---------- YouBike 2.0（臺北市即時資料） ---------- */
const YB_URLS = [
  "/youbike/v2/youbike_immediate.json", // Vite 代理（見 vite.config.js）
  "https://tcgbusfs.blob.core.windows.net/dotapp/youbike/v2/youbike_immediate.json",
];
const num = (v) => (v == null || v === "" ? null : Number(v));
// 新舊欄位名稱都支援（available_rent_bikes / sbi、latitude / lat …）
function normalizeYB(r) {
  const lat = num(r.latitude ?? r.lat), lon = num(r.longitude ?? r.lng);
  if (lat == null || lon == null) return null;
  const bikes = num(r.available_rent_bikes ?? r.sbi) ?? 0;
  const docks = num(r.available_return_bikes ?? r.bemp) ?? 0;
  return {
    id: String(r.sno), name: String(r.sna || "").replace(/^YouBike2\.0_/, ""), area: r.sarea || "", addr: r.ar || "",
    lat, lon, bikes, docks, total: num(r.total ?? r.Quantity ?? r.tot) ?? bikes + docks,
    active: String(r.act ?? "1") === "1", updated: r.mday || r.updateTime || "",
  };
}
// 模擬站點：每個校園節點旁一站，外加捷運站旁
function mockStations(now) {
  const slot = Math.floor(now.getTime() / 120000); // 每 2 分鐘變一次
  const base = [
    ...NODES.map((n, i) => ({ id: "m" + n.id, name: n.bike.station + "（模擬）", lat: n.lat + 0.0006 * Math.sin(i), lon: n.lon + 0.0006 * Math.cos(i), cap: n.bike.cap })),
    { id: "mgg", name: "捷運公館站（模擬）", lat: 25.0152, lon: 121.5339, cap: 40 },
    { id: "mtpm", name: "捷運臺大醫院站（模擬）", lat: 25.0418, lon: 121.5160, cap: 36 },
  ];
  return base.map((b) => {
    const bikes = Math.round(b.cap * seeded(b.id + slot) * 0.9);
    return { id: b.id, name: b.name, area: "", addr: "", lat: b.lat, lon: b.lon, bikes, docks: b.cap - bikes, total: b.cap, active: true, updated: "" };
  });
}
function useYouBike() {
  const [state, setState] = useState({ stations: [], source: "loading", fetchedAt: null });
  const load = useCallback(async () => {
    for (const url of YB_URLS) {
      try {
        const res = await fetch(url, { cache: "no-store" });
        if (!res.ok) continue;
        const raw = await res.json();
        const list = (Array.isArray(raw) ? raw : raw.retVal ? Object.values(raw.retVal) : []).map(normalizeYB).filter(Boolean);
        if (list.length > 50) { setState({ stations: list, source: "live", fetchedAt: new Date() }); return; }
      } catch { /* 試下一個網址 */ }
    }
    setState({ stations: mockStations(new Date()), source: "mock", fetchedAt: new Date() });
  }, []);
  useEffect(() => { load(); const t = setInterval(load, 60000); return () => clearInterval(t); }, [load]);
  return { ...state, reload: load };
}
function nearbyStations(stations, p, radius) {
  return stations
    .map((s) => ({ ...s, d: dist(p, s) }))
    .filter((s) => s.d <= radius)
    .sort((a, b) => a.d - b.d);
}
const ybLevel = (s) => (!s.active ? "off" : s.bikes === 0 ? "empty" : s.bikes <= 3 ? "low" : "ok");
const YB_COLOR = {
  ok: { fill: "#16a34a", text: "text-emerald-700 dark:text-emerald-300", label: "車多" },
  low: { fill: "#d97706", text: "text-amber-700 dark:text-amber-300", label: "車少" },
  empty: { fill: "#b91c1c", text: "text-red-700 dark:text-red-300", label: "無車" },
  off: { fill: "#78716c", text: "text-stone-500", label: "暫停營運" },
};

/* ---------- 小地圖（OpenStreetMap 底圖 + SVG 標記，不需額外套件） ---------- */
const TILE = 256;
function project(lat, lon, z) {
  const sc = TILE * 2 ** z, r = (lat * Math.PI) / 180;
  return { x: ((lon + 180) / 360) * sc, y: ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * sc };
}
function MiniMap({ center, centerLabel, stations, radius, selected, onSelect }) {
  const [z, setZ] = useState(radius <= 300 ? 16 : 15); // 讓半徑圈放得進畫面
  const [tileErr, setTileErr] = useState(false);
  const W = 640, H = 380;
  const c = project(center.lat, center.lon, z);
  const xy = (p) => { const q = project(p.lat, p.lon, z); return [q.x - c.x + W / 2, q.y - c.y + H / 2]; };
  const ox = c.x - W / 2, oy = c.y - H / 2;
  const tiles = [];
  for (let tx = Math.floor(ox / TILE); tx <= Math.floor((ox + W) / TILE); tx++)
    for (let ty = Math.floor(oy / TILE); ty <= Math.floor((oy + H) / TILE); ty++) tiles.push([tx, ty]);
  const mpp = (156543.03 * Math.cos((center.lat * Math.PI) / 180)) / 2 ** z; // 每像素幾公尺
  const [cx, cy] = [W / 2, H / 2];
  const btn = "flex h-8 w-8 items-center justify-center rounded-lg bg-white text-stone-700 shadow ring-1 ring-stone-200 active:scale-95 dark:bg-stone-800 dark:text-stone-200 dark:ring-stone-700";
  return (
    <div className="relative overflow-hidden rounded-xl ring-1 ring-stone-200 dark:ring-stone-700">
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full touch-manipulation bg-stone-200 dark:bg-stone-800" role="img" aria-label={`${centerLabel}附近 YouBike 站點地圖`}>
        <g className="dark:opacity-60 dark:invert dark:hue-rotate-180">
          {!tileErr && tiles.map(([tx, ty]) => (
            <image key={`${z}-${tx}-${ty}`} href={`https://tile.openstreetmap.org/${z}/${tx}/${ty}.png`}
              x={tx * TILE - ox} y={ty * TILE - oy} width={TILE} height={TILE} onError={() => setTileErr(true)} />
          ))}
        </g>
        {tileErr && Array.from({ length: 9 }, (_, i) => (
          <g key={i} stroke="currentColor" className="text-stone-300 dark:text-stone-700">
            <line x1={i * 80} y1="0" x2={i * 80} y2={H} /><line x1="0" y1={i * 48} x2={W} y2={i * 48} />
          </g>
        ))}
        <circle cx={cx} cy={cy} r={radius / mpp} fill="#8b0000" fillOpacity="0.06" stroke="#8b0000" strokeDasharray="6 5" strokeWidth="1.5" />
        {stations.map((s) => {
          const [x, y] = xy(s), lv = ybLevel(s), on = selected === s.id;
          return (
            <g key={s.id} onClick={() => onSelect(s.id)} className="cursor-pointer">
              {on && <circle cx={x} cy={y} r="19" fill="none" stroke="#111827" strokeWidth="3" />}
              <circle cx={x} cy={y} r={on ? 15 : 13} fill={YB_COLOR[lv].fill} stroke="#fff" strokeWidth="2.5" />
              <text x={x} y={y + 4.5} textAnchor="middle" fontSize="13" fontWeight="700" fill="#fff">{s.active ? s.bikes : "–"}</text>
            </g>
          );
        })}
        <g pointerEvents="none">
          <path d={`M${cx} ${cy}l-11 -22a12 12 0 1 1 22 0z`} fill="#8b0000" stroke="#fff" strokeWidth="2.5" />
          <circle cx={cx} cy={cy - 27} r="4.5" fill="#fff" />
          <text x={cx} y={cy + 20} textAnchor="middle" fontSize="14" fontWeight="700" fill="#111827" stroke="#fff" strokeWidth="4" paintOrder="stroke">{centerLabel}</text>
        </g>
      </svg>
      <div className="absolute right-2 top-2 flex flex-col gap-1.5">
        <button aria-label="放大地圖" className={btn} onClick={() => setZ(Math.min(18, z + 1))}><Plus size={16} /></button>
        <button aria-label="縮小地圖" className={btn} onClick={() => setZ(Math.max(14, z - 1))}><Minus size={16} /></button>
      </div>
      <div className="absolute bottom-1 right-1.5 rounded bg-white/80 px-1.5 text-[10px] text-stone-600">
        {tileErr ? "底圖無法載入，只顯示相對位置" : "© OpenStreetMap contributors"}
      </div>
    </div>
  );
}

function YouBikeTab({ yb, raining, defaultPlace, geo }) {
  const [placeId, setPlaceId] = useState(() => store.get("ybPlace", defaultPlace));
  const [radius, setRadius] = useState(500);
  const [sel, setSel] = useState(null);
  useEffect(() => store.set("ybPlace", placeId), [placeId]);
  const center = placeId === "gps" && geo.pos ? gpsNode(geo.pos) : nodeById(placeId) || nodeById("putong");
  const pick = (v) => { if (v === "gps" && !geo.pos) geo.locate(); setPlaceId(v); };
  const list = nearbyStations(yb.stations, center, radius);
  useEffect(() => { setSel(null); }, [placeId]);
  const totalBikes = list.reduce((n, s) => n + (s.active ? s.bikes : 0), 0);
  const badge = yb.source === "live"
    ? <span className={`${chip} bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300`}>臺北市即時資料</span>
    : yb.source === "mock" ? <MockBadge /> : <span className={`${chip} bg-stone-100 text-stone-500 dark:bg-stone-800`}>讀取中…</span>;

  return (
    <Section title="YouBike 站點查詢" icon={Bike} right={badge}>
      <div className="mb-3 flex flex-wrap items-end gap-2">
        <Select label="查詢地點" value={placeId === "gps" ? "gps" : center.id} onChange={pick} gps />
        <div className="flex rounded-xl border border-stone-200 p-1 dark:border-stone-700">
          {[300, 500, 800].map((r) => (
            <button key={r} className={`rounded-lg px-2.5 py-1.5 text-sm ${radius === r ? "bg-stone-900 font-semibold text-white dark:bg-stone-100 dark:text-stone-900" : "text-stone-600 dark:text-stone-300"}`}
              onClick={() => setRadius(r)}>{r}m</button>
          ))}
        </div>
      </div>

      {placeId === "gps" && !geo.pos && (
        <p className="mb-3 text-sm text-amber-700 dark:text-amber-400">
          {geo.status === "loading" ? "定位中…" : geo.msg || "還沒取得位置。"}
          {geo.status !== "loading" && <button onClick={geo.useDemo} className="ml-2 font-semibold underline">使用示範位置</button>}
        </p>
      )}
      {raining && (
        <p className="mb-3 flex items-start gap-1.5 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
          <Umbrella size={16} className="mt-0.5 shrink-0" />下雨中，不建議騎乘；通勤導航已改成步行。
        </p>
      )}

      <MiniMap key={radius} center={center} centerLabel={center.name} stations={list} radius={radius} selected={sel} onSelect={setSel} />

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500 dark:text-stone-400">
        <span>{center.name} {radius} 公尺內 {list.length} 站，共 {totalBikes} 輛可借</span>
        <span className="flex items-center gap-2">
          {["ok", "low", "empty"].map((k) => (
            <span key={k} className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full" style={{ background: YB_COLOR[k].fill }} />{YB_COLOR[k].label}</span>
          ))}
        </span>
      </div>

      <div className="mt-3 space-y-2">
        {list.length === 0 && <p className="text-sm text-stone-500">這個範圍內沒有站點，試試放大範圍。</p>}
        {list.map((s) => {
          const lv = ybLevel(s), on = sel === s.id, pct = s.total ? s.bikes / s.total : 0;
          return (
            <button key={s.id} onClick={() => setSel(s.id)}
              className={`block w-full rounded-xl border p-3 text-left ${on ? "border-ntu bg-rose-50/60 dark:border-rose-500 dark:bg-rose-950/30" : "border-stone-200 dark:border-stone-700"}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-semibold text-stone-900 dark:text-stone-100">{s.name}</div>
                  <div className="text-xs text-stone-500 dark:text-stone-400">
                    {Math.round(s.d)} 公尺 · 步行約 {ceil((s.d * DETOUR) / SPEED.walk)} 分{s.addr && ` · ${s.addr}`}
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className={`text-lg font-black leading-tight ${YB_COLOR[lv].text}`}>{s.active ? `${s.bikes} 輛` : "暫停"}</div>
                  <div className="text-xs text-stone-500 dark:text-stone-400">{s.docks} 空位</div>
                </div>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-700">
                <div className="h-full rounded-full" style={{ width: `${Math.round(pct * 100)}%`, background: YB_COLOR[lv].fill }} />
              </div>
            </button>
          );
        })}
      </div>

      <div className="mt-3 flex items-center justify-between text-xs text-stone-500 dark:text-stone-400">
        <span>{yb.fetchedAt ? `更新於 ${hm(yb.fetchedAt)}，每分鐘自動更新` : ""}</span>
        <button onClick={yb.reload} className="flex items-center gap-1 rounded-lg px-2 py-1 hover:bg-stone-100 dark:hover:bg-stone-800">
          <RefreshCw size={13} />重新整理
        </button>
      </div>
    </Section>
  );
}

// 捷運：依現在時間產生「下一班」倒數（模擬班距）
function mockTrains(key, headwayMin, now) {
  const offset = Math.round(seeded(key) * headwayMin * 60);
  const t = Math.floor(now.getTime() / 1000);
  const period = headwayMin * 60;
  const first = period - ((t + offset) % period);
  return [first, first + period];
}

// 下一班「在 afterSec 秒之後」發車的車，距現在幾秒（模擬固定班距）
function nextDep(key, headwayMin, now, afterSec) {
  const [first] = mockTrains(key, headwayMin, now);
  const period = headwayMin * 60;
  return first >= afterSec ? first : first + Math.ceil((afterSec - first) / period) * period;
}

// 公車站牌：站名與停靠路線整理自臺北市公車動態資訊等公開資料（可能已異動），座標為約略位置。
// 班次為模擬；正式使用請改接 TDX 公車即時到站 API。
const BUS_STOPS = [
  // 校總區（routes 為空 = 路線資料待補，接 TDX 後會自動顯示）
  { id: "gg", name: "捷運公館站", campus: "main", road: "羅斯福路", lat: 25.0149, lon: 121.5345, routes: ["208", "251", "644", "648", "849", "849屈尺", "羅斯福路幹線", "1", "109", "207", "672", "673", "907", "綠11"] },
  { id: "gongguan", name: "公館", campus: "main", road: "羅斯福路", lat: 25.0131, lon: 121.5358, routes: [] },
  { id: "ntu", name: "臺大", campus: "main", road: "新生南路", lat: 25.0176, lon: 121.5342, routes: ["671", "0南", "52", "207", "251區", "253", "280", "284", "311", "643", "907", "松江新生幹線"] },
  { id: "gym", name: "臺大綜合體育館", campus: "main", road: "新生南路", lat: 25.0212, lon: 121.5345, routes: ["0南", "52", "109", "208區", "236區", "280", "284", "311", "643", "671", "907", "松江新生幹線"] },
  { id: "csie", name: "台大資訊大樓", campus: "main", road: "辛亥路", lat: 25.0196, lon: 121.5410, routes: ["298"] },
  { id: "cc", name: "臺大計資中心", campus: "main", road: "辛亥路", lat: 25.0199, lon: 121.5388, routes: [] },
  { id: "ntust", name: "臺灣科技大學", campus: "main", road: "基隆路", lat: 25.0131, lon: 121.5421, routes: [] },
  { id: "water", name: "自來水處(辛亥)", campus: "main", road: "辛亥路", lat: 25.0201, lon: 121.5460, routes: [] },
  { id: "cancer", name: "臺大癌醫", campus: "main", road: "長興街", lat: 25.0149, lon: 121.5455, routes: [] },
  { id: "cancerK", name: "臺大癌醫(基隆路)", campus: "main", road: "基隆路", lat: 25.0141, lon: 121.5470, routes: ["1", "207", "275", "650", "672", "673", "907"] },
  // 醫學院／城中
  { id: "renlin", name: "仁愛林森路口", campus: "med", road: "仁愛路", lat: 25.0392, lon: 121.5227, routes: ["15", "22", "37", "245", "295", "297", "671"] },
  { id: "renzhong", name: "仁愛中山路口", campus: "med", road: "仁愛路", lat: 25.0389, lon: 121.5196, routes: ["37", "245", "249", "263", "270", "621", "630", "650"] },
  { id: "hosp", name: "臺大醫院", campus: "med", road: "中山南路", lat: 25.0418, lon: 121.5185, routes: ["208", "648", "849", "849屈尺", "羅斯福路幹線", "15", "22", "37", "227", "615", "中山幹線"] },
  { id: "mrtHosp", name: "捷運台大醫院站", campus: "med", road: "公園路", lat: 25.0413, lon: 121.5163, routes: ["251", "644", "648", "2", "5", "18", "20", "37", "222", "227", "249", "261", "295", "604", "615", "621", "651", "中山幹線", "信義幹線"] },
  { id: "kainan", name: "開南中學", campus: "med", road: "林森南路", lat: 25.0428, lon: 121.5221, routes: ["208", "671", "295", "0南", "15", "22", "297"] },
  { id: "ckJinan", name: "成功中學(濟南)", campus: "med", road: "濟南路", lat: 25.0436, lon: 121.5232, routes: ["265", "297", "671"] },
  { id: "ckLinsen", name: "成功中學(林森)", campus: "med", road: "林森南路", lat: 25.0442, lon: 121.5224, routes: [] },
];
const BUS_SPEED = 230; // 公尺/分（含紅綠燈）
const busHeadway = (route) => 8 + Math.round(seeded("hw" + route) * 10); // 8–18 分一班
const busOut = (route, now) => seeded("oos" + route + now.getHours()) > 0.93;
function mockBusEta(stopId, route, now) {
  return busOut(route, now) ? null : mockTrains(stopId + route, busHeadway(route), now)[0];
}

// 交通站點人潮（模擬）：cap = 月台／站牌可容納人數；peak = 尖峰時刻（小時）
const STATION_SPOTS = [
  { id: "mrt-gg", type: "mrt", name: "捷運公館站", line: "松山新店線", color: "bg-emerald-600", cap: 900, peak: [8, 12.3, 17.6, 21.3] },
  { id: "mrt-cks", type: "mrt", name: "捷運中正紀念堂站（轉乘）", line: "松山新店線／淡水信義線", color: "bg-sky-600", cap: 1400, peak: [8.2, 12.5, 18] },
  { id: "mrt-ntuh", type: "mrt", name: "捷運臺大醫院站", line: "淡水信義線", color: "bg-red-600", cap: 1000, peak: [8.3, 12.2, 17.8] },
  ...BUS_STOPS.map((b) => ({ id: "bus-" + b.id, type: "bus", name: b.name + " 公車站", line: `${b.road}${b.routes.length ? " · " + b.routes.slice(0, 6).join("、") + (b.routes.length > 6 ? " 等" : "") : ""}`, cap: 45,
    peak: (b.campus === "main" ? [7.9, 12.2, 17.5] : [8.4, 12.6, 18]).map((h) => h + (seeded(b.id) - 0.5) * 0.6) })),
];
function mockCrowd(space, now) {
  const h = minOfDay(now) / 60;
  let p = 0.12;
  for (const pk of space.peak) p += 0.55 * Math.exp(-((h - pk) ** 2) / 2.2);
  p += (seeded(space.id + Math.floor(now.getTime() / 60000)) - 0.5) * 0.06;
  if (h < 7 || h > 22.5) p *= 0.3;
  return Math.max(0.03, Math.min(0.98, p));
}

/* ============================== 通勤計算 ============================== */

function walkLeg(a, b) {
  const m = dist(a, b) * DETOUR;
  return { mode: "walk", min: m / SPEED.walk, m };
}
// 「到車站」這一段：可以騎車（下雨時一律走路，騎車比較慢也改走路）
function accessLeg(a, b, useBike, raining) {
  const w = walkLeg(a, b);
  if (!useBike || raining) return w;
  const bm = w.m / SPEED.bike + BIKE_DOCK;
  return bm < w.min ? { mode: "bike", min: bm, m: w.m } : w;
}

// 產生從 from 到 to 的所有方案，t0 = 出發時刻（當日分鐘）
function planTrips(from, to, t0, { raining, shuttleDay }) {
  const out = [];
  const direct = walkLeg(from, to);
  const same = from.campus === to.campus;

  if (same || direct.m < 2500) {
    out.push({ id: "walk", label: "步行", icon: Footprints, min: direct.min, detail: `${Math.round(direct.m)} 公尺` });
  }
  if (same && !raining) {
    const bm = direct.m / SPEED.bike + BIKE_DOCK;
    out.push({ id: "bike", label: "YouBike", icon: Bike, min: bm, detail: `含借還車 ${BIKE_DOCK} 分` });
  }

  if (!same) {
    // 捷運：校總區 → 公館 → 中正紀念堂轉乘 → 臺大醫院（反方向也一樣算）
    const toMed = from.campus === "main";
    const [sa, sb] = toMed ? [POINTS.gongguan, POINTS.ntuhMrt] : [POINTS.ntuhMrt, POINTS.gongguan];
    for (const useBike of raining ? [false] : [false, true]) {
      const acc = accessLeg(from, sa, useBike, raining);
      if (useBike && acc.mode !== "bike") continue;
      const egr = walkLeg(sb, to);
      const ride = MRT.enter + MRT.wait + MRT.ride1 + MRT.transfer + MRT.ride2 + MRT.exit;
      out.push({
        id: "mrt-" + acc.mode, label: acc.mode === "bike" ? "YouBike＋捷運" : "捷運", icon: TrainFront,
        min: acc.min + ride + egr.min,
        detail: `${acc.mode === "bike" ? "騎" : "走"}到${sa.name} ${ceil(acc.min)} 分 → 中正紀念堂轉乘 → 走 ${ceil(egr.min)} 分`,
      });
    }
    // 校車（只有傅鐘 → 醫學院方向，上課日）
    if (toMed && shuttleDay) {
      const acc = accessLeg(from, POINTS.fubell, !raining, raining);
      const ready = t0 + acc.min + 1;
      const run = SHUTTLE.find((s) => toMin(s.dep) >= ready);
      if (run) {
        const egr = walkLeg(POINTS.medStop, to);
        out.push({
          id: "shuttle", label: `校車 ${run.no}`, icon: Bus,
          min: toMin(run.arr) + egr.min - t0,
          detail: `${acc.mode === "bike" ? "騎" : "走"}到傅鐘 ${ceil(acc.min)} 分 → ${run.dep} 發車 → 走 ${ceil(egr.min)} 分`,
          real: true,
        });
      }
    }
  }
  return out.sort((a, b) => a.min - b.min);
}

/* ---------- 門到門行程規劃（公車＋校車＋捷運＋步行／YouBike，依抵達時間排序） ---------- */
// 每段 leg：{ type: walk|bike|wait|bus|mrt|shuttle, text, start, end }（當日分鐘）
function planDoorToDoor(from, to, now, delayMin, { raining, shuttleDay, access, nearBikes }) {
  const t0 = minOfDay(now) + delayMin;
  const afterSec = (m) => (m - minOfDay(now)) * 60;      // 當日分鐘 → 距現在秒數
  const atSec = (sec) => minOfDay(now) + sec / 60;        // 距現在秒數 → 當日分鐘
  const bikeOK = access === "bike" && !raining;
  const out = [];
  const L = (type, text, start, end) => ({ type, text, start, end });

  // 1. 全程步行
  const w = walkLeg(from, to);
  out.push({ id: "walk", title: "全程步行", icon: Footprints, src: "est",
    legs: [L("walk", `步行到${to.name}（${Math.round(w.m)} 公尺，約 ${Math.round(w.m / 0.7).toLocaleString()} 步、${Math.round(w.min * 4.2)} 大卡）`, t0, t0 + w.min)] });

  // 2. 同校區：YouBike 直騎
  if (from.campus === to.campus && !raining) {
    const bm = w.m / SPEED.bike + BIKE_DOCK;
    out.push({ id: "bike", title: "YouBike", icon: Bike, src: "est", warn: nearBikes === 0 ? "出發地最近的站目前無車" : null,
      legs: [L("bike", `騎 YouBike 到${to.name}（含借還車 ${BIKE_DOCK} 分）`, t0, t0 + bm)] });
  }

  if (from.campus !== to.campus) {
    const toMed = from.campus === "main";
    const reach = (p, name) => {                            // 出發地 → 車站
      const a = accessLeg(from, p, bikeOK, raining);
      return { a, leg: L(a.mode, `${a.mode === "bike" ? "騎 YouBike" : "步行"}到${name}（${Math.round(a.m)} 公尺）`, t0, t0 + a.min) };
    };
    const bikeWarn = (a) => (a.mode === "bike" && nearBikes === 0 ? "出發地最近的站目前無車" : null);

    // 3. 校車（傅鐘 → 醫學院，官方時刻）
    if (toMed && shuttleDay) {
      const { a, leg } = reach(POINTS.fubell, "傅鐘校車站");
      const day = Math.floor(t0 / 1440) * 1440;            // 選了明天的時間時，班表往後推一天
      const run = SHUTTLE.find((x) => toMin(x.dep) + day >= leg.end + 1);
      if (run) {
        const e = walkLeg(POINTS.medStop, to), dep = toMin(run.dep) + day, arr = toMin(run.arr) + day;
        out.push({ id: "shuttle", title: `校車 ${run.no} 班`, icon: Bus, src: "real", warn: bikeWarn(a),
          latest: dep - 1 - a.min, note: "免費，須出示實體學生證",
          legs: [leg, L("wait", `傅鐘等校車 ${run.no} 班（${run.dep} 發車）`, leg.end, dep),
            L("shuttle", `搭校車到醫學院站`, dep, arr), L("walk", `步行到${to.name}（${Math.round(e.m)} 公尺）`, arr, arr + e.min)] });
      }
    }

    // 4. 捷運（公館 ↔ 中正紀念堂轉乘 ↔ 臺大醫院；或中正紀念堂出站步行）
    const cks = { name: "中正紀念堂", lat: 25.0327, lon: 121.5183 };
    const [s1, s2] = toMed ? [POINTS.gongguan, POINTS.ntuhMrt] : [POINTS.ntuhMrt, POINTS.gongguan];
    const k1 = toMed ? ["公館站往松山", 6] : ["臺大醫院站往象山", 5];
    const k2 = toMed ? ["中正紀念堂往淡水", 5] : ["中正紀念堂往新店", 6];
    {
      const { a, leg } = reach(s1, s1.name);
      const ready = leg.end + MRT.enter;
      const dep1 = atSec(nextDep(k1[0], k1[1], now, afterSec(ready)));
      const atCks = dep1 + (toMed ? MRT.ride1 : MRT.ride2);
      const line1 = toMed ? "松山新店線往松山" : "淡水信義線往象山";
      const base = [leg, L("wait", `進站候車（${clock(dep1)} 發車）`, leg.end, dep1), L("mrt", `${line1}到中正紀念堂`, dep1, atCks)];
      // 4a. 轉乘
      const dep2 = atSec(nextDep(k2[0], k2[1], now, afterSec(atCks + MRT.transfer)));
      const arr2 = dep2 + (toMed ? MRT.ride2 : MRT.ride1);
      const e2 = walkLeg(s2, to);
      out.push({ id: "mrt", title: "捷運（中正紀念堂轉乘）", icon: TrainFront, src: "mock", warn: bikeWarn(a), latest: dep1 - MRT.enter - a.min,
        legs: [...base, L("wait", `轉乘${toMed ? "淡水信義線往淡水" : "松山新店線往新店"}（${clock(dep2)} 發車）`, atCks, dep2),
          L("mrt", `搭到${s2.name.replace("捷運", "")}`, dep2, arr2),
          L("walk", `出站步行到${to.name}（${Math.round(e2.m)} 公尺）`, arr2, arr2 + MRT.exit + e2.min)] });
      // 4b. 中正紀念堂出站直接走（只算往醫學院）
      if (toMed) {
        const e3 = walkLeg(cks, to);
        out.push({ id: "mrt-cks", title: "捷運（中正紀念堂出站）", icon: TrainFront, src: "mock", warn: bikeWarn(a), latest: dep1 - MRT.enter - a.min,
          legs: [...base, L("walk", `出站步行到${to.name}（${Math.round(e3.m)} 公尺）`, atCks, atCks + MRT.exit + e3.min)] });
      }
    }

    // 5. 公車（模擬路線與班次）
    const boards = BUS_STOPS.filter((x) => x.campus === from.campus);
    const alights = BUS_STOPS.filter((x) => x.campus === to.campus);
    const best = {};
    for (const b of boards) for (const d of alights) for (const r of b.routes) {
      const base = r; // 區間車（如 208區）不一定開到全程，只配對完全相同的路線
      if (!d.routes.includes(r) || busOut(r, now)) continue;
      const { a, leg } = reach(b, `${b.name}站（${b.road}）`);
      const dep = atSec(nextDep(b.id + r, busHeadway(r), now, afterSec(leg.end)));
      const ride = (dist(b, d) * 1.35) / BUS_SPEED + 3;
      const e = walkLeg(d, to);
      const trip = { id: "bus-" + r, title: `公車 ${r}`, icon: Bus, src: "mock", warn: bikeWarn(a), latest: dep - a.min,
        legs: [leg, L("wait", `${b.name}站等 ${r}（${clock(dep)} 到站）`, leg.end, dep),
          L("bus", `搭 ${r} 到${d.name}站（${d.road}）`, dep, dep + ride), L("walk", `步行到${to.name}（${Math.round(e.m)} 公尺）`, dep + ride, dep + ride + e.min)] };
      const arr = trip.legs.at(-1).end;
      if (!best[base] || arr < best[base].legs.at(-1).end) best[base] = trip;
    }
    out.push(...Object.values(best));
  }

  return out
    .map((t) => {
      const arrive = t.legs.at(-1).end;
      const walkMin = t.legs.filter((l) => l.type === "walk").reduce((n, l) => n + l.end - l.start, 0);
      return { ...t, depart: t0, arrive, total: arrive - t0, walkMin };
    })
    .sort((a, b) => a.arrive - b.arrive || a.walkMin - b.walkMin);
}

// 給課表用：不依賴班次的估計時間（不含校車）
function estimateTravel(from, to, mode, raining) {
  const trips = planTrips(from, to, 0, { raining, shuttleDay: false });
  const want = mode === "bike" && !raining
    ? trips.filter((t) => t.id === "bike" || t.id === "mrt-bike")
    : trips.filter((t) => t.id === "walk" || t.id === "mrt-walk");
  return (want[0] || trips[0]);
}

/* ============================== UI 元件 ============================== */

const card = "rounded-2xl border border-stone-200 bg-white p-4 shadow-sm dark:border-stone-800 dark:bg-stone-900";
const chip = "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium";

function Section({ title, icon: Icon, right, children }) {
  return (
    <section className={card}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-bold text-stone-900 dark:text-stone-100">
          {Icon && <Icon size={18} className="text-ntu dark:text-rose-400" />}{title}
        </h2>
        {right}
      </div>
      {children}
    </section>
  );
}

function MockBadge({ real }) {
  return real
    ? <span className={`${chip} bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300`}>官方時刻</span>
    : <span className={`${chip} bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400`}>模擬資料</span>;
}

function Select({ label, value, onChange, gps }) {
  return (
    <label className="block min-w-0 flex-1">
      <span className="mb-1 block text-xs text-stone-500 dark:text-stone-400">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2.5 text-sm text-stone-900 outline-none focus:border-ntu dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100">
        {gps && <option value="gps">◎ 目前位置（GPS）</option>}
        {Object.entries(CAMPUS).map(([c, cname]) => (
          <optgroup key={c} label={cname}>
            {NODES.filter((n) => n.campus === c).map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
          </optgroup>
        ))}
      </select>
    </label>
  );
}

/* ---------- 天氣列 ---------- */
function WeatherBar({ w, forced, setForced }) {
  const Icon = w.raining ? CloudRain : w.rainProb > 35 ? Cloud : Sun;
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3 rounded-2xl bg-white/10 px-3 py-2.5 text-white">
        <Icon size={30} className="shrink-0" />
        <div className="grid flex-1 grid-cols-2 gap-x-3 text-sm sm:grid-cols-4">
          {w.districts.map((d) => (
            <div key={d.name}><span className="text-white/70">{d.name}</span> <b className="text-base">{d.temp}°</b></div>
          ))}
          <div className="flex items-center gap-1"><Droplets size={14} />降雨 <b>{w.rainProb}%</b></div>
          <div className="flex items-center gap-1"><Thermometer size={14} />體感 <b>{w.feels}°</b></div>
        </div>
      </div>
      {w.raining && (
        <div className="flex items-start gap-2 rounded-xl bg-amber-400 px-3 py-2 text-sm font-medium text-amber-950">
          <Umbrella size={18} className="mt-0.5 shrink-0" />
          <span>降雨警示：降雨機率 {w.rainProb}%。建議改搭公車／捷運並備傘，已停用 YouBike，相關路段改為步行。</span>
        </div>
      )}
      <div className="flex items-center gap-2 text-xs text-white/80">
        模擬天氣：
        {[["auto", "自動"], ["sun", "晴"], ["rain", "雨"]].map(([v, l]) => (
          <button key={v} onClick={() => setForced(v)}
            className={`rounded-full px-2.5 py-0.5 ${forced === v ? "bg-white text-ntu font-bold" : "bg-white/15"}`}>{l}</button>
        ))}
      </div>
    </div>
  );
}

/* ---------- 我的位置：最近的 YouBike／公車站／捷運站＋最快方式 ---------- */
const MRT_STATIONS = [
  { name: "捷運公館站", lat: 25.0148, lon: 121.5343 }, { name: "捷運台電大樓站", lat: 25.0207, lon: 121.5283 },
  { name: "捷運中正紀念堂站", lat: 25.0327, lon: 121.5183 }, { name: "捷運台大醫院站", lat: 25.0413, lon: 121.5163 },
];
function NearMe({ geo, me, yb, best, destName, isOrigin, setOrigin }) {
  if (!geo.pos) {
    return (
      <Section title="我的位置" icon={LocateFixed}>
        <p className="text-sm text-stone-600 dark:text-stone-300">開啟定位後，會推薦你附近最近的 YouBike 站、公車站和最快的通勤方式。</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button onClick={geo.locate} disabled={geo.status === "loading"}
            className="flex items-center gap-1.5 rounded-xl bg-ntu px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60">
            <Crosshair size={16} />{geo.status === "loading" ? "定位中…" : "定位我的位置"}
          </button>
          <button onClick={geo.useDemo} className="rounded-xl border border-stone-200 px-4 py-2.5 text-sm text-stone-700 dark:border-stone-700 dark:text-stone-200">使用示範位置</button>
        </div>
        {geo.msg && <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">{geo.msg}</p>}
      </Section>
    );
  }
  const near = (list) => list.map((x) => ({ ...x, d: dist(me, x) })).sort((a, b) => a.d - b.d)[0];
  const bikes = nearbyStations(yb.stations.filter((x) => x.active), me, 1000);
  const ybBest = bikes.find((x) => x.bikes > 0);
  const ybNearest = bikes[0];
  const bus = near(BUS_STOPS), mrt = near(MRT_STATIONS);
  const wmin = (m) => ceil((m * DETOUR) / SPEED.walk);
  const Row = ({ icon: I, title, name, sub, right }) => (
    <div className="flex items-center gap-3 rounded-xl bg-stone-50 p-3 dark:bg-stone-800">
      <I size={20} className="shrink-0 text-stone-600 dark:text-stone-300" />
      <div className="min-w-0 flex-1">
        <div className="text-xs text-stone-500 dark:text-stone-400">{title}</div>
        <div className="truncate font-semibold text-stone-900 dark:text-stone-100">{name}</div>
        {sub && <div className="truncate text-xs text-stone-500 dark:text-stone-400">{sub}</div>}
      </div>
      {right}
    </div>
  );
  return (
    <Section title="我的位置" icon={LocateFixed}
      right={<button onClick={geo.pos.demo ? geo.locate : geo.locate} className="flex items-center gap-1 text-xs text-stone-500 hover:text-stone-900 dark:hover:text-white"><RefreshCw size={12} />重新定位</button>}>
      <p className="mb-3 text-xs text-stone-500 dark:text-stone-400">
        {geo.pos.demo ? "示範位置（普通教學館附近）" : `定位精確度約 ${geo.pos.acc} 公尺`} · 最近的館舍：{me.nearNode.name}
        {me.offCampus && "（你目前不在臺大附近，結果僅供參考）"}
      </p>
      <div className="space-y-2">
        {best && (
          <div className="rounded-xl bg-rose-50 p-3 dark:bg-rose-950/50">
            <div className="text-xs text-ntu dark:text-rose-300">從這裡到{destName}最快</div>
            <div className="font-bold text-ntu dark:text-rose-200">{best.title}，{ceil(best.total)} 分鐘，{clock(best.arrive)} 抵達</div>
            {!isOrigin && <button onClick={setOrigin} className="mt-1.5 text-xs font-semibold text-ntu underline dark:text-rose-300">用目前位置當出發地，看完整行程</button>}
          </div>
        )}
        {ybBest ? (
          <Row icon={Bike} title="推薦 YouBike 站（最近有車）" name={ybBest.name}
            sub={`${Math.round(ybBest.d)} 公尺 · 步行 ${wmin(ybBest.d)} 分${ybNearest && ybNearest.id !== ybBest.id ? ` · 更近的「${ybNearest.name}」目前沒車` : ""}`}
            right={<div className="text-right"><div className="text-lg font-black text-emerald-700 dark:text-emerald-300">{ybBest.bikes} 輛</div><div className="text-xs text-stone-500">{ybBest.docks} 空位</div></div>} />
        ) : <Row icon={Bike} title="YouBike" name="1 公里內沒有可借的車" />}
        <Row icon={Bus} title="最近的公車站" name={`${bus.name}（${bus.road}）`}
          sub={`${Math.round(bus.d)} 公尺 · 步行 ${wmin(bus.d)} 分${bus.routes.length ? " · " + bus.routes.slice(0, 5).join("、") + (bus.routes.length > 5 ? " 等" : "") : ""}`} />
        <Row icon={TrainFront} title="最近的捷運站" name={mrt.name} sub={`${Math.round(mrt.d)} 公尺 · 步行 ${wmin(mrt.d)} 分`} />
      </div>
    </Section>
  );
}

/* ---------- 通勤導航（門到門） ---------- */
const LEG_STYLE = {
  walk: { icon: Footprints, label: "步行", dot: "bg-stone-400", text: "text-stone-700 dark:text-stone-200" },
  bike: { icon: Bike, label: "YouBike", dot: "bg-emerald-500", text: "text-emerald-700 dark:text-emerald-300" },
  wait: { icon: Timer, label: "等車", dot: "bg-stone-300 dark:bg-stone-600", text: "text-stone-500 dark:text-stone-400" },
  bus: { icon: Bus, label: "公車", dot: "bg-orange-500", text: "text-orange-700 dark:text-orange-300" },
  mrt: { icon: TrainFront, label: "捷運", dot: "bg-sky-600", text: "text-sky-700 dark:text-sky-300" },
  shuttle: { icon: Bus, label: "校車", dot: "bg-ntu", text: "text-ntu dark:text-rose-400" },
};
const SRC_BADGE = {
  real: ["官方時刻", "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"],
  mock: ["模擬班次", "bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400"],
  est: ["估算", "bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400"],
};

function TripCard({ t, rank, open, onToggle, nowMin, isNow }) {
  const legs = t.legs.filter((l) => l.end - l.start >= 0.5);
  const spare = t.latest != null ? t.latest - t.depart : null; // 比預定出發時間多出幾分鐘
  const leaveIn = t.latest != null ? t.latest - nowMin : null;
  return (
    <div className={`rounded-xl border ${rank === 0 ? "border-2 border-ntu dark:border-rose-500" : "border-stone-200 dark:border-stone-700"}`}>
      <button onClick={onToggle} className="block w-full p-3 text-left">
        <div className="flex items-start gap-3">
          <t.icon size={22} className="mt-0.5 shrink-0 text-stone-700 dark:text-stone-200" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5 font-semibold text-stone-900 dark:text-stone-100">
              {t.title}
              {rank === 0 && <span className={`${chip} bg-ntu text-white`}>最快</span>}
              <span className={`${chip} ${SRC_BADGE[t.src][1]}`}>{SRC_BADGE[t.src][0]}</span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-1 text-xs">
              {legs.map((l, i) => {
                const st = LEG_STYLE[l.type];
                return (
                  <span key={i} className="flex items-center gap-1">
                    {i > 0 && <ChevronRight size={11} className="text-stone-400" />}
                    <span className={`flex items-center gap-0.5 ${st.text}`}><st.icon size={12} />{ceil(l.end - l.start)}</span>
                  </span>
                );
              })}
            </div>
          </div>
          <div className="shrink-0 text-right">
            <div className="text-xl font-black leading-tight text-stone-900 dark:text-white">{ceil(t.total)}<span className="ml-0.5 text-xs font-medium text-stone-500">分</span></div>
            <div className="text-xs text-stone-500">{clock(t.arrive)} 到</div>
          </div>
        </div>
        {t.warn && <div className="mt-2 flex items-center gap-1 text-xs font-semibold text-red-700 dark:text-red-300"><AlertTriangle size={12} />{t.warn}</div>}
        {spare != null && spare > 1 && (
          <div className="mt-1.5 text-xs text-emerald-700 dark:text-emerald-300">
            最晚 {clock(t.latest)} 出門{isNow ? `（還有 ${Math.floor(leaveIn)} 分）` : ""}也趕得上同一班
          </div>
        )}
      </button>
      {open && (
        <ol className="border-t border-stone-200 px-3 pb-3 pt-2 dark:border-stone-700">
          {legs.map((l, i) => {
            const st = LEG_STYLE[l.type];
            return (
              <li key={i} className="relative flex gap-3 pb-2 last:pb-0">
                <div className="w-11 shrink-0 pt-0.5 text-right font-mono text-xs tabular-nums text-stone-500">{clock(l.start)}</div>
                <div className="flex flex-col items-center">
                  <span className={`mt-1.5 h-2.5 w-2.5 rounded-full ${st.dot}`} />
                  {i < legs.length - 1 && <span className="w-0.5 flex-1 bg-stone-200 dark:bg-stone-700" />}
                </div>
                <div className="min-w-0 flex-1 pb-1">
                  <div className={`text-sm font-medium ${st.text}`}>{l.text}</div>
                  <div className="text-xs text-stone-500 dark:text-stone-400">{st.label} {ceil(l.end - l.start)} 分</div>
                </div>
              </li>
            );
          })}
          <li className="flex gap-3">
            <div className="w-11 shrink-0 text-right font-mono text-xs font-bold tabular-nums text-stone-900 dark:text-white">{clock(t.arrive)}</div>
            <div className="flex w-2.5 justify-center"><MapPin size={14} className="text-ntu dark:text-rose-400" /></div>
            <div className="text-sm font-bold text-stone-900 dark:text-white">抵達</div>
          </li>
          {t.note && <p className="mt-2 text-xs text-stone-500 dark:text-stone-400">{t.note}</p>}
        </ol>
      )}
    </div>
  );
}

function CommuteTab({ now, w, yb, geo, from, to, setFrom, setTo, shuttleDay, setShuttleDay }) {
  const me = geo.pos ? gpsNode(geo.pos) : null;
  const resolve = (id) => (id === "gps" ? me || nodeById("putong") : nodeById(id));
  const A = resolve(from), B = resolve(to);
  const pickFrom = (v) => { if (v === "gps" && !geo.pos) geo.locate(); setFrom(v); };
  const [departMode, setDepartMode] = useState("now");
  const [departAt, setDepartAt] = useState(() => clock(minOfDay(new Date()) + 30));
  const [showMore, setShowMore] = useState(false);
  const [access, setAccess] = useState(() => store.get("access", "walk"));
  const [openId, setOpenId] = useState(null);
  useEffect(() => store.set("access", access), [access]);
  useEffect(() => { setOpenId(null); setShowMore(false); }, [from, to, departMode, departAt, access]);
  const nowMin = minOfDay(now);
  // 自訂時間：比現在早就當作明天
  let delay = 0;
  if (departMode === "at" && /^\d{1,2}:\d{2}$/.test(departAt)) {
    delay = toMin(departAt) - nowMin;
    if (delay < -1) delay += 1440;
    delay = Math.max(0, delay);
  }
  const tomorrow = nowMin + delay >= 1440;

  const act = yb.stations.filter((s) => s.active);
  const nearA = nearbyStations(act, A, 400)[0];
  // 每 15 秒重算一次就好（畫面上的倒數仍每秒更新）
  const slot = Math.floor(now.getTime() / 15000);
  const trips = useMemo(
    () => (from === to ? [] : planDoorToDoor(A, B, now, delay, { raining: w.raining, shuttleDay, access, nearBikes: nearA ? nearA.bikes : null })),
    [from, to, departMode, departAt, access, w.raining, shuttleDay, slot, nearA && nearA.bikes, geo.pos], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const best = trips[0];
  const top = trips.slice(0, 3), rest = trips.slice(3);
  // 「我的位置」卡片：從目前位置到目的地的最快方式
  const meBest = useMemo(
    () => (me && B.id !== "gps" ? planDoorToDoor(me, B, now, 0, { raining: w.raining, shuttleDay, access, nearBikes: null })[0] : null),
    [geo.pos, to, access, w.raining, shuttleDay, slot], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const segBtn = (on) => `flex flex-1 items-center justify-center gap-1 rounded-lg py-2 text-sm ${on ? "bg-ntu font-semibold text-white" : "text-stone-600 dark:text-stone-300"}`;

  return (
    <div className="space-y-4">
      <NearMe geo={geo} me={me} yb={yb} best={meBest} destName={B.name} isOrigin={from === "gps"} setOrigin={() => setFrom("gps")} />

      <Section title="門到門導航" icon={Navigation} right={<span className="text-xs text-stone-500">現在 {hm(now)}</span>}>
        <div className="flex items-end gap-2">
          <Select label="出發地" value={from} onChange={pickFrom} gps />
          <button aria-label="交換出發地與目的地" onClick={() => { setFrom(to); setTo(from); }}
            className="mb-0.5 rounded-xl border border-stone-200 p-2.5 text-stone-600 active:scale-95 dark:border-stone-700 dark:text-stone-300">
            <ArrowUpDown size={18} />
          </button>
          <Select label="目的地" value={to} onChange={setTo} />
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <span className="mb-1 block text-xs text-stone-500 dark:text-stone-400">出發時間</span>
            <div className="flex gap-2">
              <div className="flex flex-1 rounded-xl border border-stone-200 p-1 dark:border-stone-700">
                <button className={segBtn(departMode === "now")} onClick={() => setDepartMode("now")}><Clock size={15} />現在</button>
                <button className={segBtn(departMode === "at")} onClick={() => setDepartMode("at")}><Pencil size={14} />自訂</button>
              </div>
              {departMode === "at" && (
                <input type="time" aria-label="自訂出發時間" value={departAt} onChange={(e) => setDepartAt(e.target.value)}
                  className="w-[7.5rem] rounded-xl border border-stone-200 bg-stone-50 px-2 text-sm text-stone-900 outline-none focus:border-ntu dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100" />
              )}
            </div>
            {tomorrow && <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">這個時間今天已經過了，以明天同一時間計算。</p>}
          </div>
          <div>
            <span className="mb-1 block text-xs text-stone-500 dark:text-stone-400">到車站的方式</span>
            <div className="flex rounded-xl border border-stone-200 p-1 dark:border-stone-700">
              <button className={segBtn(access === "walk" || w.raining)} onClick={() => setAccess("walk")}><Footprints size={15} />步行</button>
              <button disabled={w.raining} className={`${segBtn(access === "bike" && !w.raining)} disabled:opacity-40`} onClick={() => setAccess("bike")}><Bike size={15} />YouBike</button>
            </div>
          </div>
        </div>
        {access === "bike" && !w.raining && nearA && (
          <p className="mt-2 text-xs text-stone-500 dark:text-stone-400">最近的 YouBike：{nearA.name}，剩 {nearA.bikes} 輛（詳見 YouBike 分頁）</p>
        )}
        <label className="mt-3 flex items-center gap-2 text-sm text-stone-600 dark:text-stone-300">
          <input type="checkbox" checked={shuttleDay} onChange={(e) => setShuttleDay(e.target.checked)} className="accent-ntu" />
          今天是上課日（校車行駛）
        </label>
      </Section>

      <Section title="最快的 3 種方式" icon={Zap} right={trips.length > 0 && <span className="text-xs text-stone-500">依抵達時間排序</span>}>
        {from === to && <p className="text-sm text-stone-500">出發地和目的地相同。</p>}
        {from === "gps" && !geo.pos && <p className="text-sm text-amber-700 dark:text-amber-400">還沒取得位置，暫時用普通教學館計算。請先在上方按「定位我的位置」。</p>}
        {best && (
          <div className="mb-3 rounded-xl bg-rose-50 px-3 py-2.5 dark:bg-rose-950/50">
            <div className="text-xs text-ntu dark:text-rose-300">{A.name} → {B.name}，{departMode === "now" ? "現在" : `${tomorrow ? "明天 " : ""}${clock(nowMin + delay)} `}出發</div>
            <div className="mt-0.5 text-base font-bold text-ntu dark:text-rose-200">
              推薦{best.title}，{ceil(best.total)} 分鐘，{clock(best.arrive)} 抵達
            </div>
            {w.raining && <div className="mt-1 flex items-center gap-1 text-xs text-amber-700 dark:text-amber-300"><Umbrella size={12} />下雨中，到車站一律步行</div>}
          </div>
        )}
        <div className="space-y-2">
          {top.map((t, i) => (
            <TripCard key={t.id} t={t} rank={i} nowMin={nowMin} isNow={departMode === "now"}
              open={openId == null ? i === 0 : openId === t.id}
              onToggle={() => setOpenId(openId === t.id || (openId == null && i === 0) ? "none" : t.id)} />
          ))}
        </div>
        {rest.length > 0 && (
          <div className="mt-2">
            <button onClick={() => setShowMore(!showMore)}
              className="flex w-full items-center justify-between rounded-xl border border-dashed border-stone-300 px-3 py-2.5 text-sm font-medium text-stone-600 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800">
              <span>其他交通方式（{rest.length}）</span>
              <ChevronDown size={18} className={`transition-transform ${showMore ? "rotate-180" : ""}`} />
            </button>
            {showMore && (
              <div className="mt-2 space-y-2">
                {rest.map((t, i) => (
                  <TripCard key={t.id} t={t} rank={i + 3} nowMin={nowMin} isNow={departMode === "now"} open={openId === t.id}
                    onToggle={() => setOpenId(openId === t.id ? "none" : t.id)} />
                ))}
              </div>
            )}
          </div>
        )}
        {trips.length > 0 && (
          <p className="mt-3 text-xs text-stone-500 dark:text-stone-400">
            點行程看每一段的時間。校車為官方時刻（115.02）；公車站名與路線取自公開站牌資料（可能已異動），公車與捷運班次為模擬。步行與騎車為估算。
          </p>
        )}
      </Section>

    </div>
  );
}

/* ---------- 今日課表 ---------- */
const SAMPLE_EVENTS = [
  { id: 1, title: "分子生物學", place: "pharm", from: "putong", start: "09:10", mode: "walk", buffer: 5 },
  { id: 2, title: "生物統計學", place: "boya", from: "mainlib", start: "13:20", mode: "bike", buffer: 5 },
  { id: 3, title: "臨床生化實驗", place: "ph", from: "shuiyuan", start: "15:30", mode: "walk", buffer: 8 },
];

function ScheduleTab({ now, w, defaultFrom }) {
  const [events, setEvents] = useState(() => store.get("events", SAMPLE_EVENTS));
  const blank = { title: "", place: "ntuhE", from: defaultFrom, start: "10:20", mode: "walk", buffer: 5 };
  const [form, setForm] = useState(blank);
  const [editingId, setEditingId] = useState(null);
  const formRef = useRef(null);
  useEffect(() => store.set("events", events), [events]);
  const t0 = minOfDay(now);

  const rows = events.map((e) => {
    const trip = estimateTravel(nodeById(e.from), nodeById(e.place), e.mode, w.raining);
    const leave = toMin(e.start) - trip.min - e.buffer;
    return { ...e, trip, leave, left: leave - t0 };
  }).sort((a, b) => toMin(a.start) - toMin(b.start));

  const submit = (ev) => {
    ev.preventDefault();
    if (!form.title.trim()) return;
    const clean = { ...form, title: form.title.trim(), buffer: Number(form.buffer) || 0 };
    if (editingId != null) setEvents(events.map((e) => (e.id === editingId ? { ...clean, id: editingId } : e)));
    else setEvents([...events, { ...clean, id: Date.now() }]);
    setEditingId(null);
    setForm({ ...blank, from: form.from, place: form.place });
  };
  const startEdit = (e) => {
    setEditingId(e.id);
    setForm({ title: e.title, place: e.place, from: e.from, start: e.start, mode: e.mode, buffer: e.buffer });
    setTimeout(() => formRef.current && formRef.current.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
  };
  const cancelEdit = () => { setEditingId(null); setForm(blank); };
  const remove = (id) => { setEvents(events.filter((e) => e.id !== id)); if (editingId === id) cancelEdit(); };
  const input = "w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 outline-none focus:border-ntu dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100";

  return (
    <div className="space-y-4">
      <Section title="今日行程與最晚出發時間" icon={CalendarDays}>
        {rows.length === 0 && <p className="text-sm text-stone-500">還沒有行程，從下方新增。</p>}
        {rows.length > 0 && <p className="mb-2 text-xs text-stone-500 dark:text-stone-400">點鉛筆可以修改、垃圾桶可以刪除。</p>}
        <div className="space-y-2">
          {rows.map((r) => {
            const urgent = r.left >= 0 && r.left <= 15, late = r.left < 0;
            return (
              <div key={r.id} className={`rounded-xl border p-3 ${editingId === r.id ? "ring-2 ring-ntu " : ""}${urgent ? "border-amber-400 bg-amber-50 dark:bg-amber-950/40" : late ? "border-stone-200 opacity-60 dark:border-stone-700" : "border-stone-200 dark:border-stone-700"}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-stone-900 dark:text-stone-100">{r.title}</div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1 text-xs text-stone-500 dark:text-stone-400">
                      <MapPin size={12} />{nodeById(r.from).name}<ChevronRight size={12} />{nodeById(r.place).name} · {r.start} 開始
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <button aria-label="編輯行程" onClick={() => startEdit(r)}
                      className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100 hover:text-stone-900 dark:hover:bg-stone-800 dark:hover:text-white"><Pencil size={16} /></button>
                    <button aria-label="刪除行程" onClick={() => remove(r.id)}
                      className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100 hover:text-ntu dark:hover:bg-stone-800"><Trash2 size={16} /></button>
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="text-sm text-stone-600 dark:text-stone-300">最晚需在</span>
                  <span className="text-2xl font-black text-ntu dark:text-rose-400">{clock(r.leave)}</span>
                  <span className="text-sm text-stone-600 dark:text-stone-300">出發</span>
                  <span className={`${chip} ${late ? "bg-stone-200 text-stone-600 dark:bg-stone-700 dark:text-stone-300" : urgent ? "bg-amber-400 text-amber-950" : "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"}`}>
                    <Timer size={12} />{late ? "已過出發時間" : `還有 ${Math.floor(r.left)} 分`}
                  </span>
                </div>
                <div className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                  {r.trip.label} {ceil(r.trip.min)} 分 + 緩衝 {r.buffer} 分
                  {r.mode === "bike" && w.raining && "（下雨，已改成步行）"}
                </div>
              </div>
            );
          })}
        </div>
      </Section>

      <div ref={formRef} className="scroll-mt-16">
      <Section title={editingId != null ? "修改行程" : "新增行程"} icon={editingId != null ? Pencil : Plus}
        right={editingId != null && <button onClick={cancelEdit} className="flex items-center gap-1 text-sm text-stone-500 hover:text-stone-900 dark:hover:text-white"><X size={14} />取消</button>}>
        <form onSubmit={submit} className="grid grid-cols-2 gap-3">
          <label className="col-span-2 text-xs text-stone-500">事件名稱
            <input className={input} value={form.title} placeholder="例如：血液學" onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </label>
          <label className="text-xs text-stone-500">從哪出發
            <select className={input} value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })}>
              {NODES.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
            </select>
          </label>
          <label className="text-xs text-stone-500">上課地點
            <select className={input} value={form.place} onChange={(e) => setForm({ ...form, place: e.target.value })}>
              {NODES.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
            </select>
          </label>
          <label className="text-xs text-stone-500">開始時間
            <input type="time" className={input} value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} />
          </label>
          <label className="text-xs text-stone-500">緩衝（分）
            <input type="number" min="0" max="30" className={input} value={form.buffer} onChange={(e) => setForm({ ...form, buffer: e.target.value })} />
          </label>
          <div className="col-span-2 flex rounded-xl border border-stone-200 p-1 text-sm dark:border-stone-700">
            {[["walk", "步行", Footprints], ["bike", "騎車到車站／校內騎車", Bike]].map(([v, l, I]) => (
              <button type="button" key={v} onClick={() => setForm({ ...form, mode: v })}
                className={`flex flex-1 items-center justify-center gap-1 rounded-lg py-2 ${form.mode === v ? "bg-ntu font-semibold text-white" : "text-stone-600 dark:text-stone-300"}`}>
                <I size={15} />{l}
              </button>
            ))}
          </div>
          <button className={`col-span-2 rounded-xl py-2.5 font-semibold ${editingId != null ? "bg-ntu text-white" : "bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900"}`}>
            {editingId != null ? "儲存修改" : "加入今日行程"}
          </button>
        </form>
      </Section>
      </div>
    </div>
  );
}

/* ---------- 大眾運輸 ---------- */
function Countdown({ sec }) {
  const soon = sec <= 120;
  return <span className={`font-mono text-sm font-bold tabular-nums ${soon ? "text-ntu dark:text-rose-400" : "text-stone-900 dark:text-stone-100"}`}>{fmtCountdown(sec)}</span>;
}

function TransitTab({ now, shuttleDay }) {
  const lines = [
    { station: "公館站", line: "松山新店線", color: "bg-emerald-600", dirs: [["往松山", 6], ["往新店", 6]] },
    { station: "臺大醫院站", line: "淡水信義線", color: "bg-red-600", dirs: [["往淡水", 5], ["往象山", 5]] },
  ];
  const t = minOfDay(now);
  const next = SHUTTLE.filter((s) => toMin(s.dep) >= t).slice(0, 2);
  const [stopId, setStopId] = useState("gg");
  const stop = BUS_STOPS.find((s) => s.id === stopId);

  return (
    <div className="space-y-4">
      <Section title="臺大校車 傅鐘 → 醫學院" icon={Bus} right={<MockBadge real />}>
        {!shuttleDay ? <p className="text-sm text-stone-500">今天不是上課日，校車停駛。</p>
          : next.length === 0 ? <p className="text-sm text-stone-500">今天往醫學院的校車已經全部發車。</p>
            : (
              <div className="grid gap-2 sm:grid-cols-2">
                {next.map((s, i) => (
                  <div key={s.no} className={`rounded-xl p-3 ${i === 0 ? "bg-rose-50 dark:bg-rose-950/50" : "bg-stone-50 dark:bg-stone-800"}`}>
                    <div className="flex items-center justify-between text-sm">
                      <b className="text-stone-900 dark:text-stone-100">{s.no} 班 · {s.dep} 發車</b>
                      <span className="text-xs text-stone-500">約 {s.arr} 到</span>
                    </div>
                    <div className="mt-1 text-xs text-stone-500 dark:text-stone-400">傅鐘上車 → 醫學院下車</div>
                    <div className="mt-1"><Countdown sec={(toMin(s.dep) - t) * 60} /></div>
                  </div>
                ))}
              </div>
            )}
        <p className="mt-2 text-xs text-stone-500 dark:text-stone-400">校區間交通車時刻表（115.02），上課日行駛，搭乘須出示實體學生證。回程班次請見總務處公告。</p>
      </Section>

      <Section title="捷運下班列車" icon={TrainFront} right={<MockBadge />}>
        <div className="grid gap-3 sm:grid-cols-2">
          {lines.map((l) => (
            <div key={l.station} className="rounded-xl bg-stone-50 p-3 dark:bg-stone-800">
              <div className="mb-2 flex items-center gap-2">
                <span className={`h-3 w-3 rounded-full ${l.color}`} />
                <b className="text-stone-900 dark:text-stone-100">{l.station}</b>
                <span className="text-xs text-stone-500">{l.line}</span>
              </div>
              {l.dirs.map(([d, hw]) => {
                const [a, b] = mockTrains(l.station + d, hw, now);
                return (
                  <div key={d} className="flex items-center justify-between border-t border-stone-200 py-1.5 text-sm first:border-0 dark:border-stone-700">
                    <span className="text-stone-600 dark:text-stone-300">{d}</span>
                    <span className="text-right"><Countdown sec={a} /><span className="ml-2 text-xs text-stone-400">下下班 {Math.ceil(b / 60)} 分</span></span>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </Section>

      <Section title="公車站牌動態" icon={Bus} right={<MockBadge />}>
        <div className="-mx-1 mb-3 flex gap-2 overflow-x-auto px-1 pb-1">
          {BUS_STOPS.map((s) => (
            <button key={s.id} onClick={() => setStopId(s.id)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-sm ${stopId === s.id ? "bg-ntu font-semibold text-white" : "bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-stone-300"}`}>
              {s.name}
            </button>
          ))}
        </div>
        <div className="divide-y divide-stone-200 dark:divide-stone-700">
          {stop.routes
            .map((r) => ({ r, s: mockBusEta(stop.id, r, now) }))
            .sort((a, b) => (a.s ?? Infinity) - (b.s ?? Infinity))
            .map(({ r, s }) => {
            return (
              <div key={r} className="flex items-center justify-between py-2">
                <span className="rounded-md bg-stone-900 px-2 py-0.5 text-sm font-bold text-white dark:bg-stone-100 dark:text-stone-900">{r}</span>
                {s == null ? <span className="text-sm text-stone-400">未發車</span> : <Countdown sec={s} />}
              </div>
            );
          })}
        </div>
      </Section>
    </div>
  );
}

/* ---------- 人潮觀測 ---------- */
function crowdLevel(p) {
  if (p < 0.4) return { label: "舒適", bar: "bg-emerald-500", dot: "bg-emerald-500", text: "text-emerald-700 dark:text-emerald-300" };
  if (p <= 0.75) return { label: "適中", bar: "bg-amber-400", dot: "bg-amber-400", text: "text-amber-700 dark:text-amber-300" };
  return { label: "擁擠", bar: "bg-red-600", dot: "bg-red-600", text: "text-red-700 dark:text-red-300" };
}
function stationTip(spot, p, now, quietCar) {
  const h = minOfDay(now) / 60;
  const nextPeak = spot.peak.find((pk) => pk > h && pk - h <= 1);
  if (p > 0.75) return spot.type === "mrt" ? `擁擠，建議往第 ${quietCar} 節車廂移動` : "候車人多，可能要等下一班";
  if (nextPeak) return `尖峰預警：約 ${clock(nextPeak * 60)} 人最多`;
  if (p < 0.4) return spot.type === "mrt" ? "人少，容易有座位" : "候車人少";
  return "人潮適中";
}
// 下一班列車 6 節車廂的擁擠度（頭尾通常較空）
function carCrowd(spot, p, now) {
  const slot = Math.floor(now.getTime() / 60000);
  return Array.from({ length: 6 }, (_, i) => {
    const edge = i === 0 || i === 5 ? -0.18 : i === 2 || i === 3 ? 0.1 : 0;
    return Math.max(0.05, Math.min(0.98, p + edge + (seeded(spot.id + i + slot) - 0.5) * 0.2));
  });
}

function CrowdTab({ now }) {
  const [kind, setKind] = useState("all");
  const spots = STATION_SPOTS.filter((s) => kind === "all" || s.type === kind);
  const tabBtn = (on) => `flex-1 rounded-lg py-1.5 text-sm ${on ? "bg-ntu font-semibold text-white" : "text-stone-600 dark:text-stone-300"}`;
  return (
    <Section title="車站人潮觀測" icon={Users} right={<MockBadge />}>
      <div className="mb-3 flex rounded-xl border border-stone-200 p-1 dark:border-stone-700">
        {[["all", "全部"], ["mrt", "捷運站"], ["bus", "公車站"]].map(([k, l]) => (
          <button key={k} className={tabBtn(kind === k)} onClick={() => setKind(k)}>{l}</button>
        ))}
      </div>
      <div className="space-y-3">
        {spots.map((s) => {
          const p = mockCrowd(s, now), lv = crowdLevel(p);
          const cars = s.type === "mrt" ? carCrowd(s, p, now) : null;
          const quiet = cars ? cars.indexOf(Math.min(...cars)) + 1 : 0;
          return (
            <div key={s.id} className="rounded-xl bg-stone-50 p-3 dark:bg-stone-800">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  {s.type === "mrt" ? <TrainFront size={16} className="shrink-0 text-stone-500" /> : <Bus size={16} className="shrink-0 text-stone-500" />}
                  <div className="min-w-0">
                    <b className="block truncate text-sm text-stone-900 dark:text-stone-100">{s.name}</b>
                    <span className="block truncate text-xs text-stone-500 dark:text-stone-400">{s.line}</span>
                  </div>
                </div>
                <span className={`shrink-0 text-sm font-bold ${lv.text}`}>{lv.label} {Math.round(p * 100)}%</span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-700">
                <div className={`h-full rounded-full transition-all duration-700 ${lv.bar}`} style={{ width: `${Math.round(p * 100)}%` }} />
              </div>
              {cars && (
                <div className="mt-2.5">
                  <div className="mb-1 text-xs text-stone-500 dark:text-stone-400">下一班列車車廂擁擠度（第 1 → 6 節）</div>
                  <div className="flex gap-1">
                    {cars.map((c, i) => (
                      <div key={i} className={`flex h-7 flex-1 items-center justify-center rounded-md text-xs font-bold text-white ${crowdLevel(c).bar} ${i + 1 === quiet ? "ring-2 ring-stone-900 dark:ring-white" : ""}`}>{i + 1}</div>
                    ))}
                  </div>
                </div>
              )}
              <div className="mt-1.5 flex justify-between gap-2 text-xs text-stone-500 dark:text-stone-400">
                <span>{s.type === "mrt" ? `月台約 ${Math.round(s.cap * p)} 人` : `候車約 ${Math.round(s.cap * p)} 人`}</span>
                <span className="text-right">{stationTip(s, p, now, quiet)}</span>
              </div>
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-xs text-stone-500 dark:text-stone-400">綠色 &lt;40%、黃色 40–75%、紅色 &gt;75%。框起來的是目前最空的車廂。</p>
    </Section>
  );
}

/* ============================== 主元件 ============================== */
const TABS = [
  { id: "commute", label: "通勤導航", icon: Navigation },
  { id: "youbike", label: "YouBike", icon: Bike },
  { id: "schedule", label: "今日課表", icon: CalendarDays },
  { id: "transit", label: "大眾運輸", icon: TrainFront },
  { id: "crowd", label: "車站人潮", icon: Users },
];

export default function NTUCommuteHub() {
  const now = useNow(1000);
  const yb = useYouBike();
  const geo = useGeo();
  const [tab, setTab] = useState(() => store.get("tab", "commute"));
  const [dark, setDark] = useState(() => store.get("dark", typeof matchMedia !== "undefined" && matchMedia("(prefers-color-scheme: dark)").matches));
  const [forced, setForced] = useState("auto");
  const [from, setFrom] = useState(() => store.get("from", "putong"));
  const [to, setTo] = useState(() => store.get("to", "ntuhE"));
  const [shuttleDay, setShuttleDay] = useState(() => { const d = new Date().getDay(); return d >= 1 && d <= 5; });

  useEffect(() => store.set("tab", tab), [tab]);
  useEffect(() => store.set("dark", dark), [dark]);
  useEffect(() => { store.set("from", from); store.set("to", to); }, [from, to]);

  // 天氣每分鐘變一次就好
  const minuteKey = Math.floor(now.getTime() / 60000);
  const w = useMemo(() => mockWeather(now, forced), [minuteKey, forced]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={dark ? "dark" : ""}>
      <div className="min-h-screen bg-stone-100 pb-10 text-stone-900 dark:bg-stone-950 dark:text-stone-100">
        <header className="bg-gradient-to-br from-ntu to-rose-950 px-4 pb-4 pt-5 text-white">
          <div className="mx-auto max-w-3xl">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h1 className="text-xl font-black tracking-tight">NTU Commute Hub</h1>
                <p className="text-xs text-white/75">臺大校園通勤與行程助理 · {now.toLocaleDateString("zh-TW", { month: "long", day: "numeric", weekday: "short" })} {hm(now)}</p>
              </div>
              <button aria-label="切換深色模式" onClick={() => setDark(!dark)} className="rounded-full bg-white/15 p-2.5 active:scale-95">
                {dark ? <Sun size={18} /> : <Moon size={18} />}
              </button>
            </div>
            <WeatherBar w={w} forced={forced} setForced={setForced} />
          </div>
        </header>

        <nav className="sticky top-0 z-10 border-b border-stone-200 bg-stone-100/90 backdrop-blur dark:border-stone-800 dark:bg-stone-950/90">
          <div className="mx-auto flex max-w-3xl gap-1 overflow-x-auto px-3 py-2">
            {TABS.map((t) => (
              <button key={t.id} onClick={() => setTab(t.id)}
                className={`flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-sm transition ${tab === t.id ? "bg-ntu font-bold text-white shadow" : "text-stone-600 hover:bg-stone-200 dark:text-stone-300 dark:hover:bg-stone-800"}`}>
                <t.icon size={16} />{t.label}
              </button>
            ))}
          </div>
        </nav>

        <main className="mx-auto max-w-3xl space-y-4 px-3 pt-4">
          {tab === "commute" && <CommuteTab {...{ now, w, yb, geo, from, to, setFrom, setTo, shuttleDay, setShuttleDay }} />}
          {tab === "youbike" && <YouBikeTab yb={yb} raining={w.raining} defaultPlace={from === "gps" ? "putong" : from} geo={geo} />}
          {tab === "schedule" && <ScheduleTab now={now} w={w} defaultFrom={from === "gps" ? "putong" : from} />}
          {tab === "transit" && <TransitTab now={now} shuttleDay={shuttleDay} />}
          {tab === "crowd" && <CrowdTab now={now} />}
          <p className="flex items-start gap-1.5 px-1 text-xs text-stone-500 dark:text-stone-400">
            <AlertTriangle size={14} className="mt-0.5 shrink-0" />
            {yb.source === "live" ? "校車為官方時刻、YouBike 為臺北市即時資料；天氣、捷運、公車、人潮為模擬資料。" : "除校車時刻外，天氣、YouBike、捷運、公車、人潮皆為模擬資料。"}教學館座標為約略位置。
          </p>
        </main>
      </div>
    </div>
  );
}
