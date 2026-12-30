import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useMediaQuery } from '../hooks/useMediaQuery.ts';
import { heroRingUrl } from '../lib/ringImages.ts';

const WORDS = ['ALPHABET', 'RINGS'] as const;
const LETTER_COUNT = WORDS[0].length + WORDS[1].length;
const AUTO_LIFT_INTERVAL_MS = 2200;
/** Includes the rise, so the photo shows for about a second. */
const BRIEF_LIFT_MS = 1500;
type HeroGlyphProps = {
  letter: string;
};

/** A letter that fades into its ring photo on the way up (timed in global.css). */
function HeroGlyph({ letter }: HeroGlyphProps) {
  const [photoReady, setPhotoReady] = useState(false);

  return (
    <span className={`heroGlyph ${photoReady ? 'heroGlyph--ready' : ''}`}>
      <span className="heroChar">{letter}</span>
      <img
        className="heroPhoto"
        src={heroRingUrl(letter)}
        alt=""
        decoding="sync"
        draggable={false}
        ref={(el) => {
          if (el?.complete && el.naturalWidth > 0) setPhotoReady(true);
        }}
        onLoad={() => setPhotoReady(true)}
      />
    </span>
  );
}

export default function Hero() {
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const timersRef = useRef(new Map<number, number>());
  const [hovered, setHovered] = useState<number | null>(null);
  const [brieflyLifted, setBrieflyLifted] = useState<ReadonlySet<number>>(() => new Set());
  const [inView, setInView] = useState(true);
  const isTouch = useMediaQuery('(hover: none)');
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');

  const liftBriefly = useCallback((index: number) => {
    const timers = timersRef.current;
    window.clearTimeout(timers.get(index));
    setBrieflyLifted((prev) => new Set(prev).add(index));
    timers.set(
      index,
      window.setTimeout(() => {
        timers.delete(index);
        setBrieflyLifted((prev) => {
          const next = new Set(prev);
          next.delete(index);
          return next;
        });
      }, BRIEF_LIFT_MS),
    );
  }, []);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      timers.clear();
    };
  }, []);

  useEffect(() => {
    const el = titleRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => {
      setInView(Boolean(entry?.isIntersecting));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!isTouch || reducedMotion || !inView) return;
    let last = -1;
    const liftRandom = () => {
      if (document.hidden) return;
      let next = Math.floor(Math.random() * (LETTER_COUNT - 1));
      if (last >= 0 && next >= last) next += 1;
      last = next;
      liftBriefly(next);
    };
    const first = window.setTimeout(liftRandom, 800);
    const id = window.setInterval(liftRandom, AUTO_LIFT_INTERVAL_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [isTouch, reducedMotion, inView, liftBriefly]);

  return (
    <section className="hero">
      <h1 className="heroTitle" ref={titleRef} aria-label="Alphabet Rings">
        {WORDS.map((word, wordIndex) => (
          <span key={word} className="heroWord" aria-hidden="true">
            {Array.from(word).map((ch, i) => {
              const index = wordIndex === 0 ? i : WORDS[0].length + i;
              const lifted = hovered === index || brieflyLifted.has(index);
              return (
                <span
                  key={index}
                  className={`heroLetter ${lifted ? 'heroLetter--lifted' : ''}`}
                  onPointerEnter={(e) => {
                    if (e.pointerType === 'mouse') setHovered(index);
                  }}
                  onPointerLeave={(e) => {
                    if (e.pointerType === 'mouse') {
                      setHovered((prev) => (prev === index ? null : prev));
                    }
                  }}
                  onPointerUp={(e) => {
                    if (e.pointerType !== 'mouse') liftBriefly(index);
                  }}
                >
                  <HeroGlyph letter={ch} />
                </span>
              );
            })}
          </span>
        ))}
      </h1>
      <p className="heroTagline">an exploration of wire, form, and intersection</p>
    </section>
  );
}
