import React, { useEffect, useState } from 'react';
import {
  GRID_DEMO_PHASE_SEQUENCE,
  GRID_DEMO_STEP_MS,
  type GridDemoPhase,
} from '../lib/gridRotate';
import { loadRingSides } from '../lib/imageLoading';
import LetterRing from '../components/LetterRing';

const A_TILE_PRIORITY = { loading: 'eager' as const, fetchPriority: 'high' as const };

const DEMO_REST: GridDemoPhase = { cursor: 'mid', image: 'mid', grabbing: false };

const OPEN_HAND_URL = `${import.meta.env.BASE_URL}openhand.svg`;
const CLOSED_HAND_URL = `${import.meta.env.BASE_URL}closedhand.svg`;

function useGridDemoPhaseLoop(active: boolean) {
  const [phase, setPhase] = useState<GridDemoPhase>(DEMO_REST);

  useEffect(() => {
    if (!active) {
      setPhase(DEMO_REST);
      return;
    }

    let step = 0;
    setPhase(GRID_DEMO_PHASE_SEQUENCE[0]!);

    const id = window.setInterval(() => {
      step = (step + 1) % GRID_DEMO_PHASE_SEQUENCE.length;
      setPhase(GRID_DEMO_PHASE_SEQUENCE[step]!);
    }, GRID_DEMO_STEP_MS);

    return () => window.clearInterval(id);
  }, [active]);

  return phase;
}

function DemoCursor({ strip, grabbing }: { strip: GridDemoPhase['cursor']; grabbing: boolean }) {
  return (
    <span
      className={`gridDemoCursor ${grabbing ? 'gridDemoCursor--grabbing' : ''}`}
      data-strip={strip}
      aria-hidden="true"
    >
      <img
        className="gridDemoCursor__icon gridDemoCursor__icon--open"
        src={OPEN_HAND_URL}
        alt=""
        draggable={false}
      />
      <img
        className="gridDemoCursor__icon gridDemoCursor__icon--closed"
        src={CLOSED_HAND_URL}
        alt=""
        draggable={false}
      />
    </span>
  );
}

type Props = {
  active: boolean;
  /** The demo waits for this and stops again if it turns false. */
  ready: boolean;
};

export default function GridADemoTile({ active, ready }: Props) {
  const [imagesReady, setImagesReady] = useState(false);
  const [pressed, setPressed] = useState(false);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    loadRingSides('A').then(() => {
      if (!cancelled) setImagesReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [active]);

  // Resumes the demo if the press ends without turning the ring (a tap, or a scroll that started here).
  useEffect(() => {
    if (!pressed) return;
    const release = () => setPressed(false);
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    return () => {
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
    };
  }, [pressed]);

  const playing = active && ready && imagesReady && !pressed;
  const { cursor, image, grabbing } = useGridDemoPhaseLoop(playing);

  return (
    <button
      type="button"
      className="gridItem"
      aria-label="Letter A"
      onPointerDown={(e) => {
        if (e.pointerType !== 'mouse' || e.button === 0) setPressed(true);
      }}
    >
      <LetterRing
        letter="A"
        side="face"
        variant="grid"
        demoStrip={playing ? image : undefined}
        {...A_TILE_PRIORITY}
      />
      {playing && <DemoCursor strip={cursor} grabbing={grabbing} />}
    </button>
  );
}
