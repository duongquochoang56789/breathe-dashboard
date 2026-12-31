"use strict";

/* Breathe × My Map OS — Native Spatial Mind Map View (#map) */
const MAP_UI_KEY = "breathe.map.ui.v1";

function loadMapUiPrefs() {
  try {
    const raw = JSON.parse(localStorage.getItem(MAP_UI_KEY) || "{}");
    return {
      skin: ["breathe", "original", "dark"].includes(raw.skin) ? raw.skin : "breathe",
      minimapCollapsed: Boolean(raw.minimapCollapsed)
    };
  } catch {
    return { skin: "breathe", minimapCollapsed: false };
  }
}
function saveMapUiPrefs() {
  try {
    localStorage.setItem(MAP_UI_KEY, JSON.stringify({
      skin: mapUi.skin,
      minimapCollapsed: mapUi.minimapCollapsed
    }));
  } catch {}
}

const mapUi = {
  selectedId: "root",
  collapsed: new Set(),
  isolateId: null,
  focusMode: false,
  filter: "all",
  zoom: 0.9,
  tx: 60,
  ty: 80,
  inspectorOpen: false,
  fullscreen: false,
  ...loadMapUiPrefs(),
  mounted: false,
  initializedView: false
};

let mapRootTree = null;
let mapLayout = new Map();
let mapDomNodes = new Map();
let mapDomEdges = new Map();
let mapNodeMeta = new Map();
let mapBounds = { minX: 0, minY: 0, maxX: 900, maxY: 700 };
let mapDrag = { active: false, startX: 0, startY: 0, tx: 0, ty: 0, moved: false };
let mapResizeTimer = null;

function escapeMapHtml(value) {
  return text ? text(value) : String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/* Pure data mapper: converts real Breathe planner/flow into the 4-level Map tree */
function buildBreatheMapTree(plannerState, flowState, ctx) {
  const planner = plannerState || { goals: [], tasks: [], habits: [], moods: {}, vision: [] };
  const flowData = flowState || { log: [] };
  const c = ctx || {};
  const areasList = c.lifeAreas || (typeof lifeAreas !== "undefined" ? lifeAreas : [
    "Sự nghiệp", "Tài chính", "Sức khỏe thể chất", "Mối quan hệ", "Phát triển bản thân",
    "Sức khỏe tinh thần", "Giải trí & Học tập", "Môi trường sống", "Đóng góp cộng đồng", "Tâm linh & Giá trị"
  ]);
  const colorsList = c.areaColors || (typeof areaColors !== "undefined" ? areaColors : [
    "#88b89c", "#dec090", "#f1a6a2", "#92c9c7", "#829bd3",
    "#c0aedc", "#e5bc9b", "#9abb88", "#e3ce8c", "#88b1bf"
  ]);
  const resolveArea = c.areaFor || (typeof areaFor === "function" ? areaFor : (g =>
    g.area || (areasList.includes(g.category) ? g.category : areasList[0])
  ));
  const isGoalDone = c.completedGoal || (typeof completedGoal === "function" ? completedGoal : (g =>
    Array.isArray(g.steps) && g.steps.length > 0 && g.steps.every(s => s.done)
  ));
  const getWeekKeys = c.weekKeys || (typeof weekKeys === "function" ? weekKeys : () => []);
  const streakFn = c.habitStreak || (typeof habitStreak === "function" ? habitStreak : (() => 0));
  const stageFn = c.habitStage || (typeof habitStage === "function" ? habitStage : (() => "seed"));
  const stageNames = c.stageLabels || (typeof stageLabels !== "undefined" ? stageLabels : {
    seed: "Hạt giống", sprout: "Mầm non", bud: "Nụ hoa", bloom: "Nở rộ"
  });
  const focusDay = c.localDay || (typeof localDay === "function" ? localDay() : "");
  const weekDates = getWeekKeys() || [];

  const goals = Array.isArray(planner.goals) ? planner.goals : [];
  const tasks = Array.isArray(planner.tasks) ? planner.tasks : [];
  const habits = Array.isArray(planner.habits) ? planner.habits : [];
  const goalIds = new Set(goals.map(g => g.id));

  const tasksByGoal = new Map();
  const unlinkedTasks = [];
  for (const task of tasks) {
    if (task.goalId && goalIds.has(task.goalId)) {
      if (!tasksByGoal.has(task.goalId)) tasksByGoal.set(task.goalId, []);
      tasksByGoal.get(task.goalId).push(task);
    } else {
      unlinkedTasks.push(task);
    }
  }

  const areas = [];
  let completedGoalsCount = 0;

  areasList.forEach((areaName, idx) => {
    const areaGoals = goals.filter(g => resolveArea(g) === areaName);
    if (!areaGoals.length) return;
    const goalNodes = areaGoals.map(g => {
      const steps = Array.isArray(g.steps) ? g.steps : [];
      const linkedTasks = tasksByGoal.get(g.id) || [];
      const stepsDone = steps.filter(s => s.done).length;
      const tasksDone = linkedTasks.filter(t => t.done).length;
      const done = steps.length > 0
        ? Boolean(isGoalDone(g))
        : (linkedTasks.length > 0 ? linkedTasks.every(t => t.done) : false);
      if (done) completedGoalsCount++;

      const children = [];
      for (const s of steps) {
        children.push({
          id: `step-${g.id}-${s.id}`,
          type: "step",
          refId: s.id,
          parentGoalId: g.id,
          title: s.title || "Bước chưa đặt tên",
          area: areaName,
          color: colorsList[idx] || "#17705b",
          done: Boolean(s.done),
          children: []
        });
      }
      for (const t of linkedTasks) {
        children.push({
          id: `task-${t.id}`,
          type: "task",
          refId: t.id,
          parentGoalId: g.id,
          title: t.title || "Việc chưa đặt tên",
          area: areaName,
          color: colorsList[idx] || "#17705b",
          done: Boolean(t.done),
          date: t.date || "",
          children: []
        });
      }

      const progress = steps.length > 0
        ? { done: stepsDone, total: steps.length }
        : (linkedTasks.length > 0 ? { done: tasksDone, total: linkedTasks.length } : { done: 0, total: 0 });

      return {
        id: `goal-${g.id}`,
        type: "goal",
        refId: g.id,
        title: g.title || "Mục tiêu chưa đặt tên",
        area: areaName,
        areaIndex: idx,
        color: colorsList[idx] || "#17705b",
        done,
        due: g.due || "",
        note: g.note || "",
        category: g.category || "",
        progress,
        stepsCount: steps.length,
        linkedTasksCount: linkedTasks.length,
        children
      };
    });

    areas.push({
      id: `area-${idx}`,
      type: "area",
      area: areaName,
      areaIndex: idx,
      title: areaName,
      color: colorsList[idx] || "#17705b",
      goalCount: goalNodes.length,
      children: goalNodes
    });
  });

  if (unlinkedTasks.length) {
    areas.push({
      id: "area-unlinked",
      type: "area",
      area: "Việc độc lập",
      areaIndex: -1,
      title: "Việc độc lập",
      color: "#6fa89c",
      goalCount: unlinkedTasks.length,
      children: unlinkedTasks.map(t => ({
        id: `task-${t.id}`,
        type: "task",
        refId: t.id,
        parentGoalId: "",
        title: t.title || "Việc chưa đặt tên",
        area: "Việc độc lập",
        color: "#6fa89c",
        done: Boolean(t.done),
        date: t.date || "",
        children: []
      }))
    });
  }

  let maxStreak = 0;
  if (habits.length) {
    const habitNodes = habits.map(h => {
      const weekCount = weekDates.filter(d => h.dates && h.dates[d]).length;
      const streak = streakFn(h, weekDates);
      if (streak > maxStreak) maxStreak = streak;
      const stageKey = stageFn(weekCount);
      return {
        id: `habit-${h.id}`,
        type: "habit",
        refId: h.id,
        title: h.title || "Thói quen chưa đặt tên",
        area: "Vườn thói quen",
        color: "#76b39d",
        weekCount,
        streak,
        stageKey,
        stageLabel: stageNames[stageKey] || "Hạt giống",
        children: []
      };
    });
    areas.push({
      id: "area-habits",
      type: "area",
      area: "Vườn thói quen",
      areaIndex: -2,
      title: "Vườn thói quen",
      color: "#76b39d",
      goalCount: habitNodes.length,
      children: habitNodes
    });
  }

  const isEmpty = goals.length === 0 && tasks.length === 0 && habits.length === 0;
  if (isEmpty) {
    for (const [idx, name] of [[0, "Sự nghiệp"], [2, "Sức khỏe thể chất"], [1, "Tài chính"], [5, "Sức khỏe tinh thần"]]) {
      areas.push({
        id: `starter-${idx}`,
        type: "area",
        area: name,
        areaIndex: idx,
        title: name,
        color: colorsList[idx] || "#17705b",
        goalCount: 0,
        isStarter: true,
        children: []
      });
    }
  }

  const tasksDone = tasks.filter(t => t.done).length;
  const rootTitle = `${planner.displayName || "Breathe"} · 2027`;

  return {
    id: "root",
    type: "root",
    title: rootTitle,
    isEmpty,
    rollup: {
      goalsCount: goals.length,
      completedGoals: completedGoalsCount,
      tasksDone,
      tasksTotal: tasks.length,
      habitsCount: habits.length,
      maxStreak,
      areasCount: isEmpty ? 0 : areas.length,
      focusDay,
      focusLogCount: Array.isArray(flowData.log) ? flowData.log.length : 0
    },
    children: areas
  };
}

/* Tree navigation helpers */
function mapWalk(node, fn, parent = null, depth = 0, ancestors = []) {
  fn(node, parent, depth, ancestors);
  if (node.children) {
    for (const child of node.children) {
      mapWalk(child, fn, node, depth + 1, [...ancestors, node]);
    }
  }
}

function mapFindNode(id, root = mapRootTree, parent = null, ancestors = []) {
  if (!root) return null;
  if (root.id === id) return { node: root, parent, ancestors };
  if (root.children) {
    for (const child of root.children) {
      const found = mapFindNode(id, child, root, [...ancestors, root]);
      if (found) return found;
    }
  }
  return null;
}

function mapActiveRoot() {
  if (mapUi.isolateId && mapRootTree) {
    const f = mapFindNode(mapUi.isolateId, mapRootTree);
    if (f && f.node.id !== "root") return f.node;
  }
  return mapRootTree;
}

function mapHiddenCount(node) {
  if (!node.children || !node.children.length) return 0;
  let count = 0;
  for (const child of node.children) count += 1 + mapHiddenCount(child);
  return count;
}

function mapAreaOf(node, ancestors = []) {
  if (node.area) return node.area;
  for (let i = ancestors.length - 1; i >= 0; i--) {
    if (ancestors[i].area) return ancestors[i].area;
  }
  return "Breathe";
}

function mapNodeColor(node, ancestors = []) {
  if (node.type === "root") return "#17705b";
  if (node.color) return node.color;
  const areaName = mapAreaOf(node, ancestors);
  if (areaName === "Việc độc lập") return "#6fa89c";
  if (areaName === "Vườn thói quen") return "#76b39d";
  const idx = (typeof lifeAreas !== "undefined" ? lifeAreas : []).indexOf(areaName);
  const colors = typeof areaColors !== "undefined" ? areaColors : [];
  return colors[idx] || "#17705b";
}

function mapNodeWidth(node) {
  if (node.type === "root") return 230;
  if (node.type === "area") return 200;
  if (node.type === "goal") return 218;
  return 206;
}
function mapNodeHeight(node) {
  if (node.type === "root") return 78;
  if (node.type === "area") return 66;
  if (node.type === "goal") return 68;
  return 58;
}

function mapLevelTag(node) {
  if (node.type === "root") return "Gốc · Breathe 2027";
  if (node.type === "area") return node.isStarter ? "Lĩnh vực (trống)" : "L0 · Lĩnh vực";
  if (node.type === "goal") return "L1 · Mục tiêu";
  if (node.type === "step") return "L2 · Mốc bước";
  if (node.type === "habit") return "L2 · Thói quen";
  return "L2 · Công việc";
}

function mapCountOpenTasks(node) {
  let open = 0;
  mapWalk(node, n => {
    if (n.type === "task" && !n.done) open++;
  });
  return open;
}

/* Filter logic */
function mapMatchesFilter(node, todayKey) {
  if (mapUi.filter === "all") return true;
  if (mapUi.filter === "open") return node.type === "task" && !node.done;
  if (mapUi.filter === "done") return (node.type === "task" || node.type === "step") && node.done;
  if (mapUi.filter === "habits") return node.type === "habit";
  if (mapUi.filter === "today") return node.type === "task" && node.date === todayKey;
  return true;
}

function mapSubtreeHasMatch(node, todayKey, root) {
  if (!node.children || !node.children.length) return mapMatchesFilter(node, todayKey);
  let found = mapMatchesFilter(node, todayKey);
  for (const ch of node.children) {
    if (mapSubtreeHasMatch(ch, todayKey, root)) { found = true; break; }
  }
  return found;
}

function mapIsDimmedByFocus(nodeId, rootTree) {
  if (!mapUi.focusMode || !mapUi.selectedId) return false;
  const sel = mapFindNode(mapUi.selectedId, rootTree);
  const cur = mapFindNode(nodeId, rootTree);
  if (!sel || !cur) return false;
  const curAnc = new Set(cur.ancestors.map(a => a.id).concat(cur.node.id));
  if (curAnc.has(mapUi.selectedId)) return false; // selected or descendant
  const selAnc = sel.ancestors.map(a => a.id);
  if (selAnc.includes(nodeId)) return false; // ancestor
  // Keep direct children of selected's parent's sibling branch? No, standard focus = ancestor path + descendants.
  return true;
}

function mapIsDimmedByFilter(node, rootTree, todayKey) {
  if (mapUi.filter === "all") return false;
  if (mapMatchesFilter(node, todayKey)) return false;
  if (node.type === "root") return false;
  if (node.type === "area" || node.type === "goal") {
    if (mapSubtreeHasMatch(node, todayKey, rootTree)) return false;
  }
  return true;
}

/* Layout engine */
function mapComputeVisibleTree(node, depth, parentId, area, out) {
  const nw = mapNodeWidth(node);
  const nh = mapNodeHeight(node);
  const hasChildren = !!(node.children && node.children.length);
  const isCollapsed = mapUi.collapsed.has(node.id);
  const childEntries = [];
  if (hasChildren && !isCollapsed) {
    const nextArea = node.area || area;
    for (const child of node.children) {
      childEntries.push(mapComputeVisibleTree(child, depth + 1, node.id, nextArea, out));
    }
  }
  const gapY = 20;
  let subtreeH = nh;
  if (childEntries.length) {
    const total = childEntries.reduce((sum, c) => sum + c.subtreeH, 0) + gapY * (childEntries.length - 1);
    subtreeH = Math.max(nh, total);
  }
  const entry = { node, depth, parentId, area, nw, nh, subtreeH, children: childEntries, offsetY: 0 };
  out.push(entry);
  return entry;
}

function mapAssignCoords(entry, colX, out) {
  const x = colX[entry.depth] || 0;
  if (!entry.children.length) {
    entry.y = entry.offsetY;
  } else {
    const gapY = 20;
    const childrenTotal = entry.children.reduce((sum, c) => sum + c.subtreeH, 0) + gapY * (entry.children.length - 1);
    let curY = entry.offsetY + (entry.subtreeH - childrenTotal) / 2;
    for (const ch of entry.children) {
      ch.offsetY = curY;
      curY += ch.subtreeH + gapY;
    }
    const firstC = entry.children[0];
    const lastC = entry.children[entry.children.length - 1];
    const centerChildY = (firstC.y + (lastC.y + lastC.nh)) / 2;
    entry.y = centerChildY - entry.nh / 2;
  }
  out.push({ entry, x, y: entry.y });
  for (const ch of entry.children) mapAssignCoords(ch, colX, out);
}

function mapComputeLayout(rootTree) {
  mapLayout = new Map();
  const allEntries = [];
  const rootNode = mapActiveRoot();
  const rootArea = rootNode.area || "Breathe";
  const rootEntry = mapComputeVisibleTree(rootNode, 0, null, rootArea, allEntries);

  const maxDepth = Math.max(0, ...allEntries.map(e => e.depth));
  const colW = new Array(maxDepth + 1).fill(0);
  for (const e of allEntries) colW[e.depth] = Math.max(colW[e.depth], e.nw);
  const gapX = 66;
  const colX = [0];
  for (let d = 1; d <= maxDepth; d++) colX[d] = colX[d - 1] + colW[d - 1] + gapX;

  const positioned = [];
  mapAssignCoords(rootEntry, colX, positioned);

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const { entry, x, y } of positioned) {
    mapLayout.set(entry.node.id, {
      node: entry.node,
      parentId: entry.parentId,
      depth: entry.depth,
      area: entry.area,
      x, y,
      w: entry.nw,
      h: entry.nh
    });
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x + entry.nw);
    maxY = Math.max(maxY, y + entry.nh);
  }
  const pad = 70;
  mapBounds = { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
}

