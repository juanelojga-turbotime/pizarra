// The two canvases, their size and pixel ratio, and the frame loop
// (whiteboard-frontend.md, section 9, "Layers"). A layer is redrawn only when dirty.
import { h } from '../ui/dom.js';
import { makeCamera } from './camera.js';

export function makeView(container, { drawScene, drawOverlay, label }) {
  const scene = h('canvas', { className: 'board-scene', 'aria-hidden': 'true' });
  const overlay = h('canvas', { className: 'board-overlay', role: 'img', 'aria-label': label });
  const domLayer = h('div', { className: 'board-dom' });
  container.append(scene, overlay, domLayer);
  const sctx = scene.getContext('2d');
  const octx = overlay.getContext('2d');
  const state = { camera: makeCamera(), width: 0, height: 0, dpr: 1, sceneDirty: true, overlayDirty: true };
  const cameraListeners = new Set();
  let frame = 0;
  let alive = true;
  // How long each drawn frame took, in ms (the last 600): the speed script reads it.
  const frameTimes = [];

  function resize() {
    const rect = container.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    state.width = Math.max(0, Math.round(rect.width));
    state.height = Math.max(0, Math.round(rect.height));
    state.dpr = dpr;
    for (const c of [scene, overlay]) {
      c.width = Math.round(state.width * dpr);
      c.height = Math.round(state.height * dpr);
    }
    sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    octx.setTransform(dpr, 0, 0, dpr, 0, 0);
    markScene();
    markOverlay();
    for (const fn of cameraListeners) fn(state.camera, false);
  }

  function tick() {
    frame = 0;
    if (!alive) return;
    const started = performance.now();
    if (state.sceneDirty) {
      state.sceneDirty = false;
      drawScene(sctx, state.camera, state.width, state.height);
    }
    if (state.overlayDirty) {
      state.overlayDirty = false;
      octx.clearRect(0, 0, state.width, state.height);
      drawOverlay?.(octx, state.camera, state.width, state.height);
    }
    frameTimes.push(performance.now() - started);
    if (frameTimes.length > 600) frameTimes.shift();
  }
  function schedule() {
    if (!frame && alive) frame = requestAnimationFrame(tick);
  }
  function markScene() { state.sceneDirty = true; schedule(); }
  function markOverlay() { state.overlayDirty = true; schedule(); }

  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();

  return {
    overlay,
    domLayer,
    get camera() { return state.camera; },
    get width() { return state.width; },
    get height() { return state.height; },
    frameTimes: () => frameTimes.slice(),
    // byUser: the person moved the view (so a later fit does not override it).
    setCamera(cam, byUser = false) {
      state.camera = cam;
      markScene();
      markOverlay();
      for (const fn of cameraListeners) fn(cam, byUser);
    },
    onCamera(fn) { cameraListeners.add(fn); return () => cameraListeners.delete(fn); },
    markScene,
    markOverlay,
    destroy() {
      alive = false;
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
      container.replaceChildren();
    },
  };
}
