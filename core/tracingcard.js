/* ── core/tracingcard.js ─ trace a cell or organelle ────────────────────────────
   Extracted verbatim from ujump.html on 2026-09-20 (stage A of the tracing extraction in
   claude/the-tracing-card-has-to-be-extracted.md) so µJump, λJump, δJump, βJump and ηJump can share
   ONE tracing card instead of growing five that drift.

   Søren: *"We need to have the pad fixed so that it can be easily implemented into new tools."*

   WHY THIS FILE EXISTS AT ALL. The subsystem is 96 top-level functions and ~3,500 lines. Porting
   it by hand to four more pages would be a fork four times the size of the ηJump organelle form
   that cost a day to undo in September, and it would drift the same way for the same reason.

   NOTHING WAS RENAMED. Every function is still a plain global, so no call site in ujump.html
   changed — the same convention core/mesh.js, core/gamify.js and core/panel.js already use.

   WHAT IS IN HERE:
     - the tracing store and its list (tracingRead/Write, tracingRenderList, tracingGroups)
     - reading contours out of a pasted Neuroglancer link (tracingReadLink, tracingWhat)
     - structure ids, numbering and publishing (tracingNextIndex, tracingKeep, tracingPublish)
     - putting contours BACK into a viewer (tracingRingLines, tracingShowCellIn, tracingViewerOpen,
       organOverlayInto, organShowAllInViewer)
     - the 3D preview beside the pad (pad3D*)
     - volumes (tracingVolumeOf, padVolume, tracingVolShow)
     - drafts, local and server-side (draft*)
     - THE PAD itself: one section of EM with a real polygon tool on it (padOpen, padDraw,
       padPaint, padRings, padStep, and the wirePad listeners)

   ── HOST CONTRACT ─ what the page must provide ───────────────────────────────────

   required : escHtml, postReport, REPORT_ENDPOINT, REPORTER_NAME, REPORTER_EMAIL,
              GOOGLE_VERIFIED, GOOGLE_CREDENTIAL, buildState(pos), UJ.cfg (.res), and this
              dataset's imagery — either a global SRC with .em/.seg/.nuc, or UJ.cfg.tracing.sources
   config   : UJ.cfg.tracing = { lsKey, draftsKey, draftKey, penKey, sources, identityFor }.
              Every field optional; the four keys fall back to µJump's, sources falls back to SRC,
              and identityFor to µJump's own tables when they are present. A tool that sets none of
              them gets µJump's storage, which is why setting the four keys is the first thing a
              new host must do — storagekeycheck.js fails until it does
   from core: core/segread.js, core/segpaint.js, core/emtiles.js, core/tracepad.js,
              core/traceloft.js, core/tracing.js, core/organellelink.js, core/nucmesh.js,
              core/ontology.js (LEAF_NAMES), core/organelles.js, core/gamify.js
   optional : CUR_POS, CUR_ROOT, CUR_NUCID, NID, NT, OWN_TYPE, OWN_TYPE_NAMES, CT_NAMES,
              rootId, rootIdToIndex, showSubmitToast, refreshFavStars — every one reached
              through a `typeof` guard, so a page with none of them still runs the card

   STILL µJUMP-SHAPED, AND KNOWN TO BE (stage B fixes each, deliberately not in the same edit as
   the move):
     - four localStorage keys are literal "ujump_..." strings. A second tool loading this file
       TODAY would share µJump's tracings and drafts — exactly the bug storagekeycheck.js was
       written for. Nothing else loads it yet.
     - (fixed 2026-09-20) the seven SRC reads now go through tracingSources(), which falls back
       to SRC so µJump is unchanged.
     - (fixed 2026-09-20) tracingIdentityFor asks UJ.cfg.tracing.identityFor first and returns
       null on a page with no tables, instead of throwing inside a click handler.
     - (fixed 2026-09-20, stage C) the card's MARKUP is built by tracingCardHtml(); a host
       supplies an empty <div class="card" id="tracingCard"></div> and calls UJ.tracingcard.mount().
     - (fixed 2026-09-20) the two ticks that need a segmentation and meshes are removed on a
       dataset that has neither, and the pad's six zoom labels are computed from the volume's own
       scale list instead of carrying minnie65's numbers — padTrimForHost, padRelabelMips.

   DOM IDS THIS MODULE READS/WRITES — a host page must use these names:
     #tracingCard #tracingPanel #tracingX/Y/Z #tracingOpen #tracePadOpen #tracePad #tracePadWrap
     #tracePadMip #tracePadPrev #tracePadNext #tracePadStep #tracePadUndo #tracePadPen #tracePadPan
     #tracePadSeg #tracePadSegSay #tracePadZ #tracePadSay #tracePadRings #tracePadVol
     #tracePadInsts #tracePadNewInst #tracePadHelp #tracingLink #tracingLayer #tracingRead
     #tracingStatus #tracingFound #tracingLayers #tracingWhat #tracingType #tracingColor
     #tracingEachOwn #tracingEachList #tracingDraftBar #tracingList

   CAUTION when editing: this file declares 318 top-level names, many with `const`/`let`. Top-level
   const DOES cross <script> boundaries but is NOT on window, and a second declaration of the same
   name anywhere on the page is a SyntaxError that silently kills that whole block. Before wiring a
   new tool to this file, check the page for its own TRACING_*, PAD_*, DRAFT_* declarations. */
var UJ = UJ || {};
/* ── THE SIGN-IN GATE, FOR A PAGE THAT HAS NONE ──────────────────────────────────  2026-09-21
   core/bulkorgan.js, core/panel.js's organelle form and this card ask reportGateBlock() before
   they send anything: "" to go ahead, or the reason not to, with Google's prompt already offered.
   µJump and ωJump define their own; the other six did not, so the question was skipped and a
   signed-out submission went out to be refused. Defined HERE because this file is on every tool,
   and only when the page has not got one -- a page's own `function reportGateBlock` in a later
   script replaces this. GOOGLE_EXP is seconds on µJump and milliseconds elsewhere; both are read. */
if (typeof window !== "undefined" && typeof window.reportGateBlock !== "function"){
  window.reportGateBlock = function(){
    var cred = (typeof GOOGLE_CREDENTIAL !== "undefined") ? GOOGLE_CREDENTIAL : null;
    var ver  = (typeof GOOGLE_VERIFIED !== "undefined") ? GOOGLE_VERIFIED : false;
    var exp  = (typeof GOOGLE_EXP !== "undefined") ? Number(GOOGLE_EXP) || 0 : 0;
    var expMs = exp > 1e12 ? exp : exp * 1000;
    var expired = !!cred && expMs > 0 && Date.now() > expMs - 60000;
    if (ver && cred && !expired) return "";
    try { if (window.google && google.accounts && google.accounts.id) google.accounts.id.prompt(); } catch (_e){}
    return expired
      ? "Your Google sign-in has expired \u2014 they last about an hour. Sign in again with the "
        + "account button in the top-right corner, then press Submit again.\n\nNothing has been "
        + "sent, so your work is still here."
      : "Please sign in with Google before submitting \u2014 use the account button in the "
        + "top-right corner, then try again.\n\nNothing has been sent, so your work is still here: "
        + "sign in and press Submit again.";
  };
}
/* ── TRACING A CELL THE SEGMENTATION DOES NOT HAVE ──────────────────────────────  2026-09-16
   Paste a link of contours, keep it, and it rides into the Blender export as an ordinary cell.

   ONE BUTTON, AND IT DOES BOTH HALVES.  2026-09-17. Søren: *"I think sharing should not be an
   option, the meshes made should always be a part of the dataset and everybody should be able to
   use it."* There were two -- Keep, which was local, and Share, which needed a sign-in -- and the
   predictable result was that the easy one got pressed and the work stayed on one laptop.

   THE EXPORT STILL DOES NOT WAIT FOR THE BACKEND, which is why the local half survives: a tracing
   is written to localStorage first, so the Blender download works signed out, offline, and against
   a backend nobody has redeployed. The share is attempted immediately after, and if there is no
   sign-in it is QUEUED rather than refused -- tracingFlush() sends it the moment one appears.

   NO CONSENSUS, AND NO OWNER EITHER. Nothing votes on a tracing; the newest version of it simply
   is it. But anyone may extend or correct one -- Søren, same message: *"other people should be
   able to add to it or edit it"* -- so credit accumulates instead of transferring, and no version
   is ever deleted. */
/* ── WHOSE STORAGE THIS IS ──────────────────────────────────  2026-09-20
   localStorage is ONE store shared by every page on grubblab.com, so a key written into a shared
   module is a key every tool that loads it takes turns overwriting. µJump and πJump spent a week
   doing exactly that to each other's dashboard cache and navigation history; storagekeycheck.js
   is what came out of it.

   EACH PAGE NAMES ITS OWN, as literals, through UJ.cfg.tracing — the shape core/stepthrough.js
   already uses (`stepCfg().lsKey || "ujump_stepthrough_v1"`). The fallbacks below are µJump's
   real keys, so µJump is unchanged whether or not it configures them.

   NOT BUILT FROM UJ.cfg.id, which was the first plan and would have been a quiet disaster:
   µJump's id is "microns", not "ujump", so every key would have been renamed and every tracing
   and draft anybody had saved would still be in their browser under a name nothing reads.

   AND NOT COMPUTED AT ALL, for a second reason: storagekeycheck.js resolves a key only when it is
   a literal it can read in the page. A computed key is reported as an expression nobody can
   audit, and it says so because a computed key escapes both of its other rules. */
/* ── WHERE THIS DATASET'S IMAGERY IS ─────────────────────────────  2026-09-20
   Three facts and a voxel size: the EM to draw a section from, the segmentation to paint over it,
   the nuclei to read a nucleus id out of, and how big a voxel is. µJump keeps them in a global
   called SRC; λJump keeps the same facts in UJ.cfg.viewer.

   FALLS BACK TO SRC, so µJump declares nothing and is unchanged. A host without one sets
   UJ.cfg.tracing.sources — an object, or a function of no arguments for a host whose sources are
   themselves assembled at load time.

   IT RETURNS res TOO, and that is not tidiness: five of the seven call sites carried their own
   copy of `res: UJ.cfg ? UJ.cfg.res : [4, 4, 40]`, which is five places for a dataset with a
   different voxel size to be got wrong in, and only one of them would be noticed. */
function tracingSources(){
  var o = null;
  try {
    var c = (UJ && UJ.cfg && UJ.cfg.tracing) ? UJ.cfg.tracing.sources : null;
    if (c) o = (typeof c === "function") ? c() : c;
  } catch (_e){ o = null; }
  if (!o) { try { o = SRC; } catch (_e){ o = null; } }   // ReferenceError on a page with no SRC
  o = o || {};
  var res = [4, 4, 40];
  try { if (UJ && UJ.cfg && UJ.cfg.res) res = UJ.cfg.res; } catch (_e){}
  /* skipScales COMES THROUGH, and it has to. This object is what the card hands to
     UJ.emtiles.configure() in four places when it finds the reader unconfigured — and on V1DD the
     volume's first scale is a `placeholder` that 404s. Dropping the field here would mean that
     whether δJump's mip 0 is real depended on whether the cell card or the pad configured emtiles
     first: open the pad before looking at a cell and the section is a flat grey rectangle, with no
     chunks fetched and nothing in the console. */
  /* segInfo/nucInfo and segOffsetNm/nucOffsetNm too, 2026-09-21: χJump's cb2 segmentation
     keeps its info elsewhere and sits 1,216 sections below its EM. Dropped here, every configure
     the card makes would read it at the EM's z. See core/segread.js. */
  /* ── AND THE DECODERS THE PAD HAS BEEN ASKED TO USE ────────────────────────  2026-10-03
     Empty on every volume whose levels the browser can already read, which is all but one of the
     sixty-eight this family offers. See tracingDecoders() and the tick beside the pad. */
  return { em: o.em || "", seg: o.seg || "", nuc: o.nuc || "", res: res,
           skipScales: o.skipScales || [], decoders: o.decoders || tracingDecoders(),
           segInfo: o.segInfo || "", nucInfo: o.nucInfo || "",
           segOffsetNm: o.segOffsetNm || null, nucOffsetNm: o.nucOffsetNm || null,
           u16: o.u16 || null };
}
/* ── A DECODER THE PAGE WENT AND FETCHED ─────────────────────────────────────  2026-10-03
   Eyewire II's retina publishes 16, 32 and 64 nm as JPEG XL, which Chrome cannot read, so without
   this the pad opens at the volume's 128 nm jpeg level and a lysosome is four pixels across.

   NULL UNTIL THE TICK IS TICKED AND THE DECODER IS UP, both of them. Null means core/emtiles.js
   drops those levels, which is exactly right while there is nothing to decode them with — a menu
   offering 16 nm before the worker has booted would draw noise or nothing.

   THE BUFFER IS COPIED, and this is the expensive mistake not to make. core/segread.js caches a
   chunk's ArrayBuffer by URL and range and core/emtiles.js caches the decoded plane in a WeakMap
   keyed on that same buffer; transferring it to the worker DETACHES it, so the next read of that
   chunk -- the one the cache exists to make free -- would get zero bytes. A quarter of a megabyte
   of copy against a 45 ms decode is not a trade worth thinking about twice. */
var PAD_FINE = false;
function tracingDecoders(){
  try {
    if (!PAD_FINE) return null;
    if (!(window.UJ && UJ.jxl && UJ.jxl.ready())) return null;
    return { jxl: function(buf){ return UJ.jxl.decode(buf.slice(0)); } };
  } catch (_e){ return null; }
}
/* ── THIS DATASET'S CONTRAST, NOT minnie65's ──────────────  2026-09-20
   core/emtiles.js stretches [lo,hi] to black-white and defaults to 86/172. Those are minnie65's
   numbers. The pad called drawSection with no window at all, so every dataset got them — and on
   Lee16, whose median is 189, more than half of every section clipped to pure white and the
   membranes clipped to pure black. Søren: *"The contrast of the lJump tracing window is totally
   off."* It was, and by a lot.

   µJump could never have shown it: its own EM_WINDOW is 86/172, so its pad was right by
   coincidence. δJump's is 115/144 and would have been wrong the day it got the card.

   READ FROM THE PAGE, THREE WAYS, IN ORDER. UJ.cfg.tracing.window if a host wants the pad
   stretched differently from the rest of its page; otherwise the page's own EM_WINDOW, which all
   three pages already define in one place and already use for the cell card's EM plane; otherwise
   emtiles' default, so a page with neither is exactly as it was.

   EM_WINDOW IS READ IN A try, NOT BEHIND typeof. It is a top-level `const`, and on µJump this
   file is parsed 2,000 lines before that line runs — `typeof` does not protect against a temporal
   dead zone, it throws like any other read. Called at draw time, so in practice it is long
   initialised; the try is for the page that loads the card and never defines one. */
/* May the pad draw a level whose sections are thicker than the finest? Only where the host says so
   -- see src/one_card_many_volumes.py. */
function tracingSlabOk(){
  try { var f = tracingCfg().slabOk; return !!(typeof f === "function" ? f() : f); }
  catch (_e){ return false; }
}
function tracingWindow(){
  var w = null;
  try { w = (UJ && UJ.cfg && UJ.cfg.tracing) ? UJ.cfg.tracing.window : null; } catch (_e){ w = null; }
  if (typeof w === "function"){ try { w = w(); } catch (_e){ w = null; } }
  if (!w){ try { w = EM_WINDOW; } catch (_e){ w = null; } }
  if (!w || w.lo == null || w.hi == null) return { lo: 86, hi: 172 };
  return { lo: w.lo, hi: w.hi };
}
/* ── WHY THIS DATASET NEEDS THE CARD ────────────────────  2026-09-20
   The card's first sentence was "For a cell the segmentation does not have." That is minnie65's
   situation and a precise one — the top of that volume has nuclei segmented and cells not. It is
   wrong on Lee16, which has no segmentation at all so that is EVERY cell, and wrong on V1DD,
   whose segmentation is behind a CAVE login so it depends who is asking.

   The ticks beside it already read from the host and so does the zoom menu; the sentence saying
   what the card is FOR did not, so a card that had correctly removed its segmentation tick still
   opened by talking about a segmentation.

   A plain string, or a function for a host whose answer depends on who is signed in. µJump's
   sentence is the default, so a page that sets nothing is unchanged. */
function tracingIntro(){
  try {
    var s = (UJ && UJ.cfg && UJ.cfg.tracing) ? UJ.cfg.tracing.intro : null;
    if (typeof s === "function") s = s();
    if (s) return String(s);
  } catch (_e){}
  return "For a cell the segmentation does not have.";
}
function tracingCfg(){
  try { return (UJ && UJ.cfg && UJ.cfg.tracing) || {}; } catch (_e){ return {}; }
}
const TRACING_KEY = tracingCfg().lsKey || "ujump_tracings_v1";
/* ── ONE CARD, MANY VOLUMES ───────────────────────────────────────  2026-09-21
   UJ.cfg.tracing.scope(): the volume open now, on a page that holds several (ωJump). "" everywhere
   else, and then every function below returns exactly what it did before. See
   src/one_card_many_volumes.py. */
function tracingScope(){
  try { var f = tracingCfg().scope; return f ? String(typeof f === "function" ? f() : f) : ""; }
  catch (_e){ return ""; }
}
/* THE ONE STORE, 2026-09-21. localStorage, unless the host says keepLocal: false -- then an object
   in memory for the life of the page. See src/the_card_can_keep_nothing_in_the_browser.py.

   AND IT EXISTED TWICE, verbatim, fifteen lines apart, under a comment calling itself THE ONE
   STORE. Harmless by luck -- the declarations hoist and the two copies were identical -- and
   exactly the shape of fault this file keeps paying for. 2026-10-04. */
var TRACING_MEM = {};
var TRACING_MEM_STORE = {
  getItem: function(k){ return Object.prototype.hasOwnProperty.call(TRACING_MEM, k) ? TRACING_MEM[k] : null; },
  setItem: function(k, v){ TRACING_MEM[k] = String(v); },
  removeItem: function(k){ delete TRACING_MEM[k]; }
};
function tracingKeepsLocal(){
  try { var v = tracingCfg().keepLocal; return v === undefined ? true : !!v; } catch (_e){ return true; }
}
function tracingStore(){
  if (!tracingKeepsLocal()) return TRACING_MEM_STORE;
  /* ── INDEXEDDB, THROUGH A SYNCHRONOUS MIRROR ─────────────────────────────────  2026-10-05
     core/kvstore.js. The ceiling that cost Søren two hours was localStorage's few megabytes,
     shared by every tool on the origin; IndexedDB is granted against free disk. It answers
     getItem/setItem/removeItem exactly as localStorage does, so the sixteen call sites below did
     not change -- and it REFUSES to write until it has hydrated, because an empty mirror written
     back over real work would be a worse bug than the one this fixes.

     Until it has hydrated, this still answers localStorage: a page that reads in that window gets
     the old copy rather than nothing, and tracingInit() waits on ready() before its first read so
     that window is normally empty. */
  if (window.UJ && UJ.kv && UJ.kv.hydrated()) return UJ.kv;
  try { return window.localStorage || TRACING_MEM_STORE; } catch (_e){ return TRACING_MEM_STORE; }
}
function tracingScopedKey(k){ var s = tracingScope(); return s ? k + ":" + s : k; }
/* A cell id filed under this volume: "<scope>:<id>", or "<scope>:" with no cell named. An id that
   already carries the scope -- ωJump's nucleusKeys do -- is left as it is. */
function tracingScoped(id){
  var s = tracingScope(); id = String(id || "");
  if (!s || id.indexOf(s + ":") === 0) return id;
  return s + ":" + id;
}
function tracingInScope(list){
  var s = tracingScope();
  if (!s) return list || [];
  return (list || []).filter(function(t){
    return String((t && (t.nucleusId || t.nucId || t.nucleus_id)) || "").indexOf(s + ":") === 0;
  });
}
let TRACINGS_KEPT=[];
function tracingRead(){
  try{ const v=JSON.parse(tracingStore().getItem(tracingScopedKey(TRACING_KEY))||"[]"); return Array.isArray(v)?v:[]; }
  catch(_e){ return []; }
}
function tracingWrite(list){
  try{ tracingStore().setItem(tracingScopedKey(TRACING_KEY),JSON.stringify(list)); }catch(_e){}
}
function tracingSay(msg,bad){
  const el=document.getElementById("tracingStatus");
  if(el)el.innerHTML=bad?'<span style="color:var(--bad)">'+escHtml(msg)+'</span>':escHtml(msg);
}
/* Held between "Read the contours" and "Keep it", so the name and colour are chosen AFTER seeing
   what was found rather than before. */
let TRACING_PENDING=null;

/* ── KEPT TRACINGS, BY CELL ──────────────────────────────────────────────────  2026-09-21
   Søren: "it is confusing that lysosomes from different microglia have the same number. What I
   would like is that they are organized as sub-elements of the cell they were traced in". A series
   is per cell, so two cells each having a Lysosome 1 is right; the flat list hid the cell. See
   src/the_tracings_group_by_cell.py. */
/* ── ONE DEFINITION OF "THE SAME CELL" ────────────────────────  2026-10-06
   Søren: *"the nucleus and rootID are useless, because the vasculature segmentation is crap.
   Therefor I am tracing those myself and reporting what cell is there... a coordinate for the cell
   center, that is what defines the cell and not the faulty rootID or nucleus ID."*

   THE ORDER IS HIS: coordinate, then nucleus, then root. A reported centre is a person saying "this
   is a cell and it is here"; a nucleus id is the segmentation's claim; a root id in vasculature can
   cover a hundred cells at once.

   EXACT, on his instruction. Two reported centres 3.7 µm apart are two cells, not one re-reported
   slightly differently — asked directly, he chose "group on the exact coordinate". So the only
   normalising here is whitespace and rounding, which is formatting rather than tolerance: the box
   shows "427087, 220193, 1940" and the sheet stores "427087,220193,1940", and those are one place.

   THERE WAS ONE OF THESE FOR EVERY CALLER. The same `nuc || root` test, with no coordinate in it at
   all, was written out in tracingBareOf, twice in tracingNextIndex and once in tracingCurrentAll —
   which is why a second cell's first centriole came back named "Centriole / centrosome 2". Five
   copies of one decision is how a rule gets fixed in one place and stays broken in four. */
/* ── DELEGATES, SINCE 2026-10-07 ────────────────────────────
   These three were written here on the 6th, and core/panel.js and core/blenderexport.js went on
   carrying their own `nuc || root` tests because this file is not where they look. The definition
   moved to core/tracing.js, which all three load; these keep their names so every call site in this
   file reads as it did. */
function tracingCoordKey(v){ return UJ.tracing.coordKey(v); }
/* A row from any of the three shapes this card holds cells in: the sheet's camelCase, the kept
   list's snake_case, and the card's own boxes. */
function tracingCellOf(x){ return UJ.tracing.cellOf(x); }
function tracingSameCell(a, b){ return UJ.tracing.sameCell(a, b); }
/* ── AND THE KEY EVERY "BY CELL" LIST GROUPS ON ───────────────  2026-10-06
   This read nucleus, then root, then coordinate — so Søren's four structures, reported at
   427087, 220193, 1940, were filed into cell 394673650's panel on the strength of a nucleus id the
   segmentation had got wrong, and the coordinate he had reported on purpose was never reached. */
function tracingCellKeyOf(nuc, root, coord){
  nuc = String(nuc || ""); root = String(root || "");
  var at = tracingCoordKey(coord);
  return at ? "c:" + at : (nuc ? "n:" + nuc : (root ? "r:" + root : ""));
}
/* The cell's own line: its type, its nucleus, its root, how many. */
/* `total`, when given and larger than `n`, is the cell's FULL count: under a person this header
   sits over buttons that act on the whole cell, and "3 tracings" above a button that downloads 4
   would be a lie about the thing you are about to open. */
function tracingCellHead(nuc, root, type, n, coord, total){
  /* THE PLACE FIRST, since 2026-10-06: it is what the group is keyed on, so it is what tells two
     cells apart in a list. The ids follow as what the segmentation claims. */
  const bits = [];
  if (type && type !== "traced") bits.push("<b>" + escHtml(type) + "</b>");
  if (coord) bits.push("cell at " + escHtml(tracingCoordShow(coord)));
  if (nuc) bits.push("nucleus " + escHtml(nuc));
  if (root) bits.push("root " + escHtml(root));
  if (!nuc && !root && !coord) bits.push("<b>Not filed against a cell</b>");
  return '<span class="tracingcellhead" style="flex:1 1 200px;min-width:0">' + bits.join(" &middot; ")
    + ' <span style="opacity:.6">&middot; '
    + ((total && total !== n) ? (n + " of " + total + " tracings")
                             : (n + " tracing" + (n === 1 ? "" : "s")))
    + "</span></span>";
}
/* Groups in the order their first member comes, so the list does not jump when one is added. */
function tracingGroupByCell(list, nucOf, rootOf, coordOf){
  const by = {}, order = [];
  coordOf = coordOf || function(){ return ""; };
  /* ωJump files a tracing with no nucleus as "<volume>:" -- a scope, not a cell (2026-09-21). */
  const nucOf0 = nucOf;
  nucOf = function(t){ const v = String(nucOf0(t) || ""); return /:$/.test(v) ? "" : v; };
  list.forEach(function(t, i){
    const k = tracingCellKeyOf(nucOf(t), rootOf(t), coordOf(t));
    if (!by[k]){ by[k] = { key: k, nuc: String(nucOf(t) || ""), root: String(rootOf(t) || ""),
                           coord: String(coordOf(t) || ""), items: [] }; order.push(k); }
    const g = by[k];
    if (!g.root && rootOf(t)) g.root = String(rootOf(t));
    if (!g.coord && coordOf(t)) g.coord = String(coordOf(t));
    g.items.push({ t: t, i: i });
  });
  /* No cell last: it is the group nobody is looking for. */
  order.sort(function(a, b){ return (a === "" ? 1 : 0) - (b === "" ? 1 : 0); });
  return order.map(function(k){ return by[k]; });
}
/* ── A LABEL IS MARKUP, NOT TEXT ────────────────────────────────────  2026-10-12
   Every button on this card that reports progress saves its label, writes "meshing\u2026" over it
   and puts the label back. It saved .textContent for a year, which round-tripped exactly while
   the buttons said words -- and erased them the day they became glyphs, because an <svg> has no
   text: the saved label was "", so the restore blanked the button for the rest of the session.

   .innerHTML on BOTH ends. Writing text over a glyph while it works is right; what comes back has
   to be what was there. Asserted in tracingiconbackcheck.js by pressing one of each kind. */
/* "Remove all" asks in the button itself: a browser dialog would stop the page. */
function tracingArm(b, ask, go){
  if (!b.dataset.armed){
    const label = b.innerHTML;
    b.dataset.armed = "1"; b.textContent = ask; b.style.color = "var(--bad)";
    setTimeout(function(){
      if (b.isConnected && b.dataset.armed){ delete b.dataset.armed; b.innerHTML = label; b.style.color = ""; }
    }, 4000);
    return;
  }
  go();
}
/* ── THE GLYPHS, ONE DEFINITION EACH ────────────────────────────────  2026-10-11
   Søren: *"We need to simplify the buttons also to make it more compact."* He chose these from a
   sheet: a pen for the pad, Neuroglancer's own four panes, a cube for the 3D model, the Blender
   mark, the Drive triangle for the file, a bin for Remove.

   ONE PLACE, because the kept list and the dataset list offer the same actions and a second
   drawing of the same action is a second thing to keep in step. Inline SVG rather than a font or
   a sprite sheet: this card is served as one file and has to work with nothing fetched.

   THE WORDS DO NOT GO AWAY. They move to title= and aria-label= — core/mesh3d.js says it about
   its own corner buttons, and it is just as true here: an icon is a rebus, and a rebus is not a
   label.

   THE BLENDER MARK is Blender's own artwork, used to refer to Blender, which is what their
   trademark guidelines are for. It is a PNG data URI rather than an SVG because it is a logo:
   it must not take currentColor, and it must not be my redrawing of somebody's trademark. */
var TRACING_ICON = {
  pad:   '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="display:block;pointer-events:none"><path d="M3 17l1.2-4L13 4.2a1.8 1.8 0 0 1 2.6 2.6L6.9 15.8 3 17Z"/><path d="M11.4 5.8 14.2 8.6"/></svg>',
  ngl:   '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="display:block;pointer-events:none"><rect x="2.5" y="2.5" width="15" height="15" rx="2"/><path d="M10 2.5v15M2.5 10h15"/></svg>',
  glb:   '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="display:block;pointer-events:none"><path d="M10 2.2 17 6v8l-7 3.8L3 14V6l7-3.8Z"/><path d="M3.4 6.2 10 9.8l6.6-3.6M10 9.8v7.8"/></svg>',
  py:    '<img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADsAAAAwCAMAAACYPPJCAAAASFBMVEX1dQAmV4fqcQDrdgDqdgDyhhn/AAAVSn33zqW3cADs5t/xplycs8j/pwD//wBJcpq2xtb1u4F/fwBxkbGGorwAAADsdwD9/fwuzwOIAAAAGHRSTlMN/+qWYP8B//8E////AwH///8C//8A/f9f2r4YAAACT0lEQVR42pVW2bbDIAgkbtm33mr//0+vS1TQ2IWXNolzGGAAQTcNNHBjmP1RrQMt2xQYb6J1qo0dtZABzEf78BMWot/A+yes/SQi2PIG+AVriQKLYK71+gvWgXkC17zfYt1XjnlvLew2wo2RoKkr+MwABU15A1KR4A0zqFijqrCYW2ESPwjirhTCB0Mii1iUzw+WRZZ+hPwW7IqFsWqDtmMWjIAVypX9DwIZAsr5HIbhnKWJcMl9zClp6r6kbB5e0YbZZDAQRQQdjVhKTGakR0uGYob7SROhETTFP3MEw1Z2pVoRXxOg03Pvum5/Bnz0zMuOthnA8vKnl67vnPXd4sHxI5SNgSvFfKzPgPToPx9zdoz4AuZ7MT4y1IK95ygixNmWm7QDm93BvSPmXp2XAwE51LFQlqM8UWh3uHe5m1OorJCiy9TSE2ggnZsiyOKmfV8tbArYQVd914I+VZRyf9AqlaURDFe3iHdC8VrsRvkKTcpLSNMCGzdyBR0KDNfotSNt7ETSjPL1Q5QTSb7++gT1L6Z8GFgeNtxnnBddtFh99H23L0UnCZIlDQ88bC/W1tWxHLELzyQDgHIKKYWGBu18kijDdL2fcdqT56r1vSuWsjQW94x66OSR43wBCL8z8KpYSb3tmBy8IoZZMqKD1a8wQe9BxZKwCCmlMaS3uXUBUC9QeFQ9VY371TqDMFqrWfnNTmrduuCLdQbv7oOtNXrVBJpXnIdorkENH24Z6t41zzV5c0ey0wQ4TThzs3H95n7l0m/Fc+EZ90N1zXesf6GmwWUE5t3qAAAAAElFTkSuQmCC" alt="" aria-hidden="true" width="20" height="16" '
       + 'style="display:block;pointer-events:none;object-fit:contain">',
  file:  '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="display:block;pointer-events:none"><path d="M7.6 2.6h4.8l5 8.4-2.4 4.2H5l-2.4-4.2 5-8.4Z"/><path d="m7.6 2.6 5 8.4M17.4 11h-9.8M5 15.2l4.9-8.4" opacity=".55"/></svg>',
  zip:   '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="display:block;pointer-events:none"><path d="M10 2.6v9.2M6.4 8.6 10 12.2l3.6-3.6"/><path d="M3 13.4v2.2a1.8 1.8 0 0 0 1.8 1.8h10.4a1.8 1.8 0 0 0 1.8-1.8v-2.2"/></svg>',
  ruler: '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="display:block;pointer-events:none"><rect x="1.6" y="6.4" width="16.8" height="7.2" rx="1.4" transform="rotate(-20 10 10)"/><path d="M6.2 7.4v2.1M9 6.4v3M11.8 5.4v2.1M14.6 4.4v3"/></svg>',
  bin:   '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="display:block;pointer-events:none"><path d="M3.6 5.6h12.8M8 5.6V3.9h4v1.7"/><path d="M5.2 5.6l.8 10.2a1.5 1.5 0 0 0 1.5 1.4h5a1.5 1.5 0 0 0 1.5-1.4l.8-10.2"/><path d="M8.6 8.8v5M11.4 8.8v5"/></svg>'
};
/* An icon button is square-ish; a text one is not. Kept beside TRACING_BTN rather than replacing
   it, because the card still has buttons that say words and should. */
/* ── A DESTRUCTIVE BUTTON SHOULD NOT BE GREEN ───────────────────────  2026-10-11
   Remove and Remove all are the only buttons on this card that take work away, and as icons they
   would otherwise be the same green pill as Neuroglancer, one place along. Muted by default, red
   only under the pointer. Injected once, guarded on its own id, because this module is loaded by
   eight pages it cannot edit. */
function tracingIconStyle(){
  if (document.getElementById("tracingIconStyle")) return;
  var el = document.createElement("style");
  el.id = "tracingIconStyle";
  el.textContent = "details.tracingfold>summary{cursor:pointer;list-style:none;display:flex;"
    + "align-items:center;gap:8px;font-size:12px;flex-wrap:wrap}"
    + "details.tracingfold>summary::-webkit-details-marker{display:none}"
    + "details.tracingfold>summary::marker{content:\"\"}"
    + ".foldmark{display:inline-block;flex:0 0 auto;opacity:.6;font-size:10px;"
    + "transition:transform .12s ease}"
    + "details.tracingfold[open]>summary .foldmark{transform:rotate(90deg)}"
    + "details.tracingperson{border-top:1px solid var(--line);padding:7px 0 3px}"
    + "details.tracingtype,details.tracingcell{border-top:1px solid var(--line);"
    + "padding:6px 0 2px}"
    /* ONE RULE FOR BOTH NESTINGS: a type inside a person and a cell inside a type are the same
       relationship drawn twice, and a second rule is how they would stop matching. */
    + "details.tracingperson>details.tracingtype,details.tracingtype>details.tracingcell{"
    + "border-top:0;border-left:2px solid var(--line);margin:3px 0 3px 5px;"
    + "padding:4px 0 2px 10px}"
    + ".idbtn.tracingdanger{background:transparent;color:var(--mut,#8b96a8);"
    + "border-color:var(--line,#2a3550)}"
    + ".idbtn.tracingdanger:hover,.idbtn.tracingdanger:focus-visible{color:#ff8d85;"
    + "border-color:#7a3a38;background:rgba(255,120,110,.10)}";
  document.head.appendChild(el);
}
const TRACING_ICOBTN = 'style="padding:3px 7px;font-size:12px;flex:0 0 auto;display:inline-flex;'
  + 'align-items:center;gap:5px;line-height:1"';
const TRACING_BTN = 'style="padding:2px 9px;font-size:12px;flex:0 0 auto"';
/* TRACING_CELL_BOX and TRACING_CELL_ROW were here until the lists folded. Both are now
   details.tracingcell and details.tracingfold>summary in tracingIconStyle(): a style that was
   pasted into two template strings is a style that gets changed in one of them. */

/* ── OPEN AND SHUT, KEPT OUTSIDE THE LIST ───────────────────────────  2026-10-11
   Søren: *"It is getting too much with all these tracings. Let's collapse them."*

   Keyed by WHAT the group is, never by where it sits. Both lists are rebuilt on nearly every
   action, so a fold whose open-ness lived in the list's own markup would shut under him -- which is
   exactly how the "Dataset coordinates" tick became un-untickable, two days ago, in this file.

   A key not in here has never been pressed, and `lone` decides what that means: closed, unless
   there is only one group at that level, where folding hides and offers no choice. */
var TRACING_OPEN = {};
var TRACING_FOLD_KEYS = { kept: [], shared: [] };
function tracingFoldOpen(key, lone){
  return (key in TRACING_OPEN) ? !!TRACING_OPEN[key] : !!lone;
}
function tracingFoldMark(){ return '<span class="foldmark" aria-hidden="true">▸</span>'; }
/* `kind` is "cell" or "person" -- what the fold is, not how deep it is drawn. A cell fold is top
   level in the kept list and nested in the dataset list; one name for the two of them is what lets
   a check ask for "the cell folds" and get the same answer on either. */
function tracingFoldAttrs(key, kind, lone){
  /* THE KIND IT WAS GIVEN, not a two-way test. This read `kind === "cell" ? "cell" : "person"`,
     so the day a third kind arrived \u2014 the cell type, 2026-10-12 \u2014 every type fold came
     out labelled "person" and every selector that asked for one found nothing. 2026-10-12. */
  var k = (kind === "cell" || kind === "type") ? kind : "person";
  return 'class="tracingfold tracing' + k + '" data-fold="'
    + escHtml(key) + '" data-foldkind="' + k + '"'
    + (tracingFoldOpen(key, lone) ? " open" : "");
}
function tracingFoldAllHtml(which){
  return '<button type="button" class="idbtn tracingfoldall tracingfoldopen" data-which="'
    + which + '" style="padding:1px 8px;font-size:11px;flex:0 0 auto" '
    + 'title="Open every group in this list.">open all</button>'
    + '<button type="button" class="idbtn tracingfoldall tracingfoldshut" data-which="'
    + which + '" style="padding:1px 8px;font-size:11px;flex:0 0 auto" '
    + 'title="Close every group in this list.">close all</button>';
}
function tracingFoldWire(host){
  [].slice.call(host.querySelectorAll("details.tracingfold")).forEach(function(d){
    d.addEventListener("toggle", function(){ TRACING_OPEN[d.dataset.fold] = !!d.open; });
    var s = d.querySelector("summary");
    /* A BUTTON IN A SUMMARY IS STILL A BUTTON. Six per cell header. A press that opened
       Neuroglancer and collapsed the row on the way out would be a bug nobody reports clearly. */
    if (s) s.addEventListener("click", function(e){
      var t = e.target;
      if (t && t.closest && t.closest("button,a,input,select,textarea")) e.preventDefault();
    });
  });
  [].slice.call(host.querySelectorAll(".tracingfoldall")).forEach(function(b){
    b.addEventListener("click", function(e){
      e.preventDefault();
      var which = b.dataset.which, on = /tracingfoldopen/.test(b.className);
      (TRACING_FOLD_KEYS[which] || []).forEach(function(k){ TRACING_OPEN[k] = on; });
      if (which === "kept") tracingRenderList(); else tracingRenderShared();
    });
  });
}
/* ── WHO DREW IT ────────────────────────────────────────────────────  2026-10-11
   contributors is the real answer -- everyone who has added a version, in the order they first did.
   tracedBy is the one-name fallback for rows written before that column existed, and it holds a
   comma-joined list on some of them, so it is split the same way it was joined. */
var TRACING_NOBODY = "(not named)";
/* ── ?trace=<structureId>: OPEN THAT OUTLINE ON THE PAD (2026-11-03) ──────────────────────────
   The "Edit" link on mywork.html. The pad's own opener, after the page has wired itself; tried for
   up to half a minute while the card and the pad come up. */
/* ── AND ?traceCell= / ?traceNg=: THE CELL IT IS IN, ON IT (2026-12-07) ─────────────────────────
   Søren, from the admin page: "I actually wanted to have the cell with all its traced organelles shown, but with that
   particular organelle in center. Also ... open it in the tracing in the pad directly with the organelle selected."
   ?traceCell=<sid> is the cell's "Open all in the pad" with that structure first (structure 1, selected, the pad on
   it); ?traceNg=<sid> is the cell's "Neuroglancer" centred on that structure, in this tab (a tab opened at page load
   is what pop-up blockers stop). The cell is the group the list makes, by tracingCellKeyOf. */
var TRACING_OPEN_HERE = false;
async function tracingCellSidsOf(sid){
  var list = [];
  try { list = await tracingIndexFetch(); } catch (_e){ list = TRACING_SHARED || []; }
  var nucOf = function(t){ var v = String(t.nucleusId || ""); return /:$/.test(v) ? "" : v; };
  var me = (list || []).filter(function(t){ return t.structureId === sid; })[0];
  if (!me) return [sid];
  var k = tracingCellKeyOf(nucOf(me), me.rootId, me.cellCoord);
  if (!k) return [sid];
  /* in the list's own order, the one "Open all in the pad" uses, so the drawing numbers match (2026-12-07) */
  var all = list.filter(function(t){ return tracingCellKeyOf(nucOf(t), t.rootId, t.cellCoord) === k; })
                .map(function(t){ return t.structureId; });
  if (all.indexOf(sid) < 0) all.unshift(sid);
  return all;
}
/* the drawing that came from `sid`: chosen and gone to through its chip, as a person does (first click chooses,
   second goes) -- and said by name, since the pad numbers drawings by position, not by their names */
function tracingPadFocus(sid){
  var k = Object.keys(PAD_EDIT_IDS || {}).filter(function(i){ return String(PAD_EDIT_IDS[i]) === String(sid); })[0];
  if (k == null) return;
  var chip = function(){ return document.querySelector('#tracePadInsts .padinst[data-inst="' + k + '"]'); };
  try { if (chip()) chip().click(); } catch (_a){}
  try { if (chip()) chip().click(); } catch (_b){}
  var row = (TRACING_SHARED || []).filter(function(t){ return t.structureId === sid; })[0];
  var n = Object.keys(PAD_EDIT_IDS).length;
  try { tracingSay("\u201c" + ((row && row.name) || sid) + "\u201d is drawing " + (Number(k) + 1) + " of " + n
    + " on the pad, selected (outlined in the Drawing strip). The others are this cell\u2019s other tracings."); } catch (_s){}
}
(function(){
  var sid = "", mode = "one";
  try {
    var q = new URLSearchParams(location.search);
    sid = q.get("trace") || "";
    if (!sid && q.get("traceCell")){ sid = q.get("traceCell"); mode = "cell"; }
    if (!sid && q.get("traceNg")){ sid = q.get("traceNg"); mode = "ng"; }
  } catch (_e){}
  if (!sid) return;
  var tries = 0;
  function go(){
    tries++;
    if (typeof tracingOpenShared === "function" && document.getElementById("tracePad")
        && typeof REPORT_ENDPOINT !== "undefined" && REPORT_ENDPOINT){
      /* SAY SO AT ONCE (2026-12-07, Søren: "Now they all just jump to this window"): the section opened and in view,
         and what is being read -- a cell's tracings are one Drive file each, so half a minute is normal. */
      var tp = document.getElementById("tracingPanel");
      try { if (tp && !tp.open) tp.open = true; } catch (_o){}
      try { tracingSay(mode === "ng" ? "Reading this cell\u2019s tracings from the dataset, then opening Neuroglancer in this tab \u2014 this can take half a minute\u2026"
                     : mode === "cell" ? "Reading all of this cell\u2019s tracings from the dataset onto the pad \u2014 this can take half a minute\u2026"
                     : "Reading this tracing from the dataset onto the pad\u2026"); } catch (_s){}
      try { if (tp && tp.scrollIntoView) tp.scrollIntoView({ block: "start" }); } catch (_v){}
      var onPad = function(){ setTimeout(function(){
        var w = document.getElementById("tracePadWrap");
        try { if (w && w.style.display !== "none" && w.scrollIntoView) w.scrollIntoView({ block: "start" }); } catch (_w){}
      }, 700); };
      try {
        if (mode === "one") Promise.resolve(tracingOpenShared(sid, null)).then(onPad);
        else tracingCellSidsOf(sid).then(function(sids){
          if (mode === "cell") return Promise.resolve(tracingOpenCellShared(sids, null)).then(function(){
            setTimeout(function(){ tracingPadFocus(sid); }, 300); onPad(); });
          TRACING_OPEN_HERE = true;
          return tracingCellSharedInViewer(sids, null, sid);
        }).catch(function(e){ console.warn("[?" + (mode === "cell" ? "traceCell" : "traceNg") + "]", e);
          try { tracingSay("Could not open that tracing: " + String(e && e.message || e), true); } catch (_s2){} });
      } catch (e){ console.warn("[?trace]", e); }
      return;
    }
    if (tries < 60) setTimeout(go, 500);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function(){ setTimeout(go, 800); });
  else setTimeout(go, 800);
})();
/* ── DELETING YOUR OWN TRACING FROM THE DATASET ─────────────────────────────────  2026-11-01
   Søren, passing on a user: "I was wondering if there was a way for users to delete their own
   organelle annotations from the database for everyone; right now If I delete my own annotation it
   says that it has been removed from this page but that it will stay in the database."
   A 🗑 "delete for everyone" appears on a tracing in the dataset whose every version is yours (by
   the names the index carries); the backend decides by the verified e-mail and refuses anything
   else (Code.gs tracedStructureDelete_). Two clicks, like every other bin here. The row is kept in
   the history tab and the file is binned, so the site owner can still recover it. */
function tracingMe(){
  try {
    if (typeof GOOGLE_VERIFIED === "undefined" || !GOOGLE_VERIFIED || !GOOGLE_CREDENTIAL) return null;
    var p = JSON.parse(decodeURIComponent(atob(GOOGLE_CREDENTIAL.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))
      .split("").map(function(c){ return "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2); }).join("")));
    return { name: String(p.name || ""), email: String(p.email || "") };
  } catch (_e){ return null; }
}
function tracingSharedRow(sid){
  return (TRACING_SHARED || []).filter(function(t){ return t.structureId === sid; })[0] || null;
}
function tracingCanDelete(row){
  var me = tracingMe();
  if (!me || !me.name || !row) return false;
  var who = tracingWhoList(row);
  return who.length > 0 && who.every(function(w){ return w.toLowerCase() === me.name.toLowerCase(); });
}
function tracingDeleteBtn(sid, cls){
  return '<button class="idbtn tracingdanger ' + cls + '" aria-label="Delete for everyone" data-sid="' + escHtml(sid) + '" '
    + TRACING_ICOBTN + ' title="Delete for everyone \u2014 takes this tracing out of the shared dataset, not just off '
    + 'this page. Only for tracings you made yourself; click twice.">' + TRACING_ICON.bin
    + '<b style="font-weight:600;font-size:11px">all</b></button>';
}
async function tracingDeleteShared(sid, btn){
  if (typeof REPORT_ENDPOINT === "undefined" || !REPORT_ENDPOINT) return;
  if (!tracingMe()){ tracingSay("Sign in with Google to delete a tracing from the dataset.", true); return; }
  var row = tracingSharedRow(sid), name = (row && row.name) || "that tracing";
  if (btn) btn.disabled = true;
  tracingSay("Deleting \u201c" + name + "\u201d from the dataset\u2026");
  var res = await tracingPost({ type: "traced_structure_delete", credential: GOOGLE_CREDENTIAL, structureId: sid });
  if (btn) btn.disabled = false;
  if (!res || !res.ok){ tracingSay((res && res.error) || "The tracing could not be deleted.", true); return; }
  TRACING_SHARED = (TRACING_SHARED || []).filter(function(t){ return t.structureId !== sid; });
  TRACINGS_KEPT = TRACINGS_KEPT.filter(function(t){ return t.id !== sid; });
  tracingWrite(TRACINGS_KEPT);
  try { tracingRenderList(); } catch (_e){}
  try { tracingRenderShared(); } catch (_e2){}
  tracingSay(res.removed === false
    ? "\u201c" + name + "\u201d was already gone from the dataset."
    : "Deleted \u201c" + name + "\u201d from the dataset for everyone. A copy is kept in the history, so the site owner can recover it if it was a mistake.");
}
function tracingWhoList(t){
  var a = (t && t.contributors && t.contributors.length)
          ? t.contributors.slice()
          : String((t && t.tracedBy) || "").split(/\s*,\s*/);
  var out = [], seen = {};
  a.forEach(function(s){
    s = String(s || "").trim();
    if (!s || seen[s.toLowerCase()]) return;
    seen[s.toLowerCase()] = 1; out.push(s);
  });
  return out.length ? out : [TRACING_NOBODY];
}
/* Everyone on a cell, in the order they first appear. */
function tracingCellPeople(group){
  var out = [], seen = {};
  ((group && group.items) || []).forEach(function(x){
    tracingWhoList(x.t).forEach(function(w){
      if (seen[w.toLowerCase()]) return; seen[w.toLowerCase()] = 1; out.push(w);
    });
  });
  return out;
}
/* The signed-in handle, if this page carries the gamify chip at all -- eight pages load this module
   and not all of them do. Only used to float one group to the top and mark it; a handle that
   matches nobody changes nothing. */
function tracingMeName(){
  try {
    if (typeof MYSTATS === "undefined" || !MYSTATS) return "";
    return String(MYSTATS.handle || MYSTATS.name || "").trim();
  } catch (_e){ return ""; }
}
/* ── PERSON, THEN CELL ──────────────────────────────────────────────  2026-10-11
   Takes the cell groups tracingGroupByCell() already made and turns them inside out, so the top
   level is people and each person carries the cells they have worked in with only their own
   outlines in them -- plus `total`, the cell's full count, because the cell's buttons act on all
   of it and the header has to be able to say so.

   A tracing with two contributors is filed under BOTH: that is what grouping by person is for.
   The per-person counts therefore sum to more than the list holds, which the list says out loud
   rather than leaving to look like an error. */
function tracingGroupByPerson(groups){
  var by = {}, order = [];
  (groups || []).forEach(function(g){
    (g.items || []).forEach(function(x){
      tracingWhoList(x.t).forEach(function(who){
        var pk = "p:" + who;
        if (!by[pk]){ by[pk] = { who: who, key: pk, n: 0, cells: {}, order: [] };
                      order.push(pk); }
        var p = by[pk];
        if (!p.cells[g.key]){
          p.cells[g.key] = { key: g.key, nuc: g.nuc, root: g.root, coord: g.coord,
                             gi: g.gi, total: (g.items || []).length, group: g, items: [] };
          p.order.push(g.key);
        }
        p.cells[g.key].items.push(x);
        p.n++;
      });
    });
  });
  var me = tracingMeName().toLowerCase();
  var rank = function(w){
    if (w === TRACING_NOBODY) return 2;            /* nobody's pile goes last */
    return (me && w.toLowerCase() === me) ? 0 : 1;
  };
  var out = order.map(function(pk){
    var p = by[pk];
    return { who: p.who, key: pk, n: p.n, me: rank(p.who) === 0,
             cells: p.order.map(function(ck){ return p.cells[ck]; }) };
  });
  /* You first if this page knows who you are, then whoever has done the most: a list ordered by
     nothing is a list you have to search. */
  out.sort(function(a, b){
    var ra = rank(a.who), rb = rank(b.who);
    if (ra !== rb) return ra - rb;
    if (a.n !== b.n) return b.n - a.n;
    return a.who.localeCompare(b.who);
  });
  return out;
}
/* ── AND A CELL TYPE ABOVE THE CELLS ────────────────────────────────  2026-10-12
   Søren, of a kept list with nine arachnoid barrier cells in a row: *"There could be a further
   subdivision under cell type, also for the dataset tracings."*

   Takes cells — whatever a cell is to the caller: a group from tracingGroupByCell, or a person's
   slice of one — and buckets them by a type the CALLER reads off them. The kept list's rows carry
   `type` and the dataset's carry `cellType`, and one of them can be the literal "traced"; a
   function that knew about either would be a second opinion about what a type is.

   Counted in cells, because that is what the heading is a heading over, with the tracings after
   a dot. Sorted by how many cells, then by name, untyped last — the same shape as the people sort
   one level up, so the two levels need one explanation between them. */
var TRACING_NOTYPE = "(no cell type)";
function tracingGroupByType(cells, typeOf){
  var by = {}, order = [];
  (cells || []).forEach(function(c){
    var ty = String((typeOf ? typeOf(c) : "") || "").trim() || TRACING_NOTYPE;
    if (!by[ty]){ by[ty] = { type: ty, key: "t:" + ty, cells: [], n: 0 }; order.push(ty); }
    by[ty].cells.push(c);
    by[ty].n += ((c.items || []).length) || 0;
  });
  var out = order.map(function(k){ return by[k]; });
  out.sort(function(a, b){
    var ra = (a.type === TRACING_NOTYPE) ? 1 : 0, rb = (b.type === TRACING_NOTYPE) ? 1 : 0;
    if (ra !== rb) return ra - rb;
    if (a.cells.length !== b.cells.length) return b.cells.length - a.cells.length;
    return a.type.localeCompare(b.type);
  });
  return out;
}
function tracingTypeHead(ty){
  return '<span style="flex:1 1 180px;min-width:0"><b>' + escHtml(ty.type) + '</b></span>'
    + '<span style="opacity:.6;flex:0 0 auto">' + ty.cells.length + ' cell'
    + (ty.cells.length === 1 ? "" : "s") + ' · ' + ty.n + ' tracing'
    + (ty.n === 1 ? "" : "s") + '</span>';
}
/* ── THE GUARDRAIL ──────────────────────────────────────────────────  2026-10-12
   Søren: *"Check outlines for split structures is so specific for one case. Can we avoid that
   button by building in a guardrail?"*

   Every path in this file that ends up holding an outline's rings calls this. It costs one pass
   over a few hundred contour centroids and no network at all. */
function tracingSplitRes(){
  return (window.UJ && UJ.cfg && UJ.cfg.res) || null;
}
function tracingSplitLearn(sid, rings){
  if (!(window.UJ && UJ.tracing && typeof UJ.tracing.splitNote === "function")) return null;
  var s = UJ.tracing.splitNote(sid, rings, tracingSplitRes());
  tracingSplitRefreshSoon();
  return s;
}
/* ── AND THE LIST REDRAWS WHEN, AND ONLY WHEN, IT WOULD LOOK DIFFERENT ──
   Learning happens in the middle of a download, and redrawing the list there would replace the
   button that is in the middle of saying "meshing…". So: debounced past the operation, and
   skipped entirely unless the set of SPLIT structures has changed -- which, splits being rare, is
   almost never. */
var TRACING_SPLIT_SHOWN = "", TRACING_SPLIT_TIMER = null;
function tracingSplitRefreshSoon(){
  if (!(window.UJ && UJ.tracing && typeof UJ.tracing.splitMarks === "function")) return;
  if (TRACING_SPLIT_TIMER) clearTimeout(TRACING_SPLIT_TIMER);
  TRACING_SPLIT_TIMER = setTimeout(function(){
    TRACING_SPLIT_TIMER = null;
    var now = UJ.tracing.splitMarks();
    if (now === TRACING_SPLIT_SHOWN) return;
    TRACING_SPLIT_SHOWN = now;
    try {
      if (document.getElementById("tracingShared") && TRACING_SHARED.length) tracingRenderShared();
    } catch (_e){}
  }, 1500);
}
/* One measurement, one sentence, wherever it is shown. */
function tracingSplitWords(s){
  if (!s || !s.split) return "";
  var um = function(nm){ return (Math.round(Number(nm) / 100) / 10) + " µm"; };
  return "In " + s.clusters.length + " pieces that do not touch: "
    + s.clusters.map(function(c){
        return c.contours + " contour" + (c.contours === 1 ? "" : "s") + " at " + c.centre.join(", ");
      }).join(" and ")
    + " — " + um(s.gapNm) + " apart, " + (Math.round(s.ratio * 10) / 10)
    + "× their own reach.";
}
/* THE MARKER, on the row and nowhere else. Only for what has actually been measured: a row with
   no marker means "one piece, or not read", and the two are the same thing to look at. */
function tracingSplitMarkHtml(sid){
  if (!(window.UJ && UJ.tracing && typeof UJ.tracing.splitKnown === "function")) return "";
  var s = UJ.tracing.splitKnown(sid);
  if (!s || !s.split) return "";
  var small = s.clusters.slice().sort(function(a, b){ return a.contours - b.contours; })[0];
  return '<button type="button" class="idbtn tracingdanger tracingsplitmark" data-at="'
    + escHtml(small ? small.centre.join(",") : "") + '" style="padding:1px 7px;font-size:11px;'
    + 'flex:0 0 auto" title="' + escHtml(tracingSplitWords(s)) + ' Nothing has been changed, and '
    + 'it may be right — a primary cilium traced as base and tip really is two pieces. Press '
    + 'this to put the smaller piece’s centre in the coordinate boxes.">⚠ '
    + s.clusters.length + ' pieces</button>';
}
function tracingSplitMarkWire(host){
  [].slice.call(host.querySelectorAll(".tracingsplitmark")).forEach(function(b){
    b.addEventListener("click", function(e){
      e.preventDefault(); e.stopPropagation();
      var p = String(b.dataset.at || "").split(",");
      ["tracingX", "tracingY", "tracingZ"].forEach(function(id, k){
        var el = document.getElementById(id);
        if (el && p[k] !== undefined) el.value = String(p[k]).trim();
      });
      tracingSay("Coordinate set to " + p.join(", ") + " — the smaller piece of that outline.");
    });
  });
}
/* What the save says about what was just saved. Appended to the card's own sentence rather than
   replacing it: this is a remark, not a refusal. */
function tracingSplitKeepSay(all){
  if (!(window.UJ && UJ.tracing && typeof UJ.tracing.splitKnown === "function")) return "";
  var bad = (all || []).map(function(t){
    return { t: t, s: UJ.tracing.splitKnown(t && t.id) };
  }).filter(function(x){ return x.s && x.s.split; });
  if (!bad.length) return "";
  return " ⚠ " + (bad.length === 1
      ? "“" + (bad[0].t.name || "that one") + "” is"
      : bad.length + " of them are")
    + " in more than one piece. " + tracingSplitWords(bad[0].s)
    + " That may be right — a cilium traced as base and tip is two pieces — so nothing "
    + "has been stopped; the row in the dataset list says so if you want to look.";
}
function tracingRenderList(){
  const host=document.getElementById("tracingList");
  tracingIconStyle();
  if(!host)return;
  if(!TRACINGS_KEPT.length){
    host.innerHTML='<p class="hint">Nothing traced yet. A kept tracing is included in every '
      +'Blender download from this page until you remove it.</p>';
    return;
  }
  const groups=tracingGroupByCell(TRACINGS_KEPT,function(t){return t.nucleus_id;},function(t){return t.root_id;},
                                  function(t){return t.cell_coord;});
  TRACING_FOLD_KEYS.kept = [];
  groups.forEach(function(g,i){ g.gi = i; });
  const keptTypes = tracingGroupByType(groups, function(g){
    /* "traced" is the placeholder a tracing carries before anybody says what the cell is, so it
       is not a type and must not become a heading. */
    return (g.items.filter(function(x){return x.t.type&&x.t.type!=="traced";})[0]||{t:{}}).t.type||"";
  });
  const loneKT = keptTypes.length === 1;
  host.innerHTML='<label id="tracingListLabel">Kept tracings, by cell type &mdash; these go into '
    +'the 3D export</label>'
    /* OUTSIDE the label. A <button> inside a <label> activates that label's control, and the
       dataset list's label carries the "Dataset coordinates" checkbox -- so "open all" there would
       have silently toggled it. Both lists keep the buttons out, so the two read the same. */
    +'<div class="row" style="gap:6px;margin:0 0 6px;align-items:center">'
    +tracingFoldAllHtml("kept")+'</div>'
    +keptTypes.map(function(ty){
      const tk='kt:'+ty.type;
      TRACING_FOLD_KEYS.kept.push(tk);
      const lone = ty.cells.length === 1;
      return '<details '+tracingFoldAttrs(tk,"type",loneKT)+'>'
        +'<summary>'+tracingFoldMark()+tracingTypeHead(ty)+'</summary>'
        +ty.cells.map(function(g){
      const gi=g.gi;
      const fk='k:'+(g.key||"nocell");
      TRACING_FOLD_KEYS.kept.push(fk);
      return '<details '+tracingFoldAttrs(fk,"cell",lone)+' data-g="'+gi+'">'
        /* The type is the heading above this one now, so the cell line stops repeating it. */
        +'<summary>'+tracingFoldMark()+tracingCellHead(g.nuc,g.root,"",g.items.length,g.coord)
        +'<button class="idbtn tracingcellngl" aria-label="Neuroglancer" data-g="'+gi+'" '+TRACING_ICOBTN+' title="Neuroglancer \u2014 All of this '
        +'cell&rsquo;s kept tracings in the viewer, each in its own colour, with the cell.">' + TRACING_ICON.ngl + '</button>'
        +'<button class="idbtn tracingdanger tracingcelldrop" aria-label="Remove all" data-g="'+gi+'" '+TRACING_ICOBTN+' title="Remove all \u2014 Take all of '
        +'this cell&rsquo;s tracings off this page. What is already in the dataset stays there.">'
        +TRACING_ICON.bin + '<b style="font-weight:600;font-size:12px">all ' + g.items.length + '</b></button></summary>'
        +g.items.map(function(x){
          const t=x.t, i=x.i;
          const sections=new Set((t.rings||[]).map(function(r){return r.z;})).size;
          return '<div style="display:flex;align-items:center;gap:8px;padding:4px 0 4px 18px;font-size:12px;'
            +'border-left:2px solid var(--line);margin-left:5px">'
            +'<span style="width:11px;height:11px;border-radius:2px;flex:0 0 auto;background:'
              +escHtml(t.color||"#3a6b5a")+'"></span>'
            +'<span style="flex:1 1 auto">'+escHtml(t.name||"traced")+'</span>'
            +'<span style="opacity:.7">'+(t.rings||[]).length+' contour'
              +((t.rings||[]).length===1?"":"s")+' on '+sections+' section'+(sections===1?"":"s")
              +(isFinite(t.volume_um3)?' &middot; '+volFmt(t.volume_um3)+' µm³':'')+'</span>'
            /* A tracing that has not reached the dataset says so HERE, where the tracing is, rather
               than in a status line that the next action overwrites. */
            +(t.share_refused
                ?'<span style="color:var(--bad,#f85149);font-weight:600" title="'+escHtml(t.share_refused)+'">not accepted</span>'
                 +(t.move_offer?'<button class="idbtn tracingmoveyes" data-n="'+i+'" title="Move it from nucleus '
                   +escHtml(t.move_offer)+' to '+escHtml(t.nucleus_id||"this cell")+' in the dataset \u2014 the next version of the same tracing; nothing is deleted.">move it</button>':'')
              :t.pending_share
                ?'<span style="color:var(--warn);font-weight:600" title="Kept here, not in the shared '
                 +'dataset yet. Sign in with Google and it goes up on its own.">waiting for sign-in</span>'
                :'<span style="opacity:.55" title="In the shared dataset — anyone can open it and add '
                 +'to it.">in the dataset</span>')
            /* The two things one does with a tracing already in the dataset, beside the tracing
               (2026-11-08, Hesham: "I can't find an option to open them in the pad again, only to
               open them in a neuroglancer viewer or delete them"). Both lived only in the dataset
               list further down the card. */
            +(!t.pending_share&&t.id
                ?'<button class="idbtn tracingopenkept" aria-label="Open it in the pad" title="Open it in the pad \u2014 opens this tracing on the pad, as the next version of it." data-sid="'+escHtml(t.id)+'" '+TRACING_ICOBTN+'>'+TRACING_ICON.pad+'</button>'
                 +'<button class="idbtn tracingmovekept" aria-label="Move to another cell" data-sid="'+escHtml(t.id)+'" data-name="'+escHtml(t.name||"traced")+'" '+TRACING_ICOBTN+' title="Move to another cell \u2014 files this tracing under a different cell: type that cell\u2019s nucleus ID, root ID or x, y, z. It becomes the next version of the same tracing; nothing is deleted.">\u21c4</button>'
                :'')
            +'<button class="idbtn tracingview" aria-label="Neuroglancer" data-n="'+i+'" ' + TRACING_ICOBTN + ' '
            +'title="Neuroglancer \u2014 Open this tracing in the viewer — its contours as an annotation layer in its '
            +'own colour.">' + TRACING_ICON.ngl + '</button>'
            +'<button class="idbtn tracingdanger tracingdrop" aria-label="Remove" title="Remove \u2014 takes this tracing off this page. What is already in the dataset stays there'
              +(tracingCanDelete(tracingSharedRow(t.id))?' \u2014 the \u201call\u201d bin beside it deletes it for everyone':'')+'." data-n="'+i+'" ' + TRACING_ICOBTN + '>'
            +TRACING_ICON.bin + '</button>'
            +(!t.pending_share&&tracingCanDelete(tracingSharedRow(t.id))?tracingDeleteBtn(t.id,"tracingdelkept"):'')
            +'</div>';
        }).join("")
        +'</details>';
        }).join("")
        +'</details>';
    }).join("");
  tracingFoldWire(host);
  host.querySelectorAll(".tracingview").forEach(function(b){
    b.addEventListener("click",function(){
      const t=TRACINGS_KEPT[Number(b.dataset.n)];
      if(t)tracingViewerOpen([t],null,{nuc:t.nucleus_id||"",root:t.root_id||""});
    });
  });
  host.querySelectorAll(".tracingdrop").forEach(function(b){
    b.addEventListener("click",function(){
      const t=TRACINGS_KEPT[Number(b.dataset.n)];
      TRACINGS_KEPT.splice(Number(b.dataset.n),1);
      tracingWrite(TRACINGS_KEPT);tracingRenderList();
      if(t&&!t.pending_share)tracingSay("Removed \u201c"+(t.name||"that tracing")+"\u201d from this page. It is still in the dataset"
        +(tracingCanDelete(tracingSharedRow(t.id))?" \u2014 to delete it for everyone, use its \u201call\u201d bin in the dataset list.":"."));
    });
  });
  host.querySelectorAll(".tracingopenkept").forEach(function(b){
    b.addEventListener("click",function(){tracingOpenShared(b.dataset.sid,b);});
  });
  host.querySelectorAll(".tracingmoveyes").forEach(function(b){
    b.addEventListener("click",function(){
      const t=TRACINGS_KEPT[Number(b.dataset.n)];
      if(!t||!t.move_offer)return;
      t.move_from=t.move_offer; t.move_offer=""; t.share_refused="";
      tracingWrite(TRACINGS_KEPT);
      if(tracingPublish(t,false))tracingSay("Moving \u201c"+(t.name||"the tracing")+"\u201d from nucleus "
        +t.move_from+" to "+(t.nucleus_id||"this cell")+"\u2026");
      tracingRenderList();
    });
  });
  host.querySelectorAll(".tracingmovekept").forEach(function(b){
    b.addEventListener("click",function(){tracingMoveToCell(b.dataset.sid,b,b.dataset.name);});
  });
  host.querySelectorAll(".tracingdelkept").forEach(function(b){
    b.addEventListener("click",function(){
      tracingArm(b,"Delete for everyone?",function(){tracingDeleteShared(b.dataset.sid,b);});
    });
  });
  host.querySelectorAll(".tracingcellngl").forEach(function(b){
    b.addEventListener("click",function(){
      const g=groups[Number(b.dataset.g)];
      if(g)tracingViewerOpen(g.items.map(function(x){return x.t;}),
        "Opened all "+g.items.length+" of this cell’s kept tracings in the viewer, each in its own colour.",
        {nuc:g.nuc,root:g.root,centre:tracingCellCentre(g.coord,g.nuc)});
    });
  });
  host.querySelectorAll(".tracingcelldrop").forEach(function(b){
    const g=groups[Number(b.dataset.g)];
    b.addEventListener("click",function(){
      if(!g)return;
      tracingArm(b,"Click again to remove "+g.items.length,function(){
        const waiting=g.items.filter(function(x){return x.t.pending_share;}).length;
        TRACINGS_KEPT=TRACINGS_KEPT.filter(function(t){return tracingCellKeyOf(t.nucleus_id,t.root_id,t.cell_coord)!==g.key;});
        tracingWrite(TRACINGS_KEPT);tracingRenderList();
        tracingSay("Removed "+g.items.length+" tracing"+(g.items.length===1?"":"s")+" of that cell from this page. "
          +(waiting?waiting+" had not reached the dataset yet and are gone. ":"")
          +"What is in the dataset stays there.");
      });
    });
  });
}

/* ── WHAT CAME OFF THE LINK, LAYER BY LAYER ────────────────────────────────────  2026-09-19
   Søren: *"...the user can then deselect tracings if they are not supposed to be there, but all of
   them should be shown in the 3D window."*

   Asked which way a deselected one should go, he chose **gone**: the 3D window shows exactly what
   will be committed. That makes this list the only control that matters on the card, so it says
   enough to decide with — the layer's name, how many contours on how many sections, and the colour
   the surface is drawn in. A row that cannot be ticked says why rather than being greyed in
   silence. */
function tracingGroups(){
  return (TRACING_PENDING && TRACING_PENDING.groups) || null;
}
function tracingLayersRender(){
  const box = document.getElementById("tracingLayers");
  const gs = tracingGroups();
  if (!box) return;
  if (!gs || gs.length < 2){ box.style.display = "none"; box.innerHTML = ""; return; }
  box.style.display = "";
  const on = gs.filter(function(g){ return g.on; }).length;
  box.innerHTML = '<label style="margin:0 0 6px">' + gs.length
    + ' annotation layers &mdash; ' + on + ' will be added</label>'
    + gs.map(function(g){
        const flat = g.sections < 2;
        return '<div class="row" style="gap:8px;margin-top:4px;align-items:center;flex-wrap:nowrap">'
          + '<input type="checkbox" class="laytick" data-inst="' + g.inst + '"'
            + (g.on ? " checked" : "") + (flat ? " disabled" : "")
            + ' style="flex:0 0 auto;margin:0">'
          + '<span style="display:inline-block;flex:0 0 10px;height:10px;border-radius:2px;'
            + 'background:' + escHtml(padInstColour(g.inst)) + '"></span>'
          + '<span style="flex:1 1 auto;min-width:0;font-size:13px;'
            + (g.on ? "" : "color:var(--mut);") + 'overflow:hidden;text-overflow:ellipsis;'
            + 'white-space:nowrap">' + escHtml(g.layer || "(unnamed layer)") + '</span>'
          + '<span class="hint" style="flex:0 0 auto">'
            + (flat ? "one section \u2014 no surface to close"
                    : (g.rings.length + " contour" + (g.rings.length === 1 ? "" : "s")
                       + " on " + g.sections + " section" + (g.sections === 1 ? "" : "s")))
          + '</span></div>';
      }).join("");
  [].slice.call(box.querySelectorAll(".laytick")).forEach(function(t){
    t.addEventListener("change", function(){
      const g = (tracingGroups() || []).filter(function(x){ return x.inst === +t.dataset.inst; })[0];
      if (!g) return;
      g.on = t.checked;
      tracingApplySelection();
    });
  });
}
/* THE ONE PLACE THE TICKS ARE APPLIED. Everything downstream — the 3D preview, the volume, the
   naming rows, the Add button — reads TRACING_PENDING.rings and knows nothing about a tick. */
function tracingApplySelection(){
  const gs = tracingGroups();
  if (!gs) return;
  let rings = [];
  gs.forEach(function(g){ if (g.on) rings = rings.concat(g.rings); });
  TRACING_PENDING.rings = rings;
  /* TWO STRUCTURES FROM TWO LAYERS ARE TWO DIFFERENT THINGS, by construction: nobody draws one
     organelle in two channels. So the card asks what each one is rather than asking once — which is
     the "suggestion" the request is about, made into a control. It is a tick, so it can be turned
     back off for three mitochondria drawn in three layers. */
  const each = document.getElementById("tracingEachOwn");
  const many = gs.filter(function(g){ return g.on; }).length > 1;
  if (each && many && !each.checked) each.checked = true;
  tracingColourSync();
  tracingLayersRender();
  tracingEachRender(true);
  tracingVolShow();
  tracingThinWire(); tracingThinShow();
  pad3DSoon();
}
/* ── THE CARD'S OWN PICKER, WHICH WAS DEAD ON THIS ROUTE ───────────────────────  2026-09-19
   It writes PAD_INST_COLOUR for the structure being drawn -- behind `if(!PAD)return;`, so on the
   paste route, where there is no pad, it did nothing at all. The swatch sat at its markup default
   (#3a6b5a) while the structure was committed in the palette's first colour (#40e28c): the control
   and the result disagreed, quietly, and nobody would have found it by looking at either one.
   Caught by tracingpanelcheck.js when the first version of this function pushed the picker's stale
   default INTO the palette and changed the colour in the notebook.

   So it runs BOTH WAYS, and the palette is the source: reading a link seeds the picker from
   padInstColour (the bisection-ordered palette blender/colour_policy.py shares), and touching the
   picker writes back. With several structures each naming row has its own and this steps aside. */
function tracingColourSync(fromPicker){
  const gs = tracingGroups(), col = document.getElementById("tracingColor");
  if (!gs || !col || tracingEachOwn()) return;
  const on = gs.filter(function(g){ return g.on; });
  if (!on.length) return;
  if (fromPicker) on.forEach(function(g){ PAD_INST_COLOUR[String(g.inst)] = col.value; });
  else col.value = padInstColour(on[0].inst);
}

/* ── THE CARD STOPS DESCRIBING WHAT IT NO LONGER HAS ───────────────────────────  2026-09-19
   Søren: *"If I click Look at it in Neuroglancer now, nothing happens"* — and *"add it to the
   dataset also does nothing."* Both were true, and both had the same cause: padOpen had set
   TRACING_PENDING to null and left the whole block below on screen, three volume lines and all. A
   tool showing a volume for contours it does not have is worse than one showing nothing, and two
   buttons that fail in silence beside it is worse again.

   One function, so the state and the thing describing it cannot drift apart. */
function tracingPendingClear(){
  TRACING_PENDING = null;
  try { tracingIdClear(); } catch (_e){}    // an offer about a tracing that is no longer pending
  const f = document.getElementById("tracingFound");
  if (f) f.style.display = "none";
  const v = document.getElementById("tracingVolSay");
  if (v) v.textContent = "";
  const l = document.getElementById("tracingLayers");
  if (l){ l.style.display = "none"; l.innerHTML = ""; }
  try { pad3DRelease(); } catch (_e){}
}

function tracingReadLink(){
  const link=document.getElementById("tracingLink").value;
  const layer=(document.getElementById("tracingLayer").value||"").trim();
  document.getElementById("tracingFound").style.display="none";
  TRACING_PENDING=null;
  /* The old picture goes with the old contours. Every failure below returns early, and a preview
     of the last link that worked sitting under an error about this one is the worst of both. */
  pad3DRelease();
  const r=UJ.tracing.ringsFromLink(link,layer||null);
  if(!r.ok){tracingSay(r.error,true);return;}
  /* ONE STRUCTURE PER ANNOTATION LAYER, since 2026-09-19 (Søren: "If there is more than one
     annotation channel in the neuroglancer link, it should be suggested that there are more than
     one organelle"). Everything readable used to be poured into one structure, so a cell, a
     mitochondrion and a nucleus drawn in three channels came back as one impossible object under
     one name, with nothing on the card ever mentioning a layer. Within a layer the old rule still
     holds: one cell in one layer is one cell, and a Volume can still split it further. */
  const rings=r.rings;
  const sections=new Set(rings.map(function(x){return x.z;}));
  const named=(r.structures.find(function(s){return s.name;})||{}).name||"";
  const groups=(r.structures||[]).map(function(s,i){
    const zs={};
    (s.rings||[]).forEach(function(x){zs[x.z]=1;});
    return {inst:i, layer:s.layer||"", name:s.name||"", from:s.from||"",
            sections:Object.keys(zs).length,
            rings:(s.rings||[]).map(function(x){return {z:x.z,points:x.points,inst:i};})};
  });
  /* CAUTIOUS BY DEFAULT, and the reason is in this file rather than in taste: µJump writes
     annotation layers into its own links everywhere — synapses in and out, cell contacts, organelle
     points, centriole and cilium vectors — and some are POINTS, which three-to-a-section read as a
     contour. A link copied from one of those views would otherwise arrive offering half a dozen
     structures made of synapses. So the layer this tool makes, if it is there, is the one ticked;
     otherwise everything readable is. Nothing is hidden either way — every layer is a row. */
  const prefer=r.preferred&&groups.some(function(g){return g.layer===r.preferred;});
  groups.forEach(function(g){
    g.on=g.sections>=2&&(!prefer||g.layer===r.preferred);
  });
  /* READING A LINK IS A FRESH START, and it has to say so out loud or the card quietly wears the
     last one's clothes. Caught by tracinglayerscheck.js: after a three-layer link the "name each
     one separately" tick was still on for the next link's single structure, because
     tracingApplySelection only ever turns it ON (and should -- a tick turned on by hand mid-link
     must not be turned off by the next tick). The same leak applies to the per-structure colours
     and types, which are keyed by number: structure 1 of a new link would arrive wearing the
     colour somebody picked for structure 1 of the last one.
     Only when the pad is not holding contours of its own -- those numbers are the PAD'S. */
  if(!(PAD&&PAD.rings&&PAD.rings.length))
    groups.forEach(function(g){
      delete PAD_INST_COLOUR[String(g.inst)];
      delete PAD_INST_KIND[String(g.inst)];
    });
  const eachOwn=document.getElementById("tracingEachOwn");
  if(eachOwn)eachOwn.checked=groups.filter(function(g){return g.on;}).length>1;
  TRACING_PENDING={groups:groups,rings:rings};
  if(named)document.getElementById("tracingName").value=named;
  const zs=Array.from(sections).sort(function(a,b){return a-b;});
  const gaps=zs.length>1?Math.round((zs[zs.length-1]-zs[0])/(zs.length-1)):0;
  /* WHICH SHAPE IT READ, in words. The same link is organelle markers to the bulk card and a
     contour to this one -- the box it is pasted into is what decides -- so saying "from 36 points"
     rather than just "3 contours" makes pasting the wrong link into the wrong box visible. */
  /* JOINED ENDS, SAID OUT LOUD (2026-09-22). Line annotations drawn by hand do not meet
     exactly; the reader joins ends within a third of a segment and keeps one vertex where there
     were two. That is a change to his drawing, so it is reported rather than done quietly. */
  const fromWhat={points:"from "+r.seen.points+" points",
                  lines:"from "+r.seen.lines+" line annotations"
                       +(r.seen.joined?", "+r.seen.joined+" nearly-meeting ends joined into one "
                         +"vertex each":""),
                  polygons:"from polygons",volume:"from a traced volume"};
  const src=fromWhat[(r.structures[0]||{}).from||""]||"";
  tracingSay(rings.length+" contour"+(rings.length===1?"":"s")+(src?" "+src:"")+" on "+sections.size
    +" section"+(sections.size===1?"":"s")+", z "+zs[0]+"\u2013"+zs[zs.length-1]
    +(gaps?" (about every "+gaps+" section"+(gaps===1?"":"s")+")":"")
    +(r.seen.mixedZ?" \u2014 "+r.seen.mixedZ+" contour(s) span more than one section, which is "
      +"usually a stray point":"")
    /* WHICH IS SEVERAL THINGS, said in the same breath as how much of it there is. Without this
       the only clue that a link carried three channels was that the numbers looked too big. */
    +(groups.length>1?" \u2014 from "+groups.length+" annotation layers; tick the ones that "
      +"belong below, and the 3D window shows what will be added":""));
  /* NOTHING TICKED HAS DEPTH. This was a flat refusal of the whole link until 2026-09-19; with
     one row per layer it only has to be true of everything at once, and a single flat layer beside
     three good ones is a row that says "one section" rather than a rejection of all four. */
  if(!groups.some(function(g){return g.on;})){
    tracingSay(groups.length>1
      ?"None of those layers has contours on more than one section. A flat outline has no surface "
       +"to close \u2014 outline it on at least two."
      :"Only one section has a contour on it. A flat outline has no surface to close \u2014 "
       +"outline the cell on at least two sections.",true);
    return;
  }
  document.getElementById("tracingFound").style.display="";
  tracingThinWire(); tracingThinShow();
  /* AFTER the block is shown, never before: a canvas measured inside display:none comes back zero
     by zero, and the renderer has no reason to know it was asked too early. This also draws the
     layer list, applies the default selection and renders the naming rows — one entry point, so
     ticking a box later takes exactly the same path as reading the link did. */
  tracingApplySelection();
}

/* What the dropdown means, in one place: the value that travels with the tracing and the label
   a person reads. "__cell" and "__nucleus" are this card's own, everything else is the ontology's
   own value, and "__other" is the only one that takes its name from a text box. */
/* Split out from tracingWhat() (2026-09-17) so the single box and each row of the per-structure
   list read a dropdown value the SAME way. Two copies of this mapping is how a lysosome traced in
   one place stops being the same thing as a lysosome traced in the other. */
/* The vessel name box, which only a vascular kind asks for. "" when empty or absent. */
function tracingVesselName(){
  var el = document.getElementById("tracingVessel");
  return el ? String(el.value || "").trim() : "";
}
function tracingWhatOf(v,typed){
  if(v==="__cell")return {kind:"cell",name:"Whole cell"};
  if(v==="__nucleus")return {kind:"nucleus",name:"Nucleus"};
  if(v==="__other")return {kind:"other",name:String(typed||"").trim()};
  /* ── A VESSEL IS NAMED, NOT NUMBERED INTO A CELL ────────  2026-10-08
     The name he types is what joins segments traced on different days into one vessel; with none
     typed it is just its kind, and the numbering tells the segments apart either way. */
  var ves = (window.UJ && UJ.tracing && UJ.tracing.vesselOf) ? UJ.tracing.vesselOf(v) : null;
  if (ves) return { kind: ves.kind, name: String(typed || "").trim() || ves.label };
  /* The label from whichever vocabulary this page carries -- see tracingWhat()'s own note. */
  const k=(typeof ORGANELLE_KIND_BY_VALUE!=="undefined")?ORGANELLE_KIND_BY_VALUE[v]:null;
  return {kind:v,name:(k&&k.label)||UJ.organelles.labelOf(v)};
}

/* ── THE VESSEL BOX ────────────────────────────────────  2026-10-08
   Shown only for a vascular kind, and offering the names already in the dataset so reusing one is
   a click rather than a retyping — a vessel joins its segments BY THAT STRING, and "Capillary A"
   and "capillary a" would be two vessels. The datalist is built from the index the card already
   holds; nothing is fetched for it. See src/a_vessel_is_not_part_of_a_cell.py. */
function tracingVesselNames(kind){
  var want = String(kind || "").toLowerCase(), seen = {}, out = [];
  var take = function(t){
    if (!t) return;
    var k = String(t.instanceOf || t.kind || "").toLowerCase();
    if (want && k !== want) return;
    if (!(window.UJ && UJ.tracing && UJ.tracing.isVessel && UJ.tracing.isVessel(k))) return;
    var nm = tracingSeriesLabel(t.name || "");
    if (nm && !seen[nm]){ seen[nm] = 1; out.push(nm); }
  };
  (TRACING_SHARED || []).forEach(take);
  (TRACINGS_KEPT || []).forEach(function(t){ take({ kind: t.kind, name: t.name }); });
  out.sort(function(a, b){ return a.localeCompare(b, undefined, { numeric: true }); });
  return out;
}
function tracingVesselSync(){
  var what = document.getElementById("tracingWhat");
  var row = document.getElementById("tracingVesselRow");
  var box = document.getElementById("tracingVessel");
  var list = document.getElementById("tracingVesselNames");
  if (!what || !row) return;
  var ves = (window.UJ && UJ.tracing && UJ.tracing.vesselOf)
          ? UJ.tracing.vesselOf(what.value) : null;
  row.style.display = ves ? "" : "none";
  if (!ves) return;
  if (box) box.placeholder = ves.label + " \u2014 name it to join its segments (optional)";
  if (list) list.innerHTML = tracingVesselNames(ves.kind).map(function(n){
    return '<option value="' + escHtml(n) + '"></option>'; }).join("");
  /* Its own colour, unless the person has already chosen one for this structure. */
  var col = document.getElementById("tracingColor");
  if (col && !col.dataset.chosen) col.value = ves.color;
}
function tracingWhat(){
  const sel=document.getElementById("tracingWhat");
  const v=sel?sel.value:"__other";
  if(v==="__cell")return {kind:"cell",name:"Whole cell"};
  if(v==="__nucleus")return {kind:"nucleus",name:"Nucleus"};
  if(v==="__other"){
    const typed=(document.getElementById("tracingName").value||"").trim();
    return {kind:"other",name:typed};
  }
  {
    const ves=(window.UJ&&UJ.tracing&&UJ.tracing.vesselOf)?UJ.tracing.vesselOf(v):null;
    if(ves)return {kind:ves.kind,name:tracingVesselName()||ves.label};
  }
  /* The label from whichever vocabulary this page carries. µJump defines its own
     ORGANELLE_KIND_BY_VALUE in core/ontology.js and leaves UJ.organelleData unset, so
     UJ.organelles.labelOf() would hand back the raw value -- "nucleoplasmic_reticulum_2" where the
     dropdown says "Nucleoplasmic reticulum type II". Asked of the page first, the module second,
     so this works on a tool that has either. */
  const k=(typeof ORGANELLE_KIND_BY_VALUE!=="undefined")?ORGANELLE_KIND_BY_VALUE[v]:null;
  return {kind:v,name:(k&&k.label)||UJ.organelles.labelOf(v)};
}

/* ── WHAT IS ON THE PAD, AS TRACINGS ────────────────────────────────────────────  2026-09-17
   Søren: *"I want the option to draw more than one organelle of the same type... when publishing
   they should have different numbers."*

   One tracing per structure drawn, not one per pad. They share everything that is about the CELL --
   the type, the nucleus and root ids, the ontology kind -- and differ in the three things that make
   them separate objects: their contours, their colour, and their number.

   THE NUMBER IS DECIDED FROM THE DATASET, not from this pad. Tracing two more mitochondria into a
   cell that already has three makes 4 and 5, so tracingNextIndex() reads the index -- the cheap
   route, one sheet scan and no files -- and counts from there. With no index in hand (not deployed,
   offline, never browsed) it starts at 1 and says so rather than refusing: a number that turns out
   to collide is a label to fix, and refusing to record the tracing loses the work.

   THE ID IS NOT THE NUMBER. A structureId ends in the PAD's own index, which never changes while
   the pad is open and survives a draft; the published number can move if somebody else adds one
   first. Tying the identity to a label that can shift would turn a re-add into a rival rather than
   a new version, which is the one failure this feature has been careful about all day. */
/* The label a name belongs to, with any number taken off the end: "Mitochondrion 3" and
   "Mitochondrion" are the same series, and the fourth one is 4. */
function tracingSeriesLabel(name){
  return String(name || "").replace(/\s+\d+$/, "").trim().toLowerCase();
}
/* Numbers of tracings opened for editing this session, by structureId. Filled by
   tracingOpenShared, which has the tracing in its hand; read by tracingCurrentAll below. */
var TRACING_EDIT_INDEX = {};
/* ── AND WHETHER IT IS IN THE DATASET AT ALL ──────────────────────────────────  2026-09-27
   Søren: "Lysosome 1 of my tracing is renamed to lysosome 5 and is now version 3 even though I
   have not touched it, I have only opened it in the pad and traced other organelles."

   A structure saved while it was the only one of its kind carries NO instance_index — `several` is
   false, so the name is bare and no number is submitted. TRACING_EDIT_INDEX then holds 0 for it,
   the TRACING_SHARED scan wants `> 0`, and the numbering read 0 as "new" and handed it the next
   free number. Zero was doing two jobs. This map does the other one.

   TRACING_EDIT_SIG is the second half: the fingerprint of what the DATASET holds, so an untouched
   re-add of something opened from there can be refused the way an untouched re-add of something
   kept here already is. tracingKeep carried shared_sig from TRACINGS_KEPT, and a tracing opened
   from the dataset is not in TRACINGS_KEPT — so nothing had anything to compare.
   See src/opening_an_organelle_is_not_changing_it.py. */
var TRACING_EDIT_KNOWN = {}, TRACING_EDIT_SIG = {};
/* In the dataset, whatever number it carries — including none. */
function tracingIsPublished(structureId){
  var id = String(structureId || "");
  if (!id) return false;
  if (TRACING_EDIT_KNOWN[id]) return true;
  var found = false;
  (TRACING_SHARED || []).forEach(function(t){
    if (t && String(t.structureId || "") === id) found = true;
  });
  return found;
}
/* What the dataset's copy of a structure would sign as, so an unchanged re-add matches it. Built
   through the same toSubmission the publish path uses, with the same normalisers — tracingScoped
   for the nucleus id, and the rings rounded the way the pad rounds them when it opens one. */
function tracingSigOfShared(st){
  try {
    if (!st || !st.rings || !st.rings.length) return "";
    var rings = st.rings.map(function(r){
      return { z: Math.round(r.z), ringIndex: r.ringIndex,
               points: (r.points || []).map(function(p){
                 return [Math.round(p[0]), Math.round(p[1])]; }) };
    });
    var sub = UJ.tracing.toSubmission(rings, {
      structureId: st.structureId, name: st.name, kind: st.kind || "",
      cellType: st.cellType, color: st.color,
      nucleusId: tracingScoped(st.nucleusId || ""), rootId: st.rootId || "",
      cellCoord: st.cellCoord || "",
      instanceIndex: st.instanceIndex, instanceOf: st.instanceOf });
    return tracingShareSig(sub);
  } catch (_e){ return ""; }
}
/* One place both openers record what they have just opened, so they cannot do it differently. */
function tracingNoteOpened(st, sid){
  var id = String((st && st.structureId) || sid || "");
  if (!id) return;
  TRACING_EDIT_KNOWN[id] = 1;
  TRACING_EDIT_INDEX[id] = Math.round(Number(st && st.instanceIndex) || 0);
  var sig = tracingSigOfShared(st);
  if (sig) TRACING_EDIT_SIG[id] = sig;
}
/* ── THE PAD'S OWN BASE, WHICH IS NEVER SOMEBODY ELSE'S ID ─────────────────────  2026-09-19
   Søren's Drive folder had `lysosome_…__i1__i2.json`: the id of a new organelle built by adding a
   suffix to the id of a DIFFERENT tracing that happened to be open for editing. The compound name
   is the harmless half. The other half never fired only by luck — editing `X` and drawing a second
   organelle files it as `X__i1`, which is not a new structure but the one already published under
   that id, so a new organelle would have become the next version of an existing one.

   The suffix is only a way to mint distinct ids; nothing reads the relationship. So it hangs off a
   base the pad owns. Minted once per pad session and kept, because structure two must get the SAME
   id on every press or each press files another tracing. */
var TRACING_BASE_ID = "";
/* THE NUMBER A STRUCTURE IS ALREADY PUBLISHED UNDER, or 0 for one that is new. The stash first
   because it cannot be stale and does not depend on the index having loaded; the shared index
   second because it survives a reload, which the stash does not -- a draft of an edit resumed
   tomorrow has no memory of what it is a version of, and the index does. */
function tracingPublishedIndex(structureId){
  var id = String(structureId || "");
  if (!id) return 0;
  if (TRACING_EDIT_INDEX[id] > 0) return TRACING_EDIT_INDEX[id];
  var found = 0;
  (TRACING_SHARED || []).forEach(function(t){
    if (t && String(t.structureId || "") === id && Number(t.instanceIndex) > 0)
      found = Math.round(Number(t.instanceIndex));
  });
  return found;
}
/* ── WHICH KINDS CARRY A NUMBER ───────────────────────────────────────────────  2026-09-27
   A cell has one whole cell and one nucleus, so a number on those is noise. Under `other` the user
   typed the name and it is the identifier they chose. Every ontology organelle kind can occur many
   times on one cell, and the number is how they are told apart — so it is always given, from the
   first one. See src/a_cells_organelles_of_a_kind_are_numbered.py. */
/* ── WHAT MAKES A SERIES ───────────────────────────────  2026-10-08
   Two questions the numbering asks, each answered once rather than in both allocators.

   IS THE NAME PART OF IT? For a kind, no: two lysosomes on a cell are Lysosome 1 and 2 whatever
   else is around. For "other" the user typed the name, so the name IS the kind. For a vessel the
   name is the vessel — "Capillary A" and "Capillary B" are two capillaries and number apart.

   IS THE CELL PART OF IT? For everything a cell contains, yes. For a vessel, no: it has no cell,
   so its segments number within the vessel across every cell and every session, which is what
   makes "Capillary A 1" and "Capillary A 2" one vessel traced twice. */
function tracingSeriesIsNamed(kind){
  var k = String(kind || "");
  if (k === "other") return true;
  try { return !!(window.UJ && UJ.tracing && UJ.tracing.isVessel && UJ.tracing.isVessel(k)); }
  catch (_e){ return false; }
}
function tracingSeriesIgnoresCell(kind){
  try { return !!(window.UJ && UJ.tracing && UJ.tracing.isVessel
                  && UJ.tracing.isVessel(String(kind || ""))); }
  catch (_e){ return false; }
}
function tracingKindNumbered(kind){
  var k = String(kind || "");
  return !!k && k !== "cell" && k !== "nucleus" && k !== "other";
}
/* ── THE ONE ALLOCATOR ────────────────────────────────────────────────────────  2026-09-27
   This cell's structures of this kind that carry NO number, oldest first, each paired with the
   number it is owed — the lowest that no numbered sibling already has.

   Asked by BOTH consumers: the card, for a bare structure that happens to be open on the pad, and
   tracingNumberBare, for the ones that are not. Two allocators would hand the same number to two
   structures, which is the mistake the last four days were made of. */
function tracingBareOf(kind, label, nuc, root, at){
  var wantK = String(kind || ""), wantL = tracingSeriesLabel(label);
  if (!tracingKindNumbered(wantK)) return [];
  var here = tracingCellOf({ nucleusId: nuc, rootId: root, cellCoord: at });
  var bare = [], taken = {};
  (TRACING_SHARED || []).forEach(function(t){
    if (!t) return;
    var k = String(t.instanceOf || t.kind || "");
    var same = (k === wantK) && (!tracingSeriesIsNamed(wantK)
                                 || tracingSeriesLabel(t.name) === wantL);
    var sameCell = tracingSeriesIgnoresCell(wantK)
                 || tracingSameCell(tracingCellOf(t), here);
    if (!same || !sameCell) return;
    var n = Math.round(Number(t.instanceIndex) || 0);
    if (n > 0) taken[n] = 1; else bare.push(t);
  });
  /* Oldest first, so 1 is the one that was drawn first and the numbering is stable. */
  bare.sort(function(a, b){
    return String(a.timestamp || "").localeCompare(String(b.timestamp || ""));
  });
  var out = [], n = 1;
  bare.forEach(function(row){
    while (taken[n]) n++;
    out.push({ row: row, index: n }); taken[n] = 1;
  });
  return out;
}
/* The number a bare published structure is owed, or 0 if it is not one. */
function tracingBareNumberFor(id, kind, label, nuc, root, at){
  var list = tracingBareOf(kind, label, nuc, root, at), want = String(id || "");
  for (var i = 0; i < list.length; i++)
    if (String(list[i].row.structureId || "") === want) return list[i].index;
  return 0;
}
/* `skip` is the ids on the pad. A structure is not its own sibling: a re-add is in TRACINGS_KEPT
   already, so without this it counted itself and a lone hand-named structure came back "second
   tracing 2". Found by tracingpanelcheck.js; see src/numbering_does_not_count_itself.py. */
/* ── NUMBERS FREED BY A DELETION ARE GIVEN OUT AGAIN ──────────────────────────────────  2026-11-05
   Søren, passing on a tracer's note: "if you have lysosomes (e.g., 1-7) then delete them from the dataset
   and add more instead, the numbering doesn't restart from 1 which might be confusing." The next new
   structure took one past the HIGHEST number on the cell, so after deleting Lysosomes 1-7 the new ones
   were 10, 11, 12... Now each new structure takes the LOWEST number no structure on the cell is using,
   so they fill 1-7 first. Two cases keep the old rule (one past the highest, or the count): a cell
   whose siblings include unnumbered ones (their order is unknown), and a kind a cell has only one of.
   tracingNextIndex leaves what it saw in TRACING_LAST_USED; tracingFreeIndices reads it. Survivors
   keep their numbers -- renaming published structures is not done from here. */
var TRACING_LAST_USED = null;
function tracingFreeIndices(kind, nextOld, n){
  var u = TRACING_LAST_USED, out = [];
  if (!u || u.bare || !tracingKindNumbered(kind)){ for (var i = 0; i < n; i++) out.push(nextOld + i); return out; }
  for (var k = 1; out.length < n; k++) if (!u.used[k]) out.push(k);
  return out;
}
function tracingNextIndex(kind, label, nuc, root, skip, at){
  var wantK = String(kind || ""), wantL = tracingSeriesLabel(label);
  var here = tracingCellOf({ nucleusId: nuc, rootId: root, cellCoord: at });
  var top = 0, have = 0, seen = {}, used = {}, bare = 0;
  (skip || []).forEach(function(id){ if (id) seen[String(id)] = 1; });
  (TRACING_SHARED || []).forEach(function(t){
    if (!t) return;
    var k = String(t.instanceOf || t.kind || "");
    /* THE KIND IS THE SERIES, except for the one kind that is not a kind. "Something else" files
       everything under "other", so two unrelated hand-named structures on one cell would number
       each other if the kind alone decided it -- a hand-named "Dense body" would come back as
       "Myelin figure 2". Under `other`, the NAME is the series. */
    var same = (k === wantK) && (!tracingSeriesIsNamed(wantK)
                                 || tracingSeriesLabel(t.name) === wantL);
    var sameCell = tracingSeriesIgnoresCell(wantK)
                 || tracingSameCell(tracingCellOf(t), here);
    if (same && sameCell){
      if (seen[String(t.structureId || "")]) return;      // on the pad: counted by the caller
      have++;
      seen[String(t.structureId || "")] = 1;
      if (Number(t.instanceIndex) > top) top = Number(t.instanceIndex);
      if (Number(t.instanceIndex) > 0) used[Number(t.instanceIndex)] = 1; else bare++;
    }
  });
  /* ── HOW MANY IT HAS, NOT THE HIGHEST IT CARRIES ──────────────────────────────  2026-09-27
     This returned top+1, and a structure saved on its own submits no instanceIndex at all — so a
     cell with seven unnumbered lysosomes answered 1, and the eighth was named "Lysosome" like the
     rest. Measured on Hesham's cell. Both terms are kept: a cell with one numbered 5 and nothing
     else must still answer 6. */
  /* ── AND WHAT THIS BROWSER HAS KEPT BUT NOT YET SHARED ──────────────  2026-09-27
     Found by idcollisioncheck.js, whose fixture has an empty published index on purpose: three
     lysosomes saved in three pad sessions all came back "Lysosome 1", because nothing had reached
     the dataset for the count to find. That is not only a fixture — this card works signed out by
     design and the published index can be a minute stale, so the same thing happens offline.
     Counted by id, so a structure in both lists counts once. */
  (TRACINGS_KEPT || []).forEach(function(t){
    if (!t || !t.id || seen[String(t.id)]) return;        // already counted, or on the pad
    var k = String(t.instance_of || t.kind || "");
    var same = (k === wantK) && (!tracingSeriesIsNamed(wantK)
                                 || tracingSeriesLabel(t.name) === wantL);
    var sameCell = tracingSeriesIgnoresCell(wantK)
                 || tracingSameCell(tracingCellOf(t), here);
    if (!same || !sameCell) return;
    have++;
    if (Number(t.instance_index) > top) top = Number(t.instance_index);
    if (Number(t.instance_index) > 0) used[Number(t.instance_index)] = 1; else bare++;
  });
  TRACING_LAST_USED = { used: used, bare: bare };
  /* THE COUNT IS ONLY MEANINGFUL FOR A KIND A CELL HAS MANY OF (2026-09-27). A cell has one
     nucleus, so counting nuclei and answering 2 made a lone nucleus "Nucleus 2" — and under
     `other` the same count inflated a hand-named singleton. Those keep the old answer: one more
     than the highest number actually carried. Found by tracingpanelcheck.js. */
  return (tracingKindNumbered(wantK) ? Math.max(top, have) : top) + 1;
}

/* ── A ROW MAY NOT DISAGREE WITH ITSELF ABOUT WHICH CELL IT IS ──────  2026-10-06
   Søren, four structures filed under a cell 125 µm from where they were drawn: *"now it mixed
   two different tracings completely."*

   THE COORDINATE WAS RIGHT. 427087, 220193, 1940 is where those contours are. The nucleus id was
   394673650, whose own centre is 402334, 232283, 479. So "are the contours near the cell
   coordinate?" would have passed all four; what is wrong is that the row names two different places
   at once.

   LOCATION FIRST, NUCLEUS SECOND, ROOT NEVER. Søren: *"we can't always trust the root ID...
   many different cells share the same root ID... more important is the cell location, which is put
   as close to the nucleus center as possible."* A cell coordinate is PUT at the nucleus centre, so
   25 µm is generous slack for one typed by hand and nowhere near a hundred.

   IT RETURNS NOTHING WHEN THE PAGE CANNOT ANSWER -- ωJump has no nucleus table, and a cell
   nobody has named has no centre to be far from. A guard that guesses is worse than one that is
   quiet, and this one has to be right every time or it will be switched off. */
var TRACING_CELL_FAR_UM = 25;
function tracingCellDisagrees(){
  try {
    var nid = (document.getElementById("tracingNucId") || {}).value;
    nid = String(nid || "").trim();
    var at = tracingCellAtVal();
    if (!nid || !at) return null;
    if (typeof window.tracingNucCentroid !== "function") return null;
    var nc = window.tracingNucCentroid(nid);
    if (!nc || !isFinite(nc.xVox)) return null;
    var c = at.split(",").map(Number);
    if (c.length !== 3 || !c.every(isFinite)) return null;
    var res = (UJ.cfg && UJ.cfg.res) || [4, 4, 40];
    var dx = (c[0] - nc.xVox) * res[0], dy = (c[1] - nc.yVox) * res[1],
        dz = (c[2] - nc.zVox) * res[2];
    var um = Math.sqrt(dx * dx + dy * dy + dz * dz) / 1000;
    if (!(um > TRACING_CELL_FAR_UM)) return null;
    /* WHICH CELL IT REALLY IS, when the page can say. The same reader the coordinate box is filled
       from, so the answer offered here is the answer that box would have given. */
    var near = null;
    try { near = tracingNearestCell(c); } catch (_e){ near = null; }
    return { um: um, nid: nid, at: at,
             nearId: (near && near.nucleusId) ? String(near.nucleusId) : "",
             nearUm: near ? (near.distNm / 1000) : 0 };
  } catch (_e){ return null; }
}
/* Beside the coordinate box, which is the thing it is about, and never in the way. */
function tracingCellNoteShow(){
  var el = document.getElementById("tracingAtSay");
  if (!el) return;
  var d = null;
  try { d = tracingCellDisagrees(); } catch (_e){ d = null; }
  if (!d) return;
  el.textContent = "Nucleus " + d.nid + " is " + d.um.toFixed(1) + " \u00b5m from this coordinate"
    + (d.nearId ? " (the nucleus there is " + d.nearId + ")" : "")
    + " \u2014 the coordinate is what files this tracing, so this is only worth a look if you "
    + "expected the segmentation to be right here.";
}
function tracingCellDisagreeSay(d){
  return "These contours are filed at " + tracingCoordShow(d.at) + ", and nucleus " + d.nid
    + " is " + d.um.toFixed(1) + " \u00b5m from there \u2014 they are two different cells, so "
    + "nothing has been added."
    + (d.nearId
        ? " The cell at that coordinate is nucleus " + d.nearId + ", "
          + d.nearUm.toFixed(1) + " \u00b5m away. Put that in the nucleus box, or clear the box and "
          + "the coordinate and read them again."
        : " Clear the nucleus and cell-centre boxes and read them again from the coordinate.");
}
function tracingCurrentAll(){
  /* ── WHAT IS ON THE PAD, NOT WHAT WAS ON IT WHEN IT OPENED ─────────────  2026-10-05
     Søren: *"as soon as I added it to the dataset, the whole cell mesh disappeared."* It never
     left the browser. TRACING_PENDING is written by a pasted link, a resumed draft, either "Open in
     the pad" and "Use these contours" — and by nothing that draws. padRings() refreshes the
     preview, the volume, the strip, the 3D view and the draft, and left this alone, so a tracing
     opened for editing and drawn on submitted the contours it was opened with, under the id it was
     opened with. Nothing refused it, because the 4 October geometry guard compares a submission
     against OTHER structures and this one matched only itself.

     THE PAD IS THE TRUTH WHEN THERE IS A PAD. This file already says so where the link reader
     declines to clear the per-structure colours and types — "those numbers are the PAD'S". A
     tracing read from a link carries `groups`, which a pad never does, and keeps its own rings. An
     empty TRACING_PENDING still meets the gate below, because that gate is about having decided,
     not about where the contours are. */
  if (PAD && (PAD.rings || []).length && TRACING_PENDING && !TRACING_PENDING.groups){
    try { TRACING_PENDING.rings = UJ.tracepad.toRings(PAD); } catch (_e0){}
  }
  /* ── AND TWO STRUCTURES ARE TWO KINDS ──────────────────────────  2026-10-05
     With the tick off, tracingKindFor() answers for every structure out of the one box, so a pad
     holding a nucleus and a whole cell filed both as whatever it said. tracingEachAuto() turns the
     rows on the moment a second structure appears, so in ordinary use this never fires; it is here
     because the thing it prevents costs an evening. */
  if (tracingEachAuto(true)) return [];
  /* IT SAYS SO NOW, 2026-09-19. Returning [] in silence is what made "Add it to the dataset" and
     "Look at it in Neuroglancer" both do nothing at all on a card that was still showing three
     volumes. The other empty case below -- something with no type yet -- has always explained
     itself; this one never did. */
  if(!TRACING_PENDING||!(TRACING_PENDING.rings||[]).length){
    tracingSay("There are no contours in hand. Draw some on the pad and press \u201cUse these "
      +"contours\u201d, or paste a Neuroglancer link above and read it.",true);
    return [];
  }
  const rings=TRACING_PENDING.rings||[];
  /* The structures on the pad, in the order they were started. A tracing read from a pasted link
     has no instances at all and comes back as one, which is the ordinary case. */
  const groups=[];
  rings.forEach(function(r){
    const k=r.inst||0;
    let g=groups.filter(function(x){return x.inst===k;})[0];
    if(!g){g={inst:k,rings:[]};groups.push(g);}
    g.rings.push({z:r.z,points:r.points});
  });
  groups.sort(function(x,y){return x.inst-y.inst;});
  if(!groups.length)return [];

  /* WHAT EACH ONE IS. Its own type when they are named separately, the shared box otherwise --
     see tracingKindFor(). The box is stored back first, because with the option on the box holds
     the SELECTED structure's type and nothing has told it to save yet. */
  if(PAD)tracingStoreKindOf(PAD.inst);
  groups.forEach(function(g){ g.w=tracingKindFor(g.inst); });
  const unnamed=groups.filter(function(g){return !g.w.name;});
  if(unnamed.length){
    tracingSay(unnamed.length===groups.length
      ?"Type what it is, or pick it from the list — the name becomes the object's name in "
       +"Blender."
      :"Number "+(unnamed[0].inst+1)+" has no type yet. Click it in the Drawing strip and say what "
       +"it is — with separate names on, each one needs its own.",true);
    document.getElementById("tracingName").focus();
    return [];
  }

  const nid=(document.getElementById("tracingNucId").value||"").trim();
  const rid=(document.getElementById("tracingRootId").value||"").trim();
  const type=document.getElementById("tracingType").value||"traced";
  /* ── BEFORE ANYTHING IS BUILT ─────────────────────────────  2026-10-06
     Here rather than at the button, because the Neuroglancer link goes through this function too and
     a link naming the wrong cell is a quieter version of the same mistake. */
  /* ── AND IT DOES NOT REFUSE ───────────────────────────  2026-10-06
     This refused a submission whose nucleus id and coordinate named different places, for about an
     hour. For a vascular cell — where Søren is tracing precisely BECAUSE the segmentation's
     ids are wrong — that is always true, so it would have refused every tracing he is doing.
     "A guard that refuses correct work is a guard somebody switches off", written on 4 October and
     walked into on the 6th.

     The coordinate decides the cell now, so a stale id is noise rather than a hazard: it is said
     once, beside the box it is about, and nothing is blocked. */
  try { tracingCellNoteShow(); } catch (_eCell){}

  /* A SERIES IS A KIND, NOT A PAD. Two mitochondria and a lysosome are Mitochondrion 1,
     Mitochondrion 2 and Lysosome 1 -- so the numbering is per series, each starting from what the
     cell already carries of THAT kind. */
  const seriesKey=function(w){
    return String(w.kind||"")+"|"+((w.kind==="other")?tracingSeriesLabel(w.name):"");
  };
  /* THE ID IS SETTLED FIRST, because it is what decides whether a structure is new. It used to
     be assigned after the numbering, which was harmless only while the numbering did not care. */
  if(!TRACING_PENDING.id){
    const label=groups[0].w.name, kindNow=String(groups[0].w.kind||"");
    /* ── AND THE SAME CELL ────────────────────────────────────────────────────────  2026-09-23
       Søren: "one of the arachnoid barrier cells is missing". It was overwritten. This filter
       matched on the NAME alone, and "Whole cell" is the default name of every cell anybody traces
       -- so his second arachnoid barrier cell (nucleus 286159) found the first (nucleus 286849) in
       the kept list, took its id, and filed 30,948 vertices of somebody's tracing as the previous
       version of a different cell.

       The intent is right and stays: re-reading a cell you have already added must file a version
       rather than a twin. The key was too weak. A structure is its name AND THE CELL IT IS PART OF,
       compared the same three ways tracingNextIndex compares cells above -- nucleus, root, or the
       coordinate -- any one positive match being enough, because a root id moves when the
       segmentation is proofread and a nucleus id does not.

       WITH NOTHING TO COMPARE the answer is no. A twin is two rows to merge; an overwrite is an
       afternoon of tracing behind a "v2" label. Minting an id deletes nothing, so the doubtful case
       takes the recoverable mistake. See src/a_second_cell_does_not_take_the_first_ones_id.py. */
    const bareId=function(v){ var s=String(v||""); var i=s.indexOf(":"); return i<0?s:s.slice(i+1); };
    const cellOf=function(x){
      return {nuc:bareId(x&&(x.nucleus_id||x.nucleusId)),
              root:bareId(x&&(x.root_id||x.rootId)),
              at:String((x&&(x.cell_coord||x.cellCoord))||"")};
    };
    const here=cellOf({nucleus_id:nid,root_id:rid,cell_coord:tracingCellAtVal()});
    const sameCell=function(x){
      const c=cellOf(x);
      /* ── A DISAGREEMENT COUNTS, NOT ONLY AN AGREEMENT ──────────────  2026-10-02
         Søren, on ηJump: "I traced a nucleus and then I traced another nucleus right after... they
         had exactly the same structureID... everything else was different for them except color
         and rootID (it is a large weird root ID)."

         This read "any ONE positive match is enough", so his two nuclei -- different nucleus ids,
         one shared H01 root id -- matched on the root, and the nucleus ids that disagreed were
         never consulted. H01's segmentation merges; a root id there can cover many cells, which
         is what a large weird root id IS. More than one cell sharing a root id was never the
         problem: a test that could only look for agreement was.

         A NUCLEUS ID SETTLES IT BOTH WAYS when both have one. It is the cell's own name, and the
         2026-09-23 note already says why it is the one to trust: a root id moves when the
         segmentation is proofread and a nucleus id does not. So a proofread cell still keeps its
         id (its nucleus agrees), and two nuclei inside one merged segment are two cells.

         The root and the coordinate keep their old meaning for everything else, because a cell
         traced from a point inside a process has a root id and nothing else, and that is the case
         the root test was added for. The root id is not wrong here; it is WEAKER. */
      /* THROUGH THE ONE DEFINITION, since 2026-10-06. This was a fourth copy of it, and on the
         6th it was the only one of the four that had been corrected — which is exactly how a rule
         gets fixed in one place and stays broken everywhere else. */
      return tracingSameCell(c, here);
    };
    /* ── AND ONLY FOR SOMETHING A CELL HAS ONE OF ──────────────────────────────────  2026-09-27
       Hesham: "if I'm logging multiple lysosomes I still have to change the color of the annotation
       between each lysosome — if I don't, the new tracing will replace the old one."

       Name AND cell identifies a WHOLE CELL, because a cell has exactly one. It identifies nothing
       about a lysosome: a cell has as many as somebody draws, every one of them is named bare
       "Lysosome" (the number is only added when there is more than one of the kind on the pad), and
       they are all on the same cell. So the second lysosome found the first and filed itself as its
       next version. Measured: three lysosomes in three pad sessions came back as ONE id.

       Editing one on purpose is a different route and is unaffected — "Open it in the pad" sets
       PAD_EDIT_ID / PAD_EDIT_IDS, and editOf() is asked before any of this. What is given up is
       that pasting the same link twice for one organelle now makes two of them rather than two
       versions: two rows to merge, against an afternoon of tracing behind a "v2" label. The same
       trade src/a_second_cell_does_not_take_the_first_ones_id.py made, decided the same way.
       See src/a_cell_has_one_whole_cell_and_twenty_lysosomes.py. */
    /* "other" is in, and it is not an exception: under `other` the user TYPED the name, which is
       the one case where a name is a chosen identifier rather than a kind — tracingSeriesLabel
       already treats it that way for the numbering, for the same reason. Two tracings both called
       "Astrocyte at the glia limitans" on one cell are one structure, traced twice. Two called
       "Lysosome" are two lysosomes. (Found by tracingpanelcheck.js, which went red on five
       assertions when this rule first read cell-or-nucleus alone.) */
    const oneEach=(kindNow==="cell"||kindNow==="nucleus"||kindNow==="other");
    /* BY SERIES, NOT BY THE EXACT NAME (2026-09-27). This compared x.name === label, where label
       is the BARE name from the form — so once names carry numbers, "second tracing" no longer
       matched the kept "second tracing 2", a re-add minted a fresh id, and the kept list grew a
       twin. That is the failure src/a_second_cell_does_not_take_the_first_ones_id.py exists to
       prevent, arriving from the other direction. tracingSeriesLabel is the comparison
       tracingNextIndex and tracingBareOf already use for a series; the cell test below is what
       separates two cells. See src/numbering_does_not_count_itself.py. */
    const wantSeries=tracingSeriesLabel(label);
    const prior=oneEach?(TRACINGS_KEPT||[]).filter(function(x){
      return x&&x.id&&tracingSeriesLabel(x.name)===wantSeries&&sameCell(x);
    })[0]:null;
    TRACING_PENDING.id=(prior&&prior.id)||UJ.tracing.structureId(label);
  }
  /* WHERE THE OTHER STRUCTURES HANG FROM.  2026-09-19
     With nothing opened for editing, the pad's own id — so three structures drawn together are
     still X, X__i1, X__i2. With a tracing opened, TRACING_PENDING.id names somebody's EXISTING
     structure: `X__i1 + "__i2"` is the compound id Søren found in Drive, and `X + "__i1"` is worse,
     because that is a real and different lysosome. A fresh base, minted once and kept, is the only
     thing here that cannot already belong to something else. */
  /* ALWAYS MINTED, 2026-09-27. It was TRACING_PENDING.id whenever nothing was open for editing
     — so on a whole cell being re-read, whose pending id is that cell's EXISTING id, a second
     structure drawn beside it became `<that cell's id>__i1`: the compound-id hazard this block's
     own note from 2026-09-19 describes, still live for that one case. The base is only ever used
     for inst >= 1, and editOf() has already had its say about those, so a fresh one can never take
     something else's identity. A draft carries it (baseId), so resuming one keeps every id it had. */
  if(!TRACING_BASE_ID)
    TRACING_BASE_ID = UJ.tracing.structureId(groups[0].w.name || "tracing");
  /* A WHOLE CELL OPENED ON THE PAD, 2026-09-21: each number knows the shared tracing it came from
     (PAD_EDIT_IDS, tracingOpenCellShared), and is a version of that one. */
  const editOf=function(g){ return (typeof PAD_EDIT_IDS!=="undefined"&&PAD_EDIT_IDS[String(g.inst)])||(typeof padMergedIdFor==="function"?padMergedIdFor(g.inst):"")||""; };
  /* One expression for what a structure is called, used by the numbering below AND by the
     submission at the end. They were two copies of it, which is how they could have disagreed. */
  const idOf=function(g){ return editOf(g)||(g.inst?(TRACING_BASE_ID+"__i"+g.inst):TRACING_PENDING.id); };

  /* ── A VERSION KEEPS ITS NUMBER ─────────────────────────────────────────────────  2026-09-19
     Søren: *"because I have edited one of the lysosomes twice, it is now called Lysosome 5... I
     would like that editing it does not increase its number."* Every structure used to be handed
     "one more than the highest this cell carries", including one that IS that highest. Three
     lysosomes came out numbered 1, 3 and 5.

     Only genuinely new structures draw from the fresh numbers now, so a new organelle traced beside
     an edited one still gets the next free one rather than inheriting anything. */
  /* ── AND "PUBLISHED" IS NOT "PUBLISHED WITH A NUMBER" ──────────────────────────  2026-09-27
     This asked tracingPublishedIndex and treated 0 as "new", so a structure saved on its own —
     which carries no instance_index at all — was renumbered every time it was opened. `known`
     asks whether the dataset has it; `keep` says what number it carries, and 0 is an answer.
     See src/opening_an_organelle_is_not_changing_it.py. */
  const first={}, taken={}, count={}, keep={}, known={}, free={};
  groups.forEach(function(g){
    const k=seriesKey(g.w);
    count[k]=(count[k]||0)+1;
    const id=idOf(g);
    if(tracingIsPublished(id)){ known[g.inst]=1; keep[g.inst]=tracingPublishedIndex(id); return; }
    /* ITS OWN ID AND NOTHING ELSE'S (2026-09-27). Skipping every id on the pad was wrong the
       other way: the siblings OPENED beside a new structure are real siblings and must be counted,
       and only the structure asking must not count itself. Both halves were caught by a check —
       tracingpanelcheck for the self-count, reopenedtracingcheck for the over-skip. */
    if(first[k]===undefined){first[k]=tracingNextIndex(g.w.kind,g.w.name,nid,rid,[idOf(g)],
                                                      tracingCellAtVal());
      /* the numbers this pad's new structures of the series take, lowest free first (2026-11-05) */
      free[k]=tracingFreeIndices(g.w.kind,first[k],groups.length);}
  });

  return groups.map(function(g){
    const k=seriesKey(g.w);
    const mine=keep[g.inst]||0;
    let index, several;
    if(known[g.inst]){
      index=mine;
      /* IT WAS PUBLISHED WITHOUT A NUMBER AND IS OWED ONE (2026-09-27). Through the same allocator
         the siblings that are NOT on the pad go through, so its position in the cell's order is its
         own and no number is handed out twice. */
      if(!index&&tracingKindNumbered(g.w.kind))
        index=tracingBareNumberFor(idOf(g),g.w.kind,g.w.name,nid,rid,tracingCellAtVal());
      /* ── A MOVED ORGANELLE TAKES THE NEW CELL'S LOWEST FREE NUMBER ──────  2026-11-10
         Hesham: *"the numbering thing is still not defaulting to the lowest number, so there are
         cells where it starts from 'lysosome 10' instead of 'lysosome 1'."* Those were his moves:
         a lysosome keeps its number everywhere else, so Lysosome 21 moved to a cell with no
         lysosomes stayed Lysosome 21. Moving it is the one time it joins another cell's series, so
         it is numbered there: the lowest number no other structure of its kind on that cell has. */
      if(TRACING_MOVE_RENUMBER[String(idOf(g)||"")]&&tracingKindNumbered(g.w.kind)){
        const nx=tracingNextIndex(g.w.kind,g.w.name,nid,rid,[idOf(g)],tracingCellAtVal());
        index=tracingFreeIndices(g.w.kind,nx,1)[0]||nx;
      }
      /* IT IS NAMED THE WAY IT WAS PUBLISHED, whatever else is on the pad (2026-09-27). With a
         number it keeps that number — dropping it would rename "Lysosome 3" to "Lysosome" and make
         the same object look like a different one. With none, it is given the one it is owed
         (2026-09-27) — and only a kind a cell has many of is owed one at all.

         This read `(mine>1)||(count[k]>1)`, which renamed a published "Lysosome 1" to "Lysosome"
         when it was re-added alone — an off-by-one nobody had reached, because a lone "Lysosome 1"
         was never recognised as published to begin with. */
      several=(index>0);
    } else {
      const n=(taken[k]||0); taken[k]=n+1;
      index=(free[k]&&free[k][n])||(first[k]+n);
      /* ALWAYS, for a kind a cell can have many of (2026-09-27). It was `(count>1)||(first>1)`,
         which left a cell's FIRST lysosome bare — and a bare one submits no number, so the next one
         asked "what is the highest number here" and got 0, and stayed bare too. Søren: "if you add
         another lysosome to a cell that already has a lysosome they both get a number". */
      several=(count[k]>1)||(first[k]>1)||tracingKindNumbered(g.w.kind);
    }
    const t={name:UJ.tracing.instanceName(g.w.name,index,several),
             kind:g.w.kind,type:type,
             color:(typeof padInstColour==="function")?padInstColour(g.inst):"#3a6b5a",
             traced_by:(typeof REPORTER_NAME!=="undefined"&&REPORTER_NAME)||"",
             rings:g.rings};
    if(several){t.instance_index=index;t.instance_of=g.w.kind||"";}
    /* MEASURED ONCE, HERE, per structure -- so the number stored against each one is the number
       shown against it on the pad, and two organelles never share a volume. */
    const vol=tracingVolumeOf(t.rings);
    if(vol&&vol.ok){
      t.volume_um3=vol.volumeUm3;
      t.volume_method="cavalieri";
      t.volume_trapezoid_um3=vol.volumeTrapezoidUm3;
      t.section_gap_nm=vol.gapNm;
      t.area_um2=vol.areaUm2;
      t.areas=vol.perSection.map(function(q){return {z:q.z,areaUm2:q.areaUm2};});
    }
    /* ── A VESSEL TAKES NO CELL'S IDS ────────────────────  2026-10-08
       Søren: *"We should be able to segment them without belonging to a certain cell."* The
       card almost always has a cell on it — he traces vessels while looking at the endothelial
       cells on them — so without this line every capillary would be filed as part of whichever
       cell happened to be open, which is the opposite of what was asked for. */
    const isVes=!!(window.UJ&&UJ.tracing&&UJ.tracing.isVessel&&UJ.tracing.isVessel(g.w.kind));
    if(!isVes){
      if(nid)t.nucleus_id=nid;
      const cat=tracingCellAtVal();
      if(cat)t.cell_coord=cat;
      if(rid)t.root_id=rid;
    }
    /* The pad's own index, not the published number: see the header. The first structure keeps the
       bare id, so editing a shared tracing and adding it back is still a version of THAT tracing;
       every other one hangs off the pad's base rather than off that tracing's id (2026-09-19). */
    t.id=idOf(g);
    /* WHAT WAS MERGED INTO IT ON THE PAD (2026-11-27), carried on the tracing itself: "Add to the
       dataset" empties the pad straight after sending, so anything that asked the pad afterwards
       found nothing -- which is why Søren's merged-in tracings stayed. Deleted once this is accepted
       (padMergeCleanup); a merge that was undone (its drawing has contours again) is not carried. */
    if(typeof PAD!=="undefined"&&PAD&&PAD.merges&&PAD.merges.length){
      const gone=PAD.merges.filter(function(m){
        return m.into===g.inst&&m.sidFrom&&m.sidFrom!==t.id&&!m.done
          &&!PAD.rings.some(function(r){return (r.inst||0)===m.from;});
      }).map(function(m){return {sid:m.sidFrom,name:m.name||""};});
      if(gone.length)t.merged_away=gone;
    }
    return t;
  });
}

/* ── SOMEWHERE TO GO AND DRAW ────────────────────────────────────────────────────  2026-09-17
   Søren: "I don't see any link to a neuroglancer instance anywhere where I can go and use the
   polygon tool to trace a cell." There wasn't one, and the tool the card named does not exist in
   any viewer a link can reach -- see src/a_viewer_to_trace_in.py for what was measured.

   Same state buildState() gives the jump arrow -- his viewer, his layer ticks, this coordinate --
   plus an empty annotation layer with the line tool live. */
/* Where the viewer opens: the card's own boxes, or the cell on screen if they are empty.

   HALF-FILLED IS AN ERROR. Two of three means he is mid-type; falling back to CUR_POS there opens
   a viewer somewhere else that looks exactly like a viewer in the right place, and he finds out two
   sections into a tracing. All three, or none. */
/* cellCardFold moved to core/panel.js on 2026-09-20 — three copies had already drifted in
   their comments, and λJump and βJump were about to make it five. See the header there. */
function tracingPos(){
  const val=function(id){const el=document.getElementById(id);return el?String(el.value||"").trim():"";};
  const raw=[val("tracingX"),val("tracingY"),val("tracingZ")];
  const given=raw.filter(function(s){return s!=="";}).length;
  if(given===3){
    const p=raw.map(Number);
    if(!p.every(function(n){return isFinite(n);}))
      return {error:"That coordinate has something in it that is not a number."};
    return {pos:p.map(Math.round)};
  }
  if(given>0)return {error:"All three of x, y and z, or leave them empty to use the cell on screen."};
  if(window.CUR_POS&&window.CUR_POS.length===3)return {pos:window.CUR_POS.slice()};
  return {error:"Type a coordinate above, or search a cell first \u2014 the viewer has to open somewhere."};
}

/* ── THE BOXES FOLLOW THE CELL YOU LOOKED UP ────────────────────────────────────  2026-09-17
   Søren: *"If a cell has been looked up in the cell identity window, that cell's coordinates should
   be in the cells trace coordinate window."*

   They did, once: on load and when the card was opened, and only while the boxes were EMPTY. Which
   meant the ordinary order of work did not work. Open the card, look at a cell, look at a second
   cell -- the boxes still hold the first one, because they are no longer empty, and nothing here
   ever looked again.

   TWO CHANGES. The fill now happens whenever a cell is looked up, not only when the card is opened;
   and "empty" became "still ours" -- the boxes are refilled when they hold exactly what this
   function last put there, which is the real question (has he typed a coordinate of his own?) and
   not the one that was being asked.

   A COORDINATE HE TYPED IS NEVER OVERWRITTEN. It says so instead, with a button, because silently
   leaving stale coordinates in place is how you trace the wrong cell. */
var TRACING_POS_AUTO = "";
/* ── THE IDS FOLLOW THE CELL TOO ─────────────────────────────────────────────────  2026-09-22
   Søren, on χJump: "Segmentation still does not work in xJump" -- the pad was on one cell and the
   fragment box held another's, from an earlier lookup, so the overlay looked for the wrong cell.
   See src/the_ids_follow_the_cell.py. */
var TRACING_IDS_SOON = null;
function tracingIdsOnScreen(){
  try {
    var f = UJ.cfg && UJ.cfg.tracing && UJ.cfg.tracing.cellOnScreen;
    if (typeof f === "function") return f() || null;
  } catch (_e){ return null; }
  var hasN = typeof CUR_NUCID !== "undefined", hasR = typeof CUR_ROOT !== "undefined";
  if (!hasN && !hasR) return null;              // a page with no idea of a cell's ids
  return { nuc: hasN && CUR_NUCID ? String(CUR_NUCID) : "", root: hasR && CUR_ROOT ? String(CUR_ROOT) : "" };
}
function tracingFollowIds(){
  var ids = tracingIdsOnScreen();
  var nucEl = document.getElementById("tracingNucId"), rootEl = document.getElementById("tracingRootId");
  if (!ids || !nucEl || !rootEl) return false;
  var want = [String(ids.nuc || ""), String(ids.root || "")];
  if (nucEl.value.trim() === want[0] && rootEl.value.trim() === want[1]) return false;
  /* Contours on an open pad were drawn on the cell these boxes name. */
  var wrap = document.getElementById("tracePadWrap");
  if (typeof PAD !== "undefined" && PAD && (PAD.rings || []).length && wrap && wrap.style.display !== "none"){
    var say = document.getElementById("tracingPosSay");
    if (say) say.textContent = "The cell and fragment boxes still name the cell on the pad — it has contours on it.";
    return false;
  }
  nucEl.value = want[0]; rootEl.value = want[1];
  var at = document.getElementById("tracingCellAt");
  if (at && window.CUR_POS && window.CUR_POS.length === 3)
    at.value = window.CUR_POS.map(function(n){ return Math.round(n); }).join(", ");
  try { tracingSuggestType(); } catch (_e){}
  return true;
}
function tracingPosEls(){
  return ["tracingX","tracingY","tracingZ"].map(function(i){ return document.getElementById(i); });
}
function tracingPosNow(){
  return tracingPosEls().map(function(e){ return e ? String(e.value||"").trim() : ""; }).join(",");
}
/* ── A CELL WITH NO IDS IS FILED BY ITS PLACE ─────────────────────────────  2026-11-07
   Søren, adding whole cells to the split pial macrophages in the Img35 imagery: *"it says not filed
   against a cell in the database. How do I change that so that it is filed against the cell?"* The
   centre box followed the cell only through tracingFollowIds, which returns when the ids do not
   change -- and from one cell with no ids to the next they never do (empty to empty). So the box
   kept the last cell's centre, or nothing, and the tracing went up with no nucleus, no root and no
   coordinate. With no ids on screen the coordinate IS the cell, so it follows the cell on screen,
   under the same guard as the ids: never under contours on an open pad. */
var TRACING_AT_AUTO = "";
function tracingFollowAt(){
  var at = document.getElementById("tracingCellAt");
  if (!at || !(window.CUR_POS && window.CUR_POS.length === 3)) return false;
  var ids = tracingIdsOnScreen();
  if (ids && (ids.nuc || ids.root)) return false;
  var nucEl = document.getElementById("tracingNucId"), rootEl = document.getElementById("tracingRootId");
  if ((nucEl && nucEl.value.trim()) || (rootEl && rootEl.value.trim())) return false;
  var wrap = document.getElementById("tracePadWrap");
  if (typeof PAD !== "undefined" && PAD && (PAD.rings || []).length && wrap && wrap.style.display !== "none")
    return false;
  var want = window.CUR_POS.map(function(n){ return Math.round(n); }).join(", ");
  if (at.value.trim() === want) return false;
  at.value = want; TRACING_AT_AUTO = want;
  try { tracingSuggestType(); } catch (_e){}
  return true;
}
/* The last chance, at Add: an empty centre on a structure with no ids is filled from the cell on
   screen, or failing that from the pad's own position boxes. Returns the coordinate used, or "". */
function tracingAtBeforeKeep(){
  var at = document.getElementById("tracingCellAt");
  if (!at || tracingCellAtVal()) return "";
  var nucEl = document.getElementById("tracingNucId"), rootEl = document.getElementById("tracingRootId");
  if ((nucEl && nucEl.value.trim()) || (rootEl && rootEl.value.trim())) return "";
  var c = null;
  if (window.CUR_POS && window.CUR_POS.length === 3) c = window.CUR_POS.map(Math.round);
  else {
    var p = tracingPosNow().split(",").map(function(v){ return v === "" ? NaN : Number(v); });
    if (p.length === 3 && p.every(isFinite)) c = p.map(Math.round);
  }
  if (!c) return "";
  at.value = c.join(", ");
  return c.join(", ");
}
function tracingFillPos(force){
  const els = tracingPosEls();
  if (els.some(function(e){ return !e; })) return;
  if (!(window.CUR_POS && window.CUR_POS.length === 3)) return;
  const want = window.CUR_POS.map(function(n){ return String(Math.round(n)); });
  const now = tracingPosNow();
  const ours = (now === ",,") || (now === TRACING_POS_AUTO);
  const say = document.getElementById("tracingPosSay");
  if (!ours && !force){
    /* His own coordinate stands. But the cell on screen has moved on from it, and that is worth
       one sentence and one button rather than a silent disagreement. */
    if (say && now !== want.join(",")){
      say.innerHTML = 'The cell on screen is at <b>' + escHtml(want.join(", ")) + '</b>, which is '
        + 'not what is in the boxes. <button type="button" class="hist-chip" id="tracingPosTake">'
        + 'use the cell on screen</button>';
      const take = document.getElementById("tracingPosTake");
      if (take) take.addEventListener("click", function(){ tracingFillPos(true); });
    }
    return;
  }
  els.forEach(function(e, i){ e.value = want[i]; });
  TRACING_POS_AUTO = want.join(",");
  if (say) say.textContent = "From the cell you looked up.";
  /* and its type, for a cell with no ids -- a tick later, when the card has set its type (2026-11-07) */
  setTimeout(function(){ try { tracingSuggestType(); } catch (_e){} }, 50);
  /* The ids with it, a tick later: pages set CUR_POS before their ids (2026-09-22). */
  clearTimeout(TRACING_IDS_SOON);
  TRACING_IDS_SOON = setTimeout(function(){ try { tracingFollowIds(); } catch (_e){} }, 0);
  /* The pad is not moved under him: it is a view he may be drawing in, and a cell lookup is not a
     request to abandon it. The boxes are where the NEXT pad opens. */
}

/* WHY A PROPERTY AND NOT A POLL. CUR_POS is assigned in four places in this file -- the own-record
   panel, the nucleus panel, the URL restore, the community panel -- and none of them is an event
   this card could listen to. Wrapping the property makes every one of them an event without any of
   them knowing, which is the only version of this that cannot fall out of step by being forgotten
   at the fifth assignment. Feature-detected and reversible: if defineProperty is refused, the card
   behaves exactly as it did before. */
(function watchCurPos(){
  try {
    var held = window.CUR_POS;
    Object.defineProperty(window, "CUR_POS", {
      configurable: true,
      get: function(){ return held; },
      set: function(v){
        held = v;
        try { tracingFillPos(false); } catch (e){}
        /* after tracingFollowIds, which runs a tick later and owns the boxes for a segmented cell */
        setTimeout(function(){ try { tracingFollowAt(); } catch (e){} }, 10);
      }
    });
  } catch (e){}
})();

/* ── THE CONTOURS, BACK IN A VIEWER ─────────────────────────────────────────────  2026-09-17
   Søren: *"We need a way to look at the segmentations in Neuroglancer also."*

   This card has always read contours OUT of a Neuroglancer link. This is the other direction, and
   it is what makes a traced structure a thing you can go and LOOK at rather than only a number in
   a list: ONE ANNOTATION LAYER PER STRUCTURE, named for it and in its own colour, each contour a
   closed loop of line annotations.

   LINES, NOT POLYGONS, for the same reason tracingOpen() hands out the point tool: no viewer a
   link can reach has a polygon tool (measured 2026-09-17), and an annotation type a viewer does not
   know is one it does not draw. Closed loops of lines are also exactly what core/tracing.js reads
   back — chainLines() joins them end to end within a section — so a tracing opened this way can be
   edited there and pasted straight back in here. That round trip is the point.

   One layer PER STRUCTURE rather than one for all of them, for two reasons that happen to agree:
   a layer carries one colour, and the reader chains loose lines within a layer, so two structures
   sharing one would be read back as one. */
/* ── AND THE LINK IT BUILDS SHOWS IT ─────────────────────────────  2026-09-19
   Søren: *"For the jump button here, it would make sense that it shows the organelle."*

   The other end of core/panel.js's ORGAN_SHOW_NEXT: a Jump beside an organelle arms it, and the
   next link this page builds gets that organelle on it. Read once and cleared, because every
   navigation rebuilds the link and contours left over from the last jump would be drawn at a
   coordinate they have nothing to do with -- which looks exactly like a correct answer.

   Returns whether anything went on, so the check can tell "nothing was armed" from "something was
   armed and dropped". */
function organOverlayInto(st, pos){
  const want = (typeof ORGAN_SHOW_NEXT !== "undefined") ? ORGAN_SHOW_NEXT : null;
  if (!want || !st) return false;
  /* ── THE COORDINATE IT WAS ARMED AT, NOT THE FIRST CALLER ──────────────  2026-09-20
     Søren: *"the jump buttons for the organelles do not include the segmentation data or the
     centroid annotation."* They did -- in the out-box link. The ↗ beside the cell's name is built
     by showNucleus, which runs BEFORE buildState, so an overlay consumed by the first caller could
     never reach the link he actually clicks.

     So it is not consumed. What stops a lysosome's contours being drawn somewhere they do not
     belong is now the thing that actually decides it: the position. Armed at a coordinate, applied
     to every state built for that coordinate, and silently absent everywhere else -- which is what
     "one shot" was reaching for and only approximated. */
  const at = want.point;
  if (at && pos && pos.length === 3){
    const same = at.every(function(n, i){ return Math.round(n) === Math.round(pos[i]); });
    if (!same) return false;
  }
  /* Neuroglancer keys layers by name, and the page's own base state may already carry one called
     this -- tracingViewerOpen's reason, and the same answer. */
  const nm = (String(want.name || "").replace(/[^\w .\u00b5-]+/g, "").trim() || "organelle");
  /* THE OUTLINE AND THE CENTRE, TOGETHER. It used to be one or the other, so the row that reads
     `centre (295844, 151391, 17862)` sent you to that coordinate with nothing marking it. They are
     two different claims about one organelle -- what shape it is, and where the record says it is
     -- and the reason to have both is to see them against each other. One layer, because it is one
     organelle. */
  let anns = [];
  if (want.rings && want.rings.length) anns = tracingRingAnns(want.rings, "org");
  if (want.point && want.point.length === 3)
    anns = anns.concat([{ type: "point", id: "orgcentre",
                          point: want.point.map(Math.round) }]);
  if (!anns.length) return false;
  st.layers = (st.layers || []).filter(function(l){
    return !(l && l.type === "annotation" && String(l.name || "") === nm);
  });
  st.layers.push({ type: "annotation", source: "local://annotations", tab: "annotations",
                   name: nm, annotationColor: want.color || "#40e28c", annotations: anns });
  st.selectedLayer = { layer: nm, visible: true };
  return true;
}
/* POLYLINES, 2026-09-22: one annotation per contour instead of one per edge. The writer sits in
   core/tracing.js beside the reader it is the inverse of; tracingRingLines below is what it falls
   back to. See src/the_viewer_link_is_polylines.py. */
function tracingRingAnns(rings, idPrefix, base){
  try {
    if (window.UJ && UJ.tracing && UJ.tracing.ringAnnotations)
      return UJ.tracing.ringAnnotations(rings, idPrefix, { base: base || "" });
  } catch (_e){}
  return tracingRingLines(rings, idPrefix);
}
function tracingRingLines(rings, idPrefix){
  const out = [];
  (rings || []).forEach(function(r, ri){
    const pts = r.points || [];
    if (pts.length < 3) return;
    const z = Math.round(r.z);
    for (let i = 0; i < pts.length; i++){
      const a = pts[i], b = pts[(i + 1) % pts.length];   // closed: the last vertex joins the first
      out.push({ type: "line", id: idPrefix + "_" + ri + "_" + i,
                 pointA: [Math.round(a[0]), Math.round(a[1]), z],
                 pointB: [Math.round(b[0]), Math.round(b[1]), z] });
    }
  });
  return out;
}
/* Where the viewer lands: the middle of what is being shown, not the box at the top of the card,
   which may still hold the coordinate of a different cell. */
function tracingCentreOf(structs){
  let n = 0, sx = 0, sy = 0; const zs = [];
  structs.forEach(function(t){
    (t.rings || []).forEach(function(r){
      zs.push(r.z);
      (r.points || []).forEach(function(p){ sx += p[0]; sy += p[1]; n++; });
    });
  });
  if (!n) return null;
  zs.sort(function(a, b){ return a - b; });
  return [Math.round(sx / n), Math.round(sy / n), Math.round(zs[zs.length >> 1])];
}
/* ── THE CELL AND ITS NUCLEUS, IN THE 3D PANE ───────────────────────────────────  2026-09-17
   Søren: *"I would like that the neuron and its nucleus are showing in the 3D window when opening
   in Neuroglancer."*

   buildState() already selects segments — but from CUR_ROOT/CUR_NUCID, the globals for whichever
   cell is on the PANEL, which is not necessarily the cell this tracing belongs to. So the tracing's
   own ids win here, and the layers are ADDED when the state has none (the segmentation tick can be
   off, and then there is nothing to select into).

   The cell is drawn see-through for the same reason it is in the pad's own 3D window: the contours
   are INSIDE it, and an opaque cell mesh hides the one thing this link exists to show. The nucleus
   is blue, here as everywhere else — blender/colour_policy.py, NUC_COLOR #3a72d8.

   Given NEITHER id, the selections are cleared rather than left alone. buildState would otherwise
   quietly hand back whatever cell happens to be on screen, and a mesh around somebody's contours
   that is not the cell they traced is worse than no mesh at all. */
/* ── THE COMMUNITY'S ROOT IDS FOR THIS NUCLEUS ─────────────────────────────  2026-09-21
   Søren: "when I show the segmented organelle in Neuroglancer, it only shows with the default root
   ID, not with the community reported root IDs." The same list the 3D model and the volume combine:
   the host's extraRootsFor, else the page's own fetchExtraRootIdsFor (µJump, δJump, πJump), else
   nothing. Cached per nucleus for the session, and never waited on for more than 5 s. */
var TRACING_EXTRA_ROOTS = {};
function tracingExtraRootsFor(nuc, root){
  nuc = String(nuc || ""); root = String(root || "");
  if (!nuc) return Promise.resolve([]);
  var f = (UJ.cfg && UJ.cfg.tracing && UJ.cfg.tracing.extraRootsFor)
       || (typeof fetchExtraRootIdsFor === "function" ? fetchExtraRootIdsFor : null);
  if (!f) return Promise.resolve([]);
  var key = nuc + "|" + root;
  if (!TRACING_EXTRA_ROOTS[key]){
    TRACING_EXTRA_ROOTS[key] = Promise.resolve()
      .then(function(){ return f(nuc, root); })
      .then(function(l){ return (l || []).map(String).filter(function(x){ return x && x !== "0" && x !== root; }); },
            function(){ delete TRACING_EXTRA_ROOTS[key]; return []; });
  }
  var timeout = new Promise(function(res){ setTimeout(function(){ res(null); }, 5000); });
  return Promise.race([TRACING_EXTRA_ROOTS[key], timeout]).then(function(l){
    if (l === null){ delete TRACING_EXTRA_ROOTS[key]; return []; }   /* try again next time */
    return l;
  });
}
/* The state's cell layer: its first segmentation layer that is not the nuclei. */
function tracingCellLayerOf(st){
  var isNuc = function(l){ return /nucle/i.test(String(l.name || "") + " " + String(l.source || "")); };
  return ((st && st.layers) || []).filter(function(l){ return l && l.type === "segmentation" && !isNuc(l); })[0] || null;
}
/* The proposed root IDs onto a state's cell layer, after the root it already selects. The link's
   own cell layer first (δJump's card has no segmentation to read, but its viewer has v1dd_public,
   2026-09-21); a new one from the card's segmentation only where the link has none; else nothing. */
function tracingAddRootsTo(st, extra){
  if (!extra || !extra.length) return false;
  var cell = tracingCellLayerOf(st);
  if (!cell && !tracingSources().seg) return false;
  if (!cell){
    cell = { type: "segmentation", source: tracingSources().seg, tab: "source", name: "segmentation",
             notSelectedAlpha: 0.05, objectAlpha: 0.35 };
    st.layers.push(cell);
  }
  cell.segments = (cell.segments || []).slice();
  extra.forEach(function(x){ if (cell.segments.indexOf(x) < 0) cell.segments.push(x); });
  if (cell.objectAlpha == null) cell.objectAlpha = 0.35;
  /* One cell, one colour -- see this change's header. */
  cell.segmentColors = Object.assign({}, cell.segmentColors || {});
  cell.segments.forEach(function(x){ cell.segmentColors[x] = "#ff3b3b"; });
  return true;
}
function tracingShowCellIn(st, root, nuc){
  st.layers = st.layers || [];
  const isNuc = function(l){ return /nucle/i.test(String(l.name || "") + " " + String(l.source || "")); };
  const segLayers = st.layers.filter(function(l){ return l && l.type === "segmentation"; });
  let nucLayer  = segLayers.filter(isNuc)[0] || null;
  let cellLayer = segLayers.filter(function(l){ return !isNuc(l); })[0] || null;
  if (!root && !nuc){
    segLayers.forEach(function(l){ delete l.segments; });
    return false;
  }
  if (root){
    if (!cellLayer){
      cellLayer = { type: "segmentation", source: tracingSources().seg, tab: "source", name: "segmentation",
                    notSelectedAlpha: 0.05 };
      st.layers.push(cellLayer);
    }
    cellLayer.segments = [String(root)];
    /* Every segment of the cell, where a cell is many (χJump); see padSegOverlay. */
    try {
      const f = UJ.cfg && UJ.cfg.tracing && UJ.cfg.tracing.cellIdsFor;
      if (typeof f === "function") (f(String(root), String(nuc || "")) || []).forEach(function(x){
        x = String(x); if (x && cellLayer.segments.indexOf(x) < 0) cellLayer.segments.push(x); });
    } catch (_e){}
    cellLayer.objectAlpha = 0.35;
  } else if (cellLayer){ delete cellLayer.segments; }
  if (nuc){
    if (!nucLayer){
      nucLayer = { type: "segmentation", source: tracingSources().nuc, tab: "source", name: "nuclei",
                   notSelectedAlpha: 0.05 };
      st.layers.push(nucLayer);
    }
    nucLayer.segments = [String(nuc)];
    nucLayer.objectAlpha = 0.6;
    nucLayer.segmentColors = Object.assign({}, nucLayer.segmentColors || {});
    nucLayer.segmentColors[String(nuc)] = "#3a72d8";
  } else if (nucLayer){ delete nucLayer.segments; }
  return true;
}
/* ── WHERE A CELL IS ─────────────────────────────────────────────────────────  2026-09-21
   Søren: "for the microglia it should be on its own center." The cell's centre as voxels: its
   stored centre ("x,y,z"), else the page's own position for its nucleus, else null. */
function tracingCentreOfNucleus(nuc){
  nuc = String(nuc || "").replace(/^.*:/, "");
  if (!nuc || typeof bulkNucIdOf !== "function" || typeof bulkCoordOf !== "function"
      || typeof N === "undefined") return null;
  for (var i = 0; i < N; i++){
    if (String(bulkNucIdOf(i)) !== nuc) continue;
    var c = String(bulkCoordOf(i) || "").split(",").map(Number);
    return (c.length === 3 && c.every(isFinite)) ? c.map(Math.round) : null;
  }
  return null;
}
function tracingCellCentre(coord, nuc){
  var c = String(coord || "").split(",").map(Number);
  if (c.length === 3 && c.every(isFinite)) return c.map(Math.round);
  try { return tracingCentreOfNucleus(nuc); } catch (_e){ return null; }
}
/* ── THE STATE, TO PASTE INTO THE VIEWER ITSELF ──────────────────────────────  2026-09-22
   Neuroglancer's {} button takes a pasted state, which is how Søren was opening the tracings a
   link could not carry. The status line offers the same JSON: on the clipboard, or as a file.
   See src/a_long_tracing_still_opens.py. */
var TRACING_STATE_JSON = "";
function tracingStateOffer(json, msg, bad){
  TRACING_STATE_JSON = String(json || "");
  var el = document.getElementById("tracingStatus");
  if (!el){ tracingSay(msg, bad); return; }
  el.innerHTML = (bad ? '<span style="color:var(--bad)">' + escHtml(msg) + "</span>" : escHtml(msg))
    + ' <button type="button" class="hist-chip" id="tracingCopyState">copy the JSON</button>'
    + ' <button type="button" class="hist-chip" id="tracingSaveState">download it</button>';
  var c = document.getElementById("tracingCopyState");
  if (c) c.addEventListener("click", function(){
    var done = function(){ c.textContent = "copied \u2014 paste it into Neuroglancer\u2019s {} button"; };
    var no = function(){ c.textContent = "could not copy \u2014 use download it"; };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText)
        navigator.clipboard.writeText(TRACING_STATE_JSON).then(done, no);
      else no();
    } catch (_e){ no(); }
  });
  var d = document.getElementById("tracingSaveState");
  if (d) d.addEventListener("click", function(){
    try { tracingSaveBlob(new Blob([TRACING_STATE_JSON], { type: "application/json" }),
                          "neuroglancer_state.json"); d.textContent = "downloaded"; }
    catch (_e){ d.textContent = "could not download it"; }
  });
}
/* ── THE TAB IS TAKEN AT THE CLICK ───────────────────────────────────────────  2026-09-22
   Søren: "the Neuroglancer window is still blocked. Why?" Because a browser only allows
   window.open in the turn the click happened in, and the list's buttons read the tracing out of
   the dataset first. A caller that will fetch reserves the tab before it does -- an async function
   runs synchronously up to its first await, so the reservation is still inside the click -- and
   tracingViewerOpen sends that tab to the link. See src/the_viewer_tab_is_taken_at_the_click.py. */
var TRACING_HELD_WIN = null;
function tracingReserveTab(msg){
  try { TRACING_HELD_WIN = window.open("", "_blank"); } catch (_e){ TRACING_HELD_WIN = null; }
  if (TRACING_HELD_WIN) try {
    TRACING_HELD_WIN.document.write('<!doctype html><meta charset="utf-8"><title>Opening\u2026</title>'
      + '<body style="font:14px system-ui;background:#0d1117;color:#e6edf3;padding:24px">'
      + escHtml(msg || "Reading the contours, then opening the viewer\u2026"));
    TRACING_HELD_WIN.document.close();
  } catch (_e){}
  return TRACING_HELD_WIN;
}
function tracingHeldTab(){ var w = TRACING_HELD_WIN; TRACING_HELD_WIN = null; return w; }
/* Opens the link: the tab reserved at the click if there is one, else a new one. Returns false when
   the browser refused -- pop-ups off -- so the caller can say so rather than look like it did
   nothing. */
function tracingOpenUrl(url){
  /* a ?traceNg= link: this tab becomes the viewer (2026-12-07) */
  if (TRACING_OPEN_HERE){ TRACING_OPEN_HERE = false; try { location.href = url; return true; } catch (_e){} }
  var held = tracingHeldTab();
  if (held){
    try { held.opener = null; } catch (_e){}
    try { held.location.href = url; return true; } catch (_e){}
  }
  var w = null;
  try { w = window.open(url, "_blank", "noopener"); } catch (_e){ w = null; }
  return !!w;
}
function tracingSayBlocked(st){
  tracingStateOffer(JSON.stringify(st),
    "Your browser blocked the viewer tab \u2014 allow pop-ups for this page, or paste the state "
    + "into Neuroglancer\u2019s {} button:", true);
}
/* How long a viewer link may be. MEASURED, not guessed (2026-09-22, Chrome on
   spelunker.cave-explorer.org): a 5.83M character URL carrying 40,000 line annotations navigates
   and loads in full. Below LONG nothing is said; between LONG and MAX it opens and says the link
   is a long one; above MAX no tab is opened, because a truncated URL opens a viewer missing half
   the cell without saying so. */
/* MEASURED 2026-09-22 by navigating CROSS-DOCUMENT to a long fragment -- which is what opening
   a tab does, and what the earlier 5.83M measurement did NOT do (it set location.href on an
   already-open viewer, a same-document hash change the renderer handles without ever building a
   URL). 2,097,152 characters loads; 2,097,153 becomes about:blank#blocked. Exactly
   url::kMaxURLChars. See src/fewer_points_and_the_real_cap.py. */
var TRACING_LINK_LONG = 1200000, TRACING_LINK_MAX = 2097152;
function tracingViewerOpen(structs, say, ids){
  structs = (structs || []).filter(function(t){ return t && (t.rings || []).length; });
  if (!structs.length){ tracingSay("Nothing to look at yet — no contours.", true); return; }
  /* A CELL opens on the cell (ids.centre), a tracing on the tracing. */
  const pos = (ids && ids.centre && ids.centre.length === 3) ? ids.centre.slice() : tracingCentreOf(structs);
  if (!pos){ tracingSay("Those contours have no coordinates to centre on.", true); return; }
  let st;
  try { st = buildState(pos); }
  catch (e){ tracingSay("Could not build a viewer link: " + String(e && e.message || e), true); return; }
  /* Same two layers tracingOpen() drops, for the same reasons: the Cortical layers bands are line
     annotations that would chain into these contours if this link were ever pasted back, and a
     leftover empty "tracing" layer is a place for a stray click to land. */
  st.layers = (st.layers || []).filter(function(l){
    return !(l && l.type === "annotation"
             && (/cortical layers/i.test(String(l.name || "")) || l.name === "tracing"));
  });
  /* The viewer decides the annotation shape (2026-09-22), so it has to be known before the
     layers are written, not just when the URL is joined. */
  const viewerEl0 = document.getElementById("viewer");
  /* `let`, because a link too big for this viewer is re-pointed at one that takes it below
     (2026-09-23, src/too_big_here_opens_where_it_fits.py). */
  let base = (viewerEl0 && viewerEl0.value)
            || (window.UJ && UJ.cfg && UJ.cfg.viewer && UJ.cfg.viewer.base)
            || "https://spelunker.cave-explorer.org/";
  const used = {}; let firstName = "";
  let cut = { before: 0, after: 0, tol: 0 };
  structs.forEach(function(t, i){
    /* Neuroglancer keys layers by NAME, so two structures called the same thing would be one layer
       with one of them in it. The number is already how they are told apart everywhere else. */
    let nm = String(t.name || "").replace(/[^\w .µ-]+/g, "").trim() || ("structure " + (i + 1));
    if (used[nm]) nm = nm + " (" + (i + 1) + ")";
    used[nm] = 1; if (!firstName) firstName = nm;
    const anns = tracingRingAnns(t.rings, "t" + i, base);
    if (anns.simplified){
      cut.before += anns.simplified.before; cut.after += anns.simplified.after;
      cut.tol = anns.simplified.tol; cut.nm = anns.simplified.nm;
    }
    st.layers.push({ type: "annotation", source: "local://annotations", tab: "annotations",
                     name: nm, annotationColor: t.color || "#40e28c", annotations: anns });
  });
  st.selectedLayer = { layer: firstName, visible: true };
  const shown = tracingShowCellIn(st, (ids && ids.root) || "", (ids && ids.nuc) || "");
  /* A 3D pane, or there is nowhere for the meshes to appear. xy-3d rather than 4panel: the contours
     live on xy sections, and three section panes to one 3D pane spends the width on two views that
     show the same outline twice. */
  st.layout = { type: "xy-3d", orthographicProjection: true };
  /* base is resolved above, before the layers are written. */
  let url = base + "#!" + encodeURIComponent(JSON.stringify(st));
  /* A tracing is tens of vertices a section, so this is comfortable; a hundred sections of freehand
     is not, and a URL the browser silently truncates would open a viewer missing half the cell
     without saying so. Better to say so here. */
  const kc = Math.round(url.length / 1000) + "k characters";
  /* What was dropped, in his own numbers, so a silent change to his outlines is not something he
     has to take on trust. Only when it is a tenth or more -- below that it is noise. */
  const cutSay = (cut.before && cut.before - cut.after > cut.before / 10)
    ? " Redundant points dropped: " + cut.before.toLocaleString() + " \u2192 "
      + cut.after.toLocaleString() + " (no point of the outline moved more than "
      + (Math.round(cut.tol * 40) / 10) + " nm; your saved tracing is unchanged)."
    : "";
  /* 2026-09-22: on a viewer with no polyline type a contour costs one annotation per edge, so the
     same cell is about four times the link. Better to name the reason than to let him wonder. */
  let shapeSay = "";
  try {
    if (UJ.tracing.viewerTakesPolylines && !UJ.tracing.viewerTakesPolylines(base))
      shapeSay = " This viewer cannot read polyline annotations, so every edge is its own line and "
               + "the link is about four times longer than it needs to be \u2014 Spelunker and "
               + "neuroglancer-demo read polylines.";
  } catch (_e){}
  let movedViewer = false;
  if (url.length > TRACING_LINK_MAX){
    /* PRICE THE ALTERNATIVE (2026-09-23). Søren spent an evening dropping points and then sections
       off a cell that already fitted as polylines and could never fit as lines -- so rather than
       tell him again that this viewer cannot read them, the same state is measured the other way
       and the answer is in the sentence. See src/an_oversized_link_prices_the_other_viewer.py. */
    /* OPEN IT WHERE IT FITS (2026-09-23). Søren: "Can't you just measure when it will fail to
       open and then open with Spelunker instead? It should be easy for the user." The measurement
       was already being made to tell him about it; making it and then not acting on it was the
       wrong end of the job. See src/too_big_here_opens_where_it_fits.py. */
    let elseSay = "", moved = false;
    try {
      if (UJ.tracing.viewerTakesPolylines && !UJ.tracing.viewerTakesPolylines(base)){
        /* One he already has in his own list, if the page offers one. */
        const altBase = (function(){
          try {
            const el = document.getElementById("viewer");
            const hit = el && [].filter.call(el.options, function(o){
              return UJ.tracing.viewerTakesPolylines(o.value);
            })[0];
            if (hit) return hit.value;
          } catch (_e){}
          return "https://spelunker.cave-explorer.org/";
        })();
        const alt = JSON.parse(JSON.stringify(st));
        let n = 0;
        (alt.layers || []).forEach(function(l, i){
          if (!l || !l.annotations) return;
          const rs = structs[n] ? structs[n].rings : null; n++;
          if (rs) l.annotations = tracingRingAnns(rs, "t" + i, altBase);
        });
        const altUrl = altBase + "#!" + encodeURIComponent(JSON.stringify(alt));
        if (altUrl.length <= TRACING_LINK_MAX){
          const wasHost = (function(){ try { return new URL(base).host; } catch (_e){ return base; } })();
          const nowHost = (function(){ try { return new URL(altBase).host; } catch (_e){ return altBase; } })();
          st = alt; base = altBase; url = altUrl; moved = movedViewer = true;
          tracingSay("Too big for " + wasHost + " as line annotations (" + kc + "; a tab cannot be "
            + "opened past 2,097,152 characters), so it opened in " + nowHost + " as polylines, "
            + "where it is " + Math.round(altUrl.length / 1000) + "k. Nothing was dropped. Your "
            + "viewer setting is unchanged \u2014 this one link went elsewhere because it had to.");
        } else {
          elseSay = " It would still be " + Math.round(altUrl.length / 1000) + "k as polylines, so "
                  + "no viewer takes it as a link: the {} editor is the way in.";
        }
      }
    } catch (_e){}
    if (!moved){
      tracingStateOffer(JSON.stringify(st),
        "That is more than a tab can be opened with (" + kc + "; the browser refuses past 2,097,152 "
        + "and shows about:blank#blocked). Paste the state into Neuroglancer instead \u2014 its {} "
        + "button takes it, with no URL and no limit." + elseSay, true);
      return;
    }
  }
  /* shapeSay is computed above, for both branches. */
  if (url.length > TRACING_LINK_LONG){
    /* It opens -- up to 2,097,152 characters, which is where the browser stops (measured
       2026-09-22; the 5.83M figure this note used to carry was a same-document hash change on an
       already-open viewer, which never builds a URL at all). Not an error, just a warning. */
    tracingStateOffer(JSON.stringify(st),
      "Opening a long link (" + kc + "). If the viewer comes up empty, your browser cut it short: "
      + "copy or download the state below and paste it into Neuroglancer\u2019s {} button."
      + shapeSay + cutSay, false);
  }
  /* THE WHOLE CELL, 2026-09-21: the tab first, synchronously, then the community's root IDs for
     the nucleus onto the cell layer, then the tab is sent there. Where there are none to read the
     wait is nothing, and a backend that does not answer costs 5 s, not the view. */
  /* movedViewer: the sentence saying WHERE it opened and why is the one that must survive. */
  const wasLong = movedViewer || url.length > TRACING_LINK_LONG;
  const nucId = (ids && ids.nuc) || "", rootId = (ids && ids.root) || "";
  /* A cell layer to put them in: the link's own (δJump's v1dd_public, which the card itself cannot
     read) or the card's segmentation -- 2026-09-21, Søren: "In dJump, I don't see it including the
     community reported root IDs". */
  const canExtra = !!nucId && !!(tracingCellLayerOf(st) || tracingSources().seg)
    && !!((UJ.cfg && UJ.cfg.tracing && UJ.cfg.tracing.extraRootsFor) || typeof fetchExtraRootIdsFor === "function");
  if (!canExtra){ if (!tracingOpenUrl(url)){ tracingSayBlocked(st); return; } }
  else {
    /* The tab reserved at the click, or one opened now -- either way it is taken BEFORE the
       community's root IDs are fetched, for the same reason. */
    const here = TRACING_OPEN_HERE; TRACING_OPEN_HERE = false;      // a ?traceNg= link: this tab (2026-12-07)
    let win = here ? null : tracingHeldTab();
    if (!win && !here) try { win = window.open("", "_blank"); } catch (_e){}
    if (!win && !here){ tracingSayBlocked(st); return; }
    tracingExtraRootsFor(nucId, rootId).then(function(extra){
      let u = url;
      if (tracingAddRootsTo(st, extra)) u = base + "#!" + encodeURIComponent(JSON.stringify(st));
      if (win){ try { win.opener = null; } catch (_e){} win.location.href = u; }
      else if (here) location.href = u;
      else window.open(u, "_blank", "noopener");
      if (extra.length && !wasLong) tracingSay((say || ("Opened in the viewer at " + pos.join(", ") + ".")) + " The cell "
        + "is shown with its " + extra.length + " community-proposed root ID" + (extra.length === 1 ? "" : "s")
        + " as well as " + (rootId ? "its own" : "its nucleus") + ".");
    });
  }
  const nStr = structs.length + " structure" + (structs.length === 1 ? "" : "s");
  const cellStr = shown
    ? " The cell is in the 3D pane, see-through, with its nucleus in blue inside it."
    : " No cell or nucleus ID on this tracing, so the 3D pane is empty — fill one in above and"
      + " open it again.";
  if (wasLong) return;          // the long-link offer, with its two buttons, stays put
  tracingSay((say || ("Opened in the viewer at " + pos.join(", ") + " — " + nStr
    + ", one annotation layer each, in the colours they were drawn in. Edit them there and paste "
    + "the address bar back into the box above to read them in again.")) + cellStr + cutSay);
}

/* ── SEGMENT THIS ONE ───────────────────────────────────────────────────────────  2026-09-18
   Søren: *"Where there is an annotation without a segmentation, there should be an option to start
   segmenting it."*

   The cell panel's Organelles section has the button; this is what it opens. The coordinate and the
   organelle both come from the annotation, so the pad opens ON the thing rather than near it and
   the type box already says what it is -- which is also what makes the outline pair back to that
   same annotation when it is added, and supersede it.

   Called by name from core/panel.js, guarded there: this card is not on every page that panel
   serves. */
/* ── THE CELL WITH ALL ITS ORGANELLES ───────────────────  2026-09-20
   Søren: *"There should also be an option to view the cells with all its organelles, but under
   the organelles list."*

   Each row's Jump answers "where is this one, and what shape is it". Three lysosomes in a microglia
   is a claim about the CELL -- where they sit relative to each other, whether they cluster, how
   much of the soma they take up -- and that is a picture you cannot assemble by pressing Jump three
   times.

   Called by name from core/panel.js's Organelles section and guarded there with a typeof, the same
   way openTracingAt below is: that panel serves six tools and only the ones with a tracing card can
   open a viewer full of contours.

   tracingViewerOpen does the work and is not touched. It gives each structure its own annotation
   layer in its own colour, centres on the middle of the lot, puts the cell in the 3D pane
   see-through with its nucleus in blue, and refuses politely when the URL would be longer than a
   viewer can swallow -- all written for the pad's own "Look at it in Neuroglancer", none of it ever
   pad-specific. A second caller, not a second implementation.

   `missing` is how many of this cell's outlines have not had their geometry read here. Said rather
   than waited for: fetching first and opening after would put the window.open in a different turn
   from the click, which is a window the browser does not let you have. */
function organShowAllInViewer(trs, nid, root, missing){
  const structs = (trs || []).filter(function(t){ return t && (t.rings || []).length; })
    .map(function(t){
      return { name: t.name || (t.instanceOf || t.kind || "organelle"),
               kind: String((t.instanceOf || t.kind) || "").toLowerCase(),
               color: t.color || "#40e28c", rings: t.rings };
    });
  if (!structs.length){
    tracingSay("None of this cell’s outlines have been read here yet — open the "
      + "Organelles list, give it a moment, and try again.", true);
    return;
  }
  /* ── TWO KINDS, COUNTED APART \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500  2026-10-07
     Since the cell and its nucleus now travel with the organelles (see core/panel.js), "with 4
     organelles on it" would be a miscount of a link with two of them. */
  const isBody = function(s){ return s.kind === "cell" || s.kind === "nucleus"; };
  const nBody = structs.filter(isBody).length, nOrg = structs.length - nBody;
  const what = (nOrg ? nOrg + " organelle" + (nOrg === 1 ? "" : "s") : "")
    + ((nOrg && nBody) ? " and " : "")
    + (nBody ? structs.filter(isBody).map(function(s){
         return s.kind === "cell" ? "the whole cell" : "the nucleus"; }).join(" and ")
         + " you traced" : "");
  tracingViewerOpen(structs,
    "Opened this cell with " + what + " on it — one annotation layer each, in the colours they "
    + "were drawn in."
    + (missing ? " " + missing + " more outline" + (missing === 1 ? " has" : "s have")
                 + " not been read here, so " + (missing === 1 ? "it is" : "they are")
                 + " not on it." : ""),
    { nuc: nid || "", root: root || "",
      centre: tracingCellCentre((trs || []).map(function(t){ return t && (t.cellCoord || t.cell_coord); })
                                  .filter(Boolean)[0] || "", nid) });
}
function openTracingAt(pt, kind){
  try {
    var panel = document.getElementById("tracingPanel");
    if (panel) panel.open = true;
    var card = document.getElementById("tracingCard");
    if (card && card.scrollIntoView) card.scrollIntoView({ behavior: "smooth", block: "start" });
    ["tracingX", "tracingY", "tracingZ"].forEach(function(id, i){
      var e = document.getElementById(id);
      if (e && pt && isFinite(pt[i])) e.value = Math.round(pt[i]);
    });
    /* The type, when the page's dropdown has it. An organelle kind this page does not know is not
       an error -- the boxes are still filled and the person picks. */
    var what = document.getElementById("tracingWhat");
    if (what && kind){
      var has = [].slice.call(what.options).some(function(o){ return o.value === kind; });
      if (has){
        what.value = kind;
        what.dispatchEvent(new Event("change", { bubbles: true }));
      }
    }
    /* The ids of the cell it belongs to, so the outline is filed against the same cell the
       annotation was -- otherwise pairing them afterwards would be a coincidence. */
    var fill = function(id, v){ var e = document.getElementById(id); if (e && v) e.value = v; };
    fill("tracingNucId", (typeof CUR_NUCID !== "undefined" && CUR_NUCID) || "");
    fill("tracingRootId", (typeof CUR_ROOT !== "undefined" && CUR_ROOT) || "");
    padOpen();
    tracingSay("Tracing " + (kind ? tracingWhatOf(kind, "").name : "this organelle") + " at "
      + (pt || []).join(", ") + " — outline it on at least two sections. Its centre becomes "
      + "the cell's coordinate for it, more precise than the logged point.");
  } catch (e){
    tracingSay("Could not open the pad there: " + String(e && e.message || e), true);
  }
}

function tracingOpen(){
  const got=tracingPos();
  if(got.error){tracingSay(got.error,true);return;}
  const pos=got.pos;
  let st;
  try{st=buildState(pos);}catch(e){tracingSay("Could not build a viewer link: "+String(e&&e.message||e),true);return;}
  /* The Cortical layers bands are `line` annotations in a local annotation layer, so leaving them
     on the link he traces over means ringsFromLink() chains them in with his contours into rings
     that span the dataset. They are also a thick grid over the picture he is trying to draw on. */
  st.layers=(st.layers||[]).filter(function(l){
    return !(l&&l.type==="annotation"&&/cortical layers/i.test(String(l.name||"")));});
  st.layers=st.layers.filter(function(l){return !(l&&l.type==="annotation"&&l.name==="tracing");});
  /* ── THE VIEWER YOU DRAW IN IS NOT THE VIEWER YOU SHARE FROM ──────────────────  2026-09-18
     Søren, with a screenshot of ngl.microns-explorer.org and a state full of single points: "If it
     is armed, why does it still produce single point annotations when I try?"

     Because it was armed correctly and he was in the wrong viewer. The picker at the top of the
     Jump tab was choosing this one too, and that picker exists for a different job: it says which
     viewer to VIEW a cell in, and its first option is the MICrONS viewer because that is the one
     with a Share button. Sharing and drawing are not the same requirement, and coupling them meant
     the drawing route inherited a preference made for sharing.

     So tracing opens SPELUNKER, always. It is the only viewer measured to have a polyline at all
     (from his own pasted state, 2026-09-18), the tool has no button in its toolbar, and a layer's
     `tool` in the state is the armed tool -- so this link opens it with the polyline already live
     and nothing to hunt for. His viewer preference still governs every other link this page writes.

     A viewer without polylines could still be traced in with the point tool, which core/tracing.js
     reads -- but offering that choice is what produced a cell ringed with six loose points and a
     puzzled question, so it is not offered. */
  const TRACE_VIEWER="https://spelunker.cave-explorer.org/";
  st.layers.push({type:"annotation",source:"local://annotations",tool:"annotatePolyline",
                  tab:"annotations",name:"tracing",annotations:[]});
  st.selectedLayer={layer:"tracing",visible:true};
  st.layout="xy";   // tracing happens on sections; the 3D pane only takes the width
  window.open(TRACE_VIEWER+"#!"+encodeURIComponent(JSON.stringify(st)),"_blank","noopener");
  tracingSay("Spelunker opened at "+pos.join(", ")+", on a layer called \u201ctracing\u201d with the "
    +"POLYLINE tool already live \u2014 there is no button for it in any viewer\u2019s toolbar, so "
    +"the link arms it. Click round the cell, then click the first vertex again to close the ring; "
    +", and . step a section. Spelunker rather than the viewer picked at the top of the Jump tab, "
    +"because it is the only one with a polyline. Paste the address bar back here.");
}

/* ── AND THE SIBLINGS THAT ARE NOT ON THE PAD ─────────────────────────────────  2026-09-27
   Søren, asked whether these should be numbered on the save or on a press: "Automatically, on the
   save." So each unnumbered sibling of a kind just saved is fetched, renamed and re-submitted: one
   version each, a name-only change, and the card says how many rows it wrote.

   ONE DRIVE READ AND ONE POST EACH. For the ordinary case ahead — a cell with one bare lysosome and
   a second being added — that is one of each. For Hesham's seven it is seven, once. A read that
   fails is logged and skipped: the save has already happened, and a structure left unnumbered is
   recoverable, while a save that threw would not be.

   `skip` is the ids handled on the pad, which took their numbers from the same allocator.
   See src/a_cells_organelles_of_a_kind_are_numbered.py. */
async function tracingNumberBare(kind, label, nuc, root, skip){
  var list = tracingBareOf(kind, label, nuc, root);
  var mine = list.filter(function(e){
    return (skip || []).indexOf(String(e.row.structureId || "")) < 0;
  });
  if (!mine.length) return 0;
  var done = 0;
  for (var i = 0; i < mine.length; i++){
    var row = mine[i].row, idx = mine[i].index;
    try {
      var got = await tracingFetchShared(String(row.structureId));
      var st = got.st;
      var base = String(st.name || row.name || "").replace(/\s+\d+$/, "").trim();
      var nt = { id: st.structureId,
                 name: UJ.tracing.instanceName(base, idx, true),
                 kind: st.kind || row.kind || "",
                 type: st.cellType || row.cellType || "traced",
                 color: st.color || row.color || "#3a6b5a",
                 /* EVERYONE WHO DREW ON IT, not whoever pressed Add: a rename is not authorship. */
                 traced_by: (st.contributors && st.contributors.length)
                              ? st.contributors.join(", ") : (st.tracedBy || row.tracedBy || ""),
                 rings: st.rings,
                 instance_index: idx,
                 instance_of: st.instanceOf || st.kind || row.kind || "",
                 nucleus_id: st.nucleusId || "", root_id: st.rootId || "",
                 cell_coord: st.cellCoord || "",
                 volume_um3: st.volumeUm3, volume_method: st.volumeMethod };
      if (tracingPublish(nt, true)){
        done++;
        /* The index in hand is now stale, and the next save reads it — so it is told, rather than
           re-fetched, and a second save numbers nothing. */
        row.name = nt.name;
        row.instanceIndex = String(idx);
        row.instanceOf = nt.instance_of;
      }
    } catch (e){
      console.warn("[uJump tracing] could not number " + row.structureId, e && e.message);
    }
  }
  return done;
}
/* Every numbered kind in one save, and one sentence about what it wrote. */
function tracingNumberBareAfter(all){
  try {
    if (!all || !all.length) return;
    var nuc = String(all[0].nucleus_id || ""), root = String(all[0].root_id || "");
    var ids = all.map(function(t){ return String(t.id || ""); });
    var kinds = {};
    all.forEach(function(t){ if (tracingKindNumbered(t.kind)) kinds[String(t.kind)] = t.name; });
    var todo = Object.keys(kinds);
    if (!todo.length) return;
    todo.reduce(function(chain, k){
      return chain.then(function(n){
        return Promise.resolve(tracingNumberBare(k, kinds[k], nuc, root, ids))
                 .then(function(m){ return n + m; });
      });
    }, Promise.resolve(0)).then(function(n){
      if (!n) return;
      var el = document.getElementById("tracingStatus");
      var was = el ? el.textContent : "";
      tracingSay(was + " " + n + (n === 1 ? " structure" : " structures") + " already on this cell "
        + "had no number, so " + (n === 1 ? "it was renamed" : "they were renamed") + " \u2014 they "
        + "are numbered 1 to " + n + " now, in the order they were drawn. That is a new version of "
        + (n === 1 ? "that one" : "each of them") + " with nothing but the name changed.");
      /* The rows in hand were patched above, so the list on screen is right; the clock is
         cleared so the next real read goes to the backend rather than trusting a minute-old
         index this just changed. */
      try { TRACING_INDEX_AT = 0; } catch (_e){}
    }, function(e){ console.warn("[uJump tracing] numbering failed", e && e.message); });
  } catch (e){ console.warn("[uJump tracing] numbering failed", e && e.message); }
}

/* ── ADDING A TRACING IS SHARING IT ─────────────────────────────────────────────  2026-09-17
   One button. The tracing is kept in this page -- so the 3D export works signed out and with no
   backend at all -- and posted to the shared record in the same press.

   SIGNED OUT IT QUEUES, IT DOES NOT REFUSE. Attribution needs a verified Google identity, and
   stopping there would be the old two-button behaviour wearing one button's clothes. So it is kept
   with `pending_share` on it, the list says so, and tracingFlush() sends it as soon as a sign-in
   appears. */
function tracingKeep(){
  /* ONE PRESS, EVERY STRUCTURE ON THE PAD. Søren, 2026-09-17: several organelles of the same type,
     each with its own number. They are separate tracings from here on -- separate rows, separate
     files, separate volumes -- and the only thing this loop shares between them is the press. */
  const atFilled=tracingAtBeforeKeep();
  /* every drawing deleted from the pad: nothing to add, only deletions -- TRACING_PENDING still holds
     the contours the pad was opened with, and must not be sent again (2026-11-27) */
  const padEmptied=!!(typeof PAD!=="undefined"&&PAD&&!(PAD.rings||[]).length&&PAD.removed&&PAD.removed.length);
  const all=padEmptied?[]:tracingCurrentAll();
  /* drawings deleted from the pad that came from the dataset go from the dataset too (2026-11-27) */
  const removed=padRemovedTake(all);
  if(!all.length){ padRemovedDelete(removed, true); return; }
  /* Filed against nothing: no nucleus, no root, no centre, and not a vessel (which takes none on
     purpose). Said, not refused -- the contours are still worth keeping, and opening it from the
     list with a centre typed in files the next version under the cell. */
  const noCell=all.filter(function(t){
    const ves=!!(window.UJ&&UJ.tracing&&UJ.tracing.isVessel&&UJ.tracing.isVessel(t.kind));
    return !ves&&!t.nucleus_id&&!t.root_id&&!t.cell_coord;
  }).length;
  all.forEach(function(t){
    // Keeping the same tracing twice used to put the cell in the Blender scene twice.
    const at=TRACINGS_KEPT.findIndex(function(x){return x&&x.id&&x.id===t.id;});
    const prior=at>=0?TRACINGS_KEPT[at]:null;
    if(prior&&prior.shared_at)t.shared_at=prior.shared_at;
    /* ── AND WHAT IT HAS ALREADY REGISTERED ─────────────────────────────────────  2026-09-19
       Søren: *"the 3 lysosomes I have segmented seem to have 2 annotation points each... they
       should only have one annotation point."*

       `shared_at` was carried across a re-add and `centre_registered` was not, so every re-add
       looked like a tracing that had never registered its centre and posted a second point. The
       COORDINATE comes with it, because the flag alone would be the wrong fix for the other half of
       what he saw: when an outline is edited its centroid moves, and a tracing that refuses to
       re-register leaves the stale point standing. Moved is the question; pressed is not. */
    if(prior&&prior.centre_registered)t.centre_registered=prior.centre_registered;
    if(prior&&prior.centre_at)t.centre_at=prior.centre_at;
    /* ── AND WHAT IT LAST SENT ──────────────────────────────────────────────────  2026-09-23
       The same omission as the one the paragraph above describes, one field later. shared_sig is
       the fingerprint of the last submission and it is what tracingPublish refuses a re-send on;
       rebuilt without it, every press looked like a tracing that had never been sent. Søren's
       sheet: three rows for one organelle, 12 contours and 137 vertices on each of them.

       ANYTHING REMEMBERED ABOUT A TRACING BELONGS IN THIS LIST. That is now four fields, all with
       the same shape and the same failure -- so if a fifth is ever added, it goes here in the same
       breath. See src/what_was_sent_survives_a_re_add.py. */
    if(prior&&prior.shared_sig)t.shared_sig=prior.shared_sig;
    /* ── OR WHAT THE DATASET HOLDS, FOR ONE OPENED FROM IT ───────────────────────  2026-09-27
       There is no prior for a tracing opened from the dataset — it was never in TRACINGS_KEPT — so
       it had no signature, so tracingPublish could not tell an untouched re-add from a change and
       posted a version either way. Søren: "I don't want to get a new version of an organelle if
       there are no changes to it." The dataset's own copy signs as TRACING_EDIT_SIG, recorded when
       it was opened. See src/opening_an_organelle_is_not_changing_it.py. */
    if(!t.shared_sig&&TRACING_EDIT_SIG[t.id])t.shared_sig=TRACING_EDIT_SIG[t.id];
    /* ── AND WHETHER IT HAS ALREADY NAMED ITS CELL ───────────────────  2026-09-24
       The fifth field, and the paragraph above asked for it to go here in the same breath. Without
       it, every re-add of an outlined whole cell would offer to identify the cell again — and the
       community index it checks against does not refresh for a minute, so it would say yes.
       See src/outlining_a_whole_cell_is_identifying_it.py. */
    if(prior&&prior.identified_at){
      t.identified_at=prior.identified_at;
      t.identified_as=prior.identified_as;
      t.identified_certainty=prior.identified_certainty;
    }
    t.pending_share=true;
    if(at>=0)TRACINGS_KEPT.splice(at,1,t); else TRACINGS_KEPT.push(t);
  });
  tracingWrite(TRACINGS_KEPT);
  /* MEASURED AS IT IS SAVED. The one moment the contours are certainly in hand, and the one
     moment a split is still cheap to fix — it is on the pad in front of you. */
  all.forEach(function(t){ tracingSplitLearn(t.id, t.rings); });
  /* Committed: the contours are in the dataset now and the card is about nothing. The preview goes
     with it -- a context left behind belongs to a tracing that is no longer pending -- and so do
     the volume lines, which is the same clearing padOpen needs and is therefore the same function.
     2026-09-19: this used to be three statements here and one of them missing there. */
  tracingPendingClear();
  document.getElementById("tracingLink").value="";
  let sent=0, same=0;
  all.forEach(function(t){
    t.share_nochange=false;
    if(tracingPublish(t))sent++;
    else if(t.share_nochange)same++;   // already up there, unchanged: arrived, not waiting
  });
  /* IT IS NOT A DRAFT ANY MORE. Kept locally and queued or shared, and either way the way back to
     it is the list -- so a stale draft here would be a second, older copy of the same cell waiting
     to be resumed on top of it. */
  draftClear();
  /* THE PAD IS FINISHED TOO, 2026-09-19. draftClear() one line up already says this work is no
     longer unfinished; the pad has to agree, or the next thing drawn joins contours that are
     already in the dataset and goes in again with them. (Harmless until today, because padOpen
     replaced the pad regardless -- which is the bug this is part of fixing.) The way back to a
     tracing after it is added is "Show the tracings in the dataset", which opens it for editing
     with its id attached, so nothing is stranded. */
  if (PAD){
    PAD.rings = []; PAD.pending = []; PAD.stroke = null; PAD.inst = 0;
    PAD_INST_KIND = {}; PAD_INST_COLOUR = {}; padHistReset();
    try { padPaint(); padRings(); } catch (_e){}
  }
  PAD_EDIT_ID = ""; TRACING_BASE_ID = ""; PAD_EDIT_IDS = {};
  tracingRenderList();
  const what=all.length===1
    ?'“'+all[0].name+'”'
    :all.length+' structures — '+all.map(function(t){return t.name;}).join(", ");
  tracingSay((sent+same===all.length
    ?what+' '+(all.length===1?'is':'are')+' in the dataset and in this page’s 3D export. '
     +(same?(same===all.length
        ?(all.length===1?'Nothing had changed since you last added it, so nothing was sent again. '
                        :'Nothing had changed since you last added them, so nothing was sent again. ')
        :same+' of them had not changed, so only the rest were sent again. '):'')
     +'Anybody can open '+(all.length===1?'it':'them')+' from the list at the bottom of this card '
     +'and add to '+(all.length===1?'it':'them')+' — that becomes the next version, with their '
     +'name beside yours, and nothing of this one is deleted.'
    :what+' '+(all.length===1?'is':'are')+' kept here and in your 3D export. '
     +(all.length===1?'It has':'They have')+' NOT reached the dataset yet — sign in with Google '
     +'(the account button, top right) and '+(all.length===1?'it goes':'they go')+' up on '
     +(all.length===1?'its':'their')+' own.')
    +(atFilled?' Filed at the cell centre '+atFilled+' (the cell on screen).':'')
    +(noCell?' '+(noCell===all.length&&all.length===1?'It is':noCell+' of them are')
      +' NOT filed against a cell: there was no nucleus id, root id or cell centre. Open '
      +(noCell===1?'it':'them')+' from the list, type the cell centre and add again.':'')
    +tracingSplitKeepSay(all));
  /* After the card's own sentence, because it appends to it (2026-09-27). */
  tracingNumberBareAfter(all);
  tracingFlushSoon();
  padRemovedDelete(removed, false);
  /* ── AND THE TRACED-OUTLINE INDEX IS NOW OUT OF DATE ────────────────  2026-09-24
     Søren, of a macrophage he had just traced: "This macrophage does not show the whole cell trace
     when opening in Neuroglancer." core/tracedoutlines.js reads that index ONCE, at page load, and
     nothing invalidated it — so the cell name's ↗ was asking a set fetched before this tracing
     existed. The delay is the one every other submission here uses: Apps Script needs a moment to
     append the row before a re-read would see it. Refreshing rather than merely clearing, because
     the filter's Whole cell / Nucleus counts read the same set and should gain this cell too. */
  setTimeout(function(){
    try {
      if (typeof window.tracedKindsRefresh === "function") window.tracedKindsRefresh(true);
      else if (typeof tracedKindSets === "function") tracedKindSets(true);
    } catch (_e){}
  }, 2500);
  /* LAST, and after tracingSay: the offer sits under the card's own sentence about the press, and
     tracingPendingClear() above would have removed it if it had been built first (2026-09-24). */
  try { tracingIdAsk(all); } catch (_e){}
}

/* ── OUTLINING A WHOLE CELL IS IDENTIFYING IT ────────────────────────  2026-09-24
   Søren: "It is tedious that I have to both identify the cell when I input segmentation and then
   afterwards also identify it again."

   The card already asked which cell this is; the answer went into the tracing's row as a label and
   was read by nothing as an identification. So the press now offers to make it one. The one thing
   the card does not know is how sure he is, and that is not a formality — the 1-5 rating is what
   settles a tie between two proposed names in core/panel.js's tally — so it is the one question
   asked. See src/outlining_a_whole_cell_is_identifying_it.py for why each guard below is there. */
var TRACING_ID_OFFER = null;

/* The cell's own coordinate, from the page's table rather than from wherever the pad was: an
   identification is filed at the cell, and the nucleus centre is what every other one carries. */
function tracingIdCoord(t, nid){
  try {
    if (nid && typeof nidToIndex === "function" && typeof NX !== "undefined"){
      var i = nidToIndex(String(nid));
      if (i >= 0) return [NX[i], NY[i], NZ[i]].join(",");
    }
  } catch (_e){}
  return String((t && t.cell_coord) || "");
}

function tracingIdCandidate(t){
  try {
    if (!t || !t.id) return null;
    if (String(t.kind || "").toLowerCase() !== "cell") return null;   // a whole cell, nothing else
    if (t.identified_at) return null;                                 // asked and answered once
    var name = String(t.type || "").trim();
    if (!name || name.toLowerCase() === "traced") return null;
    /* THE PAGE'S OWN GUESS IS NOT HIS CLAIM. */
    if (!TRACING_TYPE_TOUCHED) return null;
    var nuc = String(t.nucleus_id || "").trim(), root = String(t.root_id || "").trim();
    if (!nuc && !root) return null;                                   // nowhere to file it
    if (typeof postReport !== "function") return null;                // no backend on this page
    /* ── AND ONLY WHERE THIS IS A THING THE BACKEND TAKES ──────────────────  2026-09-24
       The page must answer "what is this cell" out of its OWN nucleus tables rather than through
       UJ.cfg.tracing.identityFor. That is a proxy, and it was measured rather than assumed: the two
       tools that answer through the hook are ωJump and χJump — a volume’s nucleus keys and an
       assembly’s key — and neither backend has a `new_identification` to send one to.
       ηJump, βJump and λJump do have one and would be welcome here; they are excluded by the line
       after this instead, because nothing on those pages can say a cell is still unnamed, and
       offering to name a cell somebody has already named is the one thing this must not do. */
    var hook = null;
    try { hook = (UJ && UJ.cfg && UJ.cfg.tracing) ? UJ.cfg.tracing.identityFor : null; } catch (_e){}
    if (typeof hook === "function") return null;
    var id = null;
    try { id = tracingIdentityFor(nuc, root); } catch (_e){ return null; }
    if (!id) return null;                        // the page cannot say; guessing would be worse
    if (String(id.name || "").trim()) return null;   // already named, by somebody or something
    return { t: t, name: name,
             nuc: nuc || String(id.nucleusId || ""), root: root || String(id.rootId || ""),
             coord: tracingIdCoord(t, nuc || id.nucleusId) };
  } catch (_e){ return null; }
}

function tracingIdClear(){
  TRACING_ID_OFFER = null;
  var el = document.getElementById("tracingIdOffer");
  if (el && el.parentNode) el.parentNode.removeChild(el);
}
/* Built here rather than in eight pages' markup: the card's own element list is a contract, and
   this is one panel that appears on a press and goes again. It sits directly under
   #tracingStatus, which is where the sentence about the press is. */
function tracingIdHost(){
  var st = document.getElementById("tracingStatus");
  if (!st || !st.parentNode) return null;
  var el = document.getElementById("tracingIdOffer");
  if (!el){
    el = document.createElement("div");
    el.id = "tracingIdOffer";
    el.style.cssText = "margin-top:8px;padding:8px 10px;border:1px solid var(--accent,#40e28c);"
                     + "border-radius:7px;font-size:12px;line-height:1.45";
    st.parentNode.insertBefore(el, st.nextSibling);
  }
  return el;
}

function tracingIdAsk(all){
  tracingIdClear();
  var cands = (all || []).map(tracingIdCandidate).filter(Boolean);
  if (!cands.length) return;
  var c = cands[0], el = tracingIdHost();
  if (!el) return;
  TRACING_ID_OFFER = { c: c, cert: "" };
  var pills = [1, 2, 3, 4, 5].map(function(n){
    return '<button type="button" class="tid-cert" data-val="' + n + '" style="width:32px;'
         + 'height:32px;border-radius:50%;border:1px solid var(--line,#ccc);background:transparent;'
         + 'color:inherit;font-weight:600;cursor:pointer">' + n + '</button>';
  }).join("");
  el.innerHTML =
      '<div><b>Identify this cell as “' + escHtml(c.name) + '”?</b></div>'
    + '<div style="margin-top:3px">You have outlined the whole of it and nothing is on file for it '
    + 'yet — that name is what the “Which cell is it part of?” box above says. One '
    + 'thing is missing: how sure are you? That rating is what settles it if somebody later '
    + 'proposes a different name.</div>'
    + '<div style="display:flex;gap:6px;align-items:center;margin:7px 0">' + pills
    + '<span style="margin-left:6px;opacity:.75">1 = not sure, 5 = certain</span></div>'
    + '<div style="display:flex;gap:8px;flex-wrap:wrap">'
    + '<button type="button" class="idbtn" id="tracingIdGo" style="width:auto;padding:4px 12px">'
    + 'Identify it</button>'
    + '<button type="button" class="hist-chip" id="tracingIdNo">Not now</button></div>'
    + '<div id="tracingIdSaid" style="margin-top:6px"></div>'
    + (cands.length > 1
        ? '<div style="margin-top:6px;opacity:.75">' + (cands.length - 1) + ' other whole-cell '
          + 'outline' + (cands.length === 2 ? '' : 's') + ' in this press '
          + (cands.length === 2 ? 'is' : 'are') + ' not offered here — one cell at a time, or '
          + 'identify ' + (cands.length === 2 ? 'it' : 'them') + ' from the cell panel as usual.</div>'
        : "");
  [].slice.call(el.querySelectorAll(".tid-cert")).forEach(function(bt){
    bt.addEventListener("click", function(){
      if (!TRACING_ID_OFFER) return;
      TRACING_ID_OFFER.cert = bt.getAttribute("data-val") || "";
      [].slice.call(el.querySelectorAll(".tid-cert")).forEach(function(x){
        var on = x === bt;
        x.style.background = on ? "var(--accent,#40e28c)" : "transparent";
        x.style.color = on ? "var(--on-accent,#000)" : "inherit";
        x.style.borderColor = on ? "var(--accent,#40e28c)" : "var(--line,#ccc)";
      });
      var said = document.getElementById("tracingIdSaid");
      if (said) said.innerHTML = "";
    });
  });
  var go = document.getElementById("tracingIdGo");
  if (go) go.addEventListener("click", tracingIdSubmit);
  var no = document.getElementById("tracingIdNo");
  if (no) no.addEventListener("click", tracingIdClear);
}

function tracingIdSubmit(){
  var o = TRACING_ID_OFFER;
  if (!o) return;
  var said = document.getElementById("tracingIdSaid");
  if (!o.cert){
    if (said) said.innerHTML = '<span style="color:var(--bad,#c33)">Pick how certain you are, '
                             + '1 to 5, before submitting.</span>';
    return;
  }
  var c = o.c, t = c.t;
  var sections = (t.rings || []).length;
  var vol = isFinite(t.volume_um3)
    ? (t.volume_um3 >= 1 ? t.volume_um3.toFixed(2) : t.volume_um3.toFixed(4)) : "";
  /* The row says where the claim came from, in words, before any column is read — the same thing
     tracingRegisterCentre does for an organelle's centre annotation. */
  var comment = "Identified from the whole-cell outline traced on this cell"
    + (sections ? " (" + sections + " contour" + (sections === 1 ? "" : "s")
                + (vol ? ", " + vol + " µm³" : "") + ")" : "")
    + (t.id ? ", structure " + t.id : "") + ".";
  var payload = { type: "new_identification", timestamp: new Date().toISOString(),
                  nucleusId: c.nuc, rootId: c.root, coord: c.coord,
                  identified: (typeof canonSubmitName === "function")
                                ? canonSubmitName(c.name) : c.name,
                  certainty: o.cert,
                  comment: comment,
                  /* No tree was walked, so there is no path. Left empty rather than filled with a
                     sentence: that column means "the questions answered to get here". */
                  path: "",
                  source: "segmentation", fromStructureId: t.id || "" };
  var go = document.getElementById("tracingIdGo");
  if (go){ go.disabled = true; go.textContent = "Identifying…"; }
  var answer = postReport(payload, "Identified — thank you. This cell is now “"
                                   + c.name + "”, credited to you.");
  var landed = function(res){
    if (res && res.ok === false){
      if (go){ go.disabled = false; go.textContent = "Identify it"; }
      if (said) said.innerHTML = '<span style="color:var(--bad,#c33)">It was not recorded — '
                               + 'postReport has said why. Nothing about your outline changed.</span>';
      return;
    }
    /* Remembered on the TRACING, and carried across a re-add, so a second press does not ask again
       (the community index it checks does not refresh for a minute). */
    t.identified_at = new Date().toISOString();
    t.identified_as = payload.identified;
    t.identified_certainty = o.cert;
    try { tracingWrite(TRACINGS_KEPT); } catch (_e){}
    if (go && go.parentNode) go.parentNode.removeChild(go);
    var noBtn = document.getElementById("tracingIdNo");
    if (noBtn && noBtn.parentNode) noBtn.parentNode.removeChild(noBtn);
    if (said) said.innerHTML = "🎉 Identified as “" + escHtml(c.name)
      + "”, certainty " + escHtml(String(o.cert)) + "/5, credited to you. The cell’s name "
      + "changes here in a moment, and anybody who disagrees can propose another — which is why "
      + "the rating matters.";
    TRACING_ID_OFFER = null;
    /* WHAT RENAMES THE CELL. Not a write over the headline: loadCommunityReports is the function
       that promotes a winning community name into #ctHeadline, so this cell is renamed by exactly
       the path an identification made through the guided form renames it by. The delay is the one
       every other submission here uses — Apps Script needs a moment to append the row before a
       GET would see it. */
    setTimeout(function(){
      try {
        var open = (typeof CUR_NUCID !== "undefined") ? CUR_NUCID : null;
        if (typeof loadCommunityReports === "function" && (!open || String(open) === String(c.nuc)))
          loadCommunityReports(c.nuc, (window.CUR_POS || null));
      } catch (_e){}
      try { if (typeof loadClassificationHistory === "function") loadClassificationHistory(c.nuc); }
      catch (_e){}
    }, 2500);
  };
  if (answer === false){ landed({ ok: false }); return; }
  if (answer && typeof answer.then === "function")
    answer.then(landed, function(){ landed({ ok: false }); });
  else landed({ ok: true });
}

/* Returns whether it went. `quiet` is for the automatic flush, which must not fire a sign-in
   prompt at somebody who did not just press anything. */
/* ── AN OUTLINE REGISTERS ITS OWN CENTRE ────────────────────────────────────────  2026-09-18
   Søren: *"When drawing a segmentation of an organelle that does not have an annotation, the
   volumetric center of the segmentation should be registered as an annotation."*

   An ordinary `organelle_location` row, so everything that reads annotations -- the per-cell
   summary, the counts beside the filter, the Master cell list -- sees it without knowing anything
   new. An organelle that has been outlined stops being invisible to half the tool.

   It goes out SILENTLY (his word): noteSaveResult says nothing when it worked and says what the
   server said when it did not, so three organelles in one press cost no extra toasts and a
   deployment that refuses the write still gets to say so. The tracing's own toast announces the
   press already.

   ONLY AN ORGANELLE. A traced cell or nucleus is the cell, not something inside it, and the
   organelle annotations are a list of things inside cells.

   AND ONLY FOR A CELL. An annotation is filed against a nucleus or a root ID; a tracing with
   neither has nowhere to be an annotation OF, and inventing a home for it would put it on whatever
   cell happened to be on screen. */
/* Where a tracing's centre is, as the string the annotation carries, or "" for a tracing that
   has no business having one. Split out of tracingRegisterCentre so that "has this moved?" can be
   asked without posting anything -- the two were one function, which is why the only question
   available was "has anything been pressed?". */
function tracingCentreAt(t){
  try {
    if (!t || !t.rings || !t.rings.length) return "";
    const kind = String(t.kind || "").toLowerCase();
    if (!kind || kind === "cell" || kind === "nucleus") return "";
    if (!window.UJ || !UJ.organellelink) return "";
    if (!String(t.nucleus_id || "") && !String(t.root_id || "")) return "";
    const c = UJ.organellelink.centre(t.rings);
    return (c && c.point) ? c.point.join(",") : "";
  } catch (_e){ return ""; }
}
function tracingRegisterCentre(t){
  try {
    if (!t || !t.rings || !t.rings.length) return false;
    const kind = String(t.kind || "").toLowerCase();
    if (!kind || kind === "cell" || kind === "nucleus") return false;
    if (!window.UJ || !UJ.organellelink) return false;
    const nid = String(t.nucleus_id || ""), rid = String(t.root_id || "");
    if (!nid && !rid) return false;
    const c = UJ.organellelink.centre(t.rings);
    if (!c || !c.point) return false;
    const at = c.point.join(",");
    /* The row explains itself in the sheet before any column is read. */
    const say = "Volumetric centre of the outlined “" + (t.name || kind) + "”"
      + (isFinite(t.volume_um3) ? " (" + (t.volume_um3 >= 1 ? t.volume_um3.toFixed(2)
          : t.volume_um3.toFixed(4)) + " µm³, " + c.sections + " sections)" : "")
      + ", registered from the segmentation rather than placed by hand."
      /* A centroid can fall outside a curved object. It is still where the organelle is; it is not
         a point ON it, and the difference is worth one clause. */
      + (c.inside ? "" : " The centroid lies outside the outline — a curved shape — so "
                       + "this marks where it is rather than a point on it.");
    const payload = { type: "organelle_location",
      timestamp: new Date().toISOString(),
      nucleusId: nid, rootId: rid, coord: at,
      groupId: "centre_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7),
      subIndex: 1, subCount: 1,
      kind: kind, pointA: at, pointB: "",
      identified: t.type || "", path: "", comment: say,
      /* WHERE IT CAME FROM, in columns as well as in words. ensureHeaderColumn on the backend adds
         both by itself, which is how every optional field on that sheet has arrived; a deployment
         older than today simply ignores them and the row is still a correct annotation. */
      source: "segmentation", fromStructureId: t.id || "",
      reporterName: (typeof REPORTER_NAME !== "undefined" && REPORTER_NAME) || "",
      reporterEmail: (typeof REPORTER_EMAIL !== "undefined" && REPORTER_EMAIL) || "",
      credential: (typeof GOOGLE_CREDENTIAL !== "undefined" && GOOGLE_CREDENTIAL) || "" };
    if (typeof noteSaveResult === "function") noteSaveResult(payload);
    else tracingPost(payload);
    /* The panel caches the annotations for a minute; this one should be in the next draw of the
       section it belongs to rather than a minute later. */
    try { if (typeof PANEL_TRACINGS !== "undefined") PANEL_TRACINGS_AT = 0; } catch (_e){}
    return true;
  } catch (e){
    console.warn("[uJump tracing] could not register the centre:", e && e.message);
    return false;
  }
}

/* ── WHAT WAS LAST SENT ──────────────────────────────────────────────────────  2026-09-23
   Søren, on Hesham's rows: "he was able to log it again and again ... It should only be possible to
   log an organelle once and then update the same one if there are changes."

   His structureId never changed -- it was one organelle gaining a version per press, 10 of his 18
   rows carrying nothing new. So this is the fingerprint of a submission as the BACKEND sees it:
   everything that lands in the row, and every contour. NOT the timestamp and NOT the groupId, which
   differ on every press by construction and would make every save look like a change.
   See src/an_unchanged_tracing_is_not_sent_again.py. */
function tracingShareSig(sub){
  try {
    const c = (sub.contours || []).map(function(r){
      return r.z + ":" + r.ringIndex + ":" + (r.points || "");
    }).join("|");
    return [sub.structureId, sub.name, sub.kind, sub.cellType, sub.color,
            sub.nucleusId, sub.rootId, sub.cellCoord, sub.instanceOf, sub.instanceIndex,
            (sub.contours || []).length, c].join("\u0001");
  } catch (_e){ return ""; }
}
/* ── WHAT THE TRACING'S MEASUREMENTS ARE, AT THE MOMENT IT IS SHARED ────────  2026-09-30
   Søren: "I would like that these numbers are saved there, so we can do graphs with them."

   Measured against THE CELL'S OUTLINES THE PAD IS HOLDING, and no others. Not a decision taken
   lightly: the three relational numbers -- nearest organelle, its surface distance, its centroid
   distance -- are about a set, and the cell may have outlines in the dataset that are not on the pad.
   Fetching all of them from Drive on every press would make Add slow for numbers nobody is reading
   yet, so the row carries `measuredSiblings` and the "Measure this cell" button measures against
   everything. A row measured against two siblings is then visibly not a row measured against eleven,
   which is the whole reason that column exists.

   Never throws and never blocks a share: a tracing that cannot be measured is still a tracing. */
function tracingPublishMeasurements(t){
  try {
    if (typeof tracedMeasurements !== "function" || !t || !t.rings || !t.rings.length) return null;
    const key = String(t.nucleus_id || "") + "|" + String(t.root_id || "");
    const as = function(k){
      return { structure_id: k.id, name: k.name || "", kind: k.kind || k.instance_of || "",
               type: k.type || "", instance_index: k.instance_index || "",
               nucleus_id: k.nucleus_id || "", root_id: k.root_id || "", rings: k.rings };
    };
    const list = (TRACINGS_KEPT || []).filter(function(k){
      return k && k.id && k.rings && k.rings.length
          && (String(k.nucleus_id || "") + "|" + String(k.root_id || "")) === key;
    }).map(as);
    /* The tracing being shared may not be in the kept list yet -- a first share puts it there
       afterwards -- and measuring it against a set it is not in would give it no distances at all. */
    if (!list.some(function(k){ return k.structure_id === t.id; })) list.push(as(t));
    const rows = tracedMeasurements(list,
      (typeof window.tracedMeasureOpts === "function") ? window.tracedMeasureOpts()
                                                       : { resNm: [4, 4, 40] }) || [];
    for (let i = 0; i < rows.length; i++){
      if (rows[i].structureId !== t.id) continue;
      const m = {};
      Object.keys(rows[i]).forEach(function(k){ if (k !== "structureId") m[k] = rows[i][k]; });
      return m;
    }
  } catch (_e){}
  return null;
}
/* ── A CELL IS RE-MEASURED WHEN SOMETHING IS ADDED TO IT ─────────────  2026-10-01
   Søren: "do I have to do this constantly or does it do it every time a lysosome is submitted?"

   A tracing carries its own measurements. Its SIBLINGS do not: the nearest organelle, its surface
   distance and its centroid distance are about a SET, and adding a lysosome changes the set. Every
   other organelle in that cell kept the answer it had. So the share schedules this.

   COALESCED -- five organelles added at once are one measurement pass for the cell.
   DELAYED -- Apps Script needs a moment to append the row before a read can see it, the same reason
     refreshUnclassifiedCounts has waited 2.5 s since 2026-08-09. Measuring at once would read an
     index without the new tracing in it and then call it `missing`, which is the alarming half of
     that sentence and would be wrong every single time.
   QUIET -- nothing is said when it works, because nothing happened that anybody asked about. A
     failure is said once, in the card's own line, and names the repair. */
var TRACING_REMEASURE = {}, TRACING_REMEASURE_T = 0, TRACING_REMEASURE_WAIT = 5000;
function tracingRemeasureCell(nuc, root){
  if (typeof window.tracedMeasureCells !== "function") return;
  var nid = String(nuc || ""), rid = String(root || "");
  /* A tracing filed against neither id has no cell to re-measure, and measuring "every tracing
     with no ids" together would invent neighbours for things that share nothing. */
  if (!nid && !rid) return;
  TRACING_REMEASURE[nid + "|" + rid] = { nuc: nid, root: rid };
  if (TRACING_REMEASURE_T) clearTimeout(TRACING_REMEASURE_T);
  TRACING_REMEASURE_T = setTimeout(tracingRemeasureRun, TRACING_REMEASURE_WAIT);
}
async function tracingRemeasureRun(){
  TRACING_REMEASURE_T = 0;
  /* Taken and cleared before the first await, so a share that happens while this is running
     schedules its own pass rather than being dropped into one already half spent. */
  const due = TRACING_REMEASURE; TRACING_REMEASURE = {};
  const keys = Object.keys(due);
  for (let i = 0; i < keys.length; i++){
    const c = due[keys[i]];
    let r;
    try { r = await window.tracedMeasureCells({ nuc: [c.nuc], root: [c.root] }); }
    catch (e){ r = { error: String(e && e.message || e) }; }
    if (r && r.error){
      try { console.warn("[measurements] " + r.error); } catch (_cw){}
      tracingSay("The tracing went up, but its cell\u2019s measurements were not saved \u2014 "
        + r.error + ". \u201cMeasure this cell\u201d on that cell in the list below will do it.",
        true);
      return;
    }
    try { console.log("[measurements] " + (c.nuc || c.root) + ": measured "
          + ((r && r.measured) || 0) + ", saved " + ((r && r.updated) || 0)); } catch (_cl){}
  }
}

function tracingPublish(t,quiet){
  if(!t||!t.rings||!t.rings.length)return false;
  const signedIn=(typeof GOOGLE_VERIFIED!=="undefined"&&GOOGLE_VERIFIED)
                &&(typeof GOOGLE_CREDENTIAL!=="undefined"&&GOOGLE_CREDENTIAL);
  if(!signedIn){
    if(!quiet&&typeof reportGateBlock==="function")reportGateBlock();   // offers the prompt itself
    return false;
  }
  /* ONE POST FOR THE WHOLE TRACING.  2026-09-17
     The geometry no longer goes into the sheet -- the backend writes it to a JSON file in Drive and
     keeps one index row -- so a share is one submission carrying every contour, where it used to be
     one POST per contour. groupId names this act of sharing: it is half of the key the backend
     versions on, and it is in the file's name. */
  const gid="trace_"+Date.now().toString(36)+"_"+Math.random().toString(36).slice(2,7);
  const sub=UJ.tracing.toSubmission(t.rings,{structureId:t.id,name:t.name,kind:t.kind||"",
                                             cellType:t.type,color:t.color,
                                             nucleusId:tracingScoped(t.nucleus_id||""),rootId:t.root_id||"",
                                             cellCoord:t.cell_coord||"",
                                             /* the size goes with it -- Søren, 2026-09-17: "add the
                                                volumes to the data for the cell when submitting" */
                                             instanceIndex:t.instance_index,
                                             instanceOf:t.instance_of,
                                             volumeUm3:t.volume_um3,
                                             volumeMethod:t.volume_method,
                                             volumeTrapezoidUm3:t.volume_trapezoid_um3,
                                             sectionGapNm:t.section_gap_nm,
                                             areaUm2:t.area_um2, areas:t.areas,
                                             /* the shape and the distances, measured the same way
                                                and for the same reason as the volume -- see
                                                tracingPublishMeasurements above */
                                             measurements:tracingPublishMeasurements(t)});
  if(!sub.contours.length)return false;
  /* A MOVE SAYS WHERE FROM (2026-11-10) -- see tracingMoveToCell. Kept on the record until the
     server has taken it, so a move queued while signed out still goes as a move. */
  const moveFrom=t.move_from||TRACING_MOVE_FROM[String(t.id||"")]||"";
  if(moveFrom){ t.move_from=moveFrom; sub.moveFrom=moveFrom; delete TRACING_MOVE_FROM[String(t.id||"")]; }
  t.share_refused="";
  /* NOTHING NEW, NOTHING SENT (2026-09-23). The same test tracingPublish already applies to the
     centre annotation below -- whether it MOVED, not whether anything was pressed -- applied to the
     tracing itself. pending_share is cleared as well, or an unchanged tracing sits in the queue and
     goes out by itself on the next sign-in, which is the same row arriving later instead of now. */
  const sig=tracingShareSig(sub);
  if(sig&&t.shared_sig===sig){
    /* WHY IT DID NOT GO, for the caller (2026-09-23). tracingKeep writes the card's last word from
       `sent === all.length`, and a tracing that was refused as unchanged is not sent -- so pressing
       Add on something already in the dataset answered "It has NOT reached the dataset yet -- sign
       in with Google", which is alarming and the opposite of true. Two reasons not to send, and
       they need different sentences. */
    t.share_nochange=true;
    t.pending_share=false;
    tracingWrite(TRACINGS_KEPT);
    if(!quiet)tracingSay("\u201c"+(t.name||"That tracing")+"\u201d is already in the dataset and "
      +"nothing has changed since, so nothing was sent. Edit the outline or its details and add it "
      +"again to file a new version of it.");
    return false;
  }
  const ok=postReport(Object.assign({timestamp:new Date().toISOString(),groupId:gid},sub),
                      "Tracing added to the dataset \u2014 thank you.");
  if(ok===false)return false;
  t.share_nochange=false;
  t.shared_sig=sig;
  t.pending_share=false;
  t.shared_at=new Date().toISOString();
  /* THE CELL, NOT JUST THIS TRACING (2026-10-01). Scheduled whether or not the backend ends up
     refusing: a refused tracing is simply not in the index, and re-measuring the cell then
     re-confirms the numbers it already had rather than writing anything wrong. Threading a
     cancellation through the refusal promise would buy one avoided read-set and a second place
     for the two paths to disagree. */
  tracingRemeasureCell(t.nucleus_id, t.root_id);
  /* A PROMISE IS NOT A YES, 2026-09-21. λJump, βJump, ηJump and ωJump answer with a promise of
     {ok, error}; the backend can still refuse (a token that lapsed in flight, a deployment that
     does not know the type). A refused tracing goes back on the queue it would otherwise have been
     taken off, so it is sent on the next sign-in, and the card says why it was not. */
  if(ok&&typeof ok.then==="function"){
    ok.then(function(d){
      if(!(d&&d.ok===false)){
        if(t.move_from){ delete t.move_from; }
        tracingCentreAfterYes(t);
        if(typeof padMergeCleanup==="function")padMergeCleanup(t);     // what was merged into it goes (2026-11-27)
        return;
      }
      /* The signature is what says "this is already up there". A refusal means it is not, so it
         goes with the rest or the retry would be declined as an unchanged re-send. */
      t.shared_at=""; t.shared_sig="";
      const err=String(d.error||"the server refused it");
      /* ── SIGNED OUT IS ONE REFUSAL, "NO" IS ANOTHER ────────────────────  2026-11-10
         Hesham: *"it flashed this red error message and prompts me to log in when I'm already
         logged in."* Every refusal was put back on the sign-in queue, labelled "waiting for
         sign-in", and re-sent every four seconds -- to be refused again, with the same red
         message, forever. Only a lapsed sign-in waits for one now. Anything else the server said
         no to is marked as refused, with its reason, and is not sent again by itself. */
      if(/unauthenticated|sign.?in|credential|token/i.test(err)&&!/already in the dataset/i.test(err)){
        t.pending_share=true;
        tracingWrite(TRACINGS_KEPT); tracingRenderList();
        tracingSay("\u201c"+(t.name||"The tracing")+"\u201d did NOT reach the dataset: "+err
          +" It is kept here and goes up on its own once you are signed in.",true);
        tracingFlushSoon();
        return;
      }
      t.pending_share=false; t.share_refused=err;
      /* the one refusal with an obvious remedy: it is on another nucleus in the dataset */
      const m=/on nucleus (\S+?), and this one says nucleus (\S+?)\./.exec(err);
      t.move_offer=(m&&!t.move_from)?m[1]:"";
      tracingWrite(TRACINGS_KEPT); tracingRenderList();
      tracingSay("\u201c"+(t.name||"The tracing")+"\u201d was NOT accepted: "+err
        +(t.move_offer?" If you meant to move it from nucleus "+t.move_offer+" to "+m[2]
          +", press \u201cmove it\u201d beside it in the list.":""),true);
    },function(){});
  }
  /* AFTER the tracing, and only if the tracing went: an annotation pointing at an outline that was
     refused would be a coordinate with nothing behind it. Once per tracing, not once per press, so
     a queued one registers its centre when it finally goes out too.

     ONCE PER PLACE, since 2026-09-19. "Once per tracing" was the intent and `centre_registered`
     the mechanism, but tracingKeep did not carry it and every re-add posted again. It carries it
     now, and the test is whether the centre has MOVED rather than whether anything was pressed:
     an unchanged re-add posts nothing, and an edited outline posts its new centre, which the
     backend files over the old one rather than beside it. */
  /* ONLY AFTER THE SERVER SAID YES (2026-11-10). Hesham's Lysosomes 7 and 12: their moves were
     refused, but the centre was registered at once anyway -- under the NEW nucleus, filed over the
     old point. The outline stayed on the old cell and its centre went to the new one, so the new
     cell listed "logged, not outlined" and the old one an outline with no point. A promise waits
     for the answer; a page whose postReport answers plainly true keeps registering at once. */
  if(!(ok&&typeof ok.then==="function")){ tracingCentreAfterYes(t); if(typeof padMergeCleanup==="function")padMergeCleanup(t); }
  tracingWrite(TRACINGS_KEPT);
  return true;
}
function tracingCentreAfterYes(t){
  const centreNow=tracingCentreAt(t);
  /* A RECORD THAT SAYS REGISTERED BUT NOT WHERE is every tracing kept before today, and treating
     "place unknown" as "moved" would have re-registered all of them at once. So: never registered
     and it has a centre -> register; registered and the place is KNOWN to have changed -> register;
     registered with no place recorded -> leave it alone. The last of those means an old tracing
     edited tomorrow keeps its old point rather than gaining a second, which is the conservative
     direction of the two and the one this whole change is about. Caught by tracingpanelcheck.js,
     whose fourth tracing is exactly that record. */
  const moved=t.centre_registered
    ? !!(t.centre_at&&centreNow&&centreNow!==t.centre_at)
    : !!centreNow;
  if(moved&&tracingRegisterCentre(t)){
    t.centre_registered=true;
    t.centre_at=centreNow;
  }
  tracingWrite(TRACINGS_KEPT);
}

var TRACING_FLUSH_TIMER=null;
function tracingPendingCount(){
  return (TRACINGS_KEPT||[]).filter(function(t){return t&&t.pending_share;}).length;
}
function tracingFlush(){
  if(!tracingPendingCount())return 0;
  var n=0;
  TRACINGS_KEPT.forEach(function(t){ if(t&&t.pending_share&&tracingPublish(t,true))n++; });
  if(n){ tracingWrite(TRACINGS_KEPT); tracingRenderList();
         tracingSay(n+" tracing"+(n===1?"":"s")+" went into the dataset now that you are signed in."); }
  return n;
}
/* POLLED, RATHER THAN HOOKED ONTO THE SIGN-IN. A credential arrives in this file from at least
   three places -- Google One Tap, the account chip's own flow, and a token restored on load -- and
   none of them is one event a card can listen to. The timer exists only while something is waiting
   and stops itself the moment nothing is, so signed in with an empty queue it never runs at all. */
function tracingFlushSoon(){
  if(TRACING_FLUSH_TIMER)return;
  TRACING_FLUSH_TIMER=setInterval(function(){
    if(!tracingPendingCount()){clearInterval(TRACING_FLUSH_TIMER);TRACING_FLUSH_TIMER=null;return;}
    tracingFlush();
  },4000);
}
/* ── THE SHAPE, WHILE IT IS STILL BEING MADE ────────────────────────────────────  2026-09-17
   Søren: *"there should also be a window below to show the 3D structure while it is being
   generated, so the user can get a view of what it looks like. Preferably also with the nucleus and
   root ID meshes as transparent. Perhaps this should be an option, rather than it loading
   immediately if it is slow to load."*

   Three things, and they cost wildly different amounts, which is why they are wired differently:

     THE TRACING is lofted by core/traceloft.js -- a millisecond for a forty-section cell -- so it
     is redrawn after every contour, with no ceremony and no asking.

     THE GHOSTS (the cell's own mesh for the root ID, the nucleus's for the nucleus ID) are
     megabytes over the network. They are fetched ONCE per (root, nucleus) pair, kept, and reused
     for every redraw after that; the checkbox turns them off for anyone who does not want to pay
     for them at all. This is the "perhaps this should be an option" he asked for, and the whole
     panel is behind a button for the same reason.

   IT IS NOT THE EXPORT'S SURFACE, and the panel says so. trace_mesh.py fills each section under the
   even-odd rule and marches cubes over the blend, so it treats a contour inside another as a hole
   and smooths across a skipped section. This lofts. On one closed outline per section -- which is
   what tracing a cell looks like -- they agree about the silhouette and differ in smoothness. */
var PAD3D_ON = false, PAD3D_BUSY = false, PAD3D_AT = 0, PAD3D_SOON = null;
var PAD3D_MESHES = null, PAD3D_KEY = "", PAD3D_NOTE = "";
/* The camera, kept across redraws. Without this, closing a contour snapped the view back to its
   starting angle -- which is exactly the moment somebody has just turned the cell to look at the
   part they are drawing. core/mesh3d.js mutates this object as the pointer drags it, so handing the
   same one back is all it takes. */
var PAD3D_VIEW = { yaw: 0.6, pitch: 0.3, dist: 1.9 };

/* ── WHICH CARD THE PREVIEW BELONGS TO ─────────────────────────────────────────  2026-09-19
   Søren: *"the neuroglancer link paste function needs to have a 3D rendering also, so you can see
   the 3D mesh before committing."*

   THE SAME RULE pad3DRings() BELOW ALREADY USES TO CHOOSE THE CONTOURS -- written once here so the
   picture and the contours in it can never disagree about whose tracing is being shown. The pad
   wins while it has anything on it (pressing "Use these contours" sets TRACING_PENDING but leaves
   the pad open, and the preview should stay where the person is working); a pasted link with no
   pad behind it draws in the paste card. */
function pad3DTarget(){
  if (PAD && PAD.rings && PAD.rings.length) return "pad";
  if (TRACING_PENDING && TRACING_PENDING.rings && TRACING_PENDING.rings.length) return "paste";
  return "pad";
}
function pad3DHosts(){
  return [document.getElementById("tracePad3DHost"),
          document.getElementById("tracingPaste3DHost")].filter(Boolean);
}
function pad3DHost(){
  return document.getElementById(pad3DTarget() === "paste" ? "tracingPaste3DHost"
                                                           : "tracePad3DHost");
}
/* The pad's preview is behind a button and stays behind it. The paste card's draws as soon as there
   are contours, because by then the person has pasted a link and is deciding whether to commit it,
   which is the whole of what was asked for. */
function pad3DWanted(){
  return pad3DTarget() === "paste" ? !!(TRACING_PENDING && TRACING_PENDING.rings
                                        && TRACING_PENDING.rings.length)
                                   : PAD3D_ON;
}
/* "with the cell and nucleus, see-through" under the kept tracings is the PASTED link's preview
   tick; shown only when that preview is the one drawing (2026-09-21, Søren: "What is the purpose
   of the ... tick down there?"). The pad has its own. */
function tracingPasteGhostsSync(){
  var t = document.getElementById("tracingPasteGhosts");
  if (!t) return;
  var l = (t.closest && t.closest("label")) || t;
  l.style.display = (pad3DTarget() === "paste") ? "flex" : "none";
}
function pad3DWantGhosts(){
  var t = document.getElementById(pad3DTarget() === "paste" ? "tracingPasteGhosts"
                                                            : "tracePadGhosts");
  return !!(t && t.checked);
}
/* The paste card has a colour picker of its own, and a preview in a different colour from the swatch
   six lines above it is the tool disagreeing with itself. The pad keeps taking the colour from the
   structure's chip. */
function pad3DTint(inst){
  /* ONLY WHILE THE CARD HAS ONE COLOUR TO GIVE, tightened 2026-09-19. A pasted link can now carry
     three structures, each with its own picker in the naming rows; taking the card's single swatch
     then would paint all three the same and contradict the list above them. */
  if (pad3DTarget() === "paste" && !tracingEachOwn()){
    var m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i
      .exec(String((document.getElementById("tracingColor") || {}).value || ""));
    if (m) return [parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255];
  }
  return padInstTint(inst);
}

/* The contours in hand: the pad's, or a tracing read from a pasted link if the pad is not the way
   it was made. */
function pad3DRings(){
  if (PAD && PAD.rings && PAD.rings.length) return UJ.tracepad.toRings(PAD);
  if (TRACING_PENDING && TRACING_PENDING.rings) return TRACING_PENDING.rings;
  return [];
}

/* A WebGL context per redraw would be a context leak with a browser-enforced limit -- "too many
   active WebGL contexts: oldest context will be lost" is a real message, and the oldest context on
   this page belongs to somebody's cell panel. Asking a canvas for its context again returns the
   SAME one, so this reaches the outgoing panel's context without the renderer having to hand it
   out. */
function pad3DRelease(){
  /* BOTH HOSTS, since 2026-09-19: the preview moves between the pad and the paste card, and a
     canvas left behind in the other one is two things at once -- a live context counting against
     the browser's limit, and a picture of a different tracing sitting under a card that is about
     this one. */
  const here = pad3DHost();
  pad3DHosts().forEach(function(h){
    const cv = h.querySelector("canvas");
    if (cv) try {
      const gl = cv.getContext("webgl") || cv.getContext("experimental-webgl");
      const e = gl && gl.getExtension("WEBGL_lose_context");
      if (e) e.loseContext();
    } catch (_e){}
    if (h !== here) h.innerHTML = "";
  });
}

function pad3DIds(){
  const nuc = (document.getElementById("tracingNucId").value || "").trim();
  const root = (document.getElementById("tracingRootId").value || "").trim();
  return { nuc: nuc, root: root, key: root + "|" + nuc };
}

/* Fetched once per pair of ids and kept. Neither failure is fatal: a cell with no mesh and a
   nucleus with none are both ordinary -- tracing is what you do when the segmentation has missed
   something -- so each is reported in the note and the rest still draws. */
async function pad3DGhostMeshes(){
  const ids = pad3DIds();
  if (PAD3D_MESHES && PAD3D_KEY === ids.key) return PAD3D_MESHES;
  const out = [], notes = [];
  /* core/mesh.js BY ITS OWN NAME FIRST.  2026-09-21. This looked only for a page global `MeshDL`,
     which µJump and δJump define as `const MeshDL = UJ.mesh;` and βJump never has — it calls the
     module UJ.mesh throughout. So the see-through cell could never load on βJump, and the note
     below would then have said there was no ID in a box that had one. */
  const MESH = (window.UJ && UJ.mesh && UJ.mesh.fetchCombinedMesh) ? UJ.mesh
             : ((typeof MeshDL !== "undefined" && MeshDL && MeshDL.fetchCombinedMesh) ? MeshDL : null);
  /* THE PAGE'S OWN READER FIRST (2026-09-22). χJump's cells are assemblies of cb2 fragments
     with their own mesh store; core/mesh.js is loaded there only for its exports and cannot read
     them. See src/the_pad_asks_the_page_for_the_cell_mesh.py. */
  const HOSTMESH = (window.UJ && UJ.cfg && UJ.cfg.tracing && typeof UJ.cfg.tracing.cellMesh === "function")
                 ? UJ.cfg.tracing.cellMesh : null;
  if (HOSTMESH){
    if (ids.root || ids.nuc){
      try {
        const hm = await HOSTMESH(ids.root, ids.nuc, function(msg){
          pad3DNote("fetching the cell\u2019s mesh\u2026 " + (msg || ""));
        });
        if (hm && hm.positions && hm.positions.length) out.push({ what: "cell", mesh: hm });
        else if (!hm || !hm.note) notes.push("the cell has no mesh to draw");
        if (hm && hm.note) notes.push(hm.note);
      } catch (e){ notes.push("the cell\u2019s mesh could not be read: " + String(e && e.message || e)); }
    }
  } else if (ids.root && ids.root !== "0" && MESH){
    try {
      const m = await MESH.fetchCombinedMesh(ids.root, function(f, msg){
        pad3DNote("fetching the cell’s mesh… " + (msg || Math.round((f || 0) * 100) + "%"));
      });
      if (m && m.positions && m.positions.length) out.push({ what: "cell", mesh: m });
      else notes.push("the cell has no mesh to draw");
    } catch (e){ notes.push("the cell’s mesh could not be read: " + String(e && e.message || e)); }
  }
  /* Only where the dataset HAS a nucleus volume. On βJump the box holds a Hoechst blob number,
     and a reader configured with no volume fetches the host's own 404 page as "/info". */
  if (ids.nuc && tracingNucMeshReady()){
    try {
      pad3DNote("fetching the nucleus’ mesh…");
      const n = await UJ.nucmesh.fetchNucleus(ids.nuc);
      if (n && n.positions.length) out.push({ what: "nucleus", mesh: n });
      else notes.push("nucleus " + ids.nuc + " has no mesh in the nuclei volume");
    } catch (e){ notes.push("the nucleus mesh could not be read: " + String(e && e.message || e)); }
  }
  /* SILENCE WAS THE WORST OF THE THREE.  2026-09-20. With both id boxes empty this returned an
     empty list and an empty note, so the preview drew the contours alone and said nothing at all
     about the surroundings the tick above it had just promised. A tick that is on, and a picture
     with nothing in it, and no sentence joining them. */
  if (!out.length && !notes.length)
    notes.push("no cell or nucleus ID in the boxes above, so there is nothing to draw around it \u2014 "
             + "type one in, or open the pad from a cell");
  PAD3D_MESHES = out; PAD3D_KEY = ids.key; PAD3D_NOTE = notes.join("; ");
  return out;
}

/* core/mesh3d.js's renderer: UJ.mesh3dCore where a page keeps its own UJ.mesh3d (χJump), else
   UJ.mesh3d. See src/the_pad_draws_with_the_core_renderer.py. */
function tracingM3D(){
  return (window.UJ && UJ.mesh3dCore && UJ.mesh3dCore.prepare) ? UJ.mesh3dCore : UJ.mesh3d;
}
function pad3DNote(msg){
  const h = pad3DHost();
  if (h) h.innerHTML = '<p class="hint">' + escHtml(msg) + "</p>";
}

async function pad3DDraw(){
  if (!pad3DWanted() || PAD3D_BUSY) return;
  const host = pad3DHost(); if (!host) return;
  const rings = pad3DRings();
  if (!rings.length){
    pad3DNote("Close a contour and the shape appears here.");
    return;
  }
  PAD3D_BUSY = true;
  try {
    const res = (window.UJ && UJ.cfg && UJ.cfg.res) || [4, 4, 40];
    /* ── EACH STRUCTURE ON ITS OWN, IN ITS OWN COLOUR ──────────────────────────────  2026-09-17
       Søren: *"I would like if the different segmented meshes also have different colors in the 3D
       window."* Two things were wrong here and the colour was the visible one. Every contour on the
       pad went into ONE loft, so a contour belonging to number 2 and a contour belonging to number
       3 on the same section were treated as two contours of a SINGLE object and lofted to each
       other across the gap between them — the preview was not three organelles in one colour, it
       was one impossible organelle. Grouping by structure is what makes them separate surfaces;
       painting each in the colour its chip already carries is what he asked for. */
    const byInst = {}, order = [];
    rings.forEach(function(r){
      const k = r.inst || 0;
      if (!byInst[k]){ byInst[k] = []; order.push(k); }
      byInst[k].push(r);
    });
    order.sort(function(a, b){ return a - b; });
    const lofts = [];
    order.forEach(function(k){
      /* One structure failing to loft — a single stray vertex, a contour that is a line — must not
         cost the others their picture. */
      let lg = null;
      try { lg = UJ.traceloft.loft(tracingLoftRings(byInst[k]), res); } catch (_e){ lg = null; }
      if (lg && lg.positions && lg.positions.length) lofts.push({ inst: k, g: lg });
    });
    if (!lofts.length){ pad3DNote("Nothing to draw yet."); PAD3D_BUSY = false; return; }

    let ghosts = [];
    const wantGhosts = pad3DWantGhosts();
    if (wantGhosts) ghosts = await pad3DGhostMeshes();

    /* ONE FRAME FOR EVERYTHING, over the union of every structure and then the cell around them —
       see prepare()'s own comment. Letting each centre on itself would stack two mitochondria on
       top of one another, which looks like a picture and is a lie about where they are. The span is
       opened out when there are ghosts so the surroundings are visible rather than filling the
       view; the tracing is still the subject, and the wheel does the rest. */
    const raw = lofts.map(function(L){
      return tracingM3D().prepare(L.g.positions, L.g.indices, { unitNm: 1 });
    });
    const lo = raw[0].lo.slice(), hi = raw[0].hi.slice();
    raw.forEach(function(q){
      for (let i = 0; i < 3; i++){
        if (q.lo[i] < lo[i]) lo[i] = q.lo[i];
        if (q.hi[i] > hi[i]) hi[i] = q.hi[i];
      }
    });
    const frame = { mid: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2],
                    span: (Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1)
                          * (ghosts.length ? 2.5 : 1) };
    const geos = lofts.map(function(L){
      return tracingM3D().prepare(L.g.positions, L.g.indices, { unitNm: 1, frame: frame });
    });
    /* THE ONE BEING DRAWN IS THE SUBJECT, so the lighting and the wheel favour it — and it is the
       one whose shape you are deciding about right now. The rest are drawn SOLID beside it, not
       see-through: they are traced work, not context, and the see-through tier belongs to the cell
       and the nucleus that surround all of them. */
    let subject = 0;
    lofts.forEach(function(L, i){ if (L.inst === (PAD ? (PAD.inst || 0) : 0)) subject = i; });
    if (geos[subject].empty) subject = 0;
    const geo = geos[subject];
    if (geo.empty){ pad3DNote("Nothing to draw yet."); PAD3D_BUSY = false; return; }
    const siblings = [];
    geos.forEach(function(q, i){
      if (i === subject || q.empty) return;
      /* pad3DTint rather than padInstTint, 2026-09-19: the siblings asked the palette directly,
         which was right while the pad was the only route that could have several structures and
         wrong the moment a pasted link could. */
      siblings.push({ geo: q, tint: pad3DTint(lofts[i].inst), alpha: 1,
                      label: padLoftName(lofts[i]) });
    });

    /* ── WHAT A TRACED STRUCTURE IS CALLED ───────────────────────────────────────  2026-10-04
       Its annotation layer, which on the pad is the organelle: "mitochondrion", "lysosome". Søren,
       on what a shared picture should say: "if there are organelles, then also which organelles."
       The group has carried the name since the layers panel was written; nothing had ever asked it
       for the panel's sake. A layer with no name is left unlabelled rather than called
       "(unnamed layer)" on a picture somebody is about to post. */
    function padLoftName(L){
      var g = (tracingGroups() || []).filter(function(x){ return x.inst === L.inst; })[0];
      var nm = (g && g.layer ? String(g.layer) : "").trim();
      return nm ? (nm.charAt(0).toUpperCase() + nm.slice(1)) : "";
    }
    const drawn = siblings.concat(ghosts.map(function(x){
      return { geo: tracingM3D().prepare(x.mesh.positions, x.mesh.indices,
                                      { unitNm: 1000, frame: frame }),
               /* "cell" or "nucleus", for the panel's own buttons. It was already in hand here and
                  dropped on the way in. 2026-10-03. */
               what: x.what,
               label: x.label || "",
               /* The cell fainter than the nucleus: it is the larger surface and the one you are
                  most often looking THROUGH. */
               alpha: x.what === "cell" ? 0.14 : 0.35,
               /* BLUE MEANS NUCLEUS, here and in the Blender export and in the cell panel --
                  blender/colour_policy.py, 2026-09-08, quoting Søren: "the nucleus always blue",
                  NUC_COLOR #3a72d8. The cell around it is a neutral grey ON PURPOSE: the palette in
                  that policy reserves hues 200-250 for nuclei and 335-25 for vessels, and the
                  blue-grey this used to be sat at hue 222 -- inside the nucleus band, which is
                  exactly the confusion the reservation exists to prevent. */
               tint: x.what === "cell" ? [0.72, 0.72, 0.74]
                                       : (tracingM3D().NUC_TINT || [0.23, 0.45, 0.85]) };
    }));
    pad3DRelease();
    const um = [0, 1, 2].map(function(i){ return (hi[i] - lo[i]) / 1000; });
    const nContours = lofts.reduce(function(n, L){ return n + (L.g.contours || 0); }, 0);
    const nHoles = lofts.reduce(function(n, L){ return n + (L.g.holes || 0); }, 0);
    const zSeen = {};
    rings.forEach(function(r){ zSeen[r.z] = 1; });
    const nSections = Object.keys(zSeen).length;
    let lead = "<b>A preview, not the export’s surface.</b> <span class='hint'>The contours "
      + "lofted section to section — " + nContours + " contour" + (nContours === 1 ? "" : "s")
      + " on " + nSections + " section" + (nSections === 1 ? "" : "s") + ", "
      + um.map(function(v){ return v.toFixed(1); }).join(" × ") + " µm. The Blender export "
      + "fills each section and marches cubes over the stack, which is smoother.</span>";
    /* SAID OUT LOUD WHEN THERE IS ONE, since 2026-09-19. This caption used to end "...and treats a
       contour drawn inside another as a hole", which was the polite way of saying the preview did
       not -- it lofted the inner contour as a second tube. Now both do, and the thing worth saying
       instead is how many the tool found, because a hole it did NOT recognise is the failure a
       tracer needs to catch while the pad is still open. */
    if (nHoles)
      lead += "<br><span class='hint'>" + nHoles + " contour" + (nHoles === 1 ? " is" : "s are")
        + " drawn inside another, and " + (nHoles === 1 ? "is" : "are")
        + " cut out as " + (nHoles === 1 ? "a hole" : "holes") + " — here, in the volume above "
        + "and in the export.</span>";
    if (lofts.length > 1)
      lead += "<br><span class='hint'>" + lofts.length + " structures, each lofted on its own and "
        + "in the colour of its chip above — "
        + lofts.map(function(L){
            return '<span style="display:inline-block;width:8px;height:8px;border-radius:2px;'
              + 'background:' + escHtml(padInstColour(L.inst)) + '"></span> ' + (L.inst + 1); }).join(", ")
        /* "The one you are drawing" is the pad's sentence; on a pasted link nothing is being
           drawn and the subject is simply the first. 2026-09-19. */
        + (pad3DTarget() === "paste" ? ". The first one is the brightest.</span>"
                                     : ". The one you are drawing is the brightest.</span>");
    if (lofts.every(function(L){ return L.g.flat; }))
      lead += "<br><span class='hint'>One section only, so this is a flat outline. Step with "
        + "<b>,</b> or <b>.</b> and go round again to give it a shape.</span>";
    if (ghosts.length)
      lead += "<br><span class='hint'>See-through around it: "
        + ghosts.map(function(d){ return d.what; }).join(" and ") + ".</span>";
    if (PAD3D_NOTE && wantGhosts)
      lead += "<br><span class='hint'>" + escHtml(PAD3D_NOTE) + ".</span>";
    /* ── THE SUBJECT HAS A NAME, AND THE PAD KNOWS THE CELL ──────────────────────────────
       The siblings and the ghosts were labelled from the day the corner block was written and the
       SUBJECT was not — the traced structure, the one thing the picture is of, was the one surface
       that never reached the legend. padLoftName() is sixty lines above.

       And the verdict and the place come off the card's own two fields. #tracingType's title says
       it is "suggested from the nucleus or root ID below, by the same precedence the rest of the
       tool uses: verified, then community-reported, then the MICrONS prediction" — so reading it
       here is reading that precedence rather than inventing a second one. 2026-10-04. */
    var padType = "", padVox = null;
    try {
      var te = document.getElementById("tracingType");
      padType = te && te.value && te.value !== "traced" ? String(te.value) : "";
      var ce = document.getElementById("tracingCellAt");
      var cv = ce && ce.value ? String(ce.value).split(",").map(function(t){
                 return parseInt(t, 10); }) : null;
      if (cv && cv.length === 3 && cv.every(function(n){ return isFinite(n); })) padVox = cv;
      else if (typeof window.tracingNucCentroid === "function"){
        var nc = window.tracingNucCentroid(pad3DIds().nuc);
        if (nc) padVox = [nc.xVox, nc.yVox, nc.zVox];
      }
    } catch (_e){}
    /* ── THE SECTION ON THE PAD, IN THE 3D VIEW ───────────────────────────────────  2026-11-24
       Søren: "Would be cool if you could toggle the current EM view from the tracing pad to show in
       the 3D view." The pad's captured base -- the EM, with the segmentation if it is on, without the
       contours -- as one textured quad: its four corners are the pad's four corners through the
       same toolAt() the clicks use, at the section's depth, in nm as the loft is. Only for the pad's
       own preview: a pasted link has no section open. */
    var planes = [];
    try {
      var emBox = document.getElementById("tracePadEm");
      if (emBox && emBox.checked && pad3DTarget() !== "paste" && PAD && PAD_VIEW && PAD_BASE_READY && PAD_BASE){
        var W = PAD_BASE.width, H = PAD_BASE.height, sc = Math.min(1, 1024 / Math.max(W, H));
        var img = document.createElement("canvas");
        img.width = Math.max(1, Math.round(W * sc)); img.height = Math.max(1, Math.round(H * sc));
        img.getContext("2d").drawImage(PAD_BASE, 0, 0, img.width, img.height);
        var zNm = PAD.z * res[2];
        var corner = function(px, py){ var t = PAD_VIEW.toolAt(px, py); return [t[0] * res[0], t[1] * res[1], zNm]; };
        planes.push({ corners: [corner(0, 0), corner(W, 0), corner(W, H), corner(0, H)], image: img, alpha: 1 });
        lead += "<br><span class='hint'>The EM section on the pad is shown at its depth (section " + PAD.z + ").</span>";
      }
    } catch (_e){ planes = []; }
    tracingM3D().show(host, geo, { lead: lead, ghosts: drawn, view: PAD3D_VIEW, planes: planes,
                                tint: pad3DTint(lofts[subject].inst),
                                label: padLoftName(lofts[subject]),
                                saveName: (padLoftName(lofts[subject]) || "tracing")
                                            .toLowerCase().replace(/[^a-z0-9]+/g, "_"),
                                about: { verdict: padType, atVox: padVox },
                                emptyMessage: "Nothing to draw yet." });
  } catch (e){
    pad3DNote("Could not build the preview: " + String(e && e.message || e));
  }
  PAD3D_BUSY = false;
}

/* Coalesced. Closing a contour, deleting one and dragging a point all ask for a redraw, and a drag
   asks on every frame of it; rebuilding the whole loft each time would make the pad stutter on the
   one gesture that has to stay smooth. */
function pad3DSoon(){
  if (!pad3DWanted()) return;
  if (PAD3D_SOON) return;
  const wait = Math.max(0, 250 - (Date.now() - PAD3D_AT));
  PAD3D_SOON = setTimeout(function(){
    PAD3D_SOON = null; PAD3D_AT = Date.now(); pad3DDraw();
  }, wait);
}

/* ── HOW MUCH OF IT THERE IS ────────────────────────────────────────────────────  2026-09-17
   Søren: *"We need to calculate the organelle volumes also and add the volumes to the data for the
   cell when submitting."*

   core/traceloft.js does the arithmetic -- Cavalieri's estimator over the outlined areas, with the
   even-odd rule so a contour inside another is a hole -- and this half puts the number where it is
   useful: ON THE PAD WHILE DRAWING, because a volume you only see after submitting cannot tell you
   that you have traced one section too few; and on the submission, which is what he asked for.

   THE NUMBER STORED IS THE NUMBER HE SAW. It is measured here and passed into the submission rather
   than recomputed anywhere else, so the figure in the sheet is the one on the screen that persuaded
   him the tracing was finished. A second, independent computation at submission time could differ
   from it by a percent and nobody would ever find out which was which.

   IT IS AN ESTIMATE AND THE PANEL SAYS SO, with the sampling it was made at: a sphere traced every
   fifth section comes back about one percent light (measured in traceloftcheck.js), and a volume
   quoted without the spacing it was sampled at is a number without an error bar. */
function tracingVolumeOf(rings){
  try {
    if (!window.UJ || !UJ.traceloft || !UJ.traceloft.volume) return null;
    var res = (UJ.cfg && UJ.cfg.res) || [4, 4, 40];
    var v = UJ.traceloft.volume(rings || [], res);
    /* ── AND WHAT SHAPE IT IS ──────────────────────────────────────────────  2026-09-30
       Gary: "could you potentially add a circularity metric to the organelles that are being
       segmented... I also want to have the distance from the organelle centroid to the nucleus
       centroid calculated and displayed for each organelle."

       Attached here rather than fetched at each of the four places that render a volume -- two in
       padVolume, two in tracingVolShow, and two of those four lines are identical, which makes
       them a poor thing to anchor an edit on. Riding along means every place that shows a volume
       shows the shape, including the one-line-each rendering when a pad holds several organelles,
       which is where "for each organelle" actually bites. */
    if (v && UJ.traceloft.shape){
      try { v.shape = UJ.traceloft.shape(rings || [], res); } catch (_e){}
    }
    /* And in three dimensions (2026-09-30): sphericity, elongation and flatness come from the
       lofted mesh, which the pad is building for its preview anyway. */
    if (v && UJ.traceloft.shape3d){
      try { v.shape3d = UJ.traceloft.shape3d(rings || [], res); } catch (_e){}
    }
    return v;
  } catch (e){ return null; }
}
/* µm³ at a readable number of digits. An organelle is 0.01 µm³ and a cell is 5,000; one format
   cannot serve both, and rounding a lysosome to "0.0" would be the tool losing the measurement. */
function volFmt(v){
  if (!isFinite(v)) return "?";
  if (v >= 100) return v.toFixed(0);
  if (v >= 1) return v.toFixed(2);
  if (v >= 0.01) return v.toFixed(4);
  return v.toExponential(2);
}
/* Two decimals is the whole useful range of a shape descriptor: they all live in (0, 1] except the
   aspect ratio, and a third digit on a hand-clicked outline is noise being reported as measurement. */
function shapeFmt(v){ return (typeof v === "number" && isFinite(v)) ? v.toFixed(2) : "?"; }
/* How far this organelle's centre is from the cell's nucleus, and which nucleus that was. Returns
   "" when the page cannot answer -- ωJump has no nucleus table, and a cell whose id nobody typed
   has no nucleus to be far from. The hook is window.tracingNucCentroid(nucleusId), which µJump
   defines; see src/the_card_says_what_shape_the_organelle_is.py. */
function tracingNucDistSay(shape){
  try {
    if (!shape || !shape.ok || !shape.centroid) return "";
    if (typeof window.tracingNucCentroid !== "function") return "";
    var el = document.getElementById("tracingNucId");
    var nid = el ? (el.value || "").trim() : "";
    if (!nid) return "";
    var nc = window.tracingNucCentroid(nid);
    if (!nc || !isFinite(nc.xVox)) return "";
    var res = (UJ.cfg && UJ.cfg.res) || [4, 4, 40];
    var dx = (shape.centroid.xVox - nc.xVox) * res[0],
        dy = (shape.centroid.yVox - nc.yVox) * res[1],
        dz = (shape.centroid.zVox - nc.zVox) * res[2];
    var d = Math.sqrt(dx * dx + dy * dy + dz * dz) / 1000;
    return " Its centre is " + d.toFixed(2) + " \u00b5m from the "
      + (nc.from || "nucleus") + ".";
  } catch (e){ return ""; }
}
function tracingShapeSay(shape){
  if (!shape || !shape.ok || !shape.atMaxArea) return "";
  var t = shape.atMaxArea, m = shape.median || {};
  var s = " Widest section: circularity " + shapeFmt(t.circularity)
        + ", aspect ratio " + shapeFmt(t.aspectRatio)
        + ", roundness " + shapeFmt(t.roundness)
        + ", solidity " + shapeFmt(t.solidity) + ".";
  if (shape.sections > 1)
    s += " Median over " + shape.sections + " sections: " + shapeFmt(m.circularity) + " / "
       + shapeFmt(m.aspectRatio) + " / " + shapeFmt(m.roundness) + " / " + shapeFmt(m.solidity) + ".";
  return s + tracingNucDistSay(shape);
}
/* THE SOLID, AND WHICH CONVENTION (2026-09-30). Sphericity has two definitions in common use and
   MorphoLibJ's is Wadell's cubed, so a sentence that just says "sphericity 0.73" is a number
   nobody can line up with FIJI. Both are named. Elongation and flatness replace the 2D aspect
   ratio, which is the whole gain of measuring the solid: a cigar and a pancake look alike in one
   section and score opposite ways round here. */
function tracingShape3dSay(d3){
  if (!d3 || !d3.ok) return "";
  return " In 3D: sphericity " + shapeFmt(d3.sphericityWadell) + " (Wadell) / "
       + shapeFmt(d3.sphericityMorphoLibJ) + " (MorphoLibJ), elongation "
       + shapeFmt(d3.elongation) + ", flatness " + shapeFmt(d3.flatness)
       + (d3.solidity3d !== null && d3.solidity3d !== undefined
            ? ", solidity " + shapeFmt(d3.solidity3d) : "") + ".";
}
/* ── FOLDED BY DEFAULT (2026-11-01, Søren: "This is too much text. We need to collapse it by
   default. Also for unfinished tracings."). The volume-and-shape paragraphs become one summary line
   -- how many structures and their total volume -- that opens to one line per structure (number,
   volume, sections), each of which opens to the full paragraph. What is open stays open while the
   pad redraws: the state is kept by key, because these lines are rebuilt after every change. */
var VOL_OPEN = {}, DRAFT_FOLD_OPEN = false;
function volShort(v){
  if (!v) return "nothing yet";
  if (!v.ok) return v.areaUm2 !== undefined ? volFmt(v.areaUm2) + " \u00b5m\u00b2 on one section" : "nothing yet";
  return volFmt(v.volumeUm3) + " \u00b5m\u00b3 \u00b7 " + v.sections + " section" + (v.sections === 1 ? "" : "s");
}
function volFoldHtml(key, items){
  var tot = 0, n = 0;
  items.forEach(function(it){ if (it.v && it.v.ok){ tot += it.v.volumeUm3; n++; } });
  var open = function(k){ return VOL_OPEN[k] ? " open" : ""; };
  var head = items.length > 1
    ? items.length + " structures" + (n ? " \u00b7 " + volFmt(tot) + " \u00b5m\u00b3 together" : "")
    : "Volume " + volShort(items[0] && items[0].v);
  return '<details class="volfold" data-k="' + key + '"' + open(key) + '><summary style="cursor:pointer">'
    + escHtml(head) + ' <span class="hint">(volume and shape \u2014 click to show)</span></summary>'
    + items.map(function(it, i){
        var k = key + ":" + i;
        var sw = it.colour ? '<span style="display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:4px;background:'
                 + escHtml(it.colour) + '"></span>' : '';
        return '<details class="volfold" data-k="' + k + '"' + open(k) + ' style="margin:2px 0 2px 12px">'
          + '<summary style="cursor:pointer">' + sw + (it.label != null ? '<b>' + escHtml(String(it.label)) + '</b> \u2014 ' : '')
          + escHtml(volShort(it.v)) + '</summary><div style="margin:2px 0 4px 14px">'
          + escHtml(it.v ? tracingVolumeSay(it.v) : "nothing yet") + '</div></details>';
      }).join("") + '</details>';
}
function volFoldWire(el){
  if (!el || el.dataset.foldWired) return;
  el.dataset.foldWired = "1";
  el.addEventListener("toggle", function(ev){
    var d = ev.target; if (d && d.dataset && d.dataset.k) VOL_OPEN[d.dataset.k] = d.open;
  }, true);
}
function tracingVolumeSay(v){
  if (!v) return "";
  if (!v.ok){
    /* One section has no volume, but it still has a shape and a place -- which is the whole of
       what Gary asked for, so it is said here too rather than only once there are two. */
    return v.areaUm2 !== undefined
      ? "Outlined area " + volFmt(v.areaUm2) + " µm² on one section — " + v.reason + "."
        + tracingShapeSay(v.shape)
      : "";
  }
  return "Volume " + volFmt(v.volumeUm3) + " µm³ (Cavalieri, " + v.sections
    + " section" + (v.sections === 1 ? "" : "s") + " every " + Math.round(v.gapNm) + " nm"
    + (v.evenlySpaced ? "" : ", unevenly spaced") + "). "
    + volFmt(v.volumeTrapezoidUm3) + " µm³ between the outermost contours, which is the "
    + "lower bound — the difference is what lies past them."
    + tracingShapeSay(v.shape) + tracingShape3dSay(v.shape3d);
}
/* ── DROP REDUNDANT POINTS, ON THE PAD ───────────────────────────────────────  2026-09-22
   Søren: "I don't see anywhere I can reduce the number of points" -- he was on the pad, and the
   button was in the found panel. The same offer, on the contours he is actually holding. See
   src/the_pad_can_drop_redundant_points_too.py. */
/* Ticking it is a different picture, so the preview is rebuilt. Wired where the button is. */
function padSmoothWire(){
  const el = document.getElementById("tracePadSmoothZ");
  if (!el || el.dataset.wired) return;
  el.dataset.wired = "1";
  el.addEventListener("change", function(){ try { pad3DSoon(); } catch (_e){} });
}
function padThinGain(){
  if (!PAD || !PAD.rings || !PAD.rings.length) return null;
  if (!(window.UJ && UJ.tracing && UJ.tracing.simplifyRings)) return null;
  const r = UJ.tracing.simplifyRings(PAD.rings.map(function(x){
    return { z: x.z, points: x.points };
  }), thinVox("padThinNm"));
  if (!r.before || r.after >= r.before) return null;
  return r;
}
function padThinShow(){
  const btn = document.getElementById("padThin");
  if (!btn) return;
  if (!btn.dataset.wired){ btn.dataset.wired = "1"; btn.addEventListener("click", padThinRun); }
  try { padSmoothWire(); } catch (_e){}
  const row = document.getElementById("padThinNmRow");
  if (row) row.style.display = (PAD && PAD.rings && PAD.rings.length) ? "flex" : "none";
  const nm = document.getElementById("padThinNm");
  if (nm && !nm.dataset.wired){ nm.dataset.wired = "1"; nm.addEventListener("input", padThinShow); }
  const g = padThinGain();
  btn.style.display = g ? "" : "none";
  if (g) btn.textContent = "Drop redundant points (" + g.before.toLocaleString() + " \u2192 "
                         + g.after.toLocaleString() + ")";
}
function padThinRun(){
  const g = padThinGain();
  if (!g){ padSay("There is nothing redundant left to drop."); return; }
  const volBefore = tracingVolumeOf(UJ.tracepad.toRings(PAD));
  /* In place, keeping z and the instance: it is the same contour with fewer vertices on it. */
  PAD.rings.forEach(function(r, i){
    const s = g.rings[i];
    if (s && s.points) r.points = s.points;
  });
  const volAfter = tracingVolumeOf(UJ.tracepad.toRings(PAD));
  padPaint();
  padRings();
  const volSay = (volBefore && volAfter && volBefore.ok)
    ? " The volume is " + tracingVolumeSay(volAfter) + " \u2014 it was "
      + tracingVolumeSay(volBefore) + "."
    : "";
  padSay("Dropped " + (g.before - g.after).toLocaleString() + " redundant point"
    + (g.before - g.after === 1 ? "" : "s") + ": " + g.before.toLocaleString() + " \u2192 "
    + g.after.toLocaleString() + ". No point of the outline moved more than " + g.nm
    + " nm." + volSay
    + " Nothing is shared until you press \u201cUse these contours\u201d.");
}
function padVolume(){
  const el = document.getElementById("tracePadVol");
  if (!el || !PAD) return null;
  const all = UJ.tracepad.toRings(PAD);
  const insts = UJ.tracepad.instances(PAD).filter(function(it){ return it.contours; });
  /* ONE LINE EACH once there are several. A single figure over two mitochondria is the volume of
     no object at all -- it is the sum of two, which is a number nobody asked for and which looks
     exactly like the answer somebody did ask for. */
  volFoldWire(el);
  if (insts.length > 1){
    el.innerHTML = volFoldHtml("pad", insts.map(function(it){
      return { colour: padInstColour(it.inst), label: it.inst + 1,
               v: tracingVolumeOf(all.filter(function(r){ return (r.inst || 0) === it.inst; })) };
    }));
    try { padThinShow(); } catch (_e){}
    return null;
  }
  const v = tracingVolumeOf(all);
  el.innerHTML = v ? volFoldHtml("pad1", [{ colour: null, label: null, v: v }]) : "";
  /* padVolume runs after every close, every delete and every section change, which is every way
     the contours can change -- so the offer follows them without a hook of its own. */
  try { padThinShow(); } catch (_e){}
  return v;
}
/* The same figure beside the button that submits, because that is where it is being decided. A
   tracing that arrived on a pasted link never passed the pad, so it cannot be padVolume's job. */
/* ── DROP REDUNDANT POINTS ───────────────────────────────────────────────────  2026-09-22
   Søren: "OK, if I paste the neuroglancer state in the tracing, will it reduce the number of points
   and make it a polyline?" -- it did not; the simplification was on the way OUT only. He chose a
   button over doing it on paste, so this is the button. See
   src/a_button_drops_the_redundant_points.py.

   It is offered only when a tenth or more of the points would go, and it hides once they have. The
   volume is recomputed and said: "I pressed a button and my cell got smaller" is the one outcome
   this must not have in silence. */
/* The tolerance the boxes hold, in nanometres -- see src/the_tolerance_is_in_nanometres.py. */
function thinNmOf(id){
  try {
    const el = document.getElementById(id);
    const v = el ? parseFloat(el.value) : NaN;
    if (v > 0) return v;
  } catch (_e){}
  try { return UJ.tracing.simplifyDefaultNm(); } catch (_e){}
  return 16;
}
function thinVox(id){
  try { return UJ.tracing.simplifyTolVox(thinNmOf(id)); } catch (_e){ return thinNmOf(id) / 4; }
}
function tracingThinGain(){
  const rings = (TRACING_PENDING && TRACING_PENDING.rings) || null;
  if (!rings || !rings.length) return null;
  if (!(window.UJ && UJ.tracing && UJ.tracing.simplifyRings)) return null;
  const r = UJ.tracing.simplifyRings(rings.map(function(x){ return { z: x.z, points: x.points }; }),
                                     thinVox("tracingThinNm"));
  /* ANY point, not a tenth of them (2026-09-22): a threshold made this a button that is not there
     when it would do something, and a hidden control cannot be argued with. */
  if (!r.before || r.after >= r.before) return null;
  return r;
}
/* ── DROP REDUNDANT SECTIONS ─────────────────────────────────────────────────  2026-09-23
   Søren: "Can we reduce z-layers that are redundant in addition?" A section on the straight line
   between its neighbours adds nothing to the mesh (which bands straight) or to the volume (a
   trapezoid sum over the sections). See src/redundant_sections_can_go_too.py. */
function tracingThinZGain(){
  const rings = (TRACING_PENDING && TRACING_PENDING.rings) || null;
  if (!rings || !rings.length) return null;
  if (!(window.UJ && UJ.traceloft && UJ.traceloft.thinSections)) return null;
  const r = UJ.traceloft.thinSections(rings, { nm: thinNmOf("tracingThinNm") });
  if (!r || r.after >= r.before) return null;
  return r;
}
function tracingThinZShow(){
  const btn = document.getElementById("tracingThinZ");
  if (!btn) return;
  if (!btn.dataset.wired){ btn.dataset.wired = "1"; btn.addEventListener("click", tracingThinZRun); }
  const g = tracingThinZGain();
  btn.style.display = g ? "" : "none";
  if (g) btn.textContent = "Drop redundant sections (" + g.before + " \u2192 " + g.after + ")";
}
function tracingThinZRun(){
  const rings = (TRACING_PENDING && TRACING_PENDING.rings) || null;
  if (!rings || !rings.length) return;
  const g = tracingThinZGain();
  if (!g){ tracingSay("No section lies close enough to the line between its neighbours to drop."); return; }
  const vb = tracingVolumeOf(rings);
  TRACING_PENDING.rings = g.rings.map(function(r){
    return { z: r.z, points: r.points, inst: r.inst || 0 };
  });
  const gs = tracingGroups();
  if (gs){
    const keep = {};
    g.rings.forEach(function(r){ keep[+r.z] = 1; });
    gs.forEach(function(grp){
      grp.rings = (grp.rings || []).filter(function(r){ return keep[+r.z]; });
    });
  }
  const va = tracingVolumeOf(TRACING_PENDING.rings);
  tracingLayersRender();
  tracingVolShow();
  tracingThinShow();
  tracingThinZShow();
  pad3DSoon();
  /* THE STABLE FIGURE, and a word about the other one. volumeTrapezoidUm3 integrates between the
     outermost contours and does not move when sections go; the headline Cavalieri figure gives
     every section a full slab and therefore does. Measured in thinzcheck.js: a cylinder thinned to
     its two ends keeps its trapezoid volume exactly and DOUBLES its Cavalieri one. */
  let volSay = "";
  if (vb && va && vb.ok && va.ok){
    const b0 = vb.volumeTrapezoidUm3, a0 = va.volumeTrapezoidUm3;
    const moved = b0 ? Math.abs(a0 - b0) / b0 : 0;
    volSay = " Between the outermost contours it is " + volFmt(a0) + " \u00b5m\u00b3, was "
           + volFmt(b0) + " (" + (100 * moved).toFixed(2) + "%). The Cavalieri figure above moves "
           + "more, because every remaining section now stands for a wider slab.";
  }
  tracingSay("Dropped " + (g.before - g.after) + " section" + (g.before - g.after === 1 ? "" : "s")
    + ": " + g.before + " \u2192 " + g.after + ". No contour was further than " + g.worstNm
    + " nm from the line between the sections either side of it." + volSay
    + " Nothing is saved until you add it \u2014 read the link again to get every section back.");
}
function tracingThinShow(){
  const btn = document.getElementById("tracingThin");
  if (!btn) return;
  const row = document.getElementById("tracingThinNmRow");
  const any = !!(TRACING_PENDING && (TRACING_PENDING.rings || []).length);
  if (row) row.style.display = any ? "flex" : "none";
  const nm = document.getElementById("tracingThinNm");
  if (nm && !nm.dataset.wired){
    nm.dataset.wired = "1";
    nm.addEventListener("input", tracingThinShow);
  }
  const g = tracingThinGain();
  btn.style.display = g ? "" : "none";
  if (g) btn.textContent = "Drop redundant points (" + g.before.toLocaleString() + " \u2192 "
                         + g.after.toLocaleString() + ")";
  try { tracingThinZShow(); } catch (_e){}
}
function tracingThinRun(){
  const rings = (TRACING_PENDING && TRACING_PENDING.rings) || null;
  if (!rings || !rings.length) return;
  const g = tracingThinGain();
  if (!g){ tracingSay("There is nothing redundant left to drop."); return; }
  const volBefore = tracingVolumeOf(rings);
  /* The INSTANCE goes with the contour: three mitochondria must stay three. */
  const out = [];
  rings.forEach(function(r, i){
    const s = g.rings[i];
    out.push({ z: r.z, points: (s && s.points) || r.points, inst: r.inst || 0 });
  });
  TRACING_PENDING.rings = out;
  /* The ticked layers hold their own copies, or a re-tick would put the old points back. */
  const gs = tracingGroups();
  if (gs){
    gs.forEach(function(grp){
      grp.rings = (grp.rings || []).map(function(r){
        const s = UJ.tracing.simplifyRings([{ z: r.z, points: r.points }]);
        return { z: r.z, points: s.rings[0].points, inst: r.inst };
      });
    });
  }
  const volAfter = tracingVolumeOf(TRACING_PENDING.rings);
  tracingLayersRender();
  tracingVolShow();
  tracingThinShow();
  pad3DSoon();
  const volSay = (volBefore && volAfter && volBefore.ok)
    ? " The volume is " + tracingVolumeSay(volAfter) + " \u2014 it was "
      + tracingVolumeSay(volBefore) + "."
    : "";
  tracingSay("Dropped " + (g.before - g.after).toLocaleString() + " redundant point"
    + (g.before - g.after === 1 ? "" : "s") + ": " + g.before.toLocaleString() + " \u2192 "
    + g.after.toLocaleString() + ". No point of the outline moved more than " + g.nm
    + " nm." + volSay
    + " Nothing is saved until you add it \u2014 read the link again to get every point back.");
}
function tracingVolShow(){
  const el = document.getElementById("tracingVolSay");
  if (!el) return null;
  const rings = (TRACING_PENDING && TRACING_PENDING.rings) || null;
  if (!rings){ el.textContent = ""; return null; }
  /* ONE LINE EACH once there are several, exactly as padVolume does it: a single figure over a cell
     and its nucleus is the volume of no object at all — it is the sum of two, which is a number
     nobody asked for and which looks exactly like the answer somebody did ask for. */
  const insts = tracingEachInsts().filter(function(i){
    return rings.some(function(r){ return (r.inst || 0) === i; });
  });
  volFoldWire(el);
  if (insts.length > 1){
    el.innerHTML = volFoldHtml("found", insts.map(function(i){
      return { colour: padInstColour(i), label: i + 1,
               v: tracingVolumeOf(rings.filter(function(r){ return (r.inst || 0) === i; })) };
    }));
    return null;
  }
  const v = tracingVolumeOf(rings);
  el.innerHTML = v ? volFoldHtml("found1", [{ colour: null, label: null, v: v }]) : "";
  return v;
}
/* The button lives and dies with the volume line, which is the other thing said about the size of
   what is in hand. Wired once, on the first render that finds it. */
function tracingThinWire(){
  const btn = document.getElementById("tracingThin");
  if (!btn || btn.dataset.wired) return;
  btn.dataset.wired = "1";
  btn.addEventListener("click", tracingThinRun);
}

/* ── A DRAFT, SO A TRACING CAN BE PUT DOWN AND PICKED UP ────────────────────────  2026-09-17
   Søren: *"you should be able to save a draft of your progress and continue editing it later
   before submitting."*

   Tracing a cell over forty sections is not one sitting, and until now the only two states were
   "in the page" and "in the dataset": a reload lost everything, and the way to keep work was to
   add a half-finished tracing to the shared record, which is the wrong thing to do with a half-
   finished tracing.

   IT SAVES ITSELF. Every closed contour, every deleted one, every step to another section and every
   field below writes the draft, coalesced to a second or so. A button is kept as well, because
   "did that save?" deserves an answer, but nobody should have to remember it.

   WHAT A DRAFT IS: the contours, the half-drawn one, the section, where the view sits, the zoom and
   the step, everything filled in below, and -- the part that matters when somebody else's tracing
   is being extended -- WHICH TRACING IT IS. Resuming a draft of an edit still adds a version to
   that tracing rather than a new one beside it.

   IT LIVES IN THIS BROWSER, in localStorage, and the bar says so. Nothing is sent: a draft is
   explicitly the state before anything is shared, and putting unfinished geometry in the dataset to
   keep it safe is exactly what this exists to avoid.

   ONE DRAFT, NOT A PILE. Starting a fresh pad while one is kept says so rather than overwriting it
   quietly, and the draft survives until it is resumed, discarded, or replaced by drawing something
   new. A tracing that has been ADDED clears its draft: it is in the dataset, which is a better
   place to continue from -- open it from the list below and it comes back in full. */
/* ── A DRAFT IS ONE OF SEVERAL ─────────────────────────────────────────────────  2026-09-19
   Søren: *"Perhaps we could also keep saved segmentation drafts here somewhere, so they can be
   easily found and continued."*

   There was exactly one. `ujump_tracing_draft_v1` is a single key, so "save a draft" has always
   meant "replace the draft": start on a second organelle and the first was gone, with nothing on
   screen ever having said there was only room for one.

   EVERYTHING GOES THROUGH draftStore. Asked where drafts should live, he chose the dataset --
   following the account between machines -- and that is the next half of this: one Drive file and
   one index row each, mirrored from here. Keeping the reads and writes behind one object is what
   makes that an addition rather than a rewrite, and is why the list is built this way now.

   THE OLD KEY IS READ AND NEVER WRITTEN. A draft saved before today is adopted on first read and
   left exactly where it is -- belt and braces, on the day a tracing was destroyed by a save that
   thought it knew better. */
const TRACING_DRAFTS_KEY = tracingCfg().draftsKey || "ujump_tracing_drafts_v2";
const TRACING_DRAFT_KEY = tracingCfg().draftKey || "ujump_tracing_draft_v1";  // old single slot: read, never written
/* The pen tick's own preference. It was three copies of one literal in the wiring below, which is
   three places to forget when a second tool loads this file. */
const TRACING_PEN_KEY = tracingCfg().penKey || "ujump_tracing_pen_v1";
const TRACING_DRAFTS_MAX = 50;
var TRACING_DRAFT_SOON = null, TRACING_DRAFT_ID = "";

/* ── THE DESTINATION THAT CANNOT BE FULL ───────────────────────────────────────  2026-10-04
   Søren: *"I just lost 2 hours of work."*

   Every place this card keeps a draft can say no. localStorage has a quota and said so. The account
   needs somebody to be signed in and a network to reach. A FILE ON HIS OWN DISK needs neither, has
   no quota this code can exhaust, and is the only one of the three that is still there after the
   tab is closed, the browser updated, the site data cleared.

   SO IT IS WRITTEN WITHOUT BEING ASKED, the moment anything else refuses, and the banner goes up as
   well rather than instead — a programmatic download is a thing a browser may decline silently, so
   the button has to be there whether or not the automatic one landed.

   AND AGAIN AS THE WORK GROWS. The first version wrote one file per draft per page, which would
   have handed him a file from the minute it first failed and lost the hour he drew afterwards.
   Another twenty-five contours or another five minutes and it writes a fresh one. That is a handful
   of files in a long session, which is the right trade against a handful of hours. */
var DRAFT_ALARM_FOR = "", DRAFT_RESCUED = {};
function draftFileName(d){
  return tracingSafeName((d && d.title) || "tracing") + "_draft_"
       + String((d && d.at) || new Date().toISOString()).replace(/[:.]/g, "-") + ".json";
}
function draftToFile(d){
  try {
    tracingSaveBlob(new Blob([JSON.stringify(d)], { type: "application/json" }), draftFileName(d));
    return true;
  } catch (_e){ return false; }
}
function draftRescue(d, why){
  if (!d || !d.id) return;
  var now = Date.now(), n = (d.rings || []).length, was = DRAFT_RESCUED[d.id];
  if (!was || n - was.n >= 25 || now - was.at >= 300000){
    DRAFT_RESCUED[d.id] = { n: n, at: now };
    draftToFile(d);
  }
  draftAlarmShow(d, why);
}
/* IT STAYS UP UNTIL A SAVE WORKS. padSay's line is one sentence in a status row that the next
   thing to happen overwrites — which is what he saw: it "complained some times", and then the pad
   went on looking normal. This does not go away on its own. */
function draftAlarmShow(d, why){
  var el = document.getElementById("tracingDraftAlarm");
  DRAFT_ALARM_FOR = d.id;
  if (!el) return;
  var n = (d.rings || []).length;
  el.style.display = "";
  el.innerHTML =
    "<b>This tracing is not saved.</b> " + escHtml(String(why || "the browser refused it")) + ", so "
    + "the " + n + " contour" + (n === 1 ? "" : "s") + " on the pad "
    + (draftSignedIn() ? "went to your account, but there is no copy in this browser."
                       : "are only on this pad — and you are not signed in, so there is no "
                         + "copy on your account either.")
    + " <b>A file has been downloaded to this machine.</b> Take another whenever you like; the pad "
    + "reopens from it with <i>Open a draft file</i> below."
    + " <button type=\"button\" id=\"tracingDraftFile\" style=\"margin-left:6px\">"
    + "Save this tracing to a file</button>";
  var b = document.getElementById("tracingDraftFile");
  if (b) b.addEventListener("click", function(){
    var now = draftNow() || d;
    DRAFT_RESCUED[d.id] = { n: (now.rings || []).length, at: Date.now() };
    var okFile = draftToFile(now);
    padSay(okFile ? "Written to your downloads folder."
                  : "The browser would not write the file \u2014 use its own Save page as, or sign in.",
           !okFile);
  });
}
function draftAlarmClear(id){
  if (id && DRAFT_ALARM_FOR && String(id) !== String(DRAFT_ALARM_FOR)) return;
  DRAFT_ALARM_FOR = "";
  var el = document.getElementById("tracingDraftAlarm");
  if (el){ el.style.display = "none"; el.innerHTML = ""; }
}
/* ── AND THE TAB DOES NOT CLOSE QUIETLY ────────────────────────────────────────  2026-10-04
   Only while the alarm is up, so this never nags somebody whose work is kept. Browsers show their
   own wording; what matters is that there is a stop between two hours of contours and a reflex
   Ctrl-W. */
try {
  window.addEventListener("beforeunload", function(e){
    if (!DRAFT_ALARM_FOR) return;
    if (!(typeof PAD !== "undefined" && PAD && PAD.rings && PAD.rings.length)) return;
    e.preventDefault(); e.returnValue = ""; return "";
  });
} catch (_e){}

/* ── A SAVE MUST CONTINUE WHAT IT IS WRITING OVER ──────────────────────────────  2026-10-05
   Søren, on two tracings that ended up holding one set of contours: *"There is some problem with
   the nuclei segmentations here."*

   WHAT THE RECOVERED DATA SHOWS. Draft dmuub74uqjeq1kw belongs to nucleus 61360735 and said so
   correctly, all the way through. Its sheet row records 39 contours and 2041 vertices. At
   21:05:22 on 4 October it was written with 47 contours and 1927 vertices — byte-identical to the
   OTHER nucleus's tracing, which the pad was still carrying. The label was right and the rings
   were somebody else's, and every layer below accepted it: the draft, the Drive file, the row.

   SO THE RULE CANNOT BE ABOUT IDENTITY. A guard comparing nucleus ids would have waved this
   straight through, because the id was never wrong. The thing that was wrong is that a save
   REPLACED work instead of continuing it, and that is a question about the contours themselves.

   CONTINUITY, MEASURED. Drawing adds contours and edits them one at a time; between two autosaves
   1.2 s apart, almost every ring is still the ring it was. Swapping 39 for a disjoint 47 is not
   something a hand does. So each ring gets a cheap signature -- its section, its structure, how
   many points it has and where it starts -- and a save that keeps fewer than half of the stored
   draft's rings is not a continuation of it.

   HALF IS DELIBERATELY GENEROUS. Deleting a structure, or thinning a tracing in z, can legitimately
   drop a lot at once; the cost of a false fork is one extra draft in the list, and the cost of a
   false pass is what this is being written about. It triggers on a replacement, not on an edit.

   AND IT FORKS RATHER THAN REFUSING. Søren, asked: *"Fork to a new draft and tell you."* A refusal
   mid-tracing is its own way to lose work -- it stops the drawing and waits to be noticed. A fork
   never blocks and never overwrites: the new contours are kept under a new id, the old draft is
   left exactly as it was, and the list below shows both. Reconciling two drafts is a cheap problem.
   2026-10-05. */
/* ── WHERE A CONTOUR IS, NOT HOW MANY POINTS IT HAS ──────────────────────────────  2026-10-05
   The first version signed a ring by section, structure, POINT COUNT and first point, and
   tracingpanelcheck.js caught it within the hour: "drop the redundant points" rewrites every ring
   on the pad at once, so every signature changed, the overlap fell to nothing and a perfectly
   ordinary simplification forked the draft. A guard that fires on correct work is a guard somebody
   learns to ignore.

   SO A RING IS WHERE IT IS. Its section, its structure, and the centre of its points. Simplifying
   a contour barely moves its centre; dragging a vertex moves it a little; and the thing this is
   built to catch -- another cell's tracing arriving under this draft's id -- is somewhere else
   entirely. Søren's two nuclei sat 26,000 voxels apart in x, which is a hundred micrometres.

   FOUR MICROMETRES OF TOLERANCE, in the voxel units the pad draws in. Wide enough that no edit of
   one contour is mistaken for a replacement, narrow enough that two different cells never look
   like the same one. */
var RING_NEAR = 1000;
function ringAt(r){
  var p = (r && r.points) || [], i, x = 0, y = 0;
  if (!p.length) return null;
  for (i = 0; i < p.length; i++){ x += p[i][0]; y += p[i][1]; }
  return { k: (r.z) + "/" + (r.inst || 0), x: x / p.length, y: y / p.length };
}
function draftKeeps(stored, d){
  var had = [], have = {}, n = 0, kept = 0, i, a, list, j, near;
  ((stored && stored.rings) || []).forEach(function(r){ var q = ringAt(r); if (q){ had.push(q); n++; } });
  if (!n) return { n: 0, kept: 0, ok: true };
  ((d && d.rings) || []).forEach(function(r){
    var q = ringAt(r); if (!q) return;
    (have[q.k] = have[q.k] || []).push(q);
  });
  for (i = 0; i < had.length; i++){
    a = had[i]; list = have[a.k] || []; near = false;
    for (j = 0; j < list.length; j++){
      if (Math.abs(list[j].x - a.x) <= RING_NEAR && Math.abs(list[j].y - a.y) <= RING_NEAR){
        near = true; break;
      }
    }
    if (near) kept++;
  }
  return { n: n, kept: kept, ok: kept * 2 >= n };
}
function draftFork(d, keeps){
  var was = d.id;
  TRACING_DRAFT_ID = "d" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  d.id = TRACING_DRAFT_ID;
  padSay("These contours are not a continuation of the tracing this draft held — "
    + keeps.kept + " of its " + keeps.n + " contour" + (keeps.n === 1 ? "" : "s")
    + " are still here — so they have been kept as a NEW unfinished tracing instead of written "
    + "over it. Nothing was lost: both are in the list below.", true);
  try { console.warn("[tracing] forked " + was + " -> " + d.id
                    + " (kept " + keeps.kept + "/" + keeps.n + ")"); } catch (_e){}
  return d;
}

/* ── A DRAFT IS NEVER ONLY IN A PLACE THAT CAN REFUSE ──────────────────────────  2026-10-04
   Søren, after two hours of a whole-cell tracing went: *"It had complained some times that it did
   not have enough space in the browser to save my draft. I just lost 2 hours of work."*

   THE ACCOUNT COPY WAS GATED BEHIND THE BROWSER COPY. The line was `if (wrote) draftPush(d, false)`
   under a comment that said "the browser first, always: it is the copy that cannot fail". It can
   fail; it told him so, repeatedly; and because it failed, the one copy that would have survived
   the tab closing was never even attempted. A fallback that only runs when the primary succeeded is
   not a fallback.

   THREE THINGS CHANGED, and every one of them is about the moment the browser says no.

     the account      pushed on every save and FORCED when the local write failed, instead of
                      being skipped. The two-minute throttle exists so drawing does not become a
                      Drive write per second; a failed local save is not drawing.
     a file           a .json straight to the disk. Not storage this code manages, not a quota,
                      not an account — the one destination that cannot be full and does not need
                      anyone to be signed in. Offered the instant the browser refuses, and left on
                      screen until it is taken.
     one key each     the whole list used to be re-serialised into a single key on every autosave,
                      so one tracing too big for the quota took the other forty-nine down with it
                      and nothing could be saved at all until something was deleted. Each draft now
                      has its own key and the index is small: a draft that cannot fit fails alone.

   SPLITTING THE OLD BLOB FREES SPACE RATHER THAN USING MORE. The v2 key held every draft; the
   migration writes each one to its own key and then replaces that key with the small index, so a
   browser that was full before is less full afterwards. The index is written LAST and only when
   every draft got somewhere, because an index naming a draft that is not there is worse than an
   old blob. */
function draftKeyFor(id){ return tracingScopedKey(TRACING_DRAFTS_KEY) + "#" + String(id); }

/* How much this origin is holding, in bytes, counting UTF-16 as the browsers do. null when the
   store is the in-memory one, which has no quota to report. */
function draftRoom(){
  var s, i, k, n = 0;
  try {
    s = tracingStore();
    if (typeof s.length !== "number" || typeof s.key !== "function") return null;
    for (i = 0; i < s.length; i++){ k = s.key(i); n += (String(k).length + String(s.getItem(k) || "").length) * 2; }
  } catch (_e){ return null; }
  return n;
}
function draftMB(n){ return (n / 1048576).toFixed(1) + " MB"; }

var draftStore = (function(){
  function keyOf(id){ return draftKeyFor(id); }
  function putOne(d){
    try { tracingStore().setItem(keyOf(d.id), JSON.stringify(d)); return true; }
    catch (_e){ return false; }
  }
  function getOne(id){
    try {
      var d = JSON.parse(tracingStore().getItem(keyOf(id)) || "null");
      return (d && Array.isArray(d.rings)) ? d : null;
    } catch (_e){ return null; }
  }
  function dropOne(id){ try { tracingStore().removeItem(keyOf(id)); } catch (_e){} }
  /* The index carries only what the list on screen shows, so it stays small enough to write even
     when the store is nearly full -- which is exactly when it has to be written. */
  function brief(d){
    return { id: d.id, title: d.title || "", at: d.at || "", n: (d.rings || []).length,
             nucId: d.nucId || "", rootId: d.rootId || "" };
  }
  function writeIndex(list){
    try { tracingStore().setItem(tracingScopedKey(TRACING_DRAFTS_KEY),
                                 JSON.stringify({ v: 3, index: list.map(brief) })); return true; }
    catch (_e){ return false; }
  }
  /* ONE WAY, AND IT FREES SPACE. Returns the list it split out, or null when there was no old
     blob to split.

     ONCE PER PAGE, WHATEVER HAPPENS. On a browser that is ALREADY full -- which is the one this
     was written for -- the per-draft writes fail, the index is not written, and the old blob stays
     exactly where it was. That is the right outcome: readAll still returns the drafts it parsed,
     so nothing is lost. What would be wrong is trying again on every render, several times a
     second, each time serialising every draft afresh. It is attempted once; if it could not be
     done it is left alone until the next load, by which time deleting a draft may have made room. */
  var SPLIT_TRIED = false;
  function splitOldBlob(){
    var raw = null, old = [], wrote = 0;
    try { raw = JSON.parse(tracingStore().getItem(tracingScopedKey(TRACING_DRAFTS_KEY)) || "null"); }
    catch (_e){ return null; }
    if (!raw || !Array.isArray(raw.drafts)) return null;
    old = raw.drafts.filter(function(d){ return d && d.id && Array.isArray(d.rings); });
    if (SPLIT_TRIED) return old;
    SPLIT_TRIED = true;
    old.forEach(function(d){ if (putOne(d)) wrote++; });
    /* Only when every one of them landed. A half-split index would hide the half that did not. */
    if (wrote === old.length) writeIndex(old);
    return old;
  }
  function readAll(){
    var out = [], idx = null, raw;
    try { raw = JSON.parse(tracingStore().getItem(tracingScopedKey(TRACING_DRAFTS_KEY)) || "null"); }
    catch (_e){ raw = null; }
    if (raw && Array.isArray(raw.drafts)){
      out = splitOldBlob() || [];
    } else if (raw && Array.isArray(raw.index)){
      idx = raw.index;
      idx.forEach(function(b){
        var d = getOne(b.id);
        /* A draft named by the index but not on disk is listed from the index alone rather than
           dropped, so somebody can see that it was there and that something ate it. */
        out.push(d || { id: b.id, title: b.title, at: b.at, missing: true,
                        rings: new Array(Math.max(0, b.n | 0)), pending: [] });
      });
    }
    if (!out.length){
      /* MIGRATION, ONE WAY. The single-slot draft becomes the first entry in the list; the old key
         keeps its copy, because nothing good has ever come of a migration that also deletes. */
      try {
        var one = JSON.parse(tracingStore().getItem(tracingScopedKey(TRACING_DRAFT_KEY)) || "null");
        if (one && Array.isArray(one.rings) && one.rings.length){
          if (!one.id) one.id = "migrated";
          if (!one.title) one.title = "Unfinished tracing";
          out = [one];
        }
      } catch (_e2){}
    }
    out.sort(function(a, b){ return String(b.at || "").localeCompare(String(a.at || "")); });
    return out;
  }
  return {
    list: readAll,
    get: function(id){
      var d = getOne(id);
      if (d) return d;
      var m = readAll().filter(function(x){ return x.id === id && !x.missing; });
      return m.length ? m[0] : null;
    },
    put: function(d){
      var list = readAll(), at = -1, i;
      for (i = 0; i < list.length; i++) if (list[i].id === d.id){ at = i; break; }
      /* NOTHING IS DROPPED TO MAKE ROOM. One tracing was lost to a silent overwrite; the answer to
         a full list is not another one. A NEW draft is refused and said so; the ones already in the
         list go on saving. */
      if (at < 0 && list.length >= TRACING_DRAFTS_MAX){
        padSay("There are already " + TRACING_DRAFTS_MAX + " unfinished tracings kept here, so this "
          + "one was not added. Add or discard one below and it will keep itself from then on.",
          true);
        draftRescue(d, "there is no room in the list for another unfinished tracing");
        return false;
      }
      /* A SAVE MUST CONTINUE WHAT IT WRITES OVER. See the block above draftKeeps(): the pad can
         be carrying another tracing's rings while naming this draft correctly, and that is what
         cost the second nucleus its 39 contours. Forked, never refused. 2026-10-05. */
      if (at >= 0){
        var keeps = draftKeeps(list[at], d);
        if (!keeps.ok){ draftFork(d, keeps); at = -1; }
        else list.splice(at, 1, d);
      }
      if (at < 0) list.unshift(d);
      var wrote = putOne(d);
      if (wrote) writeIndex(list);
      /* ── THE ACCOUNT IS TRIED WHETHER OR NOT THE BROWSER TOOK IT ──────────────────────────
         This is the line that cost two hours. It used to read `if (wrote) draftPush(d, false)`,
         so the copy that survives a closed tab was attempted only when the copy that cannot
         survive one had already worked. Forced when the local write failed, because a throttle
         meant for "somebody is drawing" has no business delaying the one remaining copy. */
      draftPush(d, !wrote);
      if (!wrote) draftRescue(d, "this browser is out of storage"
                              + (draftRoom() ? " (it is holding " + draftMB(draftRoom()) + ")" : ""));
      else draftAlarmClear(d.id);
      return wrote;
    },
    drop: function(id){
      var list = readAll().filter(function(d){ return d.id !== id; });
      draftPushDelete(id);
      dropOne(id);
      draftAlarmClear(id);
      return writeIndex(list);
    },
    /* EVERY DRAFT THIS ACCOUNT HAS, from both copies. One kept in both is shown once, preferring
       whichever was updated later — so a draft carried on from the laptop resumes the laptop's
       version rather than a stale copy of it sitting in this browser. */
    all: function(){
      var here = readAll(), seen = {}, out = [];
      here.forEach(function(d){ seen[d.id] = 1; out.push(d); });
      DRAFT_SERVER.forEach(function(s){
        var mine = null, i;
        for (i = 0; i < out.length; i++) if (out[i].id === s.draftId){ mine = out[i]; break; }
        if (!mine){
          out.push({ id: s.draftId, title: s.title, at: s.updated, remote: true,
                     rings: new Array(Math.max(0, s.contours | 0)), pending: [],
                     sections: s.sections, editId: s.editId });
          return;
        }
        mine.alsoRemote = true;
        if (String(s.updated || "") > String(mine.at || "")) mine.staler = s;
      });
      out.sort(function(a, b){ return String(b.at || "").localeCompare(String(a.at || "")); });
      return out;
    }
  };
})();
/* ── THE SERVER COPY ───────────────────────────────────────────────────────────  2026-09-19
   Søren chose drafts kept in the dataset, so they follow the account between machines.

   NOT postReport: that fires Google One Tap and shows an alert when signed out, which is right for
   submitting a report and wrong for an autosave. Signed out this does nothing at all, and that is
   the intended behaviour rather than a degraded one — the card already promises a tracing is kept
   whether or not anybody has signed in.

   THROTTLED, and the number is not arbitrary: the pad autosaves about every 1.2 s while somebody
   draws, and a Drive write per second per tracer is a quota mail. Two minutes, plus every explicit
   save. The backend generator says the same thing at its end, because a throttle enforced in one
   place and assumed in the other is a thing that gets changed in ignorance. */
/* ── WHICH DATASET'S SHEET ───────────────────────────────────────────────────────  2026-09-21
   The backend reads µJump's spreadsheet for any request that does not name a dataset. δJump and
   πJump wrap window.fetch to add one; λJump, βJump and ηJump add it in their own call sites — so a
   read made from THIS file carried none there, and their tracing lists, numbering and account
   drafts were µJump's. Built exactly as core/panel.js's panelDsQS builds it. */
function tracingDsQS(){
  try { if (UJ && UJ.cfg && UJ.cfg.backend && UJ.cfg.backend.ds)
          return "&ds=" + encodeURIComponent(UJ.cfg.backend.ds); } catch (_e){}
  return "";
}
/* The page's postAndRead where it has one; otherwise the same POST, with the dataset in the body,
   answering {ok, error} the way postAndRead does. λJump, βJump and ηJump have no postAndRead, so
   the account-draft save and delete below did nothing there at all. */
function tracingPost(payload){
  if (typeof postAndRead === "function") return postAndRead(payload);
  var p = {};
  for (var k in payload) p[k] = payload[k];
  try { if (!p.ds && UJ.cfg.backend.ds) p.ds = UJ.cfg.backend.ds; } catch (_e){}
  return fetch(REPORT_ENDPOINT, { method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(p) })
    .then(function(r){ return r.text(); })
    .then(function(t){
      var d = null; try { d = JSON.parse(t); } catch (_pe){}
      /* THE REST OF THE ANSWER TOO (2026-09-30). It reduced a success to {ok:true}, which is all
         a tracing needs and throws away what a measurement batch replies -- how many rows it
         updated, and which structureIds it could not find. Merged, so every existing `res.ok`
         reads exactly as before. */
      return (d && (d.ok === true || d.status === "ok")) ? Object.assign({ ok: true }, d)
           : { ok: false, error: (d && d.error) || String(t || "").slice(0, 200) };
    }, function(e){ return { ok: false, offline: true, error: String(e && e.message || e) }; });
}
var DRAFT_PUSH_AT = 0, DRAFT_PUSH_EVERY = 120000, DRAFT_SERVER = [], DRAFT_SERVER_AT = 0;
function draftSignedIn(){
  return !!(typeof GOOGLE_VERIFIED !== "undefined" && GOOGLE_VERIFIED
            && typeof GOOGLE_CREDENTIAL !== "undefined" && GOOGLE_CREDENTIAL && REPORT_ENDPOINT);
}
function draftPush(d, force){
  if (!draftSignedIn() || !d || !d.id) return false;
  if (!force && Date.now() - DRAFT_PUSH_AT < DRAFT_PUSH_EVERY) return false;
  DRAFT_PUSH_AT = Date.now();
  const zs = {}, insts = {};
  (d.rings || []).forEach(function(r){ zs[r.z] = 1; insts[r.inst || 0] = 1; });
  try {
    tracingPost({ type: "tracing_draft", action: "save", credential: GOOGLE_CREDENTIAL,
      draftId: d.id, title: d.title || "", updated: d.at || new Date().toISOString(),
      contours: (d.rings || []).length, sections: Object.keys(zs).length,
      structures: Object.keys(insts).length,
      x: (d.centre && d.centre[0]) || 0, y: (d.centre && d.centre[1]) || 0, z: d.z || 0,
      nucleusId: tracingScoped(d.nucId || ""), rootId: d.rootId || "", editId: d.editId || "",
      draft: JSON.stringify(d) }).then(function(){ draftServerSoon(true); }, function(){});
  } catch (_e){ return false; }
  return true;
}
function draftPushDelete(id){
  if (!draftSignedIn() || !id) return;
  try {
    tracingPost({ type: "tracing_draft", action: "delete",
                  credential: GOOGLE_CREDENTIAL, draftId: id }).then(function(){
      DRAFT_SERVER = DRAFT_SERVER.filter(function(x){ return x.draftId !== id; });
      draftRender();
    }, function(){});
  } catch (_e){}
}
/* The index, which opens no Drive file at the other end. Cheap enough to ask for on sign-in and
   after a push, and not cheap enough to ask for on every render. */
function draftServerSoon(force){
  if (!draftSignedIn()) return;
  if (!force && Date.now() - DRAFT_SERVER_AT < 30000) return;
  DRAFT_SERVER_AT = Date.now();
  fetch(REPORT_ENDPOINT + "?drafts=" + encodeURIComponent(GOOGLE_CREDENTIAL) + tracingDsQS())
    .then(function(r){ return r.json(); })
    .then(function(j){
      if (j && j.ok && j.drafts){ DRAFT_SERVER = tracingInScope(j.drafts); draftRender(); }
    })
    .catch(function(){});
}

/* Which draft the pad is writing to. One per drafting session: a fresh pad starts a new one, and
   resuming adopts the id of the one resumed, so saving updates it rather than growing a second
   copy of the same work every time the autosave fires. */
function draftCurrentId(){
  if (!TRACING_DRAFT_ID)
    TRACING_DRAFT_ID = "d" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  return TRACING_DRAFT_ID;
}
/* What the list calls it, from the boxes already filled in. Asked-for names would be a field
   between somebody and their work, and a list of "Untitled" is a list you still have to open one
   by one -- which is the thing this is for. */
function draftTitleNow(){
  const val = function(id){ const e = document.getElementById(id); return e ? String(e.value || "") : ""; };
  /* ── EVERY STRUCTURE'S OWN KIND, COUNTED ─────────────────────────────────────  2026-10-05
     Søren, with a nucleus and a whole cell on one pad: "it says 2x whole cell mesh". It did, because
     this read the shared #tracingWhat select — which with "name each one separately" ticked shows
     the SELECTED structure's type and nothing about the others — and multiplied it by how many
     structures had contours.

     tracingKindFor(inst) has returned each structure's own kind since separate naming existed, and
     tracingCurrentAll() has used it to file them as separate tracings all along. This was the one
     place still asking the box. With separate naming OFF every structure shares one kind, so the
     old "2 \u00d7 Mitochondrion" comes out of the same arithmetic. */
  const seen = {}, order = [];
  try {
    UJ.tracepad.instances(PAD).filter(function(i){ return i.contours; }).forEach(function(i){
      const w = tracingKindFor(i.inst) || {};
      const nm = String(w.name || "").trim() || "structure";
      if (seen[nm] === undefined){ seen[nm] = 0; order.push(nm); }
      seen[nm]++;
    });
  } catch (_e2){}
  const what = order.map(function(nm){
    return (seen[nm] > 1 ? seen[nm] + " \u00d7 " : "") + nm;
  }).join(" + ");
  const bits = [];
  if (what) bits.push(what);
  const cell = [val("tracingType"), val("tracingNucId")].filter(function(s){ return s; }).join(" ");
  if (cell) bits.push(cell);
  return bits.join(" \u00b7 ") || "Unfinished tracing";
}

/* The one the pad is on, which is what every guard in draftSave is about. */
function draftRead(){ return draftStore.get(draftCurrentId()); }
function draftWrite(d){ draftStore.put(d); }
function draftClear(id){
  draftStore.drop(id || draftCurrentId());
  if (!id || id === TRACING_DRAFT_ID) TRACING_DRAFT_ID = "";
  draftRender();
}

function draftNow(){
  if (!PAD) return null;
  const val = function(id){ const e = document.getElementById(id); return e ? e.value : ""; };
  const found = document.getElementById("tracingFound");
  return { v: 2, id: draftCurrentId(), title: draftTitleNow(), at: new Date().toISOString(),
           /* ── A CONTOUR REMEMBERS WHICH STRUCTURE IT IS ────────────────────  2026-09-17
              Søren: *"When I resumed this segmentation, the second segmentation had the color of
              the first on and said it was empty."* Exactly that: this map wrote {z, points} and
              dropped `inst`, so every contour came back as `r.inst || 0` -- structure one's --
              and structure two, whose contours had just been handed to structure one, was empty.
              The colours and types below were already carried; the one field that says WHICH
              structure a contour belongs to was not. */
           rings: PAD.rings.map(function(r){ return { z: r.z, points: r.points, inst: r.inst || 0 }; }),
           pending: PAD.pending.slice(),
           z: PAD.z, centre: PAD_CENTRE ? PAD_CENTRE.slice() : null,
           mip: val("tracePadMip"), step: val("tracePadStep"),
           editId: PAD_EDIT_ID || "",
           /* Which shared tracing each number is a version of (2026-09-21), or a resumed draft of a
              whole cell would file all but the first as new tracings. */
           editIds: (typeof PAD_EDIT_IDS !== "undefined") ? PAD_EDIT_IDS : {},
           structureId: (TRACING_PENDING && TRACING_PENDING.id) || "",
           /* THE BASE GOES IN THE DRAFT, 2026-09-19. Without it, resuming tomorrow mints a new one
              and every structure after the first is filed as a NEW tracing rather than a version of
              the one it already is -- the same class of fault as the compound ids this fixes. */
           baseId: TRACING_BASE_ID || "",
           used: !!(found && found.style.display !== "none"),
           what: val("tracingWhat"), name: val("tracingName"), type: val("tracingType"),
           color: val("tracingColor"), nucId: val("tracingNucId"), rootId: val("tracingRootId"),
           cellAt: val("tracingCellAt"),
           typeTouched: !!TRACING_TYPE_TOUCHED,
           /* SEVERAL STRUCTURES ARE PART OF THE DRAFT TOO. Resuming with the contours back but the
              colours re-dealt and the types forgotten would be a worse draft than none: the work
              would look restored and quietly be wrong about what each thing is. */
           inst: PAD.inst || 0,
           instColour: PAD_INST_COLOUR, instKind: PAD_INST_KIND,
           eachOwn: tracingEachOwn(),
           /* merges waiting for the save that acts on them (2026-11-27) */
           merges: (PAD && PAD.merges) || [],
           removed: (PAD && PAD.removed) || [] };
}
function draftSave(explicit){
  const d = draftNow();
  if (!d) return null;
  if (!d.rings.length && !d.pending.length){
    /* ── A SAVE MAY NEVER REDUCE KEPT WORK TO NOTHING ──────────────────────────  2026-09-19
       Søren: *"I saved a draft of 3 lysosomes... but then the drawing number started over."*
       He lost all three here. The intent was already right -- "saving it would quietly destroy the
       one already kept" is what the old comment said -- but the guard was `&& !d.used`, and `used`
       only means "the naming block is showing", which padOpen leaves showing. So an empty pad,
       opened at another coordinate, wrote itself over forty-eight contours.

       The guard was about the pad; it should have been about THE DRAFT. An empty pad never
       replaces a draft that has contours in it, whatever else is on screen and whether the save
       was asked for or automatic. `used` keeps its old job underneath, where there is nothing to
       destroy: it is what lets the fields be kept before the first contour is closed. */
    const kept = draftRead();
    if (kept && kept.rings.length){
      if (explicit)
        padSay("Nothing on the pad to save \u2014 so the " + kept.rings.length + " contour"
          + (kept.rings.length === 1 ? "" : "s") + " already kept " + (kept.rings.length === 1
          ? "is" : "are") + " left alone. Resume them from the bar above.", true);
      return null;
    }
    if (!d.used){
      if (explicit) padSay("Nothing to save yet \u2014 close a contour first.", true);
      return null;
    }
  }
  draftWrite(d);
  /* AN EXPLICIT PRESS BEATS THE THROTTLE. Somebody pressing Save draft is saying "make sure", and
     making sure is precisely what the two-minute timer does not do. */
  if (explicit) draftPush(d, true);
  draftRender();
  if (explicit) padSay(!tracingKeepsLocal()
    ? (draftSignedIn()
       ? "Draft saved on your account, so you can carry on later or from another machine. This "
         + "tool keeps no work in the browser itself."
       : "Draft kept on this page only \u2014 this tool keeps no work in the browser. Sign in and "
         + "it is saved to your account; close the page without signing in and it is gone.")
    : draftSignedIn()
    ? "Draft saved \u2014 in this browser and on your account, so you can carry on from another "
      + "machine. The pad reopens where you left it, on the same section."
    : "Draft saved in this browser. Close the page if you like \u2014 the pad reopens where you "
      + "left it, on the same section. Sign in and it is kept on your account too.");
  return d;
}
function draftSoon(){
  if (TRACING_DRAFT_SOON) return;
  TRACING_DRAFT_SOON = setTimeout(function(){
    TRACING_DRAFT_SOON = null;
    try { draftSave(false); } catch (e){}
  }, 1200);
}

function draftWhen(iso){
  try {
    const d = new Date(iso), now = new Date();
    const sameDay = d.toDateString() === now.toDateString();
    return sameDay ? "today at " + d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                   : d.toLocaleString();
  } catch (e){ return "earlier"; }
}
/* ── THE LIST, WHICH IS THE POINT OF THE WHOLE CHANGE ──────────────────────────  2026-09-19
   Søren: *"so they can be easily found and continued."* Found means seeing all of them with enough
   on each row to tell them apart -- what it is, how much of it there is, and when it was left --
   and continued means a Resume on every one rather than only on the last.

   The row for the draft the pad is CURRENTLY writing to says so instead of offering to resume
   itself, which would be a button that appears to do something and does nothing. */
/* -- A RESCUE FILE THAT CANNOT BE REOPENED IS A SOUVENIR -----------------------  2026-10-04
   draftResumeFrom() has always taken a draft OBJECT rather than an id -- the path that fetches one
   from the account needed that -- so a file is a dozen lines on top of it. The draft keeps its own
   id, so carrying on writes back to the same draft rather than growing a second copy of it. */
function draftOpenFile(f){
  var r = new FileReader();
  r.onload = function(){
    var d = null;
    try { d = JSON.parse(String(r.result)); } catch (_e){}
    if (!d || !Array.isArray(d.rings)){
      padSay("That file is not a tracing draft — it should be the .json this card wrote.", true);
      return;
    }
    if (!d.id) d.id = draftCurrentId();
    draftResumeFrom(d);
    padSay(d.rings.length + " contour" + (d.rings.length === 1 ? "" : "s")
      + " back on the pad, from the file.");
  };
  r.onerror = function(){ padSay("That file could not be read.", true); };
  r.readAsText(f);
}
/* ── A DRAFT WITH ITS CONTOURS IN HAND ─────────────────────────  2026-10-05
   The list is an index: a draft that lives on the account carries its counts and not one
   coordinate, which is what makes listing it cheap. Anything that wants the rings has to ask first.

   "Resume it" has always done that, inline. "Save to file" needs exactly the same thing, and a
   second copy of one request is the shape of fault this file has spent the week on -- two
   expressions that agree until one of them is changed. So it is one helper, and both go through it.

   `then` is called with a draft that definitely has rings. It is not called at all when there is
   nothing to call it with, which is the honest answer to "there is no copy of this anywhere I can
   reach". */
function draftWithRings(id, d, then){
  const stale = d && d.staler;
  if ((!d || d.remote || stale) && id && draftSignedIn()){
    padSay("Fetching that tracing from your account\u2026");
    fetch(REPORT_ENDPOINT + "?drafts=" + encodeURIComponent(GOOGLE_CREDENTIAL) + tracingDsQS()
          + "&draftId=" + encodeURIComponent(id))
      .then(function(r){ return r.json(); })
      .then(function(j){
        if (!j || !j.ok || !j.draft){
          padSay("That tracing could not be read from your account"
            + (j && j.error ? ": " + j.error : "") + ".", true);
          return;
        }
        var got = j.draft;
        got.id = id;
        /* Written to this browser as it arrives, so the pad is reading the same copy everything
           else does and a reload does not have to fetch it again. */
        draftStore.put(got);
        then(got);
      })
      .catch(function(e){
        padSay("Could not reach your account to fetch that tracing: "
          + String(e && e.message || e), true);
      });
    return;
  }
  if (!d) return;
  then(d);
}
/* ── AND THE BUTTON THAT PUTS IT THERE ──────────────────────────  2026-10-05
   A file is the one destination with no quota, no sign-in, no deploy and no backend behind it. It
   was written automatically when the browser refused storage and by nothing else, so on the evening
   a whole cell existed in one tab and nowhere else the way to save it was a console command. */
function draftSaveToFile(id){
  const d = id ? draftStore.get(id) : draftRead();
  if (!d && !id){ padSay("There is no unfinished tracing to save.", true); return; }
  draftWithRings(id, d, function(got){
    if (draftToFile(got))
      padSay("Saved to \u201c" + draftFileName(got) + "\u201d \u2014 "
        + ((got.rings || []).length) + " contour"
        + (((got.rings || []).length) === 1 ? "" : "s")
        + ". That file goes back on the pad through \u201cOpen a draft file\u201d below, on any "
        + "machine and with nobody signed in.");
    else
      padSay("That tracing could not be written to a file.", true);
  });
}
function draftRender(){
  /* Wired here rather than where the card is built, because this runs on load whether or not there
     is a draft to list -- and the one moment somebody needs to open a rescue file is when there is
     nothing in the list to show them. Before the early return, for the same reason. */
  var fin = document.getElementById("tracingDraftFileIn");
  if (fin && !fin.getAttribute("data-wired")){
    fin.setAttribute("data-wired", "1");
    fin.addEventListener("change", function(){
      if (fin.files && fin.files[0]) draftOpenFile(fin.files[0]);
    });
  }
  const bar = document.getElementById("tracingDraftBar");
  if (!bar) return;
  const list = draftStore.all();
  if (!list.length){ bar.style.display = "none"; bar.innerHTML = ""; return; }
  const wrap = document.getElementById("tracePadWrap");
  const open = wrap && wrap.style.display !== "none";
  const here = TRACING_DRAFT_ID;
  bar.style.display = "";
  /* FOLDED BY DEFAULT (2026-11-01): the heading is the summary; the one on the pad now is named in it */
  const onPad = list.filter(function(d){ return d.id === here && open; })[0];
  bar.innerHTML = '<details id="tracingDraftFold"' + (DRAFT_FOLD_OPEN ? ' open' : '') + '><summary style="cursor:pointer;font-size:11px;text-transform:uppercase;letter-spacing:.05em;'
      + 'color:var(--mut);margin-bottom:6px">Unfinished tracings'
      + (list.length > 1 ? " (" + list.length + ")" : "")
      + (onPad ? ' <span style="text-transform:none;letter-spacing:0">\u00b7 on the pad now: ' + escHtml(onPad.title || "unfinished tracing") + '</span>' : '')
      + '</summary>'
    + list.map(function(d){
        const zs = {};
        (d.rings || []).forEach(function(r){ zs[r.z] = 1; });
        const nz = Object.keys(zs).length;
        const mine = d.id === here && open;
        return '<div class="row" style="gap:8px;align-items:baseline;flex-wrap:wrap;'
            + 'margin-bottom:4px">'
          + '<span style="flex:1 1 200px;min-width:0;font-size:13px'
            + (mine ? ';color:var(--accent)' : '') + '">' + escHtml(d.title || "Unfinished tracing")
            + (d.editId ? ' <span class="hint">(a version of one already in the dataset)</span>' : '')
            + '</span>'
          + '<span class="hint" style="flex:0 0 auto">' + (d.rings || []).length + ' contour'
            + ((d.rings || []).length === 1 ? '' : 's')
            + (d.remote ? ' on ' + (d.sections || 0) + ' section' + ((d.sections || 0) === 1 ? '' : 's')
                        : ' on ' + nz + ' section' + (nz === 1 ? '' : 's'))
            + ', ' + escHtml(draftWhen(d.at))
            /* SAID, NOT ASSUMED: a draft that is only on the account has to be fetched before it
               can be drawn, and one that is newer there than here would otherwise resume as a
               stale copy without a word. */
            + (d.remote ? ' \u00b7 on your account' : (d.staler ? ' \u00b7 a newer one is on your account'
                                                              : '')) + '</span>'
          + (mine
              ? '<span class="hint" style="flex:0 0 auto">on the pad now</span>'
              : '<button type="button" class="hist-chip draftres" data-id="' + escHtml(d.id) + '">'
                + 'Resume it</button>')
          /* BEFORE Discard, and on every row including one that is only on the account —
             that one has no contours in the index and is fetched first. 2026-10-05. */
          + '<button type="button" class="hist-chip draftfile" data-id="' + escHtml(d.id) + '" '
            + 'title="Write this unfinished tracing to a .json file. No quota, no sign-in — and '
            + 'it comes back through “Open a draft file” below.">Save to file</button>'
          + '<button type="button" class="hist-chip draftdrop" data-id="' + escHtml(d.id) + '">'
            + 'Discard</button>'
          + '</div>';
      }).join("") + '</details>';
  const fold = document.getElementById("tracingDraftFold");
  if (fold) fold.addEventListener("toggle", function(){ DRAFT_FOLD_OPEN = fold.open; });
  [].slice.call(bar.querySelectorAll(".draftres")).forEach(function(b){
    b.addEventListener("click", function(){ draftResume(b.dataset.id); });
  });
  [].slice.call(bar.querySelectorAll(".draftfile")).forEach(function(b){
    b.addEventListener("click", function(){ draftSaveToFile(b.dataset.id); });
  });
  [].slice.call(bar.querySelectorAll(".draftdrop")).forEach(function(b){
    b.addEventListener("click", function(){
      const d = draftStore.get(b.dataset.id);
      /* Asked, because this is the one button here that destroys work and there is no undo for it
         -- and it names the one being discarded, now that there is more than one to confuse. */
      if (window.confirm("Discard \u201c" + ((d && d.title) || "this unfinished tracing")
        + "\u201d? It has not been added to the dataset, and this cannot be undone."))
        draftClear(b.dataset.id);
    });
  });
}

function draftResume(id){
  /* THE ID IS ADOPTED, not replaced: saving from here on updates the draft that was resumed rather
     than growing a second copy of the same work on the next autosave. */
  const d = id ? draftStore.get(id) : draftRead();
  /* ── FETCHED FIRST, WHEN IT IS NOT IN THIS BROWSER ─────────────────────────────  2026-09-19
     The index carries the counts but not a single coordinate, which is what makes listing cheap;
     a draft started on another machine therefore has to be asked for before it can be drawn. The
     same route brings back a NEWER server copy of one that is also here, so carrying on from the
     laptop on the desktop resumes the laptop's version. */
  draftWithRings(id, d, function(got){
    /* ADOPTED HERE AND NOT IN THE HELPER: saving a draft to a file must not make it the one the pad
       is about to write over. The fetch is shared; what each button does with what comes back is
       not. */
    TRACING_DRAFT_ID = got.id || id || TRACING_DRAFT_ID;
    draftResumeFrom(got);
  });
}
/* The half that puts a draft on the pad, split out so it can be reached both by the local path
   above and by the one that had to fetch first. */
function draftResumeFrom(d){
  if (!d) return;
  /* Restored before anything else looks at it: a draft written before this existed has none, and
     "" means the next add mints one, which is what used to happen every time. */
  TRACING_BASE_ID = d.baseId || "";
  TRACING_DRAFT_ID = d.id || draftCurrentId();
  if (!UJ.emtiles.configured())
    UJ.emtiles.configure(tracingSources());
  PAD = UJ.tracepad.create();
  /* inst: the other half of the fix in draftNow() above. A draft written before this existed has
     no inst on its contours, and `|| 0` puts all of them on structure one -- which is what it
     honestly knows, rather than guessing a split that was never written down. */
  PAD.rings = (d.rings || []).map(function(r){
    return { z: Math.round(r.z), inst: Math.max(0, Math.round(r.inst || 0)),
             points: (r.points || []).map(function(p){ return [Math.round(p[0]), Math.round(p[1])]; }) };
  });
  PAD.pending = (d.pending || []).map(function(p){ return [Math.round(p[0]), Math.round(p[1])]; });
  padHistReset();
  PAD.z = Math.round(d.z || (PAD.rings[0] && PAD.rings[0].z) || 0);
  PAD_CENTRE = (d.centre && d.centre.length === 3) ? d.centre.slice() : [0, 0, PAD.z];
  PAD_CENTRE[2] = PAD.z;
  PAD_VIEW = null; PAD_BASE_READY = false;
  PAD_EDIT_ID = d.editId || "";
  PAD_EDIT_IDS = (d.editIds && typeof d.editIds === "object") ? d.editIds : {};
  PAD.merges = Array.isArray(d.merges) ? d.merges : [];
  PAD.removed = Array.isArray(d.removed) ? d.removed : [];
  const set = function(id, v){ const e = document.getElementById(id); if (e && v) e.value = v; };
  set("tracePadMip", d.mip); set("tracePadStep", d.step);
  set("tracingWhat", d.what); set("tracingName", d.name); set("tracingType", d.type);
  set("tracingColor", d.color); set("tracingNucId", d.nucId); set("tracingRootId", d.rootId);
  set("tracingCellAt", d.cellAt);
  TRACING_TYPE_TOUCHED = !!d.typeTouched;
  PAD_INST_COLOUR = d.instColour || {};
  PAD_INST_KIND = d.instKind || {};
  const eachBox = document.getElementById("tracingEachOwn");
  if (eachBox) eachBox.checked = !!d.eachOwn;
  if (d.inst) UJ.tracepad.setInstance(PAD, d.inst);
  const nameRow = document.getElementById("tracingNameRow");
  if (nameRow) nameRow.style.display = (d.what === "__other") ? "" : "none";
  document.getElementById("tracePadWrap").style.display = "";
  padDraw();
  if (d.used && PAD.rings.length){
    TRACING_PENDING = { rings: UJ.tracepad.toRings(PAD), id: d.structureId || undefined };
    document.getElementById("tracingFound").style.display = "";
    tracingEachRender(true);
  }
  draftRender();
  tracingSay("Draft resumed \u2014 " + PAD.rings.length + " contour"
    + (PAD.rings.length === 1 ? "" : "s") + " back on the pad, on section " + PAD.z + ". "
    + (d.editId ? "It is a version of a tracing already in the dataset, and adding it stays that."
                : "Nothing has been shared yet; it goes into the dataset when you add it."));
}

/* ── THE DATASET'S TRACINGS, AND ADDING TO ONE ──────────────────────────────────  2026-09-17
   Søren: *"other people should be able to add to it or edit it."*

   The index is one sheet scan on the backend and opens no Drive files, so listing is cheap enough
   to do on a button press; only the tracing you choose to open is fetched. Opening one puts its
   contours in the pad as ordinary contours -- every one of them movable, deletable, extendable,
   because they are the same kind of thing the pad makes -- and keeps its structureId, so adding it
   again is the NEXT VERSION of that tracing rather than a rival to it. Nothing is overwritten: the
   older file and the older row both stay. */
var TRACING_SHARED = [], PAD_EDIT_ID = "", TRACING_INDEX_AT = 0;

/* THE INDEX, FETCHED QUIETLY, because the numbering needs it before he presses anything.
   ?tracings=1 is one sheet scan and opens no Drive files -- that is what the Drive split bought --
   so this is cheap enough to do when the pad opens, and a minute's cache keeps it to one request
   per session of work. It fails silently: with no index, tracingNextIndex() starts at 1 and says
   so, which is a label to fix rather than work lost. */
/* ── ONE READ OF THE INDEX, SHARED BY EVERYONE WHO WANTS IT ──────────────────  2026-09-23
   Søren: "The loading of the tracings in the dataset is really slow." Measured against his backend
   before changing anything: ?tracings=1 is 3.6 s warm and 27.7 s cold, ONE request, 13 kB -- and
   ?whoami=1, which returns three statements into doGet, is 11.3 s cold, so most of the cold cost is
   Apps Script starting a container rather than this query. There was no fan-out to remove.

   What was slow was waiting for it twice. This function fetched the index when the pad opened and
   tracingBrowse() fetched the identical URL again on every press, ignoring both the answer and this
   cache. So there is one fetch now, and whoever asks while it is in the air waits on the SAME
   promise instead of starting another. See src/the_dataset_list_does_not_wait_for_what_it_has.py. */
var TRACING_INDEX_WAIT = null;
function tracingIndexFetch(){
  if (typeof REPORT_ENDPOINT === "undefined" || !REPORT_ENDPOINT)
    return Promise.reject(new Error("this page has no backend configured"));
  if (TRACING_INDEX_WAIT) return TRACING_INDEX_WAIT;
  TRACING_INDEX_WAIT = fetch(REPORT_ENDPOINT + "?tracings=1" + tracingDsQS())
    .then(function(r){ return r.json(); })
    .then(function(d){
      /* An older deployment answers this route with something else entirely. Saying so beats
         quietly keeping an empty list and reporting "nothing has been traced yet". */
      if (!d || !Array.isArray(d.tracings))
        throw new Error("the backend did not answer with a list of tracings");
      TRACING_SHARED = tracingInScope(d.tracings);
      TRACING_INDEX_AT = Date.now();
      tracingReconcileKept();
      TRACING_INDEX_WAIT = null;
      return TRACING_SHARED;
    }, function(e){
      /* NOT cached as an attempt. The old code stamped the clock BEFORE fetching, so one failed
         request left the index un-asked for the minute after the backend came back. */
      TRACING_INDEX_WAIT = null; TRACING_INDEX_AT = 0;
      throw e;
    });
  return TRACING_INDEX_WAIT;
}
/* THE INDEX, FETCHED QUIETLY, because the numbering needs it before he presses anything. Cheap
   enough to do when the pad opens, and a minute's cache keeps it to one request per session of
   work. It fails silently: with no index, tracingNextIndex() starts at 1 and says so, which is a
   label to fix rather than work lost. */
function tracingIndexSoon(){
  if (typeof REPORT_ENDPOINT === "undefined" || !REPORT_ENDPOINT) return;
  if (Date.now() - TRACING_INDEX_AT < 60000) return;
  try { tracingIndexFetch().catch(function(){}); } catch (e){}
}

/* ── "IN THE DATASET" IS CHECKED AGAINST THE DATASET ───────────────────────  2026-09-21
   Søren's three lysosomes on πJump all said "in the dataset"; the dataset had one (the backend lost
   two rows to a race on a new tab -- backend/src_a_new_tab_is_made_once.py). Whenever the dataset's
   list is read, a kept tracing marked as in it that the list does not have goes back on the queue
   and is sent again. One sent in the last minute is left alone: its row may not be readable yet. */
function tracingReconcileKept(){
  var have = {};
  (TRACING_SHARED || []).forEach(function(t){ if (t && t.structureId) have[String(t.structureId)] = 1; });
  var now = Date.now(), back = [];
  (TRACINGS_KEPT || []).forEach(function(t){
    if (!t || !t.id || t.pending_share || have[String(t.id)]) return;
    var at = Date.parse(t.shared_at || "");
    if (isFinite(at) && now - at < 60000) return;
    t.pending_share = true; t.shared_at = ""; back.push(t);
  });
  if (!back.length) return 0;
  tracingWrite(TRACINGS_KEPT); tracingRenderList();
  tracingSay(back.map(function(t){ return "\u201c" + (t.name || "a tracing") + "\u201d"; }).join(", ")
    + (back.length === 1 ? " was" : " were") + " marked as in the dataset, and the dataset does not have "
    + (back.length === 1 ? "it" : "them") + ". Sending " + (back.length === 1 ? "it" : "them")
    + " again \u2014 signed in, that happens now.", true);
  tracingFlushSoon();
  return back.length;
}

async function tracingBrowse(){
  const host = document.getElementById("tracingShared");
  if (!host) return;
  if (typeof REPORT_ENDPOINT === "undefined" || !REPORT_ENDPOINT){
    host.innerHTML = '<p class="hint">This page has no backend configured, so there is nothing to '
      + "read yet.</p>";
    return;
  }
  /* ── WHAT IS IN HAND GOES UP FIRST ─────────────────────────────────────────────  2026-09-23
     This used to overwrite the panel with "Reading the dataset’s tracings…" and then fetch the
     same URL tracingIndexSoon() had already fetched when the pad opened -- so every press cost a
     blank panel and 3 to 27 seconds for data the page was holding. The rows go up now and the
     refresh happens behind them; the list is replaced only once newer data has actually arrived. */
  const had = (TRACING_SHARED || []).length;
  if (had) tracingRenderShared();
  else host.innerHTML = '<p class="hint">Reading the dataset’s tracings… one request, a few '
    + "seconds — and up to half a minute if the backend has been idle and has to start up "
    + "again. Measured at 3.6 s warm and 27.7 s cold on 2026-09-23.</p>";
  const at = TRACING_INDEX_AT;
  try {
    await tracingIndexFetch();
    tracingRenderShared();
  } catch (e){
    const why = escHtml(String(e && e.message || e));
    if (had){
      /* A LIST ALREADY UP IS NOT BLANKED. Measured in datasetlistcheck.js before this went in: a
         failed refresh turned ten rows into an error page, throwing away data that was in the
         browser the whole time. The note goes ABOVE the rows, where he is already looking, and says
         how old they are -- "could not refresh" over a list read ten minutes ago is true and
         useful; an empty panel is neither. */
      tracingRenderShared();
      host.insertAdjacentHTML("afterbegin",
        '<p class="hint" style="color:var(--bad)">Could not refresh the list: ' + why
        + ". These are the tracings as they were read "
        + (at ? escHtml(draftWhen(new Date(at).toISOString())) : "earlier") + ".</p>");
    } else {
      host.innerHTML = '<p class="hint" style="color:var(--bad)">Could not read them: ' + why
        + ". If the backend has not been redeployed since 2026-09-17 it does not answer this "
        + "question yet.</p>";
    }
  }
}

/* ── THE DATASET'S TRACINGS, BY CELL ─────────────────────────────────────────  2026-09-21
   The same grouping as the kept list, with three things for the whole cell: open all of it in the
   pad, in Neuroglancer, or as a zip. Groups newest first -- the cell somebody is working on now is
   the one most likely to be wanted -- and inside a cell by kind and number, so Lysosome 1, 2, 3
   read in order. See src/the_tracings_group_by_cell.py. */

/* ── RUNNING A MEASUREMENT, AND SAYING WHAT HAPPENED ────────────────────  2026-09-30
   The progress goes on the button, which is where the eye already is, and the sentence afterwards
   says three numbers: how many were measured, how many rows the sheet updated, and -- the
   interesting one -- how many structures the sheet had no row for. That last is the only thing this
   button can discover that nothing else can: a page and a sheet disagreeing about what exists. */
async function tracingMeasureRun(btn, go, sayEl){
  if (!btn) return;
  const was = btn.innerHTML, wasDis = btn.disabled;
  btn.disabled = true;
  const say = function(m){
    btn.textContent = m;
    if (sayEl) sayEl.textContent = "";
  };
  let r;
  try { r = await go(say); }
  catch (e){ r = { error: String(e && e.message || e) }; }
  btn.innerHTML = was; btn.disabled = wasDis;
  let msg;
  if (r && r.error){
    msg = "Nothing was saved \u2014 " + r.error + ".";
    if (r.updated) msg = r.updated + " row" + (r.updated === 1 ? "" : "s") + " had been saved "
                       + "before it stopped. Then: " + r.error + ".";
  } else if (!r || !r.measured){
    msg = "There was nothing to measure \u2014 no outline could be read.";
  } else {
    msg = "Measured " + r.measured + " outline" + (r.measured === 1 ? "" : "s")
        + " and saved " + r.updated + " row" + (r.updated === 1 ? "" : "s") + " to the sheet.";
    if (r.missing && r.missing.length)
      msg += " " + r.missing.length + " had no row in the sheet to write to ("
           + r.missing.slice(0, 3).join(", ") + (r.missing.length > 3 ? ", \u2026" : "")
           + ") \u2014 which means the sheet and this page disagree about what exists.";
    if (r.capped) msg += " " + r.capped + " outline" + (r.capped === 1 ? "" : "s")
                       + " were left unread because of the per-cell read cap.";
  }
  if (sayEl) sayEl.textContent = msg;
  if (typeof tracingSay === "function") tracingSay(msg);
}
/* ── WHAT ONE SPLIT OUTLINE READS AS ───────────────────────  2026-10-08
   One sentence, in one place, so the row in the dataset list, the warning on the cell panel and
   anything later all say the same thing about the same number. "" when the outline is one piece.
   See src/one_tracing_that_is_really_two.py. */
function tracingSplitSay(st, resNm){
  var s;
  try {
    s = UJ.tracing.splitOf((st && (st.rings || st)) || [],
                           resNm || (window.UJ && UJ.cfg && UJ.cfg.res) || null);
  } catch (_e){ return ""; }
  return tracingSplitWords(s);
}
function tracingRenderShared(){
  tracingIconStyle();
  const host = document.getElementById("tracingShared");
  if (!host) return;
  if (!TRACING_SHARED.length){
    host.innerHTML = '<p class="hint">Nothing has been traced into the dataset yet. Yours would be '
      + "the first.</p>";
    return;
  }
  const groups = tracingGroupByCell(TRACING_SHARED, function(t){ return t.nucleusId; },
                                    function(t){ return t.rootId; }, function(t){ return t.cellCoord; });
  const newest = function(g){ return g.items.reduce(function(m, x){
    const s = String(x.t.timestamp || ""); return s > m ? s : m; }, ""); };
  groups.sort(function(a, b){
    if ((a.key === "") !== (b.key === "")) return a.key === "" ? 1 : -1;
    return newest(b).localeCompare(newest(a));
  });
  groups.forEach(function(g){
    g.items.sort(function(a, b){
      const ka = String(a.t.instanceOf || a.t.kind || ""), kb = String(b.t.instanceOf || b.t.kind || "");
      if (ka !== kb) return ka.localeCompare(kb);
      const na = Number(a.t.instanceIndex) || 0, nb = Number(b.t.instanceIndex) || 0;
      if (na !== nb) return na - nb;
      return String(a.t.name || "").localeCompare(String(b.t.name || ""), undefined, { numeric: true });
    });
  });
  TRACING_SHARED_GROUPS = groups;
  /* ── ONE BUTTON, NOT TWO ───────────────────────────────────  2026-10-01
     There was a "measure every outline" button here for one day. It was a MIGRATION -- 68 rows
     written before the measurement columns existed -- and Søren ran it: "I got them now... we
     should hide this again." A button for a thing done once is a button that gets pressed by
     mistake, so window.tracedMeasureAll() stays and its button does not; the next dataset that
     needs the migration is reached from the console.

     What remains is per cell, because that is the thing that recurs: a cell's relational numbers
     go stale when another organelle in it is outlined. tracingRemeasureCell() now does that by
     itself after every share, and this button is the manual repair for when it did not. */
  /* ── AND THE ONE QUESTION THE LIST CANNOT ANSWER BY ITSELF ─────  2026-10-08
     The index carries names, counts and cells, not contours, so "is this outline one object" needs
     the geometry — a read per structure. A button, not an automatic scan: it is dozens of Drive
     reads, and a page that spends them without being asked is a page that is slow for everyone who
     did not want this. REPORTS ONLY; nothing is changed by pressing it. */
  groups.forEach(function(g, i){ g.gi = i; });
  const people = tracingGroupByPerson(groups);
  const loneP = people.length === 1;
  TRACING_FOLD_KEYS.shared = [];
  host.innerHTML = '<label id="tracingSharedLabel">In the dataset, by person, cell type and cell — open one '
    + 'to add to it or correct it</label>'
    + '<div class="row" style="gap:6px;margin:0 0 6px;align-items:center;flex-wrap:wrap">'
    + tracingFoldAllHtml("shared")
    + '<span class="hint" id="tracingSharedNote" style="margin:0;flex:1 1 220px">A tracing several '
    + 'people have worked on appears under each of them, so these counts add up to more than the '
    + 'list holds.</span></div>'
    + people.map(function(pp){
        TRACING_FOLD_KEYS.shared.push(pp.key);
        const loneT = tracingGroupByType(pp.cells, function(c){
          return (c.group.items.filter(function(x){ return x.t.cellType; })[0]
                  || { t: {} }).t.cellType || "";
        }).length === 1;
        return '<details ' + tracingFoldAttrs(pp.key, "person", loneP) + '>'
          + '<summary>' + tracingFoldMark()
          + '<span style="flex:1 1 180px;min-width:0"><b>' + escHtml(pp.who) + '</b>'
          + (pp.me ? ' <span style="opacity:.6">(you)</span>' : "")
          + '</span><span style="opacity:.6;flex:0 0 auto">' + pp.n + ' tracing'
          + (pp.n === 1 ? "" : "s") + ' in ' + pp.cells.length + ' cell'
          + (pp.cells.length === 1 ? "" : "s") + '</span></summary>'
          + tracingGroupByType(pp.cells, function(c){
              return (c.group.items.filter(function(x){ return x.t.cellType; })[0]
                      || { t: {} }).t.cellType || "";
            }).map(function(ty){
        const tk = pp.key + "|t:" + ty.type;
        TRACING_FOLD_KEYS.shared.push(tk);
        const loneTC = ty.cells.length === 1;
        return '<details ' + tracingFoldAttrs(tk, "type", loneT) + '>'
          + '<summary>' + tracingFoldMark() + tracingTypeHead(ty) + '</summary>'
          + ty.cells.map(function(c){
        const gi = c.gi;
        const fk = pp.key + "|" + c.key;
        TRACING_FOLD_KEYS.shared.push(fk);
        const others = tracingCellPeople(c.group).filter(function(w){ return w !== pp.who; });
        return '<details ' + tracingFoldAttrs(fk, "cell", loneTC) + ' data-g="' + gi + '">'
          /* The type is the heading above this one now. */
          + '<summary>' + tracingFoldMark()
          + tracingCellHead(c.nuc, c.root, "", c.items.length, c.coord, c.total)
          + (others.length ? '<span style="opacity:.6;flex:0 0 auto" title="Everyone else who has '
              + 'worked on this cell. The buttons here act on all of it.">with '
              + escHtml(others.join(", ")) + '</span>' : "")
          + '<button class="idbtn tracingcellpad" aria-label="Open all in the pad" data-g="' + gi + '" ' + TRACING_ICOBTN + ' title="Open all in the pad \u2014 Every '
            + 'tracing of this cell onto the pad, each as its own numbered structure. Adding them back '
            + 'is the next version of each.">' + TRACING_ICON.pad + '</button>'
          + '<button class="idbtn tracingcellngl" aria-label="Neuroglancer" data-g="' + gi + '" ' + TRACING_ICOBTN + ' title="Neuroglancer \u2014 Every '
            + 'tracing of this cell in the viewer, each in its own colour, with the cell.">' + TRACING_ICON.ngl + '</button>'
          + '<button class="idbtn tracingcellglb" aria-label="3D model" data-g="' + gi + '" ' + TRACING_ICOBTN + ' title="3D model \u2014 Every '
            + 'tracing of this cell as ONE 3D model (GLB) \u2014 the cell and its nucleus see-through so '
            + 'the organelles inside them show, each in the colour it was drawn in. Micrometres. '
            + escHtml(TRACING_PLACE_HELP) + ' ' + escHtml(TRACING_GLTF_HELP) + '">'
            + TRACING_ICON.glb + '</button>'
          + '<button class="idbtn tracingcellpy" aria-label="Blender script" data-g="' + gi + '" ' + TRACING_ICOBTN + ' title="Blender script \u2014 The '
            + 'same scene as a Blender Python script \u2014 Scripting tab, Open, Run. No add-on and no '
            + 'File \u203a Import, so it works even where the glTF importer is switched off, and it '
            + 'carries a collection per kind and viewport transparency, which a .glb cannot.">'
            + TRACING_ICON.py + '</button>'
          + '<button class="idbtn tracingcellzip" aria-label="Download zip" data-g="' + gi + '" ' + TRACING_ICOBTN + ' title="Download zip \u2014 A zip '
            + 'of this cell: each tracing&rsquo;s contours (JSON), a mesh of each (OBJ, nm), and an '
            + 'index.">' + TRACING_ICON.zip + '</button>'
          + (typeof window.tracedMeasureCells === "function"
              ? '<button class="idbtn tracedmeasurecell" aria-label="Measure this cell" data-g="' + gi + '" ' + TRACING_ICOBTN
                + ' title="Measure this cell \u2014 Measures this cell’s outlines together and saves the numbers to the '
                + 'sheet. Worth doing after outlining another organelle here: each organelle’s '
                + 'distance to its nearest neighbour is measured against the others, so a new one '
                + 'makes the old numbers out of date.">' + TRACING_ICON.ruler + '</button>' : "")
          + '</summary>'
          + c.items.map(function(x){
              const t = x.t;
              /* Under a person's own heading, their own name on every row is noise. What is worth
                 saying is who ELSE is on this one tracing. */
              const who = tracingWhoList(t).filter(function(w){ return w !== pp.who; }).join(", ");
              return '<div style="display:flex;align-items:center;gap:8px;padding:4px 0 4px 18px;'
                + 'font-size:12px;flex-wrap:wrap;border-left:2px solid var(--line);margin-left:5px">'
                + '<span style="width:11px;height:11px;border-radius:2px;flex:0 0 auto;background:'
                  + escHtml(t.color || "#3a6b5a") + '"></span>'
                + '<span style="flex:1 1 140px;min-width:0">' + escHtml(t.name || t.structureId) + '</span>'
                + '<span style="opacity:.7;flex:0 0 auto">' + (t.contours || 0) + " contour"
                  + ((t.contours === 1) ? "" : "s") + " on " + (t.sections || 0) + " section"
                  + ((t.sections === 1) ? "" : "s") + '</span>'
                + tracingSplitMarkHtml(t.structureId)
                + '<span style="opacity:.7;flex:1 1 120px;min-width:0" title="Anyone ELSE who has '
                  + 'added a version of this tracing \u2014 you are the heading it is under.">' + escHtml(who)
                  + ((t.versions > 1) ? " &middot; v" + t.versions : "") + '</span>'
                + '<button class="idbtn tracingopen" aria-label="Open it in the pad" title="Open it in the pad \u2014 opens this tracing on the pad, as the next version of it." data-sid="' + escHtml(t.structureId) + '" '
                  + TRACING_ICOBTN + '>' + TRACING_ICON.pad + '</button>'
                + '<button class="idbtn tracingmove" aria-label="Move to another cell" data-sid="' + escHtml(t.structureId) + '" data-name="' + escHtml(t.name || t.structureId) + '" ' + TRACING_ICOBTN + ' title="Move to another cell \u2014 files this tracing under a different cell: type that cell\u2019s nucleus ID, root ID or x, y, z. It becomes the next version of the same tracing; nothing is deleted.">\u21c4</button>'
                /* Looking is not editing: see tracingSharedInViewer. */
                + '<button class="idbtn tracingngl" aria-label="Neuroglancer" data-sid="' + escHtml(t.structureId) + '" '
                  + TRACING_ICOBTN + ' title="Neuroglancer \u2014 Open this tracing in the viewer, as an annotation layer in '
                  + 'its own colour — without taking it onto your pad.">' + TRACING_ICON.ngl + '</button>'
                + '<button class="idbtn tracingglb" aria-label="3D model" data-sid="' + escHtml(t.structureId) + '" '
                  + TRACING_ICOBTN + ' title="3D model \u2014 This one tracing as a 3D model (GLB), solid, in its own '
                  + 'colour. Micrometres. ' + escHtml(TRACING_PLACE_HELP) + ' '
                  + escHtml(TRACING_GLTF_HELP)
                  + '">' + TRACING_ICON.glb + '</button>'
                + '<button class="idbtn tracingpy" aria-label="Blender script" data-sid="' + escHtml(t.structureId) + '" '
                  + TRACING_ICOBTN + ' title="Blender script \u2014 The same one tracing as a Blender Python script \u2014 '
                  + 'Scripting tab, Open, Run. No importer involved.">' + TRACING_ICON.py + '</button>'
                + (t.fileUrl ? ' <a class="idbtn" href="' + escHtml(t.fileUrl) + '" target="_blank" '
                    + 'rel="noopener" aria-label="The file in Drive" ' + TRACING_ICOBTN
                    + ' title="The file in Drive \u2014 this tracing’s own file, as it was saved.">'
                    + TRACING_ICON.file + '</a>' : "")
                + (tracingCanDelete(t) ? tracingDeleteBtn(t.structureId, "tracingdel") : "")
                + '</div>';
            }).join("")
          + '</details>';
          }).join("")
          + '</details>';
          }).join("")
          + '</details>';
      }).join("");
  tracingFoldWire(host);
  tracingSplitMarkWire(host);
  [].slice.call(host.querySelectorAll(".tracingopen")).forEach(function(b){
    b.addEventListener("click", function(){ tracingOpenShared(b.dataset.sid, b); });
  });
  [].slice.call(host.querySelectorAll(".tracingmove")).forEach(function(b){
    b.addEventListener("click", function(){ tracingMoveToCell(b.dataset.sid, b, b.dataset.name); });
  });
  [].slice.call(host.querySelectorAll(".tracingdel")).forEach(function(b){
    b.addEventListener("click", function(){
      tracingArm(b, "Delete for everyone?", function(){ tracingDeleteShared(b.dataset.sid, b); });
    });
  });
  [].slice.call(host.querySelectorAll(".tracingngl")).forEach(function(b){
    b.addEventListener("click", function(){ tracingSharedInViewer(b.dataset.sid, b); });
  });
  [].slice.call(host.querySelectorAll(".tracingglb")).forEach(function(b){
    b.addEventListener("click", function(){ tracingOneGlb(b.dataset.sid, b); });
  });
  [].slice.call(host.querySelectorAll(".tracingpy")).forEach(function(b){
    b.addEventListener("click", function(){ tracingOneGlb(b.dataset.sid, b, "py"); });
  });
  const sidsOf = function(b){ const g = groups[Number(b.dataset.g)];
    return g ? g.items.map(function(x){ return x.t.structureId; }) : []; };
  [].slice.call(host.querySelectorAll(".tracingcellpad")).forEach(function(b){
    b.addEventListener("click", function(){ tracingOpenCellShared(sidsOf(b), b); });
  });
  [].slice.call(host.querySelectorAll(".tracingcellngl")).forEach(function(b){
    b.addEventListener("click", function(){ tracingCellSharedInViewer(sidsOf(b), b); });
  });
  [].slice.call(host.querySelectorAll(".tracingcellglb")).forEach(function(b){
    b.addEventListener("click", function(){ tracingCellGlb(groups[Number(b.dataset.g)], b); });
  });
  [].slice.call(host.querySelectorAll(".tracingcellpy")).forEach(function(b){
    b.addEventListener("click", function(){ tracingCellGlb(groups[Number(b.dataset.g)], b, "py"); });
  });
  [].slice.call(host.querySelectorAll(".tracingcellzip")).forEach(function(b){
    b.addEventListener("click", function(){ tracingCellZip(groups[Number(b.dataset.g)], b); });
  });
  [].slice.call(host.querySelectorAll(".tracedmeasurecell")).forEach(function(b){
    b.addEventListener("click", function(){
      const g = groups[Number(b.dataset.g)];
      if (!g) return;
      tracingMeasureRun(b, function(say){
        return window.tracedMeasureCells({ nuc: [g.nuc], root: [g.root] }, say);
      });
    });
  });
}

/* window.tracedMeasureAll() has no button on purpose -- see "ONE BUTTON, NOT TWO" above. */
var TRACING_SHARED_GROUPS = [];

/* One tracing's geometry, as tracingOpenShared reads it. */
async function tracingFetchShared(sid){
  const r = await fetch(REPORT_ENDPOINT + "?tracings=1&structureId=" + encodeURIComponent(sid)
                        + tracingDsQS());
  const d = await r.json();
  const t = ((d && d.tracings) || [])[0];
  if (!t) throw new Error("the dataset has no tracing with that id any more");
  if (t.error) throw new Error(t.error);
  const st = UJ.tracing.rowsToStructures(t.rows || [])[0];
  if (!st || !st.rings.length) throw new Error("that tracing came back with no contours on it");
  tracingSplitLearn(sid, st.rings);
  return { t: t, st: st };
}
/* A whole cell's, four at a time -- each is a Drive read on the backend. One that fails is
   reported, not fatal: the others are still the cell. */
async function tracingFetchCell(sids, btn){
  const out = new Array(sids.length);
  let next = 0, done = 0;
  const label = btn ? btn.innerHTML : "";
  const one = async function(){
    while (next < sids.length){
      const k = next++;
      try { out[k] = Object.assign({ sid: sids[k] }, await tracingFetchShared(sids[k])); }
      catch (e){ out[k] = { sid: sids[k], error: String(e && e.message || e) }; }
      done++;
      if (btn) btn.textContent = "reading " + done + " of " + sids.length + "…";
    }
  };
  if (btn){ btn.disabled = true; btn.dataset.label = label; }
  /* TOGETHER where core/tracing.js can (2026-09-22, src/the_outlines_come_in_one_request.py). */
  if (UJ.tracing && UJ.tracing.fetchMany){
    try {
      const res = await UJ.tracing.fetchMany(REPORT_ENDPOINT, sids.map(function(s){ return { structureId: s }; }),
        tracingDsQS(), function(d, n){ if (btn) btn.textContent = "reading " + d + " of " + n + "\u2026"; });
      return sids.map(function(s){
        const x = res[s] || { error: "not read" };
        if (!x.error && x.st && (x.st.rings || []).length) tracingSplitLearn(s, x.st.rings);
        return x.error ? { sid: s, error: x.error } : { sid: s, t: x.t, st: x.st };
      });
    } finally { if (btn){ btn.disabled = false; btn.innerHTML = label; } }
  }
  try { await Promise.all([one(), one(), one(), one()]); }
  finally { if (btn){ btn.disabled = false; btn.innerHTML = label; } }
  return out;
}
function tracingFailedSay(got){
  const bad = got.filter(function(x){ return x.error; });
  return bad.length ? " " + bad.length + " could not be read (" + bad.map(function(x){
    return x.sid + ": " + x.error; }).join("; ") + ")." : "";
}

async function tracingCellSharedInViewer(sids, btn, focusSid){
  if (!sids.length) return;
  if (!TRACING_OPEN_HERE) tracingReserveTab("Reading this cell\u2019s tracings from the dataset, then opening the viewer\u2026");
  const got = await tracingFetchCell(sids, btn);
  const good = got.filter(function(x){ return !x.error; });
  if (!good.length){
    var heldC = tracingHeldTab(); if (heldC) try { heldC.close(); } catch (_e){}
    tracingSay("Could not open that cell's tracings." + tracingFailedSay(got), true); return;
  }
  const ids = { nuc: "", root: "" };
  let coord = "";
  good.forEach(function(x){
    ids.nuc = ids.nuc || x.t.nucleusId || x.st.nucleusId || "";
    ids.root = ids.root || x.t.rootId || x.st.rootId || "";
    coord = coord || x.t.cellCoord || x.st.cellCoord || "";
  });
  ids.centre = tracingCellCentre(coord, ids.nuc);
  /* centred on one of them, when asked (?traceNg=, 2026-12-07) */
  if (focusSid){
    const f = good.filter(function(x){ return String(x.st.structureId || x.sid) === String(focusSid); })[0];
    const c = f ? tracingCentreOf([f.st]) : null;
    if (c) ids.centre = c;
  }
  tracingViewerOpen(good.map(function(x){
      return { name: x.st.name || x.t.name || x.sid, color: x.t.color || x.st.color || "#40e28c", rings: x.st.rings }; }),
    "Opened all " + good.length + " of this cell’s tracings in the viewer, each in its own colour. "
    + "Nothing has been taken onto your pad." + tracingFailedSay(got), ids);
}

/* ── A WHOLE CELL ON THE PAD ─────────────────────────────────────────────────  2026-09-21
   Each tracing becomes its own numbered structure, and PAD_EDIT_IDS remembers which shared tracing
   each number was opened from -- idOf() in tracingCurrentAll() asks it first. Its type, colour
   and published number come with it, so adding them back is the next version of each. */
var PAD_EDIT_IDS = {};
function tracingKindValue(kind, name){
  const what = document.getElementById("tracingWhat");
  if (kind === "cell") return "__cell";
  if (kind === "nucleus") return "__nucleus";
  const has = what && [].slice.call(what.options).some(function(o){ return o.value === kind; });
  return (kind && kind !== "other" && has) ? kind : "__other";
}
/* ── AND THE CARD FOR THE CELL IT WAS TRACED ON ─────────────────────────────  2026-11-09
   Søren: *"When opening a cell traced in the dataset in the pad. It would be neat if the cell
   identity card for that cell is also opened."* Opening a tracing put its contours on the pad and
   its ids in the boxes, and left the card above showing whatever cell was looked up last.

   So the page jumps to the cell the tracing is filed under: its own coordinate first (that is the
   point the card showed when it was traced, so the Organelles list matches it exactly), else the
   nucleus centroid the page knows for its nucleus id. Through the page's own jumpToVoxel, the same
   navigation a typed coordinate takes, so history, Back and the Neuroglancer link all follow. A
   page without one (ωJump, χJump, ηJump) is left as it is.

   Nothing on the pad moves: the boxes follow the cell on screen only when the pad is empty
   (tracingFollowIds / tracingFollowAt), and this runs after the pad has its contours. The scroll
   position is put back, so the pad stays where he is looking. */
function tracingShowCellOf(st, t){
  try {
    if (typeof jumpToVoxel !== "function") return;
    st = st || {}; t = t || {};
    var nid = String(st.nucleusId || t.nucleusId || "").replace(/^[^:]*:/, "");
    var cc = String(st.cellCoord || t.cellCoord || "");
    var v = cc.split(/[\s,;]+/).filter(Boolean).map(Number);
    if (!(v.length === 3 && v.every(isFinite))){
      v = null;
      if (nid && typeof window.tracedMeasureOpts === "function"){
        var c = window.tracedMeasureOpts().nucCentroid(nid);
        if (c) v = [c.xVox, c.yVox, c.zVox];
      }
    }
    if (!v) return;
    v = v.map(Math.round);
    /* Already the cell on the card: nothing to do, and no extra entry in the history. */
    var here = window.CUR_POS;
    if (here && here.length === 3 && here.map(Math.round).join(",") === v.join(",")) return;
    if (nid && typeof CUR_NUCID !== "undefined" && String(CUR_NUCID || "") === nid) return;
    var y = window.scrollY;
    jumpToVoxel(v[0], v[1], v[2]);
    setTimeout(function(){ try { window.scrollTo(0, y); } catch (_e){} }, 0);
  } catch (e){ try { console.warn("[tracing] could not open the cell card", e); } catch (_e){} }
}
async function tracingOpenCellShared(sids, btn){
  if (!sids.length) return;
  if (sids.length === 1) return tracingOpenShared(sids[0], btn);
  const got = await tracingFetchCell(sids, btn);
  const good = got.filter(function(x){ return !x.error; });
  if (!good.length){ tracingSay("Could not open that cell's tracings." + tracingFailedSay(got), true); return; }
  try {
    if (!UJ.emtiles.configured()) UJ.emtiles.configure(tracingSources());
    PAD = UJ.tracepad.create();
    PAD.rings = [];
    PAD_INST_KIND = {}; PAD_INST_COLOUR = {}; PAD_EDIT_IDS = {};
    TRACING_BASE_ID = ""; TRACING_DRAFT_ID = "";
    good.forEach(function(x, k){
      x.st.rings.forEach(function(r){
        PAD.rings.push({ z: Math.round(r.z), inst: k,
          points: r.points.map(function(p){ return [Math.round(p[0]), Math.round(p[1])]; }) });
      });
      PAD_EDIT_IDS[String(k)] = String(x.st.structureId || x.sid);
      /* Through the one helper, so the two openers cannot record it differently (2026-09-27). */
      tracingNoteOpened(x.st, x.sid);
      if (x.t.color || x.st.color) PAD_INST_COLOUR[String(k)] = x.t.color || x.st.color;
      const kind = String(x.st.kind || x.t.kind || "");
      const v = tracingKindValue(kind, x.st.name);
      PAD_INST_KIND[String(k)] = Object.assign({ value: v },
        tracingWhatOf(v, v === "__other" ? String(x.st.name || x.t.name || "").replace(/\s+\d+$/, "") : ""));
    });
    PAD.inst = 0; padHistReset();
    PAD.z = PAD.rings[0].z;
    const p0 = PAD.rings[0].points;
    let cx = 0, cy = 0;
    p0.forEach(function(p){ cx += p[0]; cy += p[1]; });
    PAD_CENTRE = [Math.round(cx / p0.length), Math.round(cy / p0.length), PAD.z];
    PAD_VIEW = null; PAD_BASE_READY = false;
    document.getElementById("tracePadWrap").style.display = "";
    padJumpTo();
    PAD_EDIT_ID = PAD_EDIT_IDS["0"];
    TRACING_PENDING = { rings: UJ.tracepad.toRings(PAD), id: PAD_EDIT_ID };
    /* Each its own type: they are a lysosome AND a mitochondrion, not three of one thing. */
    const each = document.getElementById("tracingEachOwn");
    if (each) each.checked = true;
    const first = good[0], set = function(id, v){ const e = document.getElementById(id); if (e && v) e.value = v; };
    const what = document.getElementById("tracingWhat");
    if (what) what.value = PAD_INST_KIND["0"].value;
    set("tracingNucId", first.st.nucleusId || first.t.nucleusId);
    set("tracingRootId", first.st.rootId || first.t.rootId);
    set("tracingCellAt", tracingCoordShow(first.st.cellCoord || first.t.cellCoord || ""));
    const typeSel = document.getElementById("tracingType");
    const ct = first.st.cellType || first.t.cellType;
    if (typeSel && ct && [].slice.call(typeSel.options).some(function(o){ return o.value === ct; })){
      typeSel.value = ct; TRACING_TYPE_TOUCHED = true;
    }
    document.getElementById("tracingFound").style.display = "";
    tracingEachRender(true);
    try { padDraw(); } catch (_e){}
    try { padRings(); } catch (_e){}
    draftSoon();
    tracingSay("All " + good.length + " of this cell’s tracings are on the pad, numbered 1 to " + good.length
      + " in the Drawing strip, each in its own colour and with its own type. Correct any of them, "
      + "press “Use these contours” and add them again: each becomes the next version of itself, and "
      + "nothing of the old ones is deleted." + tracingFailedSay(got));
    if (PAD3D_ON){ PAD3D_MESHES = null; pad3DSoon(); }
    tracingShowCellOf(first.st, first.t);
  } catch (e){
    tracingSay("Could not open that cell's tracings: " + String(e && e.message || e), true);
  }
}

/* ── A WHOLE CELL AS A ZIP ───────────────────────────────────────────────────  2026-09-21 */
var TRACING_JSZIP = null;
function tracingJSZip(){
  if (window.JSZip) return Promise.resolve(window.JSZip);
  if (!TRACING_JSZIP) TRACING_JSZIP = new Promise(function(res, rej){
    const s = document.createElement("script");
    s.src = "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js";
    s.onload = function(){ window.JSZip ? res(window.JSZip) : rej(new Error("JSZip did not load")); };
    s.onerror = function(){ TRACING_JSZIP = null; rej(new Error("could not load JSZip from cdnjs")); };
    document.head.appendChild(s);
  });
  return TRACING_JSZIP;
}
function tracingSaveBlob(blob, name){
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click();
  setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}
function tracingSafeName(s){
  return String(s || "tracing").replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60) || "tracing";
}
/* ── WHAT GETS LOFTED ────────────────────────────────────────────────────────  2026-09-22
   The rings as drawn, or -- with "smooth between sections" ticked -- an interpolated set that
   curves in z. loft() bands straight between consecutive sections, so this is the only way the
   surface between them becomes anything but flat. Nothing here is saved or measured.
   See src/the_mesh_can_be_smoothed_in_z.py. */
function tracingSmoothZ(){
  try { const el = document.getElementById("tracePadSmoothZ"); return !!(el && el.checked); }
  catch (_e){ return false; }
}
function tracingLoftRings(rings){
  if (!tracingSmoothZ()) return rings;
  try {
    if (UJ.traceloft && UJ.traceloft.interpolate)
      return UJ.traceloft.interpolate(rings, { per: 2 }).rings;
  } catch (_e){}
  return rings;
}
/* The pad's own loft, in nanometres, as OBJ. */
function tracingObjOf(name, rings, res){
  const g = UJ.traceloft.loft(tracingLoftRings(rings), res);
  if (!g || !g.positions || !g.positions.length) return "";
  const out = ["# " + name + " — lofted from its contours by µJump's tracing card; units: nm", "o " + tracingSafeName(name)];
  for (let i = 0; i < g.positions.length; i += 3)
    out.push("v " + g.positions[i].toFixed(1) + " " + g.positions[i + 1].toFixed(1) + " " + g.positions[i + 2].toFixed(1));
  for (let i = 0; i < g.indices.length; i += 3)
    out.push("f " + (g.indices[i] + 1) + " " + (g.indices[i + 1] + 1) + " " + (g.indices[i + 2] + 1));
  return out.join("\n") + "\n";
}
/* ── WHICH THINGS YOU CAN SEE THROUGH ───────────────────  2026-10-10
   Søren: *"If combined, the cell should be transparent to show the organelles inside it."*

   Only the structures that ENCLOSE something are see-through, and only when there is something
   inside them to see: a whole cell exported on its own is solid, because a transparent object
   alone in a scene is just a faint one. The same two kinds the rest of this file treats as "the
   cell rather than something in it", asked once.

   The numbers are the Blender scene's: the cell well back so three organelles read through it,
   the nucleus less so because it is a thing you also want to see the shape of. */
/* THE ONE SENTENCE ABOUT A MISSING IMPORTER.  2026-10-10. Søren, after finding his own
   Blender had no glTF entry: *"if my blender is missing it, then other people are also
   missing it. it should be plug and play."* It cannot be plug and play — nothing but a
   .blend opens Blender by double-click — but it can stop being a puzzle. The remedy is one
   tick, so the page says it rather than leaving each person to work it out: on the button
   before the click, and in the line after it. ONE string, so the two cannot drift. */
/* ── PLACED OR CENTRED, AND HE CHOOSES ─────────────────────────────  2026-10-11
   Søren, of a cell opened in Windows 3D Viewer: *"the 3D model in the tracing dataset looks empty
   because it is not centered. Can we do something so that it is centered when opening alone but
   has the correct coordinate when opening in Blender?"*

   Not in one file: the geometry is in one place, and what differs between viewers is only whether
   they frame the scene they were given. Blender frames on Home; Windows 3D Viewer frames the
   origin, so a cell 1.6 mm away is an empty grey room.

   So: one tick, default ON, read at the save and handed to BOTH writers. A tick that moved the
   GLB and not the script would make the two downloads of one cell disagree about where it is,
   which is what yesterday's check exists to catch. */
/* ── AND THE ANSWER LIVES OUTSIDE THE DOM ───────────────────────────  2026-10-11
   Søren: *"Even though I have ticked the dataset coordinates off, it is still not centered."*

   My bug. The tick was written into the dataset list's innerHTML with `checked` in the markup, so
   its state lived in a block that is REBUILT — tracingOpenShared() renders what is in hand, then
   awaits the index and renders again. Untick, let the refresh land, press 3D model, and the tick
   is back on with nobody told. The mechanism was right; the state was in the wrong place.

   One module variable, read when the tick is drawn and written when it changes. A re-render
   cannot lose it. NOT localStorage: ωJump refuses any key but the theme, and its reason is the
   right one here too — "a half-remembered state that disagrees with what you think you did is
   a debugging trap". Tick it on Monday, and on Friday your downloads are placed and you have
   forgotten why. It resets to centred on reload, which is the safe answer.

   CENTRED IS THE DEFAULT, as he asked: most downloads are looked at on their own, in whatever
   opens a .glb. The dataset coordinates are for the day you assemble several cells in Blender. */
/* ── ONE PLACE FOR THE GEOMETRY ────────────────────  2026-10-12
   Søren: *"if there is no problem with showing the 3D model centered in the downloaded file
   viewer, then why do we still have two options? That complicates things."*

   There was a menu here for an hour. It answered a symptom from 2026-10-11 — *"the 3D model
   looks empty because it is not centered"* — which we read as "this viewer frames the origin".
   The real cause was the nucleus unit bug found the same day: a nucleus 1000× too far out put a
   930 µm bounding box around a 200 µm cell, and a viewer that frames the CONTENT then shows a
   mostly empty room. His own test today closed it: a cell placed 876 µm out displayed normally.

   So the file is always placed. The geometry goes where the geometry is, several cells line up
   without anybody choosing anything, and the download is one press.

   THE LINE STILL REPORTS WHERE, which is the part of this morning that earned its place: one
   object alone looks the same wherever it sits, so a sentence that merely claimed a placement
   could not be checked. BLENDER'S AXES, because that is where the number can be read: X = x,
   Y = -z, Z = -y, the permutation core/traceloft.js applies to the vertices and to ob.location,
   and where a .glb lands after import. Turned here and nowhere else. */
function tracingPlaceWhereUm(out){
  var o = out && out.offsetUm;
  if (!o || o.length !== 3) return null;
  var n1 = function(v){ return Math.round(Number(v)); };
  return [n1(o[0]), n1(-o[2]), n1(-o[1])];
}
function tracingPlaceSay(out){
  var at = tracingPlaceWhereUm(out);
  return "At its dataset coordinates"
    + (at ? " — this object’s Location is " + at.join(", ") + " µm, which you can read "
            + "in Blender’s N panel" : "")
    + ", so several of these open in one scene in their true relative positions. One on its own "
    + "looks the same wherever it sits, because a viewer frames whatever it is given. Press Home "
    + "in Blender to frame it, or Alt+G to move it to the world origin.";
}
var TRACING_PLACE_HELP = "At its dataset coordinates, so several of these line up in one Blender scene. The line afterwards says the Location it was given.";
var TRACING_GLTF_HELP = "If Blender has no glTF 2.0 under File \u203a Import, tick Import-Export: glTF 2.0 format in Edit \u203a Preferences \u203a Add-ons \u2014 or use Blender script, which needs no add-on.";
/* ── HOW SEE-THROUGH, AND WHY THESE TWO NUMBERS ─────────────────  2026-10-11
   Søren, on the µJump download: *"The transparency of the root ID is too much, it is hard to see
   the structure... [the nucleus] can also be a bit transparent, so that you can see if there are
   things traced inside the nucleus, but it should not be as transparent as the root ID."*

   One order, stated once: the CELL is the most see-through, because everything else is inside it;
   the NUCLEUS less so, because its own shape is worth seeing and only a few things are inside it;
   everything else solid, because nothing is inside it to look through it at.

   AND ONE FUNCTION. Until today the published root-ID and nucleus meshes carried their own
   literals — 0.15 and 0.35 — a thousand lines from these. Nobody decided they should differ; they
   differ because the second pair was typed. 0.15 is the one he could barely see. */
function tracingGlbAlpha(kind, alone){
  var k = String(kind || "").toLowerCase();
  if (alone) return 1;
  if (k === "cell") return 0.3;
  if (k === "nucleus") return 0.55;
  return 1;
}
/* ── IS THERE A NUCLEUS VOLUME HERE, AND IS THE READER POINTED AT IT ──  2026-10-11
   core/nucmesh.js is configured lazily, and until today the only place that configured it was the
   pad's 3D preview. The export merely ASKED `configured()` — false on a page where nobody had
   opened the preview — and left the nucleus out without a word, because the branch that would
   have recorded it was the branch being skipped. Søren: *"it should also include the Nucleus ID."*

   One helper for both callers. A dataset that genuinely has no nuclei volume (βJump, where the
   box holds a Hoechst blob number) returns false here and is NAMED in the line, rather than
   fetching the host's own 404 page as "/info". */
function tracingNucMeshReady(){
  if (!(window.UJ && UJ.nucmesh && typeof UJ.nucmesh.fetchNucleus === "function")) return false;
  if (typeof UJ.nucmesh.configured === "function" && UJ.nucmesh.configured()) return true;
  var src = "";
  try { src = String((tracingSources() || {}).nuc || ""); } catch (_e){ src = ""; }
  if (!src) return false;
  try { UJ.nucmesh.configure({ nuc: src }); } catch (_e2){ return false; }
  return typeof UJ.nucmesh.configured !== "function" || UJ.nucmesh.configured();
}
/* The parts list a GLB is written from, in the order they should be read: the cell, then its
   nucleus, then everything else as it is listed. One place, so the lone and the combined export
   cannot disagree about colour, name or alpha. */
function tracingGlbParts(got, alone){
  var rank = function(k){
    k = String(k || "").toLowerCase();
    return k === "cell" ? 0 : (k === "nucleus" ? 1 : 2);
  };
  var parts = [];
  (got || []).forEach(function(x){
    if (!x || x.error || !x.st || !(x.st.rings || []).length) return;
    var t = x.t || {}, st = x.st;
    var kind = st.kind || t.kind || t.instanceOf || "";
    parts.push({ name: st.name || t.name || x.sid, kind: kind,
                 color: t.color || st.color || "#3a6b5a",
                 alpha: tracingGlbAlpha(kind, alone), rings: st.rings });
  });
  parts.sort(function(a, b){ return rank(a.kind) - rank(b.kind); });
  return parts;
}
/* Both savers return the number written and, on `where`, what the writer did with it — so
   the sentence afterwards reports a fact instead of repeating the button's promise. */
function tracingPySave(parts, filename, title, place, where){
  var res = (window.UJ && UJ.cfg && UJ.cfg.res) || [4, 4, 40];
  var txt = UJ.traceloft.blenderPy(parts, res, { title: title || "", file: filename,
                                                 place: !!place, out: where || {} });
  if (!txt) return 0;
  tracingSaveBlob(new Blob([txt], { type: "text/x-python" }), filename);
  return parts.length;
}
function tracingGlbSave(parts, filename, place, where){
  var res = (window.UJ && UJ.cfg && UJ.cfg.res) || [4, 4, 40];
  var bytes = UJ.traceloft.glb(parts, res, { place: !!place, out: where || {} });
  if (!bytes) return 0;
  tracingSaveBlob(new Blob([bytes], { type: "model/gltf-binary" }), filename);
  return parts.length;
}
/* ── THE COMMUNITY'S NUCLEUS IDS, THE OTHER HALF OF THE SAME PANEL ──  2026-10-10
   The propose/vote panel takes four segTypes — img65, img35, nucleus65, nucleus35 — off one
   `?rootIds=<nucleus>` read. tracingExtraRootsFor() above asks the page for the ROOT half, which
   each page filters to its own segmentation's name; nothing asked for the nucleus half, because
   until now nothing combined nucleus meshes. Anything whose segType begins "nucleus" is one,
   which is dataset-agnostic in the way a hardcoded "nucleus65" would not be.
   See src/a_tracing_you_can_open_in_blender.py. */
var TRACING_PROPOSED_NUCS = {};
function tracingProposedNucsFor(nuc){
  nuc = String(nuc || "");
  if (!nuc || typeof REPORT_ENDPOINT === "undefined" || !REPORT_ENDPOINT)
    return Promise.resolve([]);
  if (!TRACING_PROPOSED_NUCS[nuc]){
    TRACING_PROPOSED_NUCS[nuc] = fetch(REPORT_ENDPOINT + "?rootIds=" + encodeURIComponent(nuc)
                                       + tracingDsQS())
      .then(function(r){ return r.json(); })
      .then(function(d){
        var seen = {}; seen[nuc] = 1;
        var out = [];
        ((d && d.rootIds) || []).forEach(function(x){
          var id = String((x && x.rootId) || ""), st = String((x && x.segType) || "");
          if (!id || seen[id] || st.indexOf("nucleus") !== 0) return;
          seen[id] = 1; out.push(id);
        });
        return out;
      }, function(){ delete TRACING_PROPOSED_NUCS[nuc]; return []; });
  }
  return TRACING_PROPOSED_NUCS[nuc];
}
/* ── THE PUBLISHED MESHES, FOR THE COMBINED EXPORT ONLY ─────────  2026-10-10
   Søren: *"it would be nice if it opens the 3D model together with the RootID and Nucleus ID
   also, and that root ID is transparent to show the nucleus and organelles... That is only for
   the 3D model for all, not for the individual organelle ones."*

   Best-effort, every one of them: a cell with no mesh in the snapshot, a dataset with no nucleus
   volume, a page without core/mesh.js — all ordinary, and none of them is a reason to withhold
   the tracings he actually drew. What could not be fetched is named in the line afterwards rather
   than thrown, because a file silently missing its cell looks like a file that never had one. */
async function tracingSegParts(g, missed, have){
  var out = [];
  var root = String((g && g.root) || ""), nuc = String((g && g.nuc) || "");
  /* HIS OWN TRACING WINS. Søren: *"If there is a whole cell trace then we don't need to add the
     root ID to the download and the same with Nucleus id"*. A hand-traced Whole cell and the
     published root-ID mesh are the same body twice; the one he drew is the one he checked. Note
     it is not fetched and discarded — a whole-cell mesh is megabytes, and the cheapest request
     is the one nobody makes. */
  if (have && have.cell) root = "";
  if (have && have.nucleus) nuc = "";
  if (root && window.UJ && UJ.mesh && typeof UJ.mesh.fetchCombinedMesh === "function"){
    try {
      var extra = [];
      try { extra = (await tracingExtraRootsFor(nuc, root)) || []; } catch (_ex){ extra = []; }
      var m = await UJ.mesh.fetchCombinedMesh(root, null, false, extra);
      if (m && m.positions && m.positions.length)
        /* THE MODULE'S OWN ANSWER, not a literal here. core/mesh.js returns micrometres and
           says so with unitNm; restating it was how the nucleus below came to be wrong. */
        /* ITS OWN COLLECTION, so one tick in Blender's outliner hides the published pair
           and leaves what he drew. Søren: *"the primary cilium is not very clear"* — it was a
           thin thing inside a root-ID mesh that fills the frame, and `kind` put that mesh in the
           same collection as his own traced Whole cell. */
        out.push({ name: "Cell (segmentation)", kind: "cell", group: "Segmentation",
                   color: "#ff3b3b",
                   alpha: tracingGlbAlpha("cell", false),
                   scaleToNm: (UJ.mesh.unitNm || 1000),
                   positions: m.positions, indices: m.indices });
    } catch (e){ missed.push("the cell mesh (" + String(e && e.message || e) + ")"); }
  }
  if (nuc && !tracingNucMeshReady())
    missed.push("the nucleus mesh (this dataset has no nuclei volume)");
  if (nuc && tracingNucMeshReady()){
    var ids = [nuc];
    try { ((await tracingProposedNucsFor(nuc)) || []).forEach(function(x){ ids.push(x); }); }
    catch (_en){}
    var pos = [], idx = [], base = 0;
    for (var i = 0; i < ids.length; i++){
      try {
        var nm = await UJ.nucmesh.fetchNucleus(ids[i]);
        if (!nm || !nm.positions || !nm.positions.length) continue;
        for (var a = 0; a < nm.positions.length; a++) pos.push(nm.positions[a]);
        for (var b2 = 0; b2 < nm.indices.length; b2++) idx.push(nm.indices[b2] + base);
        base += nm.positions.length / 3;
      } catch (e2){ missed.push("nucleus " + ids[i]); }
    }
    /* ONE STRUCTURE, as he asked: a proposed nucleus id is another piece of THIS nucleus, not a
       second object. Exactly what fetchCombinedMesh already does for proposed root ids. */
    if (pos.length)
      /* NOT NANOMETRES. This said 1, on the belief that core/nucmesh.js returned the legacy
         fragment vertices unscaled; it divides them by 1000 and says so in a comment. A nucleus
         at 517,000 µm was therefore read as 517,000 nm — a tenth of a millimetre from the dataset
         origin and a thousandth of its true size — which put a 930 µm bounding box around a
         200 µm cell and pushed it into the corner. Ask the module. 2026-10-11. */
      out.push({ name: "Nucleus (segmentation)", kind: "nucleus", group: "Segmentation",
                 color: "#3a72d8",
                 alpha: tracingGlbAlpha("nucleus", false),
                 scaleToNm: (UJ.nucmesh.unitNm || 1000),
                 positions: new Float32Array(pos), indices: new Uint32Array(idx) });
  }
  return out;
}
/* SAID OUT LOUD. A download quietly missing the cell looks exactly like a download that never
   had one — this project has made that mistake before, so the line names what was left out and
   why, in the same breath as what was saved. */
function tracingSegSkipSay(g, have){
  var out = [];
  if (have && have.cell && g && g.root) out.push("root ID");
  if (have && have.nucleus && g && g.nuc) out.push("nucleus ID");
  if (!out.length) return "";
  return " The published " + out.join(" and ") + " mesh" + (out.length > 1 ? "es are" : " is")
    + " left out: you traced " + (out.length > 1 ? "those" : "that") + " yourself.";
}
/* One tracing, on its own. Solid: there is nothing inside it to look through it at. */
async function tracingOneGlb(sid, btn, fmt){
  var label = btn ? btn.innerHTML : "";
  try {
    if (btn){ btn.disabled = true; btn.textContent = "meshing\u2026"; }
    var x = Object.assign({ sid: sid }, await tracingFetchShared(sid));
    var parts = tracingGlbParts([x], true);
    if (!parts.length) throw new Error("that tracing has no contours to mesh");
    var base = tracingSafeName(parts[0].name) + "__" + tracingSafeName(sid) + "_um";
    var where = {};
    var n = (fmt === "py")
      ? tracingPySave(parts, base + "_blender.py", parts[0].name, true, where)
      : tracingGlbSave(parts, base + ".glb", true, where);
    tracingSay(n ? ((fmt === "py")
                    ? "Saved " + parts[0].name + " as a Blender script \u2014 open it in "
                      + "Blender\u2019s Scripting tab and press Run. Micrometres."
                    : "Saved " + parts[0].name + " as a 3D model (GLB, micrometres). "
                      + "Blender: File \u203a Import \u203a glTF 2.0. " + tracingPlaceSay(where)
                      + " " + TRACING_GLTF_HELP)
                 : "Nothing could be meshed from that tracing.", !n);
  } catch (e){
    tracingSay("Could not make the 3D model: " + String(e && e.message || e), true);
  } finally {
    if (btn){ btn.disabled = false; btn.innerHTML = label; }
  }
}
/* Every tracing of one cell in one file, the cell see-through. */
async function tracingCellGlb(g, btn, fmt){
  if (!g || !g.items.length) return;
  var label = btn ? btn.innerHTML : "";
  try {
    var got = await tracingFetchCell(g.items.map(function(x){ return x.t.structureId; }), btn);
    if (btn){ btn.disabled = true; btn.textContent = "meshing\u2026"; }
    var parts = tracingGlbParts(got, false);
    if (!parts.length) throw new Error("none of this cell\u2019s tracings could be read");
    /* THE SEGMENTATION FIRST, so the see-through cell is the outermost thing in the file and the
       list reads from the outside in. */
    var missed = [];
    var have = {};
    parts.forEach(function(q){ have[String(q.kind || "").toLowerCase()] = 1; });
    if (btn) btn.textContent = "fetching the cell\u2026";
    var segs = await tracingSegParts(g, missed, have);
    parts = segs.concat(parts);
    if (btn) btn.textContent = "meshing\u2026";
    var cell = tracingSafeName(g.coord ? "cell_at_" + g.coord.split(",").join("_")
                 : (g.nuc ? "nucleus_" + g.nuc : (g.root ? "root_" + g.root : "no_cell")));
    var title = g.coord ? ("cell at " + g.coord) : (g.nuc ? ("nucleus " + g.nuc)
                 : (g.root ? ("segment " + g.root) : "traced structures"));
    var where = {};
    var n = (fmt === "py")
      ? tracingPySave(parts, cell + "_um_blender.py", title, true, where)
      : tracingGlbSave(parts, cell + "_um.glb", true, where);
    var see = parts.filter(function(q){ return q.alpha < 1; }).length;
    tracingSay("Saved " + cell + (fmt === "py" ? "_um_blender.py" : "_um.glb")
      + " \u2014 " + n + " structure" + (n === 1 ? "" : "s")
      + " in one file"
      + (see ? ", with the " + parts.filter(function(q){ return q.alpha < 1; })
                 .map(function(q){ return q.name.toLowerCase(); }).join(" and ")
             + " see-through so what is inside shows." : ".")
      + " Micrometres. " + tracingPlaceSay(where)
      + ((fmt === "py") ? "" : " " + TRACING_GLTF_HELP)
      + tracingSegSkipSay(g, have)
      + (missed.length ? " Could not fetch " + missed.join(", ") + "." : "")
      + tracingFailedSay(got));
  } catch (e){
    tracingSay("Could not make the 3D model: " + String(e && e.message || e), true);
  } finally {
    if (btn){ btn.disabled = false; btn.innerHTML = label; }
  }
}
async function tracingCellZip(g, btn){
  if (!g || !g.items.length) return;
  const label = btn ? btn.innerHTML : "";
  try {
    const JSZip = await tracingJSZip();
    const got = await tracingFetchCell(g.items.map(function(x){ return x.t.structureId; }), btn);
    if (btn){ btn.disabled = true; btn.textContent = "zipping…"; }
    const res = (window.UJ && UJ.cfg && UJ.cfg.res) || [4, 4, 40];
    const cell = tracingSafeName(g.nuc ? "nucleus_" + g.nuc : (g.root ? "root_" + g.root
                                 : (g.coord ? "cell_at_" + g.coord.split(",").join("_") : "no_cell")));
    const zip = new JSZip(), dir = zip.folder(cell);
    const index = { nucleusId: g.nuc, rootId: g.root, dataset: (UJ.cfg && UJ.cfg.backend && UJ.cfg.backend.ds) || "",
                    exported: new Date().toISOString(), voxelSizeNm: res, tracings: [], failed: [] };
    got.forEach(function(x){
      if (x.error){ index.failed.push({ structureId: x.sid, error: x.error }); return; }
      const t = x.t, st = x.st, name = st.name || t.name || x.sid;
      const base = tracingSafeName(name) + "__" + tracingSafeName(x.sid);
      const meta = { structureId: x.sid, name: name, kind: st.kind || t.kind || "", cellType: t.cellType || st.cellType || "",
                     color: t.color || st.color || "", nucleusId: t.nucleusId || st.nucleusId || "",
                     rootId: t.rootId || st.rootId || "", cellCoord: t.cellCoord || st.cellCoord || "",
                     instanceIndex: t.instanceIndex, instanceOf: t.instanceOf || "",
                     volumeUm3: t.volumeUm3, contributors: t.contributors || [], versions: t.versions || 1,
                     tracedBy: t.tracedBy || "", timestamp: t.timestamp || "", fileUrl: t.fileUrl || "",
                     voxelSizeNm: res, units: "tool voxels (x, y) and section (z)" };
      dir.file(base + ".json", JSON.stringify(Object.assign({}, meta, { contours: st.rings }), null, 1));
      let obj = "";
      try { obj = tracingObjOf(name, st.rings, res); } catch (_e){ obj = ""; }
      if (obj) dir.file(base + ".obj", obj);
      index.tracings.push(Object.assign({ file: base + ".json", mesh: obj ? base + ".obj" : "" }, meta));
    });
    dir.file("cell.json", JSON.stringify(index, null, 1));
    dir.file("README.txt", [
      "Tracings of " + (g.nuc ? "nucleus " + g.nuc : g.root ? "root " + g.root : "no named cell")
        + (g.nuc && g.root ? ", root " + g.root : "") + (index.dataset ? " — " + index.dataset : ""),
      "Exported " + index.exported, "",
      "<name>__<structureId>.json   the tracing: its contours in tool voxels, its ids and who traced it",
      "<name>__<structureId>.obj    a mesh lofted from those contours, in nanometres",
      "cell.json                    this list, machine-readable", "",
      "Voxel size (nm): " + res.join(" x "), ""].concat(index.tracings.map(function(t){
        return t.name + "  " + t.structureId + (t.fileUrl ? "  " + t.fileUrl : ""); }))
      .concat(index.failed.length ? ["", "Could not be read:"].concat(index.failed.map(function(f){
        return f.structureId + ": " + f.error; })) : []).join("\n") + "\n");
    const blob = await zip.generateAsync({ type: "blob" });
    tracingSaveBlob(blob, cell + "_tracings.zip");
    tracingSay("Saved " + cell + "_tracings.zip — " + index.tracings.length + " tracing"
      + (index.tracings.length === 1 ? "" : "s") + ", each with its contours and a mesh." + tracingFailedSay(got));
  } catch (e){
    tracingSay("Could not make the zip: " + String(e && e.message || e), true);
  } finally {
    if (btn){ btn.disabled = false; btn.innerHTML = label; }
  }
}

/* The same fetch tracingOpenShared() does, ending in a viewer instead of on the pad. Kept separate
   rather than given a flag: the two do different things with the answer, and the pad version has a
   second job (it becomes an EDIT of that tracing, carrying its structureId) that looking must not
   quietly start. */
async function tracingSharedInViewer(sid, btn){
  /* BEFORE THE FETCH (2026-09-22): see tracingReserveTab. */
  tracingReserveTab("Reading this tracing from the dataset, then opening the viewer\u2026");
  const label = btn ? btn.innerHTML : "";
  if (btn){ btn.disabled = true; btn.textContent = "opening…"; }
  try {
    const r = await fetch(REPORT_ENDPOINT + "?tracings=1&structureId=" + encodeURIComponent(sid)
                          + tracingDsQS());
    const d = await r.json();
    const t = ((d && d.tracings) || [])[0];
    if (!t) throw new Error("the dataset has no tracing with that id any more");
    if (t.error) throw new Error(t.error);
    const st = UJ.tracing.rowsToStructures(t.rows || [])[0];
    if (!st || !st.rings.length) throw new Error("that tracing came back with no contours on it");
    tracingViewerOpen([{ name: st.name || t.name || sid, color: t.color || st.color || "#40e28c",
                         rings: st.rings }],
      "Opened “" + (st.name || t.name || sid) + "” in the viewer — its contours as "
      + "an annotation layer in its own colour. Nothing has been taken onto your pad; use "
      + "“Open it in the pad” for that.",
      { nuc: t.nucleusId || st.nucleusId || "", root: t.rootId || st.rootId || "" });
  } catch (e){
    /* Nothing to show in it: a blank tab left open is litter. */
    var held = tracingHeldTab(); if (held) try { held.close(); } catch (_e){}
    tracingSay("Could not open that tracing: " + String(e && e.message || e), true);
  } finally {
    if (btn){ btn.disabled = false; btn.innerHTML = label; }
  }
}

/* EDIT TAKES YOU TO THE PAD (2026-11-01, Søren: "When you click the edit button and the pad opens
   the tracings in it, the screen should jump to the pad."). After layout, so the pad has its size. */
/* ── ONLY THE SELECTED ORGANELLE IS EDITED (2026-11-01, Søren: "You should only be able to edit the
   selected organelle, if you try to cut off some of the organelle you are editing and accidentally
   include other organelles that were not intended, nothing should happen."). Cutting, adding, deleting
   a contour, and moving, deleting or inserting a point all act on the structure picked under
   "Drawing" (PAD.inst) and pass over the others. padOnlyMine() runs a pad lookup with the other
   structures' rings moved off this section for its duration, so the ring indexes it answers with
   are still indexes into PAD.rings. */
/* ── A TYPE ALREADY GIVEN IS KEPT (2026-11-01 22:14, Søren: "The auto organelle detection misses the
   mark and has changed previously determined organelles to new types that are wrong. It should not
   change something that has already been specified by the user, only suggest when a new organelle is
   being made."). A structure's type is the AI's to set only while nobody has given it one: no entry,
   an entry the AI itself wrote (`ai`), or one merely copied from the box for a new structure
   (`seeded`). A type picked in a row, or brought in with a tracing opened from the dataset or a
   draft, carries neither flag and is never changed or re-guessed. */
function padKindIsOpen(i){
  var o = PAD_INST_KIND[String(i)];
  return !o || !!o.ai || !!o.seeded;
}
function padOnlyMine(fn){
  var hid = [];
  if (PAD) PAD.rings.forEach(function(r){ if ((r.inst || 0) !== (PAD.inst || 0)){ hid.push([r, r.z]); r.z = NaN; } });
  try { return fn(); } finally { hid.forEach(function(h){ h[0].z = h[1]; }); }
}
function padOtherAt(t){
  /* the structure under the pointer that is NOT the selected one, for saying why nothing happened */
  if (!PAD || !PAD_VIEW) return null;
  var k = PAD_VIEW.pxPerToolVoxel, mineInst = PAD.inst || 0;
  var v = UJ.tracepad.hitVertex(PAD, t[0], t[1], k) || UJ.tracepad.hitEdge(PAD, t[0], t[1], k);
  var r = v && v.ring >= 0 ? PAD.rings[v.ring] : null;
  return r && (r.inst || 0) !== mineInst ? (r.inst || 0) : null;
}
function padJumpTo(){
  setTimeout(function(){
    var w = document.getElementById("tracePadWrap");
    if (w && w.style.display !== "none" && w.scrollIntoView) w.scrollIntoView({ behavior: "smooth", block: "start" });
  }, 60);
}
/* ── MOVE A TRACING TO ANOTHER CELL ──────────────────────────────────────────  2026-11-08
   Hesham: *"Is there an easy way to edit and reattribute an organelle to a different cell? I
   accidentally added a few lysosome tracings under the wrong microglia."* The long way existed --
   open it in the pad, retype the three cell boxes, add it again -- but the pad button was only in
   the dataset list and the boxes are deliberately frozen while a pad holds contours. This is that
   long way in one press: ask which cell, open the tracing (so its contours, kind, colour, number
   and structureId come with it), set the three boxes to the answer and clear the rest -- they are
   ONE fact, as tracingOpenShared says -- and add it. The result is the next version of the same
   tracing, filed under the new cell; the old cell's card stops listing it, and the earlier version
   stays in the record. */
var TRACING_MOVING = false, TRACING_MOVE_FROM = {}, TRACING_MOVE_RENUMBER = {};
/* `to` (optional) is the cell already decided -- the identity card's "Move the outline here"
   passes {nuc, root}, and then there is nothing to ask. */
async function tracingMoveToCell(sid, btn, name, to){
  const ans = to ? (to.nuc || to.root || "") : window.prompt("Move \u201c" + (name || "this tracing") + "\u201d to which cell?\n\n"
    + "Type the right cell\u2019s nucleus ID, its root ID (the long 8646\u2026 number), "
    + "or its x, y, z voxel coordinate.");
  if (ans == null || ans === "") return;
  const parts = String(ans).trim().split(/[\s,;]+/).filter(Boolean);
  let nuc = "", root = "", at = "";
  if (parts.length === 3 && parts.every(function(p){ return isFinite(Number(p)); }))
    at = parts.map(function(p){ return Math.round(Number(p)); }).join(", ");
  else if (parts.length === 1 && /^\d+$/.test(parts[0])){
    if (parts[0].length >= 15) root = parts[0]; else nuc = parts[0];
  } else {
    tracingSay("Not moved: \u201c" + ans + "\u201d is not a nucleus ID, a root ID or three numbers x, y, z.", true);
    return;
  }
  TRACING_MOVING = true;
  try { await tracingOpenShared(sid, btn); } finally { TRACING_MOVING = false; }
  if (String(PAD_EDIT_ID || "") !== String(sid)) return;      // it did not open; that already said why
  const nucBox = document.getElementById("tracingNucId");
  const rootBox = document.getElementById("tracingRootId");
  const ca = document.getElementById("tracingCellAt");
  /* THE NUCLEUS IT IS ON NOW, said out loud (2026-11-10). The backend refuses a known structure
     arriving with another nucleus -- that is how a mix-up looks -- unless the request names the
     nucleus it is moving FROM. Hesham's moves were all refused for want of it. */
  const fromNuc = nucBox ? String(nucBox.value || "").trim() : "";
  if (fromNuc && nuc && fromNuc !== nuc) TRACING_MOVE_FROM[String(sid)] = fromNuc;
  if (to && to.nuc && to.root) root = to.root;
  if (nucBox) nucBox.value = nuc;
  if (rootBox) rootBox.value = root;
  if (ca) ca.value = at;
  TRACING_MOVE_RENUMBER[String(sid)] = 1;
  try { tracingKeep(); } finally { delete TRACING_MOVE_RENUMBER[String(sid)]; }
  const toSay = nuc ? "nucleus " + nuc : root ? "root ID " + root : "the cell at " + at;
  setTimeout(function(){
    tracingSay("Moved \u201c" + (name || "the tracing") + "\u201d to " + toSay + " (numbered as that cell\u2019s next free one). It is the next version of the "
      + "same tracing; the cell it was under no longer lists it (reload that cell if its card was already open).");
  }, 50);
}
async function tracingOpenShared(sid, btn){
  const label = btn ? btn.innerHTML : "";
  if (btn){ btn.disabled = true; btn.textContent = "opening…"; }
  try {
    const r = await fetch(REPORT_ENDPOINT + "?tracings=1&structureId=" + encodeURIComponent(sid)
                          + tracingDsQS());
    const d = await r.json();
    const t = ((d && d.tracings) || [])[0];
    if (!t) throw new Error("the dataset has no tracing with that id any more");
    if (t.error) throw new Error(t.error);
    const st = UJ.tracing.rowsToStructures(t.rows || [])[0];
    if (!st || !st.rings.length) throw new Error("that tracing came back with no contours on it");

    if (!UJ.emtiles.configured())
      UJ.emtiles.configure(tracingSources());
    PAD = UJ.tracepad.create();
    PAD.rings = st.rings.map(function(r){
      return { z: Math.round(r.z),
               points: r.points.map(function(p){ return [Math.round(p[0]), Math.round(p[1])]; }) };
    });
    PAD.z = PAD.rings[0].z;
    /* Opened ON the first contour, not at whatever coordinate was in the boxes: the whole point of
       opening somebody's tracing is to see it. */
    const p0 = PAD.rings[0].points;
    let cx = 0, cy = 0;
    p0.forEach(function(p){ cx += p[0]; cy += p[1]; });
    PAD_CENTRE = [Math.round(cx / p0.length), Math.round(cy / p0.length), PAD.z];
    PAD_VIEW = null; PAD_BASE_READY = false;
    document.getElementById("tracePadWrap").style.display = "";
    padJumpTo();
    padDraw();

    /* The identity travels with it, so adding a version does not quietly drop the cell type or the
       ids somebody else filled in. */
    /* ── AND THE PAD BEFORE IT DOES NOT ─────────────────────────────────────────  2026-09-19
       This builds a whole new PAD, so it is a fresh pad by every other measure, but it is not
       padOpen and it was resetting neither of the two things a pad session owns. Draw two
       organelles, leave without committing, open somebody's tracing to edit: the stale base would
       have filed the second structure of THIS session under the second structure of the last one,
       and the stale draft id would have saved the edit over that session's draft. Same fault as
       the compound ids, one level up. */
    TRACING_BASE_ID = ""; TRACING_DRAFT_ID = "";
    /* ── AND NUMBER ONE IS THE ONE THAT WAS OPENED ────────────────  2026-10-05
       PAD_EDIT_IDS was emptied here while PAD_EDIT_ID was set, which editOf() reads and idOf() does
       not need — inst 0 takes TRACING_PENDING.id, which is the same string. So it was harmless
       and it was also the only record of WHICH number on the pad came from the dataset, which
       tracingEachAuto() now asks for. Its kind too: a published nucleus stays a nucleus when
       something else is drawn beside it, whatever the box at the top has moved on to saying. */
    PAD_EDIT_ID = st.structureId; PAD_EDIT_IDS = { "0": st.structureId };
    PAD_INST_KIND = {};
    if (st.kind || st.name)
      PAD_INST_KIND["0"] = { value: st.kind || "", kind: st.kind || "", name: st.name || "" };
    /* ── WHAT NUMBER IT IS ALREADY PUBLISHED UNDER ──────────────────────────────  2026-09-19
       Søren: *"I would like that editing it does not increase its number."* It did: the submission
       builder asked for "one more than the highest this cell has" for every structure, including a
       version of one that is already counted in that highest. Remembered here, where the tracing
       itself is in hand, rather than re-derived later from an index that may not have loaded. */
    /* Through the one helper, as "Open all in the pad" does (2026-09-27). */
    tracingNoteOpened(st, sid);
    TRACING_PENDING = { rings: UJ.tracepad.toRings(PAD), id: st.structureId };
    draftSoon();          // an edit is draftable from the moment it is opened
    const what = document.getElementById("tracingWhat");
    if (what){
      const has = [].slice.call(what.options).some(function(o){ return o.value === st.kind; });
      what.value = (st.kind && has) ? st.kind : (st.kind ? "__other" : "__cell");
      document.getElementById("tracingNameRow").style.display =
        (what.value === "__other") ? "" : "none";
      if (what.value === "__other") document.getElementById("tracingName").value = st.name || "";
    }
    if (st.color) document.getElementById("tracingColor").value = st.color;
    /* ── ONE DECISION, NOT THREE ─────────────────────────  2026-10-06
       This was three independent `if`s — nucleus id, root id, coordinate, three sources with
       nothing requiring them to agree. A tracing carrying a coordinate and no nucleus id moved the
       coordinate to ITS cell and left the two ids naming the last one, which is a row that
       disagrees with itself before a single contour is drawn.

       The three fields are one fact: which cell this is. They arrive together or the ones that did
       not arrive are CLEARED, because an empty box is a question and a stale box is a wrong
       answer. */
    {
      const nucBox = document.getElementById("tracingNucId");
      const rootBox = document.getElementById("tracingRootId");
      const ca = document.getElementById("tracingCellAt");
      const cc = st.cellCoord || t.cellCoord;
      if (nucBox) nucBox.value = st.nucleusId || "";
      if (rootBox) rootBox.value = st.rootId || "";
      if (ca) ca.value = cc ? tracingCoordShow(cc) : "";
    }
    /* FILED AGAINST NO CELL: opened, it looks for one -- the nearest nucleus to where it was drawn --
       so adding it again files the next version under the cell. How Søren's λJump lysosome, traced
       before the card could read λJump's nuclei, gets its cell (2026-09-21). */
    if (!st.nucleusId && !st.rootId && !(st.cellCoord || t.cellCoord)){
      const nucBox = document.getElementById("tracingNucId");
      if (nucBox) nucBox.value = "";
      try { tracingFillCell(PAD_CENTRE); } catch (_e){}
    }
    const typeSel = document.getElementById("tracingType");
    if (typeSel && st.cellType){
      const opt = [].slice.call(typeSel.options).filter(function(o){ return o.value === st.cellType; })[0];
      if (opt){ typeSel.value = st.cellType; TRACING_TYPE_TOUCHED = true; }
    }
    document.getElementById("tracingFound").style.display = "";
    tracingEachRender(true);
    const who = (t.contributors && t.contributors.length) ? t.contributors.join(", ")
                                                          : (t.tracedBy || "somebody");
    tracingSay("“" + (st.name || st.structureId) + "” is in the pad — "
      + st.rings.length + " contour" + (st.rings.length === 1 ? "" : "s") + " by " + who + ", "
      + "version " + (t.versions || 1) + ". Every point can be moved, deleted or added to, and "
      + ", and . step between the sections it was drawn on. Press “Use these contours” and "
      + "then add it again to make your version the current one — nothing of theirs is deleted.");
    if (PAD3D_ON){ PAD3D_MESHES = null; pad3DSoon(); }
    if (!TRACING_MOVING) tracingShowCellOf(st, t);
  } catch (e){
    tracingSay("Could not open that tracing: " + String(e && e.message || e), true);
  }
  if (btn){ btn.disabled = false; btn.innerHTML = label; }
}

/* ── THE PAD ─────────────────────────────────────────────────────────────────────  2026-09-17
   Søren: "A polygon tool is much easier for the user. Can you try to implement it?" There is none
   to borrow -- see src/a_polygon_tool_of_our_own.py for what was measured -- so the section is
   drawn here and the tool put on it. core/tracepad.js holds the state and knows nothing about the
   DOM; this half draws, and turns a click into a tool voxel through the view core/emtiles.js
   returns. Vertices are stored in TOOL voxels, so changing the zoom or panning never moves one. */
var PAD = null, PAD_VIEW = null, PAD_BUSY = false, PAD_HOVER = null, PAD_CENTRE = null;
/* A move asked for while a section is loading: padDraw draws again when it is done. */
var PAD_REDRAW = false;

/* ── SEVERAL OF THE SAME THING, EACH ITS OWN COLOUR ─────────────────────────────  2026-09-17
   Søren: *"I want the option to draw more than one organelle of the same type, the extra added
   organelles should have different colors, so you can distinguish them, and when publishing they
   should have different numbers, also when shown on the cell identity page."*

   A cell has forty mitochondria. Until now the pad held one structure and two contours on a section
   were two blobs OF IT -- right for a cell with a hole in it, wrong for two mitochondria side by
   side, and there was no way to say which you meant.

   THE COLOURS ARE THE EXPORT'S OWN, from blender/colour_policy.py through UJ.tracing: red means
   vessel and blue means nucleus, so the palette contains neither, and the same structure is the
   same colour on the pad and in the .blend. The colour picker still works and now sets the colour
   of the one being drawn -- it is a choice about THIS structure, not about the tracing. */
var PAD_INST_COLOUR = {}, PAD_INST_KIND = {};

/* ── ONE TYPE FOR ALL OF THEM, UNLESS YOU SAY OTHERWISE ─────────────────────────  2026-09-17
   Søren: *"I would like an option to identify the organelles identities individually, so standard
   is that they are all the same, but if you click a button you can identify them individually."*

   The default is the case that happens: several mitochondria in one cell, one type between them,
   one dropdown. Turning the option on makes the type box belong to the structure SELECTED in the
   Drawing strip, so one pass over a cell can log a mitochondrion, a lysosome and two vesicles
   without leaving the pad.

   NOTHING CHANGES ON THE WAY IN. Switching it on seeds every structure with the type already
   chosen, so the act of turning it on never alters what anything IS -- it only makes them
   separately editable. Switching it off goes back to the shared box and leaves what was stored
   alone, so a mis-click is not a lost afternoon.

   THEY STILL NUMBER WITHIN THEIR OWN TYPE. Two mitochondria and a lysosome on one cell are
   Mitochondrion 1, Mitochondrion 2 and Lysosome 1 -- a series is a kind, not a pad. */
function tracingEachOwn(){
  const box = document.getElementById("tracingEachOwn");
  return !!(box && box.checked);
}
/* What THIS structure is, as {kind, name}: its own when they are named separately and it has one,
   the shared box otherwise. */
function tracingKindFor(inst){
  if (tracingEachOwn()){
    const own = PAD_INST_KIND[String(inst || 0)];
    if (own && (own.kind || own.name)) return { kind: own.kind, name: own.name };
  }
  return tracingWhat();
}
/* ── ONE NAMING PER DRAWING NUMBER ──────────────────────────────────────────────  2026-09-17
   Søren: *"The name each one separately I thought would give me an option to name each one, so that
   there would be one naming for each drawing number."*

   Which is what the words say, and it is not what the tick did. It made the SINGLE box above mean
   "whichever number is selected on the pad": naming three structures was three trips to the Drawing
   strip, there was no moment when you could see what you had called them, and since the strip lives
   on the PAD, closing the pad left numbers two and three unreachable — the card then showed one
   type box, which looked like one naming for everything and quietly was not.

   On, the box is replaced by one ROW PER STRUCTURE: number, colour, type, and a name box when the
   type is "something else". All of them on screen at once, all of them editable, in the order they
   were drawn, and they survive the pad being closed because the list is built from the contours
   rather than from the pad.

   These two used to move a type between the single box and PAD_INST_KIND. The list writes
   PAD_INST_KIND directly, so there is nothing left to carry, and carrying it would now mean copying
   a hidden box's stale value onto whichever structure was just selected. Kept as no-ops rather than
   deleted: the call sites are about the SELECTION changing, which is still a real event, and the
   next thing to want them is likelier to want this comment than a fresh guess. */
function tracingShowKindOf(_inst){ /* the row shows it, and never had to be told */ }
function tracingStoreKindOf(_inst){ /* the row stores it, on change, where it was typed */ }
/* The structures to list, from the contours rather than from the pad, so the list is right after
   the pad is closed and for a tracing that arrived on a pasted link. */
function tracingEachInsts(){
  const rings = (TRACING_PENDING && TRACING_PENDING.rings)
             || (PAD && PAD.rings) || [];
  const seen = {}, out = [];
  rings.forEach(function(r){ const k = r.inst || 0; if (!seen[k]){ seen[k] = 1; out.push(k); } });
  if (PAD && !seen[PAD.inst || 0]) out.push(PAD.inst || 0);
  out.sort(function(a, b){ return a - b; });
  return out;
}
/* ── THE BOX YOU PICKED IS THE DEFAULT ─────────────────────────────────────────  2026-09-17
   Søren: *"I would like that if you choose an organelle before pressing Name each one separately,
   then the chosen organelle would be the default in the separate namings."*

   It used to seed only structures that had NO type yet (`if (!PAD_INST_KIND[k])`), which is right
   the very first time and wrong every time after: tick on, tick off, choose Lysosome, tick on again
   — and the rows still said whatever they said the first time, because by then they all had a type.
   The box is the last thing the person touched, and ignoring it is the one reading nobody expects.

   So the box now wins, WITH ONE EXCEPTION: if the stored types already DISAGREE with each other,
   somebody has been through the rows and named them individually, and that is work the tick must
   not quietly undo. All the same (or none) means nothing has been individually decided yet, and the
   box is the newer instruction. */
/* ── A SECOND STRUCTURE TURNS THE ROWS ON ───────────────────────  2026-10-05
   Søren, two days running: *"it says 2x whole cell mesh"*, and then *"the whole cell mesh
   disappeared and the nucleus... became the same as the other cell's nucleus"*.

   ONE BOX FOR THE WHOLE PAD. With "name each one separately" off, tracingKindFor(inst) falls back to
   the single #tracingWhat select for every structure, so a pad holding a nucleus and a whole cell
   files both as whatever that box happens to say — both "Whole cell" on the 4th, both "Nucleus"
   on the 5th. Nothing warned, because one box is a perfectly good answer for a pad holding one
   structure and nothing asked how many it held.

   So the rows turn themselves on. Seeded through tracingSeedKinds(), which is what the tick does by
   hand, so every structure starts as what they all already were and the person changes the ones that
   are something else — on screen, before anything is sent, which is the whole point of the rows.

   `gate` is the submission asking rather than the pad telling: it returns true when it had to turn
   them on at that moment, and the press is refused once so the rows are read before they are used. */
function tracingEachAuto(gate){
  const each = document.getElementById("tracingEachOwn");
  if (!each || each.checked) return false;
  let insts = [];
  try {
    insts = UJ.tracepad.instances(PAD).filter(function(i){ return i.contours; })
                                      .map(function(i){ return i.inst || 0; });
  } catch (_e){ return false; }
  if (insts.length < 2) return false;
  /* ── ONLY WHERE A KIND IS ALREADY DECIDED ────────────────────────────────────────────────
     Two lysosomes drawn on a fresh pad are two structures of one kind, and the single box is the
     right answer for both -- turning the rows on there changes nothing and renumbers them, which
     tracingpanelcheck.js said in four assertions the first time this fired on every pad.

     The case that costs an evening is narrower and has a mark on it: a tracing OPENED from the
     dataset already has a published kind, and anything drawn beside it is something else, because
     a cell has one nucleus and one whole cell. PAD_EDIT_IDS names the opened ones. */
  const opened = insts.filter(function(k){
    return (typeof PAD_EDIT_IDS !== "undefined") && PAD_EDIT_IDS[String(k)];
  });
  if (!opened.length || opened.length === insts.length) return false;
  each.checked = true;
  /* SEEDED WITHOUT DISTURBING WHAT IS ALREADY DECIDED -- tracingSeedKinds() lets the box win, which
     is right for the tick pressed by hand and wrong here: the box describes the structure being
     drawn NOW, and the opened one's kind came off the sheet. */
  const w = tracingWhat(), what = document.getElementById("tracingWhat");
  insts.forEach(function(k){
    if (PAD_INST_KIND[String(k)]) return;
    PAD_INST_KIND[String(k)] = { value: what ? what.value : "", kind: w.kind, name: w.name, seeded: true };
  });
  try { tracingEachRender(true); } catch (_e2){}
  const msg = "There are " + insts.length + " structures on the pad and one of them came from the "
    + "dataset, so each now has its own row — type, colour and name. Check what the new one "
    + "says before"
    + (gate ? " pressing again." : " you add them.");
  try { gate ? tracingSay(msg, true) : padSay(msg, true); } catch (_e3){}
  return true;
}
function tracingSeedKinds(){
  const what = document.getElementById("tracingWhat");
  const w = tracingWhat();
  const insts = tracingEachInsts();
  const named = insts.map(function(i){
    const o = PAD_INST_KIND[String(i)];
    return o ? String(o.value || "") : null;
  }).filter(function(v){ return v !== null; });
  const differ = named.length > 1 && named.some(function(v){ return v !== named[0]; });
  insts.forEach(function(i){
    const k = String(i);
    if (differ && PAD_INST_KIND[k]) return;      // individually named already — leave it alone
    if (PAD_INST_KIND[k] && !padKindIsOpen(k)) return;   // a type somebody gave it stays (2026-11-01)
    PAD_INST_KIND[k] = { value: what ? what.value : "", kind: w.kind, name: w.name, seeded: true };
  });
}
/* Rebuilt only when the SET of structures changes. padRings() calls this on every close, delete and
   drag; rebuilding each time would take the caret out of a name box mid-word. A colour change
   writes through without a rebuild for the same reason. */
var TRACING_EACH_SIG = null;
function tracingEachRender(force){
  try { tracingPasteGhostsSync(); } catch (_e){}
  const box = document.getElementById("tracingEachList");
  const one = document.getElementById("tracingWhatRow");
  const lbl = document.getElementById("tracingWhatLabel");
  const nameRow = document.getElementById("tracingNameRow");
  const what = document.getElementById("tracingWhat");
  if (!box || !one || !what) return;
  const on = tracingEachOwn();
  const insts = tracingEachInsts();
  /* The question is only worth asking once there are two to tell apart -- and once it has been
     answered yes it stays, or turning it on would hide its own tick. */
  const row = document.getElementById("tracingEachRow");
  if (row) row.style.display = (insts.length > 1 || on) ? "flex" : "none";
  box.style.display = on ? "" : "none";
  one.style.display = on ? "none" : "flex";
  if (lbl) lbl.textContent = on ? "What did you outline? One row per number:"
                                : "What did you outline?";
  if (!on){
    TRACING_EACH_SIG = null;
    if (nameRow) nameRow.style.display = (what.value === "__other") ? "" : "none";
    return;
  }
  if (nameRow) nameRow.style.display = "none";   // each row carries its own
  const sig = insts.join(",");
  if (!force && sig === TRACING_EACH_SIG) return;
  TRACING_EACH_SIG = sig;
  const opts = what.innerHTML;
  box.innerHTML = insts.map(function(i){
    return '<div class="row" style="gap:8px;margin-top:6px;align-items:center;flex-wrap:nowrap">'
      + '<b style="flex:0 0 26px;font-family:monospace">#' + (i + 1) + '</b>'
      + '<div class="coord" style="flex:0 0 52px"><input type="color" class="eachcol" data-inst="'
        + i + '" style="width:100%;height:34px;padding:2px" title="The colour this one is drawn in '
        + '— on the pad, in the 3D window and in the dataset."></div>'
      + '<select class="eachwhat" data-inst="' + i + '" style="flex:2 1 auto;min-width:0">'
        + opts + '</select>'
      + '<div class="coord eachnamewrap" data-inst="' + i + '" style="flex:1 1 130px;display:none">'
        + '<input type="text" class="eachname" data-inst="' + i + '" placeholder="Name it"></div>'
      + '</div>';
  }).join("");
  insts.forEach(function(i){
    const k = String(i);
    const sel  = box.querySelector('.eachwhat[data-inst="' + i + '"]');
    const col  = box.querySelector('.eachcol[data-inst="' + i + '"]');
    const wrap = box.querySelector('.eachnamewrap[data-inst="' + i + '"]');
    const nm   = box.querySelector('.eachname[data-inst="' + i + '"]');
    const own  = PAD_INST_KIND[k];
    col.value = padInstColour(i);
    const want = (own && own.value) || what.value || "__cell";
    if ([].slice.call(sel.options).some(function(o){ return o.value === want; })) sel.value = want;
    if (sel.value === "__other"){ wrap.style.display = ""; nm.value = (own && own.name) || ""; }
    const store = function(byHand){
      /* `user`: picked by a person, so the AI's guess never overrules it (2026-11-01) */
      var was = PAD_INST_KIND[k] || {};
      PAD_INST_KIND[k] = Object.assign(byHand ? { value: sel.value, user: true }
                                              : { value: sel.value, user: !!was.user, ai: !!was.ai, seeded: !!was.seeded },
                                       tracingWhatOf(sel.value, nm.value));
      padInstances(); pad3DSoon(); draftSoon();
    };
    sel.addEventListener("change", function(ev){
      wrap.style.display = (sel.value === "__other") ? "" : "none";
      store(ev && ev.isTrusted);
      if (sel.value === "__other") nm.focus();
    });
    nm.addEventListener("input", function(ev){ store(ev && ev.isTrusted); });
    col.addEventListener("input", function(){
      PAD_INST_COLOUR[k] = col.value;
      /* Not a rebuild: everything that shows a colour is asked to repaint instead, so the picker
         under the pointer stays where it is. */
      padPaint(); padRings();
    });
    /* Seeded, not stored: the row is showing a type, so that IS this structure's type from now on
       -- but silently, because a render is not an edit and should not schedule a draft save or a
       preview rebuild for each of five rows. */
    PAD_INST_KIND[k] = Object.assign({ value: sel.value, user: !!(own && own.user), ai: !!(own && own.ai),
                                       seeded: own ? !!own.seeded : true }, tracingWhatOf(sel.value, nm.value));
  });
}
function padInstColour(i){
  var k = String(i || 0);
  if (!PAD_INST_COLOUR[k]) PAD_INST_COLOUR[k] = UJ.tracing.instanceColour(i || 0);
  return PAD_INST_COLOUR[k];
}
/* The same colour the chip and the fill use, as the 0..1 triple the WebGL panel wants — so the
   surface in the 3D window and the outline on the pad are the same colour by construction rather
   than by two lists kept in step by hand. Falls back to the palette's first entry, which is what a
   structure with no colour of its own has always been drawn in. */
function padInstTint(i){
  var m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(padInstColour(i) || ""));
  if (!m) return null;
  return [parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255];
}
/* #rrggbb with an alpha, for the fill under a contour. Written out rather than reached for through
   a colour library, because this is the only place in the file that needs it. */
function hexA(hex, a){
  var m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex || ""));
  if (!m) return "rgba(64,226,140," + a + ")";
  return "rgba(" + parseInt(m[1], 16) + "," + parseInt(m[2], 16) + "," + parseInt(m[3], 16)
       + "," + a + ")";
}
/* One chip per structure on the pad, in its own colour, with the one being drawn marked. Clicking
   a chip goes back to that structure -- which is how you add a section to the second mitochondrion
   after starting a third. */
/* ── MERGING TWO DRAWINGS, AND SEEING WHICH COLOUR IS WHICH ──────────────────────  2026-11-27
   Søren: "Rukaya has submitted her mitochondria now, and they look patchy. She has started with one
   tracing on a mitochondria, then switched to a new tracing, so now one mitochondria may have several
   tracings. Can we somehow merge tracings that already exists? Another problem is finding out which
   color tracing is merged with which other tracing. Can we make that identification easier?"

   WHICH IS WHICH:
     - pointing at a chip lights its drawing up on the pad (a white rim round each of its contours);
     - "numbers on the pad" writes each drawing's number beside its contours, in its own colour, so a
       colour on the pad can be read as a chip without hunting;
     - while merging, the numbers are always shown.

   MERGING: choose the drawing to keep (its chip), press "⇄ merge into N", then click any contour of
   the other drawing on the pad -- or its chip. Every contour of that drawing joins drawing N; where
   the two had contours on the same section that touch, they become one contour (holes stay holes).
   Undo (Ctrl+Z) takes it back. Esc, or the button again, stops merging.

   AND THE DATASET: nothing is written when you merge. When you then add drawing N to the dataset:
     - drawing N's tracing gets a new version with all the contours;
     - if the merged-in drawing came from the dataset too, its old tracing is deleted from the dataset
       once drawing N has been accepted -- by the same "delete for everyone" the list offers, so only
       the person who made it, or a moderator, can; anyone else is told it stays and why;
     - if only the merged-in drawing came from the dataset, drawing N is saved as a version of THAT
       tracing instead, so nothing needs deleting.
   The merges are kept on the pad (PAD.merges) and in its draft, and an undone merge is never acted on:
   a merge only counts while the merged-in drawing has no contours left on the pad. */
var PAD_MERGE = null, PAD_HILITE = null, PAD_NUMS_ON = false;
function padMergeNums(){ return !!PAD_NUMS_ON; }
function padMergeStart(){
  if (!PAD) return;
  if (PAD_MERGE != null){ padMergeStop("Stopped merging."); return; }
  var others = UJ.tracepad.instances(PAD).filter(function(x){ return x.contours && x.inst !== (PAD.inst || 0); });
  if (!others.length){ padSay("There is no other drawing to merge into this one.", true); return; }
  PAD_MERGE = PAD.inst || 0;
  padInstances(); padPaint();
  padSay("Merging into drawing " + (PAD_MERGE + 1) + ": click a contour of the drawing that belongs to it, on the pad (or its chip). "
    + "Each drawing's number is written beside it. Esc or the button again to stop.");
}
function padMergeStop(msg){
  PAD_MERGE = null;
  padInstances(); padPaint();
  if (msg) padSay(msg);
}
/* the drawing (inst) whose contour is under the pad pixel (x, y) on this section, other than `not` */
function padMergeHit(x, y, not){
  if (!PAD || !PAD_VIEW) return null;
  var t = PAD_VIEW.toolAt(x, y);
  var ins = function(pt, P){
    var c = false;
    for (var i = 0, j = P.length - 1; i < P.length; j = i++){
      var a = P[i], b = P[j];
      if ((a[1] > pt[1]) !== (b[1] > pt[1]) && pt[0] < (b[0] - a[0]) * (pt[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
    }
    return c;
  };
  var area = function(P){ var s2 = 0; for (var i = 0, j = P.length - 1; i < P.length; j = i++) s2 += P[j][0] * P[i][1] - P[i][0] * P[j][1]; return Math.abs(s2) / 2; };
  var best = null, bestA = Infinity, near = null, nearD = 12;
  PAD.rings.forEach(function(r){
    if (r.z !== PAD.z || (r.inst || 0) === not || !r.points || r.points.length < 3) return;
    if (ins([t[0], t[1]], r.points)){ var a = area(r.points); if (a < bestA){ bestA = a; best = r; } }
    r.points.forEach(function(p){
      var q = PAD_VIEW.pxAt([p[0], p[1], PAD.z]), d = Math.hypot(q[0] - x, q[1] - y);
      if (d < nearD){ nearD = d; near = r; }
    });
  });
  var hit = best || near;
  return hit ? (hit.inst || 0) : null;
}
function padMergeInto(from, into){
  if (!PAD || from === into) return;
  var S = UJ.organelleseg;
  var mine = PAD.rings.filter(function(r){ return (r.inst || 0) === from; });
  if (!mine.length){ padSay("Drawing " + (from + 1) + " has no contours to merge.", true); return; }
  padHistNote();
  var zs = {};
  mine.forEach(function(r){ r.inst = into; zs[r.z] = 1; });
  /* where the two met on a section, touching contours become one; a contour inside another is a hole
     and stays one */
  var joined = 0;
  if (S && S.union && S.inside) Object.keys(zs).forEach(function(zk){
    var z = +zk, here = PAD.rings.filter(function(r){ return r.z === z && (r.inst || 0) === into; });
    if (here.length < 2) return;
    var within = function(P, Q){ return P.every(function(q){ return S.inside(q, Q); }); };
    var holes = here.filter(function(r){ return here.some(function(o){ return o !== r && within(r.points, o.points); }); });
    var solid = here.filter(function(r){ return holes.indexOf(r) < 0; });
    if (solid.length < 2) return;
    var bb = [Infinity, Infinity, -Infinity, -Infinity];
    solid.forEach(function(r){ r.points.forEach(function(q){ bb[0] = Math.min(bb[0], q[0]); bb[1] = Math.min(bb[1], q[1]); bb[2] = Math.max(bb[2], q[0]); bb[3] = Math.max(bb[3], q[1]); }); });
    var pieces = S.union(solid.map(function(r){ return r.points; }), Math.max(1, Math.max(bb[2] - bb[0], bb[3] - bb[1]) / 400))
      .filter(function(P){ return P.length >= 3; });
    if (!pieces.length || pieces.length >= solid.length) return;            // nothing touched: leave them as drawn
    joined++;
    var keep = PAD.rings.filter(function(r){ return solid.indexOf(r) < 0; });
    pieces.forEach(function(P){ keep.push(Object.assign({}, solid[0], { points: P })); });
    PAD.rings = keep;
  });
  /* what the dataset should do about it, worked out when it is saved (padMergedIdFor, padMergeCleanup) */
  var sidFrom = (typeof PAD_EDIT_IDS !== "undefined" && PAD_EDIT_IDS[String(from)]) || "";
  var nameFrom = "";
  try { nameFrom = (typeof tracingKindFor === "function" && tracingKindFor(from).name) || ""; } catch (_e){}
  PAD.merges = (PAD.merges || []).filter(function(m){ return m.from !== from; });
  PAD.merges.push({ from: from, into: into, sidFrom: sidFrom, name: nameFrom, at: new Date().toISOString() });
  var sidInto = (typeof PAD_EDIT_IDS !== "undefined" && PAD_EDIT_IDS[String(into)]) || "";
  PAD_MERGE = null;
  if ((PAD.inst || 0) !== into){ try { tracingStoreKindOf(PAD.inst); } catch (_e){} UJ.tracepad.setInstance(PAD, into); try { tracingShowKindOf(into); } catch (_e){} }
  padInstances(); padPaint(); padRings();
  try { draftSoon(); } catch (_e){}
  padSay("Drawing " + (from + 1) + (nameFrom ? " “" + nameFrom + "”" : "") + " merged into drawing " + (into + 1) + ": "
    + mine.length + " contour" + (mine.length === 1 ? "" : "s")
    + (joined ? ", joined into one where they touched on " + joined + " section" + (joined === 1 ? "" : "s") : "") + ". "
    + (sidFrom && sidInto ? "Add drawing " + (into + 1) + " to the dataset to save it; its old tracing is then deleted from the dataset (only its maker or a moderator can). "
       : sidFrom ? "Add it to the dataset to save it: it becomes a new version of the merged-in tracing, so nothing is left over. "
       : "Add it to the dataset to save it. ")
    + "Ctrl+Z undoes the merge.");
}
/* a drawing with no dataset id of its own that a dataset tracing was merged into is saved as a version
   of that one -- only while the merge stands (the merged-in drawing has no contours left) */
function padMergedIdFor(inst){
  if (!PAD || !PAD.merges) return "";
  for (var i = 0; i < PAD.merges.length; i++){
    var m = PAD.merges[i];
    if (m.into !== inst || !m.sidFrom) continue;
    if (PAD.rings.some(function(r){ return (r.inst || 0) === m.from; })) continue;
    return m.sidFrom;
  }
  return "";
}
/* after tracing t was accepted: delete from the dataset every tracing that was merged into it. Reads
   t.merged_away (set by tracingCurrentAll), not the pad, which is empty by then. */
function padMergeCleanup(t){
  try {
    if (!t || !t.merged_away || !t.merged_away.length) return;
    var list = t.merged_away.slice();
    t.merged_away = [];
    try { tracingWrite(TRACINGS_KEPT); } catch (_e){}
    if (typeof PAD !== "undefined" && PAD && PAD.merges)
      PAD.merges.forEach(function(m){ if (list.some(function(x){ return x.sid === m.sidFrom; })) m.done = true; });
    list.forEach(function(x, i){
      setTimeout(function(){ padMergeDelete(x.sid, x.name, t.name); }, 2000 + i * 1500);   // after the new version is in
    });
  } catch (e){ try { console.warn("[tracing] merge clean-up", e); } catch (_e){} }
}
/* the merged-in tracing, out of the dataset -- the backend's "delete for everyone", which only its
   maker or a moderator may use; anyone else is told, in words that say what to do */
async function padMergeDelete(sid, name, into){
  try { var row = tracingSharedRow(sid); if (row && row.name) name = row.name; } catch (_e){}
  var what = name ? "“" + name + "”" : "the merged-in tracing";
  if (typeof REPORT_ENDPOINT === "undefined" || !REPORT_ENDPOINT) return;
  if (!tracingMe()){ tracingSay(what + " was merged into “" + into + "” but is still in the dataset: sign in with Google, then delete it from the list.", true); return; }
  var res = null;
  try { res = await tracingPost({ type: "traced_structure_delete", credential: GOOGLE_CREDENTIAL, structureId: sid }); } catch (_e){ res = null; }
  if (!res || !res.ok){
    tracingSay(what + " was merged into “" + into + "”, but it could NOT be deleted from the dataset: "
      + ((res && res.error) || "no answer from the server") + " Until then it is listed twice.", true);
    return;
  }
  TRACING_SHARED = (TRACING_SHARED || []).filter(function(t){ return t.structureId !== sid; });
  TRACINGS_KEPT = TRACINGS_KEPT.filter(function(t){ return t.id !== sid; });
  tracingWrite(TRACINGS_KEPT);
  try { tracingRenderList(); } catch (_e){}
  try { tracingRenderShared(); } catch (_e2){}
  tracingSay(what + " was merged into “" + into + "” and has been deleted from the dataset"
    + (res.removed === false ? " (it was already gone)" : "") + ". A copy is kept in the history.");
}
/* ── DRAWINGS DELETED FROM THE PAD (2026-11-27) ─────────────────────────────────────────────
   PAD.removed: the dataset tracings whose drawings were deleted with the chip's ×. Taken when the pad
   is added to the dataset (the pad is emptied straight after), minus anything still being saved. */
function padRemovedTake(all){
  if (typeof PAD === "undefined" || !PAD || !PAD.removed || !PAD.removed.length) return [];
  var keep = (all || []).map(function(t){ return t.id; });
  var list = PAD.removed.filter(function(x){ return x.sid && keep.indexOf(x.sid) < 0; });
  PAD.removed = [];
  return list;
}
function tracingSayMore(msg, bad){
  var el = document.getElementById("tracingStatus");
  if (!el){ return; }
  el.innerHTML += ' <span' + (bad ? ' style="color:var(--bad)"' : '') + '>' + escHtml(msg) + '</span>';
}
async function padRemovedDelete(list, alone){
  if (!list || !list.length) return;
  if (typeof REPORT_ENDPOINT === "undefined" || !REPORT_ENDPOINT) return;
  if (alone){ try { tracingPendingClear(); } catch (_e){} try { draftClear(); } catch (_e){} }
  if (alone) tracingSay("Deleting " + list.length + " tracing" + (list.length === 1 ? "" : "s") + " you removed from the pad…");
  if (!tracingMe()){ tracingSayMore("The tracing" + (list.length === 1 ? "" : "s") + " you removed from the pad "
    + (list.length === 1 ? "is" : "are") + " still in the dataset: sign in with Google first.", true); return; }
  await new Promise(function(res){ setTimeout(res, alone ? 0 : 1500); });
  for (var i = 0; i < list.length; i++){
    var x = list[i], what = x.name ? "“" + x.name + "”" : "a tracing";
    var res = null;
    try { res = await tracingPost({ type: "traced_structure_delete", credential: GOOGLE_CREDENTIAL, structureId: x.sid }); } catch (_e){ res = null; }
    if (!res || !res.ok){
      tracingSayMore(what + " (removed from the pad) could NOT be deleted from the dataset: " + ((res && res.error) || "no answer from the server"), true);
      continue;
    }
    TRACING_SHARED = (TRACING_SHARED || []).filter(function(t){ return t.structureId !== x.sid; });
    TRACINGS_KEPT = TRACINGS_KEPT.filter(function(t){ return t.id !== x.sid; });
    tracingWrite(TRACINGS_KEPT);
    tracingSayMore(what + " was deleted from the dataset" + (res.removed === false ? " (it was already gone)" : "") + ".");
  }
  try { tracingRenderList(); } catch (_e){}
  try { tracingRenderShared(); } catch (_e2){}
}
/* the white rim round the hovered drawing, and the numbers */
function padMergePaint(g, px){
  if (!PAD || !PAD_VIEW) return;
  var show = PAD_MERGE != null || padMergeNums();
  if (PAD_HILITE != null){
    PAD.rings.forEach(function(r){
      if (r.z !== PAD.z || (r.inst || 0) !== PAD_HILITE) return;
      g.beginPath();
      r.points.forEach(function(p, i){ var q = px([p[0], p[1], PAD.z]); if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); });
      g.closePath(); g.strokeStyle = "rgba(255,255,255,.95)"; g.lineWidth = 5; g.stroke();
      g.strokeStyle = padInstColour(r.inst || 0); g.lineWidth = 2; g.stroke();
    });
  }
  if (!show && PAD_HILITE == null) return;
  g.save();
  g.font = "700 12px system-ui, sans-serif"; g.textBaseline = "middle"; g.textAlign = "center";
  PAD.rings.forEach(function(r){
    if (r.z !== PAD.z || !r.points || !r.points.length) return;
    var k = r.inst || 0;
    if (!show && k !== PAD_HILITE) return;
    var top = null;
    r.points.forEach(function(p){ var q = px([p[0], p[1], PAD.z]); if (!top || q[1] < top[1]) top = q; });
    var lbl = String(k + 1) + (PAD_MERGE != null && k === PAD_MERGE ? " ← keep" : "");
    var y = Math.max(8, top[1] - 9);
    g.lineWidth = 3.5; g.strokeStyle = "rgba(0,0,0,.85)"; g.strokeText(lbl, top[0], y);
    g.fillStyle = padInstColour(k); g.fillText(lbl, top[0], y);
  });
  g.restore();
}
/* the click that picks the drawing to merge in; everything else on the pad is left alone */
var PAD_MERGE_DOWN = null;
function padMergeEvent(e){
  if (PAD_MERGE == null) return;
  var cv = document.getElementById("tracePad");
  if (!cv || e.target !== cv || e.shiftKey || e.altKey) return;            // shift still moves the field
  e.stopImmediatePropagation(); e.preventDefault();
  if (e.type === "pointerdown"){ PAD_MERGE_DOWN = { x: e.offsetX, y: e.offsetY, b: e.button }; return; }
  if (e.type !== "pointerup") return;
  var dn = PAD_MERGE_DOWN; PAD_MERGE_DOWN = null;
  if (!dn || dn.b !== 0 || Math.abs(e.offsetX - dn.x) > 5 || Math.abs(e.offsetY - dn.y) > 5) return;
  var inst = padMergeHit(e.offsetX, e.offsetY, PAD_MERGE);
  if (inst == null){ padSay("No other drawing there — click inside or on the edge of the contour to merge into drawing " + (PAD_MERGE + 1) + ".", true); return; }
  padMergeInto(inst, PAD_MERGE);
}
(function(){
  if (window.__padMergeWired) return; window.__padMergeWired = true;
  ["pointerdown", "pointerup", "mousedown", "mouseup", "click", "dblclick"].forEach(function(ev){
    document.addEventListener(ev, padMergeEvent, true);
  });
  document.addEventListener("keydown", function(e){
    if (PAD_MERGE != null && e.key === "Escape"){ e.preventDefault(); padMergeStop("Stopped merging."); }
  }, true);
})();
function padInstances(){
  const box = document.getElementById("tracePadInsts");
  if (!box || !PAD) return;
  const list = UJ.tracepad.instances(PAD);
  /* The option is a question about telling two things apart, so it is not asked until there are
     two -- and it stays once it has been answered yes, or turning it on would hide its own tick. */
  const row = document.getElementById("tracingEachRow");
  if (row) row.style.display = (list.length > 1 || tracingEachOwn()) ? "flex" : "none";
  box.innerHTML = list.map(function(it){
    const on = (it.inst === (PAD.inst || 0));
    return '<button type="button" class="hist-chip padinst" data-inst="' + it.inst + '" '
      + 'style="display:inline-flex;align-items:center;gap:5px;'
      + (on ? "outline:2px solid var(--accent);" : "") + '" title="'
      + (on ? "The one you are drawing now \u2014 click to go to it" : "Draw on this one, here \u2014 click again to go to it") + ' — '
      + it.contours + ' contour(s) on ' + it.sections + ' section(s)">'
      + '<span class="padswatch" style="width:9px;height:9px;border-radius:2px;background:'
      + escHtml(padInstColour(it.inst)) + '"></span>' + (it.inst + 1)
      /* Its own type on the chip once they can differ -- with the option off the label would be the
         same word repeated down the strip, which is noise. */
      + (tracingEachOwn()
          ? ' <span style="opacity:.75;max-width:90px;overflow:hidden;text-overflow:ellipsis;'
            + 'white-space:nowrap">' + escHtml(tracingKindFor(it.inst).name || "?") + '</span>'
          : '')
      + (it.contours ? '' : ' <span style="opacity:.6">empty</span>')
      /* Nothing drawn yet is nothing to delete, and nothing to go to either. */
      + (it.contours
          ? ' <span class="padx" data-inst="' + it.inst + '" title="Delete this drawing"'
            + ' style="padding:0 2px;opacity:.75">\u00d7</span>'
          : '') + '</button>';
  }).join("")
    /* merging, and the numbers (2026-11-27) -- see MERGING TWO DRAWINGS above */
    + (list.filter(function(x){ return x.contours; }).length > 1
        ? ' <button type="button" class="hist-chip" id="tracePadMergeBtn" title="Merge another drawing into this one (the one marked): '
          + 'press, then click a contour of the other drawing on the pad, or its chip. Ctrl+Z undoes it." style="'
          + (PAD_MERGE != null ? 'outline:2px solid var(--accent);' : '') + '">'
          + (PAD_MERGE != null ? '\u21c4 merging into ' + (PAD_MERGE + 1) + ' \u2014 click the other one (Esc stops)' : '\u21c4 merge into ' + ((PAD.inst || 0) + 1)) + '</button>'
          + ' <label style="font-size:11px;display:inline-flex;align-items:center;gap:4px;cursor:pointer" title="Write each drawing\'s number beside its contours on the pad, in its own colour">'
          + '<input type="checkbox" id="tracePadNums"' + (PAD_NUMS_ON ? ' checked' : '') + '> numbers on the pad</label>'
        : '');
  (function(){
    var mb = document.getElementById("tracePadMergeBtn");
    if (mb) mb.addEventListener("click", function(){ padMergeStart(); });
    var nb = document.getElementById("tracePadNums");
    if (nb) nb.addEventListener("change", function(){ PAD_NUMS_ON = nb.checked; padPaint(); });
  })();
  [].slice.call(box.querySelectorAll(".padinst")).forEach(function(b){
    /* pointing at a chip lights its drawing up on the pad (2026-11-27) */
    b.addEventListener("mouseenter", function(){ PAD_HILITE = +b.dataset.inst; padPaint(); });
    b.addEventListener("mouseleave", function(){ if (PAD_HILITE === +b.dataset.inst){ PAD_HILITE = null; padPaint(); } });
    b.addEventListener("click", function(ev){
      /* merging: a chip of another drawing is the one to merge in */
      if (PAD_MERGE != null && !(ev.target && ev.target.closest && ev.target.closest(".padx"))){
        if (+b.dataset.inst !== PAD_MERGE) padMergeInto(+b.dataset.inst, PAD_MERGE);
        return;
      }
      /* The × asks before it does anything (2026-09-23). Søren: "I should be able to delete one of
         the drawings, but give a warning first." */
      if (ev.target && ev.target.closest && ev.target.closest(".padx")){
        padInstAsk(+b.dataset.inst);
        return;
      }
      /* What is in the type boxes belongs to the one being LEFT, and the one being arrived at puts
         its own there. Storing first is what makes the strip a set of tabs rather than a row of
         buttons that quietly copy one structure's type onto the next. */
      /* ── FIRST CLICK CHOOSES, SECOND CLICK GOES (2026-11-08) ─────────────────────
         Søren: "when you click one of the segmentations to change to it in the tracing pad, it jumps
         to the middle of it. Sometimes I just want to segment it where I am. Perhaps it should
         change to it first time you click it and then if you click it again it jumps to the
         center?" A chip that is not the current one is now only made current; clicking the current
         one is what moves the view to it. */
      const again = (+b.dataset.inst === (PAD.inst || 0));
      tracingStoreKindOf(PAD.inst);
      UJ.tracepad.setInstance(PAD, +b.dataset.inst);
      tracingShowKindOf(PAD.inst);
      const col = document.getElementById("tracingColor");
      if (col) col.value = padInstColour(PAD.inst);
      padPaint(); padRings();
      /* ...AND GOES TO IT. The tooltip on this chip has said "Go back to this one" since it was
         written; until 2026-09-23 it only changed the selection and left the view where it was,
         which on a cell forty sections deep is the difference between a click and a search. */
      var went = again ? padGoToInst(PAD.inst) : null;
      padSay("Drawing number " + (PAD.inst + 1) + " now — anything you draw joins that one."
        + (went ? (went.moved ? " Moved to it, on section " + went.z + "."
                              : " It is at " + went.at[0] + ", " + went.at[1] + " here.")
                : (again ? "" : " Staying where you are \u2014 click it again to go to it."))
        + (tracingEachOwn() ? " The type box above is its own." : ""));
    });
  });
}

/* ── ASKING BEFORE A DRAWING GOES ──────────────────────────────────────────────  2026-09-23
   Søren: "I should be able to delete one of the drawings, but give a warning first."

   It NAMES AND COUNTS. "Delete number 3?" does not say that an afternoon goes with it, so the bar
   says how many contours on how many sections -- the two numbers that say how much work it was.

   AND IT SAYS WHAT IS NOT DELETED. A drawing opened from the dataset still has its rows and its
   file up there; taking it off the pad is taking it out of your hands, not withdrawing it from
   everybody. Somebody who thinks this retracts a published tracing will either not press it when
   they should, or press it believing they have retracted something they have not.

   The bar replaces the strip rather than sitting over it, so nothing is hidden behind it and
   padInstances() puts the strip back whichever button is pressed. */
function padInstAsk(inst){
  const box = document.getElementById("tracePadInsts");
  if (!box || !PAD) return;
  const it = UJ.tracepad.instances(PAD).filter(function(x){ return x.inst === inst; })[0];
  if (!it || !it.contours) return;
  const what = (typeof tracingKindFor === "function" && tracingKindFor(inst).name) || "";
  const shared = (typeof PAD_EDIT_IDS !== "undefined" && PAD_EDIT_IDS[String(inst)]) || "";
  box.innerHTML = '<span style="color:var(--bad)">Delete drawing ' + (inst + 1)
    + (what ? ' \u201c' + escHtml(what) + '\u201d' : '') + '? '
    + it.contours + ' contour' + (it.contours === 1 ? '' : 's') + ' on '
    + it.sections + ' section' + (it.sections === 1 ? '' : 's') + ' would go, and that cannot be '
    + 'undone.</span> '
    + (shared ? '<span class="hint">It came from the dataset: it is deleted from the dataset too when you next '
                + 'add this pad to the dataset (if you made it, or are a moderator).</span> ' : '')
    + '<button type="button" class="hist-chip padgo" data-go="' + inst + '" '
    + 'style="color:var(--bad)">Delete it</button> '
    + '<button type="button" class="hist-chip padkeep" data-keep="' + inst + '">Keep it</button>';
  const keep = box.querySelector(".padkeep");
  if (keep) keep.addEventListener("click", function(){
    padInstances();
    padSay("Kept. Nothing was deleted.");
  });
  const go = box.querySelector(".padgo");
  if (go) go.addEventListener("click", function(){
    const gone = UJ.tracepad.deleteInstance(PAD, inst);
    /* ── AND OUT OF THE DATASET, WHEN THE PAD IS ADDED (2026-11-27) ──────────────────────
       Søren: "If I delete a tracing from the tracing pad and then press use these contours and add
       to the dataset, the tracing is not deleted." Noted here, acted on by tracingKeep. */
    if (shared){
      var rowNm = ""; try { var rw = tracingSharedRow(shared); rowNm = (rw && rw.name) || ""; } catch (_e){}
      PAD.removed = (PAD.removed || []).filter(function(x){ return x.sid !== shared; });
      PAD.removed.push({ sid: shared, name: rowNm || what || "" });
    }
    /* Its type, its colour and the dataset tracing it was opened from are keyed by its number, and
       a number that no longer names anything must not go on answering for one. */
    try { delete PAD_INST_KIND[String(inst)]; } catch (_e){}
    try { delete PAD_INST_COLOUR[String(inst)]; } catch (_e){}
    try { delete PAD_EDIT_IDS[String(inst)]; } catch (_e){}
    if (typeof PAD_EDIT_ID !== "undefined" && PAD_EDIT_ID && PAD_EDIT_ID === shared) PAD_EDIT_ID = "";
    tracingShowKindOf(PAD.inst);
    padPaint(); padRings();          // which redraws the strip, the volume, the draft and the 3D
    padSay("Drawing " + (inst + 1) + " deleted \u2014 " + gone + " contour"
      + (gone === 1 ? "" : "s") + " gone. Drawing " + (PAD.inst + 1) + " is the one you are on now."
      + (shared ? " Its tracing is deleted from the dataset when you add this pad to the dataset." : ""));
  });
}

/* ── WHICH MACHINE THIS IS, ASKED ONCE ──────────────────────────────────────────  2026-09-17
   Søren: *"Make sure that all the commands work for mac also."* Nearly all of them already did --
   shift, the arrow keys, comma and full stop, dragging a point, the wheel in the 3D panel are the
   same gesture on both. ONE genuinely differs, and it is the one added today: CTRL+CLICK IS THE
   SECONDARY CLICK ON macOS. Every ordinary right-click a Mac user makes arrives with ctrlKey set,
   so "ctrl+click removes the whole contour" would remove a contour every time they tried to delete
   a single point. Cmd there, Ctrl everywhere else.

   navigator.userAgentData.platform where it exists; navigator.platform where it does not, which is
   deprecated and still the only one Safari answers. Neither is spoof-proof and neither has to be:
   the cost of guessing wrong is a gesture that does nothing, and the panel below spells out which
   key this page thinks you have. */
var PAD_MAC = (function(){
  try {
    var pl = (navigator.userAgentData && navigator.userAgentData.platform)
          || navigator.platform || navigator.userAgent || "";
    return /mac|iphone|ipad|ipod/i.test(pl);
  } catch (e){ return false; }
})();
var PAD_MOD = PAD_MAC ? "\u2318 Cmd" : "Ctrl";
/* What a "right-click" is, in words, on the machine reading this. On a Mac it is ctrl+click or a
   two-finger click; naming it "right-click" to somebody on a trackpad with no right button is the
   kind of instruction that reads as "this feature is not for you". */
var PAD_RIGHT = PAD_MAC ? "ctrl+click (or a two-finger click)" : "right-click";

function padSay(msg, bad){
  const el = document.getElementById("tracePadSay");
  if (el){ el.textContent = msg; el.style.color = bad ? "var(--bad)" : ""; }
}

/* ── THE SEGMENTATION, UNDER THE CONTOURS ───────────────────────────────────────  2026-09-17
   Søren: *"There should be an option to show the segmentation of the root ID and the nucleus ID of
   the cell in the EM window."*

   The ids are the card's own boxes, which is what makes this about ONE cell rather than a coloured
   mosaic of the whole volume: the root ID in magenta, the nucleus ID in blue, over the section the
   pad has just drawn. Best-effort by design — a cell the segmentation does not have is exactly the
   case this pad exists for, and the tick failing to find anything must not cost the section. */
function padSegSay(msg, bad){
  const el = document.getElementById("tracePadSegSay");
  if (!el) return;
  el.textContent = msg || "";
  el.style.color = bad ? "var(--bad)" : "";
}
/* ── THE MODEL'S SUGGESTIONS ─────────────────────────────────────────────────────  2026-10-30
   core/organelleml.js does the work; the pad only asks after each finished section and repaints
   when the answer comes back. Not awaited by padDraw: a section must never wait for a guess. */
function padAiAvailable(){
  return !!(UJ.organelleml && UJ.organelleml.available());
}
function padAiTickSync(){
  var box = document.getElementById("tracePadAi");
  if (!box) return;
  var ok = padAiAvailable();
  var lab = (box.closest && box.closest("label")) || box;
  var say = document.getElementById("tracePadAiSay");
  lab.style.display = ok ? "" : "none";
  if (say) say.style.display = ok ? "" : "none";
  var dkb = document.getElementById("tracePadAiDark");
  if (dkb){ var dl = (dkb.closest && dkb.closest("label")) || dkb; dl.style.display = ok ? "" : "none";
            dkb.checked = ok && UJ.organelleml.dark(); }
  var d3b = document.getElementById("tracePadAi3d");
  if (d3b){ var d3l = (d3b.closest && d3b.closest("label")) || d3b; d3l.style.display = ok ? "" : "none";
            d3b.checked = ok && !!(UJ.organelleml.threeD && UJ.organelleml.threeD()); }
  var fx = document.getElementById("tracePadAiFix");
  if (fx){ var fl = (fx.closest && fx.closest("label")) || fx; fl.style.display = ok ? "" : "none"; if (!ok) fx.checked = false; }
  var vqb = document.getElementById("tracePadVerify"); if (vqb) vqb.style.display = ok ? "" : "none";
  if (!ok) box.checked = false;
  else if (UJ.organelleml.on() && !box.checked){ box.checked = true; padAiRun(); }
  try { padCpSync(); } catch (_e){}
}
function padAiOn(){
  var b = document.getElementById("tracePadAi");
  return !!(b && b.checked && padAiAvailable());
}
/* NO JUMPING (2026-11-13, Søren: "It is really annoying that the tracing pad keep jumping up and down when more or
   less organelles are shown."). The status lines and the kind chips above the pad change height with every section --
   one row of chips or two, a line of status or three -- and everything below moved with them. Each of them now keeps
   the tallest height it has had while the pad is open: it can grow (once), never shrink, so the pad stays put.
   padOpen() lets them go again. */
var PAD_HOLD_IDS = ["tracePadAiSay", "tracePadAiKinds", "tracePadAiOutSay"];
function padHold(el){
  if (!el || !el.offsetParent) return;
  var h = el.offsetHeight, was = parseFloat(el.dataset.holdH || "0");
  if (h > was){ el.dataset.holdH = String(h); el.style.minHeight = h + "px"; }
}
function padHoldRelease(){
  PAD_HOLD_IDS.forEach(function(id){ var el = document.getElementById(id); if (el){ el.style.minHeight = ""; delete el.dataset.holdH; } });
}
function padHoldAll(){ PAD_HOLD_IDS.forEach(function(id){ padHold(document.getElementById(id)); }); }
function padAiSay(msg, bad){
  const el = document.getElementById("tracePadAiSay");
  if (!el) return;
  el.textContent = msg || "";
  el.style.color = bad ? "var(--bad)" : "";
  /* The kind chips under it (2026-11-04: "too crowded ... select for a certain organelle type"). */
  try { if (window.UJ && UJ.organelleml && UJ.organelleml.chips) UJ.organelleml.chips(document.getElementById("tracePadAiKinds"), (typeof PAD !== "undefined" && PAD) ? PAD.z : null); } catch (_e){}
  padHoldAll();
}
document.addEventListener("ujorgfilter", function(){
  try { padPaint(); padAiSay(UJ.organelleml.summary()); } catch (_e){}
});
/* ── CORRECTING THE MODEL ─────────────────────────────────────────────────────  2026-10-30
   Søren: *"Can we train it just by it guessing and then instead of saying yes or no, I can tell it
   exactly what it is and that trains it?"* With "correct it" ticked, a click on the pad opens a
   small form instead of dropping a vertex: on one of the model's marks it asks whether the mark is
   right, what it really is, whether nothing is there, or whether it is an imaging artifact (fold,
   knife mark, dirt -- kind "imaging_artifact"); anywhere else it asks what the missed organelle or
   artifact is. The answer goes out as an ordinary organelle_location report -- no new backend
   type, since `kind` is free text there -- with NO nucleus id (a correction is about a place, not a
   claim about a cell, so it never touches the Master cell list), path "ai-correction" and source
   "ai_correction". "Nothing there" is kind "not_an_organelle", which the training notebook reads as
   background. */
/* ── AI OUTLINES ──────────────────────────────────────────────────────────────────  2026-10-31
   core/organelleseg.js does the work. A click in outline mode becomes a contour of the structure
   being drawn (PAD.inst) on this section -- the same object a hand-drawn ring is, so everything the
   pad already does to rings (drag, delete, undo, volume, publish) applies unchanged. */
var PAD_AI_LAST = null;           // { z, points } -- what Follow carries on from
function padAiOutAvailable(){ return !!(UJ.organelleseg && (UJ.organelleseg.available() || UJ.organelleseg.available("nucleus"))); }
/* WHICH OUTLINE MODEL (2026-11-02): the nucleus one while the structure being drawn is a nucleus --
   its type set in its row, or in the type box -- and the organelle one otherwise. A click the
   organelle model finds nothing under gets a second try with the nucleus model. */
var PAD_AI_MODEL = {};       // structure number -> the outline model that drew it
function padAiModel(){
  var S = UJ.organelleseg;
  if (!(S && S.available("nucleus"))) return "seg";
  if (!S.available()) return "nucleus";
  try { if (tracingKindFor(PAD ? PAD.inst : 0).kind === "nucleus") return "nucleus"; } catch (_e){}
  return "seg";
}
function padAiOutMode(){
  var b = document.getElementById("tracePadAiOut");
  return !!(b && b.checked && padAiOutAvailable());
}
function padAiOutSay(msg, bad){
  var el = document.getElementById("tracePadAiOutSay");
  if (!el) return;
  el.textContent = msg || ""; el.style.color = bad ? "var(--bad)" : "";
  padHold(el);
}
function padAiOutTickSync(){
  var ok = padAiOutAvailable();
  ["tracePadAiOut", "tracePadAiFollowBack", "tracePadAiFollowOn", "tracePadAiOutSay"].forEach(function(id){
    var el = document.getElementById(id); if (!el) return;
    var lab = (el.tagName === "INPUT" && el.closest && el.closest("label")) || el;
    lab.style.display = ok ? "" : "none";
  });
  var b = document.getElementById("tracePadAiOut"); if (b && !ok) b.checked = false;
  try { padCpSync(); } catch (_e){}
}
/* The OTHER structures' rings on one section: an AI outline is never drawn over them (2026-11-01). */
function padAiOthers(z){
  return PAD.rings.filter(function(r){ return r.z === z && (r.inst || 0) !== (PAD.inst || 0); }).map(function(r){ return r.points; });
}
/* This structure's rings on one section. */
function padAiMine(z){
  return PAD.rings.filter(function(r){ return r.z === z && (r.inst || 0) === (PAD.inst || 0); });
}
async function padAiOutlineAt(e){
  if (!PAD_VIEW || !PAD) return;
  var t = PAD_VIEW.toolAt(e.offsetX, e.offsetY), z = PAD.z, add = !!e.shiftKey || PAD_TOOL === "aiadd";
  padAiOutSay(add ? "Adding that part\u2026" : "Outlining\u2026");
  try {
    var others = padAiOthers(z);
    if (others.some(function(P){ return UJ.organelleseg.inside([t[0], t[1]], P); })){
      padAiOutSay("That spot is already traced as another structure. Pick that structure in the list to change it, or click outside it.", true); return;
    }
    /* WHAT THE AI CAN OUTLINE (2026-11-13). Søren tried GFAP and was told "No nucleus found": the AI knows
       lysosomes and mitochondria (seg) and nuclei, and a click on anything else fell through to the nucleus
       model. A structure named as something else now says so before trying. */
    var kNow = ""; try { kNow = String((tracingKindFor(PAD ? PAD.inst : 0) || {}).kind || ""); } catch (_e){}
    /* the kinds come from seg.json (the notebook lists the ones it outlines well); nuclei have their own model */
    var known = null; try { known = UJ.organelleseg.kinds ? await UJ.organelleseg.kinds() : null; } catch (_e){}
    known = (known && known.length ? known : ["lysosome", "mitochondria"]).concat(["nucleus", "mitochondrion"]);
    /* A TYPE NOBODY CHOSE FOR THIS STRUCTURE DOES NOT BLOCK IT (2026-11-24, Søren on his phone: "it won't let me
       click on any organelle ... It says it when I click mitochondria"). A new structure inherits the type box --
       there Smooth endoplasmic reticulum, left from the last one -- and every click on a mitochondrion was refused
       for a type he never gave it. Only a type picked for THIS structure (its own row, or the box picked by hand
       once it has an outline) refuses now; a structure with no outline of its own and an inherited type is
       outlined, and the AI names it as it does any new structure. When it does refuse, one tap gives the
       structure a type the AI knows and outlines the spot that was clicked. */
    var kIdx = String(PAD ? (PAD.inst || 0) : 0), ownK = PAD_INST_KIND[kIdx];
    var hasOwnRings = PAD ? PAD.rings.some(function(r){ return String(r.inst || 0) === kIdx; }) : false;
    var chosenHere = !!(ownK && ownK.user) || (!tracingEachOwn() && TRACING_WHAT_USER && hasOwnRings);
    if (kNow && known.indexOf(kNow.toLowerCase()) < 0 && chosenHere){
      var kName = kNow; try { kName = (tracingKindFor(PAD ? PAD.inst : 0).name || kNow); } catch (_e){}
      var list = known.filter(function(k){ return k !== "mitochondrion"; }).join(", ");
      padAiOutSay("This structure is " + kName + ", which the AI outline does not know yet (it knows: " + list + ") — draw it by hand (✎ or ✍), or make it one the AI knows:", true);
      try {
        var sayEl = document.getElementById("tracePadAiOutSay"), selW = document.getElementById("tracingWhat");
        var again = { offsetX: e.offsetX, offsetY: e.offsetY, shiftKey: e.shiftKey };
        [["mitochondria", "Mitochondria"], ["lysosome", "Lysosome"], ["__nucleus", "Nucleus"]].forEach(function(kv){
          var has = kv[0] === "__nucleus" || (selW && [].some.call(selW.options, function(o){ return o.value === kv[0]; }));
          if (!has || !sayEl) return;
          var bt = document.createElement("button"); bt.type = "button"; bt.className = "idbtn";
          bt.style.cssText = "width:auto;padding:3px 10px;margin:4px 6px 0 0;font-size:12px"; bt.textContent = kv[1];
          bt.addEventListener("click", function(ev){
            ev.preventDefault(); ev.stopPropagation();
            PAD_INST_KIND[kIdx] = Object.assign({ value: kv[0], user: true }, tracingWhatOf(kv[0]));
            var others = UJ.tracepad.instances(PAD).filter(function(x){ return String(x.inst || 0) !== kIdx; });
            var each = document.getElementById("tracingEachOwn");
            if (others.length && each && !each.checked) each.checked = true;      // the others keep their own types
            else if (!others.length && selW){ selW.value = kv[0]; selW.dispatchEvent(new Event("change")); TRACING_WHAT_USER = true; }
            try { tracingEachRender(true); padInstances(); } catch (_e){}
            padAiOutlineAt(again);
          });
          sayEl.appendChild(document.createTextNode(" ")); sayEl.appendChild(bt);
        });
      } catch (_e){}
      return;
    }
    var model = padAiModel();
    var o = await UJ.organelleseg.outline([t[0], t[1]], z, { model: model });
    if (!o && model === "seg" && UJ.organelleseg.available("nucleus")){
      model = "nucleus"; o = await UJ.organelleseg.outline([t[0], t[1]], z, { model: model });
    }
    if (o) PAD_AI_MODEL[String(PAD.inst || 0)] = model;
    if (o && UJ.organelleseg.clip) o = UJ.organelleseg.clip(o, others, [t[0], t[1]]);
    if (!o){ padAiOutSay(model === "nucleus"
        ? "No nucleus found under that click \u2014 click inside it, nearer the middle, or draw it by hand."
        : "No lysosome or mitochondrion found under that click \u2014 click nearer its middle, or draw it by hand.", true); return; }
    var mine = padAiMine(z);
    if (add && mine.length){
      /* SHIFT+CLICK ADDS THE PART IT MISSED (2026-11-01). The new outline and this structure's
         rings on this section are merged: pieces that touch become one ring. */
      var merged = UJ.organelleseg.union(mine.map(function(r){ return r.points; }).concat([o.points]), 2);
      PAD.rings = PAD.rings.filter(function(r){ return mine.indexOf(r) < 0; });
      var keepKind = (mine.filter(function(r){ return r.aiKind; })[0] || {}).aiKind;
      merged.forEach(function(P){ PAD.rings.push({ z: z, inst: PAD.inst || 0, points: P, aiKind: keepKind }); });
      PAD_AI_LAST = { z: z, points: merged.reduce(function(a, b){ return UJ.organelleseg._area(b) > UJ.organelleseg._area(a) ? b : a; }) };
      padPaint(); padRings();
      padAiOutSay("Added: this section now has " + merged.length + " contour" + (merged.length > 1 ? "s" : "")
        + " for this structure (touching parts are merged into one).");
      return;
    }
    /* ONE OUTLINE PER PLACE (2026-11-01): a click inside a ring this structure already has here
       REPLACES that ring instead of laying a second one on top of it. */
    var hit = mine.filter(function(r){ return UJ.organelleseg.inside([t[0], t[1]], r.points)
                                             || UJ.organelleseg.inside(UJ.organelleseg.centroid(r.points), o.points); });
    if (hit.length) PAD.rings = PAD.rings.filter(function(r){ return hit.indexOf(r) < 0; });
    var ring = { z: z, inst: PAD.inst || 0, points: o.points };
    PAD.rings.push(ring);
    PAD_AI_LAST = { z: z, points: o.points, ring: ring };
    padPaint(); padRings();
    padAiTagKind(ring);
    padAiOutSay((hit.length ? "Replaced the outline here: " : "Outlined: ") + (o.areaNm2 / 1e6).toFixed(3) + " \u00b5m\u00b2, " + o.points.length
      + " points" + (o.clipped ? ", kept off the structure already traced next to it" : "") + ". Shift+click a missed part to add it, alt+drag to edit points, or follow \u25b6.");
  } catch (err){
    padAiOutSay(String(err && err.message || err), true);
  }
}
/* ── THE PANEL'S TOOLS ────────────────────────────────────────────────────────────  2026-11-01
   One tool at a time, so a phone has every gesture a keyboard has:
     hand    the pad's own clicks (the same as alt with the AI on)
     ai      AI outline              aiadd   AI outline, ADD PART (the same as shift+click)
     fix     correct the AI's marks  delring tap a contour (or inside it) to delete that one contour
   and one switch: sub  ⌫ -- freehand strokes cut away from the contour instead of adding to it.
   (2026-11-01, Søren: "X should delete only the tracing you click when it is activated. The
   backspace button should be combined with the freehand drawing to subtract from the tracing when
   you draw, in the same way freehand drawing without backspace should add to the drawing.")
   The ticks under the pad stay, for a keyboard; the two always agree. */
var PAD_TOOL = "hand";
var PAD_SUB = false;
var PAD_CTRLCUT = false;          // ctrl/cmd held at pointerdown: a drag cuts, a click removes the contour              // ⌫ on: a freehand stroke subtracts
/* ── UNDO THAT UNDOES THE LAST CHANGE ─────────────────────────────────────────────  2026-11-01
   Søren: "if I change something and press undo, it just deletes the whole tracing without just
   undoing." The pad's own undo only knew "last vertex, else last contour". Now the contours are
   noted before every gesture on the pad and every panel action, and after every change; Undo goes
   back to the last noted state that differs from now -- a dragged point, an added part, a cut, a
   follow, a deleted contour. A contour still being clicked point by point loses its last point,
   as before. */
var PAD_HIST = [];
/* REDO (2026-11-01, Søren: "Can we have ctrl+z as undo and have a redo also?"). What Undo leaves
   goes on PAD_REDO; any new change empties it, as in every editor. */
var PAD_REDO = [];
function padHistSnap(){ return PAD ? JSON.stringify(PAD.rings) : "[]"; }
function padHistNote(){
  if (!PAD) return;
  var s = padHistSnap();
  if (PAD_HIST[PAD_HIST.length - 1] !== s){
    PAD_HIST.push(s); if (PAD_HIST.length > 200) PAD_HIST.shift();
    if (!PAD_REDO_ALLOW) PAD_REDO = [];
  }
}
var PAD_REDO_ALLOW = false;
function padHistReset(){ PAD_HIST = []; PAD_REDO = []; PAD_AI_TRIED = {}; TRACING_WHAT_USER = false;
  try { var w = document.getElementById("tracingWhat"); if (w) delete w.dataset.ai; } catch (_e){} }
/* the type box picked by a person (a real, trusted change), not by the AI */
var TRACING_WHAT_USER = false;
document.addEventListener("change", function(ev){
  if (ev.isTrusted && ev.target && ev.target.id === "tracingWhat"){
    TRACING_WHAT_USER = true; delete ev.target.dataset.ai;
    /* the box, picked by hand, is the type of every structure that had none of its own */
    try {
      var each = document.getElementById("tracingEachOwn");
      if (!(each && each.checked) && PAD) UJ.tracepad.instances(PAD).forEach(function(x){
        var k = String(x.inst || 0);
        if (padKindIsOpen(k)) PAD_INST_KIND[k] = Object.assign({ value: ev.target.value, user: true }, tracingWhat());
      });
    } catch (_e){}
  }
}, true);
function padHistUndo(){
  if (!PAD) return false;
  var now = padHistSnap();
  while (PAD_HIST.length && PAD_HIST[PAD_HIST.length - 1] === now) PAD_HIST.pop();
  if (!PAD_HIST.length) return false;
  PAD_REDO.push(now);
  PAD.rings = JSON.parse(PAD_HIST[PAD_HIST.length - 1]);
  PAD_AI_LAST = null;
  return true;
}
function padHistRedo(){
  if (!PAD || !PAD_REDO.length) return false;
  var s = PAD_REDO.pop();
  PAD.rings = JSON.parse(s);
  PAD_REDO_ALLOW = true; padHistNote(); PAD_REDO_ALLOW = false;
  PAD_AI_LAST = null;
  return true;
}
/* ── FREEHAND ADDS, AND WITH ⌫ IT CUTS ──────────────────────────────────────────  2026-11-01
   After a freehand stroke has become a contour: without ⌫, a stroke that overlaps contours of the
   same structure on this section is merged into them (a stroke on its own stays a new contour);
   with ⌫, the stroke is cut out of every contour it overlaps on this section and is not kept. */
function padStrokeBool(){
  var S = UJ.organelleseg;
  if (!PAD || !PAD.rings.length) return "";
  var stroke = PAD.rings[PAD.rings.length - 1];
  if (!S || !S.union){
    if (PAD_SUB){ PAD.rings.pop(); return "nobool"; }
    return "";
  }
  var inst = stroke.inst || 0, z = stroke.z;
  /* the grid: fine for an organelle, ~400 cells across for a whole cell, so it stays quick */
  var box = function(P){ var b = [Infinity, Infinity, -Infinity, -Infinity];
    P.forEach(function(p){ b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); }); return b; };
  var cellOf = function(list){ var e = 0; list.forEach(function(P){ var b = box(P); e = Math.max(e, b[2] - b[0], b[3] - b[1]); }); return Math.max(1, e / 400); };
  var sb = box(stroke.points);
  var touches = function(r){
    var b = box(r.points);
    if (b[0] > sb[2] + 2 || b[2] < sb[0] - 2 || b[1] > sb[3] + 2 || b[3] < sb[1] - 2) return false;
    return S.union([r.points, stroke.points], cellOf([r.points, stroke.points])).length === 1;
  };
  var others = PAD.rings.slice(0, -1);
  /* ── A STROKE WHOLLY INSIDE IS A HOLE (2026-11-02, Søren: "It used to be that if you drew something
     inside another tracing of the same kind, it subtracted from the tracing and left a hole. I liked
     that."). The pad's rule has always been even-odd -- a contour inside another is a hole, in the
     fill, the volume and the export -- and the merge of 2026-11-01 swallowed it. So a stroke that lies
     entirely inside a contour of this structure stays a contour of its own, which is a hole, with ⌫
     or without; and the holes already there are left out of a merge or a cut, so they stay holes. */
  var mineZ = others.filter(function(r){ return r.z === z && (r.inst || 0) === inst; });
  var within = function(P, Q){ return P.every(function(p){ return S.inside(p, Q); }); };
  var isHole = function(r){ return mineZ.some(function(q){ return q !== r && within(r.points, q.points); }); };
  if (mineZ.some(function(r){ return !isHole(r) && within(stroke.points, r.points); })
      && !mineZ.some(function(r){ return isHole(r) && touches(r); })) return "hole";
  if (PAD_SUB){
    PAD.rings.pop();
    var hit = mineZ.filter(function(r){ return !isHole(r) && touches(r); });
    if (!hit.length) return others.some(function(r){ return r.z === z && touches(r); }) ? "subother" : "subnone";
    var out = [], before = 0, after = 0;
    PAD.rings.forEach(function(r){
      if (hit.indexOf(r) < 0){ out.push(r); return; }
      before += Math.abs(S._area(r.points));
      S.subtract([r.points], [stroke.points], cellOf([r.points])).forEach(function(pts){
        if (pts.length >= 3 && Math.abs(S._area(pts)) >= 4){ after += Math.abs(S._area(pts)); out.push(Object.assign({}, r, { points: pts })); }
      });
    });
    if (after >= 0.98 * before) return "subhole";      // wholly inside: a hole, which a contour cannot hold
    PAD.rings = out;
    return "sub";
  }
  var same = mineZ.filter(function(r){ return !isHole(r) && touches(r); });
  if (!same.length) return "";
  var keep = PAD.rings.filter(function(r){ return r !== stroke && same.indexOf(r) < 0; });
  var polys = same.map(function(r){ return r.points; }).concat([stroke.points]);
  var pieces = S.union(polys, cellOf(polys));
  pieces.forEach(function(pts){ keep.push(Object.assign({}, same[0], { points: pts })); });
  PAD.rings = keep;
  return "add";
}
function padSubSet(on){
  if (PAD_TOOL !== "pen") padCpSetTool("pen");
  PAD_SUB = !!on;
  if (PAD_SUB){
    padSay("Cut: draw over the part of a contour that should not be there \u2014 it is cut away. Tap \u270d to add again.");
  } else padSay("Freehand: draw round a part to add it \u2014 a stroke that overlaps a contour of this structure joins it.");
  padCpSync();
}
(function(){
  /* organelleseg.js holds the polygon union; pages without the AI outline load it here, quietly --
     once the page has loaded, so a page that loads it itself (after this file) is never given two. */
  var me = document.currentScript && document.currentScript.src;
  if (!me) return;
  window.addEventListener("load", function(){ try {
    if (window.UJ && UJ.organelleseg) return;
    var el = document.createElement("script");
    el.src = me.replace(/tracingcard\.js(\?.*)?$/, "organelleseg.js");
    el.async = true;
    document.head.appendChild(el);
  } catch (_e){} });
})();
function padCpEl(k){ return document.querySelector('#tracePadCp [data-cp="' + k + '"]'); }
function padCpTick(id, v){
  var b = document.getElementById(id);
  if (b && b.checked !== v){ b.checked = v; b.dispatchEvent(new Event("change")); }
}
/* ✎ and ✍ ARE TOOLS TOO (2026-11-01, Søren: "The freehand still does not add to a tracing, it just
   pulls the point you click on when you click and drag. That should only be when you have the manual
   annotation selected. The manual tracing seems to be on, even when you click freehand, why?").
   ✎ hand: clicks place points, drags move them. ✍ pen: every drag draws, and the stroke is added to
   the contour it overlaps; with ⌫ it is cut from it instead. The "draw freehand" tick is the pen. */
function padCpSetTool(t){
  PAD_TOOL = t;
  PAD_SUB = false;
  if (t === "hand") padCpTick("tracePadPen", false);
  if (t === "pen") padCpTick("tracePadPen", true);
  padCpTick("tracePadAiOut", t === "ai" || t === "aiadd");
  padCpTick("tracePadAiFix", t === "fix");
  if (t === "aiadd") padAiOutSay("Add part: tap the part the outline missed.");
  if (t === "delpt") padSay("Delete point: tap a point to remove it.");
  if (t === "delring") padSay("Delete contour: tap a contour, or inside it, to remove that one contour.");
  padCpSync();
}
function padCpSync(){
  var box = document.getElementById("tracePadCp");
  if (!box) return;
  var on = function(id){ var b = document.getElementById(id); return !!(b && b.checked); };
  /* the ticks may have been changed by hand: the tool follows them */
  if (on("tracePadAiFix")) PAD_TOOL = "fix";
  else if (on("tracePadAiOut")){ if (PAD_TOOL !== "aiadd") PAD_TOOL = "ai"; }
  else if (PAD_TOOL === "ai" || PAD_TOOL === "aiadd" || PAD_TOOL === "fix") PAD_TOOL = on("tracePadPen") ? "pen" : "hand";
  /* the pen tick changed by hand, or by a pen touching the glass */
  if (PAD_TOOL === "hand" && on("tracePadPen")) PAD_TOOL = "pen";
  if (PAD_TOOL === "pen" && !on("tracePadPen")){ PAD_TOOL = "hand"; PAD_SUB = false; }
  var seg = padAiOutAvailable(), sug = padAiAvailable();
  var show = { ai: seg, aiadd: seg, followback: seg, followon: seg, fix: sug, suggest: sug, dark: sug, three: sug && !!document.getElementById("tracePadAi3d"),
               seg: !!document.getElementById("tracePadSeg") && (function(){ var b = document.getElementById("tracePadSeg"),
                     l = b.closest && b.closest("label"); return !l || l.style.display !== "none"; })(),
               pen: !!document.getElementById("tracePadPen") };
  var active = { hand: PAD_TOOL === "hand", ai: PAD_TOOL === "ai", aiadd: PAD_TOOL === "aiadd", fix: PAD_TOOL === "fix",
                 delpt: PAD_TOOL === "delpt", delring: PAD_TOOL === "delring", clearz: PAD_SUB,
                 pen: PAD_TOOL === "pen" && !PAD_SUB, suggest: on("tracePadAi"), dark: on("tracePadAiDark"), three: on("tracePadAi3d"), seg: on("tracePadSeg"),
                 help: box.dataset.caps === "1" };
  [].slice.call(box.querySelectorAll("[data-cp]")).forEach(function(b){
    var k = b.getAttribute("data-cp");
    if (k in show) b.style.display = show[k] ? "flex" : "none";
    b.style.background = active[k] ? "var(--accent, #2f81f7)" : "rgba(0,0,0,.55)";
    b.setAttribute("aria-pressed", active[k] ? "true" : "false");
  });
  [].slice.call(box.querySelectorAll(".padcpcap")).forEach(function(c){ c.style.display = box.dataset.caps === "1" ? "" : "none"; });
  [].slice.call(box.querySelectorAll("[data-cp]")).forEach(function(b){
    b.style.width = box.dataset.caps === "1" ? "58px" : "40px"; b.style.height = box.dataset.caps === "1" ? "46px" : "40px"; });
  box.style.gridTemplateColumns = box.dataset.caps === "1" ? "repeat(2,58px)" : "repeat(2,40px)";
  padCpPlace();
}
/* The burger and the panel sit just under the tip bar, whatever its height. */
/* ── FULL SCREEN (2026-11-13) ────────────────────────────────────────────────────────────────
   The pad's own box (#tracePadStage: tips, canvas, arrows, ☰) is laid over the whole window, and on a
   computer the browser goes full screen too (an iPhone has no such thing, so there it is the window).
   The whole PAGE goes full screen, not the box: the pad's pop-ups (correct the AI, check finds) are
   added to the page and would otherwise be hidden. What sits above the pad -- the status lines -- is out
   of sight, so a small line in the bottom left says where you are and what the pad last said. */
var PAD_FULL = false;
function padFullStyle(){
  if (document.getElementById("tracePadFullCss")) return;
  var st = document.createElement("style"); st.id = "tracePadFullCss";
  st.textContent = "#tracePadStage.padfull{position:fixed!important;inset:0!important;z-index:9000;margin:0!important;border:0!important;border-radius:0!important;overflow:hidden!important;background:#111}"
    + "body.padfull-on{overflow:hidden!important}"
    + "#tracePadStage.padfull #tracePadFsInfo{display:block!important}"
    + "#tracePadStage.padfull #tracePadTipBar{position:relative}"
    /* 2026-11-14, Søren: "Going full screen on a mobile device should hide the tips and the VR collection and
       chat." The VR collection and the chat go on every screen (they sit over the picture); the tips on a
       phone or tablet, where they take a third of the screen. */
    + "body.padfull-on #vrb-pill,body.padfull-on #vrb-tray,body.padfull-on #ujc-launch,body.padfull-on #ujc{display:none!important}"
    + "@media (max-width:900px),(pointer:coarse){body.padfull-on #tracePadTipBar{display:none!important}}";
  document.head.appendChild(st);
}
function padFsInfo(){
  var el = document.getElementById("tracePadFsInfo"); if (!el || !PAD_FULL) return;
  var z = (document.getElementById("tracePadZ") || {}).textContent || "";
  var msg = "";
  ["tracePadAiOutSay", "tracePadSay", "tracePadAiSay"].some(function(id){ var t = (document.getElementById(id) || {}).textContent || ""; if (t.trim()){ msg = t.trim(); return true; } return false; });
  el.textContent = z.trim() + (msg ? " \u00b7 " + (msg.length > 220 ? msg.slice(0, 217) + "\u2026" : msg) : "");
}
function padFull(on){
  var stg = document.getElementById("tracePadStage"); if (!stg) return;
  padFullStyle();
  PAD_FULL = !!on;
  stg.classList.toggle("padfull", PAD_FULL); document.body.classList.toggle("padfull-on", PAD_FULL);
  var b = document.getElementById("tracePadFs");
  if (b){ b.innerHTML = PAD_FULL ? "&#10005;" : "&#9974;"; b.title = PAD_FULL ? "Leave full screen (Esc)" : "Full screen (Esc to leave)"; }
  try {
    if (PAD_FULL && !document.fullscreenElement && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(function(){});
    if (!PAD_FULL && document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function(){});
  } catch (_e){}
  if (!padFull.wired){
    padFull.wired = true;
    document.addEventListener("fullscreenchange", function(){ if (!document.fullscreenElement && PAD_FULL) padFull(false); else if (PAD_FULL) padFullRedraw(); });
    document.addEventListener("keydown", function(e){ if (e.key === "Escape" && PAD_FULL && !document.fullscreenElement) padFull(false); });
    window.addEventListener("resize", function(){ if (PAD_FULL) padFullRedraw(); });
    var obs = new MutationObserver(function(){ padFsInfo(); });
    ["tracePadZ", "tracePadAiOutSay", "tracePadSay", "tracePadAiSay"].forEach(function(id){ var el = document.getElementById(id); if (el) obs.observe(el, { childList: true, characterData: true, subtree: true }); });
  }
  padFsInfo();
  padFullRedraw();
}
function padFullRedraw(){
  clearTimeout(padFullRedraw.t);
  padFullRedraw.t = setTimeout(function(){ try { padCpPlace(); } catch (_e){} if (PAD && PAD_CENTRE) padDraw(); }, 120);
}
function padCpPlace(){
  var cv = document.getElementById("tracePad"), btn = document.getElementById("tracePadCpBtn"), box = document.getElementById("tracePadCp");
  if (!cv || !btn || !box) return;
  var top = cv.offsetTop + 6;
  /* full screen without the tips: the points chip floats in the top right over the pad -- the buttons go
     below it rather than under it */
  if (PAD_FULL){
    var chip = document.getElementById("gameChip"), r = chip ? chip.getBoundingClientRect() : null;   /* fixed: no offsetParent */
    if (r && r.height && r.bottom > 0 && r.right > window.innerWidth - 160) top = Math.max(top, Math.round(r.bottom) + 6);
  }
  btn.style.top = top + "px"; box.style.top = (top + 46) + "px";
  var fsb = document.getElementById("tracePadFs"); if (fsb) fsb.style.top = top + "px";
  /* The four move-the-picture arrows step aside while the panel is open, so neither hides the other. */
  var pan = document.getElementById("tracePadPan");
  if (pan) pan.style.right = (box.style.display !== "none" ? box.offsetWidth + 16 : 8) + "px";
}
/* A tap in the delete tools is handed to the pad's own right-click, with the modifier it expects. */
function padCpContext(e, ring){
  var cv = document.getElementById("tracePad");
  if (!PAD_VIEW || !PAD) return;
  if (!ring){
    var t = PAD_VIEW.toolAt(e.offsetX, e.offsetY);
    if (!padOnlyMine(function(){ return UJ.tracepad.hitVertex(PAD, t[0], t[1], PAD_VIEW.pxPerToolVoxel); })){ padSay("Tap exactly on a point of the selected structure to delete it.", true); return; }
  }
  cv.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2,
    clientX: e.clientX, clientY: e.clientY, ctrlKey: !!ring, metaKey: !!ring }));
}
/* WHAT THE AI THINKS AN OUTLINE IS (2026-11-01) -- asked of the suggestion model, which knows
   names, while the outline model only knows edges. Kept on the ring as aiKind; "Use these contours"
   turns it into the type the tracing is filed as. Quiet when there is no suggestion model. */
async function padAiTagKind(ring){
  if (!(UJ.organelleml && UJ.organelleml.available()) || !PAD_VIEW) return;
  try {
    var r = await UJ.organelleml.kindOf(PAD_VIEW, ring.z, ring.points);
    if (!r) return;
    ring.aiKind = r.k;
    if (PAD_AI_LAST && PAD_AI_LAST.ring === ring) PAD_AI_LAST.kind = r.k;
    var el = document.getElementById("tracePadAiOutSay");
    if (el && el.textContent.indexOf(" \u2014 looks like") < 0)
      el.textContent += " \u2014 looks like " + UJ.organelleml.nameOf(r.k).toLowerCase() + " (" + Math.round(r.p * 100) + "%).";
    padHold(el);
  } catch (_e){}
}
/* "Use these contours": the AI's names become the default type. Per structure, the name most of its
   rings carry; the type box takes it when every named structure agrees and the box is still on its
   untouched default -- a type somebody chose themselves is never overruled. */
/* STRUCTURES THE AI HAS NOT NAMED (2026-11-01, Søren, 20:00: "The automatic suggestion of organelles
   after 'use these contours' does not work. It keep suggesting Whole cell mesh when I am tracing
   lysosomes."). Only a ring made by an AI click was ever named, so anything drawn by hand, freehand,
   or pulled in from a draft was not, and the box stayed on Whole cell. Now every structure with no
   name is asked about when its contours are used: its biggest contour, on its own section, read
   through the suggestion model over a 4 um field round it (UJ.organelleml.kindOf). */
var PAD_AI_TRIED = {}, PAD_AI_NAMING = null, PAD_AI_NAME_T = 0;
/* AS SOON AS THE FIRST CONTOUR IS DRAWN (20:02, "it could be nice if they were already named after
   drawing the first one"): padRings() calls this after every change; a moment later the unnamed
   structures are asked about, and the answer is said on the pad and becomes the type. */
function padAiNameSoon(){
  if (!(UJ.organelleml && UJ.organelleml.available && UJ.organelleml.available())) return;
  clearTimeout(PAD_AI_NAME_T);
  PAD_AI_NAME_T = setTimeout(function(){
    if (PAD_AI_NAMING) return;
    var before = {};
    (PAD ? PAD.rings : []).forEach(function(r){ if (r.aiKind) before[String(r.inst || 0)] = 1; });
    PAD_AI_NAMING = padAiNameMissing().then(function(n){
      PAD_AI_NAMING = null;
      if (!n) return;
      padAiApplyKinds();
      var said = {};
      PAD.rings.forEach(function(r){ var i = String(r.inst || 0); if (r.aiKind && !before[i]) said[i] = r.aiKind; });
      var txt = Object.keys(said).map(function(i){ return "#" + (Number(i) + 1) + " looks like " + UJ.organelleml.nameOf(said[i]).toLowerCase(); });
      if (txt.length) padSay(txt.join(", ") + " \u2014 that is the type it will be filed as unless you change it.");
      try { tracingEachRender(); } catch (_e){}
    }).catch(function(){ PAD_AI_NAMING = null; });
  }, 500);
}
async function padAiNameMissing(){
  if (!PAD || !(UJ.organelleml && UJ.organelleml.available && UJ.organelleml.available() && UJ.organelleml.kindOf)) return 0;
  var S = UJ.organelleseg, area = function(P){ return S && S._area ? Math.abs(S._area(P)) : P.length; };
  var by = {};
  PAD.rings.forEach(function(r){ (by[String(r.inst || 0)] = by[String(r.inst || 0)] || []).push(r); });
  var named = 0;
  for (var i in by){
    var rs = by[i];
    if (rs.some(function(r){ return r.aiKind; })) continue;
    if (!padKindIsOpen(i)) continue;                  // already given a type: not the AI's to guess
    if (PAD_AI_TRIED[i] === rs.length) continue;      // asked already with these contours: no name came back
    PAD_AI_TRIED[i] = rs.length;
    var big = rs.reduce(function(a, b){ return area(b.points) > area(a.points) ? b : a; });
    var c = [0, 0]; big.points.forEach(function(p){ c[0] += p[0]; c[1] += p[1]; }); c[0] /= big.points.length; c[1] /= big.points.length;
    var tr = (UJ.emtiles && UJ.emtiles.config) ? UJ.emtiles.config().res : [4, 4, 40];
    var half = Math.round(2000 / tr[0]), W = 500, sc = 2 * half / W;
    var view = { z: big.z, w: W, h: W, vw: W, vh: W, x0: Math.round(c[0]), y0: Math.round(c[1]),
                 toolAt: function(px, py){ return [c[0] - half + px * sc, c[1] - half + py * sc, big.z]; } };
    try {
      var k = await UJ.organelleml.kindOf(view, big.z, big.points);
      if (k && k.k){ rs.forEach(function(r){ r.aiKind = k.k; }); named++; }
    } catch (_e){}
  }
  if (named && typeof padAiOn === "function" && padAiOn()) try { padAiRun(); } catch (_e){}
  return named;
}
function padAiApplyKinds(){
  if (!PAD) return "";
  var by = {};
  PAD.rings.forEach(function(r){ if (r.aiKind){ var i = String(r.inst || 0); (by[i] = by[i] || {})[r.aiKind] = (by[i][r.aiKind] || 0) + 1; } });
  var insts = Object.keys(by);
  if (!insts.length) return "";
  var sel = document.getElementById("tracingWhat");
  var opt = function(k){ return sel ? [].slice.call(sel.options).filter(function(o){ return o.value === k; })[0] : null; };
  var kinds = insts.map(function(i){ return Object.keys(by[i]).sort(function(a, b){ return by[i][b] - by[i][a]; })[0]; });
  /* A TYPE INHERITED IS NOT A TYPE CHOSEN (20:45, Søren: "when I did a mitochondria as #15 after 14
     lysosomes it called it a lysosome even before I started tracing and did not change it"). A new
     structure's row starts from the box, which the AI had set to Lysosome, and that seeded type used
     to count as decided. Now only a type a person picked (`user`) stands; anything else follows the
     AI. And when the structures on the pad are of different kinds, the per-structure rows go on, so
     one box cannot file a mitochondrion as a lysosome. */
  insts.forEach(function(i, n){
    var o = opt(kinds[n]);
    /* `value` too: the per-structure rows choose their select by it, and without it they fell back
       to the box -- "Whole cell" -- which is what Søren saw on 2026-11-01. */
    if (o && padKindIsOpen(i))
      PAD_INST_KIND[i] = { value: kinds[n], kind: kinds[n], name: o.textContent, ai: true };
  });
  /* what each structure WILL be filed as: its own kind where it has one, the AI's otherwise */
  kinds = insts.map(function(i, n){ var o = PAD_INST_KIND[i]; return (o && o.value && !padKindIsOpen(i)) ? o.value : kinds[n]; });
  var same = kinds.every(function(k){ return k === kinds[0]; });
  if (!same){
    var each = document.getElementById("tracingEachOwn");
    if (each && !each.checked){ each.checked = true; }
    try { tracingEachRender(true); padInstances(); } catch (_e){}
  }
  if (sel && same && opt(kinds[0]) && sel.value !== kinds[0] && insts.every(padKindIsOpen)
      && (sel.dataset.ai === "1" || sel.value === "__cell" || sel.value === "__other" || sel.value === "")){
    sel.value = kinds[0]; sel.dispatchEvent(new Event("change")); sel.dataset.ai = "1";
    return " Type set from the AI: " + opt(kinds[0]).textContent + " \u2014 change it below if it is something else.";
  }
  return "";
}
var PAD_AI_FOLLOWING = false;
/* Your own ⚠ "imaging artifact" answers on a section: one inside the structure, or within 100 nm
   of its edge.  Used by BOTH the follow and the gap fill (2026-12-15 -- the fill did not have it). */
function padArtifactAt(z, pts){
  if (!(UJ.organelleml && UJ.organelleml.corrections)) return false;
  var c = UJ.organelleseg.centroid(pts), tr = UJ.emtiles.config().res;
  var r = Math.sqrt(UJ.organelleseg._area(pts) / Math.PI) * tr[0] + 100;
  return UJ.organelleml.corrections().some(function(a){
    return a.k === UJ.organelleml.ARTIFACT && a.t[2] === z
      && (UJ.organelleseg.inside([a.t[0], a.t[1]], pts) || Math.hypot((a.t[0] - c[0]) * tr[0], (a.t[1] - c[1]) * tr[1]) <= r);
  });
}
async function padAiFollow(dir){
  if (!PAD) return;
  /* ONE FOLLOW AT A TIME: a second press while one runs used to start a second chain over the same
     sections. */
  if (PAD_AI_FOLLOWING){ padAiOutSay("Already following \u2014 wait for it to finish."); return; }
  /* From the last AI outline -- or, if there is none, from the last contour of this structure on
     this section, so a hand-drawn first ring can be followed too. */
  var from = PAD_AI_LAST;
  if (!from){
    var mine = padAiMine(PAD.z);
    if (mine.length) from = { z: PAD.z, points: mine[mine.length - 1].points };
  }
  /* ── GAPS FIRST (2026-11-08) ────────────────────────────────────────────────────────────
     Søren: "When you have segmented every 3-5 segments and then press the Follow the last outline
     either way. Then it should fill the gaps out with an interpolation between the segmentations
     but take the AI prediction into consideration." If this structure has sections missing BETWEEN
     two of its outlines (2 to 25 sections apart), either follow button fills them first -- by
     UJ.organelleseg.fill(), which blends your outlines and lets the AI move the edge only as far as
     it has shown, on your own sections, that it can be trusted on this organelle. A second press,
     with no gaps left, follows on past the end as before. */
  if (UJ.organelleseg && UJ.organelleseg.fill){
    var mineAll = PAD.rings.filter(function(r){ return (r.inst || 0) === (PAD.inst || 0); });
    var zset = {}; mineAll.forEach(function(r){ zset[Math.round(r.z)] = 1; });
    var zl = Object.keys(zset).map(Number).sort(function(a, b){ return a - b; });
    var gaps = 0;
    for (var gi = 0; gi + 1 < zl.length; gi++){ var dz = zl[gi + 1] - zl[gi]; if (dz >= 2 && dz <= 25) gaps += dz - 1; }
    if (gaps){
      PAD_AI_FOLLOWING = true;
      ["tracePadAiFollowBack", "tracePadAiFollowOn"].forEach(function(id){ var b = document.getElementById(id); if (b) b.disabled = true; });
      padAiOutSay("Filling " + gaps + " section" + (gaps > 1 ? "s" : "") + " between your outlines\u2026");
      try {
        var chainKind0 = (mineAll.filter(function(r){ return r.aiKind; })[0] || {}).aiKind;
        var filled = await UJ.organelleseg.fill(mineAll, {
          model: PAD_AI_MODEL[String(PAD.inst || 0)] || padAiModel(), avoid: padAiOthers,
          artifactAt: padArtifactAt,
          onEach: function(k, z){ padAiOutSay("Filling\u2026 " + k + " outline" + (k > 1 ? "s" : "") + " (z " + z + ")"); } });
        filled.forEach(function(g){
          PAD.rings.push({ z: g.z, inst: PAD.inst || 0, points: g.points, aiKind: chainKind0 || undefined,
                           filled: g.filled ? { w: g.w, skill: g.skill, agree: g.agree } : undefined,
                           interpolated: g.interpolated || undefined, why: g.why || undefined });
        });
        padPaint(); padRings();
        var nAi = filled.filter(function(g){ return g.filled; }).length;
        var sk = filled.map(function(g){ return g.skill; }).filter(function(v){ return v != null; });
        var skAvg = sk.length ? sk.reduce(function(a, b){ return a + b; }, 0) / sk.length : null;
        var nArt = filled.filter(function(g){ return g.why; }).map(function(g){ return g.z; });
        var nJoin = filled.filter(function(g){ return g.joined; }).length, nPair = {};
        filled.forEach(function(g){ if (g.pair != null) nPair[g.pair] = 1; });
        padAiOutSay("Filled " + filled.length + " outline" + (filled.length > 1 ? "s" : "") + " between your outlines"
          + (Object.keys(nPair).length > 1 ? " (" + Object.keys(nPair).length + " parts on the same sections, each filled along itself"
              + (nJoin ? "; joined into one where they meet on " + nJoin + " section" + (nJoin > 1 ? "s" : "") : "") + ")" : "")
          + ": "
          + nAi + " shaped by the AI as well, " + (filled.length - nAi) + " by your outlines alone"
          + (nArt.length ? " (" + nArt.length + " of those because of an imaging artifact on the section \u2014 z "
              + nArt.join(", ") + " \u2014 where the AI was left out)" : "")
          + (skAvg != null ? " (the AI matched your own outlines at " + Math.round(skAvg * 100) + "% overlap"
              + (skAvg < 0.5 ? ", too little to be given a say" : "") + ")" : "")
          + ". Your own outlines were not changed. Step through with , and . to check; press follow again to go on past the end.");
      } catch (err){
        padAiOutSay(String(err && err.message || err), true);
      } finally {
        PAD_AI_FOLLOWING = false;
        ["tracePadAiFollowBack", "tracePadAiFollowOn"].forEach(function(id){ var b = document.getElementById(id); if (b) b.disabled = false; });
      }
      return;
    }
  }
  if (!from){ padAiOutSay("Click an organelle first (AI outline on), or draw one contour, then follow it.", true); return; }
  var step = Math.max(1, parseInt((document.getElementById("tracePadStep") || {}).value, 10) || 1);
  PAD_AI_FOLLOWING = true;
  ["tracePadAiFollowBack", "tracePadAiFollowOn"].forEach(function(id){ var b = document.getElementById(id); if (b) b.disabled = true; });
  padAiOutSay("Following\u2026");
  try {
    /* Sections this structure already has a ring on are stepped over and followed on from, never
       outlined twice; one missing or odd section in between is interpolated. */
    var existing = function(z){
      var r = padAiMine(z);
      return r.length ? r.reduce(function(a, b){ return UJ.organelleseg._area(b.points) > UJ.organelleseg._area(a.points) ? b : a; }).points : null;
    };
    var got = await UJ.organelleseg.follow(from.points, from.z, dir, 10, step,
      function(k, z){ padAiOutSay("Following\u2026 " + k + " new contour" + (k > 1 ? "s" : "") + " (z " + z + ")"); },
      { existing: existing, gap: 1, avoid: padAiOthers,
        /* every ring of this structure on a section, so each branch of a fork finds its own (2026-11-13) */
        existingAll: function(z){ return padAiMine(z).map(function(r){ return r.points; }); },
        /* the model that drew the outline being followed, else the one for this structure's type */
        model: PAD_AI_MODEL[String(PAD.inst || 0)] || padAiModel(),
        /* Your own "imaging artifact" answers count: one on this section inside the organelle, or
           within 100 nm of its edge, makes the section a missing one. */
        artifactAt: padArtifactAt });
    /* The chain is one organelle: what the first outline was, they all are. */
    var chainKind = (from.ring && from.ring.aiKind) || from.kind
      || (padAiMine(from.z).filter(function(r){ return r.aiKind; })[0] || {}).aiKind;
    got.forEach(function(g){ PAD.rings.push({ z: g.z, inst: PAD.inst || 0, points: g.points, aiKind: chainKind || undefined }); });
    if (got.length){ PAD_AI_LAST = got[got.length - 1]; PAD_AI_LAST.kind = chainKind; }
    padPaint(); padRings();
    var interp = got.filter(function(g){ return g.interpolated; }).map(function(g){ return g.z; });
    var moved = got.filter(function(g){ return g.insteadOf != null; }).map(function(g){
      return "z " + g.z + " instead of " + g.insteadOf + (g.why === "artifact" ? " (imaging artifact)" : ""); });
    interp = got.filter(function(g){ return g.interpolated; }).map(function(g){ return g.z + (g.why === "artifact" ? " (imaging artifact)" : ""); });
    padAiOutSay(got.length
      ? "Added " + got.length + " contour" + (got.length > 1 ? "s" : "") + " (z " + got[0].z + "\u2013" + got[got.length - 1].z + ")"
        + (interp.length ? "; interpolated over a missing or damaged section at z " + interp.join(", ") : "")
        + (moved.length ? "; used the neighbouring section where the planned one failed (" + moved.join(", ") + ")" : "")
        + (got.forks ? "; it forked " + (got.forks === 1 ? "once" : got.forks + " times") + ", and all " + got.branches + " branches were followed" : "")
        + (got.turns ? "; it bent back on itself (a U)" + (got.turns > 1 ? " " + got.turns + " times" : "") + ", and the other arm was followed back" : "")
        + ". Step through with , and . to check; follow again to go further."
      : "Nothing new: the next sections either already have this structure, or did not look like the same organelle. Step there and click it, or draw it.");
  } catch (err){
    padAiOutSay(String(err && err.message || err), true);
  } finally {
    PAD_AI_FOLLOWING = false;
    ["tracePadAiFollowBack", "tracePadAiFollowOn"].forEach(function(id){ var b = document.getElementById(id); if (b) b.disabled = false; });
  }
}
function padAiFixMode(){
  var b = document.getElementById("tracePadAiFix");
  return !!(b && b.checked && padAiOn());
}
function padAiFixClose(){
  var p = document.getElementById("tracePadAiFixPop");
  if (p && p.parentNode) p.parentNode.removeChild(p);
}
function padAiFixOptions(sel){
  var g = window.ORGANELLE_GROUPS || [], h = "";
  g.forEach(function(gr){
    var opts = gr.kinds.filter(function(k){ return k.value !== "ask_expert"; });
    if (!opts.length) return;
    h += "<optgroup label=\"" + escHtml(gr.label) + "\">" + opts.map(function(k){
      return "<option value=\"" + escHtml(k.value) + "\"" + (k.value === sel ? " selected" : "") + ">"
        + escHtml(k.label) + "</option>"; }).join("") + "</optgroup>";
  });
  return h;
}
function padAiFixPop(e, html){
  var pop = document.createElement("div");
  pop.id = "tracePadAiFixPop";
  var L = Math.min(e.clientX + 12, window.innerWidth - 300), T = Math.min(e.clientY + 12, window.innerHeight - 170);
  pop.style.cssText = "position:fixed;left:" + Math.max(4, L) + "px;top:" + Math.max(4, T) + "px;z-index:9999;"
    + "background:var(--panel,#161b22);color:var(--ink,#e6edf3);border:1px solid var(--line,#30363d);"
    + "border-radius:8px;padding:10px;font-size:12px;box-shadow:0 6px 24px rgba(0,0,0,.45);width:280px";
  pop.innerHTML = html;
  document.body.appendChild(pop);
  return pop;
}
/* ONE OF YOUR OWN ANSWERS, clicked: undo it, or change it. 2026-10-31. */
function padAiFixMine(e, c){
  PAD_COIN_AT = { x: e.clientX, y: e.clientY };
  var nm = function(k){ return UJ.organelleml.nameOf(k); };
  var said = c.verdict === "ok" ? "\u2713 " + nm(c.k) : c.verdict === "no" ? "\u2717 not an organelle" : "\u2192 " + nm(c.k);
  var pop = padAiFixPop(e,
      "<div style=\"margin-bottom:8px\">Your answer here: <b>" + escHtml(said) + "</b></div>"
    + "<div style=\"margin-bottom:8px\"><button class=\"idbtn\" data-v=\"undo\">\u21a9 Undo this answer</button></div>"
    + "<div style=\"display:flex;gap:6px;align-items:center\"><span>Change to:</span>"
    + "<select style=\"flex:1 1 auto;min-width:0\"><option value=\"" + UJ.organelleml.NOT_ORGANELLE + "\">Not an organelle</option>"
    + "<option value=\"" + UJ.organelleml.ARTIFACT + "\">Imaging artifact</option>" + padAiFixOptions(c.k) + "</select>"
    + "<button class=\"idbtn\" data-v=\"change\">Save</button></div>"
    + "<div style=\"margin-top:8px;text-align:right\"><button class=\"idbtn\" data-v=\"cancel\">Cancel</button></div>");
  pop.addEventListener("click", function(ev){
    var b = ev.target.closest && ev.target.closest("button[data-v]");
    if (!b) return;
    var v = b.getAttribute("data-v");
    if (v === "cancel"){ padAiFixClose(); return; }
    if (!padAiFixRetract(c)) return;
    if (v === "change"){
      var k = pop.querySelector("select").value;
      padAiFixSend(c.t, k, k === UJ.organelleml.NOT_ORGANELLE ? "no" : (k === c.was ? "ok" : "kind"), c.was || "", c.p);
    } else { padAiFixClose(); padPaint(); padAiSay("Answer undone. " + UJ.organelleml.summary()); }
  });
}
function padAiFixRetract(c){
  var payload = { type: "organelle_location", timestamp: new Date().toISOString(),
    nucleusId: "", rootId: "", coord: "",
    groupId: "aifix_" + Date.now().toString(36), subIndex: 1, subCount: 1,
    kind: "retract:" + c.k, pointA: c.t[0] + "," + c.t[1] + "," + c.t[2], pointB: "", identified: "",
    path: "ai-correction", source: "ai_correction", comment: "undoes an earlier answer at this voxel" };
  var sent = (typeof postReport === "function") ? postReport(payload, "Undone \u2014 the training will leave that answer out.") : false;
  if (!sent){ padAiSay("Not undone \u2014 sign in with Google (top right), then try again.", true); return false; }
  UJ.organelleml.uncorrect(c.t);
  return true;
}
function padAiFixOpen(e){
  padAiFixClose();
  PAD_COIN_AT = { x: e.clientX, y: e.clientY };
  if (!PAD_VIEW || !PAD) return;
  var px = e.offsetX, py = e.offsetY;
  var mk = UJ.organelleml.markAt(PAD_VIEW, px, py, PAD.z);
  if (mk && mk.verdict){ padAiFixMine(e, mk); return; }
  var t = mk ? mk.t.slice() : PAD_VIEW.toolAt(px, py).slice();
  t[2] = PAD.z;
  /* A mark you already answered carries what the MODEL said in .was; a raw mark carries it in .k. */
  var was = mk ? (mk.verdict ? (mk.was || "") : mk.k) : "";
  var p = mk && mk.p != null ? mk.p : null;
  var nm = function(k){ return UJ.organelleml.nameOf(k); };
  var pop = document.createElement("div");
  pop.id = "tracePadAiFixPop";
  var L = Math.min(e.clientX + 12, window.innerWidth - 300), T = Math.min(e.clientY + 12, window.innerHeight - 170);
  pop.style.cssText = "position:fixed;left:" + Math.max(4, L) + "px;top:" + Math.max(4, T) + "px;z-index:9999;"
    + "background:var(--panel,#161b22);color:var(--ink,#e6edf3);border:1px solid var(--line,#30363d);"
    + "border-radius:8px;padding:10px;font-size:12px;box-shadow:0 6px 24px rgba(0,0,0,.45);width:280px";
  pop.innerHTML =
      "<div style=\"margin-bottom:8px\">" + (was
        ? "The model said <b>" + escHtml(nm(was)) + "</b>" + (p != null ? " (" + Math.round(p * 100) + "%)" : "") + "."
        : "Nothing is marked here. What is it?") + "</div>"
    + (was ? "<div style=\"display:flex;gap:6px;margin-bottom:8px\">"
        + "<button class=\"idbtn\" data-v=\"ok\">\u2713 Right</button>"
        + "<button class=\"idbtn\" data-v=\"no\">\u2717 Not an organelle</button></div>" : "")
    /* An artifact on its own button, on a mark or off one: folds and knife marks are what the model
       most often mistakes for a lysosome, and naming them is how it learns not to. */
    + "<div style=\"margin-bottom:8px\"><button class=\"idbtn\" data-v=\"artifact\" title=\"A fold, knife mark, crack, dirt or stain -- something from making the sample, not the cell\">\u26a0 Imaging artifact (fold, knife mark, dirt)</button></div>"
    + "<div style=\"display:flex;gap:6px;align-items:center\"><span>" + (was ? "It is:" : "It is:") + "</span>"
    + "<select style=\"flex:1 1 auto;min-width:0\">" + padAiFixOptions(was || "mitochondria") + "</select>"
    + "<button class=\"idbtn\" data-v=\"kind\">Save</button></div>"
    + "<div style=\"margin-top:8px;display:flex;justify-content:space-between;align-items:center\">"
    + "<span class=\"hint\">Saved for the next training.</span>"
    + "<button class=\"idbtn\" data-v=\"cancel\">Cancel</button></div>";
  document.body.appendChild(pop);
  /* ── READY TO TYPE (2026-11-07) ── Søren: *"it would be nice if when you click to mark an organelle,
     it has selected the dropdown so that you can start typing without having to select it first."*
     The dropdown gets the focus as the form opens, so typing "ly" jumps to Lysosome straight away
     (the browser's own type-ahead); Enter saves what it shows, Esc closes. The pad's own shortcuts
     already ignore keys typed into a SELECT, so typing here cannot also switch a pad tool. */
  var fixSel = pop.querySelector("select");
  setTimeout(function(){ try { fixSel.focus({ preventScroll: true }); } catch (_e){ try { fixSel.focus(); } catch (_e2){} } }, 0);
  pop.addEventListener("keydown", function(ev){
    if (ev.key === "Escape"){ ev.preventDefault(); ev.stopPropagation(); padAiFixClose(); return; }
    if (ev.key === "Enter" && ev.target === fixSel){
      ev.preventDefault(); ev.stopPropagation();
      var k = fixSel.value;
      padAiFixSend(t, k, k === was ? "ok" : "kind", was, p);
    }
  });
  pop.addEventListener("click", function(ev){
    var b = ev.target.closest && ev.target.closest("button[data-v]");
    if (!b) return;
    var v = b.getAttribute("data-v");
    if (v === "cancel"){ padAiFixClose(); return; }
    if (v === "ok") padAiFixSend(t, was, "ok", was, p);
    else if (v === "no") padAiFixSend(t, UJ.organelleml.NOT_ORGANELLE, "no", was, p);
    else if (v === "artifact") padAiFixSend(t, UJ.organelleml.ARTIFACT, "kind", was, p);
    else {
      var k = pop.querySelector("select").value;
      padAiFixSend(t, k, k === was ? "ok" : "kind", was, p);
    }
  });
}
/* ── COINS (2026-11-12) ── Hesham's idea, Søren's rules. The SERVER decides whether an answer earns a
   coin (backend Coins.gs) and says so in its reply; this only flies the coin from where you
   clicked to your points. A correction of the AI, or a type it cannot learn yet, comes back as
   PENDING instead: it is paid when somebody else confirms it. core/coin.js is loaded the first time
   it is needed, from beside this file, so no page has to list it. */
var PAD_COIN_AT = null;
var PAD_COIN_SRC = (function(){ try { var s = document.currentScript && document.currentScript.src;
  /* A page that inlines this file (ωJump, χJump) has no script URL to go by: core/ beside the page. */
  return (s && /tracingcard\.js(\?.*)?$/.test(s)) ? s.replace(/tracingcard\.js(\?.*)?$/, "coin.js") : "core/coin.js"; }
  catch (_e){ return "core/coin.js"; } })();
function padCoinLib(){
  if (UJ.coin) return Promise.resolve(UJ.coin);
  if (!PAD_COIN_SRC) return Promise.resolve(null);
  if (!padCoinLib.p) padCoinLib.p = new Promise(function(res){
    var sc = document.createElement("script"); sc.src = PAD_COIN_SRC;
    sc.onload = function(){ res(UJ.coin || null); }; sc.onerror = function(){ res(null); };
    document.head.appendChild(sc);
  });
  return padCoinLib.p;
}
/* (2026-11-12, evening) A points counter beside the pad was added and taken out the same hour: the chip
   in the top right now floats while the header is scrolled away (core/gamify.js), so the coin always
   has the real number to fly to. */
/* "Check others' finds" (core/verifyqueue.js, loaded the first time the button is pressed). */
function padVerifyOpen(){
  if (UJ.verifyq){ UJ.verifyq.open(); return; }
  var sc = document.createElement("script"); sc.src = PAD_COIN_SRC.replace(/coin\.js$/, "verifyqueue.js");
  sc.onload = function(){ if (UJ.verifyq) UJ.verifyq.open(); };
  document.head.appendChild(sc);
}
document.addEventListener("click", function(e){
  var b = e.target && e.target.closest && e.target.closest("#tracePadVerify");
  if (b){ e.preventDefault(); padVerifyOpen(); }
});
/* WHICH ANSWER A COIN IS FOR (2026-11-12, evening). Søren: *"The gold coin comes so long after my
   annotation that I don't even know what it was for."* Apps Script takes a few seconds to answer, and
   by then you are on the next mark. So the moment you answer, a small gold ring starts turning ON the
   mark you answered; when the server's reply comes, the coin jumps out of that ring, labelled with
   what it was for, and when there is no coin the ring just fades. The ring is fixed to where you
   clicked, so the coin starts from that mark even if you have moved on to another. */
function padCoinRing(at){
  if (!at || at.x == null) return null;
  if (!document.getElementById("padCoinRingStyle")){
    var st = document.createElement("style"); st.id = "padCoinRingStyle";
    st.textContent = "@keyframes padCoinSpin{to{transform:translate(-50%,-50%) rotate(360deg)}}"
      + ".padcoinring{position:fixed;width:22px;height:22px;border-radius:50%;pointer-events:none;z-index:2147483500;"
      + "border:2.5px solid rgba(255,205,70,.95);border-right-color:transparent;transform:translate(-50%,-50%);"
      + "animation:padCoinSpin .8s linear infinite;box-shadow:0 0 8px rgba(255,200,60,.55);transition:opacity .5s}"
      + ".padcoinnote{position:fixed;pointer-events:none;z-index:2147483500;font:700 12px system-ui,sans-serif;"
      + "color:#e3b341;text-shadow:0 1px 3px #000;transform:translate(-50%,-50%);transition:transform 1.4s ease-out,opacity 1.4s ease-out;white-space:nowrap}";
    document.head.appendChild(st);
  }
  var r = document.createElement("div"); r.className = "padcoinring";
  r.style.left = at.x + "px"; r.style.top = at.y + "px";
  document.body.appendChild(r);
  r.__t = setTimeout(function(){ padCoinRingGone(r); }, 25000);      // a reply that never comes
  return r;
}
function padCoinRingGone(r){
  if (!r || r.__gone) return; r.__gone = true; clearTimeout(r.__t);
  r.style.opacity = "0"; setTimeout(function(){ if (r.parentNode) r.parentNode.removeChild(r); }, 520);
}
function padCoinNote(at, text){
  if (!at || at.x == null) return;
  var n = document.createElement("div"); n.className = "padcoinnote"; n.textContent = text;
  n.style.left = at.x + "px"; n.style.top = (at.y - 16) + "px";
  document.body.appendChild(n);
  requestAnimationFrame(function(){ requestAnimationFrame(function(){ n.style.transform = "translate(-50%,-260%)"; n.style.opacity = "0"; }); });
  setTimeout(function(){ if (n.parentNode) n.parentNode.removeChild(n); }, 1500);
}
function padCoinAfter(sent, at, what){
  if (!sent || typeof sent.then !== "function") return;
  padCoinLib();                                   // start loading while the server thinks
  var ring = padCoinRing(at);
  what = what || {};
  sent.then(function(res){
    if (!res || !res.ok){ padCoinRingGone(ring); return; }
    /* A reply with neither "coin" nor "pending" comes from a backend without Coins.gs -- say so once,
       or coins just silently never come (2026-11-12). */
    if (!("coin" in res) && !res.pending){
      padCoinRingGone(ring);
      if (!padCoinAfter.said){ padCoinAfter.said = true;
        padAiSay("Saved. (No coins yet: the server is still running the old backend — Coins.gs and the new Code.gs need deploying.)"); }
      return;
    }
    var nm = function(k){ try { return UJ.organelleml.nameOf(k); } catch (_e){ return k; } };
    if (res.coin){
      var k = res.coin.kind || what.kind || "";
      var lbl = (what.verdict === "missed" ? "found: " + nm(k) : nm(k) + " ✓") + (res.coin.amount > 1 ? " · rare" : "");
      padCoinLib().then(function(C){
        padCoinRingGone(ring);
        if (C) C.fly({ x: at && at.x, y: at && at.y, amount: res.coin.amount, label: lbl });
      });
    } else if (res.pending){
      padCoinRingGone(ring);
      padCoinNote(at, "+" + res.pending.amount + " pending");
      if (window.MYSTATS) MYSTATS.pendingPoints = (MYSTATS.pendingPoints || 0) + res.pending.amount;
      try { if (typeof renderChip === "function") renderChip(); } catch (_e){}
      padAiSay("+" + res.pending.amount + " points pending for " + nm(what.kind || "") + " — paid when "
        + (res.pending.needs > 1 ? res.pending.needs + " other people confirm" : "somebody else confirms") + " it.");
    } else {
      padCoinRingGone(ring);
      /* Told, not hidden (Søren: "Yes, but tell them"): below 70% on the known answers there are no coins. */
      if (res.trust != null && res.trust < 1 && !padCoinAfter.trustSaid){
        padCoinAfter.trustSaid = true;
        padAiSay(res.trust === 0
          ? "Saved. No coins for now: your accuracy on the hidden known answers is below 70% \u2014 practise in Jump Academy and it comes back."
          : "Saved. Coins come a little less often for now: your accuracy on the hidden known answers is under 80%.");
      }
    }
  }, function(){ padCoinRingGone(ring); });
}
function padAiFixSend(t, kind, verdict, was, p){
  var m = UJ.organelleml.meta() || {};
  var payload = { type: "organelle_location", timestamp: new Date().toISOString(),
    nucleusId: "", rootId: "", coord: "",
    groupId: "aifix_" + Date.now().toString(36), subIndex: 1, subCount: 1,
    kind: kind, pointA: t[0] + "," + t[1] + "," + t[2], pointB: "", identified: "",
    path: "ai-correction", source: "ai_correction", verdict: verdict, was: was || "",
    comment: (was ? "model said " + was + (p != null ? " " + Math.round(p * 100) + "%" : "") : "missed by the model")
      + " · model trained " + (m.trained || "?") };
  var sent = (typeof postReport === "function") ? postReport(payload, "Thank you \u2014 saved for the next training round.") : false;
  if (!sent){ padAiSay("Not saved \u2014 sign in with Google (top right), then click it again.", true); return; }
  padCoinAfter(sent, PAD_COIN_AT, { kind: kind, verdict: verdict, was: was });
  UJ.organelleml.correct({ t: t, k: kind, was: was, p: p, verdict: verdict });
  padAiFixClose();
  padPaint();
  padAiSay(UJ.organelleml.summary());
}
/* ── FIND CENTRIOLES (AI) ────────────────────────────────────────────────────────  2026-11-25
   Søren: the organelle model could not learn centrioles, because his marks sit BETWEEN the two
   centrioles of a centrosome and the two lie at an angle; "Could we somehow make a different way of
   analysing the planes above and below ...?" -- and for cilia, learn the base where it leaves the
   mother centriole. core/centrosomeml.js runs a model that looks at 11 sections at once, over what
   the pad shows and +-1 um around this section. Each find is listed and drawn on the pad (solid within
   2 sections, dashed with its depth further away); you go to it and answer:
     ✓ centrosome   -> an ordinary centriole report at the find (what you would have clicked yourself)
     ✓ cilium base  -> then click the cilium's TIP (step sections to find its end): an ordinary cilium
                       report base -> tip. "no tip" files the base as a centriole.
     ✗ nothing      -> "not an organelle", kept for the next training round (it is exactly what the
                       model has to unlearn).
   Answers carry source "centrosome_ai" and what the model said, like the organelle corrections. */
var PAD_CENT = { list: [], busy: false }, PAD_CENT_TIP = null, PAD_CLICK_DOWN = null;
function padCentAvailable(){ return !!(window.UJ && UJ.centrosomeml && UJ.centrosomeml.available()); }
function padCentSay(msg, bad){
  var el = document.getElementById("tracePadCentSay");
  if (!el) return;
  el.textContent = msg || "";
  el.style.color = bad ? "#f85149" : "";
}
function padCentSync(){
  var b = document.getElementById("tracePadCent");
  if (b) b.style.display = padCentAvailable() ? "" : "none";
  /* the model choice (2026-12-02): shown when more than one centrosome model is on the site */
  var sel = document.getElementById("tracePadCentModel");
  if (sel && window.UJ && UJ.centrosomeml && UJ.centrosomeml.models){
    var L = UJ.centrosomeml.models();
    sel.style.display = padCentAvailable() && L.length > 1 ? "" : "none";
    sel.innerHTML = L.map(function(x){ return "<option value=\"" + x.id + "\"" + (x.chosen ? " selected" : "") + ">model " + x.label + (x.created ? " (" + x.created + ")" : "") + "</option>"; }).join("");
  }
}
var PAD_CENT_NAME = { centrosome: "centrosome", cilium_base: "cilium base" };
var PAD_CENT_ORG = { centrosome: "centriole", cilium_base: "cilium" };     // the finder's kinds as organelle reports
var PAD_CENT_COL = { centrosome: "#ff8a4c", cilium_base: "#4cc3ff" };
async function padCentRun(){
  if (!PAD || !PAD_VIEW){ padCentSay("Open a section on the pad first.", true); return; }
  if (PAD_CENT.busy){ UJ.centrosomeml.cancel(); PAD_CENT.busy = false; padCentSay("Stopped."); padCentButton(); return; }
  PAD_CENT.busy = true; PAD_CENT_TIP = null; padCentButton();
  var view = PAD_VIEW, z = PAD.z;
  try {
    var f = await UJ.centrosomeml.find(view, z, { say: function(m){ padCentSay(m); } });
    if (f == null) return;
    PAD_CENT.list = f.map(function(q, i){ return { k: q.k, p: q.p, t: q.t, n: i + 1, ans: "" }; });
    PAD_CENT.z = z;
    padCentList(); padPaint();
    var nc = f.filter(function(q){ return q.k === "centrosome"; }).length, nb = f.length - nc;
    padCentSay(f.length
      ? "Found " + nc + " centrosome" + (nc === 1 ? "" : "s") + " and " + nb + " cilium base" + (nb === 1 ? "" : "s")
        + " within 1 µm of this section. Go to each and say whether it is right. (Suggestions: about 8 in 10 real ones are found.)"
      : "Nothing found here within 1 µm of this section. (It finds about 8 in 10, so look yourself too.)");
  } catch (e){
    padCentSay(String(e && e.message || e), true);
  } finally {
    PAD_CENT.busy = false; padCentButton();
  }
}
function padCentButton(){
  var b = document.getElementById("tracePadCent");
  if (b) b.innerHTML = PAD_CENT.busy ? "&#9632; stop" : "&#127919; find centrioles (AI)";
}
function padCentList(){
  var host = document.getElementById("tracePadCentList");
  if (!host) return;
  var L = PAD_CENT.list;
  host.style.display = L.length ? "" : "none";
  host.innerHTML = L.map(function(q, i){
    var dz = q.t[2] - (PAD ? PAD.z : q.t[2]);
    var head = "<b style=\"color:" + PAD_CENT_COL[q.k] + "\">#" + q.n + " " + PAD_CENT_NAME[q.k] + "</b> " + Math.round(q.p * 100) + "%"
      + " <span class=\"hint\">" + (dz === 0 ? "on this section" : "z" + (dz > 0 ? "+" : "") + dz) + "</span>";
    var tail;
    if (q.ans) tail = "<span class=\"hint\">" + q.ans + "</span> "
        + "<button class=\"idbtn\" data-cent=\"undo\" data-i=\"" + i + "\" title=\"Take this answer back (the training leaves it out), then answer again\">undo</button>"
        + (q.tip && padCilAvailable() ? " <button class=\"idbtn\" data-cent=\"trace\" data-i=\"" + i + "\" title=\"Skeleton from this base to the tip you clicked, then its outline\">&#12336; trace it</button>" : "");
    else if (PAD_CENT_TIP && PAD_CENT_TIP.i === i)
      tail = "<span class=\"hint\">now click the cilium’s tip on the pad (step sections to find its end)</span> "
        + "<button class=\"idbtn\" data-cent=\"notip\" data-i=\"" + i + "\" title=\"File the base alone, as a centriole\">no tip</button> "
        + "<button class=\"idbtn\" data-cent=\"tipcancel\" data-i=\"" + i + "\">cancel</button>";
    else tail = "<button class=\"idbtn\" data-cent=\"go\" data-i=\"" + i + "\" title=\"Centre the pad on it, on its section\">go</button> "
        + "<button class=\"idbtn\" data-cent=\"centrosome\" data-i=\"" + i + "\" title=\"Yes: a centrosome (one or both centrioles). Saved as a centriole report.\">✓ centrosome</button> "
        + "<button class=\"idbtn\" data-cent=\"cilium_base\" data-i=\"" + i + "\" title=\"Yes: where a cilium leaves its mother centriole. Then click the tip.\">✓ cilium base</button> "
        + "<button class=\"idbtn\" data-cent=\"no\" data-i=\"" + i + "\" title=\"Nothing of the kind here. Kept for the next training round.\">✗ nothing</button>";
    return "<div style=\"display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:2px 0\">" + head + " " + tail + "</div>";
  }).join("");
}
function padCentGo(i){
  var q = PAD_CENT.list[i];
  if (!q || !PAD) return;
  PAD.pending = [];
  PAD.z = q.t[2];
  PAD_CENTRE = [q.t[0], q.t[1], PAD.z];
  padDraw();
  setTimeout(padCentList, 0);
}
function padCentAt(q){
  /* where the coin ring starts: the find on screen, or nowhere when it is off the pad */
  var cv = document.getElementById("tracePad");
  if (!cv || !PAD_VIEW) return null;
  var s = PAD_VIEW.pxAt(q.t), r = cv.getBoundingClientRect();
  if (s[0] < 0 || s[1] < 0 || s[0] > PAD_VIEW.w || s[1] > PAD_VIEW.h) return null;
  return { x: r.left + s[0] * r.width / cv.width, y: r.top + s[1] * r.height / cv.height };
}
function padCentSend(q, kind, verdict, B){
  var m = UJ.centrosomeml.meta() || {};
  var payload = { type: "organelle_location", timestamp: new Date().toISOString(),
    nucleusId: "", rootId: "", coord: "",
    groupId: "centai_" + Date.now().toString(36), subIndex: 1, subCount: 1,
    kind: kind, pointA: q.t[0] + "," + q.t[1] + "," + q.t[2], pointB: B ? B[0] + "," + B[1] + "," + B[2] : "", identified: "",
    /* path "ai-correction" (2026-11-25): the backend pays coins, checks with other people and undoes only
       answers on that path (Coins.gs). "was" in the organelle names those checks compare with; source
       and the comment still say it came from the centrosome finder. */
    path: "ai-correction", source: "centrosome_ai", verdict: verdict, was: PAD_CENT_ORG[q.k],
    comment: "centrosome finder said " + PAD_CENT_NAME[q.k] + " " + Math.round(q.p * 100) + "% · model " + (UJ.centrosomeml.chosen ? UJ.centrosomeml.chosen() || "" : "") + " trained " + (m.created || "?") };
  var sent = (typeof postReport === "function") ? postReport(payload, "Thank you — saved.") : false;
  if (!sent){ padCentSay("Not saved — sign in with Google (top right), then click it again.", true); return false; }
  padCoinAfter(sent, padCentAt(q), { kind: kind, verdict: verdict, was: PAD_CENT_ORG[q.k] });
  q.filed = { kind: kind, A: q.t.slice() };
  return true;
}
function padCentAnswer(i, what){
  var q = PAD_CENT.list[i];
  if (!q) return;
  if (what === "go"){ padCentGo(i); return; }
  if (what === "undo"){ padCentUndo(i); return; }
  if (what === "trace"){ if (q.tip) padCilStart(q.t.slice(), q.tip.slice()); return; }
  if (what === "tipcancel"){ PAD_CENT_TIP = null; padCentList(); padCentSay(""); return; }
  if (what === "cilium_base"){
    PAD_CENT_TIP = { i: i };
    if (!PAD || PAD.z !== q.t[2]) padCentGo(i); else padCentList();
    padCentSay("Cilium base #" + q.n + ": step through the sections and click where the cilium ends. Clicks do not draw until then.");
    return;
  }
  var ok;
  if (what === "notip"){ PAD_CENT_TIP = null; ok = padCentSend(q, "centriole", "ok"); if (ok) q.ans = "✓ base saved as a centriole"; }
  else if (what === "centrosome"){ ok = padCentSend(q, "centriole", q.k === "centrosome" ? "ok" : "kind"); if (ok) q.ans = "✓ centrosome"; }
  else if (what === "no"){ ok = padCentSend(q, "not_an_organelle", "no"); if (ok) q.ans = "✗ nothing"; }
  padCentList(); padPaint();
}
/* UNDO (2026-11-25, Søren: a drag was filed as a cilium tip, "I can't correct it"). The same
   "retract:<kind>" report at the same voxel the organelle corrections use: the training drops one
   report of that kind there, and the find can be answered again. */
function padCentUndo(i){
  var q = PAD_CENT.list[i];
  if (!q || !q.filed) return;
  var payload = { type: "organelle_location", timestamp: new Date().toISOString(),
    nucleusId: "", rootId: "", coord: "",
    groupId: "centai_" + Date.now().toString(36), subIndex: 1, subCount: 1,
    kind: "retract:" + q.filed.kind, pointA: q.filed.A.join(","), pointB: "", identified: "",
    path: "ai-correction", source: "centrosome_ai", comment: "undoes an earlier answer at this voxel" };
  var sent = (typeof postReport === "function") ? postReport(payload, "Undone \u2014 the training will leave that answer out.") : false;
  if (!sent){ padCentSay("Not undone \u2014 sign in with Google (top right), then try again.", true); return; }
  q.ans = ""; q.filed = null; q.tip = null;
  padCentSay("Answer #" + q.n + " undone \u2014 answer it again.");
  padCentList(); padPaint();
}
function padCentTipAt(e){
  var T = PAD_CENT_TIP, q = T && PAD_CENT.list[T.i];
  if (!q || !PAD_VIEW){ PAD_CENT_TIP = null; return; }
  var tip = PAD_VIEW.toolAt(e.offsetX, e.offsetY).slice(); tip[2] = PAD.z;
  tip = [Math.round(tip[0]), Math.round(tip[1]), tip[2]];
  if (padCentSend(q, "cilium", q.k === "cilium_base" ? "ok" : "kind", tip)){
    q.ans = "✓ cilium, tip at z" + (tip[2] - q.t[2] >= 0 ? "+" : "") + (tip[2] - q.t[2]);
    q.tip = tip;
    PAD_CENT_TIP = null;
    padCentSay("Cilium saved, base → tip.");
  }
  padCentList(); padPaint();
}
function padCentPaint(g){
  if (!PAD_CENT.list.length || !PAD_VIEW || !PAD) return;
  if (PAD_CENT.listZ !== PAD.z){ PAD_CENT.listZ = PAD.z; padCentList(); }      // the list's "z+4" follows the pad
  g.save();
  g.font = "600 11px system-ui, sans-serif"; g.textBaseline = "middle";
  var labels = [];          // a centrosome and its own cilium base sit within ~300 nm: labels one under the other
  PAD_CENT.list.forEach(function(q){
    var s = PAD_VIEW.pxAt(q.t);
    if (s[0] < -10 || s[1] < -10 || s[0] > PAD_VIEW.w + 10 || s[1] > PAD_VIEW.h + 10) return;
    var dz = q.t[2] - PAD.z, near = Math.abs(dz) <= 2;
    var col = q.ans ? "#ffffff" : PAD_CENT_COL[q.k];
    g.globalAlpha = near ? 1 : 0.6;
    g.beginPath(); g.arc(s[0], s[1], (near ? 11 : 8) + (q.k === "cilium_base" ? 4 : 0), 0, 6.2832);
    g.setLineDash([]); g.lineWidth = 3.5; g.strokeStyle = "rgba(0,0,0,.7)"; g.stroke();
    if (!near || q.ans) g.setLineDash([3, 2]);
    g.lineWidth = 2; g.strokeStyle = col; g.stroke(); g.setLineDash([]);
    var lbl = (q.ans ? q.ans : "#" + q.n + " " + PAD_CENT_NAME[q.k] + " " + Math.round(q.p * 100) + "%") + (near ? "" : " (z" + (dz > 0 ? "+" : "") + dz + ")");
    var ly = s[1];
    while (labels.some(function(l){ return Math.abs(l[1] - ly) < 13 && Math.abs(l[0] - s[0]) < 160; })) ly += 13;
    labels.push([s[0], ly]);
    g.lineWidth = 3; g.strokeStyle = "rgba(0,0,0,.8)"; g.strokeText(lbl, s[0] + 18, ly);
    g.fillStyle = col; g.fillText(lbl, s[0] + 18, ly);
    if (q.tip && q.tip[2] === PAD.z){
      var e = PAD_VIEW.pxAt(q.tip);
      g.beginPath(); g.moveTo(s[0], s[1]); g.lineTo(e[0], e[1]); g.strokeStyle = "#ffffff"; g.lineWidth = 1.5; g.setLineDash([4, 3]); g.stroke(); g.setLineDash([]);
    }
  });
  g.restore();
}
/* ── TRACE A CILIUM: CLICK ALONG IT, THEN OUTLINE ────────────────────────────────────  2026-11-25
   Søren: "Could be cool if it first builds a skeleton for the cilium after the base and tip have been
   reported ... then it traces the outline of the cilium." The automatic skeletons followed neighbouring
   axons (see core/ciliumtrace.js), so, in his words: "could we just have a way of left clicking points
   when you have found the base along the cilium and then right click to place the tip and ctrl click
   to remove points?" So, once "trace a cilium" is pressed:
     click          the BASE first; after that, a POINT on the cilium on this section -- step through
                    the sections and click it every few sections;
     right-click    the TIP (again to move it);
     ctrl+click     removes the nearest point or the tip (cmd+click on a Mac, where ctrl+click IS the
                    right-click);
     shift          still moves the field, and a drag does nothing.
   The skeleton is straight between them, drawn as you go: bright within a section of this one, faint
   elsewhere, a yellow ring where it crosses this section. A point added after the tip is placed goes
   where it lengthens the line least, so a correction lands in the right place in the order.
   ✓ accept outlines it on every section it crosses, as a new "cilium" structure of ordinary contours.
   From the centrosome finder's "trace it", the base and tip are already there. */
var PAD_CIL = null;
function padCilAvailable(){ return !!(window.UJ && UJ.ciliumtrace); }
/* (the pad's own click handler asks this; the cilium's clicks are taken earlier, by padCilEvent) */
function padCilWantsClick(){ return false; }
function padCilActive(){ return !!(PAD_CIL && (PAD_CIL.stage === "base" || PAD_CIL.stage === "path")); }
function padCilSay(msg, bad){
  var el = document.getElementById("tracePadCilSay");
  if (!el) return;
  el.textContent = msg || ""; el.style.color = bad ? "#f85149" : "";
}
function padCilHelp(){
  var mod = (typeof PAD_MAC !== "undefined" && PAD_MAC) ? "cmd" : "ctrl";
  return "Click: a point on the cilium (step through the sections). Right-click: the tip. " + mod + "+click: remove a point. Shift+drag still moves the field.";
}
function padCilBox(){
  var box = document.getElementById("tracePadCilBox");
  if (!box) return;
  if (!PAD_CIL){ box.style.display = "none"; box.innerHTML = ""; return; }
  box.style.display = "";
  var c = PAD_CIL, b = function(v, label, title){ return "<button class=\"idbtn\" data-cil=\"" + v + "\" title=\"" + (title || "") + "\">" + label + "</button>"; };
  var row = [];
  if (c.stage === "path"){
    row.push(b("gobase", "go to base"));
    if (c.tip) row.push(b("gotip", "go to tip"));
    if (c.pins.length) row.push(b("unpin", "remove last point (" + c.pins.length + ")"));
    if (c.tip) row.push(b("accept", "✓ accept: outline it", "Outline the cilium on every section the line crosses, as a new cilium structure you can edit and save"));
  }
  if (c.stage === "outlined") row.push(b("undoout", "remove the outlines", "Take the outlines off the pad again and go back to the points"));
  row.push(b("cancel", c.stage === "outlined" ? "done" : "cancel"));
  box.innerHTML = "<div style=\"display:flex;flex-wrap:wrap;gap:6px;align-items:center\">" + row.join(" ") + "</div>";
}
function padCilStart(base, tip){
  if (!PAD || !PAD_VIEW){ padCilSay("Open a section on the pad first.", true); return; }
  if (typeof PAD_CENT_TIP !== "undefined") PAD_CENT_TIP = null;
  PAD_CIL = { stage: base ? "path" : "base", base: base || null, tip: tip || null, pins: [], nodes: null, inst: null };
  if (UJ.ciliumtrace.reset) UJ.ciliumtrace.reset();
  padCilLine();
  padCilSay(base ? (tip ? "Base and tip are set. " : "") + padCilHelp()
                 : "Click the BASE of the cilium — where it leaves the mother centriole.");
}
/* the skeleton: straight through base, points, tip */
function padCilLine(){
  var c = PAD_CIL; if (!c) return;
  var stops = [c.base].concat(c.pins).concat(c.tip ? [c.tip] : []).filter(Boolean);
  if (stops.length >= 2){ var r = UJ.ciliumtrace.line(stops); c.nodes = r.nodes; c.lengthNm = r.lengthNm; }
  else { c.nodes = null; c.lengthNm = 0; }
  padCilBox(); padPaint();
}
function padCilAddPoint(t){
  var c = PAD_CIL, nm = function(p){ return [p[0] * 4, p[1] * 4, p[2] * 40]; };
  try { var res = UJ.emtiles.config().res; nm = function(p){ return [p[0] * res[0], p[1] * res[1], p[2] * res[2]]; }; } catch (_e){}
  var d = function(a, b){ a = nm(a); b = nm(b); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); };
  c.pins = c.pins.filter(function(p){ return Math.round(p[2]) !== t[2] || d(p, t) > 400; });   // a re-click here moves it
  if (!c.tip){ c.pins.push(t); return; }
  /* after the tip: where it lengthens the line least */
  var stops = [c.base].concat(c.pins).concat([c.tip]), best = 0, bestAdd = Infinity;
  for (var i = 0; i < stops.length - 1; i++){
    var add = d(stops[i], t) + d(t, stops[i + 1]) - d(stops[i], stops[i + 1]);
    if (add < bestAdd){ bestAdd = add; best = i; }
  }
  c.pins.splice(best, 0, t);
}
function padCilRemoveNear(px, py){
  var c = PAD_CIL, best = -1, bestD = 18, isTip = false;
  var near = function(p){ var s = PAD_VIEW.pxAt(p); return Math.abs(Math.round(p[2]) - PAD.z) <= 1 ? Math.hypot(s[0] - px, s[1] - py) : Infinity; };
  c.pins.forEach(function(p, i){ var dd = near(p); if (dd < bestD){ bestD = dd; best = i; } });
  if (c.tip && near(c.tip) < bestD){ isTip = true; }
  if (isTip){ c.tip = null; padCilSay("Tip removed. Right-click to place it again."); }
  else if (best >= 0){ c.pins.splice(best, 1); padCilSay("Point removed. " + padCilHelp()); }
  else { padCilSay("No point of the cilium near that click on this section.", true); return; }
  padCilLine();
}
/* THE CILIUM'S CLICKS, taken before the pad's own handlers (document, capture phase). */
var PAD_CIL_DOWN = null;
function padCilEvent(e){
  if (!padCilActive()) return;
  var cv = document.getElementById("tracePad");
  if (!cv || e.target !== cv || e.shiftKey || e.altKey) return;      // shift moves the field, alt passes as on the pad
  e.stopImmediatePropagation(); e.preventDefault();
  var mac = typeof PAD_MAC !== "undefined" && PAD_MAC;
  var right = e.button === 2 || (mac && e.ctrlKey && e.button === 0);
  var remove = !right && e.button === 0 && (mac ? e.metaKey : e.ctrlKey);
  if (e.type === "pointerdown"){ PAD_CIL_DOWN = { x: e.offsetX, y: e.offsetY, right: right, remove: remove }; return; }
  if (e.type !== "pointerup") return;
  var dn = PAD_CIL_DOWN; PAD_CIL_DOWN = null;
  if (!dn || Math.abs(e.offsetX - dn.x) > 5 || Math.abs(e.offsetY - dn.y) > 5 || !PAD_VIEW) return;   // a drag: nothing
  var c = PAD_CIL, t = PAD_VIEW.toolAt(e.offsetX, e.offsetY);
  t = [Math.round(t[0]), Math.round(t[1]), PAD.z];
  if (dn.remove){ if (c.stage === "path") padCilRemoveNear(e.offsetX, e.offsetY); return; }
  if (c.stage === "base"){
    if (dn.right){ padCilSay("Click the base first, then the points; right-click is the tip.", true); return; }
    c.base = t; c.stage = "path"; padCilSay("Base set. " + padCilHelp()); padCilLine(); return;
  }
  if (dn.right){
    c.tip = t;
    padCilLine();
    padCilSay("Tip set: " + (c.pins.length + 2) + " points, " + (c.lengthNm / 1000).toFixed(2) + " µm. Add or remove points anywhere along it, then ✓ accept.");
    return;
  }
  padCilAddPoint(t); padCilLine();
}
(function(){
  if (window.__padCilWired) return; window.__padCilWired = true;
  ["pointerdown", "pointerup", "mousedown", "mouseup", "click", "dblclick", "contextmenu", "auxclick"].forEach(function(ev){
    document.addEventListener(ev, padCilEvent, true);
  });
})();
async function padCilAccept(){
  var c = PAD_CIL; if (!c || !c.nodes || !c.tip) return;
  c.stage = "busy"; padCilBox();
  try {
    var rings = await UJ.ciliumtrace.outline(c.nodes, { say: function(m){ padCilSay(m); } });
    if (PAD_CIL !== c) return;
    if (!rings.length) throw new Error("no section to outline it on");
    padHistNote();
    /* its own structure: the one being drawn if it is still empty, otherwise a new one */
    var cur = PAD.inst || 0, used = PAD.rings.some(function(r){ return (r.inst || 0) === cur; });
    var inst = used ? UJ.tracepad.newInstance(PAD) : cur;
    var sel = document.getElementById("tracingWhat");
    var has = sel && [].some.call(sel.options, function(o){ return o.value === "cilium"; });
    PAD_INST_KIND[String(inst)] = has ? Object.assign({ value: "cilium", user: true }, tracingWhatOf("cilium"))
                                      : Object.assign({ value: "__other", user: true }, tracingWhatOf("__other", "Primary cilium"));
    if (used){ var each = document.getElementById("tracingEachOwn"); if (each && !each.checked) each.checked = true; }
    else if (sel && has && !UJ.tracepad.instances(PAD).some(function(x){ return (x.inst || 0) !== inst; })){ sel.value = "cilium"; TRACING_WHAT_USER = true; }
    rings.forEach(function(r){ PAD.rings.push({ z: r.z, inst: inst, points: r.points }); });
    padHistNote();
    try { tracingEachRender(true); } catch (_e){}
    try { padInstances(); } catch (_e){}
    padRings();
    c.inst = inst; c.rings = rings; c.stage = "outlined";
    padCilSay("Outlined on " + rings.length + " section" + (rings.length > 1 ? "s" : "") + " (" + (c.lengthNm / 1000).toFixed(2)
      + " µm long), as a new cilium structure. Check the sections, edit any outline with the usual tools, and save the tracing as usual.");
  } catch (e){
    c.stage = "path"; padCilSay(String(e && e.message || e), true);
  }
  padCilBox(); padPaint();
}
function padCilAction(v){
  var c = PAD_CIL; if (!c) return;
  var go = function(t){ if (!t) return; PAD.pending = []; PAD.z = Math.round(t[2]); PAD_CENTRE = [Math.round(t[0]), Math.round(t[1]), PAD.z]; padDraw(); };
  if (v === "gobase") go(c.base);
  else if (v === "gotip") go(c.tip);
  else if (v === "unpin"){ c.pins.pop(); padCilLine(); }
  else if (v === "accept") padCilAccept();
  else if (v === "undoout"){
    padHistNote();
    PAD.rings = PAD.rings.filter(function(r){ return !(r.inst === c.inst && c.rings.some(function(q){ return q.z === r.z && q.points === r.points; })); });
    padHistNote(); padRings(); c.stage = "path"; padCilSay("Outlines removed — the points are back. " + padCilHelp()); padCilBox(); padPaint();
  }
  else if (v === "cancel"){ PAD_CIL = null; padCilSay(""); padCilBox(); padPaint(); }
}
function padCilPaint(g){
  var c = PAD_CIL; if (!c || !PAD_VIEW || !PAD) return;
  var z = PAD.z, P = function(t){ return PAD_VIEW.pxAt(t); };
  g.save();
  g.font = "600 11px system-ui, sans-serif"; g.textBaseline = "middle";
  var dot = function(t, col, label, r){
    var s = P(t), dz = Math.round(t[2]) - z, near = Math.abs(dz) <= 1;
    g.globalAlpha = near ? 1 : 0.55;
    g.beginPath(); g.arc(s[0], s[1], r, 0, 6.2832); g.lineWidth = 3.5; g.strokeStyle = "rgba(0,0,0,.7)"; g.stroke();
    if (!near) g.setLineDash([3, 2]); g.lineWidth = 2; g.strokeStyle = col; g.stroke(); g.setLineDash([]);
    if (label){
      var l = label + (near ? "" : " (z" + (dz > 0 ? "+" : "") + dz + ")");
      g.lineWidth = 3; g.strokeStyle = "rgba(0,0,0,.8)"; g.strokeText(l, s[0] + r + 4, s[1]); g.fillStyle = col; g.fillText(l, s[0] + r + 4, s[1]);
    }
    g.globalAlpha = 1;
  };
  if (c.nodes && c.stage !== "outlined"){
    var N = c.nodes;
    g.beginPath(); N.forEach(function(n, i){ var s = P(n); if (i) g.lineTo(s[0], s[1]); else g.moveTo(s[0], s[1]); });
    g.lineWidth = 1.5; g.strokeStyle = "rgba(76,195,255,.35)"; g.stroke();
    for (var i = 0; i < N.length - 1; i++){
      if (Math.min(Math.abs(N[i][2] - z), Math.abs(N[i + 1][2] - z)) > 1.5) continue;
      var a = P(N[i]), b2 = P(N[i + 1]);
      g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b2[0], b2[1]); g.lineWidth = 4; g.strokeStyle = "rgba(0,0,0,.6)"; g.stroke();
      g.lineWidth = 2.5; g.strokeStyle = "#4cc3ff"; g.stroke();
    }
    for (i = 0; i < N.length - 1; i++){
      var z0 = N[i][2], z1 = N[i + 1][2];
      if ((z0 - z) * (z1 - z) > 0 || z0 === z1) continue;
      var t = (z - z0) / (z1 - z0), q = [N[i][0] + t * (N[i + 1][0] - N[i][0]), N[i][1] + t * (N[i + 1][1] - N[i][1]), z], s = P(q);
      g.beginPath(); g.arc(s[0], s[1], 9, 0, 6.2832); g.lineWidth = 3.5; g.strokeStyle = "rgba(0,0,0,.7)"; g.stroke();
      g.lineWidth = 2; g.strokeStyle = "#ffd33d"; g.stroke();
    }
  }
  if (c.base) dot(c.base, "#3fb950", "base", 6);
  c.pins.forEach(function(p){ dot(p, "#ffd33d", "", 4); });
  if (c.tip) dot(c.tip, "#d2a8ff", "tip", 6);
  g.restore();
}
async function padAiRun(){
  padAiFixClose();                 // a form about the last section has nothing to say about this one
  if (!padAiOn() || !PAD_VIEW) return;
  const view = PAD_VIEW;
  try {
    const marks = await UJ.organelleml.run(view, { say: function(m){ padAiSay(m); } });
    if (marks == null || view !== PAD_VIEW || !padAiOn()) return;
    padPaint();
    padAiSay(UJ.organelleml.summary());
  } catch (e){
    padAiSay(String(e && e.message || e), true);
  }
}
async function padSegOverlay(){
  const box = document.getElementById("tracePadSeg");
  if (!box || !box.checked){ padSegSay(""); return null; }
  if (!PAD_VIEW){ padSegSay("No section on the pad yet.", true); return null; }
  /* Each id only where the dataset has the volume to paint it from, 2026-09-21 — on βJump the
     nucleus box holds a Hoechst blob number and there is no nucleus segmentation behind it. */
  const SRCS = padSources();
  const root = SRCS.seg ? (document.getElementById("tracingRootId").value || "").trim() : "";
  const nuc = SRCS.nuc ? (document.getElementById("tracingNucId").value || "").trim() : "";
  const byKey = !!((document.getElementById("tracingNucId").value || "").trim()
                    && UJ.cfg && UJ.cfg.tracing && typeof UJ.cfg.tracing.cellIdsFor === "function");
  if (!root && !nuc && !byKey){
    padSegSay("Nothing to paint — fill in this cell's root ID or nucleus ID below the pad, "
      + "then tick this again.", true);
    return null;
  }
  try {
    if (!UJ.segpaint.configured())
      UJ.segpaint.configure(padSources());
    const cv = document.getElementById("tracePad");
    padSegSay("Reading the segmentation…");
    /* THE WHOLE CELL, where a cell is many segments.  2026-09-21. On χJump the root box holds
       one fragment and the cell is every fragment of its assembly; the host says which. */
    let also = [];
    try {
      const f = UJ.cfg && UJ.cfg.tracing && UJ.cfg.tracing.cellIdsFor;
      /* By the cell's key as well as the fragment (2026-09-21): on χJump the fragment under the
         pointer need not be one the cell lists. */
      const key = (document.getElementById("tracingNucId").value || "").trim();
      if ((root || key) && typeof f === "function")
        also = (f(root, key) || []).map(String).filter(function(x){ return x && x !== root; });
    } catch (_e){ also = []; }
    /* And the community's proposed root IDs for the nucleus, 2026-09-21 -- the same cell the viewer
       link shows. The nucleus box is read whether or not there is a nucleus volume to paint it in. */
    const nucForExtras = (document.getElementById("tracingNucId").value || "").trim();
    let proposed = 0;
    if (SRCS.seg && nucForExtras){
      try { (await tracingExtraRootsFor(nucForExtras, root)).forEach(function(x){
              if (x !== root && also.indexOf(x) < 0){ also.push(x); proposed++; } }); } catch (_e){}
    }
    const got = await UJ.segpaint.paint(cv, PAD_VIEW, { root: root || also[0] || "", rootAlso: root ? also : also.slice(1), nuc: nuc, alpha: 0.4,
      onProgress: function(d){ padSegSay("Reading the segmentation… " + d + " chunk(s)"); } });
    /* PER VOLUME, because "nothing appeared" has two causes that need different answers: the cell
       is not in this window, or the cell is not in the segmentation at all -- which is the whole
       reason somebody would be tracing it by hand. One number each says which. */
    const part = function(what, id, r){
      if (!id) return null;
      if (!r) return what + " " + id + ": not read";
      return what + " " + id + ": " + (r.painted ? r.painted.toLocaleString() + " px" : "nothing here")
        + " (" + r.chunks + " chunk" + (r.chunks === 1 ? "" : "s") + " at " + r.nmPerVoxel + " nm)";
    };
    /* Søren, 2026-09-21: "for the tracing segmentation, all the root IDs that have been proposed
       should be shown" -- they are painted, and the line says how many. */
    const said = [part(proposed ? "root + " + proposed + " proposed root ID" + (proposed === 1 ? "" : "s")
                       : also.length ? "cell (" + (also.length + (root ? 1 : 0)) + " segments)" : "root",
                       root || also[0] || "", got && got.cell), part("nucleus", nuc, got && got.nucleus)]
                   .filter(Boolean).join(" · ");
    if (got && got.ok && !got.painted)
      padSegSay(said + " — nothing on this section. Either it is not in this window, or this "
        + "cell is not in the segmentation, which is what hand tracing is for.", true);
    else padSegSay(said);
    return got;
  } catch (e){
    padSegSay("Could not read the segmentation: " + String(e && e.message || e)
      + " — the section itself is fine.", true);
    return null;
  }
}

/* Alt was held when this stroke began: it continues a contour rather than starting one.
   See src/the_pen_picks_up_where_it_left_off.py. */
var PAD_EXTEND = false;
/* ── THE COVER THAT SAYS IT IS NOT READY ───────────────────────  2026-10-06
   Søren: *"When the tracing pad is loading there should be a loading icon, or else it is
   difficult to know whether to wait or draw."*

   The pad deliberately keeps the PREVIOUS section on screen while the next one fetches -- a blank
   canvas mid-fetch is worse, and that is why padCapture exists. So while it loads the picture is
   showing somewhere you are not, and until now the only thing that said so was one line in a status
   row that also carries the contour count, the last move and every error.

   A cover over the canvas, with the tile count padDraw was already computing. The canvas' parent is
   already position:relative -- #tracePadPan sits in its corner -- so this needs no layout. */
function padBusy(on, msg){
  var el = document.getElementById("tracePadBusy");
  var cv = document.getElementById("tracePad");
  if (!el) return;
  if (on){
    var t = el.querySelector(".padbusytext");
    if (t) t.textContent = msg || "Loading the section\u2026";
    el.style.display = "flex";
    if (cv) cv.style.cursor = "progress";
  } else {
    el.style.display = "none";
    if (cv) cv.style.cursor = "crosshair";
  }
}
/* ── A CONTOUR CAN BE LENT TO THE STRUCTURE YOU ARE DRAWING ─────────  2026-10-06
   Søren: *"if there is a tracing already and we want to copy that to the layer we are tracing,
   it should be added with ctrl+shift+left click."*

   With a tracing opened on the pad beside the one being drawn -- a nucleus under a whole cell, which
   is the case that has cost him two evenings this week -- its contours are right there and retracing
   them by hand is the only way to use them.

   ONE CONTOUR, THE ONE UNDER THE POINTER, onto the structure the pad is on, on this section. A
   vertex or a line of it: either is a way of pointing at the contour you mean, which is the same
   rule padEraseAt uses and for the same reason.

   Refusing to copy a contour onto itself is not pedantry -- a duplicate ring in one structure is two
   identical outlines the volume will integrate twice. */
function padCopyContourAt(e){
  if (!PAD_VIEW || !PAD) return;
  var t = PAD_VIEW.toolAt(e.offsetX, e.offsetY);
  var k = PAD_VIEW.pxPerToolVoxel;
  var hit = UJ.tracepad.hitVertex(PAD, t[0], t[1], k) || UJ.tracepad.hitEdge(PAD, t[0], t[1], k);
  if (!hit || hit.ring < 0 || !PAD.rings[hit.ring]){
    padSay("Nothing to copy there \u2014 " + PAD_MOD + "+shift+click ON a contour that belongs to "
      + "another number, and a copy of it joins the one you are drawing.", true);
    return;
  }
  var src = PAD.rings[hit.ring], mine = PAD.inst || 0, from = src.inst || 0;
  if (from === mine){
    padSay("That contour is already part of number " + (mine + 1) + ". Copy one from another "
      + "number \u2014 the nucleus under a whole cell, say.", true);
    return;
  }
  PAD.rings.push({ z: src.z, inst: mine,
                   points: (src.points || []).map(function(p){ return [p[0], p[1]]; }) });
  padPaint(); padRings();
  padSay("Copied " + ((src.points || []).length) + " points from number " + (from + 1)
    + " onto number " + (mine + 1) + ", on this section. Drag its points to fit, or Undo to take "
    + "it back.");
}
/* ── AND THE ZOOM MENU HAS TWO KEYS ───────────────────────────  2026-10-06
   Søren: *"We should also be able to zoom in or out with + or -."* The menu runs from the
   widest view at the top to 8x at the bottom, so + is one step down it.

   THROUGH ITS OWN change EVENT, not by calling padDraw: the menu's handler is where a zoom change
   is decided, and a key with its own route would be a second copy of that decision. */
function padZoomStep(d){
  var sel = document.getElementById("tracePadMip");
  if (!sel || !sel.options.length) return;
  var i = Math.max(0, Math.min(sel.options.length - 1, sel.selectedIndex + d));
  if (i === sel.selectedIndex){
    padSay(d > 0 ? "Already as close as the pad goes." : "Already as wide as the pad goes.");
    return;
  }
  sel.selectedIndex = i;
  sel.dispatchEvent(new Event("change"));
  padSay("Zoom: " + (sel.options[i].textContent || "").trim() + "\u2026");
}
/* ── THE PAD READS THE VOLUME ITS CELL IS IN (2026-11-01, Søren: "It looks like the tracing pad does
   not show anything for a minnie35 cell. The em data does not load. It should!"). µJump declares two
   volumes (UJ.volumes: minnie65, then minnie35, which has its own EM and segmentation and no nucleus
   detection). The pad used to read whatever the page configured first -- minnie65 -- wherever it
   was, so below section 14,816 it drew minnie65's empty margin. Now, before each draw, the shared
   reader (and the segmentation painter) is pointed at the volume the pad's centre is in; the cell
   card's EM panel and the previews borrow minnie65 back for their own draws (emtiles.withConfig).
   A page that declares one volume or none is untouched. */
function padSources(){
  var base = tracingSources();
  try {
    if (!(UJ.volumes && UJ.volumes.count && UJ.volumes.count() > 1 && PAD_CENTRE)) return base;
    var v = UJ.volumes.sourcesAtVox(PAD_CENTRE, base.res);
    if (!v || !v.em || !v.inside) return base;
    return Object.assign({}, base, { em: v.em, seg: v.seg || "", nuc: v.nuc || "", volKey: v.key });
  } catch (_e){ return base; }
}
var PAD_VOL_KEY = "";
function padVolumeSync(){
  var want = padSources(), hb = function(u){ return (UJ.segread && UJ.segread._httpBase && u) ? UJ.segread._httpBase(u) : (u || ""); };
  var now = UJ.emtiles.configured() ? UJ.emtiles.config() : null;
  var key = want.volKey || "";
  if (!now || now.em !== hb(want.em)){
    UJ.emtiles.configure(want);
    try { if (UJ.segpaint && UJ.segpaint.configure) UJ.segpaint.configure(want); } catch (_e){}
    if (PAD_VOL_KEY !== key && key && PAD_VOL_KEY) padSay("This cell is in " + key + " \u2014 the pad now reads its imagery.");
  }
  PAD_VOL_KEY = key;
  return want;
}
/* ── READING AHEAD IN THE DIRECTION YOU ARE GOING ────────────────────────────────  2026-11-26
   Søren: "start loading the next chunk in the direction I am moving before I reach it ... just
   loading in the background so it won't interrupt tracing." After every section the pad draws, the
   direction of travel is read off where the pad was before: stepping through sections sets the z
   direction (kept until you step the other way), a pan sets the x/y direction. The chunk block after
   this one in z, and half a screen past the edge you panned towards, are then queued in the
   background (core/segread.js, LOADING AHEAD) -- EM, and the segmentation when it is painted. A jump
   (a "go" to somewhere else, more than 64 sections or two screens away) forgets the direction, and
   until there is one both z neighbours are queued. Turning round puts the new direction first and
   leaves the old one queued behind it. */
var PAD_PF = { c: null, z: 0, xy: null, last: "" };
function padPrefetch(mip, zoom, w, h){
  try {
    if (!PAD_VIEW || !PAD_CENTRE || !(UJ.emtiles && UJ.emtiles.prefetchAhead)) return;
    const c = PAD_CENTRE.slice(), p = PAD_PF.c;
    if (p){
      const a = PAD_VIEW.toolAt(0, 0), b = PAD_VIEW.toolAt(PAD_VIEW.w, PAD_VIEW.h);
      const sw = Math.abs(b[0] - a[0]) || 1, sh = Math.abs(b[1] - a[1]) || 1;
      const dz = c[2] - p[2], dx = c[0] - p[0], dy = c[1] - p[1];
      if (Math.abs(dz) > 64 || Math.abs(dx) > 2 * sw || Math.abs(dy) > 2 * sh){ PAD_PF.z = 0; PAD_PF.xy = null; PAD_PF.last = ""; }
      else {
        if (dz){ PAD_PF.z = dz > 0 ? 1 : -1; PAD_PF.last = "z"; }
        /* a few voxels is a nudge, not a pan */
        if (Math.abs(dx) > sw / 8 || Math.abs(dy) > sh / 8){
          PAD_PF.xy = [Math.abs(dx) > sw / 8 ? Math.sign(dx) : 0, Math.abs(dy) > sh / 8 ? Math.sign(dy) : 0];
          PAD_PF.last = "xy";
        }
      }
    }
    PAD_PF.c = c;
    const panning = PAD_PF.last === "xy" && PAD_PF.xy;
    const dir = { z: PAD_PF.z ? [PAD_PF.z] : [1, -1], x: panning ? PAD_PF.xy[0] : 0, y: panning ? PAD_PF.xy[1] : 0,
                  first: PAD_PF.last === "xy" ? "xy" : "z" };
    UJ.emtiles.prefetchAhead({ centre: c, mip: mip, zoom: zoom, w: w, h: h, slabOk: tracingSlabOk() }, dir).catch(function(){});
    const box = document.getElementById("tracePadSeg");
    if (box && box.checked && UJ.segpaint && UJ.segpaint.prefetchAhead && UJ.segpaint.configured()){
      const cell = !!((document.getElementById("tracingRootId").value || "").trim());
      const nuc = !!((document.getElementById("tracingNucId").value || "").trim());
      if (cell || nuc) UJ.segpaint.prefetchAhead(PAD_VIEW, dir, { cell: cell, nuc: nuc }).catch(function(){});
    }
  } catch (_e){}
}
async function padDraw(){
  if (!PAD_CENTRE) return;
  const cv = document.getElementById("tracePad");
  if (PAD_BUSY){ PAD_REDRAW = true; return; }
  PAD_BUSY = true;
  PAD_REDRAW = false;
  const sel = document.getElementById("tracePadMip");
  const pick = String(sel.value).split(":");
  let mip = +pick[0];
  const zoom = +(pick[1] || 1);
  padBusy(true, "Loading the section\u2026");
  try{
    /* Fill the card rather than sitting in a black band: the canvas' pixel width IS the number of
       voxels drawn, so it is set from the space available rather than fixed in the markup. Capped,
       because every extra 128 pixels is another column of chunks to fetch. */
    const host = cv.parentElement;
    /* FULL SCREEN: the whole window, wider than the card allows and as tall as the window less the tips */
    if (!cv.dataset.h0) cv.dataset.h0 = String(cv.height);
    if (PAD_FULL){
      const tb = document.getElementById("tracePadTipBar");
      const hh = Math.max(240, window.innerHeight - (tb && tb.offsetParent ? tb.offsetHeight : 0) - 2);
      if (cv.height !== hh) cv.height = hh;
    } else if (cv.height !== +cv.dataset.h0) cv.height = +cv.dataset.h0;
    const wide = PAD_FULL ? Math.max(320, Math.min(1920, window.innerWidth))
                          : Math.max(320, Math.min(880, (host && host.clientWidth ? host.clientWidth - 2 : 560)));
    /* THE WINDOW GOES IN. Without it emtiles uses 86/172 — minnie65's — on every volume; see
       tracingWindow's header for what that did to Lee16. */
    var PAD_WIN = tracingWindow();
    try { padVolumeSync(); } catch (_e){}
    /* the other volume may have fewer levels: the nearest one it has */
    try { const sc = await UJ.emtiles.scaleAt(mip, tracingSlabOk()); if (sc && sc.count && mip >= sc.count) mip = sc.count - 1; } catch (_e){}
    PAD_VIEW = await UJ.emtiles.drawSection(cv, {
      centre: PAD_CENTRE, mip: mip, zoom: zoom, w: wide, h: cv.height, slabOk: tracingSlabOk(),
      lo: PAD_WIN.lo, hi: PAD_WIN.hi,
      onProgress: function(d, n){
        if (d < n){
          padSay("Loading the section\u2026 " + d + "/" + n);
          padBusy(true, "Loading the section\u2026 " + d + "/" + n);
        }
      }
    });
    /* ── THE MENU NOW DESCRIBES THIS PAD, NOT A 560 px ONE ────────  2026-09-20
       padRelabelMips also runs at mount, where the canvas still has the 560 the markup gives it
       because the pad is display:none and has no width to measure. The pad then sizes itself to
       the card — 718 px in a 1280 px window — so the menu read "11 µm" beside a caption reading
       "13.9 µm across", both about the same picture. drawSection has just set cv.width to the
       width it really used, so this is the first moment the two can agree. Not awaited: the
       labels are not what the reader is waiting for. */
    try { padRelabelMips(); } catch (_e){}
    /* ── THE SEGMENTATION GOES ON BEFORE THE CAPTURE ───────────────────────────  2026-09-17
       padCapture() snapshots the canvas as the base that every later contour repaint restores. An
       overlay painted after it would be wiped by the first mouse move; painted here it is part of
       the section, which is what it is. */
    await padSegOverlay();
    /* THE ONE MOMENT THE CANVAS IS KNOWN TO HOLD A FINISHED SECTION. See padCapture. */
    padCapture();
    /* the 3D view follows the pad to the new section when it is showing it */
    try { var emNow = document.getElementById("tracePadEm"); if (emNow && emNow.checked && pad3DWanted()) pad3DSoon(); } catch (_e){}
    padPaint();
    padRings();
    padAiRun();
    try { padCpPlace(); } catch (_e){}
    /* and the next chunks in the direction you are going, in the background (2026-11-26) */
    padPrefetch(mip, zoom, wide, cv.height);
    padSay(UJ.tracepad.count(PAD).rings + " contour(s) kept, "
      + (PAD.pending.length ? PAD.pending.length + " vertices on this one \u2014 click the ring to close it"
                            : "click each vertex round the cell")
      + (PAD_SAY_NEXT ? " " + PAD_SAY_NEXT : ""));
    /* Kept while another draw is queued behind this one: the note is about where the pad is going. */
    if (!PAD_REDRAW) PAD_SAY_NEXT = "";
  }catch(e){
    /* Spent unsaid rather than carried: a note about a move that did not finish would turn
       up appended to the next section that does, out of nowhere. */
    PAD_SAY_NEXT = "";
    padSay("Could not read the EM there: " + String(e && e.message || e), true);
    /* drawSection resets the canvas' width before it fetches anything, which clears it. A fetch
       that failed would otherwise leave a blank pad with no outline on it. */
    padPaint();
  }
  PAD_BUSY = false;
  padBusy(false);
  padZLabel();
  if (PAD_REDRAW){ PAD_REDRAW = false; padDraw(); }
}

/* ── HALF A SCREEN AT A TIME ─────────────────────────────────────────────────  2026-09-21
   fx, fy are fractions of what is on the pad: -0.5 is half a screen left (or up). Measured off
   the view actually drawn, so it is half the screen at every zoom and every voxel size. */
function padPan(fx, fy){
  if (!PAD_VIEW || !PAD_CENTRE) return;
  const a = PAD_VIEW.toolAt(0, 0), b = PAD_VIEW.toolAt(PAD_VIEW.w, PAD_VIEW.h);
  const dx = Math.round((b[0] - a[0]) * fx), dy = Math.round((b[1] - a[1]) * fy);
  PAD_CENTRE = [PAD_CENTRE[0] + dx, PAD_CENTRE[1] + dy, PAD.z];
  PAD_SAY_NEXT = "Moved to " + PAD_CENTRE[0] + ", " + PAD_CENTRE[1] + ".";
  padDraw();
}

/* ── THE EM IS CAPTURED BY THE ONE FUNCTION THAT KNOWS IT IS FRESH ──────────────  2026-09-17
   Søren: *"If I shift click to move the view, it now only moves the segmentation and not the EM
   images."*

   It did, and the cause was a flag rather than anything to do with panning. Capturing and restoring
   were one function choosing between them on `PAD_PAINTING`, so ANY repaint could decide it was the
   one holding the fresh section -- including the hover repaint in pointermove, which fires on a
   pointer that has barely moved while a pan's fetch is still in the air:

     shift+click          -> padDraw() starts; the section is still the OLD one on the canvas
     the pointer twitches -> pointermove -> padPaint() captures THAT as the base, and flips the flag
     the fetch lands      -> the new section is drawn, then padPaint() restores the old base over it
                             and draws the contours at their NEW positions

   Old tissue, moved outline, exactly as reported. So capturing stopped being a mode: padDraw()
   captures, once, at the only moment the canvas is known to hold a finished section, and padPaint()
   only ever restores. A repaint arriving mid-fetch now redraws the previous section, which is what
   was on screen anyway. */
var PAD_BASE = null, PAD_BASE_READY = false;
/* ONE LINE, SAID ONCE, WHEN THE SECTION IS ON SCREEN.  2026-09-19. padDraw is asynchronous and
   finishes with a padSay whatever happens, so a caller that says something before calling it is
   overwritten a moment later -- which is how "your contours came with you" vanished behind
   "48 contour(s) kept" in testing, and would have vanished behind "Could not read the EM there"
   in the field. Set this instead and padDraw appends it to its own conclusion, once. */
var PAD_SAY_NEXT = "";
function padBase(cv){
  if (!PAD_BASE || PAD_BASE.width !== cv.width || PAD_BASE.height !== cv.height){
    PAD_BASE = document.createElement("canvas");
    PAD_BASE.width = cv.width; PAD_BASE.height = cv.height;
    PAD_BASE_READY = false;      // a base the wrong size is not a section, it is an empty canvas
  }
  return PAD_BASE;
}
function padCapture(){
  const cv = document.getElementById("tracePad");
  if (!cv) return;
  padBase(cv).getContext("2d").drawImage(cv, 0, 0);
  PAD_BASE_READY = true;
}
function padPaint(){
  const cv = document.getElementById("tracePad"), g = cv.getContext("2d");
  padBase(cv);
  if (PAD_BASE_READY) g.drawImage(PAD_BASE, 0, 0);
  if (!PAD_VIEW) return;
  const px = function(t){ return PAD_VIEW.pxAt(t); };
  /* The model's marks UNDER the contours: what you draw is the answer, what it guessed is a hint. */
  if (typeof padAiOn === "function" && padAiOn()) UJ.organelleml.paint(g, PAD_VIEW, PAD.z);
  if (typeof padCentPaint === "function") padCentPaint(g);                  // centrosome finds (2026-11-25)
  if (typeof padCilPaint === "function") padCilPaint(g);                    // a cilium being traced (2026-11-25)
  /* Contours already closed on THIS section, then the one being drawn.

     ONE PATH PER STRUCTURE, FILLED EVEN-ODD, since 2026-09-19 (Søren: *"If I draw one contour
     inside another, it should subtract the inside from the outside, so that the inner one becomes
     a hole"*). Each ring used to get its own beginPath/fill, which painted an inner contour ON TOP
     of the outer one — two overlapping washes where the volume, the export and now the preview
     all say there is a hole. Grouping by r.inst is what keeps two mitochondria drawn side by side
     from punching each other: same structure, same path; different structures, different paths. */
  const padFills = {};
  PAD.rings.forEach(function(r){
    if (r.z !== PAD.z) return;
    const key = String(r.inst || 0);
    if (!padFills[key]){ padFills[key] = new Path2D(); }
    const sub = padFills[key];
    r.points.forEach(function(p, i){ const q = px([p[0], p[1], PAD.z]);
      if (i) sub.lineTo(q[0], q[1]); else sub.moveTo(q[0], q[1]); });
    sub.closePath();
  });
  Object.keys(padFills).forEach(function(key){
    g.fillStyle = hexA(padInstColour(+key || 0), 0.14);
    g.fill(padFills[key], "evenodd");
  });
  PAD.rings.forEach(function(r){
    if (r.z !== PAD.z) return;
    g.beginPath();
    r.points.forEach(function(p, i){ const q = px([p[0], p[1], PAD.z]);
      if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); });
    g.closePath();
    /* Its own structure's colour, so two mitochondria side by side are two shapes rather than one
       ambiguous pair of outlines. The OUTLINE is still per contour: it is about the line you drew,
       not about the region it bounds, and a hole's rim has to be visible to be draggable. */
    const col = padInstColour(r.inst || 0);
    g.strokeStyle = col; g.lineWidth = 2; g.stroke();
    /* The vertices of a CLOSED contour, because since 2026-09-17 they can be dragged, and a handle
       you cannot see is a handle you do not know you have. */
    r.points.forEach(function(p){
      const q = px([p[0], p[1], PAD.z]);
      g.beginPath(); g.arc(q[0], q[1], 2.5, 0, 6.2832);
      g.fillStyle = col; g.fill();
    });
  });
  padMergePaint(g, px);               // which drawing is which (2026-11-27)
  /* The one under the pointer, larger, so it is obvious which one a drag would take. */
  if (PAD_HOVER && !PAD.pending.length){
    const h = UJ.tracepad.hitVertex(PAD, PAD_HOVER[0], PAD_HOVER[1], PAD_VIEW.pxPerToolVoxel);
    if (h){
      const v = UJ.tracepad.vertexOf(PAD, h.ring, h.vertex);
      if (v){ const q = px([v[0], v[1], PAD.z]);
        g.beginPath(); g.arc(q[0], q[1], 6, 0, 6.2832);
        g.strokeStyle = "#ffffff"; g.lineWidth = 2; g.stroke(); }
    }
  }
  /* THE STROKE, WHILE THE PEN IS DOWN. Drawn from the raw samples rather than from the thinned
     ring, because the thinning happens on lifting: what the hand is doing now is the line the hand
     is making, and a preview that lagged behind it by a simplification pass would feel wrong in a
     way that is hard to name and easy to notice. */
  if (PAD.stroke && PAD.stroke.length > 1){
    g.beginPath();
    PAD.stroke.forEach(function(p, i){ const q = px([p[0], p[1], PAD.z]);
      if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); });
    g.strokeStyle = padInstColour(PAD.inst || 0); g.lineWidth = 2; g.stroke();
  }
  if (PAD.pending.length){
    g.beginPath();
    PAD.pending.forEach(function(p, i){ const q = px([p[0], p[1], PAD.z]);
      if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); });
    /* The contour being clicked is the same colour as the one it will become. It used to be a
       fixed amber, which was fine when there was only ever one structure and is a lie now. */
    const pcol = padInstColour(PAD.inst || 0);
    g.strokeStyle = pcol; g.lineWidth = 2; g.stroke();
    PAD.pending.forEach(function(p, i){
      const q = px([p[0], p[1], PAD.z]);
      g.beginPath();
      if (i === 0){
        /* THE FIRST VERTEX IS A RING, not a dot, and it lights up when the pointer is on it.
           It is the thing you have to come back to, so it has to be visible from the first click
           rather than remembered. */
        const near = PAD_HOVER && UJ.tracepad.nearFirst(PAD, PAD_HOVER[0], PAD_HOVER[1],
                                                        PAD_VIEW.pxPerToolVoxel);
        g.arc(q[0], q[1], near ? 9 : 6, 0, 6.2832);
        g.strokeStyle = near ? "#ffffff" : pcol;
        g.lineWidth = near ? 3 : 2; g.stroke();
      } else {
        g.arc(q[0], q[1], 2.5, 0, 6.2832);
        g.fillStyle = pcol; g.fill();
      }
    });
  }
}
/* ── A CHIP GOES TO WHAT IT NAMES ──────────────────────────────────────────────  2026-09-23
   Søren: "When clicking one of the contours, it should jump to that contour in the EM window, so
   that I don't have to look for it." See src/a_chip_takes_you_to_what_it_names.py.

   The centre of a contour is the mean of its vertices. Not its bounding-box centre: a crescent --
   which is what half the organelles on this pad are -- has a bounding-box centre out in the
   neuropil beside it, and the point of this is to put the thing itself under the cursor. */
function padRingCentre(r){
  if (!r || !r.points || !r.points.length) return null;
  var cx = 0, cy = 0;
  r.points.forEach(function(p){ cx += p[0]; cy += p[1]; });
  return [Math.round(cx / r.points.length), Math.round(cy / r.points.length)];
}
function padGoToRing(ring){
  var r = PAD && PAD.rings && PAD.rings[ring];
  var c = padRingCentre(r);
  if (!c) return null;
  /* A half-drawn contour belongs to the section it is on -- padStep's rule, and the same here. */
  if (PAD.z !== r.z){ PAD.z = r.z; PAD.pending = []; }
  PAD_CENTRE = [c[0], c[1], PAD.z];
  padDraw();
  return c;
}
/* A structure has many contours, so: the one on THIS section if it has one -- and then the z does
   not move, or picking a structure up to carry on drawing it would throw the section away
   underneath you -- otherwise the nearest section it is on. */
function padGoToInst(inst){
  var mine = ((PAD && PAD.rings) || []).filter(function(r){ return (r.inst || 0) === inst; });
  if (!mine.length) return null;
  var here = mine.filter(function(r){ return r.z === PAD.z; });
  var r = here.length ? here[0]
        : mine.slice().sort(function(a, b){
            return Math.abs(a.z - PAD.z) - Math.abs(b.z - PAD.z) || (a.z - b.z); })[0];
  var c = padRingCentre(r);
  if (!c) return null;
  if (PAD.z !== r.z){ PAD.z = r.z; PAD.pending = []; }
  PAD_CENTRE = [c[0], c[1], PAD.z];
  padDraw();
  return { at: c, z: r.z, moved: !here.length };
}
/* One chip per contour on this section. The BODY goes to it; the × on it deletes it. "Delete this
   one" should not mean "Undo until it is gone" -- that is the difference between correcting a
   tracing and starting it again. */
function padRings(){
  try { tracingPasteGhostsSync(); } catch (_e){}
  /* The preview and the draft both follow the contours from here: this is called after every close,
     every delete and every reload of a section, which is every way the set of rings can change. */
  try { padHistNote(); } catch (_e){}
  try { padAiNameSoon(); } catch (_e){}
  pad3DSoon();
  draftSoon();
  padVolume();
  tracingEachAuto(false);   // a second structure gets the rows, before anything can be filed as one
  padInstances();
  tracingEachRender();      // a new structure gets a row; a deleted one loses it
  const box = document.getElementById("tracePadRings");
  if (!box || !PAD) return;
  const here = UJ.tracepad.onSection(PAD);
  if (!here.length){ box.innerHTML = ""; return; }
  /* WHICH NUMBER IS THIS? The chips used to count their own position on the section -- so a pad
     with two structures showed "2 · 33 points" next to a strip chip reading "2 empty", and the two
     2s meant different things. With more than one structure the chip says which STRUCTURE the
     contour belongs to instead, which is the number the rest of the card is about. */
  const severalHere = UJ.tracepad.instances(PAD).length > 1;
  box.innerHTML = '<span class="hint">On this section:</span> '
    + here.map(function(h, n){
        return '<button type="button" class="hist-chip padring" data-ring="' + h.ring + '" '
          + 'title="Go to this contour \u2014 it belongs to number ' + ((h.inst || 0) + 1)
          + '. The \u00d7 deletes it.">'
          + '<span class="padswatch" style="display:inline-block;width:8px;height:8px;'
          + 'border-radius:2px;margin-right:4px;background:'
          + escHtml(padInstColour(h.inst || 0)) + '"></span>'
          + (severalHere ? ('#' + ((h.inst || 0) + 1)) : String(n + 1))
          + ' \u00b7 ' + h.points + ' points'
          /* The × was already printed here and already looked like the delete control. Now it is
             one. Inside the button rather than beside it, so the chip stays one chip. */
          + ' <span class="padx" data-ring="' + h.ring + '" title="Delete this contour"'
          + ' style="padding:0 2px;opacity:.75">\u00d7</span></button>';
      }).join(" ");
  [].slice.call(box.querySelectorAll(".padring")).forEach(function(b){
    b.addEventListener("click", function(ev){
      /* WHICH HALF OF THE CHIP. The body goes there, the × deletes -- 2026-09-23. It used to be
         delete either way, which left no way to click a contour at all. */
      var onX = ev.target && ev.target.closest && ev.target.closest(".padx");
      if (onX){
        if (UJ.tracepad.deleteRing(PAD, +b.dataset.ring)){
          padPaint(); padRings();
          padSay("Contour deleted. " + UJ.tracepad.count(PAD).rings + " left.");
        }
        return;
      }
      var c = padGoToRing(+b.dataset.ring);
      if (c) padSay("Moved to that contour, at " + c[0] + ", " + c[1] + ".");
    });
  });
}

function padZLabel(){
  const el = document.getElementById("tracePadZ");
  if (el) el.textContent = "z " + PAD.z
    + (PAD_VIEW ? "  \u00b7  " + (Math.round(PAD_VIEW.umAcross * 10) / 10) + " \u00b5m across  \u00b7  "
                  + PAD_VIEW.nmPerPx + " nm data" : "");
}

function padStep(dir){
  const n = Math.max(1, parseInt(document.getElementById("tracePadStep").value, 10) || 5);
  PAD.pending = [];                        // a half-drawn contour belongs to the section it is on
  PAD.z += dir * n;
  PAD_CENTRE = [PAD_CENTRE[0], PAD_CENTRE[1], PAD.z];
  padDraw();
}

/* ── TIPS ACROSS THE TOP OF THE EM PANEL ────────────────────────────────────────  2026-09-22
   Søren: "tips about navigating the tracing panel ... shown in the top of the em panel, and a tick
   in the left side that can turn it off. Also, mix in tips of identifying organelles and how they
   can send suggestions to change the tools to me." See src/the_pad_gives_tips.py.
   {kind, html, when?} -- `when` leaves out a tip about a control this host has trimmed. */
var PAD_TIP_KEY = "jump_pad_tips_off_v1", PAD_TIP_AT = -1, PAD_TIP_TIMER = null;
var PAD_TIP_ATLAS = "http://www.drjastrow.de/WAI/EM/EMAtlas.html";
function padTipCheck(txt){
  return ' <a href="' + PAD_TIP_ATLAS + '" target="_blank" rel="noopener">' + (txt || "Examples in the EM atlas") + '</a>.';
}
function padTipList(){
  var has = function(id){ return function(){ return !!document.getElementById(id); }; };
  var nav = [
    "<b>,</b> and <b>.</b> step back and on through the sections; the box beside the arrows says how many sections a step is.",
    "The zoom menu goes from a whole cell (<b>drawn half size</b>, at the top) to single organelles (<b>drawn 8&times;</b>). Your contours stay put at every zoom.",
    "<b>shift+drag</b> moves the picture, and <b>shift+click</b> centres it where you click. The arrow buttons in the corner move it half a screen.",
    "Drag any point of a contour to move it. " + PAD_RIGHT.charAt(0).toUpperCase() + PAD_RIGHT.slice(1) + " a point to delete it, or a line to put a new point in it.",
    "<b>" + PAD_MOD + "+click</b> on a contour removes the whole contour. <b>Undo</b> takes back the last point, or the last contour.",
    "Clicking: close a contour by clicking its first point again, or press <b>Enter</b>. <b>Esc</b> drops a half-drawn one.",
    "With <b>draw freehand</b> ticked, press, go all the way round, and lift. A pen switches it on by itself.",
    "Lifted the pen too early? Hold <b>alt</b> (option on a Mac) and draw on from where it stopped. End the stroke on the contour to redraw just that stretch.",
    "Several of the same organelle? <b>+ another one</b> starts the next; each gets its own colour and its own number.",
    "Outline a structure on at least two sections, a few apart, and <b>Show it in 3D</b> lofts them into a shape you can turn.",
    "<b>Save draft</b> keeps the contours, the section and the view; the pad also saves as you go, so a closed page is not lost work.",
    "When you are done, <b>Use these contours</b> hands them to the naming fields below the pad, the same place a pasted Neuroglancer link goes."
  ].map(function(h){ return { kind: "nav", html: h }; });
  nav.push({ kind: "nav", when: has("tracePadSeg"),
    html: "<b>show the segmentation</b> paints the cell the boxes below name over the section, so you can see what the automatic segmentation already has, and what it missed." });
  var organ = [
    ["<b>Mitochondria</b>: two membranes, the inner one folded into cristae across a dark matrix. Step a few sections: a mitochondrion is a tube, so its outline moves and changes length.", 0],
    ["<b>Lysosomes</b>: one membrane round dense, mixed contents. Old ones carry lipofuscin: dark granular material with pale lipid droplets.", 0],
    ["<b>Multivesicular bodies</b>: one membrane holding a handful of small round vesicles. Smaller and paler than most lysosomes.", 0],
    ["<b>Rough ER</b>: flat, parallel cisternae dotted with ribosomes. In neurons the stacks are Nissl substance.", 0],
    ["<b>Golgi apparatus</b>: a stack of curved, flattened cisternae with small vesicles at the rims, usually close to the nucleus.", 0],
    ["<b>The nucleus</b>: a double envelope interrupted by pores, dark heterochromatin along it, and the nucleolus as the densest body inside.", 0],
    ["<b>Neuron or glia?</b> A neuron has a large pale nucleus, a prominent nucleolus and Nissl substance; glia have smaller, darker nuclei and little rough ER.", 0],
    ["<b>Microglia</b>: scant dark cytoplasm, an elongated nucleus with a band of heterochromatin, and large dense lysosomes. A perivascular macrophage looks alike: where it sits decides.",
     ' <a href="https://www.ncbi.nlm.nih.gov/pmc/articles/PMC7930431/" target="_blank" rel="noopener">PMC7930431</a>.'],
    ["<b>Centrioles</b>: short cylinders of nine microtubule triplets, often in pairs at right angles. One at the base of a primary cilium is its basal body.", 0],
    ["<b>Synaptic vesicles</b>: clusters of small, clear, round vesicles about 40 nm across, against a dark presynaptic density.", 0],
    ["<b>Peroxisomes</b>: small, round, one membrane, a fine even granular matrix, without the mixed contents of a lysosome.", 0],
    ["<b>Lipid droplets</b>: round and homogeneous with no membrane of their own, pale or grey depending on the fixation.", 0]
  ].map(function(t){ return { kind: "organelle", html: t[0] + (t[1] || padTipCheck()) }; });
  var to = tracingCfg().suggestTo || "soren@grubb.dk";
  var subj = encodeURIComponent("Suggestion for " + (document.title || "the Jump tools").split(/\s+[\u2014-]\s+/)[0]);
  var mail = '<a href="mailto:' + to + "?subject=" + subj + '">' + to + "</a>";
  var suggest = [
    "Something you would change, a gesture you miss, a tip that is wrong? Send it to S\u00f8ren Grubb, " + mail + ", and the tool gets better for everybody.",
    "Found an organelle the list does not have, or a cell type you think is wrong? Mail " + mail + " with the coordinate, and it will be looked at."
  ].map(function(h){ return { kind: "suggest", html: h }; });
  nav = nav.filter(function(t){ return !t.when || t.when(); });
  /* Mixed: pad, organelle, pad, organelle ..., and a suggestion every sixth. */
  var mixed = [], out = [], si = 0;
  for (var i = 0; i < Math.max(nav.length, organ.length); i++){
    if (nav[i]) mixed.push(nav[i]);
    if (organ[i]) mixed.push(organ[i]);
  }
  mixed.forEach(function(t, k){
    out.push(t);
    if (k % 5 === 4) out.push(suggest[si++ % suggest.length]);
  });
  return out;
}
function padTipsOn(){
  var t = document.getElementById("tracePadTips");
  return !!(t && t.checked);
}
function padTipShow(step){
  var el = document.getElementById("tracePadTip");
  if (!el) return;
  var list = padTipList();
  if (!list.length){ el.innerHTML = ""; return; }
  PAD_TIP_AT = PAD_TIP_AT < 0 ? Math.floor(Math.random() * list.length) : (PAD_TIP_AT + (step || 1) + list.length) % list.length;
  el.innerHTML = list[PAD_TIP_AT].html;
}
function padTipsApply(){
  var on = padTipsOn();
  var tip = document.getElementById("tracePadTip"), nx = document.getElementById("tracePadTipNext");
  if (tip) tip.style.display = on ? "" : "none";
  if (nx) nx.style.display = on ? "" : "none";
}
function padTipsStart(){
  var t = document.getElementById("tracePadTips");
  if (!t) return;
  try { t.checked = tracingStore().getItem(PAD_TIP_KEY) !== "1"; } catch (_e){}
  padTipsApply();
  if (padTipsOn()) padTipShow(1);
  if (!PAD_TIP_TIMER) PAD_TIP_TIMER = setInterval(function(){
    var wrap = document.getElementById("tracePadWrap");
    if (!padTipsOn() || !wrap || wrap.style.display === "none" || document.hidden) return;
    padTipShow(1);
  }, 25000);
}
function padTipsWire(){
  var t = document.getElementById("tracePadTips"), nx = document.getElementById("tracePadTipNext");
  if (t && !t.dataset.wired){
    t.dataset.wired = "1";
    t.addEventListener("change", function(){
      try { tracingStore().setItem(PAD_TIP_KEY, t.checked ? "0" : "1"); } catch (_e){}
      padTipsApply();
      if (t.checked) padTipShow(1);
    });
  }
  if (nx && !nx.dataset.wired){
    nx.dataset.wired = "1";
    nx.addEventListener("click", function(){ padTipShow(1); });
  }
}
function padOpen(){
  try { padHoldRelease(); } catch (_e){}
  try { padTipsStart(); } catch (_e){}
  const got = tracingPos();
  if (got.error){ tracingSay(got.error, true); return; }
  if (!UJ.emtiles.configured())
    UJ.emtiles.configure(tracingSources());

  /* ── WITH WORK IN HAND, THIS MOVES THE PAD; IT DOES NOT REPLACE IT ─────────────  2026-09-19
     Søren: *"I then moved to another coordinate to continue segmenting, but then the drawing
     number started over... Can I append this extra new drawing to the 3 others?"*

     It started over because both lines below ran unconditionally: a brand new pad, and
     TRACING_PENDING thrown away. Everything he had drawn went with them.

     NOBODY TYPES A COORDINATE TO ADD A SECTION. The card teaches `,` and `.` for stepping through
     an organelle you are already on, so typing a coordinate and pressing this means "go there and
     draw the NEXT thing". Hence: keep the contours, keep the numbering, move the field, and start
     the next free number — which is the appending he asked for, without a question to answer.
     Contours read off a pasted link are adopted rather than dropped: they are already
     {z, points, inst}, which is exactly what the pad stores. */
  const inHand = (PAD && PAD.rings && PAD.rings.length) ? PAD.rings.slice()
               : (TRACING_PENDING && (TRACING_PENDING.rings || []).length)
                 ? TRACING_PENDING.rings.map(function(r){
                     return { z: r.z, points: r.points, inst: r.inst || 0 }; })
                 : null;
  if (inHand){
    if (!PAD) PAD = UJ.tracepad.create();
    PAD.rings = inHand;
    PAD.z = got.pos[2];
    PAD_CENTRE = got.pos.slice();
    PAD_VIEW = null; PAD_BASE_READY = false;
    const n = UJ.tracepad.newInstance(PAD);          // the next free number, not the count
    document.getElementById("tracePadWrap").style.display = "";
    padJumpTo();
    /* SAID WHEN THE PAD IS ACTUALLY SHOWING THE NEW PLACE, not before. padDraw is asynchronous and
       ends with a padSay of its own either way, so anything said here would be overwritten a moment
       later by "48 contour(s) kept" — or, if the EM could not be read, by an error this has no
       business burying. One line, consumed once, appended to whatever padDraw concludes. */
    PAD_SAY_NEXT = "Your " + inHand.length + " contour" + (inHand.length === 1 ? "" : "s")
      + " came with you \u2014 anything you draw here is number " + (n + 1)
      + ". Click a number in the strip to add to that one instead.";
    padDraw();
    padRings();
    tracingResolveAt(got.pos);
    return;
  }

  PAD = UJ.tracepad.create();
  PAD.z = got.pos[2];
  PAD_CENTRE = got.pos.slice();
  PAD_VIEW = null; PAD_BASE_READY = false;
  /* A FRESH PAD IS A FRESH STRUCTURE. Opening the pad after editing somebody's tracing must not
     leave its id attached, or the next cell you draw would be filed as the next version of theirs.
     The ghosts go too: they belong to the ids that were in the boxes.
     tracingPendingClear() rather than `TRACING_PENDING = null` since 2026-09-19: setting it to null
     on its own left the card below showing three volumes for contours that no longer existed. */
  /* A FRESH PAD IS A FRESH DRAFT, 2026-09-19. Without this the next tracing would save itself
     over the last one's draft entry -- which is the single-slot behaviour this change exists to
     end, reintroduced one level down. And a fresh BASE, or the next pad's second structure would
     be filed as this one's second structure. */
  TRACING_DRAFT_ID = ""; TRACING_BASE_ID = "";
  PAD_EDIT_ID = ""; PAD_EDIT_IDS = {}; tracingPendingClear(); PAD3D_MESHES = null; PAD3D_KEY = "";
  /* A kept draft is not thrown away by opening the pad -- but it WILL be replaced once something is
     drawn here, and being told that before it happens is the whole difference. */
  tracingIndexSoon();          // so "the fourth mitochondrion" knows about the first three
  const kept = draftRead();
  if (kept && kept.rings.length)
    tracingSay("There is an unfinished tracing kept in this browser — " + kept.rings.length
      + " contour(s), saved " + draftWhen(kept.at) + ". Resume it from the bar above, or carry on "
      + "here and it is replaced as soon as you close a contour.");
  document.getElementById("tracePadWrap").style.display = "";
  padDraw();
  tracingResolveAt(got.pos);
}

/* WHAT THE REST OF THE TOOL WOULD CALL THIS CELL.  2026-09-17
   Søren: "from the root ID or nucleus ID it should suggest what cell type it is based on the cell
   identity." Same precedence as everywhere else in this file -- Grubb et al.'s own verification,
   then the community's report, then the MICrONS prediction -- so the suggestion agrees with what
   the cell panel and the filter say about the same cell, which a second rule here would not.

   Either id gets there: nidToIndex() and rootIdToIndex() are the two reverse maps the Root/Nucleus
   search already builds. */
/* The parameters are NOT called nucId/rootId by accident: `rootId` is also the name of the page's
   own index-to-root-id function, and a parameter called that shadows it -- which is why the first
   version of this filled the nucleus in from a root id and never the other way round. Caught by the
   check asserting BOTH directions rather than one. */
function tracingIdentityFor(nucIn, rootIn){
  /* ── WHAT THIS CELL ALREADY IS, IF THE PAGE KNOWS ──────────────────  2026-09-20
     The body below is µJump's, and it reads µJump's tables: NID, NT, OWN_TYPE, OWN_TYPE_NAMES,
     CT_NAMES. Most are behind a `typeof` guard; NID and CT_NAMES were not, and on a page without
     them this throws inside a click handler — which looks like a button that does nothing.

     A host that can identify its own cells answers here. One that cannot gets null, and the form
     simply does not pre-select a type. That is a real state, not a degraded one: this only ever
     OFFERS a starting point, and offering none is better than offering a wrong one. */
  try {
    var hook = (UJ && UJ.cfg && UJ.cfg.tracing) ? UJ.cfg.tracing.identityFor : null;
    if (typeof hook === "function") return hook(nucIn, rootIn) || null;
  } catch (_e){}
  if (typeof NID === "undefined") return null;      // no tables on this page, and none promised
  var i = -1, via = "";
  if (nucIn && typeof nidToIndex === "function"){
    i = nidToIndex(String(nucIn));
    if (i >= 0) via = "nucleus " + nucIn;
  }
  if (i < 0 && rootIn && typeof rootIdToIndex === "function"){
    i = rootIdToIndex(String(rootIn));
    if (i >= 0) via = "root ID " + rootIn;
  }
  if (i < 0) return null;
  /* THE OTHER ID COMES FREE.  2026-09-17. Søren: "the nucleus ID should also be put in, because you
     know that this root ID is associated with this nucleus ID because the cell has been identified."
     Exactly so -- the index IS the association, and this dataset stores both sides of it, so once
     either id has found a cell the other one is a lookup rather than a question. It matters most in
     the case that prompted it: a coordinate inside a process reads a root id and NOTHING in the
     nucleus volume, because the nucleus is somewhere else entirely. */
  var pair = { nucleusId: String(NID[i]), rootId: (typeof rootId === "function" ? rootId(i) : "") || "" };
  function answer(name, how){ return { name: name, how: how, via: via,
                                       nucleusId: pair.nucleusId, rootId: pair.rootId }; }
  if (typeof OWN_TYPE !== "undefined" && OWN_TYPE[i] !== 255)
    return answer(OWN_TYPE_NAMES[OWN_TYPE[i]], "verified by Grubb et al.");
  var comm = (window.__COMM_ROWTYPE || {})[String(NID[i])];
  if (comm) return answer(comm, "reported by the community");
  var t = (typeof NT !== "undefined") ? NT[i] : 0;
  if (t && typeof CT_NAMES !== "undefined") return answer(CT_NAMES[t - 1], "MICrONS\u2019 prediction");
  return answer("", "no identity on file");
}

/* Selected for him, and said out loud WHERE IT CAME FROM: a guess with no provenance is worse than
   no guess, and these three sources are not equally strong. Never overrides a choice made by hand --
   TRACING_TYPE_TOUCHED is set the moment he picks one himself. */
var TRACING_TYPE_TOUCHED = false;
function tracingSuggestType(){
  const sel = document.getElementById("tracingType");
  const say = document.getElementById("tracingTypeSay");
  if (!sel || !say) return;
  const nuc = (document.getElementById("tracingNucId").value || "").trim();
  const root = (document.getElementById("tracingRootId").value || "").trim();
  let id = null;
  if (!nuc && !root){
    /* ── A CELL WITH NO IDS STILL HAS A TYPE ─────────────────────────────  2026-11-07
       Søren, adding a whole cell to the verified macrophage at 332121,83955,9372 (Img35): *"it
       does not register the cell type and the dropdown does not have an option for macrophage."*
       With no nucleus or root id there was nothing to look the type up by, so the box stayed on
       "(no cell type)" -- and "Macrophage" is a verified-record type, not a leaf of the tree, so it
       was not in the list either. The card on screen IS the record: when the cell centre in the
       boxes is the cell on screen, its type is used, and added under "This cell's own record"
       when the tree has no leaf of that name (the same as for a segmented cell below). */
    const here = (window.CUR_POS && window.CUR_POS.length === 3) ? window.CUR_POS.map(function(n){ return String(Math.round(n)); }).join(",") : "";
    const disp = String(window.CUR_CELLTYPE_DISPLAY || "").replace(/\s*\u2197.*$/, "").trim();
    if (here && tracingPosNow() === ",,") try { tracingFillPos(false); } catch (_e){}      // an empty box is the cell on screen
    if (!here || !disp || /^unclassified/i.test(disp) || tracingPosNow() !== here){ say.textContent = ""; return; }
    id = { name: disp, via: "the cell on screen", how: window.CUR_ID_SOURCE === "own" ? "its verified record" : "its record" };
  }
  else try { id = tracingIdentityFor(nuc, root); } catch (e){ say.textContent = ""; return; }
  if (!id){ say.textContent = "No cell in this dataset has that nucleus ID or root ID."; return; }
  /* Fill in whichever id the cell has and the box does not. Never overwrites: a value already
     there was either read from the segmentation or typed, and both outrank a lookup. */
  const nucEl = document.getElementById("tracingNucId"), rootEl = document.getElementById("tracingRootId");
  const gained = [];
  if (id.nucleusId && !nucEl.value.trim()){ nucEl.value = id.nucleusId; gained.push("nucleus " + id.nucleusId); }
  if (id.rootId && !rootEl.value.trim()){ rootEl.value = id.rootId; gained.push("root ID " + id.rootId); }
  const also = gained.length ? " Its " + gained.join(" and ") + " filled in from the record." : "";
  if (!id.name){ say.textContent = "Nothing is on file for that cell yet \u2014 name its type yourself." + also; return; }
  /* MATCHING TWO VOCABULARIES.  MICrONS records a subclass code -- "6P-CT" -- while this list
     carries the identification tree's leaf names, and the leaf for that one reads "Layer 6 CT
     pyramidal neuron (6P-CT)". The code in parentheses IS the join, and it is there on every leaf
     that has one, so the second rule below is not a heuristic about text but a use of how the
     ontology was written. Anything with no leaf at all is added under a group of its own rather
     than refused: the cell's own record is a better answer than none, and this field becomes a
     Blender collection name, not a key into the tree. */
  const opts = [].slice.call(sel.options);
  const want = String(id.name);
  let opt = opts.filter(function(o){ return o.value === want; })[0];
  if (!opt) opt = opts.filter(function(o){ return o.value.indexOf("(" + want + ")") >= 0; })[0];
  if (!opt) opt = opts.filter(function(o){ return o.value.toLowerCase() === want.toLowerCase(); })[0];
  if (!opt){
    let grp = sel.querySelector('optgroup[data-own="1"]');
    if (!grp){
      grp = document.createElement("optgroup");
      grp.label = "This cell\u2019s own record";
      grp.setAttribute("data-own", "1");
      sel.insertBefore(grp, sel.firstChild);
    }
    grp.innerHTML = "";
    opt = document.createElement("option");
    opt.value = want; opt.textContent = want;
    grp.appendChild(opt);
  }
  if (!TRACING_TYPE_TOUCHED){
    sel.value = opt.value;
    say.textContent = "Set to \u201c" + opt.value + "\u201d from " + id.via + " \u2014 " + id.how + "." + also;
  } else {
    say.textContent = id.via.charAt(0).toUpperCase() + id.via.slice(1) + " is on file as \u201c"
      + id.name + "\u201d (" + id.how + ")." + also;
  }
}

/* WHAT IS ALREADY THERE, READ RATHER THAN ASKED FOR.  2026-09-17
   Søren: "If the nucleus or cell mesh already exists at the location put in the coordinates, those
   should be prefilled." core/segread.js answers exactly that from the same segmentation the rest of
   the tool uses, so the two id boxes fill themselves.

   It never overwrites something already typed, and it SAYS what it found: a prefilled id with no
   explanation is a number to distrust, and "nothing is segmented there" is itself the answer when
   the reason for tracing is that the segmentation has missed the cell. */
/* ── THE CELL, FROM THE PAGE'S OWN NUCLEUS LIST ──────────────────────────  2026-09-21
   Where there is no segmentation to read (λJump), or as well as it: the nearest nucleus the page
   knows -- detected or added -- within 10 µm, the bulk card's own radius. A host with its own idea
   of a cell answers UJ.cfg.tracing.cellAt(pos) -> {nucleusId, coord:[x,y,z], distNm, label}. */
function tracingCellAtVal(){
  var e = document.getElementById("tracingCellAt");
  var n = String(e ? e.value : "").split(/[\s,;]+/).filter(Boolean).map(Number);
  return (n.length === 3 && n.every(isFinite)) ? n.map(Math.round).join(",") : "";
}
function tracingCoordShow(c){ return String(c || "").split(",").join(", "); }
function tracingNearestCell(pos){
  var h = UJ.cfg && UJ.cfg.tracing && UJ.cfg.tracing.cellAt;
  if (typeof h === "function") return h(pos) || null;
  if (typeof nearest !== "function" || typeof bulkNucIdOf !== "function"
      || typeof bulkCoordOf !== "function") return null;
  var r = nearest(pos[0], pos[1], pos[2]);
  if (!r || !(r.i >= 0) || !(r.dist <= 10000)) return null;
  var c = String(bulkCoordOf(r.i) || "").split(",").map(Number);
  if (c.length !== 3 || !c.every(isFinite)) return null;
  var lab = "";
  try { lab = (UJ.cfg.bulk && typeof UJ.cfg.bulk.name === "function") ? String(UJ.cfg.bulk.name(r.i) || "") : ""; }
  catch (_e){ lab = ""; }
  return { nucleusId: String(bulkNucIdOf(r.i)), coord: c.map(Math.round), distNm: r.dist, label: lab };
}
/* Fills the nucleus box when it is empty and the centre box when it is empty -- never over
   something typed, and never a centre for a DIFFERENT nucleus than the one in the box. */
function tracingFillCell(pos){
  var nucEl = document.getElementById("tracingNucId"), atEl = document.getElementById("tracingCellAt");
  if (!atEl) return "";
  var c = null;
  try { c = tracingNearestCell(pos); } catch (_e){ c = null; }
  if (!c) return "";
  var have = nucEl ? nucEl.value.trim() : "";
  if (have && c.nucleusId && have !== String(c.nucleusId)) return "";
  if (nucEl && !have && c.nucleusId) nucEl.value = String(c.nucleusId);
  if (!atEl.value.trim()) atEl.value = c.coord.join(", ");
  try { tracingSuggestType(); } catch (_e){}
  return "Nearest nucleus: " + (c.label || c.nucleusId) + ", " + (c.distNm / 1000).toFixed(1)
    + " \u00b5m away \u2014 its id and centre are filled in below.";
}

async function tracingResolveAt(pos){
  const say=document.getElementById("tracingAtSay");
  const nucEl=document.getElementById("tracingNucId"), rootEl=document.getElementById("tracingRootId");
  if(!say||!nucEl||!rootEl)return;
  try{
    UJ.segread.configure(tracingSources());
  }catch(e){say.textContent=tracingFillCell(pos);return;}
  say.textContent="Reading what is at "+pos.join(", ")+"\u2026";
  try{
    const r=await UJ.segread.resolveAt(pos);
    const bits=[];
    if(r.nucleusId){ if(!nucEl.value.trim())nucEl.value=String(r.nucleusId);
                     bits.push("nucleus "+r.nucleusId); }
    if(r.rootId&&r.rootId!=="0"){ if(!rootEl.value.trim())rootEl.value=String(r.rootId);
                                  bits.push("cell "+r.rootId); }
    /* WHAT WAS NOT READ, AND WHY, BESIDE WHAT WAS.  2026-09-20. V1DD has no flat cell
       segmentation this tool may index, so the root ID box stays empty there however good the
       coordinate is — and an empty box under "nothing is segmented at that coordinate" reads as a
       fact about the tissue when it is a fact about the dataset. Only the two answers that are
       about a VOLUME rather than about this point are repeated; "nothing segmented there" is
       already the sentence above. */
    /* Only for a box this left EMPTY, 2026-09-21: on βJump the nucleus box is always filled from
       the cell, and "no nucleus volume" after every coordinate would explain nothing. */
    const missed=[];
    if(/no flat cell segmentation|could not be read/.test(r.why||"")&&!rootEl.value.trim())
      missed.push(r.why);
    if(/no nucleus volume|could not be read/.test(r.nucWhy||"")&&!nucEl.value.trim())
      missed.push(r.nucWhy);
    const near=tracingFillCell(pos);
    say.textContent=(bits.length
      ? "At that coordinate: "+bits.join(", ")+" \u2014 filled in below."+(near?" "+near:"")
      : (near||"Nothing is segmented at that coordinate, which is usually why you are tracing it."))
      +(missed.length?" ("+missed.join("; ")+".)":"");
    tracingSuggestType();
  }catch(e){ say.textContent="Could not read the segmentation there: "+String(e&&e.message||e)
                +" "+tracingFillCell(pos); }
}

function wirePad(){
  const cv = document.getElementById("tracePad");
  if (!cv) return;
  document.getElementById("tracePadOpen").addEventListener("click", padOpen);
  document.getElementById("tracePadPrev").addEventListener("click", function(){ padStep(-1); });
  [].slice.call(document.querySelectorAll("#tracePadPan .padpan")).forEach(function(bt){
    bt.addEventListener("click", function(e){
      e.preventDefault(); e.stopPropagation();
      const f = String(bt.dataset.pan).split(",");
      padPan(+f[0], +f[1]);
    });
  });
  document.getElementById("tracePadNext").addEventListener("click", function(){ padStep(1); });
  /* the slim section column beside the arrows, and the full-screen button (2026-11-13) */
  [].slice.call(document.querySelectorAll("#tracePadPan .padzbtn")).forEach(function(bt){
    bt.addEventListener("click", function(e){ e.preventDefault(); e.stopPropagation(); if (PAD) padStep(+bt.dataset.z); });
  });
  (function(){
    var big = document.getElementById("tracePadStep"), mini = document.getElementById("tracePadStepMini");
    if (!big || !mini) return;
    mini.value = big.value;
    var fromMini = function(){ var v = parseInt(mini.value, 10); if (v >= 1){ big.value = String(v); } };
    mini.addEventListener("input", fromMini); mini.addEventListener("change", function(){ fromMini(); mini.value = big.value; });
    big.addEventListener("input", function(){ mini.value = big.value; }); big.addEventListener("change", function(){ mini.value = big.value; });
    /* keys typed in the little box are numbers, not pad shortcuts */
    mini.addEventListener("keydown", function(e){ e.stopPropagation(); if (e.key === "Enter") mini.blur(); });
  })();
  var fsBtn = document.getElementById("tracePadFs");
  if (fsBtn) fsBtn.addEventListener("click", function(e){ e.preventDefault(); e.stopPropagation(); padFull(!PAD_FULL); });
  document.getElementById("tracePadMip").addEventListener("change", function(){
    padDraw();
  });
  document.getElementById("tracePadUndo").addEventListener("click", function(){
    /* A contour being clicked point by point: its last point. Otherwise: the last change. */
    if (PAD.pending.length){ UJ.tracepad.undo(PAD); padPaint(); padRings(); padSay("Last point taken back."); return; }
    if (padHistUndo()){ padPaint(); padRings(); padSay("Undone: back to before the last change."); return; }
    padSay("Nothing left to undo.", true);
  });
  const redoBtn = document.getElementById("tracePadRedo");
  if (redoBtn) redoBtn.addEventListener("click", function(){
    if (padHistRedo()){ padPaint(); padRings(); padSay("Redone."); }
    else padSay("Nothing to redo.", true);
  });
  document.getElementById("tracePadClose").addEventListener("click", function(){
    if (PAD_FULL) try { padFull(false); } catch (_e){}
    document.getElementById("tracePadWrap").style.display = "none";
    draftSave(false); draftRender();      // closing the pad is not losing the work
    /* The panel goes with the pad, and its context is handed back rather than left for the browser
       to reclaim when it runs out. */
    pad3DRelease(); PAD3D_ON = false;
    const h3 = document.getElementById("tracePad3DHost"); if (h3) h3.innerHTML = "";
  });
  /* REMEMBERED, because somebody with a pen display has a pen display every day. Per browser, like
     the theme; it is a preference about the hand doing the drawing, not about the tracing. */
  try { padTipsWire(); } catch (_e){}
  /* NOT REMEMBERED, unlike the pen. The pen is a fact about the hand doing the drawing and is the
     same every day; this is a trade against one volume\'s download, and starting a session by
     silently fetching 1.7 MB because of something ticked last week is not a kindness. */
  const fine = document.getElementById("tracePadFine");
  if (fine) fine.addEventListener("change", function(){ padFineSet(fine.checked); });
  const pen = document.getElementById("tracePadPen");
  if (pen){
    try { pen.checked = tracingStore().getItem(TRACING_PEN_KEY) === "1"; } catch (_e){}
    pen.addEventListener("change", function(){
      try { tracingStore().setItem(TRACING_PEN_KEY, pen.checked ? "1" : "0"); } catch (_e){}
      padSay(pen.checked
        ? "Freehand on — press and draw all the way round the structure, then lift. Shift+drag "
          + "pans while this is on."
        : "Freehand off — back to a click per vertex, and the first one closes the contour.");
    });
  }
  const ni = document.getElementById("tracePadNewInst");
  if (ni) ni.addEventListener("click", function(){
    if (!PAD) return;
    tracingStoreKindOf(PAD.inst);          // what is in the boxes belongs to the one being left
    const n = UJ.tracepad.newInstance(PAD);
    const col = document.getElementById("tracingColor");
    if (col) col.value = padInstColour(n);
    padPaint(); padRings();
    padSay("Number " + (n + 1) + " started, in its own colour. Same type, same cell — it is "
      + "added as its own structure, with its own number and its own volume.");
  });
  const pd = document.getElementById("tracePadDraft");
  if (pd) pd.addEventListener("click", function(){ draftSave(true); });
  const p3 = document.getElementById("tracePad3D");
  if (p3) p3.addEventListener("click", function(){
    PAD3D_ON = !PAD3D_ON;
    p3.textContent = PAD3D_ON ? "Hide the 3D view" : "Show it in 3D";
    if (PAD3D_ON){ PAD3D_AT = 0; pad3DDraw(); }
    else { pad3DRelease(); const h = pad3DHost(); if (h) h.innerHTML = ""; }
  });
  const pg = document.getElementById("tracePadGhosts");
  if (pg) pg.addEventListener("change", function(){ PAD3D_AT = 0; pad3DDraw(); });
  const pem = document.getElementById("tracePadEm");
  if (pem) pem.addEventListener("change", function(){ PAD3D_AT = 0; pad3DDraw(); });
  /* A full redraw rather than a paint on top: the overlay has to be under the captured base (see
     padSegOverlay), and turning it OFF has to get the clean section back, which only a redraw can
     do. The EM chunks are cached, so this is a repaint, not a refetch. */
  /* CORRECT MODE TAKES THE CLICK. Listened for on the pad's parent in the CAPTURE phase, so it is
     heard before the pad's own handlers and can stop them: a click that opens the form must not
     also drop a vertex. Only the left button, and only while the tick is on. */
  const fixHost = cv.parentElement || cv;
  /* ALT HANDS THE CLICK BACK TO THE PAD (2026-11-01, Søren: "holding the alt button while
     click-dragging should disable the AI while you do it so you can quickly edit an ai outline").
     The whole gesture goes through once it starts with alt held -- its pointerup and click too,
     even if alt is let go first -- or the pad would be left holding a drag that never ended. */
  var padAiPass = false;
  fixHost.addEventListener("pointerdown", function(e){ if (e.target === cv) padHistNote(); }, true);
  cv.addEventListener("contextmenu", function(){ padHistNote(); }, true);
  ["pointerdown", "pointerup", "click", "dblclick"].forEach(function(ev){
    fixHost.addEventListener(ev, function(e){
      if (e.target !== cv || e.button !== 0) return;
      if (ev === "pointerdown") padAiPass = !!(e.altKey || (PAD_MAC ? e.metaKey : e.ctrlKey));
      if (padAiPass || e.altKey){ if (ev === "click" || ev === "dblclick") padAiPass = false; return; }
      /* A CONFIRMED CILIUM BASE WAITS FOR ITS TIP (2026-11-25). Only a plain click is the tip. Søren
         moved the field with shift+drag while it waited and that drag was filed as the tip -- so a
         press with shift, ctrl or cmd is left to the pad (moving the field, erasing), and a press
         that moves more than 5 px before it lifts is a drag, not a tip. */
      /* ...and the same plain click places a cilium's base, tip or pin while one is being traced. */
      if ((PAD_CENT_TIP || padCilWantsClick()) && !e.shiftKey && !e.ctrlKey && !e.metaKey){
        e.stopImmediatePropagation(); e.preventDefault();
        if (ev === "pointerdown") PAD_CLICK_DOWN = [e.offsetX, e.offsetY];
        if (ev === "pointerup"){
          var d0 = PAD_CLICK_DOWN; PAD_CLICK_DOWN = null;
          if (d0 && Math.abs(e.offsetX - d0[0]) <= 5 && Math.abs(e.offsetY - d0[1]) <= 5){ if (PAD_CENT_TIP) padCentTipAt(e); else padCilClick(e); }
        }
        return;
      }
      if (PAD_TOOL === "delpt" || PAD_TOOL === "delring"){
        e.stopImmediatePropagation(); e.preventDefault();
        if (ev === "pointerup") padCpContext(e, PAD_TOOL === "delring");
        return;
      }
      var fix = padAiFixMode(), out = !fix && padAiOutMode();
      if (!fix && !out) return;
      e.stopImmediatePropagation(); e.preventDefault();
      /* A DRAG WITH THE AI TOOL DRAWS FREEHAND (2026-11-01, Søren: "If you click and drag with AI
         tool, it should be freehand tool"). The stroke starts on press; on lifting, a stroke that
         went further than a few pixels is added like ✍'s, and a click is still a click. */
      if (out && ev === "pointerdown"){
        padAiDrag = [e.offsetX, e.offsetY]; padAiDragFar = false;
        const t0 = PAD_VIEW.toolAt(e.offsetX, e.offsetY);
        UJ.tracepad.startStroke(PAD, t0[0], t0[1]);
        try { cv.setPointerCapture(e.pointerId); } catch (_e){}
        return;
      }
      if (out && ev === "pointerup" && padAiDrag){
        const far = padAiDragFar;      // anywhere along the way: a stroke round an organelle ends where it began
        padAiDrag = null; padAiDragFar = false;
        if (far && PAD.stroke){
          const what = UJ.tracepad.endStroke(PAD, padTol(1.2));
          if (what === "ring"){
            const how = padStrokeBool();
            padPaint(); padRings();
            padSay(how === "hole" ? "A hole: drawn wholly inside the contour, so it is cut out of it. Click (without dragging) for an AI outline again."
            : how === "add" ? "Drawn and added to the contour. Click (without dragging) for an AI outline again."
              : "Contour drawn freehand. Click (without dragging) for an AI outline again.");
          } else padPaint();
          return;
        }
        PAD.stroke = null; padPaint();
      }
      if (ev === "pointerup"){ if (fix) padAiFixOpen(e); else padAiOutlineAt(e); }
    }, true);
  });
  var padAiDrag = null, padAiDragFar = false;
  cv.addEventListener("pointermove", function(e){
    if (padAiDrag && (Math.abs(e.offsetX - padAiDrag[0]) > 5 || Math.abs(e.offsetY - padAiDrag[1]) > 5)) padAiDragFar = true;
  }, true);
  const pad_dk = document.getElementById("tracePadAiDark");
  if (pad_dk) pad_dk.addEventListener("change", function(){
    UJ.organelleml.setDark(pad_dk.checked);
    if (pad_dk.checked){
      const ai = document.getElementById("tracePadAi");
      if (ai && !ai.checked){ ai.checked = true; ai.dispatchEvent(new Event("change")); return; }
    }
    padPaint(); padAiRun();
  });
  /* THE TICKS LIVE IN THE ☰ MENU NOW (2026-11-12). Søren, on the rows of ticks above the pad:
     *"this looks super messy now. The ticks can be removed, because they are in the tracing pad menu
     now."* The inputs stay -- every tool reads its state from them, and the menu flips them -- but
     their labels are hidden for good (!important, because the availability code above sets
     style.display on them). "Use the sections above and below" got its own menu button (≡). */
  (function(){
    if (!document.getElementById("padTickHide")){
      const st = document.createElement("style"); st.id = "padTickHide";
      st.textContent = ".padtick-hidden{display:none!important}";
      document.head.appendChild(st);
    }
    ["tracePadPen", "tracePadSeg", "tracePadAi", "tracePadAiDark", "tracePadAi3d", "tracePadAiFix", "tracePadAiOut"].forEach(function(id){
      const el = document.getElementById(id), l = el && el.closest && el.closest("label");
      if (l) l.classList.add("padtick-hidden");
    });
    ["tracePadAiFollowBack", "tracePadAiFollowOn"].forEach(function(id){
      const el = document.getElementById(id); if (el) el.classList.add("padtick-hidden");
    });
  })();
  const pad_3d = document.getElementById("tracePadAi3d");
  if (pad_3d) pad_3d.addEventListener("change", function(){
    if (UJ.organelleml.setThreeD) UJ.organelleml.setThreeD(pad_3d.checked);
    padPaint(); padAiRun();
  });
  const pao = document.getElementById("tracePadAiOut");
  if (pao) pao.addEventListener("change", function(){
    if (pao.checked){
      const fx = document.getElementById("tracePadAiFix");
      if (fx && fx.checked){ fx.checked = false; padAiFixClose(); }
      padAiOutSay("Click a lysosome or a mitochondrion near its middle. Clicks do not draw by hand until you turn this off.");
    } else padAiOutSay("");
  });
  /* THE PANEL. */
  const cpBtn = document.getElementById("tracePadCpBtn"), cpBox = document.getElementById("tracePadCp");
  if (cpBtn && cpBox){
    let open = false;
    try { open = localStorage.getItem("ujump_pad_panel_v1") === "1"; cpBox.dataset.caps = localStorage.getItem("ujump_pad_panel_caps_v1") || "0"; } catch (_e){}
    const show = function(v){ cpBox.style.display = v ? "grid" : "none"; cpBtn.style.background = v ? "var(--accent, #2f81f7)" : "rgba(0,0,0,.55)";
                              try { localStorage.setItem("ujump_pad_panel_v1", v ? "1" : "0"); } catch (_e){} padCpPlace(); padCpSync(); };
    show(open);
    cpBtn.addEventListener("click", function(){ show(cpBox.style.display === "none"); });
    cpBox.addEventListener("click", function(ev){
      const b = ev.target.closest && ev.target.closest("[data-cp]");
      if (!b) return;
      const k = b.getAttribute("data-cp"), click = function(id){ const el = document.getElementById(id); if (el) el.click(); };
      const flip = function(id){ const el = document.getElementById(id); if (el){ el.checked = !el.checked; el.dispatchEvent(new Event("change")); } };
      if (["undo", "redo", "help", "zoomin", "zoomout", "zup", "zdown"].indexOf(k) < 0) padHistNote();
      if (["hand", "ai", "aiadd", "fix", "delpt", "delring"].indexOf(k) >= 0) padCpSetTool(PAD_TOOL === k && k !== "hand" ? "hand" : k);
      else if (k === "pen"){ if (PAD_TOOL === "pen" && !PAD_SUB) padCpSetTool("hand"); else { padCpSetTool("pen"); padSubSet(false); } }
      else if (k === "undo") click("tracePadUndo");
      else if (k === "redo") click("tracePadRedo");
      else if (k === "clearz") padSubSet(!PAD_SUB);
      else if (k === "followback") padAiFollow(-1);
      else if (k === "followon") padAiFollow(1);
      else if (k === "zup") click("tracePadPrev");
      else if (k === "zdown") click("tracePadNext");
      else if (k === "zoomin") padZoomStep(1);
      else if (k === "zoomout") padZoomStep(-1);
      else if (k === "newinst") click("tracePadNewInst");
      else if (k === "suggest") flip("tracePadAi");
      else if (k === "dark") flip("tracePadAiDark");
      else if (k === "three") flip("tracePadAi3d");
      else if (k === "seg") flip("tracePadSeg");
      else if (k === "help"){ cpBox.dataset.caps = cpBox.dataset.caps === "1" ? "0" : "1";
        try { localStorage.setItem("ujump_pad_panel_caps_v1", cpBox.dataset.caps); } catch (_e){} }
      padCpSync();
    });
    ["tracePadAi", "tracePadAiDark", "tracePadAi3d", "tracePadSeg", "tracePadPen", "tracePadAiOut", "tracePadAiFix"].forEach(function(id){
      const el = document.getElementById(id); if (el) el.addEventListener("change", function(){ setTimeout(padCpSync, 0); });
    });
    window.addEventListener("resize", padCpPlace);
  }
  const pfb = document.getElementById("tracePadAiFollowBack"), pfo = document.getElementById("tracePadAiFollowOn");
  if (pfb) pfb.addEventListener("click", function(){ padAiFollow(-1); });
  if (pfo) pfo.addEventListener("click", function(){ padAiFollow(1); });
  const paf = document.getElementById("tracePadAiFix");
  /* 2026-11-01, Søren: "I tried to add the organelles with the checkmark, but they are not removed
     again when I unclicked it." ✓ switches the suggestions on so there is something to correct, and
     switching ✓ off switches them off again, marks and answers with them -- also when they were on
     already (they come back on by themselves when the page remembers them; 18:01, "the suggestions
     do not go away"). 💡 shows them again without correcting. */
  let fixTurnedAiOn = false;
  if (paf) paf.addEventListener("change", function(){
    padAiFixClose();
    if (paf.checked && pao && pao.checked){ pao.checked = false; padAiOutSay(""); }
    if (!paf.checked){
      fixTurnedAiOn = false;
      const ai0 = document.getElementById("tracePadAi");
      if (ai0 && ai0.checked){ ai0.checked = false; ai0.dispatchEvent(new Event("change")); }
      return;
    }
    if (paf.checked){
      const ai = document.getElementById("tracePadAi");
      fixTurnedAiOn = !!(ai && !ai.checked);
      if (ai && !ai.checked){ ai.checked = true; ai.dispatchEvent(new Event("change")); }
      padAiSay("Correcting: click a mark to say what it is, or click an organelle the model missed. "
        + "Clicks do not draw until you turn this off.");
    } else padAiSay(UJ.organelleml.summary());
  });
  const pcb = document.getElementById("tracePadCent");
  if (pcb){
    pcb.addEventListener("click", function(){ padCentRun(); });
    padCentSync();
    if (window.UJ && UJ.centrosomeml) UJ.centrosomeml.whenAvailable().then(padCentSync);
  }
  const pcm = document.getElementById("tracePadCentModel");
  if (pcm) pcm.addEventListener("change", function(){
    if (PAD_CENT.busy){ UJ.centrosomeml.cancel(); PAD_CENT.busy = false; padCentButton(); }
    UJ.centrosomeml.choose(pcm.value);
    PAD_CENT.list = []; PAD_CENT_TIP = null; padCentList(); padPaint();
    padCentSay("Now using " + pcm.options[pcm.selectedIndex].text + ". Press find centrioles again.");
  });
  const pcil = document.getElementById("tracePadCil");
  if (pcil){
    pcil.style.display = padCilAvailable() ? "" : "none";
    pcil.addEventListener("click", function(){ padCilStart(); });
  }
  const pcbox = document.getElementById("tracePadCilBox");
  if (pcbox) pcbox.addEventListener("click", function(e){
    const b = e.target.closest && e.target.closest("[data-cil]");
    if (b) padCilAction(b.getAttribute("data-cil"));
  });
  const pcl = document.getElementById("tracePadCentList");
  if (pcl) pcl.addEventListener("click", function(e){
    const b = e.target.closest && e.target.closest("[data-cent]");
    if (b) padCentAnswer(Number(b.getAttribute("data-i")), b.getAttribute("data-cent"));
  });
  const pai = document.getElementById("tracePadAi");
  if (pai){
    pai.checked = padAiAvailable() && UJ.organelleml.on();
    padAiTickSync();
    pai.addEventListener("change", function(){
      UJ.organelleml.setOn(pai.checked);
      padAiSay(pai.checked ? "\u2026" : "");
      if (pai.checked) padAiRun(); else padPaint();
    });
  }
  const ps = document.getElementById("tracePadSeg");
  if (ps) ps.addEventListener("change", function(){
    padSegSay(ps.checked ? "Reading the segmentation…" : "");
    padDraw();
  });
  padHelpKeys();
  document.getElementById("tracePadUse").addEventListener("click", function(){
    const rings = UJ.tracepad.toRings(PAD);
    const sections = new Set(rings.map(function(r){ return r.z; }));
    if (sections.size < 2){
      padSay("Outline the cell on at least two sections \u2014 a flat outline has no surface to "
        + "close. Step with , and . and go round again.", true);
      return;
    }
    /* THE ID SURVIVES THE PAD. Editing a tracing opened from the dataset and pressing this must
       produce the NEXT VERSION of it, not a rival; PAD_EDIT_ID is set by tracingOpenShared() and
       cleared by padOpen(), so a pad opened fresh carries nothing. */
    var aiSaid = padAiApplyKinds();
    /* and the structures nobody named yet, asked about now; the type follows when the answer comes */
    padAiNameMissing().then(function(n){
      if (!n) return;
      var said = padAiApplyKinds();
      try { tracingEachRender(true); } catch (_e){}
      if (said) tracingSay(rings.length + " contour" + (rings.length === 1 ? "" : "s") + " from the pad on "
        + sections.size + " sections. Name it below and keep it." + said);
    }).catch(function(){});
    TRACING_PENDING = { rings: rings, id: PAD_EDIT_ID || undefined };
    document.getElementById("tracingFound").style.display = "";
    tracingEachRender(true);
    tracingVolShow();
    tracingSay(rings.length + " contour" + (rings.length === 1 ? "" : "s") + " from the pad on "
      + sections.size + " sections. Name it below and keep it." + aiSaid);
    document.getElementById("tracingName").focus();
  });

  /* A DRAG PANS, A CLICK DROPS A VERTEX. One pointer, no modes: anything that moved more than a
     few pixels between down and up was a pan, and a pan must not leave a vertex behind. */
  var down = null, moved = false, dragging = null;
  cv.addEventListener("pointerdown", function(e){
    if (!PAD_VIEW) return;
    /* THE WHOLE CONTOUR, ON A MODIFIER, AND NOT THE SAME ONE ON EVERY MACHINE.  2026-09-17
       Søren: "ctrl+ right click should remove all the connected points in a polyline." On Windows
       that is exactly ctrl+right-click. ON A MAC IT CANNOT BE: ctrl+click IS the secondary click
       there, so every ordinary right-click a Mac user makes arrives with ctrlKey set, and binding
       this to ctrl would delete a contour every time somebody tried to delete a single point. So
       the modifier is Cmd on a Mac and Ctrl everywhere else, and it works with EITHER button --
       Cmd+click makes no context menu, so the left button has to carry it there. */
    /* BEFORE padErase, which on a PC is ctrl alone and would otherwise delete the contour this
       gesture is asking for a copy of. Left button only, like everything else that draws. */
    if (e.shiftKey && padErase(e) && e.button === 0){
      down = null; dragging = null; padCopyContourAt(e); return;
    }
    /* CTRL+DRAG CUTS, CTRL+CLICK REMOVES (2026-11-01, Søren: "ctrl + click and drag does no longer
       delete parts of the tracing"). With the left button the gesture is decided on lifting: moved,
       it was a cut drawn freehand -- the keyboard's ⌫; not moved, the whole contour goes, as before. */
    if (padErase(e) && e.button === 0){
      dragging = null; down = [e.offsetX, e.offsetY]; moved = false; PAD_CTRLCUT = true;
      const tc = PAD_VIEW.toolAt(e.offsetX, e.offsetY);
      UJ.tracepad.startStroke(PAD, tc[0], tc[1]);
      try { cv.setPointerCapture(e.pointerId); } catch (_e){}
      return;
    }
    if (padErase(e)){ down = null; dragging = null; padEraseAt(e); return; }
    /* LEFT BUTTON ONLY. A right-click fires pointerdown/pointerup like any other, so without this
       every right-click -- the gesture that deletes a point or adds one to a line -- ALSO dropped a
       new vertex where it was clicked. Caught by tracingpanelcheck.js driving real pointer events
       rather than calling the handlers, which is the whole reason it drives them. */
    if (e.button !== 0){ down = null; dragging = null; return; }
    down = [e.offsetX, e.offsetY]; moved = false;
    /* A DRAG THAT STARTS ON A POINT MOVES THE POINT.  2026-09-17
       Søren: "after the segmentation is done, it should be possible to move the polyline points
       individually." Everywhere else on the canvas a drag still pans, and shift+drag always does,
       so nothing is taken away -- but a visible handle that a drag slides past would be a strange
       thing to draw. */
    /* NOT WITH ALT (2026-09-22): alt carries on a contour, and the end of a lifted stroke is a
       vertex -- grabbing it would drag the end instead of drawing from it. */
    if (!e.shiftKey && !e.altKey && !drawFreehand()){
      const t = PAD_VIEW.toolAt(e.offsetX, e.offsetY);
      dragging = padOnlyMine(function(){ return UJ.tracepad.hitVertex(PAD, t[0], t[1], PAD_VIEW.pxPerToolVoxel); });
    } else dragging = null;
    /* ── A PEN DRAWS.  2026-09-17 ──────────────────────────────────────────────────────────────
       Søren: *"Could we have an option to click and draw the mouse around a structure to mimic
       using a pen to draw, so that you can use a e.g. Kamvas 13 pad or a Apple pen to draw the
       polylines?"*

       A stroke starts here and ends on lifting; core/tracepad.js thins it into an ordinary contour,
       so everything downstream -- editing it, the volume, the preview, the export -- cannot tell it
       from a clicked one.

       THE PRECEDENCE MATTERS. Grabbing a vertex still wins, so a drawn contour can be corrected
       point by point exactly like a clicked one; shift still pans, so the field can be moved
       mid-cell; and the whole-contour remove still wins over both. Only the leftover case -- a
       plain press on empty canvas -- becomes a stroke.

       A PEN TURNS IT ON BY ITSELF, once, and says so. pointerType is the browser telling us a
       stylus is on the glass, and somebody who has just put a pen to a Kamvas is not asking to
       place one vertex. Announced rather than silent, and it is an ordinary tick box afterwards. */
    if (!drawFreehand() && e.pointerType === "pen"){
      const box = document.getElementById("tracePadPen");
      if (box){ box.checked = true;
        try { tracingStore().setItem(TRACING_PEN_KEY, "1"); } catch (_e){}
        padSay("Pen detected — freehand drawing is on. Draw all the way round the structure "
          + "and lift. Untick “draw freehand” to go back to clicking each vertex."); }
    }
    PAD_EXTEND = false;
    if ((drawFreehand() || e.altKey) && !dragging && !e.shiftKey){
      PAD_EXTEND = !!e.altKey;
      const t0 = PAD_VIEW.toolAt(e.offsetX, e.offsetY);
      UJ.tracepad.startStroke(PAD, t0[0], t0[1]);
      padPaint();
    }
    /* Guarded, the way core/mesh3d.js has always guarded its own: capture throws when the pointer
       id is not active -- a synthetic event, a pointer the browser has already released -- and an
       exception thrown HERE would abandon the rest of pointerdown, mid-gesture, for a call whose
       only job is to keep events coming to this canvas. */
    try { cv.setPointerCapture(e.pointerId); } catch (_e){}
  });
  cv.addEventListener("pointermove", function(e){
    PAD_HOVER = PAD_VIEW ? PAD_VIEW.toolAt(e.offsetX, e.offsetY) : null;
    if (down && (Math.abs(e.offsetX - down[0]) > 3 || Math.abs(e.offsetY - down[1]) > 3)) moved = true;
    if (PAD.stroke && PAD_HOVER){
      /* Sampled no finer than two pixels, whatever the zoom: the tolerances are in tool voxels and
         the hand is in pixels, so both are converted through the view rather than guessed. */
      UJ.tracepad.strokePoint(PAD, PAD_HOVER[0], PAD_HOVER[1], padTol(2));
      padPaint();
      return;
    }
    if (dragging && PAD_HOVER){
      UJ.tracepad.moveVertex(PAD, dragging, PAD_HOVER[0], PAD_HOVER[1]);
      padPaint();
      return;
    }
    /* The pointer says what a click is about to do, before it does it. */
    if (!down && PAD_VIEW && PAD_HOVER){
      const k = PAD_VIEW.pxPerToolVoxel;
      const onV = UJ.tracepad.hitVertex(PAD, PAD_HOVER[0], PAD_HOVER[1], k);
      const onE = onV ? null : UJ.tracepad.hitEdge(PAD, PAD_HOVER[0], PAD_HOVER[1], k);
      cv.style.cursor = onV ? "grab" : (onE ? "copy" : "crosshair");
      padPaint();
    }
  });
  cv.addEventListener("pointerup", function(e){
    if (e.button !== 0){ down = null; dragging = null; return; }   // see pointerdown
    if (!PAD_VIEW || !down) return;
    const wasPan = moved;
    const from = down; down = null;
    if (PAD.stroke && PAD_CTRLCUT){
      PAD_CTRLCUT = false;
      if (!wasPan){ PAD.stroke = null; padPaint(); padEraseAt(e); return; }
      const cutWhat = UJ.tracepad.endStroke(PAD, padTol(1.2));
      PAD_HOVER = null;
      if (cutWhat === "ring"){
        const keepSub = PAD_SUB; PAD_SUB = true;
        const how = padStrokeBool();
        PAD_SUB = keepSub;
        padPaint(); padRings();
        padSay(how === "sub" ? "Cut away from the contour. Undo takes it back."
          : how === "subhole" ? "Nothing cut: a cut has to reach the edge of the contour \u2014 a hole inside one cannot be kept."
          : how === "hole" ? "A hole: drawn wholly inside the contour, so it is cut out of it (a contour inside another is a hole). Undo takes it back."
          : how === "subnone" ? "Nothing cut: the stroke did not overlap a contour on this section."
          : how === "subother" ? "Nothing cut: the stroke only crossed another structure \u2014 only the selected one (#" + ((PAD.inst || 0) + 1) + ") is changed. Pick the other under Drawing to cut it."
          : "Cutting needs core/organelleseg.js, which has not loaded \u2014 reload the page.", how !== "sub" && how !== "hole");
      } else padPaint();
      return;
    }
    PAD_CTRLCUT = false;
    if (PAD.stroke){
      /* Within about a pixel of where it was drawn. A distance rather than a vertex count, because
         "within a pixel of the line I drew" is a promise about the picture the tracer is looking
         at -- see core/tracepad.js's simplify(). */
      /* ALT: CARRY ON THE CONTOUR IT STARTED ON (2026-09-22). Snapping within 15 px of it. */
      const extend = (PAD_EXTEND || e.altKey) && UJ.tracepad.extendStroke;
      PAD_EXTEND = false;
      const what = extend ? UJ.tracepad.extendStroke(PAD, padTol(1.2), padTol(15))
                          : UJ.tracepad.endStroke(PAD, padTol(1.2));
      PAD_HOVER = null;
      if (what === "extended" || what === "replaced"){
        padPaint(); padRings();
        padSay(what === "extended"
          ? "Contour continued from where the pen left it, and closed again. Alt+draw again to go on; Undo takes this part back."
          : "Contour mended — the stretch between where the stroke began and ended is replaced by it. Undo takes it back.");
        return;
      }
      if (extend && what === "ring"){
        const n0 = PAD.rings[PAD.rings.length - 1].points.length;
        padPaint(); padRings();
        padSay("A new contour, " + n0 + " points — alt+draw continues a contour only when it starts "
          + "on one of this structure’s, on this section.");
        return;
      }
      if (what === "ring"){
        const n = PAD.rings[PAD.rings.length - 1].points.length;
        const how = padStrokeBool();
        if (how){
          padPaint(); padRings();
          padSay(how === "add" ? "Added to the contour \u2014 the stroke and the contour it overlaps are one now. Undo takes it back."
            : how === "sub" ? "Cut away from the contour. Undo takes it back; tap \u232b to go back to adding."
            : how === "subnone" ? "Nothing cut: the stroke did not overlap a contour on this section."
          : how === "subother" ? "Nothing cut: the stroke only crossed another structure \u2014 only the selected one (#" + ((PAD.inst || 0) + 1) + ") is changed. Pick the other under Drawing to cut it."
            : how === "subhole" ? "Nothing cut: a cut has to reach the edge of the contour \u2014 a hole inside one cannot be kept."
          : how === "hole" ? "A hole: drawn wholly inside the contour, so it is cut out of it (a contour inside another is a hole). Undo takes it back."
            : "Cutting needs core/organelleseg.js, which has not loaded \u2014 reload the page.", how === "subnone" || how === "subhole" || how === "subother" || how === "nobool");
          return;
        }
        padPaint(); padRings();
        padSay("Contour drawn — " + n + " points kept from the stroke. Drag any of them to "
          + "correct it, or step a section with , or . and draw the next one.");
        return;
      }
      /* Too short to be a stroke: it was a click, so treat it as one rather than losing it. */
      padPaint();
    }
    if (dragging){
      const wasDrag = moved;
      dragging = null;
      if (wasDrag){ padPaint(); pad3DSoon(); draftSoon(); padHistNote();
        /* Named for the machine reading it: "right-click" is not a gesture a Mac trackpad has. */
        padSay("Point moved. " + PAD_RIGHT.charAt(0).toUpperCase() + PAD_RIGHT.slice(1)
        + " a point to delete it, or a line to put a new point in the middle of it."); return; }
      /* Pressed and released on a vertex without moving: not a drag, and not a new vertex either --
         a click there means the first vertex when one is being drawn, and nothing otherwise. */
      if (!PAD.pending.length) return;
    }
    /* SHIFT MOVES THE FIELD.  2026-09-17
       Søren: "it should be possible to move the field around using shift+click." Held down, shift
       means "go there" rather than "put a vertex there": a click recentres on the point, a drag
       pans by it. Explicit, so it works mid-contour -- the vertices are in dataset voxels and do
       not move when the view does, which is the whole reason they are stored that way. */
    if (e.shiftKey){
      if (wasPan){
        const a0 = PAD_VIEW.toolAt(from[0], from[1]), b0 = PAD_VIEW.toolAt(e.offsetX, e.offsetY);
        PAD_CENTRE = [PAD_CENTRE[0] - (b0[0] - a0[0]), PAD_CENTRE[1] - (b0[1] - a0[1]), PAD.z];
      } else {
        const t0 = PAD_VIEW.toolAt(e.offsetX, e.offsetY);
        PAD_CENTRE = [t0[0], t0[1], PAD.z];
      }
      padDraw();
      padSay("Moved to " + PAD_CENTRE[0] + ", " + PAD_CENTRE[1] + ". "
        + (PAD.pending.length ? PAD.pending.length + " vertices still on this contour." : ""));
      return;
    }
    if (wasPan){
      const a = PAD_VIEW.toolAt(from[0], from[1]), b = PAD_VIEW.toolAt(e.offsetX, e.offsetY);
      PAD_CENTRE = [PAD_CENTRE[0] - (b[0] - a[0]), PAD_CENTRE[1] - (b[1] - a[1]), PAD.z];
      padDraw();
      return;
    }
    const t = PAD_VIEW.toolAt(e.offsetX, e.offsetY);
    const r = UJ.tracepad.addVertex(PAD, t[0], t[1], PAD_VIEW.pxPerToolVoxel);
    padPaint();
    if (r.closed) padRings();
    padSay(r.closed
      ? UJ.tracepad.count(PAD).rings + " contour(s) \u2014 step a section with , or . and go round again"
      : (PAD.pending.length === 1
          ? "First vertex marked. Click round the cell, then click that ring again to close."
          : PAD.pending.length + " vertices \u2014 click the ring to close"));
  });
  cv.addEventListener("dblclick", function(e){
    if (UJ.tracepad.closeRing(PAD)){ padPaint(); padRings(); padSay("Contour closed."); return; }
    padInsertAt(e);
  });
  /* RIGHT-CLICK: delete the point under the pointer, or put one in the middle of the line under it.
     Søren: "correct if a line in the polyline is placed wrongly" -- which is usually a corner
     wanting one more point, not a point in the wrong place, so the segment is a target too. */
  cv.addEventListener("contextmenu", function(e){
    if (!PAD_VIEW) return;
    e.preventDefault();
    /* Ctrl+right-click on Windows and Linux lands here rather than in pointerdown, which ignores
       every button but the left one. Cmd+right-click on a Mac lands here too. */
    if (padErase(e)){ padEraseAt(e); return; }
    const t = PAD_VIEW.toolAt(e.offsetX, e.offsetY);
    const k = PAD_VIEW.pxPerToolVoxel;
    const v = padOnlyMine(function(){ return UJ.tracepad.hitVertex(PAD, t[0], t[1], k); });
    if (!v && padOtherAt(t) != null){
      padSay("That point belongs to #" + (padOtherAt(t) + 1) + " \u2014 only the selected structure (#" + ((PAD.inst || 0) + 1) + ") is edited. Pick it under Drawing first.", true);
      return;
    }
    if (v){
      const what = UJ.tracepad.deleteVertex(PAD, v);
      padPaint(); padRings();
      padSay(what === "ring"
        ? "That took the contour under three points, so the contour went with it."
        : "Point deleted.");
      return;
    }
    padInsertAt(e);
  });
  /* The gesture list is written once for both platforms and named at runtime, so nobody reads an
     instruction for a key their keyboard does not have -- and so the page SAYS which machine it
     thinks it is on, which is the cheap way to find out it guessed wrong. */
  function padHelpKeys(){
    [].slice.call(document.querySelectorAll("#tracePadHelp .padmod"))
      .forEach(function(el){ el.textContent = PAD_MOD; });
    [].slice.call(document.querySelectorAll("#tracePadHelp .padright"))
      .forEach(function(el){ el.textContent = PAD_RIGHT; });
    const mac = document.getElementById("padHelpMac");
    if (mac) mac.textContent = PAD_MAC
      ? "Read as a Mac: \u201cright-click\u201d above means ctrl+click or a two-finger click, and "
        + "the whole-contour remove is \u2318 Cmd \u2014 not ctrl, because ctrl+click is already "
        + "your right-click."
      : "Read as a PC. On a Mac the whole-contour remove is \u2318 Cmd instead of Ctrl, because "
        + "ctrl+click is already the right-click there.";
  }

  /* Which modifier means "take the whole thing", by platform. Read from the event rather than
     stored, so a page opened on one machine and a keyboard swapped under it still agrees. */
  function padErase(e){ return PAD_MAC ? e.metaKey : e.ctrlKey; }
  function drawFreehand(){
    const box = document.getElementById("tracePadPen");
    return !!(box && box.checked);
  }
  /* Pixels to tool voxels, through the view. Every tolerance in the pen path is a distance ON
     SCREEN -- that is what the hand controls -- and the contour is stored in dataset voxels, so
     zooming in has to make the thinning finer in voxels to stay the same in pixels. */
  function padTol(px){
    const k = (PAD_VIEW && PAD_VIEW.pxPerToolVoxel) || 1;
    return px / (k || 1);
  }
  function padEraseAt(e){
    if (!PAD_VIEW || !PAD) return;
    const t = PAD_VIEW.toolAt(e.offsetX, e.offsetY);
    const k = PAD_VIEW.pxPerToolVoxel;
    /* A point of it or a line of it: either is a way of pointing at the contour you mean, and
       asking somebody to hit a vertex exactly when the whole thing is about to go is pedantry. */
    let hit = padOnlyMine(function(){ return UJ.tracepad.hitVertex(PAD, t[0], t[1], k)
             || UJ.tracepad.hitEdge(PAD, t[0], t[1], k); });
    /* or inside it: the smallest contour on this section around the tap (2026-11-01) */
    if (!hit){
      let best = -1, bestA = Infinity;
      PAD.rings.forEach(function(r, i){
        if (r.z !== PAD.z || (r.inst || 0) !== (PAD.inst || 0) || !padPtIn(t, r.points)) return;
        let a2 = 0; for (let q = 0, j = r.points.length - 1; q < r.points.length; j = q++) a2 += (r.points[j][0] + r.points[q][0]) * (r.points[j][1] - r.points[q][1]);
        if (Math.abs(a2) < bestA){ bestA = Math.abs(a2); best = i; }
      });
      if (best >= 0) hit = { ring: best };
    }
    if (!hit){
      const oth = padOtherAt(t) != null ? padOtherAt(t)
        : (PAD.rings.filter(function(r){ return r.z === PAD.z && (r.inst || 0) !== (PAD.inst || 0) && padPtIn(t, r.points); })[0] || {}).inst;
      if (oth != null){
        padSay("That contour belongs to #" + ((oth || 0) + 1) + " \u2014 only the selected structure (#" + ((PAD.inst || 0) + 1) + ") is edited. Pick it under Drawing first.", true);
        return;
      }
      padSay(PAD_MOD + "+click a point or a line of the contour you want to remove \u2014 there is "
        + "nothing under the pointer.", true);
      return;
    }
    const pending = hit.ring < 0;
    UJ.tracepad.deleteRing(PAD, hit.ring);
    padPaint(); padRings();
    padSay(pending
      ? "The contour you were drawing is gone. Undo cannot bring it back \u2014 start it again."
      : "Contour removed, all of it. " + UJ.tracepad.count(PAD).rings + " left.");
  }
  function padPtIn(p, poly){
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++){
      const a = poly[i], b = poly[j];
      if (((a[1] > p[1]) !== (b[1] > p[1])) && (p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0])) c = !c;
    }
    return c;
  }
  function padInsertAt(e){
    if (!PAD_VIEW) return;
    const t = PAD_VIEW.toolAt(e.offsetX, e.offsetY);
    const edge = padOnlyMine(function(){ return UJ.tracepad.hitEdge(PAD, t[0], t[1], PAD_VIEW.pxPerToolVoxel); });
    if (!edge){ padSay("Nothing there to correct \u2014 " + PAD_RIGHT + " a point to delete it, or "
      + "a line to put a new point in it. " + PAD_MOD + "+click removes a whole contour.",
      true); return; }
    UJ.tracepad.insertVertex(PAD, edge, t[0], t[1]);
    padPaint(); padRings();
    padSay("Point added to that line \u2014 drag it where it belongs.");
  }
  /* , and . step a section, the same keys Neuroglancer uses, but only while the pad is on screen
     and nothing is being typed into. */
  document.addEventListener("keydown", function(e){
    const wrap = document.getElementById("tracePadWrap");
    if (!wrap || wrap.style.display === "none") return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || "")) return;
    /* CTRL+Z UNDO; CTRL+ALT+Z REDO (Søren's choice), and Ctrl+Y / Ctrl+Shift+Z as other programs
       have it. Cmd on a Mac. By the key's position (e.code), so alt/option changing the character
       does not matter. 2026-11-01. */
    if (e.ctrlKey || e.metaKey){
      const z = e.code === "KeyZ" || (e.key || "").toLowerCase() === "z", y = e.code === "KeyY" || (e.key || "").toLowerCase() === "y";
      if (z && !e.shiftKey && !e.altKey){ document.getElementById("tracePadUndo").click(); e.preventDefault(); return; }
      if ((z && (e.altKey || e.shiftKey)) || (y && !e.altKey)){ const r = document.getElementById("tracePadRedo"); if (r) r.click(); e.preventDefault(); return; }
      return;                              // ctrl+anything else is the browser's
    }
    /* TOOL KEYS (2026-11-01, Søren: "We also need hotkeys to change between the different modes.
       Something like f1, f2, f3... but they are used in Edge and Chrome browser."). The plain number
       keys, which no browser takes, in the panel's order -- 1 manual, 2 freehand, 3 AI outline,
       4 AI add part, 5 cut, 6 delete contour, 7 correct the AI, 8 suggestions -- and [ ] to follow
       back and on. By key position (e.code), so a Danish or a US keyboard agree; the numpad too. */
    if (!e.altKey && !e.metaKey && !e.ctrlKey){
      const TOOLKEY = { 1: "hand", 2: "pen", 3: "ai", 4: "aiadd", 5: "clearz", 6: "delring", 7: "fix", 8: "suggest" };
      const dm = /^(?:Digit|Numpad)([1-8])$/.exec(e.code || "");
      const ck = dm ? TOOLKEY[dm[1]] : (e.code === "BracketLeft" ? "followback" : e.code === "BracketRight" ? "followon" : "");
      if (ck){
        const b = document.querySelector('#tracePadCp [data-cp="' + ck + '"]');
        if (b && b.style.display !== "none"){
          /* a key picks the tool; pressing the key of the tool already on does not turn it off */
          const on = b.getAttribute("aria-pressed") === "true";
          if (!(on && ["hand", "pen", "ai", "aiadd", "clearz", "delring", "fix"].indexOf(ck) >= 0)) b.click();
          e.preventDefault(); return;
        }
      }
    }
    /* +/- ZOOM (2026-10-06). "=" and "_" are the unshifted keys under + and − on most
       layouts, and the numpad sends its own names; all of them mean the same thing here. */
    if (e.key === "+" || e.key === "=" || e.key === "Add"){ padZoomStep(1); e.preventDefault(); }
    else if (e.key === "-" || e.key === "_" || e.key === "Subtract"){ padZoomStep(-1); e.preventDefault(); }
    else if (e.key === ","){ padStep(-1); e.preventDefault(); }
    else if (e.key === "."){ padStep(1); e.preventDefault(); }
    else if (e.key === "Enter"){ if (UJ.tracepad.closeRing(PAD)){ padPaint(); padSay("Contour closed."); } }
    else if (e.key === "Escape"){ PAD.pending = []; padPaint(); padSay("Contour abandoned."); }
  });
}

function wireTracing(){
  const sel=document.getElementById("tracingType");
  if(!sel)return;
  /* The same cell names the identification tree offers, so a traced astrocyte is the same word as
     a detected one and lands in the same Blender collection. */
  /* Only what the dataset's tree can still give (2026-10-18): core/tree.js's leafHidden() drops the
     retired generic neuron leaves and the dataset's own excludeLeaves, where that file is loaded. */
  const names=(typeof LEAF_NAMES!=="undefined")?Object.keys(LEAF_NAMES).filter(function(k){
    return !(typeof leafHidden==="function"&&leafHidden(k));}).map(function(k){
    return {v:LEAF_NAMES[k],l:LEAF_NAMES[k]};}):[];
  names.sort(function(a,b){return a.l<b.l?-1:1;});
  sel.innerHTML='<option value="traced">(no cell type)</option>'
    +names.map(function(n){return '<option value="'+escHtml(n.v)+'">'+escHtml(n.l)+'</option>';}).join("");
  /* THE SAME LIST THE ORGANELLE CARD USES.  2026-09-17
     Søren: "Instead of free text, we need it to have a dropdown to select an organelle type like
     the list we have for identification of organelles." optionsHtml() is that list, <optgroup> by
     <optgroup>. The two whole-object answers go above it because they are not organelles and are
     the commonest reason to trace anything; "something else" goes last, and is the only door to a
     text box, because a kind that has to be typed is one the ontology is missing. */
  const what=document.getElementById("tracingWhat");
  if(what){
    /* VASCULATURE SITS WITH THE CELL ITSELF, above the organelles: like the whole cell and the
       nucleus it is a whole object you outline because the segmentation has not given you one,
       and unlike every kind below it, it is part of no cell at all (2026-10-08). */
    const vesselOpts=(window.UJ&&UJ.tracing&&UJ.tracing.VESSELS)
      ? ('<optgroup label="Vasculature">'
         + UJ.tracing.VESSELS.map(function(v){
             return '<option value="'+escHtml(v.value)+'">'+escHtml(v.label)+'</option>'; }).join("")
         + '</optgroup>')
      : "";
    what.innerHTML='<optgroup label="The cell itself">'
      +'<option value="__cell">Whole cell \u2014 the cell\u2019s own mesh</option>'
      +'<option value="__nucleus">Nucleus</option></optgroup>'
      +vesselOpts
      +((typeof ORGANELLE_KIND_OPTIONS_HTML!=="undefined")
          ? ORGANELLE_KIND_OPTIONS_HTML : UJ.organelles.optionsHtml())
      +'<optgroup label="Not on the list"><option value="__other">Something else \u2014 type the name</option></optgroup>';
    what.value="__cell";
    what.addEventListener("change",function(){
      document.getElementById("tracingNameRow").style.display=(what.value==="__other")?"":"none";
      if(what.value==="__other")document.getElementById("tracingName").focus();
      /* The vessel box, and the colour that goes with the kind. Picking "Capillary" and getting
         the previous structure's green would make six vessels in one scene unreadable, which is
         the whole reason the colours are declared beside the kinds (2026-10-08). */
      try { tracingVesselSync(); } catch (_ev){}
      /* This box is the SHARED one, and with the list on it is not even on screen -- see
         tracingEachRender(). The strip still has to redraw, because with the list off every chip
         shows this type. */
      padInstances();
    });
  }
  /* The option, and the two directions it creates. Seeding on the way in is what makes turning it
     on safe: every structure starts as what they all were. */
  const each=document.getElementById("tracingEachOwn");
  if(each)each.addEventListener("change",function(){
    if(each.checked)tracingSeedKinds();
    tracingEachRender(true);
    padInstances();padRings();
    padSay(each.checked
      ?"One row per number now — each with its own colour, type and name. They all start as "
       +"what they already were, and they are still added in one press."
      :"Back to one type for all of them.");
  });
  /* ── READ NOTHING BEFORE THE STORE IS READY ──────────────────────────────────  2026-10-05
     This is the line that would destroy the work if the store answered an empty mirror: the list
     is read into memory here and written back from memory later, so reading [] here means writing
     [] over every kept tracing at the next save. The store refuses to be written before it
     hydrates, which stops the damage; waiting here is what stops the wrong answer. */
  function tracingLoadKept(){
    TRACINGS_KEPT=tracingRead();
    tracingRenderList();
    try { draftRender(); } catch (_e){}
  }
  if (window.UJ && UJ.kv && !UJ.kv.hydrated())
    UJ.kv.ready().then(tracingLoadKept, tracingLoadKept);
  else tracingLoadKept();
  document.getElementById("tracingRead").addEventListener("click",function(){
    try{tracingReadLink();}catch(e){tracingSay(String(e&&e.message||e),true);}
  });
  /* WHAT CHANGES THE PICTURE, REDRAWS IT.  2026-09-19. The ghosts tick is the one that costs
     something -- it fetches the cell's mesh -- so it is the one that has to be a tick rather than a
     default. The two id boxes feed those same fetches (pad3DIds), and the colour is the surface's
     own colour, so all four belong here. pad3DSoon() coalesces, which matters for the id boxes:
     they are typed into a digit at a time. */
  ["tracingPasteGhosts","tracingNucId","tracingRootId"].forEach(function(id){
    const el=document.getElementById(id);
    if(el)el.addEventListener("change",function(){pad3DSoon();});
  });
  /* The card's own colour has one more thing to do than the rest: it is the structure's colour
     while there is only one, so it has to reach the swatch in the layer list and the palette the
     preview reads, not just trigger a redraw. */
  const oneCol=document.getElementById("tracingColor");
  if(oneCol)oneCol.addEventListener("input",function(){
    tracingColourSync(true); tracingLayersRender(); pad3DSoon();
  });
  const openBtn=document.getElementById("tracingOpen");
  if(openBtn)openBtn.addEventListener("click",tracingOpen);
  /* The structures as they stand in the naming block -- names, colours and numbers included, since
     tracingCurrentAll() is what the Add button submits. Looking at what you are ABOUT to add is
     worth more than looking at it afterwards. */
  const viewBtn=document.getElementById("tracingViewer");
  if(viewBtn)viewBtn.addEventListener("click",function(){
    let all=[];
    try{all=tracingCurrentAll();}catch(e){all=[];}
    /* tracingCurrentAll() refuses (and says why) when something has no type yet. Looking is not
       submitting, so fall back to the raw contours rather than making a person name a structure
       before they are allowed to see it. */
    if(!all.length&&TRACING_PENDING&&(TRACING_PENDING.rings||[]).length){
      const byInst={},order=[];
      TRACING_PENDING.rings.forEach(function(r){
        const k=r.inst||0;
        if(!byInst[k]){byInst[k]=[];order.push(k);}
        byInst[k].push({z:r.z,points:r.points});
      });
      order.sort(function(a,b){return a-b;});
      all=order.map(function(k){
        return {name:(tracingKindFor(k).name||("Structure "+(k+1))),
                color:padInstColour(k),rings:byInst[k]};
      });
    }
    tracingViewerOpen(all, null, {
      nuc: (document.getElementById("tracingNucId").value || "").trim(),
      root: (document.getElementById("tracingRootId").value || "").trim() });
  });
  /* The same paste-splitter the main coordinate box has, so "240640, 207872, 21360" copied out of
     Neuroglancer's own readout lands in three fields. */
  const tx=document.getElementById("tracingX");
  if(tx)tx.addEventListener("input",function(e){
    const p=String(e.target.value||"").split(/[\s,]+/).filter(function(s){return s!=="";});
    if(p.length>=3){e.target.value=p[0];
      document.getElementById("tracingY").value=p[1];
      document.getElementById("tracingZ").value=p[2];}
  });
  /* Pre-filled from the cell on screen, so pasting "x, y, z" over them meant clearing them
     first. Søren: "when you click the first coordinate it should mark it so pasting is easy." */
  ["tracingX","tracingY","tracingZ","tracingNucId","tracingRootId"].forEach(function(id){
    const el=document.getElementById(id);
    if(el)el.addEventListener("focus",function(){try{el.select();}catch(_e){}});
  });
  /* ── MOVE THE COORDINATE AND THE IDS FOLLOW ───────────────────  2026-10-06
     Søren, asked what the boxes should do when the cell changes: *"Clear them when the cell
     changes."* They used to keep whatever was in them -- "never over something typed", which is
     right for a typo and wrong for a different cell, and is how four structures came to be filed
     under a cell 125 µm from where they were drawn.

     ONLY WHEN THE CELL REALLY CHANGED: the nearest nucleus to the new coordinate has to BE a
     different one. Nudging a coordinate a micrometre within the same cell leaves everything alone,
     and a page with no nucleus table says nothing and changes nothing. */
  (function(){
    const at = document.getElementById("tracingCellAt");
    if (!at) return;
    at.addEventListener("change", function(){
      const v = tracingCellAtVal();
      if (!v) return;
      let c = null;
      try { c = tracingNearestCell(v.split(",").map(Number)); } catch (_e){ return; }
      if (!c || !c.nucleusId) return;
      const nucEl = document.getElementById("tracingNucId");
      const rootEl = document.getElementById("tracingRootId");
      const had = nucEl ? String(nucEl.value || "").trim() : "";
      if (had === String(c.nucleusId)) return;
      if (nucEl) nucEl.value = String(c.nucleusId);
      /* THE ROOT ID IS NOT CARRIED OVER. S\u00f8ren: *"we can't always trust the root ID... many
         different cells share the same root ID."* One belonging to the cell you have left is worse
         than none, and an empty box is read again from the coordinate. */
      if (rootEl) rootEl.value = "";
      try { tracingSuggestType(); } catch (_e){}
      tracingSay(had
        ? "That coordinate is in a different cell \u2014 nucleus " + c.nucleusId + ", "
          + (c.distNm / 1000).toFixed(1) + " \u00b5m away. The nucleus box now says so and the "
          + "fragment box is cleared; read it again if you need it."
        : "Nucleus " + c.nucleusId + " is " + (c.distNm / 1000).toFixed(1)
          + " \u00b5m from that coordinate, and is filled in below.");
    });
  })();
  /* Typing an id in by hand suggests the type too -- the ids are not only ever filled by the
     coordinate read, and somebody who knows the cell should not have to open the pad to get it. */
  ["tracingNucId","tracingRootId"].forEach(function(id){
    const el=document.getElementById(id);
    if(el)el.addEventListener("change",tracingSuggestType);
  });
  /* Everything you fill in is part of the draft: a resumed tracing that had forgotten which cell it
     was of would have to be identified twice. */
  ["tracingWhat","tracingName","tracingType","tracingColor","tracingNucId","tracingRootId","tracingCellAt"]
    .forEach(function(id){
      const el=document.getElementById(id);
      if(el)el.addEventListener("change",function(){ if(PAD)draftSoon(); });
    });
  const nameBox=document.getElementById("tracingName");
  if(nameBox)nameBox.addEventListener("change",function(){
    if(PAD){tracingStoreKindOf(PAD.inst);padInstances();}
  });
  draftRender();
  const typeSel=document.getElementById("tracingType");
  if(typeSel)typeSel.addEventListener("change",function(){TRACING_TYPE_TOUCHED=true;});
  /* The picker is a choice about the structure being drawn, not about the tracing: with several on
     the pad, "the colour" is not a thing there is one of. */
  const colSel=document.getElementById("tracingColor");
  if(colSel)colSel.addEventListener("input",function(){
    if(!PAD)return;
    PAD_INST_COLOUR[String(PAD.inst||0)]=colSel.value;
    padPaint();padRings();
  });
  const tPanel=document.getElementById("tracingPanel");
  if(tPanel)tPanel.addEventListener("toggle",tracingFillPos);
  tracingFillPos();
  document.getElementById("tracingKeep").addEventListener("click",tracingKeep);
  /* THERE IS NO SHARE BUTTON ANY MORE. Søren, 2026-09-17: "I think sharing should not be an option,
     the meshes made should always be a part of the dataset." tracingKeep() does both halves. */
  const browse=document.getElementById("tracingBrowse");
  if(browse)browse.addEventListener("click",function(){tracingBrowse();});
  /* Anything left over from a session that ended signed out goes up as soon as one appears. */
  if(tracingPendingCount())tracingFlushSoon();
}

/* ── THE CARD'S OWN MARKUP ────────────────────────────────  2026-09-20
   Read out of ujump.html and emitted mechanically by src/tracingcard_stage_c_markup.py — not
   retyped. 196 lines of HTML with single quotes, double quotes, entities, inline styles and forty
   title="..." tooltips is the kind of thing a transcription gets 99% right, and the 1% is a
   tooltip that quietly loses a quote and swallows the next attribute.

   A LINE ARRAY, not one long string, so a diff of this file reads line-for-line against the markup
   it came from. Not a template literal: there is no backtick and no ${} in here today, and the
   first one somebody added would be a syntax error in a file they were not editing.

   The WRAPPER is not here. `<div class="card" id="tracingCard">` stays in the host page, because
   where the card sits is the page's decision and what is inside it is this module's. */
function tracingCardHtml(){
  return [
    "<details id=\"tracingPanel\">",
    "<summary style=\"cursor:pointer;font-weight:600\">Trace a cell or organelle &mdash; outline it, and it joins the dataset</summary>",
    "<p class=\"hint\" style=\"margin-top:8px\">" + tracingIntro() + " The button below opens <b>Spelunker</b> with its <b>polyline</b> tool already armed &mdash; no viewer has a button for that tool, so the link arms it. Click each vertex round the cell, click the first one again to close the ring, then step a section with <b>,</b> or <b>.</b> and go round again. Paste the whole address bar back here. (Spelunker rather than the viewer picked at the top of the Jump tab: that choice is for viewing and sharing, and Spelunker is the only one with a polyline.) Three vertices to a section, two sections minimum; tracing every fifth section comes out about half a percent off the real volume, every fortieth about eleven.</p>",
    "<label style=\"margin-top:10px\">Where to open it <span style=\"font-weight:400;text-transform:none;letter-spacing:normal;color:var(--mut);font-size:12px\">&mdash; voxels, the same as the coordinate box at the top of this tab</span></label>",
    "<div class=\"row\"><div class=\"coord\"><input type=\"text\" id=\"tracingX\" inputmode=\"decimal\" placeholder=\"x\"></div><div class=\"coord\"><input type=\"text\" id=\"tracingY\" inputmode=\"decimal\" placeholder=\"y\"></div><div class=\"coord\"><input type=\"text\" id=\"tracingZ\" inputmode=\"decimal\" placeholder=\"z\"></div></div>",
    "<p class=\"hint\" style=\"margin-top:4px\">Or paste <code>x, y, z</code> into the x field &mdash; it splits automatically. Filled in from the cell you look up, and kept in step with it until you type a coordinate of your own.</p>",
    "<p class=\"hint\" id=\"tracingPosSay\" style=\"margin-top:4px\"></p>",
    "<div class=\"row\" style=\"gap:8px;margin-top:8px\">",
    "<button class=\"idbtn\" id=\"tracePadOpen\" style=\"flex:1 1 auto\" title=\"Draws the EM section here and gives you a real polygon tool: click each vertex, click the first one again to close. No viewer a link can reach has one.\">Trace it here &mdash; polygon tool</button>",
    "<button class=\"idbtn\" id=\"tracingOpen\" style=\"flex:1 1 auto\" title=\"Opens Spelunker at the coordinate in the boxes above, with an empty annotation layer called &quot;tracing&quot; already selected and its POLYLINE tool already armed &mdash; no viewer has a button for that tool. Spelunker rather than the viewer picked at the top of the Jump tab: that choice is for viewing and sharing, and Spelunker is the only viewer with a polyline to draw with.\">Open a viewer instead</button>",
    "</div>",
    "<style>@keyframes padspin{to{transform:rotate(360deg)}}",
    "@media (prefers-reduced-motion:reduce){#tracePadBusy span:first-child{animation:none}}</style>",
    "<div id=\"tracePadWrap\" style=\"display:none;margin-top:10px\">",
    "<div class=\"row\" style=\"gap:8px;align-items:center;flex-wrap:wrap\">",
    "<!-- HIDDEN, NOT REMOVED (2026-11-14, Søren: \"We can remove this part now that the functions are in the tracing pad\"):",
    "     zoom, back/on a step, the step size, Undo and Redo are all on the pad itself now (☰ panel, the z▲ n z▼",
    "     column beside the arrows). These stay in the page, out of sight, because the pad's own buttons work",
    "     through them (the step size, the zoom level, the section label). -->",
    "<select id=\"tracePadMip\" style=\"display:none;flex:0 0 auto\" title=\"How much of the section is on the pad. Above 8 nm the number is the data&rsquo;s own resolution; below it the 8 nm voxels are simply drawn larger, which is what putting vertices on a 500 nm organelle needs. Only levels that keep 40 nm sections are used &mdash; coarser ones average several sections into one, and a tracing is section by section. The widest view is also the slowest to load: its chunks are half as wide, so it costs about three times as many (measured 2026-09-17).\">",
    "<option value=\"2:1\">18 &micro;m across &mdash; 32 nm data, slower to load</option>",
    "<option value=\"1:1\" selected>9 &micro;m &mdash; 16 nm data, a whole cell</option>",
    "<option value=\"0:1\">4.5 &micro;m &mdash; 8 nm data, full detail</option>",
    "<option value=\"0:2\">2.2 &micro;m &mdash; 8 nm data, drawn 2&times;</option>",
    "<option value=\"0:4\">1.1 &micro;m &mdash; 8 nm data, drawn 4&times;</option>",
    "<option value=\"0:8\">0.6 &micro;m &mdash; 8 nm data, drawn 8&times; (an organelle)</option>",
    "</select>",
    "<button class=\"idbtn\" id=\"tracePadPrev\" style=\"display:none;flex:0 0 auto\" title=\"Back one step (, key)\">&#9664;</button>",
    "<span class=\"hint\" id=\"tracePadZ\" style=\"display:none;flex:0 0 auto;min-width:130px;text-align:center\">&nbsp;</span>",
    "<button class=\"idbtn\" id=\"tracePadNext\" style=\"display:none;flex:0 0 auto\" title=\"On one step (. key)\">&#9654;</button>",
    "<div class=\"coord\" style=\"display:none;flex:0 0 84px\" title=\"How many sections a step moves. Every fifth section is about half a percent off the real volume.\"><input type=\"text\" id=\"tracePadStep\" inputmode=\"numeric\" value=\"5\"></div>",
    "<button class=\"idbtn\" id=\"tracePadUndo\" style=\"display:none;flex:0 0 auto\" title=\"Takes back the last vertex, or the last closed contour if you have not started one\">Undo</button>",
"<button class=\"idbtn\" id=\"tracePadRedo\" style=\"display:none;flex:0 0 auto\" title=\"Redo what Undo took back (Ctrl+Alt+Z, Ctrl+Y)\">Redo</button>",
    "<label style=\"font-size:12px;display:flex;align-items:center;gap:6px;flex:0 0 auto\" title=\"Press and draw all the way round the structure, then lift — the way you would with a pen on paper. Made for a pen display or a tablet, and it works with a mouse held down. The stroke is thinned to a contour you can still edit point by point. With this on, a plain drag DRAWS, so shift+drag is how you pan. Lifted too early? Hold alt (option on a Mac) and draw on from where it stopped.\"><input type=\"checkbox\" id=\"tracePadPen\"> draw freehand (pen)</label>",
    "<!-- THE SEGMENTATION, UNDER THE CONTOURS.  2026-09-17. Søren: \"There should be an option to show",
    "     the segmentation of the root ID and the nucleus ID of the cell in the EM window.\" Off by",
    "     default: it is a second volume to fetch, and a cell the segmentation does not have -- which is",
    "     what this pad was built for -- has nothing to show. -->",
    "<label style=\"font-size:12px;display:flex;align-items:center;gap:6px;flex:0 0 auto\" title=\"Paints this cell's own segmentation over the section: the root ID in magenta and the nucleus ID in blue, from the same volumes Neuroglancer paints. It shows where the automatic segmentation thinks the boundary is, so you can see whether you are correcting it, extending it, or drawing something it never saw. Costs a second fetch, so it is off until you ask.\"><input type=\"checkbox\" id=\"tracePadSeg\"> show the segmentation</label>",
    "<!-- ITS OWN LINE, NOT THE STATUS LINE.  2026-09-18. Søren: \"I got this error message, and the",
    "     segmentation would not load.\" The error was about a volume save, and the shared status line is",
    "     written over by whatever happens next -- so whatever the overlay had said about itself was gone",
    "     before he could read it. What the segmentation did belongs beside its own tick. -->",
    "<span class=\"hint\" id=\"tracePadSegSay\" style=\"flex:1 1 100%\"></span>",
    "<!-- THE MODEL'S GUESSES.  2026-10-30. Søren: \"I imagine that you open an em window and then the",
    "     organelles are identified and shown with an annotation, so that people new to EM could get",
    "     an idea of what is what.\" core/organelleml.js; hidden where no model is set up. -->",
    "<label style=\"font-size:12px;display:flex;align-items:center;gap:6px;flex:0 0 auto\" title=\"Marks what a model trained on the community's own organelle reports and tracings thinks is on this section, with its confidence. It runs in your browser; nothing is sent anywhere. Suggestions, not answers -- the model has only learned what people have marked so far.\"><input type=\"checkbox\" id=\"tracePadAi\"> suggest organelles (AI)</label>",
    "<label style=\"font-size:12px;display:flex;align-items:center;gap:6px;flex:0 0 auto\" title=\"For dark cells -- endothelial cells, dark microglia, a pericyte -- where the model sees nothing: every voxel is measured against its own 2 um surroundings before the model looks, so a dark cytoplasm lands on the grey the model knows. Leave it off in ordinary tissue.\"><input type=\"checkbox\" id=\"tracePadAiDark\"> dark-cell mode</label>",
    "<label style=\"font-size:12px;display:flex;align-items:center;gap:6px;flex:0 0 auto\" title=\"The suggestions look at this section AND the sections about 80 nm above and below, and average what the model sees on the three: a mark the neighbouring sections agree with keeps its score, a one-section flicker loses half of it. Three runs instead of one. (2026-11-06)\"><input type=\"checkbox\" id=\"tracePadAi3d\"> use the sections above and below</label>",
    "<label style=\"font-size:12px;display:flex;align-items:center;gap:6px;flex:0 0 auto\" title=\"While this is on, a click on the pad does not draw: click one of the model's marks to say whether it is right, what it really is, or that there is nothing there -- or click an organelle it missed and name it. Each answer is saved (signed in) as an organelle report and used the next time the model is trained. Turn it off to trace or pan again.\"><input type=\"checkbox\" id=\"tracePadAiFix\"> correct it (click a mark, or a miss)</label>",
    "<button class=\"idbtn\" id=\"tracePadVerify\" style=\"flex:0 0 auto\" title=\"Other people's corrections of the AI and new finds wait for somebody else to confirm them before they earn points. For people who know this tissue well; you answer blind. 1 point for every 5 answers.\">&#128270; Check others' finds</button>",
    "<!-- FIND CENTRIOLES (AI).  2026-11-25. core/centrosomeml.js: a model that looks at 11 sections at once finds",
    "     centrosomes and cilium bases within 1 um of this section; you confirm or reject each. Hidden without a model. -->",
    "<button class=\"idbtn\" id=\"tracePadCent\" style=\"display:none;flex:0 0 auto\" title=\"Searches what the pad shows, from 1 \u00b5m below this section to 1 \u00b5m above, for centrosomes (the pair of centrioles) and for the base of primary cilia, with a model that looks at 11 sections at once. It runs in your browser (about 14 MB, once). On tissue it never saw it found about 8 in 10, about 120 nm from where an expert put the mark, with fewer than one wrong find per 4 \u00b5m window. Go to each find and say what it is; your answers are saved as ordinary reports and teach the next model.\">&#127919; find centrioles (AI)</button>",
    "<select id=\"tracePadCentModel\" style=\"display:none;flex:0 0 auto;font-size:12px\" title=\"Which centrosome model the search uses. Try both on the same cells: your answers record which model found each one, so the two can be compared.\"></select>",
    "<span class=\"hint\" id=\"tracePadCentSay\" style=\"flex:1 1 100%\"></span>",
    "<div id=\"tracePadCentList\" style=\"flex:1 1 100%;display:none;font-size:12px\"></div>",
    "<!-- TRACE A CILIUM.  2026-11-25. core/ciliumtrace.js: base + tip -> a skeleton you pin where it is wrong -> outlines. -->",
    "<button class=\"idbtn\" id=\"tracePadCil\" style=\"display:none;flex:0 0 auto\" title=\"Click the base of a primary cilium; then, stepping through the sections, click points on the cilium as you follow it, and right-click its tip. Ctrl+click (cmd+click on a Mac) removes a point; shift+drag still moves the field. Accept, and the cilium is outlined on every section the line crosses, as a new cilium structure of ordinary contours.\">&#12336; trace a cilium (AI)</button>",
    "<span class=\"hint\" id=\"tracePadCilSay\" style=\"flex:1 1 100%\"></span>",
    "<div id=\"tracePadCilBox\" style=\"flex:1 1 100%;display:none;font-size:12px\"></div>",
    "<span class=\"hint\" id=\"tracePadAiSay\" style=\"flex:1 1 100%\"></span>",
    "<span id=\"tracePadAiKinds\" style=\"flex:1 1 100%;display:none\"></span>",
    "<!-- AI OUTLINES.  2026-10-31. Søren: \"Could we add some machine learning for the organelle tracing and",
    "     start with those 2?\" (lysosomes, mitochondria). core/organelleseg.js; hidden until seg.json exists. -->",
    "<label style=\"font-size:12px;display:flex;align-items:center;gap:6px;flex:0 0 auto\" title=\"While this is on, a click on a lysosome or a mitochondrion draws its outline on this section, as ordinary contour points in the structure you are drawing. Shift+click a part it missed to add it. Hold alt to drag points or edit by hand without turning this off. Clicking inside an outline that is already there replaces it. Then Follow carries it through the next sections, one step (the step box) at a time, skipping sections that already have it and bridging one missing section, until the organelle ends.\"><input type=\"checkbox\" id=\"tracePadAiOut\"> AI outline (click an organelle)</label>",
    "<button class=\"idbtn\" id=\"tracePadAiFollowBack\" style=\"flex:0 0 auto\" title=\"Carry the last AI outline up to 10 steps the way z&#9650; steps, until the organelle ends\">&#9650; follow</button>",
    "<button class=\"idbtn\" id=\"tracePadAiFollowOn\" style=\"flex:0 0 auto\" title=\"Carry the last AI outline up to 10 steps the way z&#9660; steps, until the organelle ends\">&#9660; follow</button>",
    "<span class=\"hint\" id=\"tracePadAiOutSay\" style=\"flex:1 1 100%\"></span>",
    "<!-- A DECODER THE BROWSER DOES NOT HAVE.  2026-10-03. Eyewire II\'s retina serves its finest",
    "     three levels as JPEG XL; Chrome cannot read them, so the pad opens at its 128 nm jpeg level",
    "     where a lysosome is four pixels across. Hidden on every volume that does not need it --",
    "     emtiles says which those are -- and off until asked on the one that does, because the",
    "     decoder is 1.7 MB and a chunk takes 45 ms against the browser\'s 8. -->",
    "<label id=\"tracePadFineWrap\" style=\"display:none;font-size:12px;align-items:center;gap:6px;flex:0 0 auto\" title=\"This volume publishes its finest levels in JPEG XL, which this browser cannot read, so the pad is showing you the coarsest ones it can. Ticking this fetches a JPEG XL decoder (about 1.7 MB, once) and the finer levels appear in the menu on the left. They are slower: about 45 ms a chunk against 8 for the levels you have now, and a view is around twenty chunks. The decoding happens off the page\u2019s own thread, so nothing freezes while it loads.\"><input type=\"checkbox\" id=\"tracePadFine\"> the finest levels (fetches a decoder)</label>",
    "<span class=\"hint\" id=\"tracePadFineSay\" style=\"flex:1 1 100%\"></span>",
    "</div>",
    "<div id=\"tracePadStage\" style=\"position:relative;margin-top:8px;overflow:auto;border:1px solid var(--line);border-radius:7px;background:#111\">",
    "<!-- TIPS, 2026-09-22 (src/the_pad_gives_tips.py): the tick on the left turns them off. -->",
    "<style>#tracePadTipBar a{color:var(--accent);text-decoration:underline}</style>",
    "<div id=\"tracePadTipBar\" style=\"position:sticky;left:0;display:flex;gap:10px;align-items:center;padding:6px 10px;background:var(--panel);color:var(--ink);border-bottom:1px solid var(--line);font-size:12.5px;line-height:1.4\">",
    "<label style=\"font-size:12px;display:flex;align-items:center;gap:5px;flex:0 0 auto;margin:0\" title=\"Tips about the pad, about recognising organelles, and how to suggest a change. Untick to hide them.\"><input type=\"checkbox\" id=\"tracePadTips\" checked> Tips</label>",
    "<span id=\"tracePadTip\" style=\"flex:1 1 auto;min-width:0\"></span>",
    "<button type=\"button\" class=\"idbtn\" id=\"tracePadTipNext\" style=\"flex:0 0 auto;padding:1px 9px\" title=\"Another tip\">&rsaquo;</button>",
    "</div>",
    "<canvas id=\"tracePad\" width=\"560\" height=\"460\" style=\"display:block;cursor:crosshair;touch-action:none\"></canvas>",
    "<!-- THE PAD KEEPS THE PREVIOUS SECTION ON SCREEN WHILE THE NEXT ONE FETCHES, so while it loads",
    "     the picture is of somewhere you are not. This says so, over the picture, where the eye is.",
    "     2026-10-06. -->",
    "<div id=\"tracePadBusy\" style=\"position:absolute;inset:0;display:none;align-items:center;justify-content:center;gap:10px;background:rgba(13,17,23,.55);color:#fff;font-size:13px;pointer-events:none;backdrop-filter:blur(1px)\">",
    "<span style=\"width:18px;height:18px;border:2px solid rgba(255,255,255,.35);border-top-color:#fff;border-radius:50%;animation:padspin .8s linear infinite;display:inline-block\"></span>",
    "<span class=\"padbusytext\">Loading the section\u2026</span>",
    "</div>",
    "<!-- FOUR BUTTONS THAT MOVE THE PICTURE.  2026-09-21. Søren: \"we need to have some buttons to move the",
    "     image up, down, left or right. It should move half a screen every time... Then you can also",
    "     navigate around using a phone or tablet.\" Over the picture, in its corner, because on a phone",
    "     the toolbar above wraps out of sight. -->",
    "<!-- SECTIONS, BESIDE THE ARROWS.  2026-11-13. Søren: \"buttons to change slices up or down on the tracing",
    "     pad next to the movement buttons and a place you can change the number of slices up or down. Make it",
    "     not fill too much of the screen.\" A slim fourth column on the left of the arrows: back a step, how",
    "     many sections a step is (the same number as the box above the pad), on a step. -->",
    "<div id=\"tracePadPan\" style=\"position:absolute;right:8px;bottom:8px;display:grid;grid-template-columns:38px repeat(3,38px);grid-template-rows:repeat(3,38px);gap:3px;opacity:.9\">",
    "<button type=\"button\" class=\"padzbtn\" data-z=\"-1\" style=\"padding:0;width:38px;height:38px;font-size:16px;line-height:1;border-radius:7px;background:rgba(0,0,0,.55);color:#fff;border:1px solid rgba(255,255,255,.4);cursor:pointer;margin-right:5px;font-size:13px\" title=\"Back one step of sections (, key)\" aria-label=\"Previous section\">z&#9650;</button>",
    "<span></span>",
    "<button type=\"button\" class=\"padpan\" data-pan=\"0,-0.5\" style=\"padding:0;width:38px;height:38px;font-size:16px;line-height:1;border-radius:7px;background:rgba(0,0,0,.55);color:#fff;border:1px solid rgba(255,255,255,.4);cursor:pointer\" title=\"Move the picture half a screen up\" aria-label=\"Move up\">&#9650;</button>",
    "<span></span>",
    "<input type=\"text\" id=\"tracePadStepMini\" inputmode=\"numeric\" value=\"5\" style=\"width:38px;height:38px;box-sizing:border-box;margin-right:5px;padding:0;text-align:center;font-size:14px;border-radius:7px;background:rgba(0,0,0,.55);color:#fff;border:1px solid rgba(255,255,255,.4)\" title=\"How many sections a step moves (the same number as the box above the pad)\" aria-label=\"Sections per step\">",
    "<button type=\"button\" class=\"padpan\" data-pan=\"-0.5,0\" style=\"padding:0;width:38px;height:38px;font-size:16px;line-height:1;border-radius:7px;background:rgba(0,0,0,.55);color:#fff;border:1px solid rgba(255,255,255,.4);cursor:pointer\" title=\"Move the picture half a screen left\" aria-label=\"Move left\">&#9664;</button>",
    "<span></span>",
    "<button type=\"button\" class=\"padpan\" data-pan=\"0.5,0\" style=\"padding:0;width:38px;height:38px;font-size:16px;line-height:1;border-radius:7px;background:rgba(0,0,0,.55);color:#fff;border:1px solid rgba(255,255,255,.4);cursor:pointer\" title=\"Move the picture half a screen right\" aria-label=\"Move right\">&#9654;</button>",
    "<button type=\"button\" class=\"padzbtn\" data-z=\"1\" style=\"padding:0;width:38px;height:38px;font-size:16px;line-height:1;border-radius:7px;background:rgba(0,0,0,.55);color:#fff;border:1px solid rgba(255,255,255,.4);cursor:pointer;margin-right:5px;font-size:13px\" title=\"On one step of sections (. key)\" aria-label=\"Next section\">z&#9660;</button>",
    "<span></span>",
    "<button type=\"button\" class=\"padpan\" data-pan=\"0,0.5\" style=\"padding:0;width:38px;height:38px;font-size:16px;line-height:1;border-radius:7px;background:rgba(0,0,0,.55);color:#fff;border:1px solid rgba(255,255,255,.4);cursor:pointer\" title=\"Move the picture half a screen down\" aria-label=\"Move down\">&#9660;</button>",
    "<span></span>",
    "</div>",
    "<!-- THE PAD'S OWN CONTROL PANEL.  2026-11-01. Søren: \"The e.g. alt key does not exist on a mobile",
    "     device... Could we add some buttons as a control panel on the right side of the pad. Maybe a",
    "     burger in the top right corner\" -- and: \"Suggest more and use symbols instead of text.\" Every",
    "     modifier-key gesture is a tool here instead: draw, AI outline, add part (shift), delete point",
    "     (right-click), delete contour (ctrl/cmd+right-click), correct the AI. ℹ shows the words. -->",
    "<button type=\"button\" id=\"tracePadCpBtn\" style=\"position:absolute;right:8px;top:44px;z-index:6;padding:0;width:40px;height:40px;font-size:18px;line-height:1;border-radius:8px;background:rgba(0,0,0,.55);color:#fff;border:1px solid rgba(255,255,255,.35);cursor:pointer;\" title=\"Tools: draw, AI outline, add part, delete, follow, zoom\" aria-label=\"Tools\">&#9776;</button>",
    "<!-- FULL SCREEN.  2026-11-13. Søren: \"It would be nice if the tracing pad could go fullscreen.\" -->",
    "<button type=\"button\" id=\"tracePadFs\" style=\"position:absolute;right:54px;top:44px;z-index:6;padding:0;width:40px;height:40px;font-size:18px;line-height:1;border-radius:8px;background:rgba(0,0,0,.55);color:#fff;border:1px solid rgba(255,255,255,.35);cursor:pointer;\" title=\"Full screen (Esc to leave)\" aria-label=\"Full screen\">&#9974;</button>",
    "<div id=\"tracePadFsInfo\" style=\"position:absolute;left:8px;bottom:8px;z-index:5;display:none;max-width:calc(100% - 210px);padding:4px 8px;border-radius:7px;background:rgba(0,0,0,.6);color:#e6edf3;font-size:12px;line-height:1.35;pointer-events:none\"></div>",
    "<div id=\"tracePadCp\" style=\"position:absolute;right:8px;top:90px;z-index:6;display:none;grid-template-columns:repeat(2,40px);gap:4px;padding:6px;border-radius:10px;background:rgba(13,17,23,.82);border:1px solid rgba(255,255,255,.25);max-height:calc(100% - 100px);overflow:auto\">",
    "<div class=\"padcpsep\" style=\"grid-column:1/-1;height:1px;background:rgba(255,255,255,.25);margin:2px 0\" title=\"Tools\"></div>",
    "<button type=\"button\" class=\"padcp\" data-cp=\"hand\" style=\"padding:0;width:40px;height:40px;font-size:18px;line-height:1;border-radius:8px;background:rgba(0,0,0,.55);color:#fff;border:1px solid rgba(255,255,255,.35);cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px\" title=\"Manual: click points, drag points to move them (key 1)\" aria-label=\"draw\"><span>&#9998;</span><span class=\"padcpcap\" style=\"display:none;font-size:8.5px;line-height:1;white-space:nowrap\">draw</span></button>",
    "<button type=\"button\" class=\"padcp\" data-cp=\"pen\" style=\"padding:0;width:40px;height:40px;font-size:18px;line-height:1;border-radius:8px;background:rgba(0,0,0,.55);color:#fff;border:1px solid rgba(255,255,255,.35);cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px\" title=\"Freehand: draw round a part to add it (key 2)\" aria-label=\"pen\"><span>&#9997;</span><span class=\"padcpcap\" style=\"display:none;font-size:8.5px;line-height:1;white-space:nowrap\">pen</span></button>",
    "<button type=\"button\" class=\"padcp\" data-cp=\"ai\" style=\"padding:0;width:40px;height:40px;font-size:18px;line-height:1;border-radius:8px;background:rgba(0,0,0,.55);color:#fff;border:1px solid rgba(255,255,255,.35);cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px\" title=\"AI outline: tap a lysosome or a mitochondrion to outline it (key 3)\" aria-label=\"AI outline\"><span>&#10024;</span><span class=\"padcpcap\" style=\"display:none;font-size:8.5px;line-height:1;white-space:nowrap\">AI outline</span></button>",
    "<button type=\"button\" class=\"padcp\" data-cp=\"aiadd\" style=\"padding:0;width:40px;height:40px;font-size:18px;line-height:1;border-radius:8px;background:rgba(0,0,0,.55);color:#fff;border:1px solid rgba(255,255,255,.35);cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px\" title=\"AI add part: tap a part the AI outline missed to add it (key 4, or shift+click)\" aria-label=\"add part\"><span>&#8853;</span><span class=\"padcpcap\" style=\"display:none;font-size:8.5px;line-height:1;white-space:nowrap\">add part</span></button>",
    "<button type=\"button\" class=\"padcp\" data-cp=\"clearz\" style=\"padding:0;width:40px;height:40px;font-size:18px;line-height:1;border-radius:8px;background:rgba(0,0,0,.55);color:#fff;border:1px solid rgba(255,255,255,.35);cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px\" title=\"Cut: a freehand stroke cuts away from the contours it overlaps (key 5, or Ctrl+drag)\" aria-label=\"cut\"><span>&#9003;</span><span class=\"padcpcap\" style=\"display:none;font-size:8.5px;line-height:1;white-space:nowrap\">cut</span></button>",
    "<button type=\"button\" class=\"padcp\" data-cp=\"delring\" style=\"padding:0;width:40px;height:40px;font-size:18px;line-height:1;border-radius:8px;background:rgba(0,0,0,.55);color:#fff;border:1px solid rgba(255,255,255,.35);cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px\" title=\"Delete contour: tap a contour or inside it to remove it (key 6, or Ctrl+click)\" aria-label=\"del contour\"><span>&#10006;</span><span class=\"padcpcap\" style=\"display:none;font-size:8.5px;line-height:1;white-space:nowrap\">del contour</span></button>",
    "<button type=\"button\" class=\"padcp\" data-cp=\"fix\" style=\"padding:0;width:40px;height:40px;font-size:18px;line-height:1;border-radius:8px;background:rgba(0,0,0,.55);color:#fff;border:1px solid rgba(255,255,255,.35);cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px\" title=\"Correct the AI: tap a suggestion to say what it really is (key 7)\" aria-label=\"correct\"><span>&#10003;</span><span class=\"padcpcap\" style=\"display:none;font-size:8.5px;line-height:1;white-space:nowrap\">correct</span></button>",
    "<button type=\"button\" class=\"padcp\" data-cp=\"undo\" style=\"padding:0;width:40px;height:40px;font-size:18px;line-height:1;border-radius:8px;background:rgba(0,0,0,.55);color:#fff;border:1px solid rgba(255,255,255,.35);cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px\" title=\"Undo (Ctrl+Z)\" aria-label=\"undo\"><span>&#8630;</span><span class=\"padcpcap\" style=\"display:none;font-size:8.5px;line-height:1;white-space:nowrap\">undo</span></button>",
"<button type=\"button\" class=\"padcp\" data-cp=\"redo\" style=\"padding:0;width:40px;height:40px;font-size:18px;line-height:1;border-radius:8px;background:rgba(0,0,0,.55);color:#fff;border:1px solid rgba(255,255,255,.35);cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px\" title=\"Redo (Ctrl+Alt+Z)\" aria-label=\"redo\"><span>&#8631;</span><span class=\"padcpcap\" style=\"display:none;font-size:8.5px;line-height:1;white-space:nowrap\">redo</span></button>",
    "<div class=\"padcpsep\" style=\"grid-column:1/-1;height:1px;background:rgba(255,255,255,.25);margin:2px 0\" title=\"Follow and move\"></div>",
    "<button type=\"button\" class=\"padcp\" data-cp=\"followback\" style=\"padding:0;width:40px;height:40px;font-size:18px;line-height:1;border-radius:8px;background:rgba(0,0,0,.55);color:#fff;border:1px solid rgba(255,255,255,.35);cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px\" title=\"Follow the last outline through the sections, the way z&#9650; steps ([ key)\" aria-label=\"follow &#9650;\"><span>&#8648;</span><span class=\"padcpcap\" style=\"display:none;font-size:8.5px;line-height:1;white-space:nowrap\">follow &#9650;</span></button>",
    "<button type=\"button\" class=\"padcp\" data-cp=\"followon\" style=\"padding:0;width:40px;height:40px;font-size:18px;line-height:1;border-radius:8px;background:rgba(0,0,0,.55);color:#fff;border:1px solid rgba(255,255,255,.35);cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px\" title=\"Follow the last outline through the sections, the way z&#9660; steps (] key)\" aria-label=\"follow &#9660;\"><span>&#8650;</span><span class=\"padcpcap\" style=\"display:none;font-size:8.5px;line-height:1;white-space:nowrap\">follow &#9660;</span></button>",
    "<button type=\"button\" class=\"padcp\" data-cp=\"zup\" style=\"padding:0;width:40px;height:40px;font-size:18px;line-height:1;border-radius:8px;background:rgba(0,0,0,.55);color:#fff;border:1px solid rgba(255,255,255,.35);cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px\" title=\"Previous section (, key)\" aria-label=\"z &#8722;\"><span>&#11014;</span><span class=\"padcpcap\" style=\"display:none;font-size:8.5px;line-height:1;white-space:nowrap\">z &#8722;</span></button>",
    "<button type=\"button\" class=\"padcp\" data-cp=\"zdown\" style=\"padding:0;width:40px;height:40px;font-size:18px;line-height:1;border-radius:8px;background:rgba(0,0,0,.55);color:#fff;border:1px solid rgba(255,255,255,.35);cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px\" title=\"Next section (. key)\" aria-label=\"z +\"><span>&#11015;</span><span class=\"padcpcap\" style=\"display:none;font-size:8.5px;line-height:1;white-space:nowrap\">z +</span></button>",
    "<button type=\"button\" class=\"padcp\" data-cp=\"zoomin\" style=\"padding:0;width:40px;height:40px;font-size:18px;line-height:1;border-radius:8px;background:rgba(0,0,0,.55);color:#fff;border:1px solid rgba(255,255,255,.35);cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px\" title=\"Zoom in (+ key)\" aria-label=\"zoom in\"><span>&#65291;</span><span class=\"padcpcap\" style=\"display:none;font-size:8.5px;line-height:1;white-space:nowrap\">zoom in</span></button>",
    "<button type=\"button\" class=\"padcp\" data-cp=\"zoomout\" style=\"padding:0;width:40px;height:40px;font-size:18px;line-height:1;border-radius:8px;background:rgba(0,0,0,.55);color:#fff;border:1px solid rgba(255,255,255,.35);cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px\" title=\"Zoom out (- key)\" aria-label=\"zoom out\"><span>&#65293;</span><span class=\"padcpcap\" style=\"display:none;font-size:8.5px;line-height:1;white-space:nowrap\">zoom out</span></button>",
    "<button type=\"button\" class=\"padcp\" data-cp=\"newinst\" style=\"padding:0;width:40px;height:40px;font-size:18px;line-height:1;border-radius:8px;background:rgba(0,0,0,.55);color:#fff;border:1px solid rgba(255,255,255,.35);cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px\" title=\"Start another organelle of the same type (+ another one)\" aria-label=\"new one\"><span>&#10133;</span><span class=\"padcpcap\" style=\"display:none;font-size:8.5px;line-height:1;white-space:nowrap\">new one</span></button>",
    "<button type=\"button\" class=\"padcp\" data-cp=\"help\" style=\"padding:0;width:40px;height:40px;font-size:18px;line-height:1;border-radius:8px;background:rgba(0,0,0,.55);color:#fff;border:1px solid rgba(255,255,255,.35);cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px\" title=\"Show or hide the words under these buttons\" aria-label=\"labels\"><span>&#8505;</span><span class=\"padcpcap\" style=\"display:none;font-size:8.5px;line-height:1;white-space:nowrap\">labels</span></button>",
    "<div class=\"padcpsep\" style=\"grid-column:1/-1;height:1px;background:rgba(255,255,255,.25);margin:2px 0\" title=\"Show\"></div>",
    "<button type=\"button\" class=\"padcp\" data-cp=\"suggest\" style=\"padding:0;width:40px;height:40px;font-size:18px;line-height:1;border-radius:8px;background:rgba(0,0,0,.55);color:#fff;border:1px solid rgba(255,255,255,.35);cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px\" title=\"Suggest organelles (AI marks) (key 8)\" aria-label=\"suggest\"><span>&#128161;</span><span class=\"padcpcap\" style=\"display:none;font-size:8.5px;line-height:1;white-space:nowrap\">suggest</span></button>",
    "<button type=\"button\" class=\"padcp\" data-cp=\"dark\" style=\"padding:0;width:40px;height:40px;font-size:18px;line-height:1;border-radius:8px;background:rgba(0,0,0,.55);color:#fff;border:1px solid rgba(255,255,255,.35);cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px\" title=\"Dark-cell mode for the suggestions\" aria-label=\"dark cell\"><span>&#9681;</span><span class=\"padcpcap\" style=\"display:none;font-size:8.5px;line-height:1;white-space:nowrap\">dark cell</span></button>",
    "<button type=\"button\" class=\"padcp\" data-cp=\"three\" style=\"padding:0;width:40px;height:40px;font-size:18px;line-height:1;border-radius:8px;background:rgba(0,0,0,.55);color:#fff;border:1px solid rgba(255,255,255,.35);cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px\" title=\"Use the sections above and below for the suggestions\" aria-label=\"3 sections\"><span>&#8801;</span><span class=\"padcpcap\" style=\"display:none;font-size:8.5px;line-height:1;white-space:nowrap\">3 sections</span></button>",
    "<button type=\"button\" class=\"padcp\" data-cp=\"seg\" style=\"padding:0;width:40px;height:40px;font-size:18px;line-height:1;border-radius:8px;background:rgba(0,0,0,.55);color:#fff;border:1px solid rgba(255,255,255,.35);cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px\" title=\"Show the segmentation\" aria-label=\"segm.\"><span>&#9638;</span><span class=\"padcpcap\" style=\"display:none;font-size:8.5px;line-height:1;white-space:nowrap\">segm.</span></button>",
    "</div>",
    "</div>",
    "<!-- SEVERAL OF THE SAME THING.  2026-09-17. Søren: \"I want the option to draw more than one",
    "     organelle of the same type, the extra added organelles should have different colors.\" Under",
    "     the canvas, beside the contour chips, because it is the same kind of control: what is on this",
    "     pad, and which of it you are working on. -->",
    "<div class=\"row\" style=\"gap:6px;margin-top:6px;align-items:center;flex-wrap:wrap\">",
    "<span class=\"hint\" style=\"flex:0 0 auto\">Drawing:</span>",
    "<span id=\"tracePadInsts\" style=\"display:flex;gap:6px;flex-wrap:wrap;flex:1 1 auto\"></span>",
    "<button class=\"idbtn\" id=\"tracePadNewInst\" style=\"flex:0 0 auto;padding:2px 9px;font-size:12px\" title=\"Start another organelle of the same type. It gets its own colour here and its own number when it is added to the dataset, so several mitochondria in one cell stay apart. Everything else — the type, the cell, the ids — is shared.\">+ another one</button>",
    "</div>",
    "<div id=\"tracePadRings\" style=\"margin-top:6px\"></div>",
    "<!-- DROP REDUNDANT POINTS, ON THE PAD.  2026-09-22. Søren, with a screenshot of the pad:",
    "     \"I don't see anywhere I can reduce the number of points\" -- the button had gone in the",
    "     found panel, which only appears after a link is read, and the cell he was holding was here.",
    "     See src/the_pad_can_drop_redundant_points_too.py. -->",
    "<button class=\"idbtn\" id=\"padThin\" style=\"display:none;margin-top:4px\" title=\"A contour drawn with a pen is sampled by the pointer, not by the shape: a straight stretch of membrane arrives as twenty points that two would draw identically. This drops those, moving no point of the outline by more than half a voxel. It changes the contours on the pad — nothing is shared until you press “Use these contours”.\">Drop redundant points</button>",
    "<label id=\"padThinNmRow\" style=\"display:none;font-size:12px;align-items:center;gap:6px;margin-top:4px\" title=\"How far a point may move, in nanometres. 16 nm is half a pixel at the 32 nm level tracings are drawn at — below what the screen showed you. Raise it to drop more; the button says how many before you press it.\">within <input type=\"number\" id=\"padThinNm\" value=\"16\" min=\"1\" max=\"400\" step=\"1\" style=\"width:64px\"> nm</label>",
    "<p class=\"hint\" id=\"tracePadVol\" style=\"margin-top:4px\" title=\"Cavalieri's estimator: each section's outlined area times the slab of tissue that section stands for. A contour drawn inside another is a hole, the same rule the export fills with. It updates as you draw.\"></p>",
    "<p class=\"hint\" id=\"tracePadSay\" style=\"margin-top:6px\">Click each vertex round the cell. The first one is drawn as a ring &mdash; click it again to close the contour. <b>Shift+click</b> moves the field there, shift+drag or a plain drag pans it, and <b>,</b> and <b>.</b> step a section.</p>",
    "<!-- EVERY GESTURE, IN ONE PLACE.  2026-09-17. Søren: \"make a list of all the possible commands with",
    "     an explanation of what they do.\" The status line above is written over by the next thing that",
    "     happens, so it cannot be the reference; this can. The modifier names are filled in at runtime",
    "     (padHelpKeys) because they are not the same on a Mac -- see PAD_MAC. -->",
    "<details id=\"tracePadHelp\" style=\"margin-top:6px\">",
    "<summary style=\"cursor:pointer;font-size:12px;color:var(--mut)\">Every gesture the pad understands</summary>",
    "<table style=\"width:100%;border-collapse:collapse;font-size:12px;margin-top:6px\">",
    "<tr><td style=\"padding:3px 8px 3px 0;white-space:nowrap;vertical-align:top\"><b>click</b></td><td style=\"padding:3px 0\">Put a vertex down. The first one is drawn as an open ring.</td></tr>",
    "<tr><td style=\"padding:3px 8px 3px 0;white-space:nowrap;vertical-align:top\"><b>draw freehand</b> (the tick box)</td><td style=\"padding:3px 0\">Press, go all the way round the structure, lift &mdash; one stroke, the way a pen works. Made for a pen display (Kamvas, iPad) and fine with a mouse held down. The stroke is thinned to a handful of points you can still drag, delete and add to; a pen switches this on by itself the first time it touches the pad. While it is on, a plain drag DRAWS, so <b>shift+drag</b> is how you pan.</td></tr>",
    "<tr><td style=\"padding:3px 8px 3px 0;white-space:nowrap;vertical-align:top\"><b>alt+draw</b> (option on a Mac)</td><td style=\"padding:3px 0\">Carries on a contour. Lifted the pen too early? Hold alt and draw on from where it stopped: the closing line across the gap goes and the new stroke goes in. End the stroke on the contour and it replaces the stretch between its two ends instead &mdash; redrawing a part that went wrong. Undo takes back just that part. A pen button set to alt in the tablet&rsquo;s driver does the same.</td></tr>",
    "<tr><td style=\"padding:3px 8px 3px 0;white-space:nowrap;vertical-align:top\"><b>click the first ring</b></td><td style=\"padding:3px 0\">Close the contour. Three vertices minimum &mdash; under that a &ldquo;close&rdquo; is a mis-click, and it is ignored.</td></tr>",
    "<tr><td style=\"padding:3px 8px 3px 0;white-space:nowrap;vertical-align:top\"><b>Enter</b></td><td style=\"padding:3px 0\">Closes it too, for anyone who expects that.</td></tr>",
    "<tr><td style=\"padding:3px 8px 3px 0;white-space:nowrap;vertical-align:top\"><b>Esc</b></td><td style=\"padding:3px 0\">Abandon the contour being drawn. Closed ones are untouched.</td></tr>",
    "<tr><td style=\"padding:3px 8px 3px 0;white-space:nowrap;vertical-align:top\"><b>drag a point</b></td><td style=\"padding:3px 0\">Move that vertex. Works on a closed contour as well as the one in progress.</td></tr>",
    "<tr><td style=\"padding:3px 8px 3px 0;white-space:nowrap;vertical-align:top\"><b class=\"padright\">right-click</b> a point</td><td style=\"padding:3px 0\">Delete that one vertex. If it takes the contour under three points the contour goes with it, and you are told so.</td></tr>",
    "<tr><td style=\"padding:3px 8px 3px 0;white-space:nowrap;vertical-align:top\"><b class=\"padright\">right-click</b> or <b>double-click</b> a line</td><td style=\"padding:3px 0\">Put a new vertex in the middle of that segment &mdash; then drag it where it belongs. This is what a corner that bulges usually needs.</td></tr>",
    "<tr><td style=\"padding:3px 8px 3px 0;white-space:nowrap;vertical-align:top\"><b class=\"padmod\">Ctrl</b>+click a contour</td><td style=\"padding:3px 0\">Remove the <b>whole</b> contour &mdash; every connected point of it. Point at any vertex or any line of it; either button.</td></tr>",
    "<tr><td style=\"padding:3px 8px 3px 0;white-space:nowrap;vertical-align:top\"><b>shift+click</b></td><td style=\"padding:3px 0\">Centre the view there. Safe mid-contour: vertices are stored in dataset voxels, so moving the view never moves one.</td></tr>",
    "<tr><td style=\"padding:3px 8px 3px 0;white-space:nowrap;vertical-align:top\"><b>drag</b>, or <b>shift+drag</b></td><td style=\"padding:3px 0\">Pan. A drag that moved more than a few pixels never leaves a vertex behind.</td></tr>",
    "<tr><td style=\"padding:3px 8px 3px 0;white-space:nowrap;vertical-align:top\"><b class=\"padmod\">Ctrl</b>+shift+click a contour</td><td style=\"padding:3px 0\">Copy that contour onto the number you are drawing, on this section &mdash; the nucleus under a whole cell, say. Its points come with it; drag them to fit. <b>Undo</b> takes it back.</td></tr>",
    "<tr><td style=\"padding:3px 8px 3px 0;white-space:nowrap;vertical-align:top\"><b>+</b> and <b>&minus;</b></td><td style=\"padding:3px 0\">Zoom in and out one step of the &micro;m menu. Your contours stay put at every zoom.</td></tr>",
    "<tr><td style=\"padding:3px 8px 3px 0;white-space:nowrap;vertical-align:top\"><b>,</b> and <b>.</b></td><td style=\"padding:3px 0\">Step a section back and on &mdash; the same two keys Neuroglancer uses. By the number in the step box; every fifth section is about half a percent off the real volume.</td></tr>",
    "<tr><td style=\"padding:3px 8px 3px 0;white-space:nowrap;vertical-align:top\"><b>&#9664;</b> <b>&#9654;</b></td><td style=\"padding:3px 0\">The same, for a mouse. A half-drawn contour belongs to its own section and is dropped when you step.</td></tr>",
    "<tr><td style=\"padding:3px 8px 3px 0;white-space:nowrap;vertical-align:top\"><b>Undo</b></td><td style=\"padding:3px 0\">The last vertex mid-contour; the last contour <i>on this section</i> between them. Never one from a section you cannot see.</td></tr>",
    "<tr><td style=\"padding:3px 8px 3px 0;white-space:nowrap;vertical-align:top\"><b>the chips</b> (1 &middot; 9 points &times;)</td><td style=\"padding:3px 0\">One per contour on this section, in the colour of the organelle it belongs to. Click one to delete that contour.</td></tr>",
    "<tr><td style=\"padding:3px 8px 3px 0;white-space:nowrap;vertical-align:top\"><b>+ another one</b></td><td style=\"padding:3px 0\">Start a second organelle of the same type in the same cell &mdash; a cell has forty mitochondria, not one. Each gets its own colour here and its own number when added (Mitochondrion 1, 2, 3&hellip;), and they are added as separate structures with separate volumes. Click a colour in the <b>Drawing:</b> strip to go back to one of them.</td></tr>",
    "<tr><td style=\"padding:3px 8px 3px 0;white-space:nowrap;vertical-align:top\"><b>name each one separately</b></td><td style=\"padding:3px 0\">Appears once there are two. Off (the usual case) they are all the same type. On, each carries its own: click a number in the <b>Drawing:</b> strip and the type box becomes that one's &mdash; so one pass over a cell can log a mitochondrion, a lysosome and two vesicles. They are still added in one press, and each is numbered within its own type.</td></tr>",
    "<tr><td style=\"padding:3px 8px 3px 0;white-space:nowrap;vertical-align:top\"><b>the &micro;m dropdown</b></td><td style=\"padding:3px 0\">How much of the section is on the pad. Below 8 nm the voxels are drawn larger rather than finer &mdash; the label says which. The widest view is the slowest to load.</td></tr>",
    "<tr><td style=\"padding:3px 8px 3px 0;white-space:nowrap;vertical-align:top\"><b>Show it in 3D</b></td><td style=\"padding:3px 0\">The shape so far, rebuilt after every contour. <span id=\"tracePadHelpGhosts\">With the checkbox, the cell&rsquo;s own mesh and the nucleus are drawn see-through around it.</span> Drag to turn, scroll to zoom.</td></tr>",
    "<tr><td style=\"padding:3px 8px 3px 0;white-space:nowrap;vertical-align:top\"><b>Use these contours</b></td><td style=\"padding:3px 0\">Hand them to the fields below, where you say what it is and add it to the dataset. Two sections minimum &mdash; a flat outline has no surface to close.</td></tr>",
    "</table>",
    "<p class=\"hint\" id=\"padHelpMac\" style=\"margin-top:4px\"></p>",
    "</details>",
    "<div class=\"row\" style=\"gap:8px;margin-top:6px\">",
    "<button class=\"idbtn\" id=\"tracePadUse\" style=\"flex:1 1 auto\">Use these contours</button>",
    "<button class=\"idbtn\" id=\"tracePadDraft\" style=\"flex:0 0 auto\" title=\"Keeps everything as it stands — the contours, the section you are on, the view, and whatever you have filled in below — in this browser, so you can close the page and carry on later. It saves itself as you go; this is the button for making sure.\">Save draft</button>",
    "<button class=\"idbtn\" id=\"tracePadClose\" style=\"flex:0 0 auto\">Close the pad</button>",
    "</div>",
    "<!-- THE SHAPE, WHILE IT IS STILL BEING MADE.  2026-09-17. Søren: \"there should also be a window",
    "     below to show the 3D structure while it is being generated, so the user can get a view of what",
    "     it looks like. Preferably also with the nucleus and root ID meshes as transparent. Perhaps this",
    "     should be an option, rather than it loading immediately if it is slow to load.\" Behind a",
    "     button for exactly that reason: the tracing itself lofts in a millisecond, but a whole cell's",
    "     mesh is megabytes and nobody should pay for it per contour. Once open it follows every closed",
    "     contour. -->",
    "<div class=\"row\" style=\"gap:8px;margin-top:8px;align-items:center;flex-wrap:wrap\">",
    "<button class=\"idbtn\" id=\"tracePad3D\" style=\"flex:1 1 auto\" title=\"Lofts the contours you have drawn into a surface and draws it here. Not the export's surface -- that one is built by filling each section and running marching cubes, and it is smoother; this is the same silhouette, now.\">Show it in 3D</button>",
    "<label style=\"font-size:12px;display:flex;align-items:center;gap:6px;flex:0 0 auto\" title=\"Fetches the cell's own mesh for the root ID and the nucleus mesh for the nucleus ID, and draws both see-through around your tracing, so you can see where it sits. Megabytes for a whole neuron, which is why it is a choice.\"><input type=\"checkbox\" id=\"tracePadGhosts\" checked> with the cell and nucleus, see-through</label>",
    "<label style=\"font-size:12px;display:flex;align-items:center;gap:6px;flex:0 0 auto\" title=\"Puts the EM section you are looking at on the pad into the 3D view, at its depth and in its place, so you can see where the tracing passes through it. It follows the pad as you step through the sections.\"><input type=\"checkbox\" id=\"tracePadEm\"> with the EM section</label>",
    "<!-- SMOOTH IN Z.  2026-09-22. Søren: \"Can we also interpolate between polylines in z?\" Off by",
    "     default: on, the preview and the OBJ loft an interpolated set that CURVES between sections",
    "     rather than cutting straight across. It changes no volume and saves nothing.",
    "     See src/the_mesh_can_be_smoothed_in_z.py. -->",
    "<label style=\"font-size:12px;display:flex;align-items:center;gap:6px;flex:0 0 auto\" title=\"Rounds the surface between sections instead of cutting straight across, by interpolating contours in z — a Catmull-Rom through four consecutive outlines, so a cell that is round stays round between the sections you drew. It affects the 3D view and the OBJ only: no volume changes, and nothing is saved.\"><input type=\"checkbox\" id=\"tracePadSmoothZ\"> smooth between sections</label>",
    "</div>",
    "<div id=\"tracePad3DHost\" style=\"margin-top:6px\"></div>",
    "</div>",
    "<!-- BELOW THE PAD, NOT ABOVE IT.  2026-09-17. This bar appears by itself, a second or so after the",
    "     first contour is closed, and anything that appears ABOVE the canvas pushes the canvas down",
    "     under a pointer that is in the middle of drawing on it. Caught by tracingpanelcheck.js, whose",
    "     click coordinates went stale the moment the bar arrived -- which is the same thing happening to",
    "     a person, one click at a time. -->",
    "<div id=\"tracingDraftAlarm\" style=\"display:none;margin-top:8px;padding:8px;font-size:12px;border:1px solid var(--bad);border-radius:6px\"></div>",
    "<div id=\"tracingDraftBar\" style=\"display:none;margin-top:8px;font-size:12px\"></div>",
    "<!-- The way back in from a rescue file. It sits beside the list rather than inside it because",
    "     the moment somebody needs it is the moment the list has nothing in it. -->",
    "<div style=\"margin-top:6px;font-size:12px\"><label for=\"tracingDraftFileIn\" style=\"display:inline;margin:0 6px 0 0\">Open a draft file</label>",
    "<input type=\"file\" id=\"tracingDraftFileIn\" accept=\".json,application/json\" style=\"font-size:11px\"></div>",
    "<p class=\"hint\" style=\"margin-top:6px\"><b>Spelunker has a polyline tool, and it is the best route here.</b> Pick <i>Annotate polyline</i>, click round the cell, click the first vertex to close it, then copy the link &mdash; the whole contour arrives as one shape. (This card said the opposite until 2026-09-18: the polyline was measured as never reaching the link, which was wrong. A polyline only enters the link once it is <i>finished</i>, which is the likeliest way that measurement came back empty.) The MICrONS viewer still offers only point, bounding box, line and ellipsoid, so there a ring of <b>points</b> &mdash; one click per vertex, read back in the order you clicked them &mdash; or a ring of <b>line</b> annotations at two clicks a segment is the way. All three are read.</p>",
    "<label style=\"margin-top:10px\">Neuroglancer link</label>",
    "<textarea id=\"tracingLink\" placeholder=\"Paste the whole address bar, with your contours on it.\"></textarea>",
    "<div class=\"row\" style=\"gap:8px;margin-top:8px\">",
    "<div class=\"coord\" style=\"flex:1 1 auto\"><input type=\"text\" id=\"tracingLayer\" placeholder=\"Annotation layer name (optional)\" title=\"Which annotation layer to read. Leave it empty and it does the right thing on its own: a layer called &quot;tracing&quot; (what the button above makes) wins if the link has one, and the Cortical layers bands are never read as contours.\"></div>",
    "<button class=\"idbtn\" id=\"tracingRead\" style=\"flex:0 0 auto\">Read the contours</button>",
    "</div>",
    "<p class=\"hint\" id=\"tracingStatus\"></p>",
    "<div id=\"tracingFound\" style=\"display:none;margin-top:8px\">",
    "<!-- ONE ROW PER ANNOTATION LAYER.  2026-09-19. Søren: \"If there is more than one annotation channel",
    "     in the neuroglancer link, it should be suggested that there are more than one organelle, and",
    "     the user can then deselect tracings if they are not supposed to be there.\" Hidden when the link",
    "     had one layer, because a list of one is not a choice. -->",
    "<div id=\"tracingLayers\" style=\"display:none;margin-bottom:10px\"></div>",
    "<label style=\"margin-top:4px\" id=\"tracingWhatLabel\">What did you outline?</label>",
    "<div class=\"row\" id=\"tracingWhatRow\" style=\"gap:8px\">",
    "<select id=\"tracingWhat\" style=\"flex:2 1 auto;min-width:0\" title=\"The same ontology the organelle card and the filter use, so a traced lysosome is the same thing as a reported one. The whole cell and its nucleus are at the top because they are what you outline when the segmentation has missed a cell, and they are not organelles.\"></select>",
    "<div class=\"coord\" style=\"flex:0 0 120px\"><input type=\"color\" id=\"tracingColor\" value=\"#3a6b5a\" style=\"width:100%;height:38px;padding:2px\"></div>",
    "</div>",
    "<!-- ONE TYPE FOR ALL OF THEM, UNLESS YOU SAY OTHERWISE.  2026-09-17. Søren: \"I would like an",
    "     option to identify the organelles identities individually, so standard is that they are all the",
    "     same, but if you click a button you can identify them individually.\" Hidden until there are two",
    "     to tell apart, because until then it is a question about nothing. -->",
    "<label id=\"tracingEachRow\" style=\"font-size:12px;display:none;align-items:center;gap:6px;margin-top:6px\" title=\"Off, everything you draw here is the same type — the usual case, several mitochondria in one cell. On, the box above is replaced by one row per drawing number, each with its own colour, type and name. They are still one press to add, and they are still numbered within their own type.\">",
    "<input type=\"checkbox\" id=\"tracingEachOwn\"> name each one separately",
    "</label>",
    "<!-- ONE ROW PER DRAWING NUMBER.  2026-09-17. Søren: \"The name each one separately I thought would",
    "     give me an option to name each one, so that there would be one naming for each drawing",
    "     number.\" See tracingEachRender(). -->",
    "<div id=\"tracingEachList\" style=\"display:none;margin-top:4px\"></div>",
    "<!-- THE VESSEL IT IS PART OF.  2026-10-08. S\u00f8ren: a Vasculature topic whose segments are",
    "     traced without belonging to a cell. The name is what joins segments of one vessel; the",
    "     datalist offers the ones already in the dataset. Hidden for every other kind. -->",
    "<div class=\"row\" id=\"tracingVesselRow\" style=\"gap:8px;margin-top:8px;display:none\">",
    "<div class=\"coord\" style=\"flex:1 1 auto\"><input type=\"text\" id=\"tracingVessel\" list=\"tracingVesselNames\" placeholder=\"Name it to join its segments (optional)\" title=\"Segments of one vessel share this name, so a capillary traced across three sessions is one capillary. Leave it empty and the segment is filed under its kind alone. A vessel is filed against NO cell \u2014 not even the one open on this card.\"></div>",
    "<datalist id=\"tracingVesselNames\"></datalist>",
    "</div>",
    "<div class=\"row\" id=\"tracingNameRow\" style=\"gap:8px;margin-top:8px;display:none\">",
    "<div class=\"coord\" style=\"flex:1 1 auto\"><input type=\"text\" id=\"tracingName\" placeholder=\"Name it &mdash; and tell me, so it can go on the list\"></div>",
    "</div>",
    "<label style=\"margin-top:10px\">Which cell is it part of?</label>",
    "<div class=\"row\" style=\"gap:8px\">",
    "<select id=\"tracingType\" style=\"flex:2 1 auto;min-width:0\" title=\"The cell type this structure belongs to. It becomes the collection the object lands in when the Blender scene is built. Suggested from the nucleus or root ID below, by the same precedence the rest of the tool uses: verified, then community-reported, then the MICrONS prediction.\"></select>",
    "</div>",
    "<p class=\"hint\" id=\"tracingTypeSay\" style=\"margin-top:4px\"></p>",
    "<!-- LABELS, NOT PLACEHOLDERS.  2026-09-17. Søren: \"Here it says nucleus ID but it is a root",
    "     ID.\" It did: these two sat side by side with the nucleus box EMPTY and showing its",
    "     placeholder, and the root box FILLED and therefore showing nothing at all -- so the only",
    "     words on the row named the wrong box. A placeholder is a hint about what to type; it is",
    "     never a name for what is there. -->",
    "<div class=\"row\" style=\"gap:8px;margin-top:8px\">",
    "<div style=\"flex:1 1 auto;min-width:0\">",
    "<label style=\"margin:0 0 4px\">Nucleus ID</label>",
    "<div class=\"coord\"><input type=\"text\" id=\"tracingNucId\" inputmode=\"numeric\" placeholder=\"none at this coordinate\"></div>",
    "</div>",
    "<div style=\"flex:1 1 auto;min-width:0\">",
    "<label style=\"margin:0 0 4px\">Root ID &mdash; the cell</label>",
    "<div class=\"coord\"><input type=\"text\" id=\"tracingRootId\" inputmode=\"numeric\" placeholder=\"none at this coordinate\"></div>",
    "</div>",
    "</div>",
    "<!-- A CELL IS ALSO A PLACE.  2026-09-21. Søren: \"we also need to associate the organelles with",
    "     the cell centroid coordinates and not just the nucleus IDs and root IDs\". Filled with the",
    "     nearest nucleus's centre; editable, because a cell somebody has just added is where they say. -->",
    "<div style=\"margin-top:8px\">",
    "<label style=\"margin:0 0 4px\">Cell centre &mdash; x, y, z in voxels</label>",
    "<div class=\"coord\"><input type=\"text\" id=\"tracingCellAt\" placeholder=\"the centre of its nucleus, e.g. 102016, 21037, 763\"></div>",
    "</div>",
    "<p class=\"hint\" id=\"tracingAtSay\" style=\"margin-top:4px\"></p>",
    "<p class=\"hint\" id=\"tracingVolSay\" style=\"margin-top:4px\"></p>",
    "<!-- DROP REDUNDANT POINTS.  2026-09-22. Søren, having asked whether pasting a state would",
    "     reduce the points: it did not, because the simplification was on the way OUT only. He chose",
    "     a button over doing it on the way in -- the contours in the sheet are the record. Shown only",
    "     when there is a tenth or more to gain. See src/a_button_drops_the_redundant_points.py. -->",
    "<button class=\"idbtn\" id=\"tracingThin\" style=\"display:none;margin-top:4px\" title=\"A contour drawn with a pen is sampled by the pointer, not by the shape: a straight stretch of membrane arrives as twenty points that two would draw identically. This drops those, moving no point of the outline by more than half a voxel. Your saved tracing changes only if you add it afterwards — read the link again to get every point back.\">Drop redundant points</button>",
    "<label id=\"tracingThinNmRow\" style=\"display:none;font-size:12px;align-items:center;gap:6px;margin-top:4px\" title=\"How far a point may move, in nanometres. 16 nm is half a pixel at the 32 nm level tracings are drawn at — below what the screen showed you. Raise it to drop more; the button says how many before you press it.\">within <input type=\"number\" id=\"tracingThinNm\" value=\"16\" min=\"1\" max=\"400\" step=\"1\" style=\"width:64px\"> nm</label>",
    "<!-- DROP REDUNDANT SECTIONS.  2026-09-23. Søren: \"Can we reduce z-layers that are redundant",
    "     in addition?\" A section already on the straight line between its neighbours adds nothing to",
    "     the mesh or the volume. Unlike dropping POINTS this moves the Cavalieri figure, so the",
    "     sentence says the stable one. See src/redundant_sections_can_go_too.py. -->",
    "<button class=\"idbtn\" id=\"tracingThinZ\" style=\"display:none;margin-top:4px\" title=\"Drops whole sections whose contour already lies on the straight line between the sections above and below — which is what the mesh and the volume assume between them anyway. Unlike dropping points, this changes which sections the volume is summed over: the figure between the outermost contours stays put, the Cavalieri one moves. Nothing is saved until you add it.\">Drop redundant sections</button>",
    "<!-- THE SHAPE, BEFORE IT IS COMMITTED.  2026-09-19. Søren: \"the neuroglancer link paste function",
    "     needs to have a 3D rendering also, so you can see the 3D mesh before committing.\" The pad has",
    "     had this since 2026-09-17, and pad3DRings() has ALWAYS fallen back to a pasted tracing -- but",
    "     the button, the tick and the canvas all live inside #tracePadWrap, which is display:none",
    "     unless the pad is open, so on this route the feature existed and could not be reached.",
    "     It draws itself rather than waiting for a button: the loft is a millisecond. The ghosts are",
    "     the megabytes, so they are the tick, and it starts off here. -->",
    "<label style=\"font-size:12px;display:flex;align-items:center;gap:6px;margin-top:8px\" title=\"Fetches the cell&#39;s own mesh for the root ID and the nucleus mesh for the nucleus ID, and draws both see-through around your tracing, so you can see where it sits. Megabytes for a whole neuron, which is why it is a choice.\"><input type=\"checkbox\" id=\"tracingPasteGhosts\"> with the cell and nucleus, see-through</label>",
    "<div id=\"tracingPaste3DHost\" style=\"margin-top:6px\"></div>",
    "<!-- ONE BUTTON, BECAUSE SHARING IS NOT A CHOICE.  2026-09-17. Søren: \"I think sharing should not",
    "     be an option, the meshes made should always be a part of the dataset and everybody should be",
    "     able to use it.\" There were two buttons here, Keep and Share, and the second one was the half",
    "     that needed a sign-in -- which meant the ordinary path was to press the first and leave the",
    "     work on one laptop. Now finishing a tracing does both. Signed out it is still kept, and it",
    "     goes up on its own the moment you sign in; see tracingFlush() for why that is a queue rather",
    "     than a refusal. -->",
    "<div class=\"row\" style=\"gap:8px;margin-top:10px\">",
    "<button class=\"idbtn\" id=\"tracingKeep\" style=\"flex:1 1 auto\" title=\"Adds this tracing to the shared dataset, where anyone can use it and anyone can extend it, and keeps it in this page's own 3D export. Needs a Google sign-in to be attributed — without one it waits here until you sign in.\">Add it to the dataset &mdash; and to your 3D export</button>",
    "<button class=\"idbtn\" id=\"tracingViewer\" style=\"flex:0 0 auto\" title=\"Opens the viewer chosen at the top of the Jump tab with these contours on it — one annotation layer per structure, in its own colour, each contour a closed loop of lines. Edit them there and paste the address bar back into the box above to read them in again.\">Look at it in Neuroglancer</button>",
    "</div>",
    "</div>",
    "<div id=\"tracingList\" style=\"margin-top:12px\"></div>",
    "<!-- THE DATASET'S TRACINGS, TO ADD TO.  2026-09-17. Søren: \"other people should be able to add to",
    "     it or edit it.\" Reading them back is what makes that possible at all: the index costs one",
    "     sheet scan and opens no files, and only the tracing you choose to open is fetched. -->",
    "<div style=\"margin-top:12px;border-top:1px solid var(--line);padding-top:10px\">",
    "<div class=\"row\" style=\"gap:8px\">",
    "<button class=\"idbtn\" id=\"tracingBrowse\" style=\"flex:1 1 auto\" title=\"Every tracing anyone has added, newest version first. Open one and its contours come into the pad, where you can extend it onto more sections or correct a contour; adding it again is its next version, with your name added to its contributors and nothing of the old one deleted.\">Show the tracings in the dataset</button>",
    "</div>",
    "<div id=\"tracingShared\" style=\"margin-top:8px\"></div>",
    "</div>",
    "</details>"
  ].join("\n");
}

/* ── WHERE THE TWO WIRING PASSES ARE CALLED FROM ─────────────────────  2026-09-20
   wirePad and wireTracing were IIFEs, run where they sat at the bottom of ujump.html's body. From
   a <script src> in the head they would run before the body exists — and since both guard on
   finding their element, they would return quietly and the pad would be dead with nothing in the
   console to say so. That is the one failure this extraction could have made invisible.

   IDEMPOTENT ON PURPOSE. µJump has the card in its markup and is wired once, on DOMContentLoaded.
   A tool that BUILDS the card when a panel opens calls UJ.tracingcard.wire() again afterwards, and
   two sets of listeners on one button is a button that fires twice. */
/* ── A CONTROL THE DATASET CANNOT HONOUR IS REMOVED, NOT DISABLED ──────  2026-09-20
   The card is one piece of markup now shared by five datasets, and two of its ticks need volumes
   only some of them have:

     #tracePadSeg     paints this cell's own segmentation under the contours. It needs a
                      segmentation. Lee16 is image only, and tracingSources().seg is "".
     #tracePadGhosts  fetches the cell mesh and the nucleus mesh and draws them see-through around
                      the tracing. It needs meshes. λJump says it has none by having no
                      UJ.cfg.mesh at all, which is a statement in its config, not an omission.

   THE GHOST TICK IS TWO TICKS AND A SENTENCE, which the first version of this missed and the
   check caught: #tracingPasteGhosts is the same control on the pasted-contours side of the card,
   and the help table has a line describing both. Removing one of three leaves a page that offers
   the feature twice and explains it once.

   REMOVED RATHER THAN DISABLED, because a greyed tick is a promise that it will work later and a
   tooltip nobody opens is the only place the truth could live. What a dataset does not have is
   not offered. µJump has both volumes and keeps both ticks.

   THE LABEL GOES, NOT JUST THE INPUT. Each tick is an <input> inside its own <label>; removing
   only the input would leave the words "show the segmentation" with nothing to tick.

   ONLY ON MARKUP THIS MODULE BUILT. mount() calls this in the branch that filled an empty
   wrapper, so a page carrying its own copy of the card keeps every control it wrote. */
/* Show the segmentation tick when the volume open now has a segmentation; hide AND untick it
   when it has not, so a hidden tick can never keep asking for a volume that is not there. */
function padSegTickSync(){
  var box = document.getElementById("tracePadSeg");
  if (!box) return;
  var seg = "";
  try { seg = tracingSources().seg || ""; } catch (_e){ seg = ""; }
  var lab = (box.closest && box.closest("label")) || box;
  var say = document.getElementById("tracePadSegSay");
  lab.style.display = seg ? "" : "none";
  if (say) say.style.display = seg ? "" : "none";
  if (!seg) box.checked = false;
}
function padTrimForHost(el){
  el = el || document.getElementById("tracingCard") || document;
  var gone = [];
  function drop(id, alsoId){
    var n = el.querySelector("#" + id);
    if (!n) return;
    var lab = (n.closest && n.closest("label")) || n;
    if (lab.parentNode) lab.parentNode.removeChild(lab);
    gone.push(id);
    if (alsoId){
      var s = el.querySelector("#" + alsoId);
      if (s && s.parentNode){ s.parentNode.removeChild(s); gone.push(alsoId); }
    }
  }
  var seg = "";
  try { seg = tracingSources().seg || ""; } catch (_e){ seg = ""; }
  /* A TOOL WHOSE VOLUME CHANGES (scope(), ωJump) keeps the tick and hides it: the next volume may
     have a segmentation, and datasetChanged() shows it again. 2026-09-21, found live. */
  if (!seg && tracingCfg().scope) padSegTickSync();
  else if (!seg) drop("tracePadSeg", "tracePadSegSay");   // its own status line goes with it
  /* No model for this dataset (yet), no tick: hidden, and shown the moment the probe for
     model.json comes back yes. Hidden rather than dropped, because the answer arrives later. */
  padAiTickSync();
  if (UJ.organelleml) UJ.organelleml.whenAvailable().then(function(){ padAiTickSync(); });
  padAiOutTickSync();
  if (UJ.organelleseg){
    UJ.organelleseg.whenAvailable().then(function(){ padAiOutTickSync(); });
    UJ.organelleseg.whenAvailable("nucleus").then(function(){ padAiOutTickSync(); });
  }
  var mesh = null;
  try { mesh = (UJ && UJ.cfg && UJ.cfg.mesh) || null; } catch (_e){ mesh = null; }
  if (!(mesh && (mesh.meshBase || mesh.meshBaseAlt))){
    drop("tracePadGhosts");        // beside the pad's own 3D window
    drop("tracingPasteGhosts");    // the same control on the pasted-contours side
    drop("tracePadHelpGhosts");    // and the line in the help table that describes them
  }
  return gone;
}

/* ── THE ZOOM MENU SAYS WHAT THIS VOLUME ACTUALLY IS ────────────  2026-09-20
   Each option's value is "mip:zoom" and its text begins with a width in µm and the data's own
   resolution in nm — "18 µm across — 32 nm data". Both numbers were typed for minnie65, whose
   finest scale is 8 nm. Lee16's finest is 4 nm, so mip 2 there is 16 nm and half as wide, and the
   menu was describing a volume the pad was not drawing.

   Computed from core/emtiles.js's own scale list rather than tabulated per tool:

       width µm = canvas px × (nm per voxel at this mip) ÷ zoom ÷ 1000

   µJump's six labels come out of this BYTE-IDENTICAL to the ones a person typed in 2026-09-17,
   which is the evidence that the arithmetic is the same arithmetic and not a second opinion.

   Only the head is rewritten. The tails — "a whole cell", "full detail", "drawn 2×" — say what
   the level is FOR, and that is true of any volume. The one exception is ", slower to load" on the
   widest option: see below, it is a fact about chunk geometry and is checked rather than kept.

   Silent when emtiles cannot answer. A menu with minnie65's numbers on it is wrong; a page that
   refuses to open the pad because a label could not be computed is worse. */
async function padRelabelMips(){
  var sel = document.getElementById("tracePadMip");
  if (!sel || typeof UJ === "undefined" || !UJ.emtiles) return false;
  try { if (!UJ.emtiles.configured()) UJ.emtiles.configure(tracingSources()); } catch (_e){}
  try { if (!UJ.emtiles.configured()) return false; } catch (_e){ return false; }
  /* THE CANVAS'S OWN WIDTH, which is the number of voxels drawn across it. At mount that is the
     560 the markup carries, because the pad is display:none and has nothing to measure; after the
     first draw it is what the pad actually used, and padOpen calls this again then. The six
     hand-written labels this reproduces were written for 560, so before a draw the menu says what
     they said and after one it says what is on screen. */
  /* ── AS FAR AS THE VOLUME GOES ─────────────────────────────────────────────  2026-09-21
     Søren, on ηJump: "Things are just bigger in the human, so the maximum 12 µm across is too
     small". The six fixed levels stop at mip 2, which is minnie65's 32 nm and H01's 16. Every
     coarser level that still keeps one section (or a slab, where the host allows slabs) goes on
     top. See src/the_pad_reaches_the_coarsest_section.py. */
  try {
    var s0 = await UJ.emtiles.scaleAt(0, tracingSlabOk());
    var nLv = (s0 && s0.count) || 0, topMip = 0;
    for (var k = 0; k < sel.options.length; k++){
      var mk = parseInt(String(sel.options[k].value).split(":")[0], 10) || 0;
      if (mk > topMip) topMip = mk;
    }
    for (var m = topMip + 1; m < nLv; m++){
      var v = m + ":1";
      if ([].some.call(sel.options, function(o){ return o.value === v; })) continue;
      var sm = await UJ.emtiles.scaleAt(m, tracingSlabOk());
      if (!sm || !sm.scale || (sm.slab > 1 && !tracingSlabOk())) break;
      /* Only while the widest view is under 15 µm (at the menu's 560 px): H01's was 9, which is
         a third of a human pyramidal soma. µJump's, δJump's and λJump's already reach 18-22 µm and
         stay as they were; a 290 µm pad would be a map, not a place to trace. */
      var widest = 0;
      for (var q = 0; q < sel.options.length; q++){
        var pq = String(sel.options[q].value).split(":"), sq = await UJ.emtiles.scaleAt(parseInt(pq[0], 10) || 0, tracingSlabOk());
        if (sq && sq.scale) widest = Math.max(widest, 560 * sq.scale.resolution[0] / (parseFloat(pq[1]) || 1) / 1000);
      }
      if (widest >= 15) break;
      var op = document.createElement("option");
      op.value = v; op.textContent = "0 \u00b5m across \u2014 0 nm data";
      sel.insertBefore(op, sel.options[0]);
      /* ", slower to load" was a claim about minnie65's widest level; it is not the widest now. */
      [].forEach.call(sel.options, function(o){ o.textContent = o.textContent.replace(/, slower to load$/, ""); });
    }
    /* ── HALF SIZE ──────────────────────────────────────────────────────────  2026-09-22
       Søren, from a phone: "This is still too small to segment the cell, we need a larger view
       also". The widest level drawn at half size -- each 2x2 block of voxels one pixel, their
       mean -- wherever the widest view at 560 px is under 30 µm, which is every volume here.
       See src/the_pad_can_draw_half_size.py. */
    var wMip = 0;
    [].forEach.call(sel.options, function(o){
      var pp = String(o.value).split(":");
      if (parseFloat(pp[1] || 1) >= 1) wMip = Math.max(wMip, parseInt(pp[0], 10) || 0);
    });
    var hv = wMip + ":0.5";
    if (![].some.call(sel.options, function(o){ return o.value === hv; })){
      var sw = await UJ.emtiles.scaleAt(wMip, tracingSlabOk());
      if (sw && sw.scale && 560 * sw.scale.resolution[0] / 1000 < 30){
        var oh = document.createElement("option");
        oh.value = hv; oh.textContent = "0 \u00b5m across \u2014 0 nm data, drawn half size";
        oh.title = "Twice as much tissue: each pixel is the mean of 2\u00d72 voxels. Four times the chunks on the first draw.";
        sel.insertBefore(oh, sel.options[0]);
      }
    }
  } catch (_e){}
  var cv = document.getElementById("tracePad");
  var w = (cv && cv.width) || 560;
  var chunk0 = 0, chunk1 = 0, wide0 = -1;
  for (var i = 0; i < sel.options.length; i++){
    var o = sel.options[i], parts = String(o.value).split(":");
    var mip = parseInt(parts[0], 10) || 0, zoom = parseFloat(parts[1]) > 0 ? parseFloat(parts[1]) : 1;
    var got;
    try { got = await UJ.emtiles.scaleAt(mip, tracingSlabOk()); } catch (_e){ return false; }
    if (!got || !got.scale) return false;
    var nm = +got.scale.resolution[0].toFixed(2), um = w * got.scale.resolution[0] / zoom / 1000;
    /* 18, 9, 4.5, 2.2, 1.1, 0.6 — whole numbers stay whole, the rest keep one decimal, which is
       exactly how the hand-written labels were written. */
    var head = (um >= 10 ? Math.round(um) : Math.round(um * 10) / 10) + " \u00b5m"
             + (i === 0 ? " across" : "") + " \u2014 " + nm + " nm data"
             + (got.slab > 1 ? " (" + got.slab + "-section slab)" : "");
    o.textContent = o.textContent.replace(
      /* [\d.]+ FOR THE NANOMETRES TOO. `\d+` matches minnie65's 16 and 32 and Lee16's 4 and 8,
         and not V1DD's 19.4 — so on V1DD this replaced once, put a decimal into the string, and
         then never matched again. A relabel that runs on every draw has to be idempotent. */
      /^[\d.]+ \u00b5m( across)? \u2014 [\d.]+ nm data( \(\d+-section slab\))?/, head);
    try {
      var cs = got.scale.chunk_sizes && got.scale.chunk_sizes[0];
      /* The first two levels drawn 1:1 or closer -- not the half-size one on top, which is the
         same mip as the next and would make every volume look evenly chunked. */
      if (zoom >= 1){
        if (wide0 < 0){ wide0 = i; chunk0 = (cs && cs[0]) || 0; }
        else if (!chunk1) chunk1 = (cs && cs[0]) || 0;
      }
    } catch (_e){}
  }
  /* ", slower to load" IS A minnie65 FACT, AND IT IS CHECKED.
     There it is true: at 32 nm the chunks are 64 px wide where at 16 nm they are 128, so the
     widest view costs about three times as many fetches. Lee16 chunks 512 px at every scale, so
     its widest view is no slower than the next one and the warning would be a lie. */
  if (wide0 >= 0 && chunk0 && chunk1 && chunk0 >= chunk1)
    sel.options[wide0].textContent =
      sel.options[wide0].textContent.replace(/, slower to load$/, "");
  try { await padFineOffer(); } catch (_e){}
  return true;
}

/* ── OFFER THE DECODER ONLY WHERE IT WOULD DO SOMETHING ────────────────────────  2026-10-03
   Asked of core/emtiles.js rather than of the dataset row, because emtiles is the thing that
   dropped the levels and the only thing that knows a volume HAD any. On the sixty-seven volumes
   whose levels the browser can already read this leaves the label hidden and does nothing else.

   Hidden rather than absent once ticked: the tick stays on screen so it can be unticked, which is
   how somebody who tried the 16 nm level and found it too slow gets back to the fast one. */
async function padFineOffer(){
  var wrap = document.getElementById("tracePadFineWrap");
  if (!wrap) return false;
  var want = [];
  try { want = await UJ.emtiles.unreadableEncodings(); } catch (_e){ want = []; }
  var can = !!(window.UJ && UJ.jxl && UJ.jxl.supported());
  var offer = (PAD_FINE || (want.indexOf("jxl") >= 0)) && can;
  wrap.style.display = offer ? "flex" : "none";
  return offer;
}

/* The tick itself. Three things happen, in this order, and the order is the point: the decoder has
   to be UP before emtiles is reconfigured, because tracingDecoders() returns null until it is --
   reconfiguring first would quietly set no decoders and leave the menu unchanged, which looks
   exactly like the tick not working. */
async function padFineSet(on){
  var say = document.getElementById("tracePadFineSay");
  var box = document.getElementById("tracePadFine");
  var tell = function(t){ if (say) say.textContent = t || ""; };
  if (on){
    tell("Fetching the JPEG XL decoder (about 1.7 MB, once)\u2026");
    try { await UJ.jxl.start(); }
    catch (e){
      PAD_FINE = false; if (box) box.checked = false;
      tell("The decoder would not load: " + ((e && e.message) || e)
           + " \u2014 the pad is still on the levels it can read.");
      return false;
    }
  }
  PAD_FINE = !!on;
  try { UJ.emtiles.configure(tracingSources()); } catch (_e){}
  try { await padRelabelMips(); } catch (_e){}
  try { await padDraw(); } catch (_e){}
  tell(on
    ? "The finer levels are in the menu on the left. About 45 ms a chunk against 8, and a view is "
      + "around twenty chunks \u2014 decoded off the page\u2019s own thread, so nothing freezes."
    : "Back to the levels the browser reads itself.");
  return true;
}

/* ── WHAT THE TWO ID BOXES ARE CALLED HERE ─────────────────────────  2026-09-21
   UJ.cfg.tracing.idLabels = {nuc, root, nucNumeric, rootNumeric}. On χJump the first box holds a
   cell's key -- "cb2/htem/pc_0", not a number -- and the second a fragment. */
function tracingLabelIds(el){
  var L = null;
  try { L = UJ.cfg.tracing.idLabels; } catch (_e){ L = null; }
  if (!L) return;
  [["tracingNucId", L.nuc, L.nucNumeric], ["tracingRootId", L.root, L.rootNumeric]].forEach(function(t){
    var inp = el.querySelector("#" + t[0]);
    if (!inp) return;
    var lab = inp.parentNode && inp.parentNode.parentNode ? inp.parentNode.parentNode.querySelector("label") : null;
    if (t[1] && lab) lab.innerHTML = t[1];
    if (t[2] === false) inp.removeAttribute("inputmode");
  });
}
UJ.tracingcard = UJ.tracingcard || {};
/* ── FILL THE WRAPPER, THEN WIRE WHAT WAS FILLED ───────────────────  2026-09-20
   A host supplies an empty `<div class="card" id="tracingCard"></div>` wherever the card belongs
   in its layout, and this puts the card in it.

   IT WILL NOT OVERWRITE A WRAPPER THAT ALREADY HAS SOMETHING IN IT. A page still carrying its own
   copy of the markup keeps it — the module wires what is there instead of replacing it underneath
   somebody who has edited it. */
/* ── A DEFAULT LOOK FOR THE LINK BOX ─────────────────────────────────────────  2026-09-22
   First in <head>, so any page's own textarea rule wins over it; ωJump has none, and showed the
   browser's bare white box. See src/the_card_styles_its_own_link_box.py. */
function tracingCardDefaultStyle(){
  if (document.getElementById("tracingCardDefaults")) return;
  var st = document.createElement("style");
  st.id = "tracingCardDefaults";
  st.textContent = "textarea{width:100%;box-sizing:border-box;min-height:64px;resize:vertical;"
    + "background:var(--bg);color:var(--ink);border:1px solid var(--line);border-radius:8px;"
    + "padding:9px 11px;font-family:var(--mono,ui-monospace,monospace);font-size:12px}";
  var head = document.head || document.documentElement;
  head.insertBefore(st, head.firstChild);
}
UJ.tracingcard.mount = function(el){
  try { tracingCardDefaultStyle(); } catch (_e){}
  el = el || document.getElementById("tracingCard");
  if (el && !el.firstElementChild) {
    try { el.innerHTML = tracingCardHtml(); }
    catch (e){ try { console.warn("tracingcard: mount", e); } catch (_c){} return false; }
    /* Only what this module built is trimmed — see padTrimForHost's header. */
    try { padTrimForHost(el); } catch (_e){}
    try { tracingLabelIds(el); } catch (_e){}
  }
  var ok = UJ.tracingcard.wire();
  /* AFTER wiring, and not awaited. The menu's listener is already on by then, so a relabel cannot
     race it, and the first scale fetch must not hold up a card that is otherwise ready. */
  try { padRelabelMips(); } catch (_e){}
  return ok;
};
/* ── THE VOLUME CHANGES UNDER THE CARD (ωJump's menu) ───────────────  2026-09-21
   Two calls, in order: datasetChanging() while the OLD volume is still what scope() returns -- the
   pad closes and its work is saved as a draft under that volume's key -- then, once the host has
   switched, datasetChanged(), which points the readers at the new volume and reads its lists. */
UJ.tracingcard.datasetChanging = function(){
  try {
    var wrap = document.getElementById("tracePadWrap");
    if (wrap && wrap.style.display !== "none"){
      var close = document.getElementById("tracePadClose");
      if (close) close.click();
    }
  } catch (_e){}
  return true;
};
UJ.tracingcard.datasetChanged = function(){
  PAD = null; PAD_VIEW = null; PAD_CENTRE = null;
  TRACING_DRAFT_ID = "";
  ["tracingNucId", "tracingRootId", "tracingCellAt", "tracingX", "tracingY", "tracingZ"].forEach(function(id){
    var e = document.getElementById(id); if (e) e.value = "";
  });
  try { TRACING_POS_AUTO = ""; } catch (_e){}
  var src = tracingSources();
  try { UJ.emtiles.configure(src); } catch (_e){}
  try { if (src.seg || src.nuc) UJ.segread.configure(src); } catch (_e){}
  try { if (UJ.segpaint && (src.seg || src.nuc)) UJ.segpaint.configure(src); } catch (_e){}
  TRACING_SHARED = []; TRACING_INDEX_AT = 0; DRAFT_SERVER = []; DRAFT_SERVER_AT = 0;
  try { tracingRenderList(); } catch (_e){}
  try { draftRender(); } catch (_e){}
  try { tracingIndexSoon(); } catch (_e){}
  try { draftServerSoon(true); } catch (_e){}
  try { padRelabelMips(); } catch (_e){}
  try { padSegTickSync(); } catch (_e){}
  return true;
};
UJ.tracingcard.wire = function(){
  if (UJ.tracingcard._wired) return false;
  var padEl = document.getElementById("tracePad"),
      typeEl = document.getElementById("tracingType");
  if (!padEl && !typeEl) return false;        // the card is not on the page (yet)
  UJ.tracingcard._wired = true;
  try { wirePad(); } catch (e){ try { console.warn("tracingcard: wirePad", e); } catch (_c){} }
  try { wireTracing(); } catch (e){ try { console.warn("tracingcard: wireTracing", e); } catch (_c){} }
  return true;
};
if (typeof document !== "undefined"){
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", function(){ UJ.tracingcard.mount(); });
  else UJ.tracingcard.mount();
}
