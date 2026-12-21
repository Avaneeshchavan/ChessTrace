import { Redo2, Undo2 } from 'lucide-react';

export function HistoryControls({ history, children }) {
  const { index, steps, select } = history;
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Board history">
      <button type="button" className="ct-quiet disabled:opacity-40" disabled={!index} onClick={() => select(index - 1)}>
        <Undo2 size={17} aria-hidden="true" /> Undo
      </button>
      <button type="button" className="ct-quiet disabled:opacity-40" disabled={index === steps.length - 1} onClick={() => select(index + 1)}>
        <Redo2 size={17} aria-hidden="true" /> Redo
      </button>
      {children}
    </div>
  );
}
