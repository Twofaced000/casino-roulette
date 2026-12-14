const assert = require('assert');
const Engine = require('../js/roulette-engine.js');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  [PASS] ${name}`);
  } catch (err) {
    console.error(`  [FAIL] ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

console.log('Running Casino Roulette Engine Tests...\n');

test('European wheel has 37 unique pockets (0-36) and exact red/black counts', () => {
  const wheel = Engine.getWheelSequence('european');
  assert.strictEqual(wheel.length, 37);
  assert.strictEqual(new Set(wheel).size, 37);

  let reds = 0, blacks = 0, greens = 0;
  wheel.forEach((n) => {
    const c = Engine.getNumberColor(n);
    if (c === 'red') reds++;
    else if (c === 'black') blacks++;
    else if (c === 'green') greens++;
  });
  assert.strictEqual(reds, 18);
  assert.strictEqual(blacks, 18);
  assert.strictEqual(greens, 1);
});

test('American wheel has 38 unique pockets (0, 00, 1-36)', () => {
  const wheel = Engine.getWheelSequence('american');
  assert.strictEqual(wheel.length, 38);
  assert.strictEqual(new Set(wheel).size, 38);
  assert.strictEqual(Engine.getNumberColor('00'), 'green');
});

test('All standard inside & outside bet payouts are accurate', () => {
  const cases = [
    { type: 'straight', numbers: ['17'], win: '17', amount: 10, expectedReturn: 360 }, // 35:1 + stake
    { type: 'split',    numbers: ['17', '20'], win: '20', amount: 10, expectedReturn: 180 }, // 17:1
    { type: 'street',   numbers: ['1', '2', '3'], win: '2', amount: 10, expectedReturn: 120 }, // 11:1
    { type: 'trio',     numbers: ['0', '1', '2'], win: '0', amount: 10, expectedReturn: 120 }, // 11:1
    { type: 'corner',   numbers: ['1', '2', '4', '5'], win: '5', amount: 10, expectedReturn: 90 }, // 8:1
    { type: 'basket',   numbers: ['0', '1', '2', '3'], win: '3', amount: 10, expectedReturn: 90 }, // 8:1
    { type: 'topline',  numbers: ['0', '00', '1', '2', '3'], win: '00', amount: 10, expectedReturn: 70 }, // 6:1
    { type: 'sixline',  numbers: ['1', '2', '3', '4', '5', '6'], win: '6', amount: 10, expectedReturn: 60 }, // 5:1
    { type: 'column',   numbers: Engine.getOutsideBetNumbers('column', 1), win: '34', amount: 25, expectedReturn: 75 }, // 2:1
    { type: 'dozen',    numbers: Engine.getOutsideBetNumbers('dozen', 2), win: '24', amount: 25, expectedReturn: 75 }, // 2:1
    { type: 'red',      numbers: Engine.getOutsideBetNumbers('red'), win: '32', amount: 50, expectedReturn: 100 }, // 1:1
    { type: 'black',    numbers: Engine.getOutsideBetNumbers('black'), win: '15', amount: 50, expectedReturn: 100 }, // 1:1
    { type: 'even',     numbers: Engine.getOutsideBetNumbers('even'), win: '12', amount: 50, expectedReturn: 100 }, // 1:1
    { type: 'odd',      numbers: Engine.getOutsideBetNumbers('odd'), win: '19', amount: 50, expectedReturn: 100 }, // 1:1
    { type: 'low',      numbers: Engine.getOutsideBetNumbers('low'), win: '18', amount: 50, expectedReturn: 100 }, // 1:1
    { type: 'high',     numbers: Engine.getOutsideBetNumbers('high'), win: '19', amount: 50, expectedReturn: 100 } // 1:1
  ];

  for (const c of cases) {
    const res = Engine.evaluateBet(
      { id: c.type, type: c.type, label: c.type, numbers: c.numbers, amount: c.amount },
      c.win,
      { variant: 'european', laPartage: true }
    );
    assert.strictEqual(res.won, true, `${c.type} should win`);
    assert.strictEqual(res.totalReturn, c.expectedReturn, `${c.type} return mismatch`);
  }
});

