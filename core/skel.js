/* ── SKELETONS, READ STRAIGHT FROM MICRONS' PUBLIC BUCKET ─────────────────────────  2026-11-04
   Søren: "is there somehow I don't need to save the skeletons on a server but can read them from the
   CAVE server?" -- The CAVE server wants a token from every reader, but MICrONS also publishes the
   v1300 skeletons as plain SWC files, no sign-in, in the same root ids as µJump's segmentation
   (seg_m1300), and the bucket answers a web page (checked from grubblab.com, 2026-11-04):

     storage.googleapis.com/microns-static-links/skel/swc/proofread/<root>.swc   proofread cells, with the axon
     storage.googleapis.com/microns-static-links/skel/swc/dendrite/<root>.swc    every other cell, axon removed

   SWC node types: 1 soma, 2 axon, 3 basal dendrite, 4 apical dendrite. Coordinates are read as µm
   (nm if they are too large to be µm), and kept in µm here -- the VR scene's own unit.

     UJ.skel.get(root)            -> Promise<{kind, n, pos (µm, xyz), par, type, rad} | null>
     UJ.skel.cached(root)         -> the same, or undefined if not read yet
     UJ.skel.segments(sk, maxN)   -> [[a, b, type], ...] thinned so there are at most maxN
     UJ.skel.ngLayers(sk, res)    -> Neuroglancer annotation layers (one per node type), in voxels of res
     UJ.skel.threeLines(sk, THREE)-> a THREE.LineSegments in µm, coloured by node type */
