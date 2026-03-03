export const GRID_SIZE = 20;
export const INITIAL_DIRECTION = 'right';

const DELTAS = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

const OPPOSITES = {
  up: 'down',
  down: 'up',
  left: 'right',
  right: 'left',
};

export function createInitialState(rng = Math.random) {
  const start = [
    { x: 8, y: 10 },
    { x: 7, y: 10 },
    { x: 6, y: 10 },
  ];

  return {
    snake: start,
    direction: INITIAL_DIRECTION,
    pendingDirection: INITIAL_DIRECTION,
    food: spawnFood(start, rng),
    score: 0,
    status: 'idle',
  };
}

export function setDirection(state, nextDirection) {
  if (!DELTAS[nextDirection]) {
    return state;
  }

  const activeDirection = state.pendingDirection || state.direction;
  if (OPPOSITES[activeDirection] === nextDirection) {
    return state;
  }

  return {
    ...state,
    pendingDirection: nextDirection,
  };
}

export function tick(state, rng = Math.random) {
  if (state.status === 'game-over') {
    return state;
  }

  const direction = state.pendingDirection || state.direction;
  const delta = DELTAS[direction];
  const head = state.snake[0];
  const nextHead = { x: head.x + delta.x, y: head.y + delta.y };

  if (hitsBoundary(nextHead) || hitsSnake(nextHead, state.snake)) {
    return {
      ...state,
      direction,
      status: 'game-over',
    };
  }

  const ateFood = nextHead.x === state.food.x && nextHead.y === state.food.y;
  const grownSnake = [nextHead, ...state.snake];
  const nextSnake = ateFood ? grownSnake : grownSnake.slice(0, -1);

  return {
    ...state,
    snake: nextSnake,
    direction,
    pendingDirection: direction,
    food: ateFood ? spawnFood(nextSnake, rng) : state.food,
    score: ateFood ? state.score + 1 : state.score,
    status: 'running',
  };
}

export function spawnFood(snake, rng = Math.random) {
  const occupied = new Set(snake.map((segment) => `${segment.x},${segment.y}`));
  const freeCells = [];

  for (let y = 0; y < GRID_SIZE; y += 1) {
    for (let x = 0; x < GRID_SIZE; x += 1) {
      const key = `${x},${y}`;
      if (!occupied.has(key)) {
        freeCells.push({ x, y });
      }
    }
  }

  if (freeCells.length === 0) {
    return snake[0];
  }

  const idx = Math.floor(rng() * freeCells.length);
  return freeCells[idx];
}

function hitsBoundary(point) {
  return point.x < 0 || point.y < 0 || point.x >= GRID_SIZE || point.y >= GRID_SIZE;
}

function hitsSnake(head, snake) {
  return snake.some((segment) => segment.x === head.x && segment.y === head.y);
}
