import { GRID_SIZE, createInitialState, setDirection, tick } from './gameLogic.js';

const gameBoard = document.querySelector('[data-game-board]');
const scoreValue = document.querySelector('[data-score]');
const gameStatus = document.querySelector('[data-status]');
const restartButton = document.querySelector('[data-restart]');
const controlButtons = document.querySelectorAll('[data-direction]');

const TICK_MS = 140;
let state = createInitialState();
let intervalId = null;

function render() {
  gameBoard.innerHTML = '';

  for (let i = 0; i < GRID_SIZE * GRID_SIZE; i += 1) {
    const cell = document.createElement('div');
    cell.className = 'cell';
    gameBoard.append(cell);
  }

  const foodIndex = state.food.y * GRID_SIZE + state.food.x;
  gameBoard.children[foodIndex].classList.add('food');

  state.snake.forEach((segment, index) => {
    const segmentIndex = segment.y * GRID_SIZE + segment.x;
    const className = index === 0 ? 'snake-head' : 'snake';
    gameBoard.children[segmentIndex].classList.add(className);
  });

  scoreValue.textContent = String(state.score);
  gameStatus.textContent =
    state.status === 'game-over' ? 'Game over — press restart' : 'Running';
}

function gameStep() {
  state = tick(state);
  render();

  if (state.status === 'game-over' && intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
}

function startLoop() {
  if (intervalId) {
    clearInterval(intervalId);
  }

  intervalId = setInterval(gameStep, TICK_MS);
}

function restartGame() {
  state = createInitialState();
  render();
  startLoop();
}

function handleDirection(direction) {
  state = setDirection(state, direction);
}

const keyMap = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  w: 'up',
  W: 'up',
  s: 'down',
  S: 'down',
  a: 'left',
  A: 'left',
  d: 'right',
  D: 'right',
};

window.addEventListener('keydown', (event) => {
  const direction = keyMap[event.key];
  if (!direction) {
    return;
  }

  event.preventDefault();
  handleDirection(direction);
});

restartButton.addEventListener('click', restartGame);

controlButtons.forEach((button) => {
  button.addEventListener('click', () => {
    handleDirection(button.dataset.direction);
  });
});

render();
startLoop();
