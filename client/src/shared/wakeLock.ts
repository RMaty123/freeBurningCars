/**
 * Keeps the screen lit for as long as the page is visible.
 *
 * Why: while playing, neither the mouse nor the keyboard moves for minutes at a time (the car drives itself,
 * you control it from a phone) and the computer blanks the screen or starts a screensaver.
 *
 * The main route is the **Screen Wake Lock API**. It only works in a "secure context",
 * which `http://localhost:3000` on the computer satisfies. A phone connects over
 * `http://192.168.x.x`, where the API is missing – there the fallback is used: a silent video from a canvas,
 * which the system reads as a playing video and leaves the screen lit.
 *
 * The lock releases itself when the window is hidden (another tab, minimised), so we
 * take it again on every return.
 */

type Sentinel = { release(): Promise<void>; addEventListener(t: string, cb: () => void): void };

let lock: Sentinel | null = null;
let video: HTMLVideoElement | null = null;
let started = false;

/** A silent video from a canvas – the fallback where Wake Lock is missing (a phone on http). */
function videoFallback() {
  if (video) {
    void video.play().catch(() => {});
    return;
  }
  const c = document.createElement('canvas');
  c.width = c.height = 2;
  const ctx = c.getContext('2d');
  const stream = (c as HTMLCanvasElement & { captureStream?(fps: number): MediaStream }).captureStream?.(2);
  if (!ctx || !stream) return;
  // the canvas has to keep changing a little, otherwise the stream "falls asleep" and the video stops
  let flip = false;
  setInterval(() => {
    flip = !flip;
    ctx.fillStyle = flip ? '#000000' : '#010101';
    ctx.fillRect(0, 0, 2, 2);
  }, 1000);

  video = document.createElement('video');
  video.muted = true;
  video.loop = true;
  video.setAttribute('playsinline', '');
  video.setAttribute('aria-hidden', 'true');
  Object.assign(video.style, {
    position: 'fixed', left: '0', bottom: '0', width: '1px', height: '1px',
    opacity: '0', pointerEvents: 'none', zIndex: '-1',
  });
  video.srcObject = stream;
  document.body.appendChild(video);
  void video.play().catch(() => {});
}

async function acquire() {
  if (document.visibilityState !== 'visible' || lock) return;
  const wl = (navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<Sentinel> } }).wakeLock;
  if (!wl) { videoFallback(); return; }
  try {
    lock = await wl.request('screen');
    lock.addEventListener('release', () => { lock = null; });
  } catch {
    // refused (e.g. a flat battery or an older browser) – we try the fallback
    lock = null;
    videoFallback();
  }
}

/**
 * Switches screen keeping-awake on. Called once at page start; the rest
 * (coming back from another tab, the first click) takes care of itself.
 */
export function keepScreenAwake() {
  if (started) return;
  started = true;
  void acquire();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void acquire();
  });
  // some browsers only release the lock and the video after the first touch / key
  const kick = () => { void acquire(); if (video) void video.play().catch(() => {}); };
  addEventListener('pointerdown', kick, { passive: true });
  addEventListener('keydown', kick);
}
