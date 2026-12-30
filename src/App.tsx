import React, { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import ControlRow from './components/ControlRow.tsx';
import Header from './components/Header.tsx';
import Hero from './components/Hero.tsx';
import { useMediaQuery } from './hooks/useMediaQuery.ts';
import { DESKTOP_BREAKPOINT, gridColumnsForView, type GridSizeView } from './lib/gridColumns.ts';
import GridView from './pages/GridView.tsx';
import KeyboardView from './pages/KeyboardView.tsx';

export type ViewMode = 'small' | 'large' | 'keyboard';

/** Pointer travel beyond this makes a press a drag instead of a click. */
const CLICK_SLOP_PX = 8;
/** Share of the first tile's height visible at the start. Rings begin about 40% down each photo. */
const GRID_PEEK_RATIO = 0.22;
/** On mobile the cover sits higher, so the grid starts this far down the screen instead. */
const MOBILE_GRID_START_RATIO = 0.75;
/** The grid holds still for this share of a viewport of scrolling. */
const GRID_HOLD_RATIO = 0.4;
/** The grid then averages this fraction of the scroll speed until it meets the control row. */
const GRID_SPEED = 0.5;
/** Shares of the moving phase spent easing out of the hold and into full speed. */
const EASE_IN = 0.2;
const EASE_OUT = 0.35;
/** Minimum scroll, as a share of a viewport, between the control row appearing and the grid meeting it. */
const MIN_WAIT_RATIO = 0.5;
/** How far black is lifted toward white at the start, so the tiles read as gray boxes. */
const START_LIFT = 0.2;
const KEYFRAME_STEPS = 60;

type ScrollIntent = 'top' | 'grid' | 'keep';
/** `reveal` is where the control row appears; `distance` is where the grid meets it. */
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

/** Vertical offset that holds the control row still until the grid meets it. */
function rowOffsetAt(layout: ScrollLayout, y: number) {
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
  const [rowShown, setRowShown] = useState(false);
  const [gridReached, setGridReached] = useState(false);
  const [turned, setTurned] = useState(false);
  const isDesktop = useMediaQuery(DESKTOP_BREAKPOINT);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const rowRef = useRef<HTMLDivElement | null>(null);
  const pressRef = useRef<{ x: number; y: number } | null>(null);
  const gridAnchorRef = useRef<HTMLDivElement | null>(null);
  const layoutRef = useRef<ScrollLayout>({ reveal: 1, distance: 1, hold: 0, travel: 1, parallax: false });
  const animationsRef = useRef<Animation[]>([]);

  const clearAnimations = useCallback(() => {
    animationsRef.current.forEach((a) => a.cancel());
    animationsRef.current = [];
  }, []);
  const shownRef = useRef(false);
  const reachedRef = useRef(false);
  const lastGridViewRef = useRef<GridSizeView>('small');
  const scrollIntentRef = useRef<ScrollIntent | null>(null);

  const computeLayout = useCallback(() => {
    const track = trackRef.current;
    const row = rowRef.current;
    const anchor = gridAnchorRef.current;
    const tile = anchor?.querySelector<HTMLElement>('.gridItem');
    const tagline = document.querySelector<HTMLElement>('.heroTagline');
    const probe = document.querySelector<HTMLElement>('.viewportProbe');
    if (!track || !row || !anchor || !tile || !tagline || !probe) return;

    const viewportHeight = probe.offsetHeight || window.innerHeight;
    // The control row waits at the top of the screen; the grid rises to sit just below it.
    const gap = tile.getBoundingClientRect().top - anchor.getBoundingClientRect().top;
    const line = row.offsetHeight + gap;
    const start = isDesktop
      ? viewportHeight - tile.offsetHeight * GRID_PEEK_RATIO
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
    track.style.setProperty('--gridLag', `${Math.max(0, distance - trackTop)}px`);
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
      row.animate(
        [0, distance].map((y) => ({ transform: `translate3d(0, ${rowOffsetAt(layout, y)}px, 0)` })),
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
    animationsRef.current.push(...tiles.map(fadeTile));
  }, [clearAnimations, isDesktop]);

  const update = useCallback(() => {
    const row = rowRef.current;
    const anchor = gridAnchorRef.current;
    if (!row || !anchor) return;

    const layout = layoutRef.current;
    const y = Math.max(0, window.scrollY);
    const shown = y >= layout.reveal;
    const reached = y >= layout.distance - 2;

    if (animationsRef.current.length === 0) {
      const moving = y < layout.distance;
      const offset = moving && layout.parallax ? offsetAt(layout, y) : 0;
      anchor.style.transform = offset ? `translate3d(0, ${offset}px, 0)` : '';
      const rowOffset = rowOffsetAt(layout, y);
      row.style.transform = rowOffset ? `translate3d(0, ${rowOffset}px, 0)` : '';
      const lift = moving ? START_LIFT * (1 - progressAt(layout, y)) : 0;
      anchor.style.setProperty('--gridLift', lift.toFixed(3));
    }

    if (shown !== shownRef.current) {
      shownRef.current = shown;
      setRowShown(shown);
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

  /** Until the grid has arrived, its tiles act as a shortcut to it. */
  const onGridClick = useCallback((e: React.MouseEvent) => {
    if (!(e.target as Element).closest('.gridItem')) return;
    const landing = Math.ceil(layoutRef.current.distance);
    if (window.scrollY >= landing - 2) return;
    // Keyboard clicks have no pointer position to compare.
    const press = e.detail > 0 ? pressRef.current : null;
    if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > CLICK_SLOP_PX) return;
    window.scrollTo({ top: landing, behavior: 'instant' });
  }, []);

  const onTurn = useCallback(() => setTurned(true), []);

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
    document.querySelectorAll('.hero, .heroTagline, .viewportProbe, .controlRow').forEach((el) => observer.observe(el));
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
        visible={view === 'keyboard' || rowShown}
        onHome={onHome}
      />

      <main className={`appMain ${view === 'keyboard' ? 'appMain--keyboard' : ''}`}>
        {gridColumns !== null && (
          <>
            <div className="viewportProbe" aria-hidden="true" />
            <Hero />
            <div className="gridTrack" ref={trackRef}>
              <div className="gridLayer">
                <ControlRow
                  ref={rowRef}
                  active="rings"
                  hint="turn each letter to see the intersections"
                  hintVisible={!turned}
                  visible={rowShown}
                  onShowRings={() => onChangeView(lastGridViewRef.current)}
                  onShowType={() => onChangeView('keyboard')}
                >
                  <button
                    type="button"
                    className="ctrlBtn ctrlBtn--square"
                    onClick={() => onChangeView('small')}
                    aria-label="Smaller grid"
                    aria-pressed={view === 'small'}
                  >
                    –
                  </button>
                  <button
                    type="button"
                    className="ctrlBtn ctrlBtn--square"
                    onClick={() => onChangeView('large')}
                    aria-label="Larger grid"
                    aria-pressed={view === 'large'}
                  >
                    +
                  </button>
                </ControlRow>
                <div
                  className={`gridAnchor ${gridReached ? '' : 'gridAnchor--cover'}`}
                  ref={gridAnchorRef}
                  onPointerDownCapture={(e) => {
                    pressRef.current = { x: e.clientX, y: e.clientY };
                  }}
                  onClick={onGridClick}
                >
                  <GridView columns={gridColumns} demoReady={rowShown} turned={turned} onTurn={onTurn} />
                </div>
              </div>
            </div>
          </>
        )}
        {view === 'keyboard' && (
          <KeyboardView onShowRings={() => onChangeView(lastGridViewRef.current)} />
        )}
      </main>
    </div>
  );
}
