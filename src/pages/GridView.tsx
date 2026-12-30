import React, { useEffect, useMemo } from 'react';
import GridADemoTile from '../components/GridADemoTile';
import LetterRing from '../components/LetterRing';
import { GridTurnContext } from '../contexts/GridTurnContext';
import { gridImagePriority, prefetchRingSides } from '../lib/imageLoading';

export type GridColumns = 1 | 2 | 4;

function buildAlphabetLetters() {
  return Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i));
}

type Props = {
  columns: GridColumns;
  /** The demo plays as soon as this turns true, when the instructions appear. */
  demoReady: boolean;
  /** Whether a letter has been turned yet, which ends the demo. */
  turned: boolean;
  onTurn: () => void;
};

export default function GridView({ columns, demoReady, turned, onTurn }: Props) {
  const letters = useMemo(() => buildAlphabetLetters(), []);

  useEffect(() => {
    const aboveFoldCount = columns * 2;
    for (let i = 0; i < aboveFoldCount && i < letters.length; i++) {
      prefetchRingSides(letters[i]!);
    }
  }, [columns, letters]);

  const colClass =
    columns === 1
      ? 'gridContainer--cols1'
      : columns === 2
        ? 'gridContainer--cols2'
        : 'gridContainer--cols4';

  return (
    <section className="gridStage">
      <GridTurnContext.Provider value={turned ? null : onTurn}>
        <div className={`gridContainer ${colClass}`}>
          {letters.map((letter, index) =>
            letter === 'A' ? (
              <GridADemoTile key={letter} active={!turned} ready={demoReady} />
            ) : (
              <button
                key={letter}
                type="button"
                className="gridItem"
                aria-label={`Letter ${letter}`}
              >
                <LetterRing
                  letter={letter}
                  side="face"
                  variant="grid"
                  {...gridImagePriority(index, columns)}
                />
              </button>
            ),
          )}
        </div>
      </GridTurnContext.Provider>
    </section>
  );
}
