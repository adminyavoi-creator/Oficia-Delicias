import React, { useContext } from 'react';
import { IntroContext } from '../introContext';

const backgroundVideo = new URL('../../assets/oficia-login-background.mp4', import.meta.url).href;

export function AuthVideoBackground() {
  const introActive = useContext(IntroContext);
  return <div className="auth-video-background" aria-hidden="true">
    {!introActive && <video autoPlay loop muted playsInline preload="metadata" poster="/icon-512.png">
      <source src={backgroundVideo} type="video/mp4" />
    </video>}
  </div>;
}
