"use strict";

var motionAfterRender = (function () {
  const GROUPS = [
    { selector: ".plan-row", duration: 700, distance: 16 },
    { selector: ".areas > .card", duration: 640, distance: 14 },
    { selector: ".garden-grid > .habit-card", duration: 600, distance: 12 },
    { selector: ".habits-table tbody tr", duration: 560, distance: 10 },
    { selector: ".report .card", duration: 720, distance: 14 }
  ];
  const FILL_SELECTOR = ".progress, .cat-track span";
  const EASE = "cubic-bezier(0.22, 0.85, 0.3, 1)";
  const STAGGER = 55;
  const MAX_STEPS = 8;

  let observer = null;
  let generation = 0;
  let pending = new Set();
  const played = new WeakMap();

  function reducedMotion() {
    try {
      return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch {
      return false;
    }
  }

  function restore(record) {
    if (!pending.delete(record)) return;
    const { el, opacity, transform, transformOrigin } = record;
    if (!el || !el.style) return;
    el.style.opacity = opacity;
    el.style.transform = transform;
    el.style.transformOrigin = transformOrigin;
  }

  function cleanup() {
    generation++;
    if (observer) {
      try { observer.disconnect(); } catch {}
      observer = null;
    }
    for (const record of Array.from(pending)) restore(record);
    pending.clear();
  }

  function canAnimate(el) {
    return !!el && (typeof el === "object" || typeof el === "function") && typeof el.animate === "function" && !!el.style;
  }

  function claim(el, pageKey) {
    if (played.get(el) === pageKey) return false;
    played.set(el, pageKey);
    return true;
  }

  function hide(el, styles, job) {
    const record = {
      el,
      opacity: el.style.opacity,
      transform: el.style.transform,
      transformOrigin: el.style.transformOrigin
    };
    el.style.opacity = styles.opacity;
    el.style.transform = styles.transform;
    if (styles.transformOrigin) el.style.transformOrigin = styles.transformOrigin;
    pending.add(record);
    job.pending.push(record);
  }

  function play(el, frames, options) {
    if (!el || typeof el.animate !== "function") return;
    try {
      el.animate(frames, options);
    } catch {}
  }

  function riseFrames(distance) {
    return [
      { opacity: 0, transform: `translateY(${distance}px) scale(0.985)` },
      { opacity: 1, offset: 0.72, transform: "translateY(-2px) scale(1.002)" },
      { opacity: 1, transform: "translateY(0) scale(1)" }
    ];
  }

  function fillFrames() {
    return [
      { opacity: 0.65, transform: "scaleX(0)", transformOrigin: "left center" },
      { opacity: 1, transform: "scaleX(1)", transformOrigin: "left center" }
    ];
  }

  function isTrackFill(el) {
    return typeof el.matches === "function" && el.matches(".cat-track span");
  }

  function motionAfterRender(main, entering, page) {
    cleanup();
    if (!entering || !main || typeof main.querySelectorAll !== "function") return;
    if (reducedMotion() || typeof IntersectionObserver !== "function") return;

    const token = generation;
    const pageKey = page == null ? "" : String(page);
    const jobs = new Map();
    const coveredFills = new WeakSet();

    function jobFor(target) {
      let job = jobs.get(target);
      if (!job) {
        job = { target, pending: [], actions: [], done: false };
        jobs.set(target, job);
      }
      return job;
    }

    function revealJob(job) {
      if (!job || job.done) return;
      job.done = true;
      for (const record of job.pending) restore(record);
      job.pending.length = 0;
      for (const action of job.actions) {
        try { action(); } catch {}
      }
    }

    function addFill(fill, job, delay) {
      const track = isTrackFill(fill);
      hide(fill, { opacity: "0.65", transform: "scaleX(0)", transformOrigin: "left center" }, job);
      job.actions.push(() => play(fill, fillFrames(), {
        duration: track ? 720 : 680,
        delay,
        easing: EASE,
        fill: "backwards"
      }));
    }

    for (const group of GROUPS) {
      const items = Array.from(main.querySelectorAll(group.selector));
      items.forEach((el, index) => {
        if (!canAnimate(el) || !claim(el, pageKey)) return;
        const distance = group.distance;
        const delay = Math.min(index, MAX_STEPS) * STAGGER;
        const duration = Math.min(750, group.duration + (index % 3) * 15);
        const job = jobFor(el);
        hide(el, { opacity: "0", transform: `translateY(${distance}px) scale(0.985)` }, job);
        job.actions.push(() => play(el, riseFrames(distance), {
          duration,
          delay,
          easing: EASE,
          fill: "backwards"
        }));
        const fills = typeof el.querySelectorAll === "function" ? Array.from(el.querySelectorAll(FILL_SELECTOR)) : [];
        fills.forEach((fill, fillIndex) => {
          coveredFills.add(fill);
          if (!canAnimate(fill) || !claim(fill, pageKey)) return;
          addFill(fill, job, delay + 100 + Math.min(fillIndex, 5) * 65);
        });
      });
    }

    let fillOrder = 0;
    const remainingFills = Array.from(main.querySelectorAll(FILL_SELECTOR));
    for (const fill of remainingFills) {
      if (coveredFills.has(fill)) continue;
      if (!canAnimate(fill) || !claim(fill, pageKey)) continue;
      let target = fill;
      if (isTrackFill(fill) && typeof fill.closest === "function") target = fill.closest(".cat-track") || fill;
      const job = jobFor(target);
      const delay = 100 + Math.min(fillOrder, MAX_STEPS) * STAGGER;
      fillOrder++;
      addFill(fill, job, delay);
    }

    if (!jobs.size) return;

    let io = null;
    try {
      io = new IntersectionObserver((entries) => {
        if (token !== generation) return;
        for (const entry of entries) {
          if (!entry || !entry.isIntersecting) continue;
          const job = jobs.get(entry.target);
          if (!job) continue;
          jobs.delete(entry.target);
          if (io) {
            try { io.unobserve(entry.target); } catch {}
          }
          revealJob(job);
        }
        if (!jobs.size && io) {
          try { io.disconnect(); } catch {}
          if (observer === io) observer = null;
        }
      }, { root: null, rootMargin: "0px 0px 80px 0px", threshold: 0 });
    } catch {
      io = null;
    }

    if (!io) {
      for (const job of jobs.values()) revealJob(job);
      jobs.clear();
      return;
    }

    observer = io;
    try {
      if (!jobs.size) {
        io.disconnect();
        if (observer === io) observer = null;
        return;
      }
      for (const target of Array.from(jobs.keys())) {
        if (!jobs.has(target)) continue;
        io.observe(target);
      }
    } catch {
      try { io.disconnect(); } catch {}
      if (observer === io) observer = null;
      for (const job of jobs.values()) revealJob(job);
      jobs.clear();
    }
  }

  return motionAfterRender;
})();

globalThis.motionAfterRender = motionAfterRender;