test('La Partage returns 50% of even-money bets on 0 in European mode only', () => {
  const redBet = { id: 'r', type: 'red', label: 'Red', numbers: Engine.getOutsideBetNumbers('red'), amount: 100 };
  const dozenBet = { id: 'd', type: 'dozen', label: '1st 12', numbers: Engine.getOutsideBetNumbers('dozen', 1), amount: 100 };

  // European + La Partage ON -> Red returns 50, Dozen returns 0
  const rEuOn = Engine.evaluateBet(redBet, '0', { variant: 'european', laPartage: true });
  assert.strictEqual(rEuOn.status, 'la-partage');
  assert.strictEqual(rEuOn.totalReturn, 50);

  const dEuOn = Engine.evaluateBet(dozenBet, '0', { variant: 'european', laPartage: true });
  assert.strictEqual(dEuOn.status, 'lose');
  assert.strictEqual(dEuOn.totalReturn, 0);

  // European + La Partage OFF -> Red returns 0
  const rEuOff = Engine.evaluateBet(redBet, '0', { variant: 'european', laPartage: false });
  assert.strictEqual(rEuOff.status, 'lose');
  assert.strictEqual(rEuOff.totalReturn, 0);

  // American -> La Partage never applies
  const rUs = Engine.evaluateBet(redBet, '0', { variant: 'american', laPartage: true });
  assert.strictEqual(rUs.status, 'lose');
  assert.strictEqual(rUs.totalReturn, 0);
});

test('RouletteGame session: betting, undo, double, rebet, limits, and bankroll accounting', () => {
  const game = new Engine.RouletteGame({ initialBalance: 1000, variant: 'european', laPartage: true });

  const b1 = { id: 'straight-17', type: 'straight', label: '直注 17', numbers: ['17'] };
  const b2 = { id: 'outside-red', type: 'red', label: '紅', numbers: Engine.getOutsideBetNumbers('red') };

  assert.strictEqual(game.placeBet(b1, 25).ok, true);
  assert.strictEqual(game.placeBet(b2, 50).ok, true);
  assert.strictEqual(game.balance, 925);
  assert.strictEqual(game.getTotalBetAmount(), 75);

  // Double bets -> 50 on 17, 100 on Red (total 150)
  assert.strictEqual(game.doubleBets().ok, true);
  assert.strictEqual(game.balance, 850);
  assert.strictEqual(game.getTotalBetAmount(), 150);

  // Undo last chip (50 from Red)
  assert.strictEqual(game.undoBet().ok, true);
  assert.strictEqual(game.balance, 900);
  assert.strictEqual(game.getTotalBetAmount(), 100);

  // Force spin 17 (black): Straight 17 ($50) wins 35:1 -> $1800 return; Red ($50) loses
  const spin = game.spin('17');
  assert.strictEqual(spin.ok, true);
  assert.strictEqual(spin.result.totalWagered, 100);
  assert.strictEqual(spin.result.totalReturn, 1800);
  assert.strictEqual(spin.result.netProfit, 1700);
  assert.strictEqual(game.balance, 900 + 1800);

  // Rebet should restore $100 bets
  assert.strictEqual(game.rebet().ok, true);
  assert.strictEqual(game.getTotalBetAmount(), 100);
  assert.strictEqual(game.balance, 2600);

  // Limit enforcement: inside spot max is $200
  const overLimit = game.placeBet(b1, 200);
  assert.strictEqual(overLimit.ok, false);
});

test('Default initial balance is 10000 and session records/summary/serialization work', () => {
  const game = new Engine.RouletteGame();
  assert.strictEqual(game.initialBalance, 10000);
  assert.strictEqual(game.balance, 10000);

  const red = { id: 'outside-red', type: 'red', label: '紅', numbers: Engine.getOutsideBetNumbers('red') };
  game.placeBet(red, 100);
  const res = game.spin('32'); // 32 is red -> win +100
  assert.strictEqual(res.ok, true);
  assert.strictEqual(res.result.round, 1);
  assert.strictEqual(res.result.balanceAfter, 10100);

  const summary = game.getSessionSummary();
  assert.strictEqual(summary.totalSpins, 1);
  assert.strictEqual(summary.winningSpins, 1);
  assert.strictEqual(summary.winRate, 100);
  assert.strictEqual(summary.netProfit, 100);
  assert.strictEqual(summary.redCount, 1);

  const snapshot = game.exportState();
  const restored = new Engine.RouletteGame();
  assert.strictEqual(restored.loadState(snapshot), true);
  assert.strictEqual(restored.balance, 10100);
  assert.strictEqual(restored.spinHistory.length, 1);

  restored.resetSession();
  assert.strictEqual(restored.balance, 10000);
  assert.strictEqual(restored.spinHistory.length, 0);
});

console.log(`\nAll ${passed} tests passed!`);