/* Screen & lifecycle */
function mapScreen() {
  const skin = mapUi.skin || "breathe";
  return `<div id="breathe-map-app" data-skin="${escapeMapHtml(skin)}" aria-label="Bản đồ sống Breathe">
    <div class="map-toolbar">
      <div class="map-brand-chip">
        <div class="map-brand-mark">M</div>
        <span class="map-brand-label">Bản đồ sống</span>
      </div>
      <div class="map-search-wrap">
        <span class="map-search-icon" aria-hidden="true">🔍</span>
        <input id="mapSearch" class="map-search-input" type="text" placeholder="Tìm mục tiêu, việc, thói quen…" autocomplete="off" aria-label="Tìm kiếm trên bản đồ">
        <span class="map-search-kbd">⌘K</span>
        <div id="mapSearchResults" class="map-search-results" hidden></div>
      </div>
      <div class="map-toolbar-right">
        <button type="button" class="m-btn" id="mapBtnCollapse" title="Thu gọn về cấp lĩnh vực">Thu gọn L1</button>
        <button type="button" class="m-btn" id="mapBtnExpand" title="Mở toàn bộ nhánh">Mở hết</button>
        <button type="button" class="m-btn" id="mapBtnFocus" title="Làm mờ nhánh không liên quan (z)">🎯 Focus</button>
        <button type="button" class="m-btn" id="mapBtnIsolate" title="Cô lập nhánh đang chọn thành gốc tạm (Esc thoát)">🔭 Cô lập</button>
        <button type="button" class="m-btn" id="mapBtnFullscreen" title="Mở toàn màn hình (f)">⛶</button>
        <button type="button" class="m-btn m-primary" id="mapBtnDeep" title="Chuyển sang đồng hồ tập trung ở mục đang chọn">▶ Tập trung</button>
        <div class="map-skin-switch" role="group" aria-label="Tông giao diện bản đồ">
          <button type="button" data-map-skin="breathe" class="${skin === "breathe" ? "is-active" : ""}" title="Breathe Biển">🌊 Biển</button>
          <button type="button" data-map-skin="original" class="${skin === "original" ? "is-active" : ""}" title="My Map OS gốc">🗺 Gốc</button>
          <button type="button" data-map-skin="dark" class="${skin === "dark" ? "is-active" : ""}" title="Deep Tide ban tối">🌙 Tối</button>
        </div>
      </div>
    </div>

    <div class="map-subbar">
      <div class="map-filters" id="mapFilters" role="group" aria-label="Lọc nhanh bản đồ">
        <button type="button" class="map-pill is-active" data-map-filter="all">Tất cả</button>
        <button type="button" class="map-pill" data-map-filter="open">Việc đang mở</button>
        <button type="button" class="map-pill" data-map-filter="today">📅 Hôm nay</button>
        <button type="button" class="map-pill" data-map-filter="habits">🌱 Thói quen</button>
        <button type="button" class="map-pill" data-map-filter="done">✅ Đã xong</button>
      </div>
      <div class="map-breadcrumbs" id="mapBreadcrumbs">Breathe · 2027</div>
    </div>

    <div class="map-empty-banner" id="mapEmptyBanner" hidden>
      <span>Bản đồ đang trống — gieo mục tiêu đầu tiên hoặc nạp bộ dữ liệu mẫu để trải nghiệm ngay.</span>
      <div class="map-empty-actions">
        <button type="button" class="m-btn m-primary" id="mapEmptyAddGoal">+ Mục tiêu đầu tiên</button>
        <button type="button" class="m-btn" id="mapEmptySeed">✨ Nạp dữ liệu mẫu 2027</button>
      </div>
    </div>

    <div class="map-stage">
      <div id="mapIsolateBanner" class="map-isolate-banner" hidden>
        <span id="mapIsolateText">Đang cô lập nhánh</span>
        <button type="button" id="mapBtnExitIsolate">Thoát cô lập (Esc)</button>
      </div>

      <div id="mapViewport" class="map-viewport">
        <div id="mapWorld" class="map-world">
          <svg id="mapEdgesLayer" class="map-edges-layer"></svg>
          <div id="mapNodesLayer" class="map-nodes-layer"></div>
        </div>
      </div>

      <div class="map-nav-pad" role="group" aria-label="Điều hướng bản đồ">
        <button type="button" class="m-btn m-icon" id="mapBtnNavParent" title="Lùi ra nhánh cha (←)">←</button>
        <button type="button" class="m-btn m-icon" id="mapBtnNavPrev" title="Mục phía trên cùng cấp (↑)">↑</button>
        <button type="button" class="map-nav-pos" id="mapNavPos" title="Căn giữa mục đang chọn">Gốc</button>
        <button type="button" class="m-btn m-icon" id="mapBtnNavNext" title="Mục phía dưới cùng cấp (↓)">↓</button>
        <button type="button" class="m-btn m-icon" id="mapBtnNavChild" title="Vào nhánh con (→)">→</button>
      </div>

      <aside class="map-minimap" id="mapMinimapBox" aria-label="Minimap">
        <div class="map-minimap-head">
          <span>Minimap</span>
          <button type="button" class="map-minimap-toggle" id="mapBtnMinimapToggle" title="Ẩn / Hiện Minimap (m)" aria-label="Ẩn hiện Minimap">−</button>
        </div>
        <svg id="mapMinimapSvg" class="map-minimap-svg" viewBox="0 0 160 104" preserveAspectRatio="xMidYMid meet"></svg>
      </aside>

      <div class="map-cockpit" id="mapCockpit" title="Chỉ số sống từ Breathe">
        <span class="map-cockpit-item"><i class="map-cockpit-dot"></i> Việc đang mở: <b id="mapCockpitOpen">0</b></span>
        <span class="map-cockpit-sep"></span>
        <span class="map-cockpit-item">🌱 Chuỗi tốt nhất: <b id="mapCockpitStreak">0 ngày</b></span>
        <span class="map-cockpit-sep"></span>
        <span class="map-cockpit-item">⏱ Tập trung hôm nay: <b id="mapCockpitFocus">0p</b></span>
        <span class="map-cockpit-sep"></span>
        <span class="map-cockpit-item">🌊 Cảm xúc: <b id="mapCockpitMood">Chưa ghi</b></span>
      </div>

      <div class="map-zoom-bar" role="group" aria-label="Thu phóng bản đồ">
        <button type="button" class="m-btn m-icon" id="mapBtnZoomOut" title="Thu nhỏ">−</button>
        <span class="map-zoom-pct" id="mapZoomPct">100%</span>
        <button type="button" class="m-btn m-icon" id="mapBtnZoomIn" title="Phóng to">+</button>
        <button type="button" class="m-btn" id="mapBtnFit" title="Căn vừa màn hình (0)">Fit View</button>
      </div>

      <aside class="map-inspector" id="mapInspector" aria-label="Chi tiết mục bản đồ">
        <div class="map-insp-head">
          <div class="map-insp-top">
            <span class="map-insp-chip" id="mapInspChip">Chi tiết</span>
            <button type="button" class="m-btn m-icon" id="mapBtnCloseInsp" title="Đóng (Esc)" aria-label="Đóng chi tiết">✕</button>
          </div>
          <h2 class="map-insp-title" id="mapInspTitle">Breathe · 2027</h2>
          <div class="map-insp-meta" id="mapInspMeta"></div>
          <div class="map-insp-cta" id="mapInspCta"></div>
        </div>
        <div class="map-insp-body" id="mapInspBody"></div>
        <div class="map-insp-foot">
          <span>Space đóng/mở nhánh · ← ↑ ↓ → di chuyển</span>
          <span>f toàn màn hình</span>
        </div>
      </aside>
    </div>
  </div>`;
}

