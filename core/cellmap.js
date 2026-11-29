/* ── core/cellmap.js — the Cell map tab: a UMAP of whole neurons ───────────────────────  2026-11-29
   Søren, after MICrONS' Cell Search app and Tyler Sloan's MICrONS video: "I would rather have a uMAP
   with whole neurons, because the somas themselves say close to nothing about morphology."

   Reads minnie65_cellmap.ipynb's files (data/cellmap/minnie65/): each neuron placed by the shape of its
   dendritic tree (cable, branching, reach, a vertical and a radial cable profile, soma depth), so cells
   that look alike sit together. One dot per neuron; zoomed in far enough, each dot becomes the neuron's
   own skeleton (side view, pia up). Click a dot for the cell, its nearest neighbours on the map, its
   identity card and "+ VR"; draw a loop (lasso) for a group to send to the VR collection or a CSV.

     UJ.cellmap.init()   builds the tab the first time it is opened (Plotly is loaded on demand)        */
window.UJ = window.UJ || {};
UJ.cellmap = (function(){
  "use strict";
  var BASE = "data/cellmap/minnie65/", D = null, SH = {}, SH_P = null, SEL = [], PICK = -1, INITED = false;
  var TYPE_COL = {};
  function esc(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return { "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]; }); }
  function $(id){ return document.getElementById(id); }
  function palette(types){
    var out = {};
    types.forEach(function(t, i){ var h = Math.round(360 * i / Math.max(1, types.length)); out[t] = "hsl(" + h + ",70%," + (i % 2 ? 62 : 52) + "%)"; });
    return out;
  }
  function load(){
    return Promise.all([fetch(BASE + "meta.json").then(function(r){ if (!r.ok) throw new Error("no cell map on this site yet (" + r.status + ")"); return r.json(); }),
                        fetch(BASE + "cells.json").then(function(r){ if (!r.ok) throw new Error("cells.json " + r.status); return r.json(); })])
      .then(function(a){ D = { meta: a[0], cells: a[1].cells }; TYPE_COL = palette(a[0].types || []); return D; });
  }
  function shapes(){
    if (!SH_P) SH_P = Promise.all(Array.from({ length: (D.meta.shapes && D.meta.shapes.files) || 16 }, function(_, i){
      return fetch(BASE + "shapes_" + (i < 10 ? "0" : "") + i + ".json").then(function(r){ return r.ok ? r.json() : {}; }, function(){ return {}; });
    })).then(function(L){ L.forEach(function(o){ Object.assign(SH, o); }); return SH; });
    return SH_P;
  }
  function b64(s, T){ var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new T(u.buffer); }
  /* a simplified skeleton: points in µm relative to the soma, their parents, their SWC types */
  function decode(sh){
    if (!sh) return null;
    if (sh._d) return sh._d;
    var q = b64(sh.xyz, Int16Array), P = new Float32Array(q.length);
    for (var i = 0; i < q.length; i++) P[i] = q[i] / 4;
    return (sh._d = { n: sh.n, P: P, par: b64(sh.par, Int16Array), T: new Uint8Array(b64(sh.type, Uint8Array)) });
  }
  /* ── colours ── */
  var COLOURS = {
    type:   { label: "Cell type", cat: true },
    depth:  { label: "Soma depth (µm)", f: function(c){ return c.soma[1]; } },
    cable:  { label: "Dendritic cable (µm)", f: function(c){ return c.cable; } },
    branch: { label: "Dendritic branch points", f: function(c){ return c.b; } },
    imaged: { label: "Imaged (recorded activity)", cat: true }
  };
  function catOf(c, mode){
    if (mode === "imaged"){
      var e = window.UJ && UJ.recact && UJ.recact.get ? UJ.recact.get(c.root) : null;
      return e ? "imaged" : "not imaged";
    }
    return c.type;
  }
  function traces(mode){
    var C = D.cells, tr = [];
    var hov = function(c){ return "<b>" + esc(c.type) + "</b><br>nucleus " + c.nid + "<br>root " + c.root + "<br>" + c.b + " branch points · " + c.e + " tips<br>" + c.cable + " µm dendrite"; };
    if (COLOURS[mode].cat){
      var groups = {};
      C.forEach(function(c, i){ var k = catOf(c, mode); (groups[k] = groups[k] || []).push(i); });
      Object.keys(groups).sort().forEach(function(k){
        var ix = groups[k];
        tr.push({ type: "scattergl", mode: "markers", name: k + " (" + ix.length + ")",
                  x: ix.map(function(i){ return C[i].u2[0]; }), y: ix.map(function(i){ return C[i].u2[1]; }), customdata: ix,
                  text: ix.map(function(i){ return hov(C[i]); }), hovertemplate: "%{text}<extra></extra>",
                  marker: { size: 6, color: mode === "imaged" ? (k === "imaged" ? "#3fb950" : "#6e7681") : (TYPE_COL[k] || "#999"), opacity: 0.85 } });
      });
    } else {
      var f = COLOURS[mode].f;
      tr.push({ type: "scattergl", mode: "markers", name: COLOURS[mode].label, x: C.map(function(c){ return c.u2[0]; }), y: C.map(function(c){ return c.u2[1]; }),
                customdata: C.map(function(_, i){ return i; }), text: C.map(hov), hovertemplate: "%{text}<extra></extra>",
                marker: { size: 6, color: C.map(f), colorscale: "Viridis", showscale: true, colorbar: { title: { text: COLOURS[mode].label, side: "right" }, thickness: 12 }, reversescale: mode === "depth", opacity: 0.9 } });
    }
    var hl = [];
    if (PICK >= 0) hl.push(PICK);
    tr.push({ type: "scattergl", mode: "markers", name: "picked", showlegend: false, hoverinfo: "skip",
              x: hl.map(function(i){ return C[i].u2[0]; }), y: hl.map(function(i){ return C[i].u2[1]; }),
              marker: { size: 16, color: "rgba(0,0,0,0)", line: { color: "#ffffff", width: 2.5 } } });
    return tr;
  }
  function colourOf(i){
    var c = D.cells[i], mode = $("cmColour").value;
    if (mode === "imaged") return catOf(c, mode) === "imaged" ? "#3fb950" : "#8b949e";
    return TYPE_COL[c.type] || "#c9d1d9";
  }
  function draw(){
    var el = $("cmPlot"), mode = $("cmColour").value;
    var dark = !document.documentElement.classList.contains("light");
    var lay = { margin: { l: 10, r: 10, t: 10, b: 10 }, dragmode: "pan", hovermode: "closest",
                paper_bgcolor: "rgba(0,0,0,0)", plot_bgcolor: "rgba(0,0,0,0)", font: { color: dark ? "#c9d1d9" : "#24292f" },
                xaxis: { visible: false, scaleanchor: "y" }, yaxis: { visible: false },
                legend: { itemsizing: "constant", bgcolor: "rgba(0,0,0,0)" } };
    if (el.__layoutRanges){ lay.xaxis.range = el.__layoutRanges[0]; lay.yaxis.range = el.__layoutRanges[1]; }
    return Plotly.react(el, traces(mode), lay, { responsive: true, scrollZoom: true, displaylogo: false,
                        modeBarButtonsToAdd: ["lasso2d", "select2d"] }).then(function(){ wire(el); drawShapes(); });
  }
  function wire(el){
    if (el.__cmWired) return; el.__cmWired = true;
    el.on("plotly_click", function(ev){
      var p = ev && ev.points && ev.points[0]; if (!p || p.customdata == null) return;
      pick(+p.customdata);
    });
    el.on("plotly_selected", function(ev){
      SEL = ev && ev.points ? ev.points.filter(function(p){ return p.customdata != null; }).map(function(p){ return +p.customdata; }) : [];
      selUi();
    });
    el.on("plotly_deselect", function(){ SEL = []; selUi(); });
    el.on("plotly_relayout", function(){
      var L = el._fullLayout; if (L && L.xaxis) el.__layoutRanges = [L.xaxis.range.slice(), L.yaxis.range.slice()];
      drawShapes();
    });
    window.addEventListener("resize", function(){ setTimeout(drawShapes, 200); });
  }
  /* ── zoomed in: the neurons themselves, side view (pia up), in their dot's colour ── */
  var SHAPE_MAX = 260;
  function drawShapes(){
    var el = $("cmPlot"), cv = $("cmShapes"), L = el && el._fullLayout;
    if (!cv || !L || !L.xaxis) return;
    var dpr = window.devicePixelRatio || 1, W = el.clientWidth, H = el.clientHeight;
    cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + "px"; cv.style.height = H + "px";
    var g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    var xa = L.xaxis, ya = L.yaxis, sz = L._size;
    var vis = [];
    D.cells.forEach(function(c, i){
      var px = xa.l2p(c.u2[0]) + xa._offset, py = ya.l2p(c.u2[1]) + ya._offset;
      if (px >= sz.l && px <= sz.l + sz.w && py >= sz.t && py <= sz.t + sz.h) vis.push([i, px, py]);
    });
    var note = $("cmZoomNote");
    if (vis.length > SHAPE_MAX){ if (note) note.textContent = vis.length + " neurons in view — zoom in (scroll) to see them as neurons (below " + SHAPE_MAX + ")."; return; }
    if (note) note.textContent = vis.length + " neurons in view, drawn from their skeletons (side view, pia up).";
    shapes().then(function(){
      /* neuron height in px: about the spacing between dots */
      var cellPx = Math.max(24, Math.min(220, 0.9 * Math.sqrt(sz.w * sz.h / Math.max(1, vis.length))));
      var s = cellPx / 700;                                           // a 700 µm neuron fills the cell
      g.lineWidth = 1; g.globalAlpha = 0.9;
      vis.forEach(function(v){
        var c = D.cells[v[0]], d = decode(SH[String(c.nid)]); if (!d) return;
        g.strokeStyle = colourOf(v[0]); g.beginPath();
        for (var k = 0; k < d.n; k++){
          var p = d.par[k]; if (p < 0) continue;
          g.moveTo(v[1] + d.P[k * 3] * s, v[2] + d.P[k * 3 + 1] * s);
          g.lineTo(v[1] + d.P[p * 3] * s, v[2] + d.P[p * 3 + 1] * s);
        }
        g.stroke();
        g.fillStyle = g.strokeStyle; g.beginPath(); g.arc(v[1], v[2], Math.max(1.5, 6 * s * 4), 0, 2 * Math.PI); g.fill();
      });
    });
  }
  /* ── one cell: its card, its nearest neighbours on the map ── */
  function near(i, k){
    var a = D.cells[i].u3, out = [];
    D.cells.forEach(function(c, j){ if (j === i) return; var d = Math.hypot(c.u3[0] - a[0], c.u3[1] - a[1], c.u3[2] - a[2]); out.push([d, j]); });
    return out.sort(function(x, y){ return x[0] - y[0]; }).slice(0, k).map(function(x){ return x[1]; });
  }
  function cellAt(c){
    if (typeof NID === "undefined" || typeof NX === "undefined") return null;
    var want = Number(c.nid);
    for (var i = 0; i < NID.length; i++) if (NID[i] === want) return [NX[i], NY[i], NZ[i]];
    return null;
  }
  function openCard(c){
    var at = cellAt(c);
    if (!at){ $("cmInfo").insertAdjacentHTML("beforeend", '<div class="hint" style="color:var(--warn)">Nucleus ' + c.nid + ' is not in this page’s nucleus table.</div>'); return; }
    var tab = document.querySelector('#mainTabs .tabbtn[data-tab="jump"]'); if (tab) tab.click();
    if (typeof jumpToVoxel === "function") jumpToVoxel(at[0], at[1], at[2]);
    try { window.scrollTo({ top: 0, behavior: "smooth" }); } catch (_e){ window.scrollTo(0, 0); }
  }
  function toVr(ix){
    if (!(window.UJ && UJ.vrbasket)) return 0;
    var r = UJ.vrbasket.mergeAll(ix.map(function(i){ var c = D.cells[i]; return { ds: "microns", root: String(c.root), nuc: String(c.nid), label: c.type, extra: [] }; }));
    return r.added + r.merged;
  }
  function pick(i){
    PICK = i; var c = D.cells[i], nb = near(i, 8);
    var row = function(j){ var x = D.cells[j]; return '<a href="#" class="cmgo" data-i="' + j + '"><span style="color:' + (TYPE_COL[x.type] || "#999") + '">●</span> ' + esc(x.type) + ' · ' + x.nid + '</a>'; };
    $("cmInfo").innerHTML = '<div style="margin-top:8px"><b style="color:' + (TYPE_COL[c.type] || "inherit") + '">' + esc(c.type) + '</b> · nucleus ' + c.nid + ' · root ' + esc(c.root)
      + ' <span class="hint">(' + c.b + ' branch points, ' + c.e + ' tips, ' + c.cable + ' µm dendrite, soma depth ' + Math.round(c.soma[1]) + ' µm; ' + (c.kind === "proofread" ? "proofread skeleton" : "dendrites-only skeleton") + ')</span>'
      + '<div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap"><button type="button" class="idbtn" id="cmOpen">Open its identity card</button>'
      + '<button type="button" class="idbtn" id="cmOneVr">+ VR</button><button type="button" class="idbtn" id="cmNbVr" title="This cell and its 8 nearest neighbours on the map">+ VR with its neighbours</button></div>'
      + '<div class="hint" style="margin-top:6px">Nearest on the map (most alike in shape): ' + nb.map(row).join(" · ") + '</div></div>';
    $("cmOpen").onclick = function(){ openCard(c); };
    $("cmOneVr").onclick = function(){ var n = toVr([i]); this.textContent = n ? "✓ In VR" : "VR collection not loaded"; };
    $("cmNbVr").onclick = function(){ var n = toVr([i].concat(nb)); this.textContent = n ? "✓ " + n + " in VR" : "VR collection not loaded"; };
    Array.prototype.forEach.call(document.querySelectorAll("#cmInfo .cmgo"), function(a){ a.onclick = function(ev){ ev.preventDefault(); pick(+a.dataset.i); }; });
    draw();
  }
  function selUi(){
    $("cmSel").textContent = SEL.length ? SEL.length + " selected" : "Draw a loop (lasso tool, top right of the map) to select a group";
    $("cmToVr").disabled = !SEL.length; $("cmCsv").disabled = !SEL.length;
  }
  function csv(ix){
    var cols = ["nucleus_id", "root_id", "cell_type", "map_x", "map_y", "branch_points", "tips", "dendrite_um", "soma_x_um", "soma_y_um", "soma_z_um", "skeleton"];
    var rows = [cols.join(",")].concat(ix.map(function(i){ var c = D.cells[i];
      return [c.nid, c.root, '"' + String(c.type).replace(/"/g, '""') + '"', c.u2[0], c.u2[1], c.b, c.e, c.cable, c.soma[0], c.soma[1], c.soma[2], c.kind].join(","); }));
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([rows.join("\n")], { type: "text/csv" }));
    a.download = "cellmap-selection-" + ix.length + ".csv"; document.body.appendChild(a); a.click(); a.remove();
  }
  function find(q){
    q = String(q || "").trim(); if (!q) return;
    for (var i = 0; i < D.cells.length; i++){ var c = D.cells[i]; if (String(c.nid) === q || String(c.root) === q){ pick(i); return; } }
    $("cmInfo").innerHTML = '<div class="hint" style="margin-top:8px">' + esc(q) + ' is not on the map (the map holds ' + D.cells.length + ' neurons with a published skeleton).</div>';
  }
  function init(){
    if (INITED) return; INITED = true;
    var st = $("cmStatus");
    var plotly = window.Plotly ? Promise.resolve() : (typeof ensureConnPlotly === "function" ? ensureConnPlotly() : Promise.reject(new Error("no Plotly")));
    Promise.all([plotly, load()]).then(function(){
      if (window.UJ && UJ.recact && UJ.recact.load) UJ.recact.load().catch(function(){});
      var M = D.meta;
      st.innerHTML = '<b>' + D.cells.length + ' neurons</b> (' + (M.cells === "column" ? "the MICrONS cortical column" : "all typed neurons") + '), placed by the shape of their dendrites: '
        + 'cable and branching, how far they reach up, down and sideways, and where along the depth their cable lies (UMAP of ' + (M.measures || []).length + ' measures, ' + esc(M.made) + '). '
        + 'Neurons that look alike sit together. Scroll to zoom, drag to pan; zoomed in, the dots become the neurons themselves. '
        + '<span class="hint">' + esc(M.source || "") + '. Dendrites only: most axons are not proofread.</span>';
      $("cmColour").onchange = function(){ draw(); };
      $("cmFindBtn").onclick = function(){ find($("cmFind").value); };
      $("cmFind").onkeydown = function(e){ if (e.key === "Enter") find(this.value); };
      $("cmToVr").onclick = function(){ var n = toVr(SEL); this.textContent = n ? "✓ " + n + " in VR" : "VR collection not loaded"; var b = this; setTimeout(function(){ b.textContent = "+ VR (selection)"; }, 2500); };
      $("cmCsv").onclick = function(){ csv(SEL); };
      selUi();
      return draw();
    }).catch(function(e){
      st.innerHTML = '<span style="color:var(--warn)">The cell map is not on this site yet: ' + esc(e.message) + '.</span> '
        + '<span class="hint">Run minnie65_cellmap.ipynb in Colab and unzip its output into data/cellmap/minnie65/.</span>';
    });
  }
  document.addEventListener("click", function(e){
    var b = e.target.closest && e.target.closest('#mainTabs .tabbtn[data-tab="cellmap"]');
    if (b) setTimeout(init, 0);
  });
  /* opened by a restored tab (the page remembers the last one) as well as by a click */
  function watch(){
    var p = document.querySelector('.tabpanel[data-tabpanel="cellmap"]'); if (!p) return;
    if (p.classList.contains("active")) init();
    if (window.MutationObserver) new MutationObserver(function(){ if (p.classList.contains("active")) init(); }).observe(p, { attributes: true, attributeFilter: ["class"] });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", watch); else watch();
  return { init: init, decode: decode, data: function(){ return D; } };
})();
