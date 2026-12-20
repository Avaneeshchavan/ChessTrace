import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Chess, DEFAULT_POSITION } from 'chess.js';
import { practiceSolution } from './sandboxPosition.js';

test('practice requires a final, legal move from a playable position', () => {
  assert.deepEqual(practiceSolution(DEFAULT_POSITION), {});
  assert.ok(practiceSolution(DEFAULT_POSITION, 'e7e5').error);
  assert.ok(practiceSolution('bad FEN', 'e2e4').error);
  assert.ok(practiceSolution('4k3/8/8/8/8/8/8/4K3 w - - 0 1', 'e1d1').error);
  assert.ok(practiceSolution('7k/6Q1/6K1/8/8/8/8/8 b - - 0 1', '(none)').error);
});

test('one-move practice PGN preserves the original position, turn and special moves', () => {
  for (const [fen, move] of [
    ['rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2', 'd8h4'],
    ['4k3/P7/8/8/8/8/8/4K3 w - - 0 1', 'a7a8n'],
    ['4k3/8/8/8/8/8/8/4K2R w K - 0 12', 'e1g1'],
    ['4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', 'e5d6'],
  ]) {
    const game = new Chess();
    game.loadPgn(practiceSolution(fen, move).pgn);
    const moves = game.history({ verbose: true });
    assert.equal(moves.length, 1);
    assert.equal(moves[0].before, fen);
    assert.equal(moves[0].lan, move);
  }
});
