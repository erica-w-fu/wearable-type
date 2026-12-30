import React from 'react';

type Props = {
  visible: boolean;
  onHome: () => void;
};

export default function Header({ visible, onHome }: Props) {
  return (
    <header className={`hdr ${visible ? '' : 'hdr--hidden'}`} inert={!visible}>
      <button
        type="button"
        className="hdrTitle"
        onClick={onHome}
        aria-label="Alphabet Rings, back to cover"
      >
        ALPHABET RINGS
      </button>
    </header>
  );
}
