"""Build an offline, seekable ChessTrace file from official Lichess broadcast exports."""
import argparse
from concurrent.futures import ProcessPoolExecutor
from hashlib import sha256
import io
from itertools import islice
import json
from pathlib import Path
import shutil
import struct
import subprocess
import tempfile

import chess
import chess.pgn
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
# Big-endian file layout shared with client-ui/src/utils/gameLibrary.js.
ENTRY = np.dtype([("key", ">u8"), ("state", "u1"), ("offset", ">u4"), ("ply", "u1")])
MAGIC = b"CTDB0001"
CREDITS = b"Lichess broadcasts https://database.lichess.org/#broadcasts | Indexed main lines, annotations removed | CC BY-SA 4.0 https://creativecommons.org/licenses/by-sa/4.0/"


def broadcasts(paths):
    for path in paths:
        with subprocess.Popen(["zstd", "-dc", "--", path], stdout=subprocess.PIPE, text=True, encoding="utf-8") as proc:
            lines = []
            for line in proc.stdout:
                if line.startswith("[Event ") and lines:
                    yield "".join(lines)
                    lines = []
                lines.append(line)
            if proc.wait():
                raise RuntimeError(f"Could not unpack {path}")
            if lines:
                yield "".join(lines)


class MainLine(chess.pgn.BaseVisitor):
    def __init__(self):
        self.tags = {}
        self.moves = []
        self.san = []
        self.keys = {}
        self.invalid = False

    def visit_header(self, name, value):
        self.tags[name] = value

    def end_headers(self):
        t = self.tags
        if (t.get("Variant", "Standard") != "Standard" or "FEN" in t
                or t.get("Result") not in ("1-0", "0-1", "1/2-1/2")
                or not t.get("BroadcastURL", "").startswith("https://lichess.org/broadcast/")
                or (PROFILE["minRating"] and any(int(t.get(side + "Elo", "0")) < PROFILE["minRating"]
                                                 for side in ("White", "Black")))):
            return chess.pgn.SKIP

    def begin_variation(self):
        return chess.pgn.SKIP

    def begin_parse_san(self, board, san):
        self.san.append(san)

    def visit_move(self, board, move):
        if not move:
            self.invalid = True
        self.moves.append(move.uci())

    def visit_board(self, board):
        ply = len(self.moves)
        if 0 < ply <= PROFILE["maxPly"]:
            key = sha256(board.board_fen().encode()).digest()[:8]
            rights = board.castling_rights
            flags = int(board.turn == chess.BLACK)
            for bit, square in enumerate((chess.BB_H1, chess.BB_A1, chess.BB_H8, chess.BB_A8), 1):
                if rights & square:
                    flags |= 1 << bit
            self.keys.setdefault((key, flags), ply)

    def handle_error(self, error):
        self.invalid = True

    def result(self):
        if self.invalid or not self.keys or len(self.san) != len(self.moves):
            return None
        t = self.tags
        pgn = " ".join((f"{i//2+1}. " if i % 2 == 0 else "") + san for i, san in enumerate(self.san))
        data = [t.get("White", "?"), t.get("Black", "?"), t.get("BroadcastName", t["Event"]),
                t.get("Date", ""), t["Result"], t["BroadcastURL"], pgn + " " + t["Result"]]
        record = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode()
        if len(record) > 65535:
            return None
        return sha256(" ".join(self.moves).encode()).digest(), record, self.keys


def configure(profile):
    global PROFILE
    PROFILE = profile


def parse(raw):
    try:
        return chess.pgn.read_game(io.StringIO(raw), Visitor=MainLine)
    except (ValueError, KeyError):
        return None


CLASSIC_SOURCE = "https://github.com/brianerdelyi/ChessPGN/blob/"
MIXED_CREDITS = CREDITS + b" | Classics: https://github.com/brianerdelyi/ChessPGN (CC0)"


def append_classics(path, seen, games, keys, profile):
    configure(profile)
    duplicates = 0
    for record in json.loads(path.read_text(encoding="utf-8")):
        _, _, _, _, result, source, pgn = record
        game = chess.pgn.read_game(io.StringIO(pgn))
        if (not source.startswith(CLASSIC_SOURCE) or not game or game.errors or profile["minRating"]
                or game.headers["Result"] != result or result not in ("1-0", "0-1", "1/2-1/2")):
            raise ValueError("Invalid or ineligible classic game")
        board = chess.Board()
        line = MainLine()
        for move in game.mainline_moves():
            if not board.is_legal(move):
                raise ValueError("Illegal classic move")
            line.visit_move(board, move)
            board.push(move)
            line.visit_board(board)
        if not line.keys:
            raise ValueError("Empty game")
        identity = sha256(pgn.rsplit(" ", 1)[0].encode()).digest()
        if identity in seen:
            duplicates += 1
            continue
        seen.add(identity)
        offset = games.tell()
        raw = json.dumps(record, ensure_ascii=False, separators=(",", ":")).encode()
        games.write(struct.pack(">H", len(raw)) + raw)
        for (key, state), ply in line.keys.items():
            keys.write(key + struct.pack(">BIB", state, offset, ply))
        if games.tell() + keys.tell() > profile["maxBytes"]:
            raise ValueError("Merged library exceeds profile budget")
    return duplicates


