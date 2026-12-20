import { useEffect, useRef, useState } from 'react';
import { BookOpen } from 'lucide-react';
import { openLibrary, searchLibrary } from '../../utils/gameLibrary';
import { GameReplay } from './GameReplay';

export function GameLibrary({ fen }) {
  const input = useRef(null);
  const [file, setFile] = useState(null);
  const [library, setLibrary] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!file) return;
    let active = true;
    openLibrary(file).then(data => { if (active) setLibrary(data); })
      .catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [file]);

  function select(next) {
    setError('');
    setLibrary(null);
    setFile(next);
  }

  return (
    <section className="my-3 space-y-3 text-sm" aria-label="Local game library">
      <input hidden type="file" accept=".ctdb" ref={input} aria-label="ChessTrace library file"
        onChange={event => { select(event.target.files[0]); event.target.value = ''; }} />
      {!library && <p>Choose a ChessTrace library (.ctdb) to find recorded games on this device. The file stays here.</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button className="ct-quiet" type="button" onClick={() => input.current.click()}>
          <BookOpen size={16} aria-hidden />{library ? 'Change file' : 'Open game library'}
        </button>
        {library && <button className="ct-quiet" type="button" onClick={() => select(null)}>Close file</button>}
      </div>
      {error && <p role="alert">{error}</p>}
      {library && <>
        <p className="break-words"><strong>{library.games.toLocaleString()} games</strong> · {library.positions.toLocaleString()} positions<br />{file.name}</p>
        {fen ? <LibraryResults key={fen} library={library} fen={fen} /> :
          <p role="status">Set up a legal board and confirm the game state to search this file.</p>}
        <p className="text-xs text-slate-500">Main lines adapted from <a className="underline" href="https://database.lichess.org/#broadcasts">Lichess broadcasts</a> · <a className="underline" href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a></p>
      </>}
    </section>
  );
}

function LibraryResults({ library, fen }) {
  const [matches, setMatches] = useState(null);
  const [page, setPage] = useState(0);
  const [games, setGames] = useState(null);
  const [replay, setReplay] = useState(null);
  const [error, setError] = useState('');
  const size = 5;

  useEffect(() => {
    let active = true;
    searchLibrary(library, fen).then(result => { if (active) setMatches(result); })
      .catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [library, fen]);

  useEffect(() => {
    if (!matches) return;
    let active = true;
    matches.load(page * size, size).then(rows => { if (active) setGames(rows); })
      .catch(() => { if (active) setError('Could not verify this replay. Check your library file.'); });
    return () => { active = false; };
  }, [matches, page]);

  function changePage(next) {
    setReplay(null);
    setGames(null);
    setPage(next);
  }

  if (error) return <p role="alert">{error}</p>;
  if (!games) return <p role="status">Checking local games…</p>;
  if (!games.length) return <p role="status">This layout was not found in the indexed moves of this file.</p>;
  return <>
    <p role="status" className="text-accent">{matches.exact ? 'Exact position' : 'Piece layout only'} · {matches.count} available {matches.count === 1 ? 'replay' : 'replays'}</p>
    {!matches.exact && <p>The turn or castling rights differ from your board.</p>}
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
      <button className="ct-quiet disabled:opacity-50" type="button" disabled={!page} onClick={() => changePage(page - 1)}>Previous</button>
      <span>{page + 1} / {Math.ceil(matches.count / size)}</span>
      <button className="ct-quiet disabled:opacity-50" type="button" disabled={(page + 1) * size >= matches.count} onClick={() => changePage(page + 1)}>Next</button>
    </div>}
  </>;
}
