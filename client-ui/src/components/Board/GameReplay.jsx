import { fetchService } from '../../config/serviceRequest';
import { useEffect, useState } from 'react';
import { Chess } from 'chess.js';
import { ChevronLeft, ChevronRight, Pause, Play, SkipBack, Target } from 'lucide-react';
import { API_BASE_URL } from '../../config/api';
import { Board } from './Board';
import { chessMoveLabel } from '../../utils/pgnComment';
import { MoveLedger } from './MoveLedger';

export function GameReplay({ match }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        let pgn = match.pgn;
        if (!pgn) {
          const response = await fetchService(API_BASE_URL, `/api/search/games/${match.gameId}`, { signal: controller.signal });
          if (!response.ok) throw new Error('Could not load this game. Try another replay.');
          ({ pgn } = await response.json());
        }
        const chess = new Chess();
        chess.loadPgn(pgn);
        const moves = chess.history({ verbose: true });
        if (!moves.length || !Number.isInteger(match.halfMove) || match.halfMove > moves.length || match.halfMove < 0) {
          throw new Error('The matching move is unavailable in the stored game.');
        }
        const target = match.halfMove ? moves[match.halfMove - 1].after : moves[0].before;
        if (match.fenCore && target.split(' ', 3).join(' ') !== match.fenCore) {
          throw new Error('The recorded game does not reach this position at the indicated move.');
        }
        if (!controller.signal.aborted) {
          setData({ moves, comments: new Map(chess.getComments().map(({ fen, comment }) => [fen, comment])) });
        }
      } catch (err) {
        if (!controller.signal.aborted) setError(err.message);
      }
    }
    load();
    return () => controller.abort();
  }, [match.gameId, match.halfMove, match.pgn, match.fenCore]);

  if (error) return <p role="alert" className="text-sm text-red-700">{error}</p>;
  if (!data) return <div role="status" className="space-y-2"><p className="text-sm text-slate-500">Loading replay…</p><div className="ct-skeleton aspect-square max-w-md" /></div>;

  return <ReplayBoard match={match} {...data} />;
}

function ReplayBoard({ match, moves, comments }) {
  const target = match.halfMove;
  const [ply, setPly] = useState(target);
  const [playing, setPlaying] = useState(false);
  const move = moves[ply - 1];
  const targetLabel = chessMoveLabel(moves[target - 1]);

  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => {
      setPly(ply + 1);
      if (ply + 1 >= target) setPlaying(false);
    }, 900);
    return () => clearTimeout(timer);
  }, [playing, ply, target]);

  function jump(next) {
    setPlaying(false);
    setPly(next);
  }

  function togglePlayback() {
    if (!playing && ply >= target) setPly(0);
    setPlaying(!playing);
  }

  return (
    <section aria-label="Game replay" className="game-replay max-w-md space-y-3">
      <h3 className="text-sm font-semibold">{match.whiteName} vs. {match.blackName}</h3>
      <Board fen={move?.after ?? moves[0].before} lastMove={move ? [move.from, move.to] : []} interactive={false} viewOnly />
      <div className="replay-controls">
        <button type="button" aria-label="Go to start" title="Go to start" disabled={!ply && !playing} onClick={() => jump(0)}><SkipBack /></button>
        <button type="button" aria-label="Previous move" title="Previous move" disabled={!ply} onClick={() => jump(ply - 1)}><ChevronLeft /></button>
        <span className="font-mono text-xs" aria-live="polite">{chessMoveLabel(move)}</span>
        <button type="button" aria-label="Next move" title="Next move" disabled={ply === moves.length} onClick={() => jump(ply + 1)}><ChevronRight /></button>
        <button type="button" aria-label="Go to matched position" title="Go to matched position" disabled={ply === target} onClick={() => jump(target)}><Target /></button>
      </div>
      {target > 0 && <button type="button" className="ct-button w-full" onClick={togglePlayback}>
        {playing ? <Pause size={16} aria-hidden /> : <Play size={16} aria-hidden />}
        {playing ? 'Pause replay' : ply >= target || !ply ? 'Play from start' : 'Resume replay'}
        {ply !== target && <span className="font-mono text-xs">→ {targetLabel}</span>}
      </button>}
      <div className="ct-panel"><MoveLedger moves={moves} comments={comments} ply={ply} onSelect={jump} /></div>
    </section>
  );
}
