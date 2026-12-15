(function(){"use strict";
// Dineably site notices: "what shows at time T". Pure functions: no clock, network or DOM.
// Mirrors schema/reference/schedule_ref_1_1.py (vectors from make_vectors_1_1.py) (FORMATS.md sections 3 and 4). Version 1.1.1 source (VERSION constant stays "1.1.0"; 1.0.0 is component/dist/schedule-1.0.0.mjs, frozen).
// Browser rule: the build strips the word "export" at the start of a line and nothing else.
const SCHEMA = "dineably-notices/1";
const VERSION = "1.2.0";
const TZ = "America/Los_Angeles";

const ID_RE = /^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/;
const WHEN_RE = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/;
const NOW_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const REF_RE = /^(holiday|promo):[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\/[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
const APPROVAL_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?-[0-9]+$/;
const PAGE_RE = /^(\*|\/[^\s?#*]*\*?)$/;
const SRC_RE = /^(\/(?![/\\])\S*|https:\/\/\S+)$/;
const HREF_RE = /^(\/(?![/\\])\S*|https:\/\/\S+|tel:[0-9+()\-. ]+|mailto:\S+)$/;
const NOTICE_KEYS = ["id", "kind", "placement", "ref", "approval", "start", "end", "always_on", "label", "title", "text", "image", "cta", "pages", "dismissible", "dismiss", "delay_ms", "note", "text2", "lines", "hint", "style"];
const TOP_KEYS = ["schema", "site", "restaurant", "tz", "component", "generated", "generator", "ping", "style", "notices"];

const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isInt = (v) => typeof v === "number" && Number.isInteger(v);
const len = (s) => Array.from(s).length;
const q = (k) => "'" + k + "'";

function normalizeText(s) {
  if (typeof s !== "string") return "";
  return s.normalize("NFC").replace(/\s+/g, " ").trim();
}

function fnv1a(s) {
  let h = 0x811c9dc5;
  const b = new TextEncoder().encode(String(s));
  for (let i = 0; i < b.length; i++) { h ^= b[i]; h = Math.imul(h, 0x01000193) >>> 0; }
  return ("00000000" + (h >>> 0).toString(16)).slice(-8);
}

function noticeHash(r) {
  r = r || {};
  const parts = [r.label, r.title, r.text, r.text2];
  if (Array.isArray(r.lines)) for (const it of r.lines) if (it) parts.push(it.label, it.text);
  parts.push(r.image && r.image.alt, r.cta && r.cta.label, r.hint);
  return fnv1a(normalizeText(parts.filter((p) => p).join("\n")));
}

function pacificNow(date) {
  try {
    const d = date === undefined ? new Date() : date;
    const f = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
    const p = {};
    for (const x of f.formatToParts(d)) p[x.type] = x.value;
    const hh = p.hour === "24" ? "00" : p.hour;
    return p.year + "-" + p.month + "-" + p.day + "T" + hh + ":" + p.minute;
  } catch (e) { return null; }
}

function validDate(y, m, d) {
  y = +y; m = +m; d = +d;
  if (y < 2000 || y > 2100) return false;
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

// "YYYY-MM-DD" or "YYYY-MM-DDTHH:MM" -> [date, time or null], else null
function parseWhen(s) {
  if (typeof s !== "string") return null;
  const m = WHEN_RE.exec(s);
  if (!m || !validDate(m[1], m[2], m[3])) return null;
  if (m[4] !== undefined) {
    if (+m[4] > 23 || +m[5] > 59) return null;
    return [s.slice(0, 10), s.slice(11, 16)];
  }
  return [s, null];
}
const validNow = (s) => typeof s === "string" && NOW_RE.test(s) && parseWhen(s) !== null;

function addDays(day, n) {
  const t = new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10) + n));
  return t.toISOString().slice(0, 10);
}

function windowOf(n) {
  const s = parseWhen(n && n.start);
  if (!s) return null;
  const from = s[0] + "T" + (s[1] || "00:00");
  if (n.end === null || n.end === undefined) return { from, until: null };
  const e = parseWhen(n.end);
  if (!e) return null;
  return { from, until: e[1] ? e[0] + "T" + e[1] : addDays(e[0], 1) + "T00:00" };
}

function lastDay(until) {
  return until.slice(11) === "00:00" ? addDays(until.slice(0, 10), -1) : until.slice(0, 10);
}

function strOk(v, lo, hi) {
  if (typeof v !== "string") return false;
  const n = len(normalizeText(v));
  return n >= lo && (hi === undefined || n <= hi);
}

function validateNotice(n) {
  if (!isObj(n)) return ["not an object"];
  const errs = [];
  for (const k of Object.keys(n)) if (NOTICE_KEYS.indexOf(k) < 0) errs.push("unknown field " + q(k));
  if (!(typeof n.id === "string" && ID_RE.test(n.id))) errs.push("bad id");
  const kind = n.kind;
  if (kind !== "banner" && kind !== "popup") errs.push("kind must be banner or popup");
  if (!(typeof n.ref === "string" && REF_RE.test(n.ref))) errs.push("ref must be holiday:<list>/<row> or promo:<restaurant>/<promo>");
  if (has(n, "approval") && !(typeof n.approval === "string" && APPROVAL_RE.test(n.approval))) errs.push("bad approval id");
  let always = has(n, "always_on") ? n.always_on : false;
  if (typeof always !== "boolean") { errs.push("always_on must be true or false"); always = false; }
  if (parseWhen(n.start) === null) errs.push("bad start");
  if (!has(n, "end")) errs.push("end is required (null only for always_on)");
  else if (n.end === null) { if (!always) errs.push("end is null but always_on is not true"); }
  else if (parseWhen(n.end) === null) errs.push("bad end");
  if (always) {
    if (has(n, "end") && n.end !== null) errs.push("always_on needs end null");
    if (String(has(n, "ref") ? n.ref : "").indexOf("promo:") !== 0) errs.push("always_on is only for promotions");
  }
  const bad = ["bad start", "bad end", "end is null but always_on is not true", "end is required (null only for always_on)", "always_on needs end null"];
  let windowOk = !errs.some((e) => bad.indexOf(e) >= 0);
  let w = null;
  if (windowOk) {
    w = windowOf(n);
    if (w.until !== null && !(w.from < w.until)) { errs.push("end is not after start"); windowOk = false; }
  }
  const text = n.text, lines = n.lines;
  const limit = kind === "banner" ? 160 : 600;
  const inWindow = (k) => !windowOk || !(k < w.from.slice(0, 10) || (w.until !== null && k > lastDay(w.until)));
  if (kind === "popup" && has(n, "lines")) {
    if (has(n, "text")) errs.push("a popup has either text or lines, not both");
    if (!isObj(lines) || !Object.keys(lines).length) errs.push("lines must be an object with at least one entry");
    else {
      for (const k of Object.keys(lines)) {
        if (k !== "*" && !(DAY_RE.test(k) && parseWhen(k))) errs.push("lines key " + q(k) + " is not * or a date");
        else if (k !== "*" && !inWindow(k)) errs.push("lines date " + k + " is outside the window");
        const arr = lines[k];
        if (!Array.isArray(arr) || arr.length < 1 || arr.length > 6) { errs.push("lines for " + q(k) + " must be 1 to 6 items"); continue; }
        arr.forEach((it, i) => {
          if (!(isObj(it) && Object.keys(it).every((x) => x === "label" || x === "text") && strOk(it.text, 1, 160) && (!has(it, "label") || strOk(it.label, 1, 40)))) errs.push("lines item " + (i + 1) + " for " + q(k) + " needs text (1 to 160 characters) and an optional label (1 to 40)");
        });
      }
    }
  } else if (!isObj(text) || !Object.keys(text).length) errs.push(kind === "popup" ? "popup needs text or lines" : "text must be an object with at least one entry");
  else {
    for (const k of Object.keys(text)) {
      if (k !== "*" && !(DAY_RE.test(k) && parseWhen(k))) errs.push("text key " + q(k) + " is not * or a date");
      else if (k !== "*" && !inWindow(k)) errs.push("text date " + k + " is outside the window");
      if (!strOk(text[k], 1, limit)) errs.push("text for " + q(k) + " must be 1 to " + limit + " characters");
    }
  }
  if (has(n, "text2")) {
    const t2 = n.text2, words = kind === "popup" && has(n, "lines") ? lines : text;
    if (!isObj(t2) || !Object.keys(t2).length) errs.push("text2 must be an object with at least one entry");
    else {
      for (const k of Object.keys(t2)) {
        if (k !== "*" && !(DAY_RE.test(k) && parseWhen(k))) errs.push("text2 key " + q(k) + " is not * or a date");
        else if (k !== "*") {
          if (!inWindow(k)) errs.push("text2 date " + k + " is outside the window");
          else if (isObj(words) && !has(words, k) && !has(words, "*")) errs.push("text2 date " + k + " has no words (text) for that day");
        }
        if (!strOk(t2[k], 1, 160)) errs.push("text2 for " + q(k) + " must be 1 to 160 characters");
      }
    }
  }
  if (has(n, "style") && !isObj(n.style)) errs.push("style must be an object");
  if (has(n, "label") && !strOk(n.label, 1, 40)) errs.push("label must be 1 to 40 characters");
  if (kind === "banner") {
    for (const k of ["title", "image", "delay_ms", "lines", "hint"]) if (has(n, k)) errs.push(k + " is for popups only");
    if (has(n, "placement") && n.placement !== "top" && n.placement !== "bottom") errs.push("placement must be top or bottom");
    if (has(n, "dismissible") && typeof n.dismissible !== "boolean") errs.push("dismissible must be true or false");
  }
  if (kind === "popup") {
    for (const k of ["placement", "dismissible"]) if (has(n, k)) errs.push(k + " is for banners only");
    if (!strOk(n.title, 1, 80)) errs.push("popup needs a title of 1 to 80 characters");
    if (has(n, "image")) {
      const im = n.image;
      if (!(isObj(im) && Object.keys(im).every((k) => ["src", "alt", "width", "height"].indexOf(k) >= 0) && typeof im.src === "string" && SRC_RE.test(im.src) && strOk(im.alt, 10, 300))) errs.push("image needs src (/path or https://) and alt of 10 to 300 characters");
      else for (const k of ["width", "height"]) if (has(im, k) && !(isInt(im[k]) && im[k] >= 1 && im[k] <= 4000)) errs.push("image " + k + " must be 1 to 4000");
    }
    if (has(n, "hint") && !strOk(n.hint, 1, 60)) errs.push("hint must be 1 to 60 characters");
    if (has(n, "delay_ms") && !(isInt(n.delay_ms) && n.delay_ms >= 0 && n.delay_ms <= 10000)) errs.push("delay_ms must be 0 to 10000");
  }
  if (has(n, "cta")) {
    const c = n.cta;
    if (!(isObj(c) && Object.keys(c).every((k) => ["label", "href", "track"].indexOf(k) >= 0) && strOk(c.label, 1, 40) && typeof c.href === "string" && HREF_RE.test(c.href) && (!has(c, "track") || ["order_click", "menu_click", "call_click"].indexOf(c.track) >= 0))) errs.push("cta needs label (1 to 40), href (https://, /path, tel: or mailto:) and optional track");
  }
  if (has(n, "pages")) {
    const p = n.pages;
    if (!(Array.isArray(p) && p.length >= 1 && p.length <= 20 && p.every((x) => typeof x === "string" && PAGE_RE.test(x)))) errs.push("pages must be 1 to 20 paths like /, /menu or /menu*, or *");
  }
  if (has(n, "dismiss") && ["visit", "until-changed", "every-load"].indexOf(n.dismiss) < 0) errs.push("dismiss must be visit, until-changed or every-load");
  if (has(n, "note") && !(typeof n.note === "string" && len(n.note) <= 200)) errs.push("note must be text up to 200 characters");
  return errs;
}

function validateConfig(cfg) {
  const out = { ok: false, fileErrors: [], noticeErrors: {}, warnings: [], notices: [] };
  try {
    if (!isObj(cfg)) { out.fileErrors.push("not a JSON object"); return out; }
    if (cfg.schema !== SCHEMA) out.fileErrors.push("schema must be " + SCHEMA);
    if (!(typeof cfg.site === "string" && ID_RE.test(cfg.site))) out.fileErrors.push("bad site");
    if (cfg.tz !== TZ) out.fileErrors.push("tz must be " + TZ);
    const ns = cfg.notices;
    if (!Array.isArray(ns)) out.fileErrors.push("notices must be a list");
    else if (ns.length > 50) out.fileErrors.push("more than 50 notices");
    if (out.fileErrors.length) return out;
    out.ok = true;
    for (const k of Object.keys(cfg)) if (TOP_KEYS.indexOf(k) < 0) out.warnings.push("unknown top-level field " + q(k) + " ignored");
    if (has(cfg, "style")) for (const m of styleIssues(cfg.style, "file", null)) out.warnings.push("style: " + m);
    const ids = ns.map((n) => (isObj(n) ? n.id : null));
    ns.forEach((n, i) => {
      const errs = validateNotice(n);
      const nid = isObj(n) ? n.id : null;
      if (typeof nid === "string" && ids.filter((x) => x === nid).length > 1) errs.push("duplicate id");
      const key = typeof nid === "string" && ID_RE.test(nid) ? nid : "#" + i;
      if (errs.length) { if (!has(out.noticeErrors, key)) out.noticeErrors[key] = []; out.noticeErrors[key].push(...errs); }
      else {
        out.notices.push(n);
        if (has(n, "style")) for (const m of styleIssues(n.style, "notice", n.kind)) out.warnings.push("notice " + n.id + " style: " + m);
      }
    });
  } catch (e) {
    return { ok: false, fileErrors: ["could not read the file"], noticeErrors: {}, warnings: [], notices: [] };
  }
  return out;
}

// ---------- look fields (1.1.0): every value is checked by pattern, enum or range before it can reach CSS ----------
// A validator is (value, issues, path) -> normalised value, or undefined when the value is not allowed.
const HEX6_RE = /^#[0-9a-fA-F]{6}$/;
const HEX8_RE = /^#[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?$/;
const FAMILY_RE = /^[A-Za-z0-9][A-Za-z0-9 -]{0,39}$/;
const VARNAME_RE = /^--[a-z0-9-]{1,40}$/;
const VARFONT_RE = /^var\((--[a-z0-9-]{1,40})\)$/;
const CLASS_RE = /^[a-z][a-z0-9-]{0,30}$/;
const isNum = (v) => typeof v === "number" && isFinite(v);
const r2 = (v) => { const x = Math.round(v * 100) / 100; return x === 0 ? 0 : x; };   // also turns -0 into 0
const own = (o, k) => (has(o, k) ? o[k] : undefined);
// a key name safe to put in a message (never reaches CSS)
const safeKey = (k) => String(k).slice(0, 40).replace(/[^A-Za-z0-9_.-]/g, "?");
const vEnum = (list) => (v) => (typeof v === "string" && list.indexOf(v) >= 0 ? v : undefined);
const vInt = (lo, hi) => (v) => (isInt(v) && v >= lo && v <= hi ? v : undefined);
const vPx3 = (lo, hi) => (v) => (isNum(v) && v >= lo && v <= hi ? Math.round(v * 1000) / 1000 || 0 : undefined);   // 3 decimals: line_height, letter_spacing
const vPx = (lo, hi) => (v) => (isNum(v) && v >= lo && v <= hi ? r2(v) : undefined);
const vHex = (v) => (typeof v === "string" && HEX6_RE.test(v) ? v.toLowerCase() : undefined);
const vHexA = (v) => (typeof v === "string" && HEX8_RE.test(v) ? v.toLowerCase() : undefined);
const vBool = (v) => (typeof v === "boolean" ? v : undefined);
const vClass = (v) => (typeof v === "string" && CLASS_RE.test(v) ? v : undefined);
const vWeight = (v) => (isInt(v) && v >= 100 && v <= 900 && v % 100 === 0 ? v : undefined);
const FONT_GENERIC = ["sans-serif", "serif"], TRANSFORM = ["none", "uppercase", "lowercase", "capitalize"];
const EASINGS = ["ease", "ease-out", "ease-in-out", "linear", "spring", "expo-out"];
// 2 values [v, h] or 4 values [top, right, bottom, left] -> always 4
function vPadding(v) {
  if (!Array.isArray(v) || (v.length !== 2 && v.length !== 4)) return undefined;
  const lim = vPx(0, 48), n = v.map((x) => lim(x));
  if (n.some((x) => x === undefined)) return undefined;
  return n.length === 2 ? [n[0], n[1], n[0], n[1]] : n;
}
const vPair32 = (v) => {
  if (!Array.isArray(v) || v.length !== 2) return undefined;
  const n = v.map((x) => vPx(0, 32)(x));
  return n.some((x) => x === undefined) ? undefined : n;
};
// "system", "inherit", "var(--name)" or a list of 1 to 4 family names
function vFont(v) {
  if (v === "system" || v === "inherit") return v;
  if (typeof v === "string") { const m = VARFONT_RE.exec(v); return m && VARNAME_RE.test(m[1]) ? v : undefined; }
  if (Array.isArray(v) && v.length >= 1 && v.length <= 4 && v.every((x) => typeof x === "string" && FAMILY_RE.test(x))) return v.slice();
  return undefined;
}
// an object with a closed set of keys. required: keys that must be valid or the whole object is refused
function vObj(spec, required) {
  return (v, issues, path) => {
    if (!isObj(v)) return undefined;
    const sub = [];
    const r = pickSpec(v, spec, sub, path);
    for (const m of sub) issues.push(m);
    for (const k of required || []) if (!has(r, k)) { issues.push(path + k + " is required: whole value ignored"); return undefined; }
    return r;
  };
}
const SHADOW_NAMED = ["none", "soft", "strong"];
const vLayer = vObj({ x: vPx(-64, 64), y: vPx(-64, 64), blur: vPx(0, 96), spread: vPx(-48, 48), color: vHexA }, ["blur", "color"]);
function vShadow(v, issues, path) {
  if (typeof v === "string") return SHADOW_NAMED.indexOf(v) >= 0 ? v : undefined;
  if (!Array.isArray(v) || v.length < 1 || v.length > 2) return undefined;
  const out = [];
  for (let i = 0; i < v.length; i++) {
    const l = vLayer(v[i], issues, path + i + ".");
    if (l === undefined || ["x", "y", "blur", "spread", "color"].some((k) => isObj(v[i]) && has(v[i], k) && !has(l, k))) return undefined;   // a bad number or colour refuses the whole shadow
    out.push({ x: has(l, "x") ? l.x : 0, y: has(l, "y") ? l.y : 0, blur: l.blur, spread: has(l, "spread") ? l.spread : 0, color: l.color });
  }
  return out;
}
const vBorderOf = (maxW) => vObj({ width: vPx(0, maxW), color: vHexA }, ["width", "color"]);
const vBorder = vBorderOf(8);
const vAccent = vObj({ side: vEnum(["top", "bottom", "left"]), width: vPx(1, 8), color: vHexA }, ["side", "width", "color"]);
const vIcon = vObj({ kind: vEnum(["square", "dot", "clock"]), size: vPx(4, 24), color: vHexA, gap: vPx(0, 24) }, ["kind"]);
const vFooterRule = vObj({ width: vPx(1, 4), color: vHexA }, ["width", "color"]);
const vFrame = vObj({ padding: vPx(0, 32), radius: vPx(0, 32), bg: vHex, border: vBorder }, []);
const SUB_SPEC = {
  color: vHex, font: vFont, font_generic: vEnum(FONT_GENERIC), font_size: vPx(10, 36), font_size_desktop: vPx(10, 36), font_weight: vWeight,
  font_style: vEnum(["normal", "italic"]), text_transform: vEnum(TRANSFORM), letter_spacing: vPx3(-0.05, 0.5), line_height: vPx3(1, 2),
  display: vEnum(["inline", "block"]), display_desktop: vEnum(["inline", "block"]),
};
const TITLE_SPEC = Object.assign({}, SUB_SPEC, { visible: vBool, font_size: vPx(10, 64), font_size_desktop: vPx(10, 64) });
const BANNER_SPEC = {
  bg: vHex, fg: vHex, link: vHex, font: vFont, font_generic: vEnum(FONT_GENERIC), font_size: vPx(10, 36), font_size_desktop: vPx(10, 36), font_weight: vWeight,
  font_style: vEnum(["normal", "italic"]), text_transform: vEnum(TRANSFORM), letter_spacing: vPx3(-0.05, 0.5), line_height: vPx3(1, 2), text_wrap: vEnum(["normal", "balance"]),
  align: vEnum(["center", "left"]), breakpoint: vInt(480, 1440), padding: vPadding, padding_desktop: vPadding, safe_area: vBool,
  label_style: vObj(SUB_SPEC, []), text2_style: vObj(SUB_SPEC, []), label_gap: vPair32, border: vBorder, radius: vPx(0, 32), shadow: vShadow, accent: vAccent,
  max_width: vPx(200, 1400), max_width_desktop: vPx(200, 1400), card_position: vEnum(["left", "center", "right"]), inset: vPx(0, 48), inset_desktop: vPx(0, 48),
  position: vEnum(["fixed", "static"]), icon: vIcon, enter: vEnum(["none", "fade", "slide-down", "slide-up"]), enter_ms: vInt(0, 1000), enter_distance: vPx(0, 40),
  enter_easing: vEnum(EASINGS), close_style: vEnum(["text", "x"]), close_color: vHexA, link_style: vEnum(["underline", "button"]), class: vClass,
};
const POPUP_SPEC = {
  bg: vHex, fg: vHex, accent: vHex, accent_fg: vHex, align: vEnum(["left", "center"]), font: vFont, font_generic: vEnum(FONT_GENERIC), font_size: vPx(10, 36), breakpoint: vInt(480, 1440),
  title_style: vObj(TITLE_SPEC, []), text_style: vObj(SUB_SPEC, []), text2_style: vObj(SUB_SPEC, []), label_style: vObj(SUB_SPEC, []),
  radius: vPx(0, 32), max_width: vPx(240, 900), padding: vPadding, border: vBorder, shadow: vShadow, image_frame: vFrame,
  close_style: vEnum(["text", "x-inside", "x-box", "x-outside"]), close_bg: vHexA, close_fg: vHex, close_border: vBorderOf(4),
  cta_style: vEnum(["button", "link-arrow"]), cta_closes: vBool, footer_layout: vEnum(["stack", "row"]), footer_rule: vFooterRule,
  backdrop: vPx(0, 0.9), backdrop_color: vHexA, enter: vEnum(["none", "fade", "slide-up", "zoom"]), enter_ms: vInt(0, 1000), enter_easing: vEnum(EASINGS), class: vClass,
};
function pickSpec(obj, spec, issues, path) {
  path = path || "";
  const out = {};
  for (const k of Object.keys(obj)) {
    if (!has(spec, k)) { issues.push(path + safeKey(k) + " is not a known field: ignored"); continue; }
    const v = spec[k](obj[k], issues, path + k + ".");
    if (v === undefined) issues.push(path + k + " has a value that is not allowed: ignored");
    else out[k] = v;
  }
  return out;
}
function fileOnly(k, v, issues) {
  if (k === "z") { if (!(isInt(v) && v >= 1 && v <= 2147483000)) issues.push("z has a value that is not allowed: ignored"); }
  else if (k === "offset_vars") { if (!(Array.isArray(v) && v.length <= 4 && v.every((x) => typeof x === "string" && VARNAME_RE.test(x)))) issues.push("offset_vars has a value that is not allowed: ignored"); }
  else if (!(typeof v === "string" && v.length >= 1 && v.length <= 200 && !/[\u0000-\u001f]/.test(v))) issues.push("container has a value that is not allowed: ignored");
}
// Returns { look, popup, issues }. level "file" or "notice"; kind "banner" or "popup" (notice level only).
// look: banner look fields, popup: popup look fields; only valid, normalised values (see STYLE-1.1-BRIEF.md, last section).
function sanitizeStyle(style, level, kind) {
  const issues = [], res = { look: {}, popup: {}, issues };
  if (style === undefined) return res;
  if (!isObj(style)) { issues.push("style is not an object: ignored"); return res; }
  const rest = Object.create(null);   // so a key named __proto__ stays an ordinary key and is reported
  for (const k of Object.keys(style)) {
    if (k === "popup") {
      if (level === "notice" && kind === "banner") issues.push("popup is for popup notices: ignored");
      else if (!isObj(style.popup)) issues.push("popup is not an object: ignored");
      else res.popup = pickSpec(style.popup, POPUP_SPEC, issues, "popup.");
    } else if (FILE_ONLY.indexOf(k) >= 0) {
      if (level === "notice") issues.push(k + " is only allowed in the file-level style: ignored");
      else fileOnly(k, style[k], issues);
    } else if (level === "notice" && kind === "popup") issues.push(safeKey(k) + " is not allowed here (a popup's look goes in style.popup): ignored");
    else rest[k] = style[k];
  }
  res.look = pickSpec(rest, BANNER_SPEC, issues);
  return res;
}
const FILE_ONLY = ["z", "offset_vars", "container"];
function styleIssues(style, level, kind) {
  try { return sanitizeStyle(style, level, kind).issues; } catch (e) { return ["style could not be read: ignored"]; }
}

function normPath(p) {
  p = typeof p === "string" && p ? p : "/";
  if (p[0] !== "/") p = "/" + p;
  while (p.length > 1 && p[p.length - 1] === "/") p = p.slice(0, -1);
  return p;
}

function matchPage(patterns, path) {
  try {
    path = normPath(path);
    for (const pat of patterns) {
      if (pat === "*") return true;
      if (pat.slice(-1) === "*") { if (path.indexOf(pat.slice(0, -1)) === 0) return true; }
      else if (normPath(pat) === path) return true;
    }
  } catch (e) { /* fall through */ }
  return false;
}

const pagesOf = (n) => (n.pages && n.pages.length ? n.pages : n.kind === "banner" ? ["*"] : ["/"]);

function resolveText(n, date) {
  try {
    const t = n.text;
    const v = has(t, date) ? t[date] : has(t, "*") ? t["*"] : undefined;
    return typeof v === "string" ? normalizeText(v) : null;
  } catch (e) { return null; }
}

function resolveLines(n, date) {
  try {
    const t = n.lines;
    const v = has(t, date) ? t[date] : has(t, "*") ? t["*"] : undefined;
    if (!Array.isArray(v)) return null;
    return v.map((it) => ({ label: it && typeof it.label === "string" && normalizeText(it.label) ? normalizeText(it.label) : null, text: normalizeText(it && it.text) }));
  } catch (e) { return null; }
}
// words for a day: text, or lines (popups)
const hasWords = (n, day) => (has(n, "lines") ? resolveLines(n, day) !== null : resolveText(n, day) !== null);

function resolved(n, day) {
  const b = n.kind === "banner";
  const r = {
    id: n.id, kind: n.kind, placement: b ? n.placement || "top" : null, ref: n.ref,
    approval: has(n, "approval") && n.approval ? n.approval : null,
    start: n.start, end: has(n, "end") ? n.end : null, always_on: n.always_on === true, date: day,
    label: n.label ? normalizeText(n.label) : null, title: n.title ? normalizeText(n.title) : null,
    text: resolveText(n, day), text2: has(n, "text2") ? resolveText({ text: n.text2 }, day) : null,
    lines: has(n, "lines") ? resolveLines(n, day) : null, hint: has(n, "hint") && typeof n.hint === "string" ? normalizeText(n.hint) : null,
    image: n.image ? Object.assign({}, n.image) : null, cta: n.cta ? Object.assign({}, n.cta) : null,
    pages: pagesOf(n).slice(), dismissible: b ? n.dismissible === true : false,
    dismiss: n.dismiss || "visit", delay_ms: b ? 0 : has(n, "delay_ms") ? n.delay_ms : 1200,
  };
  r.hash = noticeHash(r);
  return r;
}

// ---------- emergency hide switch (1.2.0): a remote list can only REMOVE notices that are already due ----------
const HIDE_SCHEMA = "dineably-notices-off/1";
const HASH8_RE = /^[0-9a-f]{8}$/;
function hideEntry(e) {
  if (!isObj(e)) return "not an object";
  if (!(typeof e.site === "string" && ID_RE.test(e.site))) return "bad site";
  if (!(typeof e.id === "string" && (e.id === "*" || ID_RE.test(e.id)))) return "bad id";
  const hash = has(e, "hash") ? e.hash : null;
  if (hash !== null && !(typeof hash === "string" && HASH8_RE.test(hash))) return "bad hash";
  const until = has(e, "until") ? e.until : null;
  if (until !== null && !validNow(until)) return "bad until";
  return { site: e.site, id: e.id, hash, until };
}
// Returns { ok, entries, errors }. ok false (entries []) means the whole file is ignored; a bad entry is skipped and the rest still apply.
function validateHideList(doc) {
  const out = { ok: false, entries: [], errors: [] };
  try {
    if (!isObj(doc)) { out.errors.push("not a JSON object"); return out; }
    if (doc.schema !== HIDE_SCHEMA) { out.errors.push("schema must be " + HIDE_SCHEMA); return out; }
    if (!Array.isArray(doc.hide)) { out.errors.push("hide must be a list"); return out; }
    if (doc.hide.length > 500) { out.errors.push("more than 500 entries"); return out; }
    out.ok = true;
    doc.hide.forEach((e, i) => {
      const r = hideEntry(e);
      if (typeof r === "string") out.errors.push("entry " + i + ": " + r + " (skipped)");
      else out.entries.push(r);
    });
  } catch (e) { return { ok: false, entries: [], errors: ["could not read the file"] }; }
  return out;
}
// shown: resolved notices already chosen (caps applied). Returns { shown, hidden }; a hide never adds, reorders or promotes anything.
function applyHide(shown, hideDoc, site, nowPT) {
  try {
    if (!Array.isArray(shown) || hideDoc === undefined || hideDoc === null || typeof site !== "string") return { shown, hidden: [] };
    const v = validateHideList(hideDoc);
    if (!v.ok || !v.entries.length) return { shown, hidden: [] };
    const nowOk = validNow(nowPT);
    const live = v.entries.filter((e) => e.site === site && (e.until === null || (nowOk && nowPT < e.until)));   // no usable clock: an entry with an end moment is not applied (show as scheduled)
    if (!live.length) return { shown, hidden: [] };
    const keep = [], hidden = [];
    for (const r of shown) {
      if (live.some((e) => (e.id === "*" || e.id === r.id) && (e.hash === null || e.hash === r.hash))) hidden.push({ id: r.id, reason: "remote-hide" });
      else keep.push(r);
    }
    return { shown: keep, hidden };
  } catch (e) { return { shown, hidden: [] }; }
}

function explainAt(cfg, nowPT, path, hideDoc) {
  return explainCore(cfg, nowPT, path, hideDoc, nowPT);
}

function explainCore(cfg, nowPT, path, hideDoc, hideNowPT) {
  const out = { now: nowPT, path: normPath(path), shown: [], hidden: [], errors: [] };
  try {
    if (!validNow(nowPT)) { out.errors.push({ id: null, error: "bad now" }); return out; }
    const v = validateConfig(cfg);
    for (const e of v.fileErrors) out.errors.push({ id: null, error: e });
    for (const k of Object.keys(v.noticeErrors)) {
      out.hidden.push({ id: k, reason: "invalid" });
      for (const e of v.noticeErrors[k]) out.errors.push({ id: k, error: e });
    }
    if (!v.ok) return out;
    const day = nowPT.slice(0, 10), banners = [], popups = [];
    for (const n of v.notices) {
      const w = windowOf(n), hide = (reason) => out.hidden.push({ id: n.id, reason });
      if (nowPT < w.from) hide("not-started");
      else if (w.until !== null && nowPT >= w.until) hide("ended");
      else if (!hasWords(n, day)) hide("no-text-for-date");
      else if (!matchPage(pagesOf(n), out.path)) hide("page-not-matched");
      else if (n.kind === "banner") { if (banners.length < 2) banners.push(resolved(n, day)); else hide("cap-banners"); }
      else if (popups.length < 1) popups.push(resolved(n, day)); else hide("cap-popup");
    }
    out.shown = banners.concat(popups);
    if (hideDoc !== undefined && hideDoc !== null) {
      const h = applyHide(out.shown, hideDoc, cfg.site, hideNowPT);
      out.shown = h.shown;
      for (const x of h.hidden) out.hidden.push(x);
    }
  } catch (e) {
    return { now: nowPT, path: out.path, shown: [], hidden: [], errors: [{ id: null, error: "internal error" }] };
  }
  return out;
}

function activeAt(cfg, nowPT, path, hideDoc) {
  return explainAt(cfg, nowPT, path === undefined ? "/" : path, hideDoc).shown;
}

function calendar(cfg, fromDate, days) {
  const out = [];
  try {
    const v = validateConfig(cfg);
    if (!v.ok || !(typeof fromDate === "string" && DAY_RE.test(fromDate) && parseWhen(fromDate)) || typeof days !== "number" || !isFinite(days)) return out;
    let d = fromDate;
    const count = Math.max(0, Math.min(Math.trunc(days), 400));
    for (let i = 0; i < count; i++) {
      const start = d + "T00:00", end = addDays(d, 1) + "T00:00", day = { date: d, notices: [] };
      for (const n of v.notices) {
        const w = windowOf(n);
        if (!(w.from < end && (w.until === null || w.until > start))) continue;
        if (!hasWords(n, d)) continue;
        const r = resolved(n, d);
        const entry = {
          id: r.id, kind: r.kind, placement: r.placement, ref: r.ref, text: r.text, label: r.label, title: r.title, hash: r.hash, pages: r.pages,
          from: w.from.slice(0, 10) === d && w.from.slice(11) !== "00:00" ? w.from.slice(11) : null,
          until: w.until !== null && w.until.slice(0, 10) === d ? w.until.slice(11) : null,
        };
        if (has(n, "text2")) entry.text2 = r.text2;
        if (has(n, "lines")) entry.lines = r.lines;
        if (has(n, "hint")) entry.hint = r.hint;
        day.notices.push(entry);
      }
      out.push(day);
      d = addDays(d, 1);
    }
  } catch (e) { /* return what we have */ }
  return out;
}

function parsePreview(search) {
  const res = { date: null, ids: [], ping: false, active: false };
  try {
    const u = new URLSearchParams(typeof search === "string" ? search : "");   // first occurrence wins; bad escapes stay as typed
    const raw = u.get("dn-date");
    if (raw !== null) {
      if (DAY_RE.test(raw) && parseWhen(raw)) res.date = raw + "T12:00";
      else if (validNow(raw)) res.date = raw;
    }
    for (let x of (u.get("dn-preview") || "").split(",")) {
      x = x.trim();
      if (x && ID_RE.test(x) && res.ids.indexOf(x) < 0) res.ids.push(x);
    }
    res.ids = res.ids.slice(0, 5);
    res.ping = u.get("dn-ping") === "1";
    res.active = !!(res.date || res.ids.length);
  } catch (e) { /* defaults */ }
  return res;
}

function previewAt(cfg, preview, realNowPT, path, hideDoc) {
  try {
    path = path === undefined ? "/" : path;
    if (!preview || !preview.active) return activeAt(cfg, realNowPT, path, hideDoc);
    if (!preview.ids || !preview.ids.length) return explainCore(cfg, preview.date, path, hideDoc, realNowPT).shown;   // the hide end moment is checked against the real time
    const v = validateConfig(cfg), out = [];
    if (!v.ok) return out;
    for (const n of v.notices) {
      if (preview.ids.indexOf(n.id) < 0) continue;
      const w = windowOf(n);
      let m;
      if (preview.date) m = preview.date;
      else if (validNow(realNowPT) && w.from <= realNowPT && (w.until === null || realNowPT < w.until)) m = realNowPT;
      else m = w.from;
      if (!hasWords(n, m.slice(0, 10))) continue;
      out.push(resolved(n, m.slice(0, 10)));
    }
    if (hideDoc !== undefined && hideDoc !== null) return applyHide(out, hideDoc, cfg.site, realNowPT).shown;
    return out;
  } catch (e) { return []; }
}

function pingPayload(cfg, r, opts) {
  const o = opts || {};
  return {
    site: cfg.site, event: "notice_view", page: typeof o.page === "string" ? o.page.slice(0, 500) : o.page, device: o.device, label: r.id,
    notice: { id: r.id, kind: r.kind, start: r.start, end: r.end === undefined ? null : r.end, hash: r.hash, v: VERSION, preview: !!o.preview },
  };
}

// Browser part, version 1.1.0. Concatenated after schedule-1.1.mjs (exports stripped) inside one IIFE by build.mjs.
// FORMATS.md sections 5 and 6. Never throws, never logs unless ?dn-debug=1.
var TRACK_URL = "https://analytics.dineably.com/track";
var HIDE_URL = "https://analytics.dineably.com/notices-off.json";   // fixed: not configurable from notices.json or the script tag
var HEX = /^#[0-9a-fA-F]{6}$/, VAR = /^--[a-z0-9-]{1,40}$/;
var SYSTEM_FONT = "system-ui,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

function main() {
  var w = window, d = document, de = d.documentElement;
  if (w.DineablyNotices || w.__dnStarting) return;
  w.__dnStarting = 1;
  var tag = d.currentScript || d.querySelector('script[src*="/dineably/notices-"]');
  var dataSite = tag && tag.getAttribute("data-site");
  var cfgUrl = (tag && tag.getAttribute("data-config")) || "/notices.json";
  var debug = /[?&]dn-debug=1(&|$)/.test(w.location.search);
  var log = function (e) { if (debug) try { w.console.log("[dineably-notices]", e); } catch (x) { /* none */ } };

  var cfg, site, st = {}, preview, stopped = false, mem = {}, pinged = {}, pendingPing = {};
  var root, topEl, botEl, styleEl, ro, offVars = [], curSig = null, offsetSet = false;
  var popup = null, popupDone = false, pending = null, timers = [];
  var hide = { state: "unused", doc: null, updated: null, hidden: [], busy: false }, waitWhy = null;   // emergency hide switch (1.2.0)
  var looks = {};   // notice id -> { kind, look (banner fields), popup (popup fields) } after sanitising; nothing else ever reaches CSS

  function stop(e) {
    stopped = true; log(e);
    try { timers.forEach(function (t) { clearInterval(t); clearTimeout(t); }); if (pending) clearTimeout(pending.t); } catch (x) { /* none */ }
    try { if (ro) ro.disconnect(); } catch (x) { /* none */ }
    try { closePopup(true); } catch (x) { /* none */ }
    try { if (root && root.parentNode) root.parentNode.removeChild(root); if (styleEl && styleEl.parentNode) styleEl.parentNode.removeChild(styleEl); } catch (x) { /* none */ }
    try { if (offsetSet) offVars.forEach(function (n) { de.style.removeProperty(n); }); de.removeAttribute("data-dn-active"); de.removeAttribute("data-dn-hidden"); } catch (x) { /* none */ }
  }
  function guard(f) { return function () { if (stopped) return; try { return f.apply(this, arguments); } catch (e) { stop(e); } }; }

  // ---- settings ----
  function load() {
    if (typeof w.fetch !== "function") return;
    var ctl = w.AbortController ? new w.AbortController() : null, done = false;
    var t = setTimeout(function () { done = true; if (ctl) ctl.abort(); }, 4000);
    w.fetch(cfgUrl, { cache: "no-cache", credentials: "omit", signal: ctl ? ctl.signal : undefined }).then(function (r) {
      if (r.status !== 200) throw new Error("status " + r.status);
      return r.text();
    }).then(function (txt) {
      clearTimeout(t);
      if (done) return;
      var c = JSON.parse(txt);
      if (!validateConfig(c).ok) throw new Error("bad file");
      if (dataSite && dataSite !== c.site) throw new Error("site mismatch");
      cfg = c; site = c.site;
      if (d.readyState === "loading") d.addEventListener("DOMContentLoaded", guard(begin)); else guard(begin)();
    }).catch(function (e) { clearTimeout(t); log(e); });
  }

  function style() {
    var s = isObj(cfg.style) ? cfg.style : {}, p = isObj(s.popup) ? s.popup : {};
    var hex = function (v, def) { return typeof v === "string" && HEX.test(v) ? v : def; };
    st.bg = hex(s.bg, "#1f2937"); st.fg = hex(s.fg, "#ffffff"); st.link = hex(s.link, st.fg);
    st.z = isInt(s.z) && s.z >= 1 && s.z <= 2147483000 ? s.z : 1000;
    st.vars = Array.isArray(s.offset_vars) ? s.offset_vars.filter(function (v) { return typeof v === "string" && VAR.test(v); }).slice(0, 4) : ["--notice-h"];
    st.container = typeof s.container === "string" ? s.container : null;
    st.pbg = hex(p.bg, "#ffffff"); st.pfg = hex(p.fg, "#111827"); st.pacc = hex(p.accent, "#1f2937"); st.paccfg = hex(p.accent_fg, "#ffffff");
    offVars = st.vars;
    var fileLook = safeSanitize(cfg.style, "file");
    validateConfig(cfg).notices.forEach(function (n) {
      if (typeof n.id !== "string" || !ID_OK.test(n.id)) return;
      var nl = safeSanitize(n.style, "notice", n.kind);
      looks[n.id] = { kind: n.kind, placement: n.placement === "bottom" ? "bottom" : "top", look: mergeLook(fileLook.look, nl.look), popup: mergeLook(fileLook.popup, nl.popup) };
    });
  }
  function safeSanitize(sty, level, kind) {
    try { var r = sanitizeStyle(sty, level, kind); return { look: isObj(r.look) ? r.look : {}, popup: isObj(r.popup) ? r.popup : {} }; } catch (e) { log(e); return { look: {}, popup: {} }; }
  }
  var SUBS = ["label_style", "text2_style", "title_style", "text_style"];
  function mergeLook(a, b) {
    var o = {}, k;
    for (k in a) if (Object.prototype.hasOwnProperty.call(a, k)) o[k] = a[k];
    for (k in b) if (Object.prototype.hasOwnProperty.call(b, k)) {
      if (SUBS.indexOf(k) >= 0 && isObj(a[k]) && isObj(b[k])) { var m = {}, j; for (j in a[k]) if (Object.prototype.hasOwnProperty.call(a[k], j)) m[j] = a[k][j]; for (j in b[k]) if (Object.prototype.hasOwnProperty.call(b[k], j)) m[j] = b[k][j]; o[k] = m; } else o[k] = b[k];
    }
    return o;
  }

  // ---- look CSS (1.1.0). The sanitiser has already checked every value; each one is checked AGAIN here and every
  // declaration passes through dec(), which drops it if it holds ; { } < > \ " ' ` url( expression( @import or a comment. ----
  var BAD = /[;{}<>\\"'`]|url\(|expression\(|@import|\/\*/i;
  var C6 = /^#[0-9a-f]{6}$/i, C8 = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i, ID_OK = /^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/;
  var FAM = /^[A-Za-z0-9][A-Za-z0-9 -]{0,39}$/, VARN = /^var\((--[a-z0-9-]{1,40})\)$/, CLS = /^[a-z][a-z0-9-]{0,30}$/;
  var EASE = { "ease": "ease", "ease-out": "ease-out", "ease-in-out": "ease-in-out", "linear": "linear", "spring": "cubic-bezier(0.22,1,0.36,1)", "expo-out": "cubic-bezier(0.16,1,0.3,1)" };
  var SH_BANNER = { none: "none", soft: "0 4px 18px rgba(0,0,0,.3)", strong: "0 8px 30px rgba(0,0,0,.45)" };
  var SH_POPUP = { none: "none", soft: "0 12px 40px rgba(0,0,0,.35)", strong: "0 20px 60px rgba(0,0,0,.55)" };
  var HIDDEN = "position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0;";
  var SVGNS = "http://www.w3.org/2000/svg";
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function nm(v, lo, hi) {
    if (typeof v !== "number" || !isFinite(v) || v < lo || v > hi) return null;
    var s = String(Math.round(v * 1000) / 1000);
    return /^-?\d+(\.\d+)?$/.test(s) ? s : null;
  }
  function px(v, lo, hi) { var s = nm(v, lo, hi); return s === null ? null : s + "px"; }
  function en(v, list) { return typeof v === "string" && list.indexOf(v) >= 0 ? v : null; }
  function c6(v) { return typeof v === "string" && C6.test(v) ? v.toLowerCase() : null; }
  function c8(v) { return typeof v === "string" && C8.test(v) ? v.toLowerCase() : null; }
  function dec(p, v, q) {
    if (v === null || v === undefined || v === "") return "";
    v = String(v);
    if (BAD.test(q ? v.replace(/["']/g, "") : v)) return "";
    return p + ":" + v + ";";
  }
  function rule(sel, body) { return body ? sel + "{" + body + "}" : ""; }
  function fam(f, g) {
    var gen = g === "serif" ? "serif" : "sans-serif";
    if (f === "system") return SYSTEM_FONT;
    if (f === "inherit") return "inherit";
    if (typeof f === "string") { var m = VARN.exec(f); return m ? "var(" + m[1] + "," + gen + ")" : null; }
    if (Array.isArray(f) && f.length >= 1 && f.length <= 4 && f.every(function (x) { return typeof x === "string" && FAM.test(x); })) return f.map(function (x) { return '"' + x + '"'; }).join(",") + "," + gen;
    return null;
  }
  function em(v) { var s = nm(v, -0.05, 0.5); return s === null ? null : s + "em"; }
  function wt(v) { return typeof v === "number" && v >= 100 && v <= 900 && v % 100 === 0 ? String(v) : null; }
  var STY = ["normal", "italic"], TT = ["none", "uppercase", "lowercase", "capitalize"], DSP = ["inline", "block"];
  // label_style / text2_style / title_style / text_style: base declarations and the desktop ones
  function subBase(o) {
    if (!isObj(o)) return "";
    return dec("color", c6(o.color)) + dec("font-family", fam(o.font, o.font_generic), 1) + dec("font-size", px(o.font_size, 8, 72)) + dec("font-weight", wt(o.font_weight)) +
      dec("font-style", en(o.font_style, STY)) + dec("text-transform", en(o.text_transform, TT)) + dec("letter-spacing", em(o.letter_spacing)) + dec("line-height", nm(o.line_height, 1, 2)) + dec("display", en(o.display, DSP));
  }
  function subDesk(o) { return isObj(o) ? dec("font-size", px(o.font_size_desktop, 8, 72)) + dec("display", en(o.display_desktop, DSP)) : ""; }
  function bpOf(v) { return isInt(v) && v >= 480 && v <= 1440 ? v : 768; }
  function shadow(s, map) {
    if (typeof s === "string") return own(map, s) ? map[s] : null;
    if (!Array.isArray(s)) return null;
    var out = [];
    s.slice(0, 2).forEach(function (l) {
      if (!isObj(l)) return;
      var x = px(l.x, -64, 64), y = px(l.y, -64, 64), b = px(l.blur, 0, 96), sp = px(l.spread, -48, 48), c = c8(l.color);
      if (x !== null && y !== null && b !== null && sp !== null && c) out.push(x + " " + y + " " + b + " " + sp + " " + c);
    });
    return out.length ? out.join(",") : null;
  }
  function border(b) { return isObj(b) && px(b.width, 0, 8) !== null && c8(b.color) ? px(b.width, 0, 8) + " solid " + c8(b.color) : null; }
  function pad4(p) {
    if (!Array.isArray(p) || (p.length !== 2 && p.length !== 4)) return null;
    var a = p.length === 2 ? [p[0], p[1], p[0], p[1]] : p, o = [];
    for (var i = 0; i < 4; i++) { var s = nm(a[i], 0, 48); if (s === null) return null; o.push(+s); }
    return o;
  }
  function plain(p) { return p[0] + "px " + p[1] + "px " + p[2] + "px " + p[3] + "px"; }
  function motionWrap(css) { return css ? "@media (prefers-reduced-motion:no-preference){" + css + "}" : ""; }
  function enterCss(sel, kf, ms, ease, dist) {
    var msv = nm(ms, 0, 1000); if (msv === null) msv = "180";
    var e = own(EASE, ease) ? EASE[ease] : "ease-out";
    return motionWrap(rule(sel, (dist ? dec("--dn-d", dist) : "") + dec("animation", kf + " " + msv + "ms " + e + " both")));
  }

  function bannerLookCss(id, L, placement) {
    var top = placement !== "bottom", A = "#dineably-notices .dn-banner.dn-v-" + id, bp = bpOf(L.breakpoint);
    var base = "", dsk = "", c = "", dc = "", body = "", dbody = "";
    var safe = L.safe_area === true, padB = pad4(L.padding), padD = pad4(L.padding_desktop);
    var mw = nm(L.max_width, 200, 1400), mwD = nm(L.max_width_desktop, 200, 1400);
    // colours, font, alignment
    c += dec("background", c6(L.bg)) + dec("color", c6(L.fg)) + dec("font-family", fam(L.font, L.font_generic), 1);
    var align = en(L.align, ["center", "left"]);
    if (align === "left") c += "text-align:left;justify-content:flex-start;"; else if (align === "center") c += "text-align:center;";
    // padding (4 values, safe area, content width of a top bar)
    var padExpr = function (p, m) {
      var l = p[3] + "px", r = p[1] + "px";
      if (safe) { l = "max(" + l + ",env(safe-area-inset-left,0px))"; r = "max(" + r + ",env(safe-area-inset-right,0px))"; }
      if (top && m) { var h = "calc((100% - " + m + "px) / 2)"; l = "max(" + l + "," + h + ")"; r = "max(" + r + "," + h + ")"; }
      return p[0] + "px " + r + " " + p[2] + "px " + l;
    };
    var DEFP = [8, 14, 8, 14];
    if (padB || safe || (top && mw)) c += dec("padding", padExpr(padB || DEFP, top ? mw : null));
    if (padD || (top && mwD)) dc += dec("padding", padExpr(padD || padB || DEFP, top ? (mwD || mw) : null));
    // border, accent line, radius, shadow
    c += dec("border", border(L.border));
    if (isObj(L.accent) && en(L.accent.side, ["top", "bottom", "left"]) && px(L.accent.width, 1, 8) !== null && c8(L.accent.color)) c += dec("border-" + L.accent.side, px(L.accent.width, 1, 8) + " solid " + c8(L.accent.color));
    c += dec("border-radius", px(L.radius, 0, 32)) + dec("box-shadow", shadow(L.shadow, SH_BANNER));
    // width of a bottom card, its place
    var cardPos = en(L.card_position, ["left", "center", "right"]);
    if (!top) {
      if (mw || mwD || cardPos) c += "width:100%;box-sizing:border-box;align-self:center;" + (mw ? dec("max-width", mw + "px") : "");
      if (cardPos) dc += "align-self:" + (cardPos === "left" ? "flex-start" : cardPos === "right" ? "flex-end" : "center") + ";" + dec("max-width", (mwD || mw || "560") + "px");
      else if (mwD) dc += dec("max-width", mwD + "px");
    }
    // words
    body += dec("font-size", px(L.font_size, 10, 36)) + dec("font-weight", wt(L.font_weight)) + dec("font-style", en(L.font_style, STY)) + dec("text-transform", en(L.text_transform, TT)) +
      dec("letter-spacing", em(L.letter_spacing)) + dec("line-height", nm(L.line_height, 1, 2)) + dec("text-wrap", en(L.text_wrap, ["normal", "balance"]));
    dbody += dec("font-size", px(L.font_size_desktop, 10, 36));
    var out = rule(A, c) + rule(A + " .dn-body", body);
    // label and text2
    var ls = isObj(L.label_style) ? L.label_style : null, gap = Array.isArray(L.label_gap) && L.label_gap.length === 2 ? L.label_gap : [0, 8];
    var rowG = nm(gap[0], 0, 32), colG = nm(gap[1], 0, 32);
    if (rowG === null) rowG = "0"; if (colG === null) colG = "8";
    var lm = function (disp) { return disp === "block" ? "margin:0 0 " + rowG + "px 0;" : "margin:0 " + colG + "px 0 0;"; };
    var lDisp = (ls && en(ls.display, DSP)) || "inline", lDispD = ls && en(ls.display_desktop, DSP);
    if (ls || L.label_gap) out += rule(A + " .dn-label", subBase(ls) + lm(lDisp));
    var t2 = isObj(L.text2_style) ? L.text2_style : null;
    if (t2) out += rule(A + " .dn-text2", subBase(t2));
    var dl = (ls ? subDesk(ls) : "") + (lDispD ? lm(lDispD) : "");
    // icon
    if (isObj(L.icon) && en(L.icon.kind, ["square", "dot", "clock"])) {
      var sz = px(L.icon.size, 4, 24) || "8px", gp = nm(L.icon.gap, 0, 24); if (gp === null) gp = "8";
      out += rule(A + " .dn-icon", dec("width", sz) + dec("height", sz) + dec("margin-right", (+gp - 8) + "px") + dec("color", c8(L.icon.color)));
      out += rule(A + " .dn-icon.dn-icon-in", dec("margin-right", gp + "px"));
    }
    // links
    var lk = c6(L.link) || c6(L.fg);
    if (lk) out += rule(A + " a", dec("color", lk));
    if (L.link_style === "button") out += rule(A + " a.dn-cta", "display:inline-block;text-decoration:none;padding:2px 12px;border-radius:999px;font-weight:700;" + dec("background", lk || st.link) + dec("color", c6(L.bg) || st.bg));
    // close button
    out += rule(A + " .dn-x", dec("color", c8(L.close_color)));
    if (c6(L.fg)) out += rule(A + " a:focus-visible," + A + " .dn-x:focus-visible", dec("outline-color", c6(L.fg)));
    if (padB || padD) {
      var cm = function (p) { return "margin:-" + Math.min(8, p[0]) + "px -" + Math.min(10, p[1]) + "px -" + Math.min(8, p[2]) + "px 0;"; };
      if (padB) out += rule(A + " .dn-x", cm(padB));
      if (padD) dsk += rule(A + " .dn-x", cm(padD));
    }
    // desktop block
    var dd = rule(A, dc) + rule(A + " .dn-body", dbody) + rule(A + " .dn-label", dl) + (t2 ? rule(A + " .dn-text2", subDesk(t2)) : "") + dsk;
    if (dd) out += "@media (min-width:" + bp + "px){" + dd + "}";
    // bottom block position: gap to the screen edges, phones and desktop
    if (!top) {
      var ins = nm(L.inset, 0, 48), insD = nm(L.inset_desktop, 0, 48);
      if (ins !== null || insD !== null || safe) {
        var B = "#dineably-notices .dn-bot.dn-b-" + id;
        var ib = function (v) {
          return dec("left", safe ? "max(" + v + "px,env(safe-area-inset-left,0px))" : v + "px") + dec("right", safe ? "max(" + v + "px,env(safe-area-inset-right,0px))" : v + "px") +
            dec("bottom", safe ? "max(" + v + "px,env(safe-area-inset-bottom,0px))" : v + "px");
        };
        out += rule(B, ib(ins === null ? "12" : ins));
        if (insD !== null) out += "@media (min-width:" + bp + "px){" + rule(B, ib(insD)) + "}";
      }
    }
    // enter motion
    var ent = en(L.enter, ["fade", "slide-down", "slide-up"]);
    if (ent) out += enterCss(A, ent === "fade" ? "dn-fade" : ent === "slide-down" ? "dn-sd" : "dn-su", L.enter_ms, L.enter_easing, ent === "fade" ? null : px(L.enter_distance, 0, 40) || "12px");
    return out;
  }

  function rgba(hex, op) {
    var h = c8(hex) || "#000000", a = h.length === 9 ? parseInt(h.slice(7, 9), 16) / 255 : 1;
    var al = (op === null ? (h.length === 9 ? a : 0.55) : +op * a);
    return "rgba(" + parseInt(h.slice(1, 3), 16) + "," + parseInt(h.slice(3, 5), 16) + "," + parseInt(h.slice(5, 7), 16) + "," + Math.round(al * 1000) / 1000 + ")";
  }
  function lightColor(hex) {
    var h = c8(hex) || "#000000";
    return (0.2126 * parseInt(h.slice(1, 3), 16) + 0.7152 * parseInt(h.slice(3, 5), 16) + 0.0722 * parseInt(h.slice(5, 7), 16)) / 255 > 0.62;
  }
  function popupLookCss(id, P) {
    var B = ".dn-popup-backdrop.dn-v-" + id, G = B + " .dn-dialog", bp = bpOf(P.breakpoint), out = "", c = "", dsk = "";
    var cs = en(P.close_style, ["text", "x-inside", "x-box", "x-outside"]), fg = c6(P.fg), center = en(P.align, ["left", "center"]) === "center";
    var bo = nm(P.backdrop, 0, 0.9), bcol = c8(P.backdrop_color);
    var bd = (bo !== null || bcol) ? dec("background", rgba(bcol, bo)) : "";
    if (cs === "x-outside") bd += "padding:28px;";
    out += rule(B, bd);
    if (bcol && lightColor(bcol)) out += rule(B + " .dn-hint", "color:rgba(17,24,39,.85);");
    var pd = pad4(P.padding);
    c += dec("background", c6(P.bg)) + dec("color", fg) + dec("font-family", fam(P.font, P.font_generic), 1) + dec("font-size", px(P.font_size, 10, 36)) + dec("border-radius", px(P.radius, 0, 32)) +
      dec("max-width", px(P.max_width, 240, 900)) + (pd ? dec("padding", plain(pd)) : "") + dec("border", border(P.border)) + dec("box-shadow", shadow(P.shadow, SH_POPUP));
    if (center) c += "text-align:center;";
    if (cs === "x-outside") c += "overflow:visible;max-height:none;";
    out += rule(G, c);
    if (fg) out += rule(G + " .dn-title," + G + " .dn-text," + G + " .dn-text2," + G + " .dn-line-label," + G + " .dn-close", dec("color", fg));
    if (px(P.font_size, 10, 36)) out += rule(G + " .dn-text," + G + " .dn-text2", dec("font-size", px(P.font_size, 10, 36)));
    // title (visible or for screen readers only), words, second line, line labels
    var ts = isObj(P.title_style) ? P.title_style : null, hide = ts && ts.visible === false;
    out += rule(G + " .dn-title", subBase(ts) + (hide ? HIDDEN : "") + ((cs === "x-inside" || cs === "x-box") && !hide ? "padding-right:40px;" : ""));
    out += rule(G + " .dn-text", subBase(P.text_style)) + rule(G + " .dn-text2", subBase(P.text2_style)) + rule(G + " .dn-line-label", subBase(P.label_style));
    dsk += rule(G + " .dn-title", subDesk(ts)) + rule(G + " .dn-text", subDesk(P.text_style)) + rule(G + " .dn-text2", subDesk(P.text2_style)) + rule(G + " .dn-line-label", subDesk(P.label_style));
    if (isObj(P.image_frame)) {
      var f = P.image_frame;
      out += rule(G + " .dn-img", dec("padding", px(f.padding, 0, 32)) + dec("background", c8(f.bg)) + dec("border", border(f.border)) + dec("border-radius", px(f.radius, 0, 32)));
    }
    // close button
    var cbg = c8(P.close_bg), cfg = c6(P.close_fg), cbd = isObj(P.close_border) && px(P.close_border.width, 0, 4) !== null && c8(P.close_border.color) ? px(P.close_border.width, 0, 4) + " solid " + c8(P.close_border.color) : null;
    var round = P.radius === 0 ? "0" : "50%";
    if (cs === "x-inside" || cs === "x-box" || cs === "x-outside") {
      var o = cs === "x-outside", bx = cs === "x-box";
      out += rule(G + " .dn-close", "position:absolute;z-index:1;margin:0;width:44px;height:44px;min-width:44px;min-height:44px;padding:0;display:flex;align-items:center;justify-content:center;font:400 28px/1 system-ui,-apple-system,sans-serif;text-decoration:none;" +
        "top:" + (o ? "-16" : "8") + "px;right:" + (o ? "-16" : "8") + "px;" + "border-radius:" + (o ? round : bx ? (P.radius === 0 ? "0" : "8px") : "8px") + ";" +
        dec("background", cbg || (o ? "#ffffff" : "transparent")) + dec("color", cfg || (o ? "#111827" : fg || st.pfg)) + (cbd ? dec("border", cbd) : (bx ? dec("border", "1px solid " + (cfg || fg || st.pfg)) : "")) + (o ? "box-shadow:0 2px 10px rgba(0,0,0,.35);" : ""));
    } else if (cbg || cfg || cbd) out += rule(G + " .dn-close", dec("background", cbg) + dec("color", cfg) + dec("border", cbd));
    // button or link-arrow, footer
    var arrow = P.cta_style === "link-arrow";
    var acc = c6(P.accent), accfg = c6(P.accent_fg);
    if (arrow) { if (acc) out += rule(G + " .dn-cta", dec("text-decoration-color", acc)); }
    else if (acc || accfg) out += rule(G + " .dn-cta", dec("background", acc) + dec("color", accfg));
    var fr = isObj(P.footer_rule) && px(P.footer_rule.width, 1, 4) !== null && c8(P.footer_rule.color) ? px(P.footer_rule.width, 1, 4) + " solid " + c8(P.footer_rule.color) : null;
    if (fr) out += rule(G + " .dn-footer", dec("border-top", fr) + "padding-top:14px;margin-top:4px;");
    // enter motion (reduced motion: none)
    var ent = en(P.enter, ["none", "fade", "slide-up", "zoom"]);
    if (ent === "none") out += rule(B + "," + G, "animation:none;");
    else if (ent) {
      out += enterCss(B, "dn-fade", P.enter_ms, P.enter_easing, null);
      if (ent === "slide-up") out += enterCss(G, "dn-pop-up", P.enter_ms, P.enter_easing, null); else if (ent === "zoom") out += enterCss(G, "dn-pop-zoom", P.enter_ms, P.enter_easing, null);
    }
    if (dsk) out += "@media (min-width:" + bp + "px){" + dsk + "}";
    return out;
  }
  function looksCss() {
    var out = "@keyframes dn-sd{from{transform:translateY(calc(var(--dn-d,12px) * -1));opacity:0}to{transform:none;opacity:1}}@keyframes dn-su{from{transform:translateY(var(--dn-d,12px));opacity:0}to{transform:none;opacity:1}}" +
      "@keyframes dn-pop-up{from{transform:translateY(28px);opacity:0}to{transform:none;opacity:1}}@keyframes dn-pop-zoom{from{transform:scale(.92);opacity:0}to{transform:none;opacity:1}}";
    Object.keys(looks).forEach(function (id) {
      var e = looks[id];
      try { out += e.kind === "banner" ? bannerLookCss(id, e.look, e.placement) : popupLookCss(id, e.popup); } catch (x) { log(x); }
    });
    return out;
  }

  var CSS = function () {
    var z = st.z, I = "#dineably-notices ", B = ".dn-popup-backdrop ";
    return I + ".dn-top{position:fixed;top:0;left:0;right:0;z-index:" + z + ";margin:0;padding:0}" +
      I + ".dn-top.dn-static{position:static}" +
      I + ".dn-bot{position:fixed;left:12px;right:12px;bottom:12px;margin:0 auto;max-width:560px;z-index:" + z + ";display:flex;flex-direction:column;gap:8px;padding:0}" +
      I + ".dn-bot.dn-wide{max-width:none;margin:0}" +
      I + ".dn-banner{box-sizing:border-box;display:flex;align-items:center;justify-content:center;gap:8px;margin:0;padding:8px 14px;background:" + st.bg + ";color:" + st.fg + ";font:15px/1.45 " + SYSTEM_FONT + ";text-align:center;overflow-wrap:anywhere;word-break:break-word}" +
      I + ".dn-bot .dn-banner{border-radius:10px;box-shadow:0 4px 18px rgba(0,0,0,.3);text-align:left;justify-content:space-between}" +
      I + ".dn-banner,#dineably-notices .dn-banner *," + B + ",.dn-popup-backdrop *{text-shadow:none}" +
      I + ".dn-body{flex:1 1 auto;min-width:0;font-size:15px;line-height:1.45}" +
      I + ".dn-text2{display:block}" +
      I + ".dn-icon{display:block;flex:none;box-sizing:border-box;width:8px;height:8px;margin-right:0}" +
      I + ".dn-icon-square,#dineably-notices .dn-icon-dot{background:currentColor}" + I + ".dn-icon-dot{border-radius:50%}" + I + ".dn-icon.dn-icon-in{display:inline-block;vertical-align:middle;margin-right:8px}" + I + ".dn-icon svg{display:block;width:100%;height:100%}" +
      I + ".dn-banner a{color:" + st.link + ";text-decoration:underline;font-weight:600}" +
      I + ".dn-x{flex:0 0 auto;box-sizing:border-box;min-width:44px;min-height:44px;margin:-8px -10px -8px 0;padding:0;border:0;background:transparent;color:inherit;font:inherit;font-size:24px;line-height:1;cursor:pointer}" +
      I + ".dn-x.dn-x-text{font-size:14px;text-decoration:underline;padding:0 10px}" +
      I + ".dn-hold{visibility:hidden}" +
      B + "{position:fixed;top:0;right:0;bottom:0;left:0;z-index:" + (z + 10) + ";display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;background:rgba(0,0,0,.55);overflow:auto}" +
      "@media (prefers-reduced-motion:no-preference){" + B + "{animation:dn-fade .18s ease-out}}@keyframes dn-fade{from{opacity:0}to{opacity:1}}" +
      B + ".dn-dialog{outline:none;position:relative;box-sizing:border-box;width:100%;max-width:480px;max-height:calc(100vh - 32px);overflow:auto;margin:auto;padding:24px 20px 20px;border-radius:12px;background:" + st.pbg + ";color:" + st.pfg + ";font:16px/1.5 " + SYSTEM_FONT + ";text-align:left;box-shadow:0 12px 40px rgba(0,0,0,.35)}" +
      B + ".dn-dialog *{box-sizing:border-box}" +
      B + ".dn-close{display:block;min-width:44px;min-height:44px;margin:-12px -8px 4px auto;padding:0 12px;border:0;border-radius:8px;background:transparent;color:" + st.pfg + ";font:600 16px/1 system-ui,sans-serif;cursor:pointer;text-decoration:underline}" +
      B + ".dn-title{margin:0 0 8px;font-size:22px;line-height:1.25;font-weight:700;color:" + st.pfg + "}" +
      B + ".dn-text{margin:0 0 14px;font-size:16px;line-height:1.5;color:" + st.pfg + "}" +
      B + ".dn-text2{margin:0 0 14px;font-size:16px;line-height:1.5;color:" + st.pfg + "}" +
      B + ".dn-lines{margin:0 0 14px}" + B + ".dn-line{margin:0 0 16px}" + B + ".dn-line:last-child{margin-bottom:0}" + B + ".dn-lines .dn-text{margin:0}" +
      B + ".dn-line-label{display:block;margin:0 0 2px;font-size:14px;font-weight:700;line-height:1.3;color:" + st.pfg + "}" +
      B + ".dn-img{display:block;max-width:100%;height:auto;margin:0 0 14px;border-radius:8px}" +
      B + ".dn-dialog.dn-center .dn-img{margin-left:auto;margin-right:auto}" +
      B + ".dn-cta{display:flex;align-items:center;justify-content:center;min-height:44px;padding:10px 16px;border-radius:8px;background:" + st.pacc + ";color:" + st.paccfg + ";font-size:16px;font-weight:700;text-decoration:none}" +
      B + ".dn-cta.dn-cta-link{display:inline-flex;justify-content:flex-start;padding:10px 0;background:transparent;color:inherit;border-radius:0;text-decoration:underline}" +
      B + ".dn-cta.dn-cta-link::after{content:\"\\2192\";margin-left:6px;display:inline-block;text-decoration:none}" +
      B + ".dn-footer.dn-footer-row{display:flex;align-items:center;justify-content:space-between;gap:12px}" +
      B + ".dn-footer-row .dn-foot-words{flex:1 1 auto;min-width:0}" + B + ".dn-foot-words .dn-text,.dn-popup-backdrop .dn-foot-words .dn-text2{margin:0}" + B + ".dn-foot-words .dn-text + .dn-text2{margin-top:4px}" + B + ".dn-footer-row .dn-cta{flex:0 0 auto;display:inline-flex}" +
      B + ".dn-footer .dn-text2:last-child{margin-bottom:0}" +
      ".dn-popup-backdrop.dn-has-hint{flex-direction:column}" + ".dn-popup-backdrop.dn-has-hint .dn-dialog{margin:auto auto 0}" +
      B + ".dn-hint{margin:12px auto auto;padding:0 8px;max-width:480px;text-align:center;font-size:13px;line-height:1.4;color:rgba(255,255,255,.85);cursor:default}" +
      B + ".dn-close:focus-visible," + B + ".dn-cta:focus-visible{outline:3px solid #2563eb;outline-offset:2px}" + I + "a:focus-visible{outline:3px solid " + st.fg + ";outline-offset:1px}" + I + ".dn-x:focus-visible{outline:3px solid " + st.fg + ";outline-offset:-3px}";
  };

  // ---- storage flags (5.5) ----
  function store(kind) { try { return kind === "until-changed" ? w.localStorage : w.sessionStorage; } catch (e) { return null; } }
  function flagGet(kind, key) {
    if (mem[key]) return true;
    if (preview.active) return false;
    try { var s = store(kind); return !!(s && s.getItem(key)); } catch (e) { return false; }
  }
  function flagSet(kind, key) {
    mem[key] = 1;
    if (preview.active || kind === "every-load") return;
    try { var s = store(kind); if (s) s.setItem(key, "1"); } catch (e) { /* memory only */ }
  }

  // ---- ping (6) ----
  function send(r) {
    try {
      var key = r.id + ":" + r.hash, n = w.navigator;
      if (pinged[key] || cfg.ping === false || !n.sendBeacon) return;
      if (preview.active && !preview.ping) return;
      if (n.webdriver && !preview.ping) return;
      pinged[key] = 1;
      var body = pingPayload(cfg, r, { page: w.location.pathname, device: w.innerWidth <= 768 ? "mobile" : "desktop", preview: preview.active || preview.ping });
      n.sendBeacon(TRACK_URL, new Blob([JSON.stringify(body)], { type: "application/json" }));
    } catch (e) { log(e); }
  }
  function pingBanner(r) {
    if (d.visibilityState === "visible") send(r); else pendingPing[r.id + ":" + r.hash] = r;
  }

  // ---- dom helpers ----
  function el(tagName, cls, text) {
    var e = d.createElement(tagName);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  }
  function link(cta, cls) {
    var a = el("a", cls, cta.label);
    a.setAttribute("href", cta.href);
    if (cta.track) a.setAttribute("data-track", cta.track);
    if (cta.href.indexOf("https://") === 0) a.setAttribute("rel", "noopener");
    return a;
  }
  function attrs(e, r) {
    e.setAttribute("data-dn-id", r.id); e.setAttribute("data-dn-kind", r.kind);
    if (r.placement) e.setAttribute("data-dn-placement", r.placement);
    e.setAttribute("data-dn-start", r.start); e.setAttribute("data-dn-end", r.end || ""); e.setAttribute("data-dn-hash", r.hash);
  }

  // ---- banners (5.3) ----
  function closedKey(r) { return "dn:v1:closed:" + r.id + ":" + r.hash; }
  function ensureRoot() {
    ensureStyle();
    if (root && root.isConnected) return;
    if (!root) {
      root = el("div"); root.id = "dineably-notices";
      root.setAttribute("data-dineably-notices", VERSION); root.setAttribute("data-site", site);
      topEl = el("div", "dn-top"); botEl = el("div", "dn-bot");
      root.appendChild(topEl); root.appendChild(botEl);
    }
    var parent = d.body, c = null;
    if (st.container) { try { c = d.querySelector(st.container); } catch (e) { c = null; } }
    if (c) parent = c;
    parent.insertBefore(root, parent.firstChild);
  }
  function setOffset() {
    var h = topEl && topEl.children.length && !/\bdn-static\b/.test(topEl.className) ? Math.round(topEl.getBoundingClientRect().height * 100) / 100 : 0;
    var v = h + "px", changed = false;
    offVars.forEach(function (n) { if (de.style.getPropertyValue(n) !== v) { de.style.setProperty(n, v); changed = true; } });
    offsetSet = true;
    if (changed && st.container) try { w.dispatchEvent(new w.Event("resize")); } catch (e) { /* none */ }
  }
  function iconEl(ic) {
    var kind = isObj(ic) ? en(ic.kind, ["square", "dot", "clock"]) : null;
    if (!kind) return null;
    var e = el("span", "dn-icon dn-icon-" + kind); e.setAttribute("aria-hidden", "true");
    if (kind === "clock") {
      var svg = d.createElementNS(SVGNS, "svg"), c = d.createElementNS(SVGNS, "circle"), h = d.createElementNS(SVGNS, "path");
      svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("aria-hidden", "true"); svg.setAttribute("focusable", "false");
      c.setAttribute("cx", "12"); c.setAttribute("cy", "12"); c.setAttribute("r", "9");
      h.setAttribute("d", "M12 7v5l3 2");
      [c, h].forEach(function (n) { n.setAttribute("fill", "none"); n.setAttribute("stroke", "currentColor"); n.setAttribute("stroke-width", "2"); n.setAttribute("stroke-linecap", "round"); svg.appendChild(n); });
      e.appendChild(svg);
    }
    return e;
  }
  function bannerEl(r) {
    var L = (looks[r.id] || {}).look || {};
    var b = el("div", "dn-banner dn-v-" + r.id + (typeof L.class === "string" && CLS.test(L.class) ? " dn-site-" + L.class : ""));
    b.setAttribute("role", "region"); b.setAttribute("aria-label", r.label || "Notice"); attrs(b, r);
    var ic = L.icon ? iconEl(L.icon) : null;
    var inl = L.align === "center" || (L.align === undefined && r.placement !== "bottom");
    if (ic && !inl) b.appendChild(ic);
    var body = el("div", "dn-body"), gapMode = !!(r.label && (L.label_style || L.label_gap));
    if (ic && inl) { ic.className += " dn-icon-in"; body.appendChild(ic); }
    if (r.label) { body.appendChild(el("strong", "dn-label", r.label)); if (!gapMode) body.appendChild(d.createTextNode(" ")); }
    body.appendChild(el("span", "dn-text", r.text));
    if (r.text2) { body.appendChild(d.createTextNode(" ")); body.appendChild(el("span", "dn-text2", r.text2)); }
    if (r.cta) { body.appendChild(d.createTextNode(" ")); body.appendChild(link(r.cta, "dn-cta")); }
    b.appendChild(body);
    if (r.dismissible) {
      var tx = L.close_style === "text";
      var x = el("button", tx ? "dn-x dn-x-text" : "dn-x", tx ? "Close" : "×"); x.type = "button"; x.setAttribute("aria-label", "Close notice");
      x.addEventListener("click", guard(function () { flagSet(r.dismiss, closedKey(r)); curSig = null; evaluate("close"); }));
      b.appendChild(x);
    }
    return b;
  }
  function drawBanners(list) {
    var sig = list.map(function (r) { return r.id + ":" + r.hash + ":" + r.placement; }).join("|");
    if (sig === curSig && root && root.isConnected) return;
    curSig = sig;
    if (!list.length) {
      if (root && root.parentNode) root.parentNode.removeChild(root);
      if (topEl) topEl.textContent = ""; if (botEl) botEl.textContent = "";
      setOffset(); return;
    }
    ensureRoot();
    topEl.textContent = ""; botEl.textContent = "";
    var lk = function (r) { return (looks[r.id] || {}).look || {}; };
    var tops = list.filter(function (r) { return r.placement !== "bottom"; }), bots = list.filter(function (r) { return r.placement === "bottom"; });
    var isStatic = tops.length > 0 && tops.every(function (r) { return lk(r).position === "static"; });
    topEl.className = "dn-top dn-hold" + (isStatic ? " dn-static" : "");
    list.forEach(function (r) { (r.placement === "bottom" ? botEl : topEl).appendChild(bannerEl(r)); });
    var wide = bots.some(function (r) { var l = lk(r); return l.max_width || l.max_width_desktop || l.card_position; });
    var carrier = bots.filter(function (r) { var l = lk(r); return typeof l.inset === "number" || typeof l.inset_desktop === "number" || l.safe_area === true; })[0];
    botEl.className = "dn-bot" + (wide ? " dn-wide" : "") + (carrier && ID_OK.test(carrier.id) ? " dn-b-" + carrier.id : "");
    setOffset();                                   // measured while hidden, then shown in the same frame
    topEl.className = "dn-top" + (isStatic ? " dn-static" : "");
    if (w.ResizeObserver) { if (!ro) ro = new w.ResizeObserver(guard(setOffset)); ro.disconnect(); ro.observe(topEl); }
    list.forEach(pingBanner);
  }

  // ---- popup (5.4) ----
  function otherDialog() {
    var n = d.querySelectorAll('dialog[open],[aria-modal="true"]');
    for (var i = 0; i < n.length; i++) {
      var e = n[i];
      if (popup && popup.backdrop.contains(e)) continue;
      if (e.tagName === "DIALOG" || e.getClientRects().length) return true;
    }
    return false;
  }
  function focusables(dlg) {
    return Array.prototype.filter.call(dlg.querySelectorAll('a[href],button:not([disabled]),input,select,textarea,[tabindex]:not([tabindex="-1"])'), function (e) { return e.getClientRects().length; });
  }
  function onKey(e) {
    if (!popup) return;
    try {
      if (e.key === "Escape" || e.key === "Esc") { e.preventDefault(); e.stopPropagation(); closePopup(); return; }
      if (e.key !== "Tab") return;
      var f = focusables(popup.dlg), first = f[0], last = f[f.length - 1], a = d.activeElement;
      if (!f.length) { e.preventDefault(); return; }
      if (a === popup.dlg && e.shiftKey) { e.preventDefault(); last.focus(); return; }
      if (!popup.dlg.contains(a)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && a === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
    } catch (x) { stop(x); }
  }
  function onFocusIn(e) { try { if (popup && !popup.dlg.contains(e.target)) popup.close.focus(); } catch (x) { /* none */ } }
  function openPopup(r) {
    var P = (looks[r.id] || {}).popup || {};
    var pc = typeof P.class === "string" && CLS.test(P.class) ? P.class : null;
    var bd = el("div", "dn-popup-backdrop dn-v-" + r.id + (pc ? " dn-site-" + pc + "-backdrop" : "") + (r.hint ? " dn-has-hint" : ""));
    var center = en(P.align, ["left", "center"]) === "center";
    var dlg = el("div", "dn-dialog" + (center ? " dn-center" : "") + (pc ? " dn-site-" + pc : "")), tid = "dn-title-" + r.id;
    dlg.setAttribute("role", "dialog"); dlg.setAttribute("tabindex", "-1"); dlg.setAttribute("aria-modal", "true"); dlg.setAttribute("aria-labelledby", tid); attrs(dlg, r);
    var cs = en(P.close_style, ["text", "x-inside", "x-box", "x-outside"]) || "text", xs = cs !== "text";
    var x = el("button", "dn-close dn-close-" + cs, xs ? "×" : "Close"); x.type = "button";
    if (xs) x.setAttribute("aria-label", "Close");
    var t = el("h2", "dn-title", r.title); t.id = tid;
    dlg.appendChild(x); dlg.appendChild(t);
    if (r.image) {
      var im = el("img", "dn-img"); im.src = r.image.src; im.alt = r.image.alt;
      if (r.image.width) im.setAttribute("width", r.image.width);
      if (r.image.height) im.setAttribute("height", r.image.height);
      dlg.appendChild(im);
    }
    if (Array.isArray(r.lines) && r.lines.length) {
      var ls = el("div", "dn-lines");
      r.lines.forEach(function (it) {
        var row = el("div", "dn-line");
        if (it.label) row.appendChild(el("div", "dn-line-label", it.label));
        row.appendChild(el("p", "dn-text", it.text));
        ls.appendChild(row);
      });
      dlg.appendChild(ls);
    } else if (typeof r.text === "string") dlg.appendChild(el("p", "dn-text", r.text));
    var rowF = P.footer_layout === "row", ruleF = isObj(P.footer_rule), rowText = rowF && !(Array.isArray(r.lines) && r.lines.length) && typeof r.text === "string";
    var foot = (rowF || ruleF) && (r.text2 || r.cta || rowText) ? el("div", "dn-footer" + (rowF ? " dn-footer-row" : "")) : dlg;
    if (rowF && foot !== dlg) {
      var words = el("div", "dn-foot-words");
      if (rowText) words.appendChild(dlg.lastChild);
      if (r.text2) words.appendChild(el("p", "dn-text2", r.text2));
      if (words.firstChild) foot.appendChild(words);
    } else if (r.text2) foot.appendChild(el("p", "dn-text2", r.text2));
    if (r.cta) {
      var ca = link(r.cta, "dn-cta" + (P.cta_style === "link-arrow" ? " dn-cta-link" : ""));
      if (P.cta_closes === true) ca.addEventListener("click", guard(function () { closePopup(); }));
      foot.appendChild(ca);
    }
    if (foot !== dlg) dlg.appendChild(foot);
    bd.appendChild(dlg);
    if (r.hint) bd.appendChild(el("div", "dn-hint", r.hint));
    ensureStyle();
    var prevFocus = d.activeElement, b = d.body;
    var sbw = w.innerWidth - de.clientWidth;
    popup = { r: r, backdrop: bd, dlg: dlg, close: x, prev: prevFocus, saved: [saveInline(de, LOCK_PROPS), saveInline(b, LOCK_PROPS.concat("padding-right"))] };
    de.style.setProperty("overflow", "hidden"); b.style.setProperty("overflow", "hidden");
    if (sbw > 0) b.style.setProperty("padding-right", (parseFloat(w.getComputedStyle(b).paddingRight) || 0) + sbw + "px");
    b.appendChild(bd);
    x.addEventListener("click", guard(function () { closePopup(); }));
    bd.addEventListener("mousedown", function (e) { popup && (popup.down = !dlg.contains(e.target)); });
    bd.addEventListener("click", guard(function (e) { if (popup && !dlg.contains(e.target) && popup.down !== false) closePopup(); }));
    d.addEventListener("keydown", onKey, true); d.addEventListener("focusin", onFocusIn, true);
    try { dlg.focus({ preventScroll: true }); } catch (e) { dlg.focus(); }   // the dialog itself, not the close button: no focus ring on open
    popupDone = true;
    flagSet(r.dismiss, "dn:v1:seen:" + r.id + ":" + r.hash);
    send(r);
    syncActive();
  }
  function ensureStyle() { if (!styleEl || !styleEl.parentNode) { styleEl = styleEl || el("style"); styleEl.id = "dn-style"; var lc = ""; try { lc = looksCss(); } catch (e) { log(e); } styleEl.textContent = CSS() + lc; (d.head || de).appendChild(styleEl); } }
  var LOCK_PROPS = ["overflow", "overflow-x", "overflow-y"];
  function saveInline(e, props) { return props.map(function (n) { return [n, e.style.getPropertyValue(n), e.style.getPropertyPriority(n)]; }); }
  function restoreInline(e, saved) {
    saved.forEach(function (x) { e.style.removeProperty(x[0]); });
    saved.forEach(function (x) { if (x[1]) e.style.setProperty(x[0], x[1], x[2]); });
  }
  function closePopup(quiet) {
    var p = popup; if (!p) return;
    popup = null;
    d.removeEventListener("keydown", onKey, true); d.removeEventListener("focusin", onFocusIn, true);
    if (p.backdrop.parentNode) p.backdrop.parentNode.removeChild(p.backdrop);
    restoreInline(de, p.saved[0]); restoreInline(d.body, p.saved[1]);
    if (!quiet) {
      try { if (p.prev && p.prev.isConnected && p.prev.focus) p.prev.focus(); } catch (e) { /* none */ }
      syncActive();
    }
  }
  function currentList(noHide) {
    var now = pacificNow(new Date()), path = w.location.pathname;
    if (!noHide && hide.doc) { try { return previewAt(cfg, preview, now, path, hide.doc); } catch (e) { log(e); } }
    return previewAt(cfg, preview, now, path);
  }
  // ---- emergency hide switch (1.2.0): a fixed file that can only REMOVE notices that are due; any failure means "show as scheduled" ----
  function fetchHide(done) {
    hide.busy = true;
    var finished = false, ctl = null, t = null;
    function settle(doc, why) {
      if (finished) return;
      finished = true;
      try { clearTimeout(t); } catch (e) { /* none */ }
      hide.busy = false;
      try {
        if (doc) {
          hide.state = "ok"; hide.doc = doc;
          hide.updated = typeof doc.updated === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(doc.updated) ? doc.updated : null;
        } else { hide.state = "failed"; hide.doc = null; hide.updated = null; }
        log("hide file: " + hide.state + (why && !doc ? " (" + (why && why.message ? why.message : why) + ")" : ""));
      } catch (e) { hide.state = "failed"; hide.doc = null; }
      try { done(); } catch (e) { log(e); }
    }
    try {
      if (typeof w.fetch !== "function") { settle(null, "no fetch"); return; }
      ctl = w.AbortController ? new w.AbortController() : null;
      t = setTimeout(function () { try { if (ctl) ctl.abort(); } catch (e) { /* none */ } settle(null, "timeout"); }, 2000);
      w.fetch(HIDE_URL, { cache: "no-cache", credentials: "omit", mode: "cors", signal: ctl ? ctl.signal : undefined }).then(function (r) {
        if (r.status !== 200) throw new Error("status " + r.status);
        return r.text();
      }).then(function (txt) {
        if (finished) return;
        if (typeof txt !== "string" || txt.length > 65536) throw new Error("too big");
        var doc = JSON.parse(txt);
        if (!validateHideList(doc).ok) throw new Error("bad file");
        settle(doc);
      }).catch(function (e) { settle(null, e); });
    } catch (e) { settle(null, e); }
  }
  function setHidden(ids) {
    hide.hidden = ids;
    try { if (ids.length) de.setAttribute("data-dn-hidden", ids.join(" ")); else de.removeAttribute("data-dn-hidden"); } catch (e) { /* none */ }
    if (ids.length) log("hidden by the hide file: " + ids.join(" "));
  }
  function considerPopup(r, why) {
    if (popup && why === "path" && (!r || r.id !== popup.r.id)) { closePopup(); return; }
    if (popupDone) return;
    if (pending && (!r || pending.id !== r.id)) { clearTimeout(pending.t); pending = null; }
    if (!r || pending) return;
    if (flagGet(r.dismiss, "dn:v1:seen:" + r.id + ":" + r.hash)) return;
    var p = { id: r.id };
    p.t = setTimeout(guard(function () {
      pending = null;
      var cur = currentList().filter(function (x) { return x.kind === "popup" && x.id === r.id; })[0];
      if (!cur || popupDone || popup || otherDialog()) return;
      if (flagGet(cur.dismiss, "dn:v1:seen:" + cur.id + ":" + cur.hash)) return;
      openPopup(cur);
    }), r.delay_ms);
    pending = p;
  }

  function syncActive() {
    var ids = [];
    if (root && root.isConnected) Array.prototype.forEach.call(root.querySelectorAll("[data-dn-id]"), function (e) { ids.push(e.getAttribute("data-dn-id")); });
    if (popup) ids.push(popup.r.id);
    if (ids.length) de.setAttribute("data-dn-active", ids.join(" ")); else de.removeAttribute("data-dn-active");
    var vis = d.visibilityState === "visible";
    if (vis) Object.keys(pendingPing).forEach(function (k) { var r = pendingPing[k]; if (ids.indexOf(r.id) >= 0) send(r); delete pendingPing[k]; });
  }

  function evaluate(why) {
    var raw = currentList(true);
    if (raw.length && (hide.state === "unused" || hide.state === "pending")) {
      // something is due and no hide result exists yet: start one fetch, draw nothing until it settles (at most 2 s)
      if (!waitWhy || waitWhy === "timer") waitWhy = why;
      if (!hide.busy) {
        hide.state = "pending";
        fetchHide(guard(function () { var wy = waitWhy; waitWhy = null; evaluate(wy || "first"); }));
      }
      return;
    }
    var list = currentList(false), ids = [];
    if (hide.doc) {
      var shownIds = list.map(function (r) { return r.id; });
      ids = raw.map(function (r) { return r.id; }).filter(function (id) { return shownIds.indexOf(id) < 0; });
    }
    setHidden(ids);
    var banners = list.filter(function (r) { return r.kind === "banner" && !flagGet(r.dismiss, closedKey(r)); });
    var pop = list.filter(function (r) { return r.kind === "popup"; })[0] || null;
    drawBanners(banners);
    if (popup && ids.indexOf(popup.r.id) >= 0) closePopup();   // hidden while open: close, set no flag
    if (why !== "timer" && why !== "close") considerPopup(pop, why);
    syncActive();
  }
  function tick() {
    if (currentList(true).length && !hide.busy && hide.state !== "pending") fetchHide(guard(function () { evaluate("timer"); }));
    else evaluate("timer");
  }

  function begin() {
    style();
    preview = parsePreview(w.location.search);
    var api = Object.freeze({
      version: VERSION, site: site, config: cfg,
      active: function () { var o = []; try { Array.prototype.forEach.call(d.querySelectorAll("[data-dn-id]"), function (e) { o.push({ id: e.getAttribute("data-dn-id"), kind: e.getAttribute("data-dn-kind"), hash: e.getAttribute("data-dn-hash") }); }); } catch (e) { /* none */ } return o; },
      hideStatus: function () { return { state: hide.state, hidden: hide.hidden.slice(), updated: hide.updated }; },
      schedule: Object.freeze({ HIDE_SCHEMA: HIDE_SCHEMA, validateHideList: validateHideList, applyHide: applyHide, SCHEMA: SCHEMA, VERSION: VERSION, TZ: TZ, pacificNow: pacificNow, windowOf: windowOf, validateConfig: validateConfig, resolveText: resolveText, activeAt: activeAt, explainAt: explainAt, calendar: calendar, parsePreview: parsePreview, previewAt: previewAt, matchPage: matchPage, normalizeText: normalizeText, fnv1a: fnv1a, noticeHash: noticeHash, pingPayload: pingPayload }),
    });
    w.DineablyNotices = api;
    var lastPath = w.location.pathname;
    var onPath = guard(function () { var p = w.location.pathname; if (p !== lastPath) { lastPath = p; evaluate("path"); } });
    evaluate("first");
    timers.push(setInterval(guard(tick), 60000));
    timers.push(setInterval(guard(function () { if (root && !root.isConnected && curSig) { ensureRoot(); } if (popup && !popup.backdrop.isConnected) closePopup(); onPath(); }), 1000));
    w.addEventListener("popstate", onPath);
    d.addEventListener("visibilitychange", guard(syncActive));
  }

  load();
}
try { main(); } catch (e) { /* never break the page */ }

})();
