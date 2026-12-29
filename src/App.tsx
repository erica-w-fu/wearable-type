import React, { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import Header from './components/Header.tsx';
import Hero from './components/Hero.tsx';
import { useMediaQuery } from './hooks/useMediaQuery.ts';
import { DESKTOP_BREAKPOINT, gridColumnsForView, type GridSizeView } from './lib/gridColumns.ts';
import GridView from './pages/GridView.tsx';
import KeyboardView from './pages/KeyboardView.tsx';

export type ViewMode = 'small' | 'large' | 'keyboard';

const INTRO_HEIGHT = 40;
/** Share of the first tile visible at the start. Rings begin about 40% down each photo. */
const GRID_PEEK_RATIO = 0.22;
/** On mobile the cover sits higher, so the grid starts this far down the screen instead. */
const MOBILE_GRID_START_RATIO = 0.75;
/** The grid holds still for this share of a viewport of scrolling. */
const GRID_HOLD_RATIO = 0.4;
/** The grid then averages this fraction of the scroll speed until it meets the instructions. */
const GRID_SPEED = 0.38;
/** Shares of the moving phase spent easing out of the hold and into full speed. */
const EASE_IN = 0.2;
const EASE_OUT = 0.35;
/** Minimum scroll, as a share of a viewport, between the instructions appearing and the grid meeting them. */
const MIN_WAIT_RATIO = 0.5;
/** How far black is lifted toward white at the start, so the tiles read as gray boxes. */
const START_LIFT = 0.2;
const KEYFRAME_STEPS = 60;

type ScrollIntent = 'top' | 'grid' | 'keep';
/** `reveal` is where the instructions appear; `distance` is where the grid meets them. */
type ScrollLayout = { reveal: number; distance: number; hold: number; travel: number; parallax: boolean };

/** Area under a smoothstep ramp from 0 to x. */
function rampArea(x: number) {
  return x ** 3 - x ** 4 / 2;
}

/**
 * Share of the grid's travel covered at time t (0-1) of the moving phase.
 * Speed eases up from rest, cruises, then eases into the page's own speed.
 */
function easedTravel(t: number, endSpeed: number) {
  const cruise = Math.max(0, (1 - (EASE_OUT * endSpeed) / 2) / (1 - EASE_IN / 2 - EASE_OUT / 2));
  const end = cruise === 0 ? 2 / EASE_OUT : endSpeed;
  if (t < EASE_IN) return cruise * EASE_IN * rampArea(t / EASE_IN);
  const before = (cruise * EASE_IN) / 2;
  const outStart = 1 - EASE_OUT;
  if (t < outStart) return before + cruise * (t - EASE_IN);
  const u = t - outStart;
  return before + cruise * (outStart - EASE_IN) + cruise * u + (end - cruise) * EASE_OUT * rampArea(u / EASE_OUT);
}

function phaseAt({ distance, hold }: ScrollLayout, y: number) {
  return Math.min(1, Math.max(0, (y - hold) / (distance - hold)));
}

/** Share of the grid's travel covered at a given scroll position. */
function progressAt(layout: ScrollLayout, y: number) {
  const phase = phaseAt(layout, y);
  return layout.parallax ? easedTravel(phase, (layout.distance - layout.hold) / layout.travel) : phase;
}

/** Vertical offset that places the grid for a given scroll position. */
function offsetAt(layout: ScrollLayout, y: number) {
  return y - layout.distance + layout.travel * (1 - progressAt(layout, y));
}

/** Vertical offset that holds the instructions still until the grid meets them. */
function introOffsetAt(layout: ScrollLayout, y: number) {
  return Math.min(0, y - layout.distance);
}

function createScrollTimeline(): AnimationTimeline | null {
  const Timeline = (window as unknown as { ScrollTimeline?: new (o: object) => AnimationTimeline })
    .ScrollTimeline;
  if (!Timeline || !('rangeEnd' in Animation.prototype)) return null;
  return new Timeline({ source: document.documentElement, axis: 'block' });
}

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export default function App() {
  const [view, setView] = useState<ViewMode>('small');
  const [introShown, setIntroShown] = useState(false);
  const [gridReached, setGridReached] = useState(false);
  const isDesktop = useMediaQuery(DESKTOP_BREAKPOINT);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const introRef = useRef<HTMLParagraphElement | null>(null);
  const gridAnchorRef = useRef<HTMLDivElement | null>(null);
  const layoutRef = useRef<ScrollLayout>({ reveal: 1, distance: 1, hold: 0, travel: 1, parallax: false });
  const animationsRef = useRef<Animation[]>([]);
  const tileObserverRef = useRef<MutationObserver | null>(null);

  const clearAnimations = useCallback(() => {
    tileObserverRef.current?.disconnect();
    tileObserverRef.current = null;
    animationsRef.current.forEach((a) => a.cancel());
    animationsRef.current = [];
  }, []);
  const shownRef = useRef(false);
  const reachedRef = useRef(false);
  const lastGridViewRef = useRef<GridSizeView>('small');
  const scrollIntentRef = useRef<ScrollIntent | null>(null);

  const computeLayout = useCallback(() => {
    const track = trackRef.current;
    const intro = introRef.current;
    const anchor = gridAnchorRef.current;
    const tile = anchor?.querySelector<HTMLElement>('.gridItem');
    const tagline = document.querySelector<HTMLElement>('.heroTagline');
    const probe = document.querySelector<HTMLElement>('.viewportProbe');
    if (!track || !intro || !anchor || !tile || !tagline || !probe) return;

    const viewportHeight = probe.offsetHeight || window.innerHeight;
    const tileSize = tile.offsetWidth;
    // The instructions wait centered on the screen; the grid rises to sit just below them.
    const introTop = (viewportHeight - INTRO_HEIGHT) / 2;
    const gap = tile.getBoundingClientRect().top - anchor.getBoundingClientRect().top;
    const line = introTop + INTRO_HEIGHT + gap;
    const start = isDesktop
      ? viewportHeight - tileSize * GRID_PEEK_RATIO
      : viewportHeight * MOBILE_GRID_START_RATIO;
    const travel = Math.max(start - line, 1);
    // Reveal once the cover tagline has scrolled off the top.
    const reveal = Math.max(0, tagline.getBoundingClientRect().bottom + window.scrollY);

    let distance = Math.max(travel, reveal + viewportHeight * MIN_WAIT_RATIO, 1);
    let hold = 0;
    const parallax = !prefersReducedMotion();
    if (parallax) {
      hold = viewportHeight * GRID_HOLD_RATIO;
      distance = Math.max(distance, hold + travel / GRID_SPEED);
    }

    const trackTop = track.getBoundingClientRect().top + window.scrollY;
    track.style.setProperty('--gridLag', `${Math.max(0, distance + introTop - trackTop)}px`);
    const layout = { reveal, distance, hold, travel, parallax };
    layoutRef.current = layout;

    // Where supported, let the browser drive the motion in step with scrolling.
    clearAnimations();
    const timeline = createScrollTimeline();
    if (!timeline) return;

    const timing = {
      timeline,
      fill: 'both',
      easing: 'linear',
      rangeStart: '0px',
      rangeEnd: `${distance}px`,
    } as KeyframeAnimationOptions;

    animationsRef.current.push(
      intro.animate(
        [0, distance].map((y) => ({ transform: `translate3d(0, ${introOffsetAt(layout, y)}px, 0)` })),
        timing,
      ),
    );

    const stops = parallax ? [0] : [];
    for (let i = 0; i < KEYFRAME_STEPS; i++) stops.push(hold + ((distance - hold) * i) / KEYFRAME_STEPS);
    stops.push(distance);

    if (parallax) {
      const frames = stops.map((y) => ({
        offset: y / distance,
        transform: `translate3d(0, ${offsetAt(layout, y)}px, 0)`,
      }));
      animationsRef.current.push(anchor.animate(frames, timing));
    }

    const fade = stops.map((y) => ({
      offset: y / distance,
      opacity: Math.max(0, START_LIFT * (1 - progressAt(layout, y))),
    }));
    const fadeTile = (item: Element) => item.animate(fade, { ...timing, pseudoElement: '::before' });
    const tiles = Array.from(anchor.querySelectorAll('.gridItem')).slice(0, 12);
    const firstFade = animationsRef.current.length;
    animationsRef.current.push(...tiles.map(fadeTile));

    // The A demo swaps its tile element, so move the fade onto the replacement.
    const container = tiles[0]?.parentElement;
    if (!container) return;
    tileObserverRef.current = new MutationObserver(() => {
      const next = container.firstElementChild;
      if (!next || next === tiles[0]) return;
      tiles[0] = next;
      animationsRef.current[firstFade]?.cancel();
      animationsRef.current[firstFade] = fadeTile(next);
    });
    tileObserverRef.current.observe(container, { childList: true });
  }, [clearAnimations, isDesktop]);

  const update = useCallback(() => {
    const intro = introRef.current;
    const anchor = gridAnchorRef.current;
    if (!intro || !anchor) return;

    const layout = layoutRef.current;
    const y = Math.max(0, window.scrollY);
    const shown = y >= layout.reveal;
    const reached = y >= layout.distance - 2;

    if (animationsRef.current.length === 0) {
      const moving = y < layout.distance;
      const offset = moving && layout.parallax ? offsetAt(layout, y) : 0;
      anchor.style.transform = offset ? `translate3d(0, ${offset}px, 0)` : '';
      const introOffset = introOffsetAt(layout, y);
      intro.style.transform = introOffset ? `translate3d(0, ${introOffset}px, 0)` : '';
      const lift = moving ? START_LIFT * (1 - progressAt(layout, y)) : 0;
      anchor.style.setProperty('--gridLift', lift.toFixed(3));
    }

    if (shown !== shownRef.current) {
      shownRef.current = shown;
      setIntroShown(shown);
    }

    if (reached !== reachedRef.current) {
      reachedRef.current = reached;
      setGridReached(reached);
    }
  }, []);

  const onChangeView = useCallback(
    (next: ViewMode) => {
      if (next === view) return;
      if (next === 'keyboard') {
        scrollIntentRef.current = 'top';
      } else {
        lastGridViewRef.current = next;
        scrollIntentRef.current = view === 'keyboard' ? 'grid' : 'keep';
      }
      // Mount synchronously so the type view can focus its input within this tap.
      flushSync(() => setView(next));
    },
    [view],
  );

  const onHome = useCallback(() => {
    if (view === 'keyboard') {
      scrollIntentRef.current = 'top';
      setView(lastGridViewRef.current);
      return;
    }
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'instant' : 'smooth' });
  }, [view]);

  useLayoutEffect(() => {
    const intent = scrollIntentRef.current;
    scrollIntentRef.current = null;
    computeLayout();

    if (intent === 'top') {
      window.scrollTo({ top: 0, behavior: 'instant' });
    } else if (intent === 'grid' || intent === 'keep') {
      const landing = Math.ceil(layoutRef.current.distance);
      if (intent === 'grid' || window.scrollY < landing) {
        window.scrollTo({ top: landing, behavior: 'instant' });
      }
    }

    update();
    const relayout = () => {
      computeLayout();
      update();
    };
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', relayout);
    const observer = new ResizeObserver(relayout);
    document.querySelectorAll('.hero, .heroTagline, .viewportProbe').forEach((el) => observer.observe(el));
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', relayout);
      observer.disconnect();
      clearAnimations();
    };
  }, [view, computeLayout, update, clearAnimations]);

  const gridColumns = useMemo(() => {
    if (view === 'keyboard') return null;
    return gridColumnsForView(view, isDesktop);
  }, [view, isDesktop]);

  return (
    <div className="appRoot">
      <Header
        view={view}
        visible={view === 'keyboard' || introShown}
        onChangeView={onChangeView}
        onHome={onHome}
      />

      <main className={`appMain ${view === 'keyboard' ? 'appMain--keyboard' : ''}`}>
        {gridColumns !== null && (
          <>
            <div className="viewportProbe" aria-hidden="true" />
            <Hero />
            <div className="gridTrack" ref={trackRef}>
              <div className="gridLayer">
                <p ref={introRef} className={`gridIntro ${introShown ? 'gridIntro--visible' : ''}`}>
                  turn each letter to see the intersections
                </p>
                <div className="gridAnchor" ref={gridAnchorRef}>
                  <GridView columns={gridColumns} demoReady={gridReached} />
                </div>
              </div>
            </div>
          </>
        )}
        {view === 'keyboard' && <KeyboardView />}
      </main>
    </div>
  );
}
