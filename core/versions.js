/* ── core/versions.js — the newest MICrONS release beside the open v1300 one ────────────  2026-11-28
   Søren: "We need to find a way to update the segmentations and MICrONS cell identifications to the most
   proofread version without affecting our community identifications ... It would be great if the cell
   history could also include the different cell identities in the different MICrONS versions", then:
   "keep the open v1300 as the default view and add the v1926 as an option".

   v1926 (28 Sep 2026) has no flat segmentation -- only the live (graphene) one, which needs a CAVE
   sign-in -- so µJump stays on seg_m1300 and this adds, from minnie65_versions.ipynb's files
   (data/versions/minnie65/, keyed by nucleus id, nucleus id % 64):
     · the cell card: its proofreading status in the newest release, and whether its root id changed
       since v1300 (= it was edited), with a link that opens it in the live segmentation;
     · under the cell history: its MICrONS cell type in every release's classification tables;
     · Advanced → Layers: "Live segmentation (newest, CAVE sign-in)" adds that layer to every link.
   Community identifications are never read or written here.

     UJ.versions.get(nid)    -> Promise<entry | null>      UJ.versions.meta() -> Promise<meta | false>
     UJ.versions.panel(nid)  the card row and the history fold
     UJ.versions.ngInto(st)  adds the live layer to a Neuroglancer state when asked to                     */