function mapEl(sel) {
  return document.querySelector(sel);
}

function mapApplyTransform() {
  const worldEl = mapEl("#mapWorld");
  if (!worldEl) return;
  worldEl.style.transform = `translate3d(${mapUi.tx}px, ${mapUi.ty}px, 0) scale(${mapUi.zoom})`;
  const pct = mapEl("#mapZoomPct");
  if (pct) pct.textContent = `${Math.round(mapUi.zoom * 100)}%`;
  mapRenderMinimap();
}

function mapCenterOnNode(id, zoomOverride = null) {
  const info = mapLayout.get(id);
  const vp = mapEl("#mapViewport");
  if (!info || !vp) return;
  const vw = vp.clientWidth;
  const vh = vp.clientHeight;
  const padRight = mapUi.inspectorOpen && vw > 760 ? 360 : 0;
  const availW = Math.max(260, vw - padRight);
  mapUi.zoom = zoomOverride !== null ? zoomOverride : Math.max(mapUi.zoom, 0.86);
  const cx = info.x + info.w / 2;
  const cy = info.y + info.h / 2;
  mapUi.tx = availW / 2 - cx * mapUi.zoom;
  mapUi.ty = vh / 2 - cy * mapUi.zoom;
  const worldEl = mapEl("#mapWorld");
  if (worldEl) {
    worldEl.style.transition = "transform .32s cubic-bezier(.22,1,.36,1)";
    setTimeout(() => { if (worldEl.isConnected) worldEl.style.transition = ""; }, 340);
  }
  mapApplyTransform();
}

function mapFitView(animate = true) {
  const vp = mapEl("#mapViewport");
  if (!vp || !mapRootTree) return;
  mapComputeLayout(mapRootTree);
  const vw = vp.clientWidth || 1000;
  const vh = vp.clientHeight || 600;
  const bw = Math.max(200, mapBounds.maxX - mapBounds.minX);
  const bh = Math.max(150, mapBounds.maxY - mapBounds.minY);
  const padRight = mapUi.inspectorOpen && vw > 760 ? 365 : 24;
  const padLeft = vw > 900 ? 26 : 14;
  const padTop = 48;
  const padBottom = 78;
  const availW = Math.max(240, vw - padLeft - padRight);
  const availH = Math.max(180, vh - padTop - padBottom);
  const scale = Math.min(1.04, Math.max(0.36, Math.min(availW / bw, availH / bh)));
  mapUi.zoom = Number(scale.toFixed(2));
  mapUi.tx = padLeft - mapBounds.minX * mapUi.zoom + (availW - bw * mapUi.zoom) / 2;
  mapUi.ty = padTop - mapBounds.minY * mapUi.zoom + (availH - bh * mapUi.zoom) / 2;
  const worldEl = mapEl("#mapWorld");
  if (animate && worldEl) {
    worldEl.style.transition = "transform .32s cubic-bezier(.22,1,.36,1)";
    setTimeout(() => { if (worldEl.isConnected) worldEl.style.transition = ""; }, 340);
  }
  mapApplyTransform();
}

