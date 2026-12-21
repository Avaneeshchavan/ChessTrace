import { useState } from 'react';

// Keep later positions available until the player makes a different move.
export function useBoardHistory(initial, onChange) {
  const [{ steps, index }, setLine] = useState(() => ({ steps: [initial()], index: 0 }));

  function select(next) {
    if (next < 0 || next >= steps.length || next === index) return;
    onChange();
    setLine({ steps, index: next });
  }

  function append(step) {
    onChange();
    setLine({ steps: [...steps.slice(0, index + 1), step], index: index + 1 });
  }

  function reset(step) {
    onChange();
    setLine({ steps: [step], index: 0 });
  }

  return { current: steps[index], steps, index, select, append, reset };
}
