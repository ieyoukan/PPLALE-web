'use client';

import { useEffect, useRef, useState } from 'react';
import styles from './IntroMovie.module.css';
import { useI18n } from '@/i18n/LocaleProvider';
import { introVideo } from '@/lib/introVideo';

// 紹介ムービー。近づいたら読み込み、見えている間だけ無音で再生する（ブラウザは無音でないと自動再生しない）。
export default function IntroMovie() {
  const { t } = useI18n();
  const frameRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [near, setNear] = useState(false);
  const [muted, setMuted] = useState(true);
  const [volume, setVolume] = useState(0.35);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (near && videoRef.current) videoRef.current.volume = volume;
  }, [near, volume]);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    setReducedMotion(matchMedia('(prefers-reduced-motion: reduce)').matches);
    // 初期HTMLに枠を残し、拡張機能がハイドレーション前の動画に属性を足せないようにする。
    const loader = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setNear(true); loader.disconnect(); }
    }, { rootMargin: '300px 0px' });
    // Only after the page has loaded and the browser is idle: on a phone the movie is on the first screen, and
    // starting its ~6 MB at once took the bandwidth of the hero illustration (the home page's LCP).
    const idleSupported = typeof window.requestIdleCallback === 'function';
    let idle = 0;
    const watch = () => {
      const start = () => loader.observe(frame);
      idle = idleSupported ? window.requestIdleCallback(start, { timeout: 2000 }) : window.setTimeout(start, 200);
    };
    if (document.readyState === 'complete') watch(); else window.addEventListener('load', watch, { once: true });
    return () => {
      window.removeEventListener('load', watch);
      if (idleSupported) window.cancelIdleCallback(idle); else window.clearTimeout(idle);
      loader.disconnect();
    };
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!near || reducedMotion || !video) return;
    const player = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) void video.play().catch(() => {});
      else video.pause();
    }, { threshold: 0.4 });
    player.observe(video);
    return () => player.disconnect();
  }, [near, reducedMotion]);

  const toggleSound = () => {
    const nextMuted = !muted;
    setMuted(nextMuted);
    const video = videoRef.current;
    if (!video) return;
    video.muted = nextMuted;
    if (!nextMuted && video.paused) void video.play().catch(() => {});
  };

  return (
    <div ref={frameRef} className={styles.frame}>
      {near && (
        <video
          ref={videoRef}
          className={styles.video}
          poster={introVideo.poster}
          muted={muted}
          loop
          playsInline
          preload="none"
          controls={reducedMotion}
          aria-label={t('紹介ムービー')}
        >
          {introVideo.sources.map(source => <source key={source.src} src={source.src} type={source.type} />)}
        </video>
      )}
      {!reducedMotion && (
        <>
          <label className={styles.volume}>
            <span className={styles.srOnly}>{t('音量')}</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={volume}
              onChange={event => setVolume(Number(event.currentTarget.value))}
              aria-label={t('音量')}
            />
          </label>
          <button type="button" className={styles.sound} onClick={toggleSound} aria-pressed={!muted} aria-label={t(muted ? '音を出す' : '音を消す')}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
              {muted
                ? <path d="M16.5 9.5l5 5m0-5l-5 5" />
                : <><path d="M16 9a4 4 0 0 1 0 6" /><path d="M18.5 6.5a7.5 7.5 0 0 1 0 11" /></>}
            </svg>
          </button>
        </>
      )}
    </div>
  );
}