function mapRenderMinimap() {
  if (mapUi.minimapCollapsed) return;
  const svgEl = mapEl("#mapMinimapSvg");
  const vp = mapEl("#mapViewport");
  if (!svgEl || !vp) return;
  const W = 160, H = 104, pad = 10;
  const bw = Math.max(1, mapBounds.maxX - mapBounds.minX);
  const bh = Math.max(1, mapBounds.maxY - mapBounds.minY);
  const scale = Math.min((W - pad * 2) / bw, (H - pad * 2) / bh);
  const ox = pad + ((W - pad * 2) - bw * scale) / 2 - mapBounds.minX * scale;
  const oy = pad + ((H - pad * 2) - bh * scale) / 2 - mapBounds.minY * scale;

  const vw = vp.clientWidth || 1000;
  const vh = vp.clientHeight || 600;
  const wx1 = -mapUi.tx / mapUi.zoom;
  const wy1 = -mapUi.ty / mapUi.zoom;
  const wx2 = (vw - mapUi.tx) / mapUi.zoom;
  const wy2 = (vh - mapUi.ty) / mapUi.zoom;
  const rx = ox + wx1 * scale;
  const ry = oy + wy1 * scale;
  const rw = (wx2 - wx1) * scale;
  const rh = (wy2 - wy1) * scale;

  let out = `<rect x="${rx.toFixed(1)}" y="${ry.toFixed(1)}" width="${Math.max(4, rw).toFixed(1)}" height="${Math.max(4, rh).toFixed(1)}" rx="3" fill="rgba(23,112,91,0.12)" stroke="currentColor" stroke-opacity="0.5" stroke-width="1"/>`;
  for (const [id, info] of mapLayout) {
    const color = mapNodeColor(info.node);
    const x = ox + info.x * scale;
    const y = oy + info.y * scale;
    const w = Math.max(4, info.w * scale);
    const h = Math.max(2.8, info.h * scale);
    const isSel = id === mapUi.selectedId;
    out += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="1.8" fill="${color}" opacity="${isSel ? 1 : 0.78}" stroke="${isSel ? "currentColor" : "none"}" stroke-width="${isSel ? 1.2 : 0}"/>`;
  }
  svgEl.innerHTML = out;
}

function mapUpdateCockpit() {
  if (!mapRootTree) return;
  const openEl = mapEl("#mapCockpitOpen");
  const streakEl = mapEl("#mapCockpitStreak");
  const focusEl = mapEl("#mapCockpitFocus");
  const moodEl = mapEl("#mapCockpitMood");
  const today = typeof localDay === "function" ? localDay() : "";
  const openCount = typeof state !== "undefined" && Array.isArray(state.tasks) ? state.tasks.filter(t => !t.done).length : 0;
  const maxStreak = mapRootTree.rollup?.maxStreak || 0;
  const focusSec = typeof flow !== "undefined" && Array.isArray(flow?.log)
    ? flow.log.filter(l => l.day === today).reduce((sum, l) => sum + (Number(l.seconds) || 0), 0)
    : 0;
  const moodVal = typeof state !== "undefined" && state.moods
    ? (state.moods[typeof selectedDate !== "undefined" ? selectedDate : today] || "Chưa ghi")
    : "Chưa ghi";

  if (openEl) openEl.textContent = String(openCount);
  if (streakEl) streakEl.textContent = `${maxStreak} ngày`;
  if (focusEl) focusEl.textContent = `${Math.floor(focusSec / 60)}p`;
  if (moodEl) moodEl.textContent = moodVal;
}

function mapUpdateBreadcrumbs() {
  const el = mapEl("#mapBreadcrumbs");
  if (!el || !mapRootTree) return;
  const targetId = mapUi.selectedId || "root";
  const found = mapFindNode(targetId, mapRootTree);
  if (!found) {
    el.textContent = mapRootTree.title;
    return;
  }
  const chain = [...found.ancestors, found.node].map(n => n.title);
  el.textContent = chain.slice(-3).join("  ›  ");
}

function mapUpdateNavButtons() {
  const pos = mapEl("#mapNavPos");
  if (!pos) return;
  const depth = mapUi.selectedId && mapLayout.has(mapUi.selectedId) ? mapLayout.get(mapUi.selectedId).depth : 0;
  pos.textContent = depth === 0 ? "Gốc" : `L${Math.max(0, depth - 1)}`;
}

function mapUpdateIsolateBanner() {
  const banner = mapEl("#mapIsolateBanner");
  const textEl = mapEl("#mapIsolateText");
  if (!banner) return;
  if (mapUi.isolateId && mapRootTree) {
    const f = mapFindNode(mapUi.isolateId, mapRootTree);
    if (f && f.node.id !== "root") {
      banner.hidden = false;
      if (textEl) textEl.textContent = `🔭 Đang cô lập: ${f.node.title}`;
      return;
    }
    mapUi.isolateId = null;
  }
  banner.hidden = true;
}

function mapUpdateEmptyBanner() {
  const banner = mapEl("#mapEmptyBanner");
  if (!banner || !mapRootTree) return;
  banner.hidden = !mapRootTree.isEmpty;
}

function mapEdgeD(x1, y1, x2, y2) {
  const dx = Math.max(32, (x2 - x1) * 0.48);
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}

function mapRenderAll() {
  if (!mapUi.mounted) return;
  const worldEl = mapEl("#mapWorld");
  const edgesEl = mapEl("#mapEdgesLayer");
  const nodesEl = mapEl("#mapNodesLayer");
  if (!worldEl || !edgesEl || !nodesEl || !mapRootTree) return;

  mapComputeLayout(mapRootTree);
  const today = typeof localDay === "function" ? localDay() : "";
  const ns = "http://www.w3.org/2000/svg";

  // Reconcile selection/isolate if item was deleted elsewhere
  if (mapUi.selectedId && mapUi.selectedId !== "root" && !mapFindNode(mapUi.selectedId, mapRootTree)) {
    mapUi.selectedId = "root";
  }
  if (mapUi.isolateId && !mapFindNode(mapUi.isolateId, mapRootTree)) {
    mapUi.isolateId = null;
  }

  const visible = mapLayout;
  for (const [id, el] of mapDomEdges) {
    if (!visible.has(id)) { el.remove(); mapDomEdges.delete(id); }
  }
  for (const [id, el] of mapDomNodes) {
    if (!visible.has(id)) { el.remove(); mapDomNodes.delete(id); }
  }

  edgesEl.setAttribute("width", String(Math.max(2600, mapBounds.maxX + 240)));
  edgesEl.setAttribute("height", String(Math.max(1800, mapBounds.maxY + 240)));

  // Edges
  for (const [id, info] of visible) {
    if (!info.parentId) continue;
    const parent = visible.get(info.parentId);
    if (!parent) continue;
    const x1 = parent.x + parent.w;
    const y1 = parent.y + parent.h / 2;
    const x2 = info.x;
    const y2 = info.y + info.h / 2;
    const color = info.node.type === "root" ? (mapNodeColor(info.node)) : mapNodeColor(info.node);
    const dimmed = mapIsDimmedByFocus(id, mapRootTree) || mapIsDimmedByFilter(info.node, mapRootTree, today);

    let path = mapDomEdges.get(id);
    if (!path) {
      path = document.createElementNS(ns, "path");
      path.setAttribute("class", "map-edge");
      edgesEl.appendChild(path);
      mapDomEdges.set(id, path);
    }
    path.setAttribute("d", mapEdgeD(x1, y1, x2, y2));
    path.setAttribute("stroke", color);
    path.setAttribute("stroke-width", mapUi.focusMode && !dimmed ? "2.8" : "2");
    path.style.opacity = dimmed ? "0.11" : (mapUi.filter !== "all" && mapMatchesFilter(info.node, today) ? "0.96" : "0.62");
    path.classList.toggle("is-dimmed", dimmed);
  }

  // Nodes
  for (const [id, info] of visible) {
    const node = info.node;
    let el = mapDomNodes.get(id);
    if (!el) {
      el = document.createElement("div");
      el.dataset.nodeId = id;
      el.addEventListener("click", e => {
        e.stopPropagation();
        mapSelectNode(id, true);
      });
      el.addEventListener("dblclick", e => {
        e.stopPropagation();
        mapToggleCollapse(id);
      });
      nodesEl.appendChild(el);
      mapDomNodes.set(id, el);
    }

    const color = mapNodeColor(node);
    const dimmed = mapIsDimmedByFocus(id, mapRootTree) || mapIsDimmedByFilter(node, mapRootTree, today);
    const match = mapUi.filter !== "all" && mapMatchesFilter(node, today);
    const isGoalDone = node.type === "goal" && node.done;
    const isLeafDone = (node.type === "task" || node.type === "step") && node.done;

    const cls = [
      "map-node",
      node.type === "root" ? "m-root" :
      node.type === "area" ? "m-area" :
      node.type === "goal" ? "m-goal" : "m-leaf",
      id === mapUi.selectedId ? "is-selected" : "",
      isGoalDone ? "is-done" : "",
      isLeafDone ? "is-done" : "",
      dimmed ? "is-dimmed" : ""
    ].filter(Boolean).join(" ");

    el.className = cls;
    el.style.left = `${info.x}px`;
    el.style.top = `${info.y}px`;
    el.style.width = `${info.w}px`;
    el.style.height = `${info.h}px`;
    el.style.setProperty("--node-color", color);
    el.style.boxShadow = match ? `0 0 0 2px ${color}, 0 10px 26px rgba(7,45,40,.18)` : "";

    const hasChildren = !!(node.children && node.children.length);
    const isCollapsed = mapUi.collapsed.has(node.id);
    let html = "";

    if (node.type === "root") {
      const r = node.rollup || {};
      html = `
        <div class="m-title">✧ ${escapeMapHtml(node.title)}</div>
        <div class="m-meta-row">
          <span class="m-badge">${r.goalsCount || 0} mục tiêu</span>
          <span>${r.tasksDone || 0}/${r.tasksTotal || 0} việc xong</span>
        </div>`;
    } else if (node.type === "area") {
      const openInArea = mapCountOpenTasks(node);
      const sub = node.goalCount === 0
        ? "Chưa có mục tiêu"
        : (node.id === "area-habits" ? `${node.goalCount} thói quen · ${openInArea ? "đang nuôi" : "tất cả xong"}` : `${node.goalCount} mục tiêu · ${openInArea} việc mở`);
      html = `
        <div class="m-head-row">
          <span class="m-dot" style="background:${color}"></span>
          <span class="m-kicker">${escapeMapHtml(sub)}</span>
        </div>
        <div class="m-title">${escapeMapHtml(node.title)}</div>`;
    } else if (node.type === "goal") {
      const prog = node.progress || { done: 0, total: 0 };
      const isDueToday = node.due && node.due === today;
      html = `
        <div class="m-head-row">
          <span class="m-dot" style="background:${isGoalDone ? "var(--m-status-done)" : "var(--m-status-doing)"}"></span>
          <span class="m-kicker">${node.due ? `Hạn ${escapeMapHtml(node.due.slice(5))}` : escapeMapHtml(node.area)}</span>
          ${isDueToday ? '<span class="m-badge is-today">Hôm nay</span>' : ""}
        </div>
        <div class="m-title">${escapeMapHtml(node.title)}</div>
        ${prog.total ? `<div class="m-progress"><i style="width:${Math.round(100 * prog.done / prog.total)}%"></i></div>` : ""}`;
    } else if (node.type === "step") {
      html = `
        <div class="m-head-row">
          <span class="m-dot" style="background:${node.done ? "var(--m-status-done)" : "var(--m-status-doing)"}"></span>
          <span class="m-kicker">${node.done ? "Mốc đã xong" : "Mốc bước"}</span>
        </div>
        <div class="m-title">${node.done ? "✓ " : ""}${escapeMapHtml(node.title)}</div>`;
    } else if (node.type === "task") {
      const isToday = node.date && node.date === today;
      html = `
        <div class="m-head-row">
          <span class="m-dot" style="background:${node.done ? "var(--m-status-done)" : (isToday ? "var(--m-status-waiting)" : "var(--m-status-doing)")}"></span>
          <span class="m-kicker">${node.done ? "Đã xong" : (isToday ? "Hôm nay" : "Công việc")}</span>
          ${isToday && !node.done ? '<span class="m-badge is-today">📅</span>' : ""}
        </div>
        <div class="m-title">${node.done ? "✓ " : ""}${escapeMapHtml(node.title)}</div>`;
    } else if (node.type === "habit") {
      html = `
        <div class="m-head-row">
          <span class="m-kicker">🌸 ${escapeMapHtml(node.stageLabel)}</span>
        </div>
        <div class="m-title">${escapeMapHtml(node.title)}</div>
        <div class="m-meta-row"><span>🔥 Chuỗi ${node.streak} ngày</span><span>· ${node.weekCount}/7 tuần này</span></div>`;
    }

    if (hasChildren) {
      const pill = isCollapsed ? `+${mapHiddenCount(node)}` : "−";
      html += `<button type="button" class="map-collapse-btn" data-map-collapse="${escapeMapHtml(id)}" title="${isCollapsed ? "Mở nhánh" : "Thu gọn"}">${pill}</button>`;
    }
    el.innerHTML = html;

    const colBtn = el.querySelector(".map-collapse-btn");
    if (colBtn) {
      colBtn.addEventListener("click", e => {
        e.stopPropagation();
        mapToggleCollapse(id);
      });
    }
  }

  mapApplyTransform();
  mapUpdateCockpit();
  mapUpdateBreadcrumbs();
  mapUpdateNavButtons();
  mapUpdateIsolateBanner();
  mapUpdateEmptyBanner();
  if (mapUi.inspectorOpen) mapRenderInspector();
}

function mapSelectNode(id, openInspector = true) {
  mapUi.selectedId = id;
  if (openInspector) {
    mapUi.inspectorOpen = true;
    mapEl("#mapInspector")?.classList.add("is-open");
  }
  mapRenderAll();
}

function mapToggleCollapse(id) {
  const f = mapFindNode(id, mapRootTree);
  if (!f || !f.node.children?.length) return;
  if (mapUi.collapsed.has(id)) mapUi.collapsed.delete(id);
  else mapUi.collapsed.add(id);
  mapRenderAll();
  mapCenterOnNode(id, mapUi.zoom);
}

function mapExpandAncestors(id) {
  const f = mapFindNode(id, mapRootTree);
  if (!f) return;
  for (const a of f.ancestors) mapUi.collapsed.delete(a.id);
  mapUi.collapsed.delete(id);
}

function mapExitFullscreen() {
  if (!mapUi.fullscreen) return;
  mapUi.fullscreen = false;
  mapEl("#breathe-map-app")?.classList.remove("is-fullscreen");
  mapEl("#mapBtnFullscreen")?.classList.remove("is-active");
  document.body.classList.remove("map-fullscreen-open");
  setTimeout(() => mapFitView(false), 60);
}

function mapToggleFullscreen() {
  mapUi.fullscreen = !mapUi.fullscreen;
  mapEl("#breathe-map-app")?.classList.toggle("is-fullscreen", mapUi.fullscreen);
  mapEl("#mapBtnFullscreen")?.classList.toggle("is-active", mapUi.fullscreen);
  document.body.classList.toggle("map-fullscreen-open", mapUi.fullscreen);
  setTimeout(() => mapFitView(false), 80);
}

function mapExitIsolate() {
  if (!mapUi.isolateId) return;
  mapUi.isolateId = null;
  mapRenderAll();
  mapFitView(false);
}

function mapIsolateNode(id) {
  const f = mapFindNode(id, mapRootTree);
  if (!f || id === "root") {
    alertToast("Chọn một lĩnh vực hoặc mục tiêu để cô lập.");
    return;
  }
  mapUi.isolateId = id;
  mapUi.selectedId = id;
  mapUi.focusMode = false;
  mapEl("#mapBtnFocus")?.classList.remove("is-active");
  mapUi.collapsed.delete(id);
  mapUi.inspectorOpen = true;
  mapEl("#mapInspector")?.classList.add("is-open");
  mapRenderAll();
  mapFitView();
}

function mapExpandMatching() {
  if (mapUi.filter === "all" || !mapRootTree) return;
  const today = typeof localDay === "function" ? localDay() : "";
  const keepOpen = new Set();
  const scan = (node) => {
    let subHas = mapMatchesFilter(node, today);
    if (node.children) {
      for (const ch of node.children) {
        if (scan(ch)) subHas = true;
      }
    }
    if (subHas && node.children?.length) keepOpen.add(node.id);
    return subHas;
  };
  scan(mapActiveRoot());
  const active = mapActiveRoot();
  mapUi.collapsed = new Set([...mapUi.collapsed].filter(id => !keepOpen.has(id) && id !== active.id));
}

/* Real Breathe mutations from Inspector */
function mapOpenNativeEditor(kind, refId, parentGoalId) {
  mapExitFullscreen();
  if (typeof showEditor === "function") showEditor(kind, refId, parentGoalId);
}

function mapTriggerDeepFocus(node) {
  mapExitFullscreen();
  if (typeof tideLink !== "function") return;
  if (node && node.type === "task" && node.refId && !node.done) {
    tideLink("one", { dataset: { id: node.refId } });
    return;
  }
  if (node && node.type === "goal") {
    const openTask = (node.children || []).find(c => c.type === "task" && !c.done);
    if (openTask && openTask.refId) {
      tideLink("one", { dataset: { id: openTask.refId } });
      return;
    }
  }
  tideLink("focus", { dataset: {} });
}

function mapRenderInspector() {
  const inspBody = mapEl("#mapInspBody");
  const chipEl = mapEl("#mapInspChip");
  const titleEl = mapEl("#mapInspTitle");
  const metaEl = mapEl("#mapInspMeta");
  const ctaEl = mapEl("#mapInspCta");
  if (!inspBody || !mapRootTree) return;

  const found = mapFindNode(mapUi.selectedId || "root", mapRootTree);
  if (!found) return;
  const { node, ancestors } = found;
  const color = mapNodeColor(node, ancestors);
  const today = typeof localDay === "function" ? localDay() : "";

  if (chipEl) {
    chipEl.innerHTML = `<span style="width:8px;height:8px;border-radius:50%;background:${color};display:inline-block;flex-shrink:0"></span>${escapeMapHtml(mapLevelTag(node))}`;
  }
  if (titleEl) titleEl.textContent = node.title;

  // Meta line
  if (metaEl) {
    const parts = [];
    if (node.type === "goal" && node.due) parts.push(`Hạn ${node.due}`);
    if (node.type === "task" && node.date) parts.push(node.date === today ? "📅 Hôm nay" : `Ngày ${node.date}`);
    if (node.type === "step") parts.push("Mốc bước");
    if (node.type === "habit") parts.push(`Chuỗi ${node.streak} ngày · ${node.stageLabel}`);
    metaEl.textContent = parts.join(" · ");
  }

  // Header CTA buttons
  if (ctaEl) {
    ctaEl.innerHTML = "";
    const deepBtn = document.createElement("button");
    deepBtn.type = "button";
    deepBtn.className = "m-btn m-primary";
    deepBtn.textContent = node.type === "task" && !node.done ? "▶ Tập trung sâu (việc này)" : "▶ Tập trung sâu";
    deepBtn.addEventListener("click", () => mapTriggerDeepFocus(node));
    ctaEl.appendChild(deepBtn);

    if (node.type !== "root") {
      const focusBtn = document.createElement("button");
      focusBtn.type = "button";
      focusBtn.className = "m-btn" + (mapUi.focusMode ? " is-active" : "");
      focusBtn.textContent = "🎯 Focus";
      focusBtn.addEventListener("click", () => mapEl("#mapBtnFocus")?.click());
      ctaEl.appendChild(focusBtn);

      const isoBtn = document.createElement("button");
      isoBtn.type = "button";
      isoBtn.className = "m-btn";
      isoBtn.textContent = "🔭 Cô lập";
      isoBtn.addEventListener("click", () => mapIsolateNode(node.id));
      ctaEl.appendChild(isoBtn);
    }
  }

  let html = "";

  if (node.type === "root") {
    const r = node.rollup || {};
    html += `
      <div class="map-insp-section">
        <div class="map-stat-grid">
          <div class="map-stat-box"><strong>${r.completedGoals || 0}/${r.goalsCount || 0}</strong><span>Mục tiêu đã đạt</span></div>
          <div class="map-stat-box"><strong>${r.tasksDone || 0}/${r.tasksTotal || 0}</strong><span>Công việc hoàn thành</span></div>
          <div class="map-stat-box"><strong>${r.habitsCount || 0}</strong><span>Thói quen đang nuôi</span></div>
          <div class="map-stat-box"><strong>${r.maxStreak || 0} ngày</strong><span>Chuỗi dài nhất</span></div>
        </div>
      </div>`;
    if ((node.children || []).length) {
      html += `<div class="map-insp-section"><div class="map-insp-section-title">Lĩnh vực trên bản đồ</div><div class="map-check-list">`;
      for (const areaNode of node.children) {
        const openCount = mapCountOpenTasks(areaNode);
        const sub = areaNode.isStarter ? "Chưa có mục tiêu" : `${areaNode.goalCount} mục / thói quen · ${openCount} việc mở`;
        html += `<div class="map-check-row">
          <span class="m-dot" style="background:${areaNode.color || "#17705b"}"></span>
          <div class="map-row-label">${escapeMapHtml(areaNode.title)}<div class="map-row-sub">${escapeMapHtml(sub)}</div></div>
          <button type="button" class="map-jump-link" data-map-jump="${escapeMapHtml(areaNode.id)}">Xem →</button>
        </div>`;
      }
      html += `</div></div>`;
    }
    const areaOptions = (typeof lifeAreas !== "undefined" ? lifeAreas : ["Sự nghiệp"])
      .map(name => `<option value="${escapeMapHtml(name)}">${escapeMapHtml(name)}</option>`).join("");
    html += `
      <div class="map-insp-section">
        <div class="map-insp-section-title">Thêm mục tiêu mới vào bản đồ</div>
        <form class="map-add-form" data-map-add="root-goal">
          <select aria-label="Lĩnh vực">${areaOptions}</select>
          <input type="text" name="title" placeholder="Tên mục tiêu 2027…" maxlength="140" required>
          <button type="submit" class="map-add-submit">+ Thêm mục tiêu</button>
        </form>
      </div>`;
  } else if (node.type === "area") {
    const goalsList = (node.children || []).filter(c => c.type === "goal");
    const habitList = (node.children || []).filter(c => c.type === "habit");
    if (node.id === "area-habits") {
      html += `<div class="map-insp-section"><div class="map-insp-section-title">Thói quen trong vườn (${habitList.length})</div><div class="map-check-list">`;
      for (const h of habitList) {
        html += `<div class="map-check-row">
          <span>🌸</span>
          <div class="map-row-label">${escapeMapHtml(h.title)}<div class="map-row-sub">${escapeMapHtml(h.stageLabel)} · Chuỗi ${h.streak} ngày · ${h.weekCount}/7 tuần này</div></div>
          <button type="button" class="map-jump-link" data-map-jump="${escapeMapHtml(h.id)}">Mở</button>
        </div>`;
      }
      html += `</div></div>
        <div class="map-insp-section">
          <div class="map-insp-section-title">Thêm thói quen nhanh</div>
          <form class="map-add-form" data-map-add="habit" style="grid-template-columns:1fr">
            <input type="text" name="title" placeholder="Tên thói quen mới…" maxlength="140" required>
            <button type="submit" class="map-add-submit">+ Thêm thói quen</button>
          </form>
        </div>`;
    } else if (node.id === "area-unlinked") {
      html += `<div class="map-insp-section"><div class="map-insp-section-title">Việc chưa gắn mục tiêu (${(node.children || []).length})</div><div class="map-check-list">`;
      for (const t of node.children || []) {
        html += `<div class="map-check-row ${t.done ? "is-done" : ""}">
          <button type="button" class="map-check-btn" data-map-toggle-task="${escapeMapHtml(t.refId)}">${t.done ? "✓" : ""}</button>
          <div class="map-row-label">${escapeMapHtml(t.title)}${t.date ? `<div class="map-row-sub">${t.date === today ? "📅 Hôm nay" : escapeMapHtml(t.date)}</div>` : ""}</div>
          <button type="button" class="map-jump-link" data-map-jump="${escapeMapHtml(t.id)}">Mở</button>
        </div>`;
      }
      html += `</div></div>
        <div class="map-insp-section">
          <div class="map-insp-section-title">Thêm việc độc lập</div>
          <form class="map-add-form" data-map-add="unlinked-task" style="grid-template-columns:1fr">
            <input type="text" name="title" placeholder="Tên việc cần làm…" maxlength="140" required>
            <button type="submit" class="map-add-submit">+ Thêm việc</button>
          </form>
        </div>`;
    } else {
      const openInArea = mapCountOpenTasks(node);
      const areaIdx = typeof lifeAreas !== "undefined" ? lifeAreas.indexOf(node.area) : -1;
      html += `
        <div class="map-insp-section">
          <div class="map-stat-grid">
            <div class="map-stat-box"><strong>${goalsList.length}</strong><span>Mục tiêu</span></div>
            <div class="map-stat-box"><strong>${openInArea}</strong><span>Việc đang mở</span></div>
          </div>
        </div>`;
      if (goalsList.length) {
        html += `<div class="map-insp-section"><div class="map-insp-section-title">Mục tiêu trong lĩnh vực</div><div class="map-check-list">`;
        for (const g of goalsList) {
          const p = g.progress || { done: 0, total: 0 };
          html += `<div class="map-check-row">
            <span class="m-dot" style="background:${g.done ? "var(--m-status-done)" : "var(--m-status-doing)"}"></span>
            <div class="map-row-label">${escapeMapHtml(g.title)}<div class="map-row-sub">${p.done}/${p.total} bước/việc${g.due ? ` · hạn ${escapeMapHtml(g.due)}` : ""}</div></div>
            <button type="button" class="map-jump-link" data-map-jump="${escapeMapHtml(g.id)}">Mở →</button>
          </div>`;
        }
        html += `</div></div>`;
      } else {
        html += `<div class="map-note-box">${node.isStarter ? "Lĩnh vực gợi ý — thêm mục tiêu đầu tiên để bắt đầu vẽ nhánh trên bản đồ." : "Chưa có mục tiêu trong lĩnh vực này."}</div>`;
      }
      html += `
        <div class="map-insp-section">
          <div class="map-insp-section-title">Thêm mục tiêu nhanh vào ${escapeMapHtml(node.area)}</div>
          <form class="map-add-form" data-map-add="area-goal" data-area="${escapeMapHtml(node.area)}" style="grid-template-columns:1fr">
            <input type="text" name="title" placeholder="Tên mục tiêu mới…" maxlength="140" required>
            <button type="submit" class="map-add-submit">+ Thêm mục tiêu</button>
          </form>
          ${areaIdx >= 0 ? `<button type="button" class="m-btn" data-map-open-editor="area-goal" data-area-index="${areaIdx}">Mở form mục tiêu đầy đủ</button>` : ""}
        </div>`;
    }
  } else if (node.type === "goal") {
    const steps = (node.children || []).filter(c => c.type === "step");
    const tasks = (node.children || []).filter(c => c.type === "task");
    const prog = node.progress || { done: 0, total: 0 };
    const pct = prog.total ? Math.round(100 * prog.done / prog.total) : 0;

    html += `
      <div class="map-insp-section">
        <div class="map-insp-section-title">Tiến độ · ${pct}% (${prog.done}/${prog.total})</div>
        <div class="m-progress" style="height:8px"><i style="width:${pct}%;background:${color}"></i></div>
      </div>`;
    if (node.note) {
      html += `<div class="map-insp-section"><div class="map-insp-section-title">Ghi chú</div><div class="map-note-box">${escapeMapHtml(node.note)}</div></div>`;
    }
    if (steps.length) {
      html += `<div class="map-insp-section"><div class="map-insp-section-title">Mốc bước (${steps.length})</div><div class="map-check-list">`;
      for (const s of steps) {
        html += `<div class="map-check-row ${s.done ? "is-done" : ""}">
          <button type="button" class="map-check-btn" data-map-toggle-step="${escapeMapHtml(s.refId)}" data-goal-id="${escapeMapHtml(node.refId)}">${s.done ? "✓" : ""}</button>
          <div class="map-row-label">${escapeMapHtml(s.title)}</div>
          <button type="button" class="map-jump-link" data-map-jump="${escapeMapHtml(s.id)}">Mở</button>
        </div>`;
      }
      html += `</div></div>`;
    }
    if (tasks.length) {
      html += `<div class="map-insp-section"><div class="map-insp-section-title">Công việc liên kết (${tasks.length})</div><div class="map-check-list">`;
      for (const t of tasks) {
        html += `<div class="map-check-row ${t.done ? "is-done" : ""}">
          <button type="button" class="map-check-btn" data-map-toggle-task="${escapeMapHtml(t.refId)}">${t.done ? "✓" : ""}</button>
          <div class="map-row-label">${escapeMapHtml(t.title)}${t.date ? `<div class="map-row-sub">${t.date === today ? "📅 Hôm nay" : escapeMapHtml(t.date)}</div>` : ""}</div>
          <button type="button" class="map-jump-link" data-map-jump="${escapeMapHtml(t.id)}">Mở</button>
        </div>`;
      }
      html += `</div></div>`;
    }
    html += `
      <div class="map-insp-section">
        <div class="map-insp-section-title">Thêm nhánh con</div>
        <form class="map-add-form" data-map-add="goal-child" data-goal-id="${escapeMapHtml(node.refId)}">
          <select aria-label="Loại nhánh">
            <option value="task">Công việc</option>
            <option value="step">Mốc bước</option>
          </select>
          <input type="text" name="title" placeholder="Tên việc / mốc mới…" maxlength="140" required>
          <button type="submit" class="map-add-submit">+ Thêm vào mục tiêu</button>
        </form>
      </div>`;
  } else if (node.type === "step") {
    html += `
      <div class="map-insp-section">
        <div class="map-check-row ${node.done ? "is-done" : ""}">
          <button type="button" class="map-check-btn" data-map-toggle-step="${escapeMapHtml(node.refId)}" data-goal-id="${escapeMapHtml(node.parentGoalId)}">${node.done ? "✓" : ""}</button>
          <div class="map-row-label">${node.done ? "Mốc này đã xong — bấm để mở lại" : "Chưa hoàn thành — bấm để đánh dấu xong"}</div>
        </div>
      </div>`;
  } else if (node.type === "task") {
    html += `
      <div class="map-insp-section">
        <div class="map-check-row ${node.done ? "is-done" : ""}">
          <button type="button" class="map-check-btn" data-map-toggle-task="${escapeMapHtml(node.refId)}">${node.done ? "✓" : ""}</button>
          <div class="map-row-label">${node.done ? "Đã hoàn thành — bấm để mở lại" : "Đang mở — bấm để đánh dấu xong"}</div>
        </div>
      </div>`;
  } else if (node.type === "habit") {
    const wDates = typeof weekKeys === "function" ? weekKeys() : [];
    const wLabels = typeof days !== "undefined" ? days : ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
    const hData = typeof state !== "undefined" ? state.habits?.find(h => h.id === node.refId) : null;
    html += `
      <div class="map-insp-section">
        <div class="map-stat-grid">
          <div class="map-stat-box"><strong>${node.streak}</strong><span>Chuỗi ngày liên tiếp</span></div>
          <div class="map-stat-box"><strong>🌸 ${escapeMapHtml(node.stageLabel)}</strong><span>Giai đoạn vườn</span></div>
        </div>
      </div>
      <div class="map-insp-section">
        <div class="map-insp-section-title">Tuần này (bấm để đánh dấu)</div>
        <div class="map-habit-dots">
          ${wDates.map((d, i) => {
            const on = Boolean(hData?.dates?.[d]);
            return `<button type="button" class="map-habit-dot ${on ? "is-on" : ""}" data-map-toggle-habit="${escapeMapHtml(node.refId)}" data-habit-date="${escapeMapHtml(d)}" title="${escapeMapHtml(d)}">${wLabels[i]}</button>`;
          }).join("")}
        </div>
      </div>`;
  }

  // Shared action: native Breathe full editor button
  if (["goal", "step", "task", "habit"].includes(node.type)) {
    html += `<div class="map-insp-section"><button type="button" class="m-btn" data-map-edit-native>✎ Sửa chi tiết trong Breathe</button></div>`;
  }

  inspBody.innerHTML = html;

  // Bind actions
  inspBody.querySelectorAll("[data-map-jump]").forEach(btn => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.mapJump;
      mapExpandAncestors(id);
      mapSelectNode(id, true);
      mapRenderAll();
      mapCenterOnNode(id);
    });
  });

  inspBody.querySelectorAll("[data-map-toggle-task]").forEach(btn => {
    btn.addEventListener("click", () => {
      const tid = btn.dataset.mapToggleTask;
      update(next => {
        const t = next.tasks.find(item => item.id === tid);
        if (!t) return;
        t.done = !t.done;
        if (t.done) t.completedAt = dateKey(new Date());
        else delete t.completedAt;
      });
    });
  });

  inspBody.querySelectorAll("[data-map-toggle-step]").forEach(btn => {
    btn.addEventListener("click", () => {
      const sid = btn.dataset.mapToggleStep;
      const gid = btn.dataset.goalId;
      update(next => {
        const goal = next.goals.find(g => g.id === gid);
        const step = goal?.steps?.find(s => s.id === sid);
        if (step) step.done = !step.done;
      });
    });
  });

  inspBody.querySelectorAll("[data-map-toggle-habit]").forEach(btn => {
    btn.addEventListener("click", () => {
      const hid = btn.dataset.mapToggleHabit;
      const date = btn.dataset.habitDate;
      if (!date) return;
      update(next => {
        const habit = next.habits.find(h => h.id === hid);
        if (!habit) return;
        habit.dates ??= {};
        if (habit.dates[date]) delete habit.dates[date];
        else habit.dates[date] = true;
      });
    });
  });

  const nativeEditBtn = inspBody.querySelector("[data-map-edit-native]");
  if (nativeEditBtn) {
    nativeEditBtn.addEventListener("click", () => {
      if (node.type === "step") mapOpenNativeEditor("step", node.refId, node.parentGoalId);
      else if (node.type === "goal") mapOpenNativeEditor("goal", node.refId);
      else if (node.type === "task") mapOpenNativeEditor("task", node.refId);
      else if (node.type === "habit") mapOpenNativeEditor("habit", node.refId);
    });
  }

  inspBody.querySelectorAll("[data-map-open-editor='area-goal']").forEach(btn => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.areaIndex);
      mapExitFullscreen();
      if (typeof showEditor === "function") {
        showEditor("goal");
        const sel = mapEl('#editor select[name="area"]');
        const list = typeof lifeAreas !== "undefined" ? lifeAreas : [];
        if (sel && list[idx]) sel.value = list[idx];
      }
    });
  });

  const addForm = inspBody.querySelector("[data-map-add]");
  if (addForm) {
    addForm.addEventListener("submit", e => {
      e.preventDefault();
      const kind = addForm.dataset.mapAdd;
      const input = addForm.querySelector('input[name="title"]');
      const title = (input?.value || "").trim();
      if (!title) { input?.focus(); return; }
      const select = addForm.querySelector("select");
      const today = typeof localDay === "function" ? localDay() : plannerDate();

      if (kind === "root-goal" && select) {
        const areaName = select.value;
        const newGoalId = uid();
        const saved = update(next => {
          next.goals.push({ id: newGoalId, title, area: areaName, category: areaName, due: "", note: "", steps: [] });
        });
        if (saved) {
          mapExpandAncestors(`goal-${newGoalId}`);
          mapSelectNode(`goal-${newGoalId}`, true);
          mapRenderAll();
          mapCenterOnNode(`goal-${newGoalId}`);
          alertToast(`Đã thêm mục tiêu "${title}".`);
        }
      } else if (kind === "area-goal") {
        const areaName = addForm.dataset.area || "";
        const newGoalId = uid();
        const saved = update(next => {
          next.goals.push({ id: newGoalId, title, area: areaName, category: areaName, due: "", note: "", steps: [] });
        });
        if (saved) {
          mapExpandAncestors(`goal-${newGoalId}`);
          mapSelectNode(`goal-${newGoalId}`, true);
          mapRenderAll();
          mapCenterOnNode(`goal-${newGoalId}`);
          alertToast(`Đã thêm mục tiêu vào ${areaName}.`);
        }
      } else if (kind === "goal-child") {
        const goalId = addForm.dataset.goalId;
        const subKind = select ? select.value : "task";
        const newId = uid();
        const saved = update(next => {
          const goal = next.goals.find(g => g.id === goalId);
          if (!goal) return;
          if (subKind === "step") {
            goal.steps ??= [];
            goal.steps.push({ id: newId, title, done: false });
          } else {
            next.tasks.push({ id: newId, title, date: today, goalId, done: false });
          }
        });
        if (saved) {
          const newMapId = subKind === "step" ? `step-${goalId}-${newId}` : `task-${newId}`;
          mapExpandAncestors(newMapId);
          mapSelectNode(newMapId, true);
          mapRenderAll();
          mapCenterOnNode(newMapId);
          alertToast(`Đã thêm ${subKind === "step" ? "mốc bước" : "công việc"} "${title}".`);
        }
      } else if (kind === "unlinked-task") {
        const newTaskId = uid();
        const saved = update(next => {
          next.tasks.push({ id: newTaskId, title, date: today, goalId: "", done: false });
        });
        if (saved) {
          mapExpandAncestors(`task-${newTaskId}`);
          mapSelectNode(`task-${newTaskId}`, true);
          mapRenderAll();
          mapCenterOnNode(`task-${newTaskId}`);
          alertToast(`Đã thêm việc "${title}".`);
        }
      } else if (kind === "habit") {
        const newHabitId = uid();
        const saved = update(next => {
          next.habits.push({ id: newHabitId, title, dates: {} });
        });
        if (saved) {
          mapExpandAncestors(`habit-${newHabitId}`);
          mapSelectNode(`habit-${newHabitId}`, true);
          mapRenderAll();
          mapCenterOnNode(`habit-${newHabitId}`);
          alertToast(`Đã thêm thói quen "${title}".`);
        }
      }
    });
  }
}

function mapSeedStarterData() {
  const today = typeof localDay === "function" ? localDay() : "2027-01-01";
  const mondayKey = typeof monday === "function" ? monday(today) : today;
  const day = (offset) => {
    if (typeof offsetDate === "function") return offsetDate(mondayKey, offset);
    return today;
  };
  const g1 = uid(), g2 = uid(), g3 = uid(), g4 = uid();
  const saved = update(next => {
    next.goals ??= [];
    next.tasks ??= [];
    next.habits ??= [];
    next.goals.push(
      {
        id: g1, title: "Ra mắt Breathe bản App Store & Web", area: "Sự nghiệp", category: "Sự nghiệp", due: "2027-06-30",
        note: "Đóng gói sản phẩm hoàn chỉnh, thử nghiệm TestFlight và phát hành thương mại.",
        steps: [
          { id: uid(), title: "Hoàn thiện bản web + bản đồ + đồng bộ đám mây", done: true },
          { id: uid(), title: "Kiểm tra bản quyền & đóng gói Capacitor iOS/macOS", done: false },
          { id: uid(), title: "Phát hành TestFlight và thu phản hồi đầu tiên", done: false }
        ]
      },
      {
        id: g2, title: "Chạy bền bỉ 5km 3 buổi mỗi tuần", area: "Sức khỏe thể chất", category: "Sức khỏe", due: "2027-03-31",
        note: "Ưu tiên duy trì nhịp đều đặn thay vì chạy quá sức.",
        steps: [
          { id: uid(), title: "Duy trì 3 buổi nhẹ nhàng mỗi tuần", done: true },
          { id: uid(), title: "Tăng dần lên 5km liên tục không nghỉ", done: false }
        ]
      },
      {
        id: g3, title: "Quỹ dự phòng 6 tháng & dòng tiền ứng dụng", area: "Tài chính", category: "Tài chính", due: "2027-12-31",
        note: "Tách rõ tài khoản cá nhân và doanh thu sản phẩm số.",
        steps: [
          { id: uid(), title: "Lập bảng theo dõi thu chi hằng tháng", done: true },
          { id: uid(), title: "Trích tự động 20% thu nhập vào quỹ dự phòng", done: false }
        ]
      },
      {
        id: g4, title: "Giữ nhịp tâm trí nhẹ và tỉnh táo", area: "Sức khỏe tinh thần", category: "Sức khỏe tinh thần", due: "2027-12-31",
        note: "Nhịp thở sâu, ngủ đủ và ghi lại cảm xúc mỗi ngày.",
        steps: [
          { id: uid(), title: "Thực hành hít thở 5 phút buổi sáng", done: true },
          { id: uid(), title: "Ghi nhật ký 3 dòng trước khi ngủ", done: false }
        ]
      }
    );
    next.tasks.push(
      { id: uid(), title: "Kiểm tra bản quyền hình ảnh & font", date: day(0), goalId: g1, done: true },
      { id: uid(), title: "Chuẩn bị bản phát hành TestFlight", date: day(1), goalId: g1, done: false },
      { id: uid(), title: "Chạy nhẹ 25 phút chiều nay", date: today, goalId: g2, done: false },
      { id: uid(), title: "Rà soát chi tiêu cuối tuần", date: day(5), goalId: g3, done: false },
      { id: uid(), title: "Đọc 20 trang sách buổi tối", date: today, goalId: "", done: false }
    );
    next.habits.push(
      { id: uid(), title: "Hít thở 4-7-8 buổi sáng", dates: { [day(0)]: true, [day(1)]: true, [day(2)]: true, [day(3)]: true, [day(4)]: true } },
      { id: uid(), title: "Uống đủ 2L nước", dates: { [day(0)]: true, [day(1)]: true, [day(2)]: true } },
      { id: uid(), title: "Viết 30 phút mỗi sáng", dates: { [day(0)]: true } }
    );
  });
  if (saved) {
    alertToast("Đã nạp bộ kế hoạch mẫu 2027 vào Breathe.");
    mapFitView();
  }
}

/* Search */
function mapUpdateSearch() {
  const input = mapEl("#mapSearch");
  const box = mapEl("#mapSearchResults");
  if (!input || !box || !mapRootTree) return;
  const q = input.value.trim().toLocaleLowerCase("vi");
  if (!q) {
    box.hidden = true;
    box.innerHTML = "";
    return;
  }
  const matches = [];
  mapWalk(mapRootTree, (node, parent, depth, ancestors) => {
    if (node.type === "root") return;
    const areaName = mapAreaOf(node, ancestors);
    const hay = `${node.title} ${areaName}`.toLocaleLowerCase("vi");
    if (hay.includes(q)) matches.push({ node, areaName });
  });
  if (!matches.length) {
    box.innerHTML = `<div class="map-search-empty">Không tìm thấy kết quả phù hợp</div>`;
    box.hidden = false;
    return;
  }
  box.innerHTML = matches.slice(0, 8).map(({ node, areaName }) => {
    const color = mapNodeColor(node);
    return `<button type="button" class="map-search-item" data-map-search-id="${escapeMapHtml(node.id)}">
      <span class="map-search-dot" style="background:${color}"></span>
      <span class="map-search-title">${escapeMapHtml(node.title)}</span>
      <span class="map-search-lvl">${escapeMapHtml(mapLevelTag(node).split(" · ")[0])}</span>
    </button>`;
  }).join("");
  box.hidden = false;

  box.querySelectorAll("[data-map-search-id]").forEach(btn => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.mapSearchId;
      if (mapUi.isolateId) mapUi.isolateId = null;
      mapExpandAncestors(id);
      mapSelectNode(id, true);
      mapRenderAll();
      mapCenterOnNode(id, 0.96);
      box.hidden = true;
      input.value = "";
    });
  });
}

/* Mount & Global Mounted Event Wiring */
function mapHandleWindowPointerMove(e) {
  if (!mapDrag.active) return;
  const dx = e.clientX - mapDrag.startX;
  const dy = e.clientY - mapDrag.startY;
  if (Math.abs(dx) + Math.abs(dy) > 3) mapDrag.moved = true;
  mapUi.tx = mapDrag.tx + dx;
  mapUi.ty = mapDrag.ty + dy;
  mapApplyTransform();
}

function mapHandleWindowPointerUp() {
  if (!mapDrag.active) return;
  mapDrag.active = false;
  mapEl("#mapViewport")?.classList.remove("is-dragging");
  if (!mapDrag.moved) {
    mapUi.inspectorOpen = false;
    mapEl("#mapInspector")?.classList.remove("is-open");
  }
}

function mapHandleResize() {
  clearTimeout(mapResizeTimer);
  mapResizeTimer = setTimeout(() => {
    if (mapUi.mounted) mapRenderMinimap();
  }, 120);
}

function mapHandleKeydown(e) {
  if (typeof route !== "function" || route() !== "map") return;
  if (document.querySelector("dialog[open]")) return;
  const tag = document.activeElement?.tagName;
  if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") {
    if (e.key === "Escape") {
      const box = mapEl("#mapSearchResults");
      if (box && !box.hidden) {
        box.hidden = true;
        e.preventDefault();
      }
    }
    return;
  }

  if (e.key === "Escape") {
    const box = mapEl("#mapSearchResults");
    if (box && !box.hidden) { box.hidden = true; e.preventDefault(); return; }
    if (mapUi.fullscreen) { mapExitFullscreen(); e.preventDefault(); return; }
    if (mapUi.isolateId) { mapExitIsolate(); e.preventDefault(); return; }
    if (mapUi.focusMode) { mapEl("#mapBtnFocus")?.click(); e.preventDefault(); return; }
    if (mapUi.inspectorOpen) { mapUi.inspectorOpen = false; mapEl("#mapInspector")?.classList.remove("is-open"); e.preventDefault(); return; }
    return;
  }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    const input = mapEl("#mapSearch");
    if (input) { input.focus(); input.select(); }
    return;
  }
  if (e.key === "ArrowLeft") { e.preventDefault(); mapEl("#mapBtnNavParent")?.click(); }
  else if (e.key === "ArrowRight") { e.preventDefault(); mapEl("#mapBtnNavChild")?.click(); }
  else if (e.key === "ArrowUp") { e.preventDefault(); mapEl("#mapBtnNavPrev")?.click(); }
  else if (e.key === "ArrowDown") { e.preventDefault(); mapEl("#mapBtnNavNext")?.click(); }
  else if (e.key === " ") {
    if (mapUi.selectedId) { e.preventDefault(); mapToggleCollapse(mapUi.selectedId); }
  } else if (e.key.toLowerCase() === "z") {
    mapEl("#mapBtnFocus")?.click();
  } else if (e.key.toLowerCase() === "f") {
    mapToggleFullscreen();
  } else if (e.key.toLowerCase() === "m") {
    mapEl("#mapBtnMinimapToggle")?.click();
  } else if (e.key === "0") {
    mapFitView();
  }
}

if (typeof window !== "undefined" && typeof document !== "undefined") {
  window.addEventListener("keydown", mapHandleKeydown);
}

/* Assign parent/ancestor helpers to each node after building */
function mapEnsureParents(rootTree) {
  mapWalk(rootTree, (node, parent, depth, ancestors) => {
    mapNodeMeta.set(node.id, { parent, ancestors });
  });
}

function mountMapView() {
  if (mapUi.mounted) return;
  mapUi.mounted = true;
  mapRootTree = buildBreatheMapTree(typeof state !== "undefined" ? state : null, typeof flow !== "undefined" ? flow : null);
  mapNodeMeta = new Map();
  mapEnsureParents(mapRootTree);

  const app = mapEl("#breathe-map-app");
  const rootTreeRef = () => mapRootTree;
  if (!app) return;

  // Sync skin controls & minimap state
  app.dataset.skin = mapUi.skin;
  app.querySelectorAll("[data-map-skin]").forEach(btn => {
    btn.classList.toggle("is-active", btn.dataset.mapSkin === mapUi.skin);
    btn.addEventListener("click", () => {
      mapUi.skin = btn.dataset.mapSkin;
      app.dataset.skin = mapUi.skin;
      app.querySelectorAll("[data-map-skin]").forEach(b => b.classList.toggle("is-active", b === btn));
      saveMapUiPrefs();
      mapRenderMinimap();
    });
  });

  const minimapBox = mapEl("#mapMinimapBox");
  const minimapToggle = mapEl("#mapBtnMinimapToggle");
  if (minimapBox && minimapToggle) {
    minimapBox.classList.toggle("is-collapsed", mapUi.minimapCollapsed);
    minimapToggle.textContent = mapUi.minimapCollapsed ? "+" : "−";
    minimapToggle.addEventListener("click", () => {
      mapUi.minimapCollapsed = !mapUi.minimapCollapsed;
      minimapBox.classList.toggle("is-collapsed", mapUi.minimapCollapsed);
      minimapToggle.textContent = mapUi.minimapCollapsed ? "+" : "−";
      saveMapUiPrefs();
      if (!mapUi.minimapCollapsed) mapRenderMinimap();
    });
  }

  // Toolbar actions
  mapEl("#mapBtnCollapse")?.addEventListener("click", () => {
    mapUi.collapsed.clear();
    for (const area of mapRootTree.children || []) {
      if (area.children?.length) mapUi.collapsed.add(area.id);
    }
    mapRenderAll();
    mapFitView();
  });

  mapEl("#mapBtnExpand")?.addEventListener("click", () => {
    mapUi.collapsed.clear();
    mapRenderAll();
    mapFitView();
  });

  mapEl("#mapBtnFocus")?.addEventListener("click", () => {
    if (!mapUi.selectedId || mapUi.selectedId === "root") {
      const firstGoal = mapRootTree.children?.find(a => a.children?.length)?.children?.[0];
      if (firstGoal) {
        mapExpandAncestors(firstGoal.id);
        mapSelectNode(firstGoal.id, true);
      }
    }
    mapUi.focusMode = !mapUi.focusMode;
    mapEl("#mapBtnFocus")?.classList.toggle("is-active", mapUi.focusMode);
    mapRenderAll();
  });

  mapEl("#mapBtnIsolate")?.addEventListener("click", () => {
    const target = mapUi.selectedId && mapUi.selectedId !== "root"
      ? mapUi.selectedId
      : (mapRootTree.children?.find(a => !a.isStarter)?.id || mapRootTree.children?.[0]?.id);
    if (target) mapIsolateNode(target);
  });

  mapEl("#mapBtnExitIsolate")?.addEventListener("click", mapExitIsolate);
  mapEl("#mapBtnFullscreen")?.addEventListener("click", mapToggleFullscreen);

  mapEl("#mapBtnDeep")?.addEventListener("click", () => {
    const f = mapFindNode(mapUi.selectedId || "root", mapRootTree);
    mapTriggerDeepFocus(f?.node || null);
  });

  // Empty banner buttons
  mapEl("#mapEmptyAddGoal")?.addEventListener("click", () => {
    mapOpenNativeEditor("goal");
  });
  mapEl("#mapEmptySeed")?.addEventListener("click", () => {
    mapSeedStarterData();
  });

  // Filters
  app.querySelectorAll("[data-map-filter]").forEach(pill => {
    pill.addEventListener("click", () => {
      mapUi.filter = pill.dataset.mapFilter;
      app.querySelectorAll("[data-map-filter]").forEach(p => p.classList.toggle("is-active", p === pill));
      mapExpandMatching();
      mapRenderAll();
    });
  });

  // Search
  const searchInput = mapEl("#mapSearch");
  searchInput?.addEventListener("input", mapUpdateSearch);
  searchInput?.addEventListener("focus", () => { if (searchInput.value.trim()) mapUpdateSearch(); });
  app.addEventListener("click", e => {
    if (!e.target.closest(".map-search-wrap")) {
      const box = mapEl("#mapSearchResults");
      if (box) box.hidden = true;
    }
  });

  // Viewport pan & wheel zoom
  const vp = mapEl("#mapViewport");
  if (vp) {
    vp.addEventListener("pointerdown", e => {
      if (e.target.closest(".map-node") || e.button !== 0) return;
      mapDrag.active = true;
      mapDrag.moved = false;
      mapDrag.startX = e.clientX;
      mapDrag.startY = e.clientY;
      mapDrag.tx = mapUi.tx;
      mapDrag.ty = mapUi.ty;
      vp.classList.add("is-dragging");
    });
    vp.addEventListener("wheel", e => {
      e.preventDefault();
      const rect = vp.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.09 : 0.92;
      const nextZoom = Math.min(1.55, Math.max(0.36, mapUi.zoom * factor));
      const worldX = (mx - mapUi.tx) / mapUi.zoom;
      const worldY = (my - mapUi.ty) / mapUi.zoom;
      mapUi.zoom = nextZoom;
      mapUi.tx = mx - worldX * mapUi.zoom;
      mapUi.ty = my - worldY * mapUi.zoom;
      mapApplyTransform();
    }, { passive: false });
  }

  // Minimap click
  mapEl("#mapMinimapSvg")?.addEventListener("click", e => {
    const svgEl = mapEl("#mapMinimapSvg");
    const vpEl = mapEl("#mapViewport");
    if (!svgEl || !vpEl) return;
    const rect = svgEl.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * 160;
    const my = ((e.clientY - rect.top) / rect.height) * 104;
    const pad = 10;
    const bw = Math.max(1, mapBounds.maxX - mapBounds.minX);
    const bh = Math.max(1, mapBounds.maxY - mapBounds.minY);
    const scale = Math.min((160 - pad * 2) / bw, (104 - pad * 2) / bh);
    const ox = pad + ((160 - pad * 2) - bw * scale) / 2 - mapBounds.minX * scale;
    const oy = pad + ((104 - pad * 2) - bh * scale) / 2 - mapBounds.minY * scale;
    const wxp = (mx - ox) / scale;
    const wyp = (my - oy) / scale;
    const padRight = mapUi.inspectorOpen && vpEl.clientWidth > 760 ? 360 : 0;
    mapUi.tx = (vpEl.clientWidth - padRight) / 2 - wxp * mapUi.zoom;
    mapUi.ty = vpEl.clientHeight / 2 - wyp * mapUi.zoom;
    mapApplyTransform();
  });

  // Zoom buttons
  mapEl("#mapBtnZoomIn")?.addEventListener("click", () => {
    mapUi.zoom = Math.min(1.55, Number((mapUi.zoom + 0.12).toFixed(2)));
    mapApplyTransform();
  });
  mapEl("#mapBtnZoomOut")?.addEventListener("click", () => {
    mapUi.zoom = Math.max(0.36, Number((mapUi.zoom - 0.12).toFixed(2)));
    mapApplyTransform();
  });
  mapEl("#mapBtnFit")?.addEventListener("click", () => mapFitView());

  // Directional Navigator
  const navSiblings = () => {
    const id = mapUi.selectedId;
    if (!id) return { siblings: [], idx: -1, found: null };
    const f = mapFindNode(id, rootTreeRef());
    if (!f) return { siblings: [], idx: -1, found: null };
    const siblings = f.parent ? f.parent.children : [f.node];
    return { siblings, idx: siblings.findIndex(s => s.id === id), found: f };
  };
  mapEl("#mapBtnNavParent")?.addEventListener("click", () => {
    const { found } = navSiblings();
    if (!found?.parent) {
      if (mapUi.isolateId) mapExitIsolate();
      return;
    }
    mapSelectNode(found.parent.id, true);
    mapCenterOnNode(found.parent.id);
  });
  mapEl("#mapBtnNavPrev")?.addEventListener("click", () => {
    const { siblings, idx } = navSiblings();
    if (idx > 0) {
      const id = siblings[idx - 1].id;
      mapExpandAncestors(id);
      mapSelectNode(id, true);
      mapRenderAll();
      mapCenterOnNode(id);
    }
  });
  mapEl("#mapBtnNavNext")?.addEventListener("click", () => {
    const { siblings, idx } = navSiblings();
    if (idx >= 0 && idx < siblings.length - 1) {
      const id = siblings[idx + 1].id;
      mapExpandAncestors(id);
      mapSelectNode(id, true);
      mapRenderAll();
      mapCenterOnNode(id);
    }
  });
  mapEl("#mapBtnNavChild")?.addEventListener("click", () => {
    const { found } = navSiblings();
    if (!found || !found.node.children?.length) return;
    mapUi.collapsed.delete(found.node.id);
    const childId = found.node.children[0].id;
    mapSelectNode(childId, true);
    mapRenderAll();
    mapCenterOnNode(childId);
  });
  mapEl("#mapNavPos")?.addEventListener("click", () => {
    if (mapUi.selectedId) mapCenterOnNode(mapUi.selectedId, Math.max(mapUi.zoom, 0.92));
  });

  // Inspector close
  mapEl("#mapBtnCloseInsp")?.addEventListener("click", () => {
    mapUi.inspectorOpen = false;
    mapEl("#mapInspector")?.classList.remove("is-open");
  });

  // Window listeners
  window.addEventListener("pointermove", mapHandleWindowPointerMove);
  window.addEventListener("pointerup", mapHandleWindowPointerUp);
  window.addEventListener("resize", mapHandleResize);

  // Rendering
  mapUi.collapsed.clear();
  if (mapRootTree.isEmpty) {
    mapUi.selectedId = "root";
  }
  mapRenderAll();
  if (mapUi.inspectorOpen) {
    mapEl("#mapInspector")?.classList.add("is-open");
  }
  mapFitView(false);
  setTimeout(() => { if (mapUi.mounted) mapFitView(false); }, 60);
}

function refreshMapView() {
  if (!mapUi.mounted) {
    mountMapView();
    return;
  }
  mapRootTree = buildBreatheMapTree(typeof state !== "undefined" ? state : null, typeof flow !== "undefined" ? flow : null);
  mapNodeMeta = new Map();
  mapEnsureParents(mapRootTree);
  mapUpdateCockpit();
  // When on root and actions were completed, refresh automatically
  if (mapUi.filter === "all" && mapUi.selectedId === "root" && !mapUi.inspectorOpen) {
    mapRenderAll();
    return;
  }
  // If there's a task currently focused in flow, update its cockpit/badge
  mapRenderAll();
}

function unmountMapView() {
  if (!mapUi.mounted) return;
  mapUi.mounted = false;
  mapExitFullscreen();
  window.removeEventListener("pointermove", mapHandleWindowPointerMove);
  window.removeEventListener("pointerup", mapHandleWindowPointerUp);
  window.removeEventListener("resize", mapHandleResize);
  mapDomNodes.clear();
  mapDomEdges.clear();
  mapLayout.clear();
  mapNodeMeta.clear();
}
