import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import ControlRow from '../components/ControlRow';
import LetterRing from '../components/LetterRing';
import { prefetchRingSides } from '../lib/imageLoading';

/** Set to true to bring back the on-screen QWERTY keyboard. */
const SHOW_ONSCREEN_KEYBOARD = false;

const ROW1 = ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'] as const;
const ROW2 = ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'] as const;
const ROW3 = ['Z', 'X', 'C', 'V', 'B', 'N', 'M'] as const;

const REVEAL_STAGGER_MS = 70;
const REVEAL_MAX_STAGGER_MS = 1200;

/** MeltedMetal only draws A-Z and space. */
function sanitize(value: string) {
  return value.toUpperCase().replace(/[^A-Z ]/g, '');
}

type Reveal = {
  /** Characters before this index were typed before the reveal and stagger in. */
  staggerCount: number;
  stepMs: number;
};

type Props = {
  onShowRings: () => void;
};

export default function KeyboardView({ onShowRings }: Props) {
  const [word, setWord] = useState('');
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const stageRef = useRef<HTMLElement | null>(null);
  const wordBarRef = useRef<HTMLDivElement | null>(null);
  const wordCharsRef = useRef<HTMLDivElement | null>(null);
  const wordInputRef = useRef<HTMLInputElement | null>(null);

  const appendChar = useCallback((ch: string) => {
    setWord((prev) => prev + ch);
  }, []);

  const backspace = useCallback(() => {
    setWord((prev) => prev.slice(0, -1));
  }, []);

  const insertSpace = useCallback(() => appendChar(' '), [appendChar]);

  const focusInput = useCallback(() => {
    const input = wordInputRef.current;
    if (!input) return;
    input.focus({ preventScroll: true });
    input.setSelectionRange(input.value.length, input.value.length);
  }, []);

  // Focusing during the tap that opened this view lets iOS show its keyboard.
  useLayoutEffect(focusInput, [focusInput]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(focusInput);
    const timeout = window.setTimeout(focusInput, 150);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timeout);
    };
  }, [focusInput]);

  const keepCaretVisible = useCallback(() => {
    const bar = wordBarRef.current;
    const caret = wordCharsRef.current?.lastElementChild;
    if (!bar || !caret) return;
    const barRect = bar.getBoundingClientRect();
    const caretRect = caret.getBoundingClientRect();
    const margin = 16;
    if (caretRect.bottom + margin > barRect.bottom) {
      bar.scrollTop += caretRect.bottom + margin - barRect.bottom;
    } else if (caretRect.top - margin < barRect.top) {
      bar.scrollTop -= barRect.top - (caretRect.top - margin);
    }
  }, []);

  // Fit the view to the area left visible above the phone's keyboard.
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    const stage = stageRef.current;
    if (!viewport || !stage) return;
    const fit = () => {
      stage.style.setProperty('--visibleHeight', `${viewport.height + viewport.offsetTop}px`);
      keepCaretVisible();
    };
    fit();
    viewport.addEventListener('resize', fit);
    viewport.addEventListener('scroll', fit);
    return () => {
      viewport.removeEventListener('resize', fit);
      viewport.removeEventListener('scroll', fit);
    };
  }, [keepCaretVisible]);

  const keepInputFocused = useCallback((e: React.PointerEvent) => {
    e.preventDefault();
  }, []);

  const onKeyClick = (kind: 'letter' | 'backspace' | 'space', payload?: string) => {
    if (kind === 'letter' && payload) appendChar(payload);
    if (kind === 'backspace') {
      backspace();
      if (reveal && word.length <= reveal.staggerCount) {
        setReveal({ ...reveal, staggerCount: Math.max(word.length - 1, 0) });
      }
    }
    if (kind === 'space') insertSpace();
    focusInput();
  };

  const wordChars = useMemo(() => Array.from(word), [word]);

  const isRevealed = reveal !== null;

  useLayoutEffect(() => {
    keepCaretVisible();
  }, [word, keepCaretVisible]);

  useLayoutEffect(() => {
    // Show the start of the text so the reveal is seen from the beginning.
    if (isRevealed && wordBarRef.current) wordBarRef.current.scrollTop = 0;
  }, [isRevealed]);

  useEffect(() => {
    for (const ch of new Set(wordChars)) prefetchRingSides(ch, ['face']);
  }, [wordChars]);

  const hasLetters = /[A-Z]/.test(word);

  const toggleReveal = () => {
    if (reveal) {
      setReveal(null);
    } else {
      setReveal({
        staggerCount: word.length,
        stepMs: Math.min(REVEAL_STAGGER_MS, REVEAL_MAX_STAGGER_MS / Math.max(word.length, 1)),
      });
    }
    focusInput();
  };

  const onWordChange = (value: string) => {
    const next = sanitize(value);
    setWord(next);
    // Deleted characters shouldn't replay the staggered delay when retyped.
    setReveal((prev) =>
      prev && next.length < prev.staggerCount ? { ...prev, staggerCount: next.length } : prev,
    );
  };

  return (
    <section className="keyboardStage" ref={stageRef}>
      <div className="keyboardLayout">
        <ControlRow
          active="type"
          hint="start typing"
          hintVisible={word === ''}
          onShowRings={onShowRings}
          onShowType={focusInput}
        >
          <button
            type="button"
            className="ctrlBtn"
            onPointerDown={keepInputFocused}
            onMouseDown={(e) => e.preventDefault()}
            onClick={toggleReveal}
            disabled={!reveal && !hasLetters}
          >
            {reveal ? 'back to type' : 'reveal rings'}
          </button>
        </ControlRow>
        <div className="wordAreaWrap">
          <input
            ref={wordInputRef}
            type="text"
            className="wordInput"
            value={word}
            onChange={(e) => onWordChange(e.target.value)}
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="done"
            aria-label="Type your word"
          />
          <div className="wordBar" ref={wordBarRef} onClick={focusInput}>
            {reveal ? (
              <div className="wordChars" aria-hidden="true" ref={wordCharsRef}>
                {wordChars.map((ch, idx) => {
                  if (ch === ' ') {
                    return <span key={idx} className="wordSpace" />;
                  }
                  const delay = idx < reveal.staggerCount ? idx * reveal.stepMs : 0;
                  return (
                    <span key={idx} className="wordReveal" style={{ animationDelay: `${delay}ms` }}>
                      <LetterRing letter={ch} side="face" variant="word" loading="eager" fetchPriority="high" />
                    </span>
                  );
                })}
                <span className="wordCaretInline" />
              </div>
            ) : (
              <div className="wordChars wordChars--type" aria-hidden="true" ref={wordCharsRef}>
                {word}
                <span className="wordCaretInline" />
              </div>
            )}
          </div>
        </div>

        {SHOW_ONSCREEN_KEYBOARD && (
        <div className="keyboardKeys" aria-label="Keyboard">
          <div className="kbRow">
            {ROW1.map((k) => (
              <button
                key={k}
                type="button"
                className="kbKey"
                onPointerDown={keepInputFocused}
                onClick={() => onKeyClick('letter', k)}
                aria-label={`Key ${k}`}
              >
                <span className="kbGlyph" aria-hidden="true">
                  <span>{k}</span>
                </span>
              </button>
            ))}
          </div>

          <div className="kbRow">
            {ROW2.map((k) => (
              <button
                key={k}
                type="button"
                className="kbKey"
                onPointerDown={keepInputFocused}
                onClick={() => onKeyClick('letter', k)}
                aria-label={`Key ${k}`}
              >
                <span className="kbGlyph" aria-hidden="true">
                  <span>{k}</span>
                </span>
              </button>
            ))}
            <button
              type="button"
              className="kbKey kbKey--backspace"
              onPointerDown={keepInputFocused}
              onClick={() => onKeyClick('backspace')}
              aria-label="Backspace"
            >
              <span className="kbSpecialKey kbSpecialKey--backspace" aria-hidden="true">
                <svg
                  className="kbBackspaceGlyph"
                  viewBox="0 0 64 40"
                  xmlns="http://www.w3.org/2000/svg"
                  role="presentation"
                >
                  <path
                    d="M 20 6 
                    H 60 
                    V 34 
                    H 20 
                    L 6 20 
                    Z"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1"
                    strokeLinejoin="miter"
                    strokeLinecap="square"
                  />
                  <path
                    d="M30 13L45 28M45 13L30 28"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1"
                    strokeLinecap="square"
                  />
                </svg>
              </span>
            </button>
          </div>

          <div className="kbRow">
            {ROW3.map((k) => (
              <button
                key={k}
                type="button"
                className="kbKey"
                onPointerDown={keepInputFocused}
                onClick={() => onKeyClick('letter', k)}
                aria-label={`Key ${k}`}
              >
                <span className="kbGlyph" aria-hidden="true">
                  <span>{k}</span>
                </span>
              </button>
            ))}
          </div>

          <div className="kbRow kbRow--spaceRow">
            <button
              type="button"
              className="kbSpace"
              onPointerDown={keepInputFocused}
              onClick={() => onKeyClick('space')}
              aria-label="Space"
            >
              <span className="kbSpecialKey kbSpecialKey--space" aria-hidden="true" />
            </button>
          </div>
        </div>
        )}
      </div>
    </section>
  );
}

