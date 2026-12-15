import React, { useEffect, useRef, useState } from 'react';
import { mountIntroPlayback } from '../introPlayback';
const source = new URL('../../assets/oficia-splash.mp4', import.meta.url).href;

export function LaunchVideo({ onComplete }: { onComplete: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const complete = useRef(onComplete);
  complete.current = onComplete;
  const [ready, setReady] = useState(false);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    const player = video.current;
    if (!player) return;
    let transition: ReturnType<typeof setTimeout> | undefined;
    const playback = mountIntroPlayback(player, () => setReady(true), () => {
      setLeaving(true);
      transition = setTimeout(() => complete.current(), 220);
    });
    const resume = () => { if (document.visibilityState === 'visible') playback.resume(); };
    document.addEventListener('visibilitychange', resume);
    return () => {
      playback.dispose();
      document.removeEventListener('visibilitychange', resume);
      if (transition !== undefined) clearTimeout(transition);
    };
  }, []);
  return <div className={`launch-video${ready ? ' is-playing' : ''}${leaving ? ' is-leaving' : ''}`}
    role="status" aria-label="Iniciando Oficia">
    <video ref={video} src={source} playsInline preload="auto" controls={false}
      disablePictureInPicture disableRemotePlayback tabIndex={-1} aria-hidden="true" />
  </div>;
}
