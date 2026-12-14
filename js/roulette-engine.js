/**
 * Casino Roulette Rules & Payout Engine
 * Supports European (Single Zero) and American (Double Zero) roulette,
 * complete Inside & Outside bets, La Partage rule, and table limits.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.RouletteEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const RED_NUMBERS = new Set([
    1, 3, 5, 7, 9, 12, 14, 16, 18,
    19, 21, 23, 25, 27, 30, 32, 34, 36
  ]);

  const BLACK_NUMBERS = new Set([
    2, 4, 6, 8, 10, 11, 13, 15, 17,
    20, 22, 24, 26, 28, 29, 31, 33, 35
  ]);

  // Authentic European single-zero wheel clockwise sequence
  const EUROPEAN_WHEEL = [
    '0', '32', '15', '19', '4', '21', '2', '25', '17', '34', '6', '27', '13',
    '36', '11', '30', '8', '23', '10', '5', '24', '16', '33', '1', '20', '14',
    '31', '9', '22', '18', '29', '7', '28', '12', '35', '3', '26'
  ];

  // Authentic American double-zero wheel clockwise sequence
  const AMERICAN_WHEEL = [
    '0', '28', '9', '26', '30', '11', '7', '20', '32', '17', '5', '22', '34',
    '15', '3', '24', '36', '13', '1', '00', '27', '10', '25', '29', '12', '8',
    '19', '31', '18', '6', '21', '33', '16', '4', '23', '35', '14', '2'
  ];

  // Standard casino payout multipliers (profit to 1, excluding original stake)
  const BET_TYPES = {
    straight: { name: '直注 (Straight Up)', payout: 35, category: 'inside' },
    split:    { name: '分注 (Split)',       payout: 17, category: 'inside' },
    street:   { name: '街注 (Street)',      payout: 11, category: 'inside' },
    trio:     { name: '三號注 (Trio)',      payout: 11, category: 'inside' },
    corner:   { name: '角注 (Corner)',      payout: 8,  category: 'inside' },
    basket:   { name: '頭四注 (First Four)',payout: 8,  category: 'inside' },
    topline:  { name: '五號注 (Top Line)',  payout: 6,  category: 'inside' },
    sixline:  { name: '六線注 (Six Line)',  payout: 5,  category: 'inside' },
    column:   { name: '列注 (Column)',      payout: 2,  category: 'outside' },
    dozen:    { name: '打注 (Dozen)',       payout: 2,  category: 'outside' },
    red:      { name: '紅 (Red)',           payout: 1,  category: 'outside', evenMoney: true },
    black:    { name: '黑 (Black)',         payout: 1,  category: 'outside', evenMoney: true },
    even:     { name: '雙 (Even)',          payout: 1,  category: 'outside', evenMoney: true },
    odd:      { name: '單 (Odd)',           payout: 1,  category: 'outside', evenMoney: true },
    low:      { name: '小 (1-18)',          payout: 1,  category: 'outside', evenMoney: true },
    high:     { name: '大 (19-36)',         payout: 1,  category: 'outside', evenMoney: true }
  };

  const DEFAULT_LIMITS = {
    minBet: 1,
    maxInsideBet: 200,
    maxOutsideBet: 1000,
    maxTotalBet: 5000
  };

  function getNumberColor(numStr) {
    const s = String(numStr);
    if (s === '0' || s === '00') return 'green';
    const n = Number(s);
    if (RED_NUMBERS.has(n)) return 'red';
    if (BLACK_NUMBERS.has(n)) return 'black';
    return 'unknown';
  }

  function getWheelSequence(variant) {
    return variant === 'american' ? AMERICAN_WHEEL.slice() : EUROPEAN_WHEEL.slice();
  }

  function getOutsideBetNumbers(type, param) {
    const nums = [];
    if (type === 'red') {
      RED_NUMBERS.forEach(n => nums.push(String(n)));
    } else if (type === 'black') {
      BLACK_NUMBERS.forEach(n => nums.push(String(n)));
    } else if (type === 'even') {
      for (let i = 2; i <= 36; i += 2) nums.push(String(i));
    } else if (type === 'odd') {
      for (let i = 1; i <= 35; i += 2) nums.push(String(i));
    } else if (type === 'low') {
      for (let i = 1; i <= 18; i++) nums.push(String(i));
    } else if (type === 'high') {
      for (let i = 19; i <= 36; i++) nums.push(String(i));
    } else if (type === 'dozen') {
      const start = (param - 1) * 12 + 1;
      for (let i = start; i < start + 12; i++) nums.push(String(i));
    } else if (type === 'column') {
      // param 1 = bottom row (1,4,7..34), 2 = middle (2,5,8..35), 3 = top (3,6,9..36)
      for (let i = param; i <= 36; i += 3) nums.push(String(i));
    }
    return nums;
  }

  /**
   * Cryptographically fair random spin if available, fallback to Math.random
   */
  function spinOutcome(variant) {
    const wheel = getWheelSequence(variant);
    let idx;
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      const arr = new Uint32Array(1);
      // Rejection sampling to avoid modulo bias
      const maxValid = Math.floor(0xFFFFFFFF / wheel.length) * wheel.length;
      do {
        crypto.getRandomValues(arr);
      } while (arr[0] >= maxValid);
      idx = arr[0] % wheel.length;
    } else {
      idx = Math.floor(Math.random() * wheel.length);
    }
    const number = wheel[idx];
    return {
      number,
      color: getNumberColor(number),
      wheelIndex: idx
    };
  }

  /**
   * Evaluate a single bet against a winning pocket string (e.g. '0', '00', '17').
   * @param {Object} bet - { id, type, label, numbers: string[], amount: number }
   * @param {string} winningNumber
   * @param {Object} options - { variant: 'european'|'american', laPartage: boolean }
   * @returns {Object} { won, refunded, profit, totalReturn, status }
   */
  function evaluateBet(bet, winningNumber, options) {
    const opts = options || {};
    const winStr = String(winningNumber);
    const meta = BET_TYPES[bet.type];
    if (!meta) {
      throw new Error('Unknown bet type: ' + bet.type);
    }

    const isWin = bet.numbers.includes(winStr);
    if (isWin) {
      const profit = bet.amount * meta.payout;
      return {
        won: true,
        refunded: false,
        profit,
        totalReturn: bet.amount + profit,
        status: 'win'
      };
    }

    // La Partage rule: In European roulette, if 0 hits, even-money outside bets return half stake
    if (
      opts.variant !== 'american' &&
      opts.laPartage &&
      winStr === '0' &&
      meta.evenMoney
    ) {
      const halfBack = bet.amount / 2;
      return {
        won: false,
        refunded: true,
        profit: -halfBack,
        totalReturn: halfBack,
        status: 'la-partage'
      };
    }

    return {
      won: false,
      refunded: false,
      profit: -bet.amount,
      totalReturn: 0,
      status: 'lose'
    };
  }

  /**
   * Evaluate all active bets for a spin.
   * @param {Array} bets - array of bet objects
   * @param {string} winningNumber
   * @param {Object} options - { variant, laPartage }
   */
  function settleSpin(bets, winningNumber, options) {
    let totalWagered = 0;
    let totalReturn = 0;
    let totalProfit = 0;
    const details = [];

    for (const bet of bets) {
      totalWagered += bet.amount;
      const res = evaluateBet(bet, winningNumber, options);
      totalReturn += res.totalReturn;
      totalProfit += res.profit;
      details.push({
        ...bet,
        ...res
      });
    }

    return {
      winningNumber: String(winningNumber),
      winningColor: getNumberColor(winningNumber),
      totalWagered,
      totalReturn,
      netProfit: totalReturn - totalWagered,
      details
    };
  }

  /**
   * Stateful Casino Game Session
   */
  class RouletteGame {
    constructor(config) {
      const cfg = config || {};
      this.variant = cfg.variant === 'american' ? 'american' : 'european';
      this.laPartage = cfg.laPartage !== undefined ? Boolean(cfg.laPartage) : true;
      this.initialBalance = cfg.initialBalance !== undefined ? cfg.initialBalance : 10000;
      this.balance = this.initialBalance;
      this.limits = { ...DEFAULT_LIMITS, ...(cfg.limits || {}) };
      this.bets = new Map(); // key: bet.id -> bet object
      this.betHistoryStack = []; // for Undo
      this.lastRoundBets = []; // for Rebet
      this.spinHistory = []; // array of full spin records (newest first)
      this.stats = {
        totalSpins: 0,
        winningSpins: 0,
        totalWagered: 0,
        totalReturned: 0,
        biggestWin: 0,
        redCount: 0,
        blackCount: 0,
        greenCount: 0,
        numberCounts: {}
      };
    }

    getTotalBetAmount() {
      let sum = 0;
      for (const b of this.bets.values()) {
        sum += b.amount;
      }
      return sum;
    }

    getActiveBets() {
      return Array.from(this.bets.values());
    }

    setVariant(variant) {
      const next = variant === 'american' ? 'american' : 'european';
      if (this.variant !== next) {
        this.clearBets();
        this.variant = next;
        this.lastRoundBets = [];
      }
    }

    setLaPartage(enabled) {
      this.laPartage = Boolean(enabled);
    }

    placeBet(betDef, chipValue) {
      const meta = BET_TYPES[betDef.type];
      if (!meta) return { ok: false, error: '無效的下注類型' };
      if (chipValue <= 0) return { ok: false, error: '籌碼面額必須大於 0' };
      if (this.balance < chipValue) return { ok: false, error: '餘額不足' };

      const existing = this.bets.get(betDef.id);
      const currentSpotAmount = existing ? existing.amount : 0;
      const newSpotAmount = currentSpotAmount + chipValue;
      const maxSpot = meta.category === 'inside' ? this.limits.maxInsideBet : this.limits.maxOutsideBet;

      if (newSpotAmount > maxSpot) {
        return { ok: false, error: `單格上限為 $${maxSpot}` };
      }

      if (this.getTotalBetAmount() + chipValue > this.limits.maxTotalBet) {
        return { ok: false, error: `單局總限紅為 $${this.limits.maxTotalBet}` };
      }

      this.balance -= chipValue;
      if (existing) {
        existing.amount = newSpotAmount;
      } else {
        this.bets.set(betDef.id, {
          id: betDef.id,
          type: betDef.type,
          label: betDef.label,
          numbers: betDef.numbers.map(String),
          amount: chipValue
        });
      }

      this.betHistoryStack.push({ id: betDef.id, amount: chipValue });
      return { ok: true, bet: this.bets.get(betDef.id) };
    }

    undoBet() {
      if (this.betHistoryStack.length === 0) return { ok: false };
      const last = this.betHistoryStack.pop();
      const bet = this.bets.get(last.id);
      if (!bet) return { ok: false };

      bet.amount -= last.amount;
      this.balance += last.amount;
      if (bet.amount <= 0) {
        this.bets.delete(last.id);
      }
      return { ok: true, id: last.id };
    }

    clearBets() {
      const total = this.getTotalBetAmount();
      this.balance += total;
      this.bets.clear();
      this.betHistoryStack = [];
      return { ok: true, refunded: total };
    }

    doubleBets() {
      const active = this.getActiveBets();
      if (active.length === 0) return { ok: false, error: '尚未下注' };
      const totalNeeded = this.getTotalBetAmount();
      if (this.balance < totalNeeded) return { ok: false, error: '餘額不足以加倍下注' };
      if (totalNeeded * 2 > this.limits.maxTotalBet) {
        return { ok: false, error: `加倍後超過單局總限紅 $${this.limits.maxTotalBet}` };
      }

      for (const bet of active) {
        const meta = BET_TYPES[bet.type];
        const maxSpot = meta.category === 'inside' ? this.limits.maxInsideBet : this.limits.maxOutsideBet;
        if (bet.amount * 2 > maxSpot) {
          return { ok: false, error: `${bet.label} 加倍後超過單格上限 $${maxSpot}` };
        }
      }

      for (const bet of active) {
        const add = bet.amount;
        bet.amount += add;
        this.balance -= add;
        this.betHistoryStack.push({ id: bet.id, amount: add });
      }
      return { ok: true };
    }

    rebet() {
      if (this.lastRoundBets.length === 0) return { ok: false, error: '沒有上局下注紀錄' };
      this.clearBets();
      let needed = 0;
      for (const b of this.lastRoundBets) needed += b.amount;
      if (this.balance < needed) return { ok: false, error: '餘額不足以重複上局下注' };

      for (const b of this.lastRoundBets) {
        const res = this.placeBet(b, b.amount);
        if (!res.ok) {
          this.clearBets();
          return res;
        }
      }
      return { ok: true };
    }

    spin(forcedNumber) {
      const active = this.getActiveBets();
      if (active.length === 0) {
        return { ok: false, error: '請先在賭桌上放置籌碼再轉動輪盤' };
      }

      // Save deep copy for rebet
      this.lastRoundBets = active.map(b => ({ ...b, numbers: b.numbers.slice() }));

      const wheel = getWheelSequence(this.variant);
      let outcome;
      if (forcedNumber !== undefined && forcedNumber !== null) {
        const numStr = String(forcedNumber);
        const idx = wheel.indexOf(numStr);
        if (idx === -1) return { ok: false, error: '無效的開獎號碼' };
        outcome = { number: numStr, color: getNumberColor(numStr), wheelIndex: idx };
      } else {
        outcome = spinOutcome(this.variant);
      }

      const settlement = settleSpin(active, outcome.number, {
        variant: this.variant,
        laPartage: this.laPartage
      });

      this.balance += settlement.totalReturn;
      this.bets.clear();
      this.betHistoryStack = [];

      // Update stats
      this.stats.totalSpins += 1;
      if (settlement.netProfit > 0) this.stats.winningSpins += 1;
      if (settlement.netProfit > this.stats.biggestWin) this.stats.biggestWin = settlement.netProfit;
      this.stats.totalWagered += settlement.totalWagered;
      this.stats.totalReturned += settlement.totalReturn;
      if (outcome.color === 'red') this.stats.redCount += 1;
      else if (outcome.color === 'black') this.stats.blackCount += 1;
      else this.stats.greenCount += 1;
      this.stats.numberCounts[outcome.number] = (this.stats.numberCounts[outcome.number] || 0) + 1;

      const record = {
        round: this.stats.totalSpins,
        variant: this.variant,
        laPartage: this.laPartage,
        ...settlement,
        balanceAfter: this.balance,
        wheelIndex: outcome.wheelIndex,
        timestamp: Date.now()
      };
      this.spinHistory.unshift(record);
      if (this.spinHistory.length > 1000) this.spinHistory.pop();

      return { ok: true, result: record };
    }

    topUp(amount) {
      if (amount <= 0) return;
      this.balance += amount;
    }

    resetSession() {
      this.bets.clear();
      this.betHistoryStack = [];
      this.lastRoundBets = [];
      this.spinHistory = [];
      this.balance = this.initialBalance;
      this.stats = {
        totalSpins: 0,
        winningSpins: 0,
        totalWagered: 0,
        totalReturned: 0,
        biggestWin: 0,
        redCount: 0,
        blackCount: 0,
        greenCount: 0,
        numberCounts: {}
      };
    }

    getSessionSummary() {
      const s = this.stats;
      const netProfit = s.totalReturned - s.totalWagered;
      const winRate = s.totalSpins > 0 ? (s.winningSpins / s.totalSpins) * 100 : 0;
      return {
        variant: this.variant,
        laPartage: this.laPartage,
        initialBalance: this.initialBalance,
        currentBalance: this.balance,
        totalSpins: s.totalSpins,
        winningSpins: s.winningSpins,
        winRate,
        totalWagered: s.totalWagered,
        totalReturned: s.totalReturned,
        netProfit,
        biggestWin: s.biggestWin,
        redCount: s.redCount,
        blackCount: s.blackCount,
        greenCount: s.greenCount
      };
    }

    exportState() {
      return {
        version: 1,
        variant: this.variant,
        laPartage: this.laPartage,
        initialBalance: this.initialBalance,
        balance: this.balance,
        spinHistory: this.spinHistory,
        stats: this.stats
      };
    }

    loadState(data) {
      if (!data || typeof data !== 'object') return false;
      this.variant = data.variant === 'american' ? 'american' : 'european';
      this.laPartage = data.laPartage !== undefined ? Boolean(data.laPartage) : true;
      this.initialBalance = typeof data.initialBalance === 'number' ? data.initialBalance : 10000;
      this.balance = typeof data.balance === 'number' ? data.balance : this.initialBalance;
      this.spinHistory = Array.isArray(data.spinHistory) ? data.spinHistory.slice(0, 1000) : [];
      if (data.stats && typeof data.stats === 'object') {
        this.stats = {
          totalSpins: data.stats.totalSpins || 0,
          winningSpins: data.stats.winningSpins || 0,
          totalWagered: data.stats.totalWagered || 0,
          totalReturned: data.stats.totalReturned || 0,
          biggestWin: data.stats.biggestWin || 0,
          redCount: data.stats.redCount || 0,
          blackCount: data.stats.blackCount || 0,
          greenCount: data.stats.greenCount || 0,
          numberCounts: data.stats.numberCounts || {}
        };
      }
      this.bets.clear();
      this.betHistoryStack = [];
      return true;
    }

    getHotAndColdNumbers(count) {
      const n = count || 5;
      const wheel = getWheelSequence(this.variant);
      const list = wheel.map(num => ({
        number: num,
        color: getNumberColor(num),
        hits: this.stats.numberCounts[num] || 0
      }));
      const hot = list.slice().sort((a, b) => b.hits - a.hits).filter(x => x.hits > 0).slice(0, n);
      const cold = list.slice().sort((a, b) => a.hits - b.hits).slice(0, n);
      return { hot, cold };
    }
  }

  return {
    RED_NUMBERS,
    BLACK_NUMBERS,
    EUROPEAN_WHEEL,
    AMERICAN_WHEEL,
    BET_TYPES,
    DEFAULT_LIMITS,
    getNumberColor,
    getWheelSequence,
    getOutsideBetNumbers,
    spinOutcome,
    evaluateBet,
    settleSpin,
    RouletteGame
  };
});

