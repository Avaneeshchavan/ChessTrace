import { fetchService } from '../config/serviceRequest';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ScreenshotReview } from '../components/Board/ScreenshotReview';
import { Chess, DEFAULT_POSITION } from 'chess.js';
import { GameReplay } from '../components/Board/GameReplay';
import { SimilarPositions } from '../components/Board/SimilarPositions';
import { BroadcastResults } from '../components/Board/GameLibrary';
import { searchArchive } from '../utils/gameLibrary';
import { MoveLedger } from '../components/Board/MoveLedger';
import { Board } from '../components/Board/Board';
import { EnginePanel } from '../components/EnginePanel/EnginePanel';
import { PracticePuzzle } from '../components/Vault/PracticePuzzle';
import { useStockfish } from '../hooks/useStockfish';
import { inspectSandboxFen } from '../utils/sandboxPosition';
import { API_BASE_URL } from '../config/api';
import { positionForManualSetup } from '../utils/screenshotPosition';
import { useBoardHistory } from '../hooks/useBoardHistory';
import { HistoryControls } from '../components/Board/HistoryControls';
import { useOnline } from '../hooks/useOnline';

export default function Sandbox() {
  const [params] = useSearchParams();
  const { state } = useLocation();
  const { token } = useAuth();
  const [manual, setManual] = useState(params.get('setup') === '1');
  const history = useBoardHistory(() => ({ fen: state?.practiceFen ?? DEFAULT_POSITION }), clearPositionState);
  const { fen, move: last } = history.current;
  const moves = useMemo(() => history.steps.slice(1).map(step => step.move), [history.steps]);
  const [moveError, setMoveError] = useState('');
  const [result, setResult] = useState(null);
  const [replay, setReplay] = useState(null);
  const [searchError, setSearchError] = useState('');
  const [searching, setSearching] = useState(false);
  const [analyzing, setAnalyzing] = useState(!!state?.practiceFen);
  const online = useOnline();
  const request = useRef(null);
  const position = useMemo(() => inspectSandboxFen(fen), [fen]);
  const engine = useStockfish(analyzing ? position.engineFen : null);

  useEffect(() => () => request.current?.abort(), []);

  function clearPositionState() {
    request.current?.abort();
    setResult(null);
    setReplay(null);
    setSearchError('');
    setSearching(false);
    setMoveError('');
  }

  function movePiece(orig, dest) {
    if (position.error) return false;
    try {
      const chess = new Chess(position.fen);
      const move = chess.move({ from: orig, to: dest, promotion: 'q' });
      if (history.steps[history.index + 1]?.move.lan === move.lan) history.select(history.index + 1);
      else history.append({ fen: chess.fen(), move });
      return true;
    } catch {
      setMoveError('That move is illegal in this position.');
      return false;
    }
  }

  async function search() {
    if (position.error) return;
    const controller = new AbortController();
    request.current?.abort();
    request.current = controller;
    setSearching(true);
    setSearchError('');
    try {
      const matches = await searchArchive(position.fen, controller.signal, async () => {
        const response = await fetchService(API_BASE_URL, '/api/search?' + new URLSearchParams({ fen: position.fen, includeCorpusCount: '1' }), { signal: controller.signal });
        return response.json();
      });
      if (!controller.signal.aborted) { setReplay(null); setResult(matches); }
    } catch (error) {
      if (!controller.signal.aborted) setSearchError(error.message);
    } finally {
      if (!controller.signal.aborted) setSearching(false);
    }
  }

  return (
    <main className="ct-workspace">
      <header className="ct-workspace-header">
        <h1>Sandbox</h1>
        <p>Play through a position, compare matches, and explore the next move.</p>
      </header>
      {manual ? <ScreenshotReview manual result={positionForManualSetup(state?.boardFen)}
        onSearch={value => { history.reset({ fen: value }); setManual(false); }} /> :
      <div className="sandbox-layout">
        <section className="sandbox-board min-w-0 space-y-4">
          <details className="sandbox-position">
            <summary>Load a position (FEN)</summary>
            <label className="mt-2 block text-sm font-medium">Position code
              <span className="block text-sm font-normal text-slate-500">Paste a FEN to explore a specific position.</span>
              <input type="text" value={fen} onChange={event => history.reset({ fen: event.target.value })}
                className="mt-1 w-full rounded-md border border-slate-300 p-2 font-mono text-xs" />
            </label>
          </details>
          {position.error && <p role="status" className="text-sm text-red-700">{position.error} Matching games is unavailable until the position is valid.</p>}
          <div className="sandbox-play-area max-w-xl">
            <Board fen={position.chess?.fen() ?? '8/8/8/8/8/8/8/8'} onMove={movePiece} lastMove={last ? [last.from, last.to] : []}
              interactive={!position.error} turnColor={position.chess?.turn() === 'b' ? 'black' : 'white'} viewOnly />
          </div>
          <HistoryControls history={history}>
            <span className="ml-auto text-sm text-slate-600" role="status">
              {position.chess && (position.chess.turn() === 'w' ? 'White' : 'Black')} {position.chess && 'to move'}
            </span>
          </HistoryControls>
          {moveError && <p role="status" className="text-sm text-red-700">{moveError}</p>}
          <button type="button" onClick={search} disabled={!online || !!position.error || searching}
            className="ct-button">
            {searching ? 'Searching…' : 'Find matching games'}
          </button>
          {!online && <p className="text-sm text-slate-500">Connect to search the games archive.</p>}
          {searchError && <p role="alert" className="text-sm text-red-700">{searchError}</p>}
          {result?.matchType === 'broadcast' ? <BroadcastResults key={position.fen} matches={result} /> : result && (
            <section aria-label="Server game results" className="space-y-2">
              <p role="status" className="text-sm">{result.archiveUnavailable ? 'The large archive is temporarily unavailable.' : 'No replay found in the large archive.'} Results below are from the smaller server collection.</p>
              <p className="text-sm">{result.matchType === 'exact' ? 'Exact position' : 'Similar positions'} · {result.replayCount ?? result.matches.length} replays available.</p>
              {replay && <GameReplay key={replay.id} match={replay} />}
              <ol>{result.matches.slice(0, 10).map(match => {
                const game = match.game ?? match;
                const record = { id: match.id, gameId: match.gameId ?? game.id, halfMove: match.halfMove,
                  whiteName: game.whiteName, blackName: game.blackName, pgn: match.replayPgn || game.pgn, fenCore: match.fenCore };
                return <li className="lens-match" key={match.id}>
                  <strong>{game.whiteName} vs. {game.blackName}</strong>
                  {record.gameId && <button className="ct-quiet" type="button" onClick={() => setReplay(record)}>Replay</button>}
                  {match.similarityLabel && <p className="text-sm">{match.similarityLabel}</p>}
                </li>;
              })}</ol>
            </section>
          )}
        </section>
        <section className="space-y-3">
          <div className="ct-panel"><MoveLedger moves={moves} ply={history.index} onSelect={history.select} heading="h2" /></div>
          <div className="ct-panel sandbox-analysis">
            <button type="button" className="ct-quiet" aria-expanded={analyzing}
              onClick={() => setAnalyzing(value => !value)}>{analyzing ? 'Stop analysis' : 'Start Stockfish analysis'}</button>
            {!analyzing && <p className="text-sm text-slate-500">Complete one analysis online to use Stockfish offline.</p>}
          </div>
          {analyzing && (position.engineFen ? <EnginePanel {...engine} fen={position.engineFen} />
            : <p className="rounded bg-slate-100 p-4 text-sm">Stockfish needs a position it can analyze safely. Check the FEN and try again.</p>)}
          {analyzing && position.error && position.engineFen && <p className="text-sm text-slate-600">Stockfish is analyzing with corrected position metadata.</p>}
          {analyzing && !token && !position.error && <Link className="ct-quiet" to="/auth" state={{ returnTo: '/sandbox', practiceFen: position.fen }}>Sign in to save this puzzle</Link>}
          {analyzing && token && !position.error && !engine.error && (
            <PracticePuzzle key={position.fen} fen={position.fen} bestMove={engine.bestMove} token={token} online={online} />
          )}
        </section>
        {online && !position.error && <div className="sandbox-similar"><SimilarPositions key={position.fen} fen={position.fen} /></div>}
      </div>}
    </main>
  );
}
