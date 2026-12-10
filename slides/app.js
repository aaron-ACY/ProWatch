(() => {
  "use strict";

  const slides = Array.from(document.querySelectorAll(".slide"));
  const totalSlides = slides.length;
  let currentIdx = 0;

  const progressBar = document.getElementById("progressBar");
  const topProgress = document.querySelector(".top-progress");
  const slideCounter = document.getElementById("slideCounter");
  const slideCaption = document.getElementById("slideCaption");
  const btnPrev = document.getElementById("btnPrev");
  const btnNext = document.getElementById("btnNext");
  const btnGrid = document.getElementById("btnGrid");
  const btnCloseGrid = document.getElementById("btnCloseGrid");
  const btnExportPdf = document.getElementById("btnExportPdf");
  const btnFullscreen = document.getElementById("btnFullscreen");
  const overviewModal = document.getElementById("overviewModal");
  const overviewGrid = document.getElementById("overviewGrid");

  const stageEl = document.getElementById("deck");
  const slideFrameEl = document.querySelector(".slide-frame");
  const BASE_SLIDE_W = 1180;
  const BASE_SLIDE_H = 664;
  const supportsCssZoom = typeof CSS !== "undefined" && typeof CSS.supports === "function" && CSS.supports("zoom", "1.5");

  function fitSlideFrame() {
    if (!stageEl || !slideFrameEl) return;
    const style = window.getComputedStyle(stageEl);
    const padX = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
    const padY = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0);
    const availW = Math.max(120, stageEl.clientWidth - padX);
    const availH = Math.max(120, stageEl.clientHeight - padY);
    const scale = Math.min(availW / BASE_SLIDE_W, availH / BASE_SLIDE_H);
    if (supportsCssZoom) {
      slideFrameEl.style.zoom = scale.toFixed(4);
      slideFrameEl.style.transform = "";
    } else {
      slideFrameEl.style.zoom = "";
      slideFrameEl.style.transform = `scale(${scale.toFixed(4)})`;
    }
    const isFsTv = Boolean(document.fullscreenElement) && document.body.classList.contains("tv-present-mode");
    slideFrameEl.style.boxShadow = isFsTv ? "none" : "";
  }

  fitSlideFrame();
  window.addEventListener("resize", fitSlideFrame);
  document.addEventListener("fullscreenchange", () => requestAnimationFrame(fitSlideFrame));
  if (typeof ResizeObserver !== "undefined" && stageEl) {
    new ResizeObserver(fitSlideFrame).observe(stageEl);
  }

  const hasGsap = typeof window.gsap !== "undefined";
  const hasChart = typeof window.Chart !== "undefined";
  const hasWaapi = typeof Element !== "undefined" && typeof Element.prototype.animate === "function";
  const reducedMotionMq = window.matchMedia
    ? window.matchMedia("(prefers-reduced-motion: reduce)")
    : { matches: false };

  const EASE_OUT = "cubic-bezier(0.16, 1, 0.3, 1)";
  const EASE_LEAVE = "cubic-bezier(0.22, 1, 0.36, 1)";

  let accChartInstance = null;
  let lossChartInstance = null;
  let chartInitTimer = null;
  let ambientStartTimer = null;
  let hashSyncTimer = null;
  const nnSlideIdx = slides.findIndex((s) => Boolean(s.querySelector("#nnSvg")));
  const aiChartSlideIdx = slides.findIndex((s) => Boolean(s.querySelector("#accChart")));

  let hasInitializedFirstSlide = false;
  const activeWaapiAnims = [];
  let activeCounterRaf = null;
  let activeAmbientTl = null;
  let activeAmbientTimer = null;
  let ppgRafId = null;

  function cancelActiveWaapiAnims() {
    for (let i = 0; i < activeWaapiAnims.length; i++) {
      try {
        activeWaapiAnims[i].cancel();
      } catch (_) {}
    }
    activeWaapiAnims.length = 0;
    if (activeCounterRaf !== null) {
      cancelAnimationFrame(activeCounterRaf);
      activeCounterRaf = null;
    }
  }

  // Pre-decode hidden slide PNGs & pre-init Chart.js during idle time so zero slides hitch on first visit
  function prewarmSlideAssets() {
    const imgs = Array.from(document.querySelectorAll(".slide img"));
    let idx = 0;
    const step = () => {
      if (idx >= imgs.length) {
        if (aiChartSlideIdx >= 0 && !accChartInstance) {
          initAiCharts(true);
        }
        return;
      }
      const img = imgs[idx++];
      if (typeof img.decode === "function") {
        img.decode().catch(() => {}).finally(() => {
          setTimeout(step, 25);
        });
      } else {
        setTimeout(step, 25);
      }
    };
    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(step, { timeout: 600 });
    } else {
      setTimeout(step, 200);
    }
  }
  prewarmSlideAssets();

  // Preserve original text for animated metric counters so interruption/PDF export restores exact values
  const darkBigBySlide = new WeakMap();
  slides.forEach((s) => {
    const bigs = Array.from(s.querySelectorAll(".dark-big"));
    if (bigs.length) {
      bigs.forEach((el) => {
        if (!el.hasAttribute("data-final-text")) {
          el.setAttribute("data-final-text", el.textContent.trim());
        }
      });
      darkBigBySlide.set(s, bigs);
    }
  });

  function stopAmbientSlideLoops() {
    stopNNLoop();
    if (chartInitTimer) {
      clearTimeout(chartInitTimer);
      chartInitTimer = null;
    }
    if (ambientStartTimer) {
      clearTimeout(ambientStartTimer);
      ambientStartTimer = null;
    }
    if (activeAmbientTimer) {
      clearInterval(activeAmbientTimer);
      activeAmbientTimer = null;
    }
    if (activeAmbientTl) {
      activeAmbientTl.kill();
      activeAmbientTl = null;
      if (hasGsap) {
        window.gsap.set(".hf-arrow, .watch-tag", { clearProps: "transform" });
      }
    }
    const curSlide = slides[currentIdx];
    if (curSlide) {
      curSlide.querySelectorAll(".pipe5-node.is-pulsing").forEach((n) => n.classList.remove("is-pulsing"));
    }
  }

  function resetSlideAnimatedProps(slideEl) {
    if (!slideEl) return;
    slideEl.classList.remove("leaving");
    slideEl.querySelectorAll(".is-pulsing").forEach((n) => n.classList.remove("is-pulsing"));
    const bigs = darkBigBySlide.get(slideEl);
    if (bigs) {
      for (let i = 0; i < bigs.length; i++) {
        bigs[i].textContent = bigs[i].getAttribute("data-final-text");
      }
    }
  }

  function resetAllSlidesForStaticCapture() {
    cancelActiveWaapiAnims();
    stopAmbientSlideLoops();
    stopPpgLoop();
    slides.forEach((s, i) => {
      resetSlideAnimatedProps(s);
      s.classList.toggle("active", i === currentIdx);
    });
  }

  // ==================== 1. SLIDE NAVIGATION & GPU CHOREOGRAPHY ====================
  let overviewBuilt = false;
  function buildOverviewGrid() {
    if (overviewBuilt) {
      const cards = overviewGrid.children;
      for (let i = 0; i < cards.length; i++) {
        cards[i].classList.toggle("current", i === currentIdx);
      }
      return;
    }
    overviewGrid.innerHTML = "";
    const frag = document.createDocumentFragment();
    slides.forEach((s, i) => {
      const card = document.createElement("button");
      card.className = "ov-card" + (i === currentIdx ? " current" : "");
      const title = s.getAttribute("data-title") || `Slide ${i + 1}`;
      card.innerHTML = `<span class="ov-num mono">SLIDE ${String(i + 1).padStart(2, "0")}</span><strong>${title}</strong>`;
      card.addEventListener("click", () => {
        closeOverview(true);
        goToSlide(i);
      });
      frag.appendChild(card);
    });
    overviewGrid.appendChild(frag);
    overviewBuilt = true;
  }

  function openOverview() {
    buildOverviewGrid();
    overviewModal.classList.add("open");
    overviewModal.setAttribute("aria-hidden", "false");
    if (hasGsap && !reducedMotionMq.matches) {
      const cards = overviewGrid.querySelectorAll(".ov-card");
      window.gsap.killTweensOf([overviewModal, cards]);
      window.gsap.fromTo(overviewModal, { opacity: 0 }, { opacity: 1, duration: 0.16, ease: "power2.out" });
      window.gsap.fromTo(
        cards,
        { y: 10, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.22,
          stagger: 0.01,
          ease: "power2.out",
          onComplete: () => {
            window.gsap.set(cards, { clearProps: "transform,opacity" });
          },
        }
      );
    }
  }

  function closeOverview(immediate = false) {
    if (!overviewModal.classList.contains("open")) return;
    if (immediate || !hasGsap || reducedMotionMq.matches) {
      if (hasGsap) window.gsap.killTweensOf(overviewModal);
      overviewModal.style.opacity = "";
      overviewModal.classList.remove("open");
      overviewModal.setAttribute("aria-hidden", "true");
      return;
    }
    window.gsap.to(overviewModal, {
      opacity: 0,
      duration: 0.14,
      ease: "power2.in",
      onComplete: () => {
        overviewModal.style.opacity = "";
        overviewModal.classList.remove("open");
        overviewModal.setAttribute("aria-hidden", "true");
      },
    });
  }

  function startPipelineAmbientLoop(slideEl) {
    if (reducedMotionMq.matches) return;
    const nodes = Array.from(slideEl.querySelectorAll(".pipe5-node"));
    if (!nodes.length) return;
    let step = 0;
    nodes[0].classList.add("is-pulsing");
    activeAmbientTimer = setInterval(() => {
      nodes[step].classList.remove("is-pulsing");
      step = (step + 1) % nodes.length;
      nodes[step].classList.add("is-pulsing");
    }, 1250);
  }

  function startHybridAmbientLoop(slideEl) {
    if (!hasGsap || reducedMotionMq.matches) return;
    const arrows = slideEl.querySelectorAll(".hf-arrow");
    if (!arrows.length) return;
    activeAmbientTl = window.gsap.timeline({ repeat: -1, repeatDelay: 0.7 });
    activeAmbientTl.to(arrows, {
      x: 3,
      duration: 0.42,
      stagger: 0.2,
      yoyo: true,
      repeat: 1,
      ease: "sine.inOut",
    });
  }

  function animateMetricCounters(slideEl, delayMs) {
    const bigEls = darkBigBySlide.get(slideEl);
    if (!bigEls || reducedMotionMq.matches) return;
    const specs = [];
    for (let i = 0; i < bigEls.length; i++) {
      const el = bigEls[i];
      const finalStr = el.getAttribute("data-final-text") || el.textContent.trim();
      const numMatch = finalStr.match(/^([+-]?\d+(?:\.\d+)?)(.*)$/);
      if (!numMatch) continue;
      specs.push({
        el,
        finalStr,
        targetVal: parseFloat(numMatch[1]),
        suffix: numMatch[2] || "",
        decimals: numMatch[1].includes(".") ? numMatch[1].split(".")[1].length : 0,
        lastText: "",
      });
    }
    if (!specs.length) return;
    const startT = performance.now() + delayMs;
    const dur = 460;
    function step(now) {
      if (now < startT) {
        activeCounterRaf = requestAnimationFrame(step);
        return;
      }
      const p = Math.min(1, (now - startT) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      for (let i = 0; i < specs.length; i++) {
        const s = specs[i];
        const nextText = p >= 1 ? s.finalStr : (s.targetVal * eased).toFixed(s.decimals) + s.suffix;
        if (nextText !== s.lastText) {
          s.lastText = nextText;
          s.el.textContent = nextText;
        }
      }
      if (p < 1) {
        activeCounterRaf = requestAnimationFrame(step);
      } else {
        activeCounterRaf = null;
      }
    }
    activeCounterRaf = requestAnimationFrame(step);
  }

  // Off-Main-Thread Compositor WAAPI Reveal (zero getComputedStyle reflow, native 60/120/144Hz)
  function waapiReveal(els, fromTransform, durationMs, staggerMs, baseDelayMs) {
    if (!hasWaapi || !els) return;
    const list = els instanceof Element ? [els] : els;
    for (let i = 0; i < list.length; i++) {
      const el = list[i];
      if (!el) continue;
      const anim = el.animate(
        [
          { transform: fromTransform, opacity: 0 },
          { transform: "translate3d(0, 0, 0) scale(1)", opacity: 1 },
        ],
        {
          duration: durationMs,
          delay: baseDelayMs + i * staggerMs,
          easing: EASE_OUT,
          fill: "backwards",
        }
      );
      activeWaapiAnims.push(anim);
    }
  }

  function scheduleAmbient(fn, delayMs) {
    ambientStartTimer = setTimeout(() => {
      ambientStartTimer = null;
      fn();
    }, delayMs);
  }

  function animateSlideChoreography(slideEl, isInitialLoad = false) {
    if (!hasWaapi || reducedMotionMq.matches) return;
    const t0 = isInitialLoad ? 20 : 45;

    // 1. Cover Slide
    if (slideEl.classList.contains("slide-cover")) {
      waapiReveal(slideEl.querySelector(".cover-topbar"), "translate3d(0, -10px, 0)", 320, 0, t0);
      waapiReveal(slideEl.querySelectorAll(".cover-title > span"), "translate3d(0, 16px, 0)", 380, 50, t0 + 35);
      waapiReveal(slideEl.querySelector(".cover-subtitle"), "translate3d(0, 10px, 0)", 340, 0, t0 + 140);
      waapiReveal(slideEl.querySelector(".watch-minimal, .cover-photo-card"), "translate3d(0, 12px, 0) scale(0.96)", 420, 0, t0 + 75);
      waapiReveal(slideEl.querySelector(".cover-meta"), "translate3d(0, 10px, 0)", 320, 0, t0 + 180);
      waapiReveal(slideEl.querySelector(".cover-strip"), "translate3d(18px, 0, 0)", 360, 0, t0 + 50);
      return;
    }

    // 2. Agenda Slide (6 clean rows)
    const agendaRows = slideEl.querySelectorAll(".agenda-row");
    if (agendaRows.length) {
      waapiReveal(agendaRows, "translate3d(-14px, 0, 0)", 300, 28, t0);
      return;
    }

    // 3. Problem vs Needs (2 columns)
    const missionCols = slideEl.querySelectorAll(".mission-col");
    if (missionCols.length === 2) {
      waapiReveal(missionCols[0], "translate3d(-12px, 0, 0)", 320, 0, t0);
      waapiReveal(missionCols[1], "translate3d(12px, 0, 0)", 320, 0, t0 + 55);
      return;
    }

    // 4. Audience, Objectives & Purpose (3 cards)
    const purposeCards = slideEl.querySelectorAll(".purpose-card");
    if (purposeCards.length) {
      waapiReveal(purposeCards, "translate3d(0, 14px, 0)", 340, 45, t0);
      return;
    }

    // 5. Edge-Cloud Hybrid Vision
    if (slideEl.querySelector(".vision-block")) {
      waapiReveal(slideEl.querySelector(".vision-text"), "translate3d(-12px, 0, 0)", 320, 0, t0);
      waapiReveal(slideEl.querySelector(".hybrid-flow-box"), "translate3d(0, 12px, 0)", 340, 0, t0 + 45);
      waapiReveal(slideEl.querySelector(".vision-callout"), "translate3d(0, 10px, 0)", 320, 0, t0 + 95);
      scheduleAmbient(() => startHybridAmbientLoop(slideEl), 400);
      return;
    }

    // 6. Hardware Schematic
    const hwBox = slideEl.querySelector(".hw-img-box");
    if (hwBox) {
      waapiReveal(hwBox, "translate3d(0, 12px, 0)", 340, 0, t0);
      waapiReveal(slideEl.querySelectorAll(".hw-photo-slot"), "translate3d(12px, 0, 0)", 340, 50, t0 + 45);
      return;
    }

    // 7 & 11. 5-Step TinyML Pipeline & 4-Step Software Ecosystem
    const pipeTrack = slideEl.querySelector(".pipe5-track");
    if (pipeTrack) {
      waapiReveal(pipeTrack.querySelectorAll(".pipe5-node"), "translate3d(0, 12px, 0)", 320, 40, t0);
      scheduleAmbient(() => startPipelineAmbientLoop(slideEl), 400);
      return;
    }

    // 8. Neural Network Architecture
    if (slideEl.querySelector("#nnSvg")) {
      waapiReveal(slideEl.querySelector(".nn-box"), "translate3d(0, 12px, 0)", 320, 0, t0);
      waapiReveal(slideEl.querySelector(".nn-specs-panel"), "translate3d(12px, 0, 0)", 320, 0, t0 + 45);
      return;
    }

    // 9. MPU6050 Activity Flowchart
    const actBox = slideEl.querySelector(".act-svg-box");
    if (actBox) {
      waapiReveal(actBox, "translate3d(0, 12px, 0)", 340, 0, t0);
      return;
    }

    // 10. Binary Protocol Optimization
    if (slideEl.querySelector(".tpl-proto-grid")) {
      waapiReveal(slideEl.querySelectorAll(".proto-card"), "translate3d(0, 12px, 0)", 320, 55, t0);
      waapiReveal(slideEl.querySelectorAll(".bin-slot"), "translate3d(0, 0, 0) scale(0.95)", 280, 40, t0 + 90);
      waapiReveal(slideEl.querySelector(".benefits-box"), "translate3d(12px, 0, 0)", 340, 0, t0 + 45);
      return;
    }

    // 12 & 13. Mobile App 4-Phone Mockup Showcase
    const galleryItems = slideEl.querySelectorAll(".mobile-gallery-item");
    if (galleryItems.length) {
      waapiReveal(galleryItems, "translate3d(0, 14px, 0)", 340, 40, t0);
      return;
    }

    // 14. Backend & ERD Database
    const erdBox = slideEl.querySelector(".erd-svg-box");
    if (erdBox) {
      waapiReveal(erdBox, "translate3d(0, 12px, 0)", 340, 0, t0);
      waapiReveal(slideEl.querySelector(".erd-highlights"), "translate3d(12px, 0, 0)", 340, 0, t0 + 45);
      return;
    }

    // 15. AI Benchmarks
    const aiGrid = slideEl.querySelector(".tpl-ai-grid");
    if (aiGrid) {
      waapiReveal(aiGrid.children, "translate3d(0, 12px, 0)", 340, 45, t0);
      return;
    }

    // 16. Dark Charcoal System Metrics
    const darkCards = slideEl.querySelectorAll(".dark-goal-card");
    if (darkCards.length) {
      waapiReveal(darkCards, "translate3d(0, 14px, 0)", 340, 50, t0);
      animateMetricCounters(slideEl, t0 + 30);
      waapiReveal(slideEl.querySelector(".dark-bottom-bar"), "translate3d(0, 10px, 0)", 300, 0, t0 + 120);
      return;
    }

    // 16. Finale Slide (Contributions + Roadmap)
    if (slideEl.querySelector(".tpl-finale-grid")) {
      waapiReveal(slideEl.querySelector(".bcg-quadrant-wrap"), "translate3d(-12px, 0, 0)", 340, 0, t0);
      waapiReveal(slideEl.querySelector(".pest-roadmap-wrap"), "translate3d(12px, 0, 0)", 340, 0, t0 + 45);
      return;
    }

    // 17 & 18. Demo & Closing Thank You Slides
    if (slideEl.classList.contains("slide-center-hero") || slideEl.classList.contains("slide-closing")) {
      const wordEl = slideEl.querySelector(".center-hero-word");
      if (wordEl) {
        if (!wordEl.dataset.splitDone) {
          const raw = wordEl.textContent.trim();
          wordEl.textContent = "";
          if (raw.toUpperCase() === "DEMO") {
            wordEl.classList.add("is-demo-word");
          }
          for (const ch of raw) {
            const span = document.createElement("span");
            span.className = "hero-char";
            span.textContent = ch === " " ? "\u00A0" : ch;
            wordEl.appendChild(span);
          }
          wordEl.dataset.splitDone = "1";
        }
        const chars = wordEl.querySelectorAll(".hero-char");
        waapiReveal(chars, "translate3d(0, 28px, 0) scale(0.9)", 460, 42, t0 + 30);
      }

      const topbarEl = slideEl.querySelector(".closing-topbar");
      const subEl = slideEl.querySelector(".closing-sub");
      const metaEl = slideEl.querySelector(".closing-meta");
      const stripEl = slideEl.querySelector(".closing-strip");
      if (topbarEl) waapiReveal(topbarEl, "translate3d(0, -10px, 0)", 320, 0, t0);
      if (subEl) waapiReveal(subEl, "translate3d(0, 14px, 0)", 380, 0, t0 + 280);
      if (metaEl) waapiReveal(metaEl, "translate3d(0, 12px, 0)", 360, 0, t0 + 360);
      if (stripEl) waapiReveal(stripEl, "translate3d(18px, 0, 0)", 360, 0, t0 + 50);
    }
  }

  let onSlideChangedHook = null;

  function goToSlide(idx, opts = {}) {
    const target = Math.max(0, Math.min(totalSlides - 1, idx));
    if (hasInitializedFirstSlide && target === currentIdx) return;

    const prevIdx = currentIdx;
    const dir = target >= prevIdx ? 1 : -1;
    const prevSlide = slides[prevIdx];
    const nextSlide = slides[target];

    cancelActiveWaapiAnims();
    stopAmbientSlideLoops();

    for (let i = 0; i < slides.length; i++) {
      const s = slides[i];
      if (i !== prevIdx && i !== target && (s.classList.contains("active") || s.classList.contains("leaving"))) {
        s.classList.remove("active", "leaving");
        resetSlideAnimatedProps(s);
      }
    }

    resetSlideAnimatedProps(nextSlide);
    currentIdx = target;

    const ratio = (currentIdx + 1) / totalSlides;
    progressBar.style.transform = `scaleX(${ratio.toFixed(4)})`;
    topProgress.setAttribute("aria-valuenow", String(currentIdx + 1));
    slideCounter.textContent = `${String(currentIdx + 1).padStart(2, "0")} / ${String(totalSlides).padStart(2, "0")}`;
    slideCaption.textContent = nextSlide.getAttribute("data-title") || "";

    if (hashSyncTimer) clearTimeout(hashSyncTimer);
    hashSyncTimer = setTimeout(() => {
      window.history.replaceState(null, "", `#slide-${currentIdx + 1}`);
      hashSyncTimer = null;
    }, 120);

    const canAnimateSlideTransition =
      hasInitializedFirstSlide && prevSlide && prevSlide !== nextSlide && hasWaapi && !reducedMotionMq.matches;

    if (canAnimateSlideTransition) {
      resetSlideAnimatedProps(prevSlide);
      prevSlide.classList.remove("active");
      prevSlide.classList.add("leaving");
      nextSlide.classList.remove("leaving");
      nextSlide.classList.add("active");

      const leaveAnim = prevSlide.animate(
        [
          { transform: "translate3d(0, 0, 0)" },
          { transform: `translate3d(${-dir * 22}px, 0, 0)` },
        ],
        { duration: 250, easing: EASE_LEAVE, fill: "forwards" }
      );
      leaveAnim.onfinish = () => {
        prevSlide.classList.remove("leaving");
        try {
          leaveAnim.cancel();
        } catch (_) {}
      };
      activeWaapiAnims.push(leaveAnim);

      const enterAnim = nextSlide.animate(
        [
          { transform: `translate3d(${dir * 26}px, 0, 0)`, opacity: 0 },
          { transform: "translate3d(0, 0, 0)", opacity: 1 },
        ],
        { duration: 270, easing: EASE_OUT, fill: "backwards" }
      );
      activeWaapiAnims.push(enterAnim);
    } else {
      for (let i = 0; i < slides.length; i++) {
        slides[i].classList.toggle("active", i === target);
        slides[i].classList.remove("leaving");
      }
    }

    const isInitial = !hasInitializedFirstSlide;
    hasInitializedFirstSlide = true;

    animateSlideChoreography(nextSlide, isInitial);

    if (currentIdx === 0) startPpgLoop();
    else stopPpgLoop();

    if (currentIdx === nnSlideIdx) {
      chartInitTimer = setTimeout(() => {
        chartInitTimer = null;
        if (currentIdx === nnSlideIdx) startNNLoop();
      }, 320);
    }
    if (currentIdx === aiChartSlideIdx) {
      chartInitTimer = setTimeout(() => {
        chartInitTimer = null;
        if (currentIdx === aiChartSlideIdx) initAiCharts(false);
      }, 160);
    }

    if (typeof onSlideChangedHook === "function") {
      onSlideChangedHook(currentIdx, Boolean(opts.fromSync));
    }
  }

  btnPrev.addEventListener("click", () => goToSlide(currentIdx - 1));
  btnNext.addEventListener("click", () => goToSlide(currentIdx + 1));
  btnGrid.addEventListener("click", openOverview);
  btnCloseGrid.addEventListener("click", () => closeOverview(false));

  document.querySelectorAll("[data-goto-slide]").forEach((el) => {
    el.addEventListener("click", () => {
      const targetIdx = parseInt(el.getAttribute("data-goto-slide"), 10);
      if (!Number.isNaN(targetIdx)) goToSlide(targetIdx);
    });
  });

  btnFullscreen.addEventListener("click", () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.();
    } else {
      document.exitFullscreen?.();
    }
  });

  // ==================== KEYBOARD SHORTCUTS MODAL (`) ====================
  let shortcutsModal = null;
  function ensureShortcutsModal() {
    if (shortcutsModal) return shortcutsModal;
    const isEnDoc = document.documentElement.lang === "en";
    const rows = isEnDoc
      ? [
          [["→", "Space"], "Next slide"],
          [["←"], "Previous slide"],
          [["Home", "End"], "First / Last slide"],
          [["S"], "Open / Close Script editor"],
          [["N"], "Present on TV (slides only + Laptop Script)"],
          [["Shift", "S"], "Exit TV mode & reopen Script"],
          [["F"], "Toggle Fullscreen"],
          [["G"], "Slide overview grid"],
          [["P"], "Export PDF"],
          [["`"], "Show / Hide shortcuts"],
        ]
      : [
          [["→", "Space"], "Slide tiếp theo"],
          [["←"], "Slide trước"],
          [["Home", "End"], "Về slide đầu / cuối"],
          [["F"], "Bật / tắt toàn màn hình"],
          [["G"], "Xem lưới tổng quan các slide"],
          [["P"], "Xuất file PDF"],
          [["`"], "Hiện / ẩn bảng phím tắt"],
        ];

    const modal = document.createElement("div");
    modal.id = "shortcutsModal";
    modal.className = "shortcuts-modal";
    modal.setAttribute("aria-hidden", "true");
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-label", isEnDoc ? "Keyboard Shortcuts" : "Phím tắt");

    const listHtml = rows
      .map(
        ([keys, desc]) =>
          `<div class="shortcut-row"><span>${desc}</span><span class="shortcut-keys">${keys
            .map((k) => `<kbd>${k}</kbd>`)
            .join("")}</span></div>`
      )
      .join("");

    modal.innerHTML = `<div class="shortcuts-card">
      <div class="shortcuts-head">
        <h3>${isEnDoc ? "Keyboard Shortcuts" : "Phím tắt thuyết trình"}</h3>
        <button type="button" class="hud-btn" data-close-shortcuts aria-label="Close">✕</button>
      </div>
      <div class="shortcuts-list">${listHtml}</div>
      <div class="shortcuts-foot mono">${isEnDoc ? "Press ` or Esc to close" : "Nhấn ` hoặc Esc để đóng"}</div>
    </div>`;

    modal.addEventListener("click", (e) => {
      if (e.target === modal || e.target.closest("[data-close-shortcuts]")) {
        closeShortcutsModal();
      }
    });
    document.body.appendChild(modal);
    shortcutsModal = modal;
    return modal;
  }

  function openShortcutsModal() {
    const m = ensureShortcutsModal();
    m.classList.add("open");
    m.setAttribute("aria-hidden", "false");
  }

  function closeShortcutsModal() {
    if (!shortcutsModal) return;
    shortcutsModal.classList.remove("open");
    shortcutsModal.setAttribute("aria-hidden", "true");
  }

  function toggleShortcutsModal() {
    if (shortcutsModal && shortcutsModal.classList.contains("open")) {
      closeShortcutsModal();
    } else {
      openShortcutsModal();
    }
  }

  document.addEventListener("keydown", (e) => {
    const activeEl = document.activeElement;
    const isTyping =
      activeEl &&
      (activeEl.tagName === "TEXTAREA" || activeEl.tagName === "INPUT" || activeEl.isContentEditable);

    if (isTyping) {
      if (e.key === "Escape") {
        activeEl.blur();
        if (typeof window.__closeScriptDrawer === "function") {
          window.__closeScriptDrawer();
        }
      }
      return;
    }

    const isBacktick = (e.key === "`" || e.code === "Backquote") && !e.ctrlKey && !e.metaKey && !e.altKey;
    if (shortcutsModal && shortcutsModal.classList.contains("open")) {
      if (e.key === "Escape" || isBacktick) {
        e.preventDefault();
        closeShortcutsModal();
      }
      return;
    }

    if (isBacktick) {
      e.preventDefault();
      toggleShortcutsModal();
      return;
    }

    if (overviewModal.classList.contains("open")) {
      if (e.key === "Escape" || e.key.toLowerCase() === "g") closeOverview();
      return;
    }

    if (e.key === "Escape" && document.body.classList.contains("script-open")) {
      if (typeof window.__closeScriptDrawer === "function") {
        e.preventDefault();
        window.__closeScriptDrawer();
      }
      return;
    }

    if (e.key === "ArrowRight" || e.key === " " || e.key === "PageDown") {
      if (document.activeElement?.tagName !== "BUTTON") {
        e.preventDefault();
        goToSlide(currentIdx + 1);
      }
    } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
      e.preventDefault();
      goToSlide(currentIdx - 1);
    } else if (e.key === "Home") {
      goToSlide(0);
    } else if (e.key === "End") {
      goToSlide(totalSlides - 1);
    } else if (e.key.toLowerCase() === "g") {
      openOverview();
    } else if (e.key.toLowerCase() === "f") {
      btnFullscreen.click();
    } else if (e.key.toLowerCase() === "p" && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      exportToPdf();
    } else if (typeof window.__handleScriptKey === "function" && window.__handleScriptKey(e)) {
      return;
    }
  });

  let touchStartX = 0;
  let touchStartedInDrawer = false;
  document.addEventListener("touchstart", (e) => {
    touchStartedInDrawer = Boolean(e.target && e.target.closest && e.target.closest("#scriptDrawer"));
    touchStartX = e.changedTouches[0].screenX;
  }, { passive: true });
  document.addEventListener("touchend", (e) => {
    if (touchStartedInDrawer) return;
    const dx = e.changedTouches[0].screenX - touchStartX;
    if (Math.abs(dx) > 55) {
      goToSlide(dx < 0 ? currentIdx + 1 : currentIdx - 1);
    }
  }, { passive: true });

  // ==================== 2. HERO PPG WAVE (TAUPE/ALABASTER ON CHARCOAL) ====================
  const ppgCanvas = document.getElementById("ppgWaveCanvas");
  const ppgCtx = ppgCanvas ? ppgCanvas.getContext("2d") : null;
  const heroBpmEl = document.getElementById("heroBpm");
  let ppgPhase = 0;

  function ppgSample(t) {
    const cyc = ((t % 1) + 1) % 1;
    const sys = Math.exp(-Math.pow((cyc - 0.22) / 0.065, 2)) * 1.0;
    const dic = Math.exp(-Math.pow((cyc - 0.44) / 0.085, 2)) * 0.42;
    return sys + dic;
  }

  function drawPpgFrame(advance = false) {
    if (!ppgCanvas || !ppgCtx) return;
    const w = ppgCanvas.width;
    const h = ppgCanvas.height;
    ppgCtx.clearRect(0, 0, w, h);

    ppgCtx.beginPath();
    ppgCtx.strokeStyle = "#c7bba7";
    ppgCtx.lineWidth = 2;
    for (let x = 0; x < w; x++) {
      const val = ppgSample((x / w) * 2.4 - ppgPhase);
      const y = h - 8 - val * (h - 16);
      if (x === 0) ppgCtx.moveTo(x, y);
      else ppgCtx.lineTo(x, y);
    }
    ppgCtx.stroke();

    if (advance) {
      ppgPhase += 0.013;
      if (heroBpmEl && Math.random() < 0.015) {
        heroBpmEl.textContent = String(75 + Math.floor(Math.random() * 4));
      }
    }
  }

  function renderPpg() {
    if (currentIdx !== 0) {
      ppgRafId = null;
      return;
    }
    drawPpgFrame(true);
    ppgRafId = requestAnimationFrame(renderPpg);
  }

  function startPpgLoop() {
    if (ppgRafId !== null || reducedMotionMq.matches) return;
    ppgRafId = requestAnimationFrame(renderPpg);
  }

  function stopPpgLoop() {
    if (ppgRafId !== null) {
      cancelAnimationFrame(ppgRafId);
      ppgRafId = null;
    }
  }

  drawPpgFrame(false);

  // ==================== 4. SLIDE 6 NEURAL NETWORK SVG (EDITORIAL THEME) ====================
  const nnSvg = document.getElementById("nnSvg");
  let nnLoopTl = null;
  const nnLayers = [
    { count: 6, x: 88, label: "Input (6)", color: "#262626", names: ["HR", "SpO₂", "Temp", "Height", "Weight", "BMI"] },
    { count: 8, x: 224, label: "Hidden 1 (8)", color: "#a89882" },
    { count: 6, x: 360, label: "Hidden 2 (6)", color: "#786a59" },
    { count: 1, x: 488, label: "Output (Sigmoid)", color: "#262626", names: ["risk_level"] },
  ];

  function buildNeuralNetSvg() {
    const h = 320;
    let linesHtml = "";
    let nodesHtml = "";
    const coords = nnLayers.map((layer) => {
      const gap = Math.min(36, (h - 56) / Math.max(1, layer.count - 1));
      const startY = (h - 28 - gap * (layer.count - 1)) / 2;
      return Array.from({ length: layer.count }, (_, idx) => ({
        x: layer.x,
        y: layer.count === 1 ? (h - 28) / 2 : startY + idx * gap,
      }));
    });

    for (let l = 0; l < coords.length - 1; l++) {
      for (const a of coords[l]) {
        for (const b of coords[l + 1]) {
          linesHtml += `<line class="nn-edge" data-layer="${l}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="rgba(34,34,34,0.16)" stroke-width="1.2" />`;
        }
      }
    }

    coords.forEach((layerPts, lIdx) => {
      const layer = nnLayers[lIdx];
      nodesHtml += `<text x="${layer.x}" y="308" text-anchor="middle" fill="#525252" font-size="11.5" font-weight="600" font-family="JetBrains Mono, monospace">${layer.label}</text>`;
      layerPts.forEach((pt, nIdx) => {
        nodesHtml += `<circle class="nn-node" data-layer="${lIdx}" cx="${pt.x}" cy="${pt.y}" r="11" fill="#f8f8f6" stroke="${layer.color}" stroke-width="2.4" />`;
        if (layer.names && layer.names[nIdx]) {
          const anchor = lIdx === 0 ? "end" : "start";
          const dx = lIdx === 0 ? -17 : 17;
          nodesHtml += `<text x="${pt.x + dx}" y="${pt.y + 4}" text-anchor="${anchor}" fill="#222222" font-size="12" font-weight="600" font-family="JetBrains Mono, monospace">${layer.names[nIdx]}</text>`;
        }
      });
    });

    nnSvg.innerHTML = `<g>${linesHtml}</g><g>${nodesHtml}</g>`;
  }

  const cachedNnNodes = () => nnSvg.querySelectorAll(".nn-node");
  const cachedNnEdges = () => nnSvg.querySelectorAll(".nn-edge");

  function stopNNLoop() {
    if (!nnLoopTl) return;
    nnLoopTl.kill();
    nnLoopTl = null;
    if (hasGsap) {
      window.gsap.set(cachedNnNodes(), { fill: "#f8f8f6", attr: { r: 11 } });
      window.gsap.set(cachedNnEdges(), { stroke: "rgba(34,34,34,0.16)", strokeWidth: 1.2 });
    }
  }

  function startNNLoop() {
    if (!hasGsap || reducedMotionMq.matches) return;
    stopNNLoop();
    nnLoopTl = window.gsap.timeline({ repeat: -1, repeatDelay: 0.35 });
    for (let l = 0; l < 4; l++) {
      const nodes = nnSvg.querySelectorAll(`.nn-node[data-layer="${l}"]`);
      const edges = nnSvg.querySelectorAll(`.nn-edge[data-layer="${l}"]`);
      const tStart = l * 0.28;
      nnLoopTl.fromTo(
        nodes,
        { fill: "#f8f8f6", attr: { r: 11 } },
        { fill: l === 3 || l === 0 ? "#262626" : "#a89882", attr: { r: l === 3 ? 14 : 12.8 }, duration: 0.24, yoyo: true, repeat: 1, ease: "power2.out" },
        tStart
      );
      if (edges.length) {
        nnLoopTl.fromTo(
          edges,
          { stroke: "rgba(34,34,34,0.16)", strokeWidth: 1.2 },
          { stroke: "rgba(120,106,89,0.85)", strokeWidth: 2, duration: 0.24, yoyo: true, repeat: 1, ease: "power2.out" },
          tStart + 0.06
        );
      }
    }
  }

  buildNeuralNetSvg();

  // ==================== 7. SLIDE 10 MOBILE MOCKUP ====================
  const phoneScreen = document.getElementById("phoneScreen");
  const mobileViews = {
    dashboard: `
      <div style="display:flex;justify-content:space-between;font-size:0.68rem;color:#767676"><span class="mono">PROWATCH</span><span class="mono">BLE CONNECTED</span></div>
      <div style="background:#efede8;padding:12px;text-align:center">
        <div class="mono" style="font-size:0.66rem;color:#786a59">TINYML RISK ASSESSMENT</div>
        <div class="mono" style="font-size:1.5rem;font-weight:700;color:#222222">AN TOÀN</div>
        <div class="mono" style="font-size:0.72rem;color:#525252">Score: 0.05 (Low)</div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
        <div style="background:#ffffff;border:1px solid rgba(34,34,34,0.12);padding:10px"><div style="font-size:0.66rem;color:#767676">NHỊP TIM</div><strong class="mono" style="font-size:1.15rem">76 BPM</strong></div>
        <div style="background:#ffffff;border:1px solid rgba(34,34,34,0.12);padding:10px"><div style="font-size:0.66rem;color:#767676">OXY MÁU</div><strong class="mono" style="font-size:1.15rem">98 %</strong></div>
      </div>
      <div style="background:#262626;color:#ffffff;padding:10px;display:flex;justify-content:space-between;font-size:0.74rem">
        <span>Steps: <strong class="mono">6,420</strong></span><span>Bat: <strong class="mono">90%</strong></span>
      </div>`,
    heartrate: `
      <div style="display:flex;justify-content:space-between;font-size:0.68rem;color:#767676"><span class="mono">ĐO SINH TRẮC</span><span class="mono">0x2A37</span></div>
      <div style="background:#efede8;padding:14px;text-align:center">
        <div style="font-size:0.66rem;color:#786a59">LIVE PPG STREAM</div>
        <div class="mono" style="font-size:2rem;font-weight:700">78 BPM</div>
        <div style="font-size:0.7rem;color:#525252">IR: 84,320 · Tiếp xúc tốt</div>
      </div>
      <div style="background:#ffffff;border:1px solid rgba(34,34,34,0.12);padding:10px;font-size:0.72rem">
        Lệnh BLE: <code>MEASURE_HR</code> → <code>DONE_HR:78</code>
      </div>
      <div style="background:#262626;color:#ffffff;padding:9px;text-align:center;font-size:0.74rem">Đồng bộ Supabase Realtime</div>`,
    sport: `
      <div style="display:flex;justify-content:space-between;font-size:0.68rem;color:#767676"><span class="mono">THỂ THAO</span><span class="mono">RUN · 2.4/s</span></div>
      <div style="background:#efede8;padding:12px">
        <div style="font-size:0.66rem;color:#786a59">CHẠY BỘ NGOÀI TRỜI</div>
        <div class="mono" style="font-size:1.65rem;font-weight:700">00:24:18</div>
        <div style="font-size:0.74rem;color:#525252">9.8 kcal/phút · 238 kcal</div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:0.74rem">
        <div style="background:#ffffff;border:1px solid rgba(34,34,34,0.12);padding:9px"><div>BPM TB</div><strong class="mono">134</strong></div>
        <div style="background:#ffffff;border:1px solid rgba(34,34,34,0.12);padding:9px"><div>CHẾ ĐỘ</div><strong class="mono">RUN</strong></div>
      </div>
      <div style="background:#262626;color:#c7bba7;padding:9px;font-size:0.7rem">MPU6050 50Hz FIFO đang đếm bước</div>`,
    security: `
      <div style="display:flex;justify-content:space-between;font-size:0.68rem;color:#767676"><span class="mono">THỐNG KÊ</span><span class="mono">MFA 2FA</span></div>
      <div style="background:#efede8;padding:11px;font-size:0.76rem">
        <div style="color:#786a59;font-size:0.68rem;margin-bottom:4px">TRUNG BÌNH HÔM NAY</div>
        <div style="display:flex;justify-content:space-between"><span>HR: <strong class="mono">74</strong></span><span>SpO₂: <strong class="mono">98%</strong></span><span>Risk: <strong class="mono">0.04</strong></span></div>
      </div>
      <div style="background:#ffffff;border:1px solid rgba(34,34,34,0.12);padding:10px;font-size:0.74rem">
        <strong>Thông báo đồng bộ Watch</strong><br/><span style="color:#525252">Call · SMS · Water · Health Alert</span>
      </div>
      <div style="background:#262626;color:#ffffff;padding:9px;font-size:0.72rem">Supabase Auth JWT + RLS Active</div>`,
  };

  function setMobileScreen(key) {
    if (!phoneScreen) return;
    phoneScreen.innerHTML = mobileViews[key];
    if (hasGsap) {
      window.gsap.fromTo(phoneScreen.children, { y: 8, opacity: 0 }, { y: 0, opacity: 1, duration: 0.28, stagger: 0.04 });
    }
  }
  if (phoneScreen) {
    setMobileScreen("dashboard");

    document.querySelectorAll(".m-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        document.querySelectorAll(".m-tab").forEach((t) => t.classList.remove("active"));
        tab.classList.add("active");
        setMobileScreen(tab.dataset.screen);
      });
    });
  }

  // ==================== 8. SLIDE 12 AI CHARTS (CHARCOAL & TAUPE PALETTE) ====================
  function initAiCharts(forPrint = false) {
    if (!hasChart) return;
    const targetDpr = forPrint ? Math.max(window.devicePixelRatio || 1, 3) : window.devicePixelRatio || 1;
    const animConfig = forPrint || reducedMotionMq.matches
      ? false
      : { duration: 760, easing: "easeOutQuart" };

    if (accChartInstance) {
      if (forPrint) {
        accChartInstance.options.animation = false;
        accChartInstance.options.devicePixelRatio = targetDpr;
        accChartInstance.resize();
        accChartInstance.update("none");
        lossChartInstance.options.animation = false;
        lossChartInstance.options.devicePixelRatio = targetDpr;
        lossChartInstance.resize();
        lossChartInstance.update("none");
      } else if (!reducedMotionMq.matches) {
        accChartInstance.options.animation = animConfig;
        lossChartInstance.options.animation = animConfig;
        accChartInstance.reset();
        accChartInstance.update();
        lossChartInstance.reset();
        lossChartInstance.update();
      }
      return;
    }

    const epochs = Array.from({ length: 15 }, (_, i) => `E${i + 1}`);
    const trainAcc = [0.933, 0.985, 0.994, 0.997, 0.9985, 0.9991, 0.9994, 0.9995, 0.9996, 0.9996, 0.9997, 0.9997, 0.9997, 0.9997, 0.9997];
    const valAcc = [0.974, 0.993, 0.997, 0.9988, 0.9992, 0.9994, 0.9995, 0.9996, 0.9996, 0.9997, 0.9997, 0.9997, 0.9997, 0.9997, 0.9997];

    const trainLoss = [0.175, 0.052, 0.026, 0.018, 0.014, 0.0125, 0.0119, 0.0115, 0.0113, 0.0112, 0.0111, 0.0111, 0.0110, 0.0110, 0.0110];
    const valLoss = [0.088, 0.031, 0.019, 0.015, 0.013, 0.0121, 0.0116, 0.0114, 0.0112, 0.0111, 0.0111, 0.0111, 0.0111, 0.0111, 0.0111];

    const commonOpts = {
      responsive: true,
      maintainAspectRatio: false,
      devicePixelRatio: targetDpr,
      animation: animConfig,
      plugins: { legend: { labels: { color: "#222222", font: { size: 11 } } } },
      scales: {
        x: { grid: { color: "rgba(34,34,34,0.07)" }, ticks: { color: "#525252", font: { size: 10 } } },
        y: { grid: { color: "rgba(34,34,34,0.07)" }, ticks: { color: "#525252", font: { size: 10 } } },
      },
    };

    accChartInstance = new window.Chart(document.getElementById("accChart").getContext("2d"), {
      type: "line",
      data: {
        labels: epochs,
        datasets: [
          { label: "Train Acc", data: trainAcc, borderColor: "#262626", backgroundColor: "rgba(38,38,38,0.08)", tension: 0.3, borderWidth: 2, pointRadius: 2 },
          { label: "Val Acc", data: valAcc, borderColor: "#a89882", backgroundColor: "rgba(168,152,130,0.12)", tension: 0.3, borderWidth: 2, pointRadius: 2 },
        ],
      },
      options: { ...commonOpts, scales: { ...commonOpts.scales, y: { ...commonOpts.scales.y, min: 0.92, max: 1.002 } } },
    });

    lossChartInstance = new window.Chart(document.getElementById("lossChart").getContext("2d"), {
      type: "line",
      data: {
        labels: epochs,
        datasets: [
          { label: "Train Loss", data: trainLoss, borderColor: "#262626", backgroundColor: "rgba(38,38,38,0.08)", tension: 0.3, borderWidth: 2, pointRadius: 2 },
          { label: "Val Loss", data: valLoss, borderColor: "#786a59", backgroundColor: "rgba(120,106,89,0.12)", tension: 0.3, borderWidth: 2, pointRadius: 2 },
        ],
      },
      options: { ...commonOpts, scales: { ...commonOpts.scales, y: { ...commonOpts.scales.y, min: 0, max: 0.19 } } },
    });
  }

  // ==================== 9. HIGH-QUALITY VECTOR PDF EXPORT ====================
  function prepareForPrintSync() {
    closeOverview(true);
    resetAllSlidesForStaticCapture();
    drawPpgFrame(false);

    const aiSlide = aiChartSlideIdx >= 0 ? slides[aiChartSlideIdx] : null;
    const needsPrepLayout = aiSlide && !aiSlide.classList.contains("active");
    if (needsPrepLayout) aiSlide.classList.add("print-prep-hidden");
    initAiCharts(true);
    if (needsPrepLayout) aiSlide.classList.remove("print-prep-hidden");
  }

  async function prepareForPrint() {
    prepareForPrintSync();
    if (document.fonts && document.fonts.ready) {
      try {
        await document.fonts.ready;
      } catch (_) {}
    }
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  }

  async function prepareImagesForCapture() {
    const restored = [];
    const offline = window.__PROWATCH_OFFLINE_ASSETS || {};
    const imgs = Array.from(document.querySelectorAll(".slide img"));
    for (const img of imgs) {
      const origSrc = img.getAttribute("src") || "";
      if (!origSrc || origSrc.startsWith("data:")) continue;
      let needsSwap = window.location.protocol === "file:";
      if (!needsSwap) {
        try {
          const resp = await fetch(img.src);
          if (!resp.ok) needsSwap = true;
        } catch (_) {
          needsSwap = true;
        }
      }
      if (needsSwap) {
        let replacementDataUrl = null;
        if (offline.hardwareSchematicDataUrl && origSrc.includes("hardware-schematic")) {
          replacementDataUrl = offline.hardwareSchematicDataUrl;
        } else if (offline.viewAppDataUrls) {
          const baseName = origSrc.split("/").pop();
          if (baseName && offline.viewAppDataUrls[baseName]) {
            replacementDataUrl = offline.viewAppDataUrls[baseName];
          }
        }
        if (replacementDataUrl) {
          img.src = replacementDataUrl;
          restored.push(() => {
            img.setAttribute("src", origSrc);
          });
        }
      }
      try {
        await img.decode();
      } catch (_) {}
    }
    return () => restored.forEach((fn) => fn());
  }

  function prepareStylesForCapture() {
    const offline = window.__PROWATCH_OFFLINE_ASSETS || {};
    let inlineStyle = null;
    const isFileProtocol = window.location.protocol === "file:";
    if (isFileProtocol && offline.stylesCss) {
      inlineStyle = document.createElement("style");
      inlineStyle.id = "__pdfInlineCss";
      inlineStyle.textContent = offline.stylesCss;
      document.head.appendChild(inlineStyle);
    }
    return () => {
      if (inlineStyle && inlineStyle.parentNode) {
        inlineStyle.parentNode.removeChild(inlineStyle);
      }
    };
  }

  function triggerBlobDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  const isEn = document.documentElement.lang === "en";
  const btnLangSwitch = document.getElementById("btnLangSwitch");

  let pdfOverlayEl = null;
  function ensurePdfOverlay() {
    if (pdfOverlayEl) return pdfOverlayEl;
    const el = document.createElement("div");
    el.id = "pdfExportOverlay";
    el.className = "pdf-export-overlay";
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    el.innerHTML = `<div class="pdf-export-card">
      <div class="pdf-export-top">
        <div class="pdf-export-icon">
          <div class="pdf-spinner"></div>
          <svg class="pdf-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
            <path d="M5 13l4.5 4.5L19 7.5" />
          </svg>
        </div>
        <div class="pdf-export-titles">
          <div id="pdfOverlayTitle" class="pdf-export-title"></div>
          <div id="pdfOverlaySub" class="pdf-export-sub"></div>
        </div>
      </div>
      <div class="pdf-export-progress-row">
        <div class="pdf-export-bar"><div id="pdfOverlayFill" class="pdf-export-bar-fill"></div></div>
        <span id="pdfOverlayPct" class="pdf-export-pct mono">0%</span>
      </div>
    </div>`;
    document.body.appendChild(el);
    pdfOverlayEl = el;
    return el;
  }

  function setPdfOverlayState({ open, done = false, title = "", sub = "", pct = 0 }) {
    const el = ensurePdfOverlay();
    el.classList.toggle("open", Boolean(open));
    el.classList.toggle("is-done", Boolean(done));
    const titleEl = el.querySelector("#pdfOverlayTitle");
    const subEl = el.querySelector("#pdfOverlaySub");
    const fillEl = el.querySelector("#pdfOverlayFill");
    const pctEl = el.querySelector("#pdfOverlayPct");
    if (titleEl && title) titleEl.textContent = title;
    if (subEl) subEl.textContent = sub;
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    if (fillEl) fillEl.style.width = `${clamped}%`;
    if (pctEl) pctEl.textContent = `${clamped}%`;
  }

  async function exportToPdf() {
    if (!btnExportPdf || btnExportPdf.disabled) return;
    const labelEl = btnExportPdf.querySelector("span");
    const prevLabel = labelEl ? labelEl.textContent : "";
    btnExportPdf.disabled = true;
    if (labelEl) labelEl.textContent = isEn ? "Preparing..." : "Đang chuẩn bị...";

    const canDirectExport =
      typeof window.modernScreenshot?.domToCanvas === "function" &&
      typeof window.jspdf?.jsPDF === "function";

    if (!canDirectExport) {
      try {
        await prepareForPrint();
        window.print();
      } finally {
        btnExportPdf.disabled = false;
        if (labelEl) labelEl.textContent = prevLabel;
      }
      return;
    }

    const wasOnNN = currentIdx === nnSlideIdx;
    let restoreImages = () => {};
    let restoreStyles = () => {};
    let exportCompleted = false;
    try {
      closeOverview(true);
      setPdfOverlayState({
        open: true,
        done: false,
        title: isEn ? "Exporting PDF..." : "Đang xuất file PDF...",
        sub: isEn ? "Preparing slides and fonts..." : "Đang chuẩn bị slide và phông chữ...",
        pct: 4,
      });

      resetAllSlidesForStaticCapture();
      drawPpgFrame(false);

      if (document.fonts && document.fonts.ready) {
        try {
          await document.fonts.ready;
        } catch (_) {}
      }

      restoreStyles = prepareStylesForCapture();
      restoreImages = await prepareImagesForCapture();

      const PDF_W = 1180;
      const PDF_H = 664;
      const CAPTURE_SCALE = 2.5;
      const doc = new window.jspdf.jsPDF({
        orientation: "landscape",
        unit: "px",
        format: [PDF_W, PDF_H],
        hotfixes: ["px_scaling"],
        compress: true,
      });

      for (let i = 0; i < slides.length; i++) {
        const slideEl = slides[i];
        const slideTitle = slideEl.getAttribute("data-title") || `Slide ${i + 1}`;
        const pct = Math.round(8 + ((i + 1) / totalSlides) * 86);
        if (labelEl) {
          const prefix = isEn ? "Export" : "Xuất";
          labelEl.textContent = `${prefix} ${String(i + 1).padStart(2, "0")}/${String(totalSlides).padStart(2, "0")}...`;
        }
        setPdfOverlayState({
          open: true,
          done: false,
          title: isEn ? "Exporting PDF..." : "Đang xuất file PDF...",
          sub: `${isEn ? "Rendering" : "Đang xử lý"} ${String(i + 1).padStart(2, "0")}/${String(totalSlides).padStart(2, "0")} · ${slideTitle}`,
          pct,
        });

        const wasActive = slideEl.classList.contains("active");
        slideEl.classList.add("pdf-capture-target");

        if (i === 0) drawPpgFrame(false);
        if (i === aiChartSlideIdx) initAiCharts(true);

        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

        const captureOpts = {
          width: PDF_W,
          height: PDF_H,
          scale: CAPTURE_SCALE,
          style: {
            position: "relative",
            inset: "0",
            left: "0",
            top: "0",
            margin: "0",
            transform: "none",
            zoom: "1",
          },
          backgroundColor: slideEl.classList.contains("slide-dark") || slideEl.classList.contains("slide-cover")
            ? "#262626"
            : "#f8f8f6",
        };

        let canvas;
        try {
          canvas = await window.modernScreenshot.domToCanvas(slideEl, captureOpts);
        } catch (_) {
          canvas = await window.modernScreenshot.domToCanvas(slideEl, { ...captureOpts, font: false });
        }

        slideEl.classList.remove("pdf-capture-target");
        if (!wasActive) {
          resetSlideAnimatedProps(slideEl);
        }

        const imgData = canvas.toDataURL("image/jpeg", 0.96);
        if (i > 0) doc.addPage([PDF_W, PDF_H], "landscape");
        doc.addImage(imgData, "JPEG", 0, 0, PDF_W, PDF_H, undefined, "FAST");
      }

      const fileName = isEn ? "ProWatch-AI-Presentation-EN.pdf" : "ProWatch-AI-Presentation.pdf";
      setPdfOverlayState({
        open: true,
        done: false,
        title: isEn ? "Finalizing PDF..." : "Đang đóng gói file PDF...",
        sub: fileName,
        pct: 97,
      });

      const pdfBlob = doc.output("blob");
      triggerBlobDownload(pdfBlob, fileName);
      exportCompleted = true;

      setPdfOverlayState({
        open: true,
        done: true,
        title: isEn ? "PDF Export Complete!" : "Xuất PDF thành công!",
        sub: fileName,
        pct: 100,
      });
      await new Promise((r) => setTimeout(r, 1150));
      setPdfOverlayState({ open: false, done: false, pct: 0 });
    } catch (err) {
      console.warn("Direct PDF export fallback to print dialog:", err);
      setPdfOverlayState({ open: false, done: false, pct: 0 });
      slides.forEach((s) => s.classList.remove("pdf-capture-target"));
      await prepareForPrint();
      window.print();
    } finally {
      if (!exportCompleted) {
        setPdfOverlayState({ open: false, done: false, pct: 0 });
      }
      restoreImages();
      restoreStyles();
      if (wasOnNN || slides[currentIdx]) resumeAmbientForCurrentSlide();
      btnExportPdf.disabled = false;
      if (labelEl) labelEl.textContent = prevLabel;
    }
  }

  function resumeAmbientForCurrentSlide() {
    const curSlide = slides[currentIdx];
    if (!curSlide) return;
    if (currentIdx === 0) startPpgLoop();
    if (currentIdx === nnSlideIdx) startNNLoop();
    if (curSlide.querySelector(".pipe5-track")) startPipelineAmbientLoop(curSlide);
    if (curSlide.querySelector(".vision-block")) startHybridAmbientLoop(curSlide);
  }

  if (btnExportPdf) {
    btnExportPdf.addEventListener("click", exportToPdf);
  }
  if (btnLangSwitch) {
    btnLangSwitch.addEventListener("click", () => {
      const baseHref = btnLangSwitch.getAttribute("href").split("#")[0];
      btnLangSwitch.setAttribute("href", `${baseHref}#slide-${currentIdx + 1}`);
    });
  }
  window.addEventListener("beforeprint", prepareForPrintSync);
  window.addEventListener("afterprint", resumeAmbientForCurrentSlide);

  // ==================== ENGLISH PRESENTER & SCRIPT PROMPTER ====================
  const scriptDrawer = document.getElementById("scriptDrawer");
  const btnScriptPanel = document.getElementById("btnScriptPanel");
  const btnPresentTv = document.getElementById("btnPresentTv");
  const scriptStore = window.__PROWATCH_SCRIPT_STORE;

  if (isEn && scriptDrawer && scriptStore) {
    const scriptDrawerCounter = document.getElementById("scriptDrawerCounter");
    const scriptDrawerTitle = document.getElementById("scriptDrawerTitle");
    const scriptDrawerTextarea = document.getElementById("scriptDrawerTextarea");
    const scriptDrawerPreview = document.getElementById("scriptDrawerPreview");
    const scriptDrawerStatus = document.getElementById("scriptDrawerStatus");
    const btnScriptLang = document.getElementById("btnScriptLang");
    const btnScriptMode = document.getElementById("btnScriptMode");
    const btnCloseScript = document.getElementById("btnCloseScript");
    const btnScriptSample = document.getElementById("btnScriptSample");
    const btnScriptClear = document.getElementById("btnScriptClear");
    const btnDrawerPresent = document.getElementById("btnDrawerPresent");

    const urlParams = new URLSearchParams(window.location.search);
    const lockedTvStage = urlParams.get("tv") === "1";
    let isPreviewMode = false;
    let presenterWin = null;
    const presenterChannel =
      typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(scriptStore.CHANNEL_NAME) : null;

    if (lockedTvStage) {
      document.body.classList.add("tv-present-mode");
    }

    function sendPresenterMsg(msg) {
      if (presenterWin && !presenterWin.closed) {
        try {
          presenterWin.postMessage(msg, "*");
        } catch (_) {}
      }
      if (window.opener && !window.opener.closed) {
        try {
          window.opener.postMessage(msg, "*");
        } catch (_) {}
      }
      if (presenterChannel) {
        try {
          presenterChannel.postMessage(msg);
        } catch (_) {}
      }
      if (msg.type === "PROWATCH_SLIDE_SYNC") {
        scriptStore.safeStorageSet(
          scriptStore.SYNC_STORAGE_KEY,
          JSON.stringify({ index: msg.index, ts: Date.now() })
        );
      }
    }

    function renderScriptDrawerContent() {
      const lang = scriptStore.getScriptLang ? scriptStore.getScriptLang() : "en";
      const isViScript = lang === "vi";
      const slideNum = String(currentIdx + 1).padStart(2, "0");
      const totalStr = String(totalSlides).padStart(2, "0");
      const sampleEntry = scriptStore.getSampleList ? scriptStore.getSampleList(lang)[currentIdx] : null;
      const title =
        (isViScript && sampleEntry?.title) ||
        slides[currentIdx]?.getAttribute("data-title") ||
        `Slide ${currentIdx + 1}`;
      scriptDrawerCounter.textContent = `SCRIPT (${lang.toUpperCase()}) · ${slideNum} / ${totalStr}`;
      scriptDrawerTitle.textContent = title;
      if (btnScriptLang) {
        btnScriptLang.textContent = isViScript ? "VI → EN" : "EN → VI";
        btnScriptLang.title = isViScript
          ? "Chuyển sang script Tiếng Anh (EN)"
          : "Chuyển sang script Tiếng Việt (VI)";
      }

      const rawText = scriptStore.getUserScript(currentIdx, lang);
      if (scriptDrawerTextarea.value !== rawText) {
        scriptDrawerTextarea.value = rawText;
      }
      scriptStore.renderScriptToElement(
        scriptDrawerPreview,
        rawText,
        isViScript
          ? "Chưa có script tiếng Việt cho slide này. Chuyển sang Edit để nhập."
          : "No script entered for this slide yet. Switch to Edit to write or paste your own script."
      );
    }

    function openScriptDrawer() {
      if (document.body.classList.contains("tv-present-mode")) return;
      renderScriptDrawerContent();
      scriptDrawer.classList.add("open");
      scriptDrawer.setAttribute("aria-hidden", "false");
      document.body.classList.add("script-open");
      if (btnScriptPanel) btnScriptPanel.classList.add("is-active");
      requestAnimationFrame(fitSlideFrame);
    }

    function closeScriptDrawer() {
      scriptDrawer.classList.remove("open");
      scriptDrawer.setAttribute("aria-hidden", "true");
      document.body.classList.remove("script-open");
      if (btnScriptPanel) btnScriptPanel.classList.remove("is-active");
      requestAnimationFrame(fitSlideFrame);
    }

    function toggleScriptDrawer() {
      if (scriptDrawer.classList.contains("open")) {
        closeScriptDrawer();
      } else {
        openScriptDrawer();
      }
    }

    function setPreviewMode(preview) {
      isPreviewMode = Boolean(preview);
      scriptDrawerTextarea.hidden = isPreviewMode;
      scriptDrawerPreview.hidden = !isPreviewMode;
      btnScriptMode.textContent = isPreviewMode ? "Edit" : "Preview";
      if (isPreviewMode) {
        renderScriptDrawerContent();
      } else {
        scriptDrawerTextarea.focus();
      }
    }

    function launchTvPresentationMode() {
      // Immediately hide all script UI on this slide window so the TV only displays slides
      closeScriptDrawer();
      document.body.classList.add("tv-present-mode");

      const targetUrl = `presenter-en.html#slide-${currentIdx + 1}`;
      if (presenterWin && !presenterWin.closed) {
        presenterWin.focus();
        sendPresenterMsg({ type: "PROWATCH_SLIDE_SYNC", index: currentIdx });
        return;
      }
      presenterWin = window.open(
        targetUrl,
        "prowatchPresenter",
        "width=1160,height=740,menubar=no,toolbar=no,location=no,status=no"
      );
      if (presenterWin) {
        setTimeout(() => sendPresenterMsg({ type: "PROWATCH_SLIDE_SYNC", index: currentIdx }), 250);
      }
    }

    window.__closeScriptDrawer = closeScriptDrawer;
    window.__handleScriptKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return false;
      const k = e.key.toLowerCase();
      if (k === "s" && e.shiftKey && !lockedTvStage) {
        e.preventDefault();
        document.body.classList.remove("tv-present-mode");
        openScriptDrawer();
        return true;
      }
      if (k === "s" && !document.body.classList.contains("tv-present-mode")) {
        e.preventDefault();
        toggleScriptDrawer();
        return true;
      }
      if (k === "n" && !document.body.classList.contains("tv-present-mode")) {
        e.preventDefault();
        launchTvPresentationMode();
        return true;
      }
      return false;
    };

    onSlideChangedHook = (idx, fromSync) => {
      renderScriptDrawerContent();
      if (!fromSync) {
        sendPresenterMsg({ type: "PROWATCH_SLIDE_SYNC", index: idx });
      }
    };

    if (btnScriptPanel) btnScriptPanel.addEventListener("click", toggleScriptDrawer);
    if (btnCloseScript) btnCloseScript.addEventListener("click", closeScriptDrawer);
    if (btnScriptLang && scriptStore.setScriptLang) {
      btnScriptLang.addEventListener("click", () => {
        const nextLang = scriptStore.getScriptLang() === "vi" ? "en" : "vi";
        scriptStore.setScriptLang(nextLang);
        scriptDrawerStatus.textContent = nextLang === "vi" ? "Script: Tiếng Việt" : "Script: English";
        renderScriptDrawerContent();
        sendPresenterMsg({ type: "PROWATCH_SCRIPT_LANG", lang: nextLang });
      });
    }
    if (btnScriptMode) btnScriptMode.addEventListener("click", () => setPreviewMode(!isPreviewMode));
    if (btnPresentTv) btnPresentTv.addEventListener("click", launchTvPresentationMode);
    if (btnDrawerPresent) btnDrawerPresent.addEventListener("click", launchTvPresentationMode);

    scriptDrawerTextarea.addEventListener("input", () => {
      const val = scriptDrawerTextarea.value;
      scriptStore.setUserScript(currentIdx, val);
      scriptDrawerStatus.textContent = "Saved";
      sendPresenterMsg({ type: "PROWATCH_SCRIPT_UPDATED", index: currentIdx, text: val });
    });

    btnScriptSample.addEventListener("click", () => {
      const text = scriptStore.loadSampleForSlide(currentIdx);
      scriptDrawerTextarea.value = text;
      scriptDrawerStatus.textContent = "Sample loaded";
      renderScriptDrawerContent();
      sendPresenterMsg({ type: "PROWATCH_SCRIPT_UPDATED", index: currentIdx, text });
    });

    btnScriptClear.addEventListener("click", () => {
      scriptStore.setUserScript(currentIdx, "");
      scriptDrawerTextarea.value = "";
      scriptDrawerStatus.textContent = "Cleared";
      renderScriptDrawerContent();
      sendPresenterMsg({ type: "PROWATCH_SCRIPT_UPDATED", index: currentIdx, text: "" });
    });

    function handlePresenterSyncMessage(data) {
      if (!data || typeof data !== "object") return;
      if (data.type === "PROWATCH_SLIDE_SYNC" && typeof data.index === "number") {
        if (data.index !== currentIdx) {
          goToSlide(data.index, { fromSync: true });
        }
      } else if (data.type === "PROWATCH_SCRIPT_UPDATED" && typeof data.index === "number") {
        if (data.index === currentIdx) {
          renderScriptDrawerContent();
        }
      } else if (data.type === "PROWATCH_SCRIPT_LANG" && typeof data.lang === "string") {
        if (scriptStore.setScriptLang) scriptStore.setScriptLang(data.lang);
        renderScriptDrawerContent();
      } else if (data.type === "PROWATCH_PING") {
        sendPresenterMsg({ type: "PROWATCH_SLIDE_SYNC", index: currentIdx });
      } else if (data.type === "PROWATCH_EXIT_TV") {
        document.body.classList.remove("tv-present-mode");
        if (document.fullscreenElement) {
          document.exitFullscreen?.();
        }
        requestAnimationFrame(fitSlideFrame);
      }
    }

    window.addEventListener("message", (e) => handlePresenterSyncMessage(e.data));
    if (presenterChannel) {
      presenterChannel.addEventListener("message", (e) => handlePresenterSyncMessage(e.data));
    }
    window.addEventListener("storage", (e) => {
      if (
        e.key === scriptStore.STORAGE_KEY ||
        e.key === scriptStore.STORAGE_KEY_VI ||
        e.key === scriptStore.LANG_KEY
      ) {
        renderScriptDrawerContent();
      } else if (e.key === scriptStore.SYNC_STORAGE_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (typeof parsed.index === "number" && parsed.index !== currentIdx) {
            goToSlide(parsed.index, { fromSync: true });
          }
        } catch (_) {}
      }
    });
  }

  // ==================== INIT FROM URL HASH ====================
  function syncFromHash() {
    const hashMatch = window.location.hash.match(/^#slide-(\d+)$/);
    const idx = hashMatch ? parseInt(hashMatch[1], 10) - 1 : 0;
    goToSlide(Number.isNaN(idx) ? 0 : idx);
  }
  window.addEventListener("hashchange", syncFromHash);
  syncFromHash();
})();
