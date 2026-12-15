/** Keep the browser's media placeholder hidden until a decoded frame exists. */
export function mountIntroPlayback(
  player: HTMLVideoElement,
  onFrame: () => void,
  onComplete: () => void,
  options: {
    now?: () => number;
    schedule?: (callback: () => void, delay: number) => ReturnType<typeof setTimeout>;
    cancel?: (timer: ReturnType<typeof setTimeout>) => void;
    isVisible?: () => boolean;
  } = {},
) {
  const now = options.now ?? (() => performance.now());
  const schedule = options.schedule ?? ((callback, delay) => setTimeout(callback, delay));
  const cancel = options.cancel ?? clearTimeout;
  const isVisible = options.isVisible ?? (() => document.visibilityState !== 'hidden');
  let disposed = false, complete = false, revealed = false, attempting = false;
  let lastProgressAt = now(), lastTime = player.currentTime;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let frame: number | undefined;
  const finish = () => {
    if (disposed || complete) return;
    complete = true;
    if (timer !== undefined) cancel(timer);
    if (frame !== undefined) player.cancelVideoFrameCallback?.(frame);
    onComplete();
  };
  const reveal = () => {
    if (disposed || complete || revealed) return;
    revealed = true;
    lastProgressAt = now();
    onFrame();
  };
  const awaitFrame = () => {
    if (revealed || frame !== undefined || disposed || complete) return;
    if (typeof player.requestVideoFrameCallback === 'function') {
      frame = player.requestVideoFrameCallback(() => { frame = undefined; reveal(); });
    }
  };
  const start = async () => {
    if (disposed || complete || attempting || !isVisible() || player.readyState < 2) return;
    if (!player.paused) { awaitFrame(); return; }
    attempting = true;
    try {
      await player.play();
      if (!disposed && !complete) awaitFrame();
    } catch (error) {
      if (disposed || complete) return;
      // A lifecycle pause is not a failed video; resume when the app is visible.
      const name = (error as { name?: string })?.name;
      if (name === 'AbortError' || !isVisible()) return;
      if (name === 'NotAllowedError' && !player.muted) {
        player.muted = true;
        try { await player.play(); if (!disposed && !complete) awaitFrame(); }
        catch { finish(); }
      } else finish();
    } finally { attempting = false; }
  };
  const progress = () => {
    if (player.currentTime > lastTime) {
      lastTime = player.currentTime; lastProgressAt = now();
      if (typeof player.requestVideoFrameCallback !== 'function' && player.readyState >= 2) reveal();
    }
  };
  const playing = () => { lastProgressAt = now(); awaitFrame(); };
  const canPlay = () => { void start(); };
  const listeners: [string, () => void][] = [
    ['loadeddata', canPlay], ['canplay', canPlay], ['playing', playing],
    ['timeupdate', progress], ['ended', finish], ['error', finish],
  ];
  for (const [event, listener] of listeners) player.addEventListener(event, listener);
  const watch = () => {
    if (disposed || complete) return;
    if (!isVisible()) lastProgressAt = now();
    else if (now() - lastProgressAt >= 8000) { finish(); return; }
    timer = schedule(watch, 1000);
  };
  timer = schedule(watch, 1000);
  void start();
  return {
    resume() { if (disposed || complete) return; lastProgressAt = now(); void start(); },
    dispose() {
      disposed = true;
      if (timer !== undefined) cancel(timer);
      if (frame !== undefined) player.cancelVideoFrameCallback?.(frame);
      for (const [event, listener] of listeners) player.removeEventListener(event, listener);
      player.pause();
    },
  };
}