(function () {
  window.UJ = window.UJ || {};
  var BASE = "https://storage.googleapis.com/microns-static-links/skel/swc/";
  var API = "https://storage.googleapis.com/storage/v1/b/microns-static-links/o/";
  var KINDS = ["proofread", "dendrite"];
  var CACHE = {}, PROM = {};
  var COLOR = { 1: "#ffffff", 2: "#ff6b6b", 3: "#4fc3f7", 4: "#c792ea", 0: "#b0bec5" };
  var NAME = { 1: "soma", 2: "axon", 3: "basal dendrite", 4: "apical dendrite", 0: "other" };

  function parse(txt) {
    var ids = [], type = [], x = [], r = [], pid = [];
    var lines = txt.split(/\r?\n/);
    for (var i = 0; i < lines.length; i++) {
      var l = lines[i].trim();
      if (!l || l[0] === "#") continue;
      var f = l.split(/\s+/);
      if (f.length < 7) continue;
      ids.push(+f[0]); type.push(+f[1] | 0); x.push(+f[2], +f[3], +f[4]); r.push(+f[5]); pid.push(+f[6]);
    }
    var n = ids.length; if (!n) return null;
    var idx = {}; for (var k = 0; k < n; k++) idx[ids[k]] = k;
    var mx = 0; for (k = 0; k < x.length; k++) mx = Math.max(mx, Math.abs(x[k]));
    var s = mx > 20000 ? 0.001 : 1;                      // nm -> µm; MICrONS' SWCs are µm
    var pos = new Float32Array(n * 3), par = new Int32Array(n), tp = new Uint8Array(n), rad = new Float32Array(n);
    for (k = 0; k < n; k++) {
      pos[k * 3] = x[k * 3] * s; pos[k * 3 + 1] = x[k * 3 + 1] * s; pos[k * 3 + 2] = x[k * 3 + 2] * s;
      par[k] = pid[k] in idx ? idx[pid[k]] : -1; tp[k] = type[k] > 4 ? 0 : type[k]; rad[k] = r[k] * s;
    }
    return { n: n, pos: pos, par: par, type: tp, rad: rad };
  }
  function grab(path) {
    return fetch(BASE + path).then(function (r) { return r.ok ? r.text() : null; }, function () {
      // the same object through the JSON API, which certainly answers a web page
      return fetch(API + encodeURIComponent("skel/swc/" + path) + "?alt=media").then(function (r) { return r.ok ? r.text() : null; }, function () { return null; });
    });
  }
  function get(root) {
    root = String(root || "");
    if (!/^\d+$/.test(root)) return Promise.resolve(null);
    if (root in CACHE) return Promise.resolve(CACHE[root]);
    if (!PROM[root]) PROM[root] = (async function () {
      for (var i = 0; i < KINDS.length; i++) {
        var t = await grab(KINDS[i] + "/" + root + ".swc");
        if (t) { var sk = parse(t); if (sk) { sk.kind = KINDS[i]; sk.root = root; CACHE[root] = sk; return sk; } }
      }
      CACHE[root] = null; return null;
    })();
    return PROM[root];
  }
  function cached(root) { root = String(root || ""); return root in CACHE ? CACHE[root] : undefined; }

  /* Keep the root, tips, branch points, type changes and one node per `step` µm of path; choose the
     step so there are at most maxN segments (a proofread axon can be tens of millimetres). */
  function segments(sk, maxN) {
    maxN = maxN || 3000;
    var n = sk.n, P = sk.pos, par = sk.par, T = sk.type, kids = new Int32Array(n), len = 0, k;
    for (k = 0; k < n; k++) if (par[k] >= 0) {
      kids[par[k]]++;
      var a = par[k]; len += Math.hypot(P[k * 3] - P[a * 3], P[k * 3 + 1] - P[a * 3 + 1], P[k * 3 + 2] - P[a * 3 + 2]);
    }
    var step = Math.max(0.5, len / maxN);
    // nodes in an order where every parent comes first
    var order = [], seen = new Uint8Array(n), ch = []; for (k = 0; k < n; k++) ch.push([]);
    for (k = 0; k < n; k++) if (par[k] >= 0) ch[par[k]].push(k);
    for (k = 0; k < n; k++) if (par[k] < 0) { var st = [k]; while (st.length) { var v = st.pop(); if (seen[v]) continue; seen[v] = 1; order.push(v); for (var j = 0; j < ch[v].length; j++) st.push(ch[v][j]); } }
    var keepAt = new Int32Array(n).fill(-1), since = new Float32Array(n), out = [];
    for (var o = 0; o < order.length; o++) {
      var b = order[o], p = par[b];
      if (p < 0) { keepAt[b] = b; continue; }
      var d = Math.hypot(P[b * 3] - P[p * 3], P[b * 3 + 1] - P[p * 3 + 1], P[b * 3 + 2] - P[p * 3 + 2]);
      var anc = keepAt[p] === p ? p : keepAt[p];               // the last kept node above b
      since[b] = (keepAt[p] === p ? 0 : since[p]) + d;
      if (kids[b] !== 1 || T[b] !== T[p] || since[b] >= step) { keepAt[b] = b; out.push([anc, b, T[b]]); }
      else keepAt[b] = anc;
    }
    return out;
  }
  function ngLayers(sk, res, maxN) {
    res = res || [4, 4, 40];
    var segs = segments(sk, maxN || 2500), by = {}, P = sk.pos;
    function vox(i) { return [Math.round(P[i * 3] * 1000 / res[0]), Math.round(P[i * 3 + 1] * 1000 / res[1]), Math.round(P[i * 3 + 2] * 1000 / res[2])]; }
    for (var i = 0; i < segs.length; i++) {
      var s = segs[i], t = s[2];
      (by[t] = by[t] || []).push({ type: "line", id: "k" + i, pointA: vox(s[0]), pointB: vox(s[1]) });
    }
    var L = Object.keys(by).map(function (t) {
      return { type: "annotation", source: "local://annotations", tab: "annotations", annotations: by[t],
               annotationColor: COLOR[t] || COLOR[0], name: "Skeleton: " + (NAME[t] || "other") };
    });
    if (sk.root && WANTP[sk.root]) L = L.concat(pointLayers(sk, res, WANTP[sk.root]));      // 2026-11-28
    return L;
  }
  function threeLines(sk, THREE, maxN) {
    var segs = segments(sk, maxN || 20000), P = sk.pos;
    var pos = new Float32Array(segs.length * 6), col = new Float32Array(segs.length * 6), c = new THREE.Color();
    for (var i = 0; i < segs.length; i++) {
      var s = segs[i]; c.set(COLOR[s[2]] || COLOR[0]);
      for (var e = 0; e < 2; e++) {
        var v = s[e]; pos[i * 6 + e * 3] = P[v * 3]; pos[i * 6 + e * 3 + 1] = P[v * 3 + 1]; pos[i * 6 + e * 3 + 2] = P[v * 3 + 2];
        col[i * 6 + e * 3] = c.r; col[i * 6 + e * 3 + 1] = c.g; col[i * 6 + e * 3 + 2] = c.b;
      }
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true }));
  }
  function describe(sk) {
    var cnt = {}; for (var k = 0; k < sk.n; k++) cnt[sk.type[k]] = 1;
    return sk.kind === "proofread" ? "proofread, axon included" : "dendrites only (the axon is not proofread, so MICrONS leaves it out)";
  }
  /* ── BRANCH POINTS AND END POINTS (2026-11-28) ─────────────────────────────────────────────
     Søren: MICrONS' TourGuide "generates endpoint and branchpoint links ... it would be nice to have
     that also in the Jump tools. But also the number of branchpoints and endpoints for each neuron".
     Counted on the same public v1300 skeleton the Skeleton link draws:
       branch point  a node (not the soma) with two or more children
       end point     a tip (a node with no children)
       primary       a neurite leaving the soma
     A twig shorter than MIN_TIP_UM from its tip back to its branch point (or the soma) is not counted,
     nor is the branch it makes -- TourGuide's "Ignore short paths (<5 µm)"; one pass, as there.
     minnie65_branch_points.ipynb counts every published skeleton with the same rule (same code, in
     Python); its files are read here when present, so the counts show without reading the skeleton. */
  var MIN_TIP_UM = 5;
  function points(sk, minTip) {
    minTip = minTip == null ? MIN_TIP_UM : minTip;
    if (sk._pts && sk._pts.minTip === minTip) return sk._pts;
    var n = sk.n, P = sk.pos, par = sk.par, T = sk.type, ch = [], k, j;
    for (k = 0; k < n; k++) ch.push([]);
    for (k = 0; k < n; k++) if (par[k] >= 0) ch[par[k]].push(k);
    var path = new Float64Array(n), seen = new Uint8Array(n), order = [];
    for (k = 0; k < n; k++) if (par[k] < 0) {
      var st = [k];
      while (st.length) { var v = st.pop(); if (seen[v]) continue; seen[v] = 1; order.push(v); for (j = 0; j < ch[v].length; j++) st.push(ch[v][j]); }
    }
    var by = {};
    [2, 3, 4, 0].forEach(function (t) { by[t] = { b: 0, e: 0, len: 0 }; });
    for (var o = 0; o < order.length; o++) {
      var b = order[o], p = par[b]; if (p < 0) continue;
      var d = Math.hypot(P[b * 3] - P[p * 3], P[b * 3 + 1] - P[p * 3 + 1], P[b * 3 + 2] - P[p * 3 + 2]);
      path[b] = path[p] + d;
      if (T[b] !== 1) by[T[b] in by ? T[b] : 0].len += d;
    }
    function rootish(v) { return par[v] < 0 || T[v] === 1; }
    var drop = new Int32Array(n), tips = [], short = 0;
    for (k = 0; k < n; k++) {
      if (ch[k].length || rootish(k)) continue;
      var u = par[k];
      while (u >= 0 && ch[u].length === 1 && !rootish(u)) u = par[u];
      if (u >= 0 && path[k] - path[u] < minTip) { drop[u]++; short++; } else tips.push(k);
    }
    var branch = [], primary = 0;
    for (k = 0; k < n; k++) {
      var left = ch[k].length - drop[k];
      if (rootish(k)) { if (par[k] < 0) primary += left; continue; }
      if (left >= 2) branch.push(k);
      else if (ch[k].length && left === 0) tips.push(k);       // every twig on it was short: it is the tip now
    }
    var byPath = function (a, c) { return path[a] - path[c]; };
    branch.sort(byPath); tips.sort(byPath);
    branch.forEach(function (v) { by[T[v] in by ? T[v] : 0].b++; });
    tips.forEach(function (v) { by[T[v] in by ? T[v] : 0].e++; });
    sk._pts = { minTip: minTip, branch: branch, end: tips, primary: primary, short: short, by: by, path: path };
    return sk._pts;
  }
  /* the counts as one compact record, the same shape as the notebook's files */
  function countsOf(sk) {
    var q = points(sk), r = function (x) { return Math.round(x); };
    return { kind: sk.kind, b: q.branch.length, e: q.end.length, p: q.primary, s: q.short,
             ax: [q.by[2].b, q.by[2].e, r(q.by[2].len)], bd: [q.by[3].b, q.by[3].e, r(q.by[3].len)],
             ad: [q.by[4].b, q.by[4].e, r(q.by[4].len)], ot: [q.by[0].b, q.by[0].e, r(q.by[0].len)] };
  }
  var PT_COLOR = { branch: "#ffd54f", end: "#ff7043" };
  function pointLayers(sk, res, which) {
    res = res || [4, 4, 40];
    var q = points(sk), P = sk.pos, out = [];
    function vox(i) { return [Math.round(P[i * 3] * 1000 / res[0]), Math.round(P[i * 3 + 1] * 1000 / res[1]), Math.round(P[i * 3 + 2] * 1000 / res[2])]; }
    [["branch", q.branch, "Branch points"], ["end", q.end, "End points"]].forEach(function (x) {
      if (which !== "both" && which !== x[0]) return;
      out.push({ type: "annotation", source: "local://annotations", tab: "annotations", annotationColor: PT_COLOR[x[0]],
                 name: x[2] + " (" + x[1].length + ")",
                 annotations: x[1].map(function (v, i) {
                   return { type: "point", id: x[0][0] + i, point: vox(v),
                            description: (i + 1) + ". " + (NAME[sk.type[v]] || "other") + ", " + q.path[v].toFixed(0) + " µm from the soma along the cell" };
                 }) });
    });
    return out;
  }
  var WANTP = {};
  function selectName(root) {
    var sk = cached(root), w = WANTP[String(root)];
    if (!sk || !w) return "";
    var q = points(sk);
    return w === "end" ? "End points (" + q.end.length + ")" : "Branch points (" + q.branch.length + ")";
  }
  /* the notebook's counts for every published skeleton, when they are on the site */
  var STATS_BASE = "data/skelstats/minnie65/", SMETA = null, SMETA_P = null, SHARD = {}, SHARD_P = {};
  function statShard(root) { return Number(String(root).slice(-6)) % 64; }
  function statsMeta() {
    if (!SMETA_P) SMETA_P = fetch(STATS_BASE + "meta.json").then(function (r) { return r.ok ? r.json() : null; }, function () { return null; })
      .then(function (m) { SMETA = m || false; return SMETA; });
    return SMETA_P;
  }
  function stats(root) {
    root = String(root || "");
    return statsMeta().then(function (m) {
      if (!m) return null;
      var s = statShard(root);
      if (!SHARD_P[s]) SHARD_P[s] = fetch(STATS_BASE + "ss_" + (s < 10 ? "0" : "") + s + ".json").then(function (r) { return r.ok ? r.json() : {}; }, function () { return {}; })
        .then(function (j) { SHARD[s] = j; return j; });
      return SHARD_P[s].then(function (j) { return j[root] || null; });
    });
  }
  function statsCached(root) { var s = statShard(root); return SHARD[s] ? (SHARD[s][String(root)] || null) : undefined; }
  function countsText(c, root) {
    var parts = [], nm = { ad: "apical", bd: "basal", ax: "axon" };
    ["bd", "ad", "ax"].forEach(function (k) { var x = c[k]; if (x && (x[0] || x[1])) parts.push(nm[k] + " " + x[0] + "/" + x[1]); });
    var lk = function (w, t, tip) { return '<a href="#" class="skelpts" data-root="' + root + '" data-which="' + w + '" title="' + tip + '">' + t + '</a>'; };
    return '<span style="color:' + PT_COLOR.branch + '">●</span> <b>' + c.b + ' branch points</b> · '
      + '<span style="color:' + PT_COLOR.end + '">●</span> <b>' + c.e + ' end points</b> · ' + c.p + ' primary neurite' + (c.p === 1 ? '' : 's')
      + (parts.length ? ' <span class="nsub">(branch/end: ' + parts.join(", ") + (c.kind === "dendrite" ? "; axon not included" : "") + ')</span>' : '')
      + ' — ' + lk("branch", "branch points ↗", "Neuroglancer with the skeleton and every branch point, listed from the soma outwards: click one in the list to go there")
      + ' ' + lk("end", "end points ↗", "Neuroglancer with the skeleton and every end point, listed from the soma outwards: click one in the list to go there")
      + ' <span class="nsub" title="Counted on the MICrONS v1300 skeleton. A twig shorter than ' + MIN_TIP_UM + ' µm (tip to its branch point) is not counted, nor the branch it makes, as TourGuide’s “Ignore short paths”. The numbers depend on the skeleton: compare cells counted the same way.">ⓘ</span>';
  }
  /* µJump's cell panel: one row and a button. The skeleton is read only when the button is pressed, and
     from then on every Neuroglancer link for that cell carries it (buildState asks wanted()). */
  var WANT = {};
  function wanted(root) { return !!WANT[String(root)]; }
  var LAST = "";
  function refresh() { if (LAST) panel(LAST); }
  function panel(root) {
    root = String(root || ""); LAST = root;
    var np = document.getElementById("nucpanel");
    if (!np || !/^\d+$/.test(root)) { var stale = document.getElementById("skelRow"); if (stale) stale.remove(); LAST = ""; return; }
    var host = document.getElementById("skelRow");
    if (!host) {
      host = document.createElement("div"); host.id = "skelRow"; host.className = "meta";
      var after = np.querySelector("#aisRow") || np.querySelector("#commReports");
      if (after && after.parentNode) after.parentNode.insertBefore(host, after.nextSibling); else np.appendChild(host);
    }
    var sk = cached(root), warn = "";
    /* A CHECK ON THE FRAME: the skeleton's soma should sit on this cell's nucleus. */
    var nc = window.CUR_NUC_CENTER_VOX, res = (window.UJ && UJ.cfg && UJ.cfg.res) || [4, 4, 40];
    if (sk && nc) {
      var s0 = 0; for (var k = 0; k < sk.n; k++) if (sk.par[k] < 0) { s0 = k; break; }
      var d = Math.hypot(sk.pos[s0 * 3] - nc[0] * res[0] / 1000, sk.pos[s0 * 3 + 1] - nc[1] * res[1] / 1000, sk.pos[s0 * 3 + 2] - nc[2] * res[2] / 1000);
      if (d > 40) warn = ' <span style="color:#f0883e">\u26a0 its soma is ' + d.toFixed(0) + ' \u00b5m from this nucleus</span>';
    }
    /* "Skeleton" IS the link (Søren, 2026-11-04: "should just be a link for the Skeleton part of the text
       instead of a button"), styled like the panel's other links (.idf-back, "Log one →"). */
    var label = sk === null ? '<b>Skeleton</b>'
      : '<a href="#" class="skelview idf-back" data-root="' + root + '" style="margin:0;font-size:inherit;font-weight:700" '
      + 'title="Opens Neuroglancer with the cell\u2019s skeleton drawn over it (read from MICrONS\u2019 public files): '
      + 'red axon, blue basal dendrites, purple apical dendrite">Skeleton \u2197</a>';
    /* the axon initial segment, when core/ais.js has one for this cell: marked here, drawn in the same Neuroglancer */
    var nid = (typeof CUR_NUCID !== "undefined" && CUR_NUCID) ? String(CUR_NUCID) : "";
    var ais = nid && window.UJ.ais ? UJ.ais.cached(nid) : null, aisTxt = "";
    if (ais && ais.p && ais.p.length) {
      var s0 = ais.p[0];
      if (sk === null)   // no skeleton published: the link opens Neuroglancer at the AIS instead
        label = '<a href="#" class="aisview idf-back" data-nid="' + nid + '" data-x="' + s0[0] + '" data-y="' + s0[1] + '" data-z="' + s0[2]
          + '" style="margin:0;font-size:inherit;font-weight:700" title="Opens Neuroglancer at the start of the axon initial segment, drawn as an orange line">Skeleton \u2197</a>';
      aisTxt = '<br><span style="color:' + (UJ.ais.COLOR || "#ff9f1a") + '">\u25cf</span> <b>Axon initial segment</b> marked in orange' + (ais.src === "mark" ? ': ' : ' (computed from the skeleton): ')
        + (UJ.ais.describe ? UJ.ais.describe(ais) : "");
    }
    /* microglia touching an AIS (core/ais.js UJ.ais.mg): on the neuron, who touches its AIS; on a microglia, whose AIS it touches */
    var mgTxt = "";
    if (nid && window.UJ.ais && UJ.ais.mg && UJ.ais.mg.ready() && UJ.ais.mg.meta()) {
      var M = UJ.ais.mg.meta(), mesh = M.gapTouchUm != null, tu = mesh ? M.gapTouchUm : (M.touchUm || 1);
      var how = mesh ? 'membranes within ' + tu + ' µm, cell mesh to the AIS part of the neuron’s mesh' : 'within ' + tu + ' µm of the AIS axis';
      var link = function (c, other, withType) {
        return '<a href="#" class="mgaisjump" data-nid="' + other + '">' + other + '</a>' + (withType && c.t ? ' ' + c.t : '')
          + ' (' + (c.g != null ? 'gap ' + c.g.toFixed(2) + ' µm' : c.d.toFixed(1) + ' µm from the axis') + ', ' + c.s.toFixed(0) + ' µm along the AIS'
          + ' — <a href="#" class="mgaisview" data-x="' + c.at[0] + '" data-y="' + c.at[1] + '" data-z="' + c.at[2] + '" title="Neuroglancer at the contact">contact ↗</a>)';
      };
      var asN = UJ.ais.mg.ofNeuron(nid).filter(function (c) { return c.gap <= tu; });
      var asM = UJ.ais.mg.ofMicroglia(nid).filter(function (c) { return c.gap <= tu; });
      if (asN.length) mgTxt += '<br><span style="color:#d29922">●</span> <b>Cells touching this AIS</b> (' + how + '; a candidate to check in the EM): '
        + asN.map(function (c) { return link(c, c.mg, true); }).join("; ");
      if (asM.length) mgTxt += '<br><span style="color:#d29922">●</span> <b>Touches the axon initial segment of ' + asM.length + ' neuron' + (asM.length > 1 ? "s" : "") + '</b> (' + how + '; a candidate to check in the EM): '
        + asM.map(function (c) { return link(c, c.neuron, false); }).join("; ");
    }
    if (!aisTxt && nid && window.UJ.ais && UJ.ais.status) { var st = UJ.ais.status(nid); if (st) aisTxt = '<br><span style="color:' + (UJ.ais.COLOR || "#ff9f1a") + '">\u25cf</span> ' + st; }
    /* branch and end points (2026-11-28): from the skeleton once read, else from the notebook's files */
    var ptsTxt = "", sc = statsCached(root);
    if (sk) ptsTxt = '<br>' + countsText(countsOf(sk), root);
    else if (sc) ptsTxt = '<br>' + countsText(sc, root);
    else if (sk === undefined) {
      ptsTxt = '<br><a href="#" class="skelcount idf-back" data-root="' + root + '" style="margin:0;font-size:inherit" '
        + 'title="Reads the cell\u2019s skeleton (MICrONS v1300) and counts its branch points and end points">Count branch points and end points</a>';
      if (sc === undefined) stats(root).then(function (c) { if (c && LAST === root) panel(root); });
    }
    host.innerHTML = label + ' <span class="nsub">(MICrONS v1300' + (sk ? ", " + describe(sk) : sk === null ? ": none published for this root id" : "") + ')</span>' + warn + ptsTxt + aisTxt + mgTxt;
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest(".skelview");
    if (!b || typeof neuroglancerLinkForPos !== "function") return;
    e.preventDefault();
    if (b.dataset.busy) return; b.dataset.busy = "1";
    var root = b.dataset.root, w = window.open("", "_blank");       // opened now, so no pop-up blocker
    b.textContent = "Skeleton (reading\u2026)";
    get(root).then(function (sk) {
      if (!sk) { if (w) w.close(); panel(root); return; }
      WANT[root] = true; panel(root);
      var url = neuroglancerLinkForPos(window.CUR_POS);
      if (w && url) w.location = url; else if (url) window.open(url, "_blank");
    });
  });
  /* branch/end points: count them, or open Neuroglancer with them listed (2026-11-28) */
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest(".skelcount, .skelpts");
    if (!a) return;
    e.preventDefault();
    var root = a.dataset.root;
    if (a.classList.contains("skelcount")) {
      a.textContent = "Counting (reading the skeleton\u2026)";
      get(root).then(function () { panel(root); });
      return;
    }
    if (typeof neuroglancerLinkForPos !== "function" || a.dataset.busy) return;
    a.dataset.busy = "1";
    var w = window.open("", "_blank");
    get(root).then(function (sk) {
      if (!sk) { if (w) w.close(); panel(root); return; }
      WANT[root] = true; WANTP[root] = a.dataset.which; panel(root);
      var url = neuroglancerLinkForPos(window.CUR_POS);
      if (w && url) w.location = url; else if (url) window.open(url, "_blank");
    });
  });
  /* the microglia-AIS lines' links: the other cell, or Neuroglancer at the contact */
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest(".mgaisjump, .mgaisview");
    if (!a) return;
    e.preventDefault();
    if (a.classList.contains("mgaisview")) {
      if (typeof neuroglancerLinkForPos === "function") { var u = neuroglancerLinkForPos([+a.dataset.x, +a.dataset.y, +a.dataset.z]); if (u) window.open(u, "_blank", "noopener"); }
      return;
    }
    if (typeof NID === "undefined" || typeof jumpToNucleusIndex !== "function") return;
    var want = String(a.dataset.nid);
    for (var i = 0; i < NID.length; i++) if (String(NID[i]) === want) { jumpToNucleusIndex(i); return; }
  });
  window.UJ.skel = { get: get, wanted: wanted, panel: panel, refresh: refresh, cached: cached, segments: segments, ngLayers: ngLayers, threeLines: threeLines,
                     describe: describe, COLOR: COLOR, NAME: NAME, _parse: parse,
                     points: points, countsOf: countsOf, pointLayers: pointLayers, selectName: selectName, stats: stats, MIN_TIP_UM: MIN_TIP_UM };
})();
