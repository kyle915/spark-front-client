(function initSparkShowcase() {
  'use strict';

  const params = new URLSearchParams(window.location.search);
  const screenshotMode = params.get('screenshot') === '1';
  const urlP = params.has('p') ? clamp01(Number(params.get('p'))) : null;
  const reducedMotionParam = params.get('reducedMotion') === '1';
  const reducedMotionMedia =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const reducedMotion = reducedMotionParam || reducedMotionMedia;

  if (reducedMotion) {
    document.documentElement.classList.add('is-reduced-motion');
  }

  const finePointer =
    !screenshotMode &&
    !reducedMotion &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  const track = document.getElementById('scroll-track');
  const chrome = document.getElementById('site-chrome');
  const brandMark = document.getElementById('brand-mark');
  const wipeCol = document.getElementById('wipe-col');
  const wipeSlab = document.getElementById('wipe-slab');
  const coverTitleWrap = document.getElementById('cover-title-wrap');

  const scenes = [1, 2, 3, 4, 5].map((idx) => {
    const el = document.getElementById(`scene-${idx}`);
    return {
      idx,
      el,
      sceneLayer: el.querySelector('[data-depth="scene"]'),
      midLayer: el.querySelector('[data-depth="mid"]'),
      nearLayer: el.querySelector('[data-depth="near"]'),
      copy: document.getElementById(`copy-${idx}`),
    };
  });

  // Transition windows (non-overlapping, matched to qa_capture.mjs --transitions)
  // T1: 0.16 -> 0.25 (S1 -> S2, fluted oak column right-to-left)
  // T2: 0.38 -> 0.47 (S2 -> S3, basalt lintel bottom-to-top)
  // T3: 0.60 -> 0.69 (S3 -> S4, fluted oak column left-to-right)
  // T4: 0.80 -> 0.89 (S4 -> S5, basalt lintel top-to-bottom)
  const TRANSITIONS = [
    { start: 0.16, end: 0.25, kind: 'col-rtl', from: 0, to: 1 },
    { start: 0.38, end: 0.47, kind: 'slab-btt', from: 1, to: 2 },
    { start: 0.60, end: 0.69, kind: 'col-ltr', from: 2, to: 3 },
    { start: 0.80, end: 0.89, kind: 'slab-ttb', from: 3, to: 4 },
  ];

  // Resting scroll windows for each scene's subtle internal parallax travel
  const SCENE_WINDOWS = [
    [0.0, 0.25],
    [0.16, 0.47],
    [0.38, 0.69],
    [0.60, 0.89],
    [0.80, 1.0],
  ];

  let targetP = urlP !== null ? urlP : readScrollP();
  let currentP = targetP;
  let pointerX = 0;
  let pointerY = 0;
  let smoothPointerX = 0;
  let smoothPointerY = 0;
  let rafId = 0;

  function clamp01(v) {
    if (!Number.isFinite(v)) return 0;
    return Math.max(0, Math.min(1, v));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(edge0, edge1, x) {
    const t = clamp01((x - edge0) / (edge1 - edge0));
    return t * t * (3 - 2 * t);
  }

  function readScrollP() {
    const maxScroll = Math.max(1, track.offsetHeight - window.innerHeight);
    return clamp01(window.scrollY / maxScroll);
  }

  function applyLayerTransforms(sceneObj, localT, px, py) {
    const isMobile = window.innerWidth <= 820;
    const motionScale = reducedMotion ? 0 : isMobile ? 0.45 : 1;

    // Gentle camera push-in + multi-plane depth differential (all GPU transform3d)
    const sceneScale = 1 + lerp(0.0, 0.032, localT) * motionScale;
    const sceneX = lerp(-0.6, 0.6, localT) * motionScale + px * -6;
    const sceneY = lerp(0.8, -0.8, localT) * motionScale + py * -4;
    sceneObj.sceneLayer.style.transform = `translate3d(${sceneX.toFixed(2)}%, ${sceneY.toFixed(2)}%, 0) scale(${sceneScale.toFixed(4)})`;

    if (sceneObj.midLayer) {
      // Midground stays anchored cleanly while shifting 1.7x faster than scene plate
      const midDir = sceneObj.idx === 1 ? 0 : sceneObj.idx <= 3 ? -1 : 1;
      const midX = lerp(0.0, 1.5 * midDir, localT) * motionScale + px * -14;
      const midY = lerp(1.2, -0.4, localT) * motionScale + py * -8;
      const midScale = 1 + lerp(0.0, 0.045, localT) * motionScale;
      sceneObj.midLayer.style.transform = `translate3d(${midX.toFixed(2)}%, ${midY.toFixed(2)}%, 0) scale(${midScale.toFixed(4)})`;
    }

    if (sceneObj.nearLayer) {
      // Near-lens framing element moves fastest (left-anchored on S1-3, right-anchored on S4-5)
      const nearDir = sceneObj.idx <= 3 ? -1 : 1;
      const nearX = lerp(0.0, 3.2 * nearDir, localT) * motionScale + px * -24;
      const nearY = lerp(1.0, -1.4, localT) * motionScale + py * -12;
      const nearScale = 1 + lerp(0.0, 0.06, localT) * motionScale;
      sceneObj.nearLayer.style.transform = `translate3d(${nearX.toFixed(2)}%, ${nearY.toFixed(2)}%, 0) scale(${nearScale.toFixed(4)})`;
    }

    if (sceneObj.idx === 1 && coverTitleWrap) {
      const titleY = lerp(0, -14, clamp01(localT * 1.4)) * motionScale + py * -6;
      const titleOp = 1 - smoothstep(0.55, 0.92, localT);
      coverTitleWrap.style.transform = `translate3d(-50%, ${titleY.toFixed(2)}%, 0)`;
      coverTitleWrap.style.opacity = titleOp.toFixed(3);
    }

    if (sceneObj.copy) {
      const copyOffset = isMobile ? 0 : lerp(18, -12, localT) * motionScale;
      const fadeIn = sceneObj.idx === 1 ? 1 : smoothstep(0.28, 0.40, localT);
      const fadeOut = sceneObj.idx === 5 ? 1 : 1 - smoothstep(0.66, 0.76, localT);
      const opacity = reducedMotion ? 1 : Math.min(fadeIn, fadeOut);
      if (!isMobile) {
        sceneObj.copy.style.transform = `translate3d(0, calc(-50% + ${copyOffset.toFixed(1)}px), 0)`;
      } else {
        sceneObj.copy.style.transform = 'none';
      }
      sceneObj.copy.style.opacity = opacity.toFixed(3);
    }
  }

  function render(p) {
    const safeP = clamp01(p);

    // Top chrome stays hidden on the cover (p = 0) and fades in smoothly once scrolled past cover
    if (safeP >= 0.17) {
      chrome.classList.add('is-visible');
    } else {
      chrome.classList.remove('is-visible');
    }

    // Determine active scene(s) and active transition
    let activeTransition = null;
    for (let i = 0; i < TRANSITIONS.length; i++) {
      const tr = TRANSITIONS[i];
      if (safeP >= tr.start && safeP <= tr.end) {
        activeTransition = tr;
        break;
      }
    }

    // Default active scene when resting between transitions
    let restingIdx = 0;
    if (safeP < TRANSITIONS[0].start) restingIdx = 0;
    else if (safeP < TRANSITIONS[1].start) restingIdx = 1;
    else if (safeP < TRANSITIONS[2].start) restingIdx = 2;
    else if (safeP < TRANSITIONS[3].start) restingIdx = 3;
    else restingIdx = 4;

    // Reset wipes
    wipeCol.classList.remove('is-active');
    wipeSlab.classList.remove('is-active');

    for (let i = 0; i < scenes.length; i++) {
      const sc = scenes[i];
      const [wStart, wEnd] = SCENE_WINDOWS[i];
      const localT = clamp01((safeP - wStart) / Math.max(0.0001, wEnd - wStart));

      if (!activeTransition) {
        if (i === restingIdx) {
          sc.el.classList.add('is-active');
          sc.el.style.zIndex = '10';
          sc.el.style.clipPath = 'none';
          sc.el.style.opacity = '1';
          applyLayerTransforms(sc, localT, smoothPointerX, smoothPointerY);
        } else {
          sc.el.classList.remove('is-active');
          sc.el.style.zIndex = '1';
          sc.el.style.clipPath = 'none';
        }
        continue;
      }

      const rawT = clamp01(
        (safeP - activeTransition.start) / (activeTransition.end - activeTransition.start)
      );
      const t = smoothstep(0, 1, rawT);

      if (i === activeTransition.from) {
        sc.el.classList.add('is-active');
        sc.el.style.zIndex = '10';
        sc.el.style.clipPath = 'none';
        sc.el.style.opacity = reducedMotion ? (1 - t).toFixed(3) : '1';
        applyLayerTransforms(sc, localT, smoothPointerX, smoothPointerY);
      } else if (i === activeTransition.to) {
        sc.el.classList.add('is-active');
        sc.el.style.zIndex = '20';

        if (reducedMotion) {
          sc.el.style.clipPath = 'none';
          sc.el.style.opacity = t.toFixed(3);
        } else {
          sc.el.style.opacity = '1';
          // Synchronize clip-path seam strictly inside the solid center of the sweeping architectural wipe!
          // wipe-col solid X span: 39.30% .. 60.65% (center = 50.0% of viewport width)
          // wipe-slab solid Y span: 36.62% .. 63.56% (center = 50.1% of viewport height)
          if (activeTransition.kind === 'col-rtl') {
            const tx = lerp(65, -65, t);
            const seamX = clamp01((50 + tx) / 100) * 100;
            sc.el.style.clipPath = `inset(0 0 0 ${seamX.toFixed(2)}%)`;
            wipeCol.classList.add('is-active');
            wipeCol.style.transform = `translate3d(${tx.toFixed(2)}%, 0, 0)`;
          } else if (activeTransition.kind === 'col-ltr') {
            const tx = lerp(-65, 65, t);
            const seamX = clamp01((50 + tx) / 100) * 100;
            sc.el.style.clipPath = `inset(0 ${(100 - seamX).toFixed(2)}% 0 0)`;
            wipeCol.classList.add('is-active');
            wipeCol.style.transform = `translate3d(${tx.toFixed(2)}%, 0, 0)`;
          } else if (activeTransition.kind === 'slab-btt') {
            const ty = lerp(70, -70, t);
            const seamY = clamp01((50 + ty) / 100) * 100;
            sc.el.style.clipPath = `inset(${seamY.toFixed(2)}% 0 0 0)`;
            wipeSlab.classList.add('is-active');
            wipeSlab.style.transform = `translate3d(0, ${ty.toFixed(2)}%, 0)`;
          } else if (activeTransition.kind === 'slab-ttb') {
            const ty = lerp(-70, 70, t);
            const seamY = clamp01((50 + ty) / 100) * 100;
            sc.el.style.clipPath = `inset(0 0 ${(100 - seamY).toFixed(2)}% 0)`;
            wipeSlab.classList.add('is-active');
            wipeSlab.style.transform = `translate3d(0, ${ty.toFixed(2)}%, 0)`;
          }
        }
        applyLayerTransforms(sc, localT, smoothPointerX, smoothPointerY);
      } else {
        sc.el.classList.remove('is-active');
        sc.el.style.zIndex = '1';
        sc.el.style.clipPath = 'none';
      }
    }
  }

  function tick() {
    rafId = 0;
    const ease = reducedMotion ? 1 : 0.16;
    currentP = lerp(currentP, targetP, ease);
    smoothPointerX = lerp(smoothPointerX, pointerX, 0.12);
    smoothPointerY = lerp(smoothPointerY, pointerY, 0.12);

    if (Math.abs(targetP - currentP) < 0.0002) currentP = targetP;
    if (Math.abs(pointerX - smoothPointerX) < 0.001) smoothPointerX = pointerX;
    if (Math.abs(pointerY - smoothPointerY) < 0.001) smoothPointerY = pointerY;

    render(currentP);

    const needsMore =
      Math.abs(targetP - currentP) >= 0.0002 ||
      Math.abs(pointerX - smoothPointerX) >= 0.001 ||
      Math.abs(pointerY - smoothPointerY) >= 0.001;
    if (needsMore) {
      rafId = window.requestAnimationFrame(tick);
    }
  }

  function scheduleTick() {
    if (!rafId) rafId = window.requestAnimationFrame(tick);
  }

  // Scroll & resize bindings (skipped when deterministic ?p= screenshot capture is active)
  if (urlP === null) {
    window.addEventListener(
      'scroll',
      () => {
        targetP = readScrollP();
        scheduleTick();
      },
      { passive: true }
    );
  }

  window.addEventListener(
    'resize',
    () => {
      if (urlP === null) targetP = readScrollP();
      render(currentP);
    },
    { passive: true }
  );

  if (finePointer) {
    window.addEventListener(
      'pointermove',
      (e) => {
        pointerX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
        pointerY = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
        scheduleTick();
      },
      { passive: true }
    );
  }

  if (brandMark) {
    brandMark.addEventListener('click', (e) => {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
    });
  }

  // Native <dialog> Book a Demo modal
  const demoDialog = document.getElementById('demo-dialog');
  const openNavBtn = document.getElementById('open-demo-nav');
  const openFinaleBtn = document.getElementById('open-demo-finale');
  const closeDialogBtn = document.getElementById('close-demo-dialog');
  const demoForm = document.getElementById('demo-form');
  const demoConfirm = document.getElementById('demo-confirm');
  const demoConfirmBody = document.getElementById('demo-confirm-body');
  const demoMailto = document.getElementById('demo-mailto');

  function openDemoModal() {
    if (!demoDialog) return;
    if (demoForm) demoForm.hidden = false;
    if (demoConfirm) demoConfirm.hidden = true;
    if (typeof demoDialog.showModal === 'function') {
      demoDialog.showModal();
    } else {
      demoDialog.setAttribute('open', 'open');
    }
  }

  function closeDemoModal() {
    if (!demoDialog) return;
    if (typeof demoDialog.close === 'function') {
      demoDialog.close();
    } else {
      demoDialog.removeAttribute('open');
    }
  }

  if (openNavBtn) openNavBtn.addEventListener('click', openDemoModal);
  if (openFinaleBtn) openFinaleBtn.addEventListener('click', openDemoModal);
  if (closeDialogBtn) closeDialogBtn.addEventListener('click', closeDemoModal);
  if (demoDialog) {
    demoDialog.addEventListener('click', (e) => {
      if (e.target === demoDialog) closeDemoModal();
    });
  }

  if (demoForm) {
    demoForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(demoForm);
      const name = String(fd.get('name') || '').trim();
      const email = String(fd.get('email') || '').trim();
      const brand = String(fd.get('brand') || '').trim();
      const markets = String(fd.get('markets') || '').trim();

      const subject = encodeURIComponent(`Spark Demo Request: ${brand || name}`);
      const bodyLines = [
        `Name: ${name}`,
        `Work Email: ${email}`,
        `Brand: ${brand}`,
        markets ? `Markets / Volume: ${markets}` : '',
        '',
        'Sent from Spark Product Showcase',
      ].filter(Boolean);
      const body = encodeURIComponent(bodyLines.join('\n'));
      const mailtoHref = `mailto:kyle@igniteproductions.co?subject=${subject}&body=${body}`;

      if (demoMailto) demoMailto.setAttribute('href', mailtoHref);
      if (demoConfirmBody) {
        demoConfirmBody.textContent = `Prepared an intro email for ${brand || 'your team'} (${email}). Open your mail client to send it straight to Ignite, or launch a self-serve workspace right away.`;
      }
      demoForm.hidden = true;
      if (demoConfirm) demoConfirm.hidden = false;
    });
  }

  // Initial synchronous render
  render(currentP);

  // Deterministic QA readiness hook for qa_capture.mjs
  async function markScreenshotReady() {
    const imgs = Array.from(document.querySelectorAll('img'));
    await Promise.allSettled(
      imgs.map((img) => {
        if (img.complete && img.naturalWidth > 0) {
          return typeof img.decode === 'function' ? img.decode().catch(() => {}) : Promise.resolve();
        }
        return new Promise((resolve) => {
          img.addEventListener('load', () => resolve(), { once: true });
          img.addEventListener('error', () => resolve(), { once: true });
        });
      })
    );
    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }
    render(currentP);
    if (!document.getElementById('screenshot-ready')) {
      const marker = document.createElement('div');
      marker.id = 'screenshot-ready';
      marker.hidden = true;
      document.body.appendChild(marker);
    }
  }

  if (screenshotMode) {
    markScreenshotReady();
  }
})();
