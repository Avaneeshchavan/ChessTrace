import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { MotifPicker } from './MotifPicker';
import { practiceSolution } from '../../utils/sandboxPosition';
import { saveToVault } from '../../utils/savePuzzle';

export function PracticePuzzle({ fen, bestMove, token, online }) {
  const [tags, setTags] = useState([]);
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');
  const solution = useMemo(() => practiceSolution(fen, bestMove), [fen, bestMove]);

  async function save() {
    if (!solution.pgn || status !== 'idle' || !online) return;
    setStatus('saving');
    setError('');
    try {
      await saveToVault(token, { fen, solutionPgn: solution.pgn, tags });
      setStatus('saved');
    } catch (err) {
      setStatus('idle');
      setError(err.message);
    }
  }

  return (
    <section className="ct-panel space-y-3 p-5 text-sm" aria-label="Practice puzzle">
      <h2 className="font-semibold">Practice puzzle</h2>
      {status === 'saved' ? <p role="status">Saved to Vault. <Link className="underline" to="/vault/review">Review due puzzles</Link></p>
        : solution.error ? <p role="status">{solution.error}</p> : <>
          <p>{solution.pgn ? 'Practise finding the first move in Stockfish’s line.' : 'Waiting for Stockfish to finish…'}</p>
          <MotifPicker value={tags} onChange={setTags} disabled={status === 'saving'} />
          <button type="button" className="ct-button w-full" disabled={!solution.pgn || !online || status === 'saving'} onClick={save}>
            {status === 'saving' ? 'Saving…' : 'Save to Vault'}
          </button>
          {!online && <p role="status">Reconnect to save this puzzle.</p>}
          {error && <p role="alert">{error}</p>}
        </>}
    </section>
  );
}