def merge_libraries(paths, games, keys, profile, classics=None):
    """Rebase references from seasonal CTDB exports built with the same profile."""
    seen = set()
    duplicates = 0
    for path in paths:
        with path.open("rb") as source:
            if source.read(8) != MAGIC:
                raise ValueError(f"Invalid CTDB file: {path}")
            count, _, links = struct.unpack(">III", source.read(12))
            if source.read(256).rstrip(b"\0") != CREDITS:
                raise ValueError("Only merge Lichess broadcasts with matching credits")
            entries = source.tell() + 65537 * 4
            records = entries + links * ENTRY.itemsize
            source.seek(records)
            old = np.empty(count, dtype=np.uint32)
            new = np.full(count, -1, dtype=np.int64)
            for i in range(count):
                old[i] = source.tell() - records
                size = source.read(2)
                record = source.read(struct.unpack(">H", size)[0])
                # The exporter writes main-line SAN with a trailing game result.
                moves = json.loads(record)[6].rsplit(" ", 1)[0]
                identity = sha256(moves.encode()).digest()
                if identity in seen:
                    duplicates += 1
                    continue
                seen.add(identity)
                new[i] = games.tell()
                games.write(size + record)
            if source.read(1):
                raise ValueError("Unexpected trailing game data")
            source.seek(entries)
            for start in range(0, links, 1_000_000):
                n = min(1_000_000, links - start)
                rows = np.fromfile(source, dtype=ENTRY, count=n)
                indices = np.searchsorted(old, rows["offset"])
                if len(rows) != n or not np.array_equal(old[indices], rows["offset"]):
                    raise ValueError("Invalid game offset")
                offsets = new[indices]
                keep = offsets >= 0
                rows = rows[keep]
                rows["offset"] = offsets[keep]
                rows.tofile(keys)
                if games.tell() + keys.tell() > profile["maxBytes"]:
                    raise ValueError("Merged library exceeds profile budget")
    if classics:
        duplicates += append_classics(classics, seen, games, keys, profile)
    return len(seen), duplicates


def write_library(output, paths, profile, workers):
    seen = set()
    skipped = duplicates = 0
    with tempfile.TemporaryDirectory(dir=output.parent, prefix=".ctdb-") as work:
        temp = Path(work)
        with (temp / "games").open("wb") as games, (temp / "keys").open("wb") as keys, \
                ProcessPoolExecutor(workers, initializer=configure, initargs=(profile,)) as pool:
            source = iter(broadcasts(paths))
            while batch := list(islice(source, 1000)):
                for game in pool.map(parse, batch, chunksize=20):
                    if not game:
                        skipped += 1
                        continue
                    identity, record, positions = game
                    if identity in seen:
                        duplicates += 1
                        continue
                    seen.add(identity)
                    offset = games.tell()
                    games.write(struct.pack(">H", len(record)) + record)
                    for (key, state), ply in positions.items():
                        keys.write(key + struct.pack(">BIB", state, offset, ply))
                    if games.tell() + keys.tell() > profile["maxBytes"]:
                        raise ValueError("Library exceeds profile budget. Build separate monthly files.")
                print("Unique games:", len(seen), flush=True)
        finish_library(output, temp, profile, len(seen), skipped, duplicates)


def finish_library(output, temp, profile, count, skipped, duplicates, credits=CREDITS):
    if not count:
        raise ValueError("No valid broadcast games")
    rows = np.fromfile(temp / "keys", dtype=ENTRY)
    # Every field is big-endian, so a byte sort groups identical positions
    # and retains earlier games first without Python-level field comparisons.
    rows.view(f"V{ENTRY.itemsize}").sort()
    # Cap only repeated positions with identical turn and castling rights.
    def different(distance):
        return ((rows["key"][distance:] != rows["key"][:-distance]) |
                (rows["state"][distance:] != rows["state"][:-distance]))
    distinct = 1 + int(different(1).sum())
    cap = profile["occurrenceCap"]
    keep = np.ones(len(rows), dtype=bool)
    keep[cap:] = different(cap)
    rows = rows[keep]
    directory = np.bincount((rows["key"] >> 48).astype(np.int32), minlength=65536)
    with (temp / "index").open("wb") as out, (temp / "games").open("rb") as games:
        out.write(MAGIC + struct.pack(">III", count, distinct, len(rows)))
        out.write(credits.ljust(256, b"\0"))
        np.concatenate(([0], directory.cumsum())).astype(">u4").tofile(out)
        rows.tofile(out)
        shutil.copyfileobj(games, out)
        size = out.tell()
        if size > profile["maxBytes"]:
            raise ValueError("Library exceeds profile budget")
    (temp / "index").replace(output)
    print(dict(games=count, positions=distinct, links=len(rows), skipped=skipped, duplicates=duplicates, bytes=size))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("archives", type=Path, nargs="+")
    parser.add_argument("--profile", choices=("mvp", "scale"), default="mvp")
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--classics", type=Path, help="Append verified CC0 main lines to a broadcast CTDB merge")
    args = parser.parse_args()
    if args.classics and not all(p.suffix == ".ctdb" for p in args.archives):
        parser.error("--classics requires broadcast CTDB inputs")
    if args.output.suffix != ".ctdb" or args.output.exists():
        parser.error("Choose a new .ctdb file")
    config = subprocess.check_output(["node", "-e",
        "console.log(JSON.stringify(require('./api-server/config/storage').storageProfile(process.argv[1]).localLibrary))",
        args.profile], cwd=ROOT)
    profile = json.loads(config)
    if all(path.suffix == ".ctdb" for path in args.archives):
        with tempfile.TemporaryDirectory(dir=args.output.parent, prefix=".ctdb-") as work:
            temp = Path(work)
            with (temp / "games").open("wb") as games, (temp / "keys").open("wb") as keys:
                count, duplicates = merge_libraries(args.archives, games, keys, profile, args.classics)
            finish_library(args.output, temp, profile, count, 0, duplicates, MIXED_CREDITS if args.classics else CREDITS)
    elif any(path.suffix == ".ctdb" for path in args.archives):
        parser.error("Use all .ctdb files or all .pgn.zst files")
    else:
        write_library(args.output, args.archives, profile, args.workers)
