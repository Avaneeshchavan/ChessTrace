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
        if not seen:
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
            out.write(MAGIC + struct.pack(">III", len(seen), distinct, len(rows)))
            out.write(CREDITS.ljust(256, b"\0"))
            np.concatenate(([0], directory.cumsum())).astype(">u4").tofile(out)
            rows.tofile(out)
            shutil.copyfileobj(games, out)
            size = out.tell()
            if size > profile["maxBytes"]:
                raise ValueError("Library exceeds profile budget")
        (temp / "index").replace(output)
        print(dict(games=len(seen), positions=distinct, links=len(rows), skipped=skipped, duplicates=duplicates, bytes=size))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("archives", type=Path, nargs="+")
    parser.add_argument("--profile", choices=("mvp", "scale"), default="mvp")
    parser.add_argument("--workers", type=int, default=4)
    args = parser.parse_args()
    if args.output.suffix != ".ctdb" or args.output.exists():
        parser.error("Choose a new .ctdb file")
    config = subprocess.check_output(["node", "-e",
        "console.log(JSON.stringify(require('./api-server/config/storage').storageProfile(process.argv[1]).localLibrary))",
        args.profile], cwd=ROOT)
    write_library(args.output, args.archives, json.loads(config), args.workers)
