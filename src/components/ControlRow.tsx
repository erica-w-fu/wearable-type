import React from 'react';

type Props = {
  active: 'rings' | 'type';
  hint: string;
  hintVisible?: boolean;
  /** While false the row is invisible and can't be reached. */
  visible?: boolean;
  onShowRings: () => void;
  onShowType: () => void;
  /** Controls on the right side of the row. */
  children: React.ReactNode;
  ref?: React.Ref<HTMLDivElement>;
};

export default function ControlRow({
  active,
  hint,
  hintVisible = true,
  visible = true,
  onShowRings,
  onShowType,
  children,
  ref,
}: Props) {
  return (
    <div ref={ref} className={`controlRow ${visible ? '' : 'controlRow--hidden'}`} inert={!visible}>
      <nav className="controlRow__left" aria-label="Views">
        <button
          type="button"
          className="ctrlBtn"
          onClick={onShowRings}
          aria-current={active === 'rings' ? 'page' : undefined}
        >
          rings
        </button>
        <button
          type="button"
          className="ctrlBtn"
          onClick={onShowType}
          aria-current={active === 'type' ? 'page' : undefined}
        >
          type
        </button>
      </nav>
      <p className={`controlRow__hint ${hintVisible ? '' : 'controlRow__hint--hidden'}`}>{hint}</p>
      <div className="controlRow__right">{children}</div>
    </div>
  );
}