window.UJ = window.UJ || {};
UJ.versions = (function(){
  "use strict";
  var BASE = "data/versions/minnie65/", META = null, META_P = null, SH = {}, SH_P = {};
  var LIVE_SRC = "graphene://middleauth+https://minnie.microns-daf.com/segmentation/table/minnie65_public";
  var LIVE_KEY = "ujump_live_seg_v1", ONCE = false, LAST = "";
  function esc(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return { "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]; }); }
  function meta(){
    if (!META_P) META_P = fetch(BASE + "meta.json").then(function(r){ return r.ok ? r.json() : null; }, function(){ return null; })
      .then(function(m){ META = m || false; return META; });
    return META_P;
  }
  function get(nid){
    nid = String(nid || "");
    if (!/^\d+$/.test(nid)) return Promise.resolve(null);
    return meta().then(function(m){
      if (!m) return null;
      var s = Number(nid.slice(-6)) % 64;       // nucleus ids fit in a double; % 64 of the last digits is the same
      if (!SH_P[s]) SH_P[s] = fetch(BASE + "vv_" + (s < 10 ? "0" : "") + s + ".json").then(function(r){ return r.ok ? r.json() : {}; }, function(){ return {}; })
        .then(function(j){ SH[s] = j; return j; });
      return SH_P[s].then(function(j){ return j[nid] || null; });
    });
  }
  function C(i){ return META && META.codes ? META.codes[i] || "" : ""; }
  /* proofreading status words, as the table has them ("t"/"f", or strategy names) */
  function pword(x){
    x = String(x || "");
    if (x === "t" || x === "True" || x === "true") return "proofread";
    if (x === "f" || x === "False" || x === "false") return "not proofread";
    return x.replace(/_/g, " ");
  }
  function liveRoot(e){ return e ? (e.n != null ? e.n : e.r) : ""; }
  function liveOn(){ var el = document.getElementById("seg1926"); return ONCE || !!(el && el.checked); }

  /* ── the card row and the history fold ── */
  function panel(nid){
    nid = String(nid || ""); LAST = nid;
    var np = document.getElementById("nucpanel");
    var old = document.getElementById("verRow"); if (old) old.remove();
    var oldH = document.getElementById("verHist"); if (oldH) oldH.remove();
    if (!np || !nid) return;
    get(nid).then(function(e){
      if (LAST !== nid || !e || !META) return;
      var row = document.createElement("div"); row.id = "verRow"; row.className = "meta";
      var vN = META.v_new, vO = META.v_old, bits = [];
      var pc = META.proof_columns || [], st = {};
      (e.p || []).forEach(function(c, i){ st[pc[i]] = C(c); });
      if (e.p){
        var ax = st.status_axon != null ? pword(st.status_axon) : "", de = st.status_dendrite != null ? pword(st.status_dendrite) : "";
        var sa = st.strategy_axon ? pword(st.strategy_axon) : "", sd = st.strategy_dendrite ? pword(st.strategy_dendrite) : "";
        bits.push("axon " + (ax || "–") + (sa && sa !== "none" ? " (" + esc(sa) + ")" : "") + " · dendrite " + (de || "–") + (sd && sd !== "none" ? " (" + esc(sd) + ")" : ""));
      } else bits.push("not in the proofreading table");
      var ch = e.n != null;
      var link = '<a href="#" class="verlive" title="Opens Neuroglancer with this cell in the live segmentation as of the newest release (v' + vN
        + '), beside the open v' + vO + ' one. Needs a free CAVE sign-in (Google account) the first time.">open v' + vN + ' (live) ↗</a>';
      var change = !ch ? '<span class="nsub">root unchanged since v' + vO + '</span>'
        : e.n === "0" ? '<span style="color:#f0883e">⚠ no root id in v' + vN + ' (nucleus no longer in a segment)</span>'
        : '<span style="color:#f0883e">⚠ edited since v' + vO + '</span> <span class="nsub">(root ' + esc(e.r) + ' → ' + esc(e.n) + ')</span>';
      row.innerHTML = '<b>MICrONS v' + vN + '</b> <span class="nsub">(newest release)</span>: ' + bits.join("") + ' — ' + change
        + (e.n === "0" ? "" : " · " + link);
      var after = np.querySelector("#skelRow") || np.querySelector("#aisRow") || np.querySelector("#commReports");
      if (after && after.parentNode) after.parentNode.insertBefore(row, after.nextSibling); else np.appendChild(row);
      history(e, np);
    });
  }
  function history(e, np){
    if (!e.c || !e.c.length) return;
    var T = META.tables || [];
    var rows = e.c.slice().sort(function(a, b){ return ((T[a[0]] || {}).made || 9999) - ((T[b[0]] || {}).made || 9999); }).map(function(x){
      var t = T[x[0]] || {}, ct = C(x[1]), sys = C(x[2]);
      return { t: t, ct: ct, sys: sys };
    });
    var h = '<details id="verHist" style="margin-top:8px"><summary><b>MICrONS cell identities by release</b> <span class="nsub">('
      + rows.length + ' classification' + (rows.length === 1 ? "" : "s") + ')</span></summary>'
      + '<table style="border-collapse:collapse;font-size:12px;margin-top:6px;width:100%">'
      + '<tr style="color:var(--mut);text-align:left"><th style="padding:2px 8px 2px 0">Release</th><th style="padding:2px 8px 2px 0">Classification (CAVE table)</th><th style="padding:2px 0">Cell type</th></tr>';
    rows.forEach(function(r){
      h += '<tr style="border-top:1px solid var(--line)"><td style="padding:3px 8px 3px 0;white-space:nowrap">' + (r.t.made ? "v" + r.t.made : "–") + '</td>'
        + '<td style="padding:3px 8px 3px 0">' + esc(r.t.label || r.t.name) + ' <span class="nsub" style="font-family:var(--mono)">' + esc(r.t.name) + '</span></td>'
        + '<td style="padding:3px 0"><b>' + esc(r.ct) + '</b>'
        + (r.sys ? ' <span class="nsub">' + esc(r.sys.replace(/_/g, " ")) + '</span>' : '') + '</td></tr>';
    });
    h += '</table><div class="nsub" style="margin-top:4px">Each table as read at the newest release that has it (v' + META.v_new
      + ' for those still current). Each classification uses its own names (e.g. 23P and L23IT), so compare within a row\u2019s naming. The community identifications above are separate and unchanged.</div></details>';
    var hp = document.getElementById("classHistoryPanel");
    var wrap = document.createElement("div"); wrap.innerHTML = h;
    var el = wrap.firstChild;
    if (hp && hp.parentNode) hp.parentNode.insertBefore(el, hp.nextSibling); else np.appendChild(el);
  }

  /* ── Neuroglancer: the live segmentation as an extra layer (the open v1300 one stays, hidden) ── */
  function ngInto(st){
    if (!liveOn() || !st || !Array.isArray(st.layers)) return st;
    var seg = st.layers.find(function(l){ return l.type === "segmentation" && l.name === "segmentation" && /seg_m1300/.test(String(l.source)); });
    if (!seg || st.layers.some(function(l){ return l.source === LIVE_SRC && /live/.test(l.name || ""); })) return st;
    var nid = (typeof CUR_NUCID !== "undefined" && CUR_NUCID) ? String(CUR_NUCID) : "";
    var s = Number(nid.slice(-6)) % 64, e = nid && SH[s] ? SH[s][nid] : null;
    var segs = (seg.segments || []).slice(), cur = (typeof CUR_ROOT !== "undefined" && CUR_ROOT) ? String(CUR_ROOT) : "";
    var lr = liveRoot(e);
    if (cur && lr && lr !== "0") segs = segs.map(function(x){ return String(x) === cur ? lr : x; });
    var colors = {};
    Object.keys(seg.segmentColors || {}).forEach(function(k){ colors[String(k) === cur && lr && lr !== "0" ? lr : k] = seg.segmentColors[k]; });
    var live = { type: "segmentation", source: LIVE_SRC, tab: "source", name: "segmentation (live, newest release)",
                 notSelectedAlpha: seg.notSelectedAlpha, objectAlpha: seg.objectAlpha };
    if (segs.length) live.segments = segs;
    if (Object.keys(colors).length) live.segmentColors = colors;
    seg.visible = false; seg.name = "segmentation (v1300, open)";
    st.layers.splice(st.layers.indexOf(seg) + 1, 0, live);
    if (st.selectedLayer && st.selectedLayer.layer === "segmentation") st.selectedLayer.layer = live.name;
    return st;
  }
  function viewerFor(url){
    /* Google's Neuroglancer cannot sign in to CAVE: the live layer opens in Spelunker instead */
    return url.replace(/^https:\/\/neuroglancer-demo\.appspot\.com\//, "https://spelunker.cave-explorer.org/");
  }
  document.addEventListener("click", function(ev){
    var a = ev.target.closest && ev.target.closest(".verlive");
    if (!a || typeof neuroglancerLinkForPos !== "function") return;
    ev.preventDefault();
    ONCE = true; var url = null;
    try { url = neuroglancerLinkForPos(window.CUR_POS); } finally { ONCE = false; }
    if (url) window.open(viewerFor(url), "_blank", "noopener");
  });
  /* the Advanced → Layers tick: remembered in this browser */
  function bindTick(){
    var el = document.getElementById("seg1926"); if (!el || el.__ver) return; el.__ver = 1;
    try { el.checked = localStorage.getItem(LIVE_KEY) === "1"; } catch (_e){}
    el.addEventListener("change", function(){ try { localStorage.setItem(LIVE_KEY, el.checked ? "1" : "0"); } catch (_e){} });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bindTick); else bindTick();
  return { meta: meta, get: get, panel: panel, ngInto: ngInto, viewerFor: viewerFor, LIVE_SRC: LIVE_SRC };
})();
