import test from 'node:test';
import assert from 'node:assert/strict';
import { GRID_SIZE, createInitialState, setDirection, tick, spawnFood } from '../public/gameLogic.js';

function rngFrom(values) {
  let i = 0;
  return () => {
    const value = values[Math.min(i, values.length - 1)];
    i += 1;
    return value;
  };
}

test('tick moves snake one cell in active direction', () => {
  const state = createInitialState(() => 0);
  const next = tick(state, () => 0);

  assert.deepEqual(next.snake[0], { x: 9, y: 10 });
  assert.equal(next.snake.length, state.snake.length);
  assert.equal(next.score, 0);
});

test('setDirection prevents immediate 180 degree turn', () => {
  const state = createInitialState(() => 0);
  const changed = setDirection(state, 'left');

  assert.equal(changed.pendingDirection, 'right');
});

test('eating food grows snake and increments score', () => {
  const state = {
    snake: [{ x: 5, y: 5 }, { x: 4, y: 5 }, { x: 3, y: 5 }],
    direction: 'right',
    pendingDirection: 'right',
    food: { x: 6, y: 5 },
    score: 0,
    status: 'running',
  };

  const next = tick(state, () => 0);

  assert.equal(next.snake.length, 4);
  assert.equal(next.score, 1);
  assert.notDeepEqual(next.food, { x: 6, y: 5 });
});

test('collision with boundary sets game over', () => {
  const state = {
    snake: [{ x: GRID_SIZE - 1, y: 0 }],
    direction: 'right',
    pendingDirection: 'right',
    food: { x: 0, y: 0 },
    score: 0,
    status: 'running',
  };

  const next = tick(state, () => 0);
  assert.equal(next.status, 'game-over');
});

test('spawnFood uses deterministic rng and avoids snake cells', () => {
  const snake = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
  ];

  const food = spawnFood(snake, rngFrom([0]));
  assert.notDeepEqual(food, { x: 0, y: 0 });
  assert.notDeepEqual(food, { x: 1, y: 0 });
  assert.deepEqual(food, { x: 2, y: 0 });
});
