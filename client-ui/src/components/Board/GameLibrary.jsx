import { useEffect, useRef, useState } from 'react';
import { GameReplay } from './GameReplay';

export function BroadcastResults({ matches, replayFirst = false }) {
  const [page, setPage] = useState(0);
  const [games, setGames] = useState(matches.first);
  const [replay, setReplay] = useState(replayFirst ? matches.first[0] : null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = useRef(null);
  const panel = useRef(null);
  useEffect(() => {
    const { top, bottom } = panel.current.getBoundingClientRect();
    if (top < 0 || bottom > window.innerHeight) panel.current.scrollIntoView({ block: 'start' });
    return () => pending.current?.abort();
  }, []);

  async function changePage(next) {
    if (busy) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError(false);
    try {
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(6500)]);
      const rows = next === 0 ? matches.first : await matches.load(next * 5, 5, signal);
      if (controller.signal.aborted) return;
      setReplay(null);
      setGames(rows);
      setPage(next);
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  const size = 5;
  return <section ref={panel} aria-label="Broadcast games" className="my-3 scroll-mt-24 space-y-3 text-sm">
    <p className="text-xs text-slate-500">Searched {matches.corpusGames.toLocaleString()} games across broadcasts and classics</p>
    <p role="status" className="text-accent">{matches.exact ? 'Exact position' : 'Piece layout only'} · {matches.count} available {matches.count === 1 ? 'replay' : 'replays'}</p>
    {matches.exact ? <p>Same pieces, turn and castling rights. En passant and move clocks are outside the search key. Up to 100 replays are retained per state.</p>
      : <p>The turn or castling rights differ from your board.</p>}
    {replay && <GameReplay key={replay.id} match={replay} />}
    <ol>
      {games.map(game => (
        <li className="lens-match" key={game.id} data-selected={game === replay}>
          <div className="flex items-center justify-between gap-2">
            <strong className="min-w-0 break-words">{game.whiteName} vs. {game.blackName}</strong>
            <button className="ct-quiet shrink-0" type="button" aria-pressed={game === replay}
              onClick={() => setReplay(game)}>{game === replay ? 'Playing' : 'Replay'}</button>
          </div>
          <p className="mt-1 break-words text-xs text-slate-500">
            <a className="underline" target="_blank" rel="noreferrer" href={game.source}>{game.event}</a> · {game.date} · {game.result}
          </p>
        </li>
      ))}
    </ol>
    {matches.count > size && <div className="flex items-center justify-between">
      <button className="ct-quiet disabled:opacity-50" type="button" disabled={busy || !page} onClick={() => changePage(page - 1)}>Previous</button>
      <span>{page + 1} / {Math.ceil(matches.count / size)}</span>
      <button className="ct-quiet disabled:opacity-50" type="button" disabled={busy || (page + 1) * size >= matches.count} onClick={() => changePage(page + 1)}>Next</button>
    </div>}
    {busy && <p role="status">Loading games…</p>}
    {error && <p role="alert">Could not load that page. Try again.</p>}
    <p className="text-xs text-slate-500">Main lines adapted from <a className="underline" href="https://database.lichess.org/#broadcasts">Lichess broadcasts</a> · <a className="underline" href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>
      {' · '}<a className="underline" href="https://github.com/brianerdelyi/ChessPGN">ChessPGN classics</a> (CC0)</p>
  </section>;
}
