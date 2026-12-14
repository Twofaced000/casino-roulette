/**
 * Royal Casino Roulette — UI Controller & Interactive Betting Table
 */
(function () {
  'use strict';

  const STORAGE_KEY = 'royal_roulette_session_v2';
  const Engine = window.RouletteEngine;
  const Exporter = window.RouletteExporter;
  const game = new Engine.RouletteGame({
    variant: 'european',
    laPartage: true,
    initialBalance: 10000
  });

  // Restore saved session if present
  try {
    const savedRaw = localStorage.getItem(STORAGE_KEY);
    if (savedRaw) {
      game.loadState(JSON.parse(savedRaw));
    }
  } catch (_) {}

  function persistSession() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(game.exportState()));
    } catch (_) {}
  }

  const sound = new window.SoundManager();
  const wheelCanvas = document.getElementById('roulette-wheel');
  const wheel = new window.RouletteWheel(wheelCanvas, {
    variant: game.variant,
    sound
  });

  let selectedChip = 5;
  let isSpinning = false;
  const spotElements = new Map(); // betId -> DOM element where chip renders
  const numberCells = new Map();  // numStr -> DOM element for highlighting

  // DOM References
  const tableEl = document.getElementById('betting-table');
  const valBalance = document.getElementById('val-balance');
  const valTotalBet = document.getElementById('val-total-bet');
  const valLastWin = document.getElementById('val-last-win');
  const betHintText = document.getElementById('bet-hint-text');
  const toastBanner = document.getElementById('toast-banner');
  const resultBadge = document.getElementById('result-badge');
  const historyStrip = document.getElementById('history-strip');
  const spinCountLabel = document.getElementById('spin-count-label');
  const hotNumbersEl = document.getElementById('hot-numbers');
  const coldNumbersEl = document.getElementById('cold-numbers');
  const breakdownBox = document.getElementById('payout-breakdown');
  const breakdownSummary = document.getElementById('breakdown-summary');
  const breakdownList = document.getElementById('breakdown-list');

  const btnEuropean = document.getElementById('btn-european');
  const btnAmerican = document.getElementById('btn-american');
  const chkLaPartage = document.getElementById('chk-lapartage');
  const laPartageWrap = document.getElementById('lapartage-wrap');
  const btnSound = document.getElementById('btn-sound');
  const btnRules = document.getElementById('btn-rules');
  const btnCloseRules = document.getElementById('btn-close-rules');
  const rulesModal = document.getElementById('rules-modal');
  const btnRecords = document.getElementById('btn-records');
  const btnCloseRecords = document.getElementById('btn-close-records');
  const recordsModal = document.getElementById('records-modal');
  const btnExportPng = document.getElementById('btn-export-png');
  const btnExportCsv = document.getElementById('btn-export-csv');
  const btnExportJson = document.getElementById('btn-export-json');
  const btnResetRecords = document.getElementById('btn-reset-records');
  const bankrollChartCanvas = document.getElementById('bankroll-chart');
  const recordsTbody = document.getElementById('records-tbody');
  const btnTopUp = document.getElementById('btn-topup');
  const btnUndo = document.getElementById('btn-undo');
  const btnClear = document.getElementById('btn-clear');
  const btnRebet = document.getElementById('btn-rebet');
  const btnDouble = document.getElementById('btn-double');
  const btnSpin = document.getElementById('btn-spin');

  function formatMoney(n) {
    const abs = Math.abs(n);
    const formatted = Number.isInteger(abs) ? abs.toLocaleString('en-US') : abs.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
    return (n < 0 ? '-$' : '$') + formatted;
  }

  function showToast(msg, type) {
    toastBanner.textContent = msg;
    toastBanner.className = 'toast-banner ' + (type || 'info');
  }

  function clearHighlights() {
    numberCells.forEach((el) => el.classList.remove('highlighted'));
  }

  function highlightNumbers(nums) {
    clearHighlights();
    nums.forEach((n) => {
      const cell = numberCells.get(String(n));
      if (cell) cell.classList.add('highlighted');
    });
  }

  function getChipColorClass(amount) {
    if (amount >= 500) return 'c-500';
    if (amount >= 100) return 'c-100';
    if (amount >= 25) return 'c-25';
    if (amount >= 5) return 'c-5';
    return 'c-1';
  }

  function bindBetSpot(el, betDef) {
    spotElements.set(betDef.id, el);
    const meta = Engine.BET_TYPES[betDef.type];

    el.addEventListener('mouseenter', (e) => {
      e.stopPropagation();
      highlightNumbers(betDef.numbers);
      const previewNums = betDef.numbers.length <= 6
        ? betDef.numbers.join(', ')
        : `${betDef.numbers.length} 個號碼`;
      betHintText.textContent = `${betDef.label}（${previewNums}）— 賠率 ${meta.payout}:1`;
    });

    el.addEventListener('mouseleave', (e) => {
      e.stopPropagation();
      clearHighlights();
      betHintText.textContent = '將滑鼠移至號碼、格線或交點可預覽內圍／外圍注與賠率';
    });

    el.addEventListener('click', (e) => {
      e.stopPropagation();
      if (isSpinning) return;
      const res = game.placeBet(betDef, selectedChip);
      if (!res.ok) {
        showToast(res.error, 'lose');
        sound.playLose();
        return;
      }
      sound.playChip();
      toastBanner.textContent = '';
      toastBanner.className = 'toast-banner';
      renderChips();
      updateHUD();
    });
  }

  /**
   * Build the full interactive felt betting table for European or American layout
   */
  function buildBettingTable() {
    tableEl.innerHTML = '';
    spotElements.clear();
    numberCells.clear();

    const isAmerican = game.variant === 'american';

    // 1. Zero / Double-Zero Column
    if (!isAmerican) {
      const zCell = document.createElement('div');
      zCell.className = 'cell num-green zero-cell-eu';
      zCell.textContent = '0';
      numberCells.set('0', zCell);
      bindBetSpot(zCell, {
        id: 'straight-0',
        type: 'straight',
        label: '直注 0',
        numbers: ['0']
      });
      tableEl.appendChild(zCell);
    } else {
      const wrap = document.createElement('div');
      wrap.className = 'zero-split-wrap';

      const zzCell = document.createElement('div');
      zzCell.className = 'cell num-green';
      zzCell.textContent = '00';
      numberCells.set('00', zzCell);
      bindBetSpot(zzCell, {
        id: 'straight-00',
        type: 'straight',
        label: '直注 00',
        numbers: ['00']
      });

      // Split 0 - 00 on bottom border of 00
      const split000 = document.createElement('div');
      split000.className = 'hotspot hs-vsplit';
      bindBetSpot(split000, {
        id: 'split-0-00',
        type: 'split',
        label: '分注 0 / 00',
        numbers: ['0', '00']
      });
      zzCell.appendChild(split000);

      const zCell = document.createElement('div');
      zCell.className = 'cell num-green';
      zCell.textContent = '0';
      numberCells.set('0', zCell);
      bindBetSpot(zCell, {
        id: 'straight-0',
        type: 'straight',
        label: '直注 0',
        numbers: ['0']
      });

      wrap.appendChild(zzCell);
      wrap.appendChild(zCell);
      tableEl.appendChild(wrap);
    }

    // 2. Main 12x3 Number Grid
    // row 0 = 3,6..36 | row 1 = 2,5..35 | row 2 = 1,4..34
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 12; col++) {
        const num = col * 3 + (3 - row);
        const numStr = String(num);
        const color = Engine.getNumberColor(numStr);

        const cell = document.createElement('div');
        cell.className = `cell num-${color}`;
        cell.style.gridColumn = String(col + 2);
        cell.style.gridRow = String(row + 1);
        cell.textContent = numStr;
        numberCells.set(numStr, cell);

        // Straight Up bet
        bindBetSpot(cell, {
          id: `straight-${numStr}`,
          type: 'straight',
          label: `直注 ${numStr}`,
          numbers: [numStr]
        });

        // Horizontal Split (left edge)
        if (col > 0) {
          const leftNum = num - 3;
          const hs = document.createElement('div');
          hs.className = 'hotspot hs-hsplit';
          bindBetSpot(hs, {
            id: `split-${leftNum}-${num}`,
            type: 'split',
            label: `分注 ${leftNum}/${num}`,
            numbers: [String(leftNum), numStr]
          });
          cell.appendChild(hs);
        } else if (!isAmerican) {
          // European: split 0 with 1, 2, 3
          const hs = document.createElement('div');
          hs.className = 'hotspot hs-hsplit';
          bindBetSpot(hs, {
            id: `split-0-${num}`,
            type: 'split',
            label: `分注 0/${num}`,
            numbers: ['0', numStr]
          });
          cell.appendChild(hs);
        }

        // Vertical Split (bottom edge between row and row+1)
        if (row < 2) {
          const belowNum = num - 1;
          const vs = document.createElement('div');
          vs.className = 'hotspot hs-vsplit';
          bindBetSpot(vs, {
            id: `split-${belowNum}-${num}`,
            type: 'split',
            label: `分注 ${belowNum}/${num}`,
            numbers: [String(belowNum), numStr]
          });
          cell.appendChild(vs);
        }

        // Corner bet (bottom-left intersection for row < 2 and col > 0)
        if (row < 2 && col > 0) {
          const n1 = num - 4;
          const n2 = num - 3;
          const n3 = num - 1;
          const n4 = num;
          const cr = document.createElement('div');
          cr.className = 'hotspot hs-corner';
          bindBetSpot(cr, {
            id: `corner-${n1}-${n2}-${n3}-${n4}`,
            type: 'corner',
            label: `角注 ${n1}/${n2}/${n3}/${n4}`,
            numbers: [String(n1), String(n2), String(n3), String(n4)]
          });
          cell.appendChild(cr);
        }

        // Trio bets with 0 (European: 0-2-3 at row=0,col=0 bottom-left; 0-1-2 at row=1,col=0 bottom-left)
        if (!isAmerican && col === 0 && row < 2) {
          const belowNum = num - 1;
          const trio = document.createElement('div');
          trio.className = 'hotspot hs-corner';
          bindBetSpot(trio, {
            id: `trio-0-${belowNum}-${num}`,
            type: 'trio',
            label: `三號注 0/${belowNum}/${num}`,
            numbers: ['0', String(belowNum), numStr]
          });
          cell.appendChild(trio);
        }

        // Street bet (bottom edge of bottom row: row === 2)
        if (row === 2) {
          const s1 = num;
          const s2 = num + 1;
          const s3 = num + 2;
          const st = document.createElement('div');
          st.className = 'hotspot hs-street';
          bindBetSpot(st, {
            id: `street-${s1}-${s2}-${s3}`,
            type: 'street',
            label: `街注 ${s1}-${s3}`,
            numbers: [String(s1), String(s2), String(s3)]
          });
          cell.appendChild(st);

          // Six Line bet (bottom-left corner of row === 2, col > 0)
          if (col > 0) {
            const first = num - 3;
            const sixNums = [];
            for (let k = first; k < first + 6; k++) sixNums.push(String(k));
            const sl = document.createElement('div');
            sl.className = 'hotspot hs-corner';
            bindBetSpot(sl, {
              id: `sixline-${first}-${first + 5}`,
              type: 'sixline',
              label: `六線注 ${first}-${first + 5}`,
              numbers: sixNums
            });
            cell.appendChild(sl);
          } else {
            // Bottom-left corner of cell '1': European First Four (0-1-2-3) OR American Top Line (0-00-1-2-3)
            const sp = document.createElement('div');
            sp.className = 'hotspot hs-corner';
            if (!isAmerican) {
              bindBetSpot(sp, {
                id: 'basket-0-1-2-3',
                type: 'basket',
                label: '頭四注 0/1/2/3',
                numbers: ['0', '1', '2', '3']
              });
            } else {
              bindBetSpot(sp, {
                id: 'topline-0-00-1-2-3',
                type: 'topline',
                label: '五號注 0/00/1/2/3',
                numbers: ['0', '00', '1', '2', '3']
              });
            }
            cell.appendChild(sp);
          }
        }

        tableEl.appendChild(cell);
      }
    }

    // 3. Column Bets (2:1) on Right Side
    [3, 2, 1].forEach((colNum, idx) => {
      const colCell = document.createElement('div');
      colCell.className = 'cell outside-cell';
      colCell.style.gridColumn = '14 / 15';
      colCell.style.gridRow = `${idx + 1} / ${idx + 2}`;
      colCell.textContent = '2:1';
      bindBetSpot(colCell, {
        id: `column-${colNum}`,
        type: 'column',
        label: `第 ${colNum} 列注 (Column)`,
        numbers: Engine.getOutsideBetNumbers('column', colNum)
      });
      tableEl.appendChild(colCell);
    });

    // 4. Dozen Bets (1st 12, 2nd 12, 3rd 12)
    [
      { idx: 1, text: '1st 12 (1–12)', col: '2 / 6' },
      { idx: 2, text: '2nd 12 (13–24)', col: '6 / 10' },
      { idx: 3, text: '3rd 12 (25–36)', col: '10 / 14' }
    ].forEach((d) => {
      const dCell = document.createElement('div');
      dCell.className = 'cell outside-cell';
      dCell.style.gridColumn = d.col;
      dCell.style.gridRow = '4 / 5';
      dCell.textContent = d.text;
      bindBetSpot(dCell, {
        id: `dozen-${d.idx}`,
        type: 'dozen',
        label: `打注 ${d.text}`,
        numbers: Engine.getOutsideBetNumbers('dozen', d.idx)
      });
      tableEl.appendChild(dCell);
    });

    // 5. Even-Money Outside Bets (Row 5)
    [
      { id: 'low',   type: 'low',   text: '1–18 小', col: '2 / 4',  cls: '' },
      { id: 'even',  type: 'even',  text: '雙 EVEN', col: '4 / 6',  cls: '' },
      { id: 'red',   type: 'red',   text: '◆ 紅 RED', col: '6 / 8',  cls: 'red-bet' },
      { id: 'black', type: 'black', text: '◆ 黑 BLACK', col: '8 / 10', cls: 'black-bet' },
      { id: 'odd',   type: 'odd',   text: '單 ODD',  col: '10 / 12', cls: '' },
      { id: 'high',  type: 'high',  text: '19–36 大', col: '12 / 14', cls: '' }
    ].forEach((o) => {
      const oCell = document.createElement('div');
      oCell.className = `cell outside-cell ${o.cls}`;
      oCell.style.gridColumn = o.col;
      oCell.style.gridRow = '5 / 6';
      oCell.textContent = o.text;
      bindBetSpot(oCell, {
        id: `outside-${o.id}`,
        type: o.type,
        label: o.text,
        numbers: Engine.getOutsideBetNumbers(o.type)
      });
      tableEl.appendChild(oCell);
    });
  }

  function renderChips() {
    tableEl.querySelectorAll('.placed-chip').forEach((el) => el.remove());

    for (const bet of game.getActiveBets()) {
      const host = spotElements.get(bet.id);
      if (!host) continue;
      const chip = document.createElement('div');
      chip.className = `placed-chip ${getChipColorClass(bet.amount)}`;
      chip.textContent = bet.amount >= 1000 ? `${(bet.amount / 1000).toFixed(1)}k` : String(bet.amount);
      host.appendChild(chip);
    }
  }

  function updateHUD() {
    valBalance.textContent = formatMoney(game.balance);
    valTotalBet.textContent = formatMoney(game.getTotalBetAmount());

    const hasBets = game.getActiveBets().length > 0;
    btnUndo.disabled = isSpinning || !hasBets;
    btnClear.disabled = isSpinning || !hasBets;
    btnDouble.disabled = isSpinning || !hasBets;
    btnRebet.disabled = isSpinning || game.lastRoundBets.length === 0;
    btnSpin.disabled = isSpinning || !hasBets;
  }

  function renderHistoryAndStats() {
    spinCountLabel.textContent = `共 ${game.stats.totalSpins} 局`;

    if (game.spinHistory.length === 0) {
      historyStrip.innerHTML = '<span class="history-empty">尚未開獎，請放置籌碼開始遊戲</span>';
    } else {
      historyStrip.innerHTML = '';
      game.spinHistory.slice(0, 18).forEach((item, idx) => {
        const ball = document.createElement('span');
        ball.className = `hist-ball ${item.winningColor}${idx === 0 ? ' latest' : ''}`;
        ball.textContent = item.winningNumber;
        historyStrip.appendChild(ball);
      });
    }

    const { hot, cold } = game.getHotAndColdNumbers(5);
    hotNumbersEl.innerHTML = hot.length
      ? hot.map((x) => `<span class="mini-ball ${x.color}" title="出現 ${x.hits} 次">${x.number}</span>`).join('')
      : '<span class="muted">—</span>';

    coldNumbersEl.innerHTML = game.stats.totalSpins > 0
      ? cold.map((x) => `<span class="mini-ball ${x.color}" title="出現 ${x.hits} 次">${x.number}</span>`).join('')
      : '<span class="muted">—</span>';
  }

  function renderBreakdown(result) {
    breakdownBox.classList.remove('hidden');
    const netSign = result.netProfit > 0 ? '+' : '';
    breakdownSummary.textContent = `總押注 ${formatMoney(result.totalWagered)} → 返還 ${formatMoney(result.totalReturn)}（淨損益 ${netSign}${formatMoney(result.netProfit)}）`;

    breakdownList.innerHTML = result.details
      .map((d) => {
        let tag = '';
        if (d.status === 'win') tag = `贏 +${formatMoney(d.profit)}`;
        else if (d.status === 'la-partage') tag = `分半退還 ${formatMoney(d.totalReturn)}`;
        else tag = `未中 -${formatMoney(d.amount)}`;
        return `<div class="breakdown-item ${d.status}">${d.label} ($${d.amount})：<strong>${tag}</strong></div>`;
      })
      .join('');
  }

  function clearWinnerFlash() {
    numberCells.forEach((el) => el.classList.remove('winner-flash'));
  }

  async function handleSpin() {
    if (isSpinning) return;
    clearWinnerFlash();
    const spinRes = game.spin();
    if (!spinRes.ok) {
      showToast(spinRes.error, 'lose');
      return;
    }

    const result = spinRes.result;
    isSpinning = true;
    resultBadge.classList.add('hidden');
    showToast('輪盤轉動中，祝您好運！', 'info');
    updateHUD();

    await wheel.spinTo(result.wheelIndex, 4600);

    isSpinning = false;
    persistSession();
    renderChips();
    updateHUD();
    renderHistoryAndStats();
    renderBreakdown(result);

    // Highlight winning number on felt
    const winCell = numberCells.get(result.winningNumber);
    if (winCell) winCell.classList.add('winner-flash');

    // Update Result Badge on wheel
    const colorText = result.winningColor === 'red' ? '紅 RED' : result.winningColor === 'black' ? '黑 BLACK' : '綠 ZERO';
    resultBadge.className = `result-badge ${result.winningColor}`;
    resultBadge.querySelector('.result-num').textContent = result.winningNumber;
    resultBadge.querySelector('.result-meta').textContent = colorText;

    // Update Last Win HUD & Play Sound
    if (result.totalReturn > 0) {
      valLastWin.textContent = formatMoney(result.totalReturn);
      valLastWin.className = 'hud-value win';
      if (result.netProfit > 0) {
        showToast(`🎉 開獎號碼 ${result.winningNumber}（${colorText}）！總返還 ${formatMoney(result.totalReturn)}，淨贏 ${formatMoney(result.netProfit)}！`, 'win');
        sound.playWin(result.netProfit >= result.totalWagered * 3);
      } else {
        showToast(`開獎號碼 ${result.winningNumber}（${colorText}）！返還 ${formatMoney(result.totalReturn)}（含法式分半或部分中獎）。`, 'info');
        sound.playWin(false);
      }
    } else {
      valLastWin.textContent = '$0';
      valLastWin.className = 'hud-value lose';
      showToast(`開獎號碼 ${result.winningNumber}（${colorText}），本局未中獎。`, 'lose');
      sound.playLose();
    }
  }

  // Event Listeners
  document.querySelectorAll('.chip-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.chip-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      selectedChip = Number(btn.dataset.value);
      sound.playChip();
    });
  });

  btnUndo.addEventListener('click', () => {
    if (isSpinning) return;
    if (game.undoBet().ok) {
      sound.playChip();
      renderChips();
      updateHUD();
    }
  });

  btnClear.addEventListener('click', () => {
    if (isSpinning) return;
    game.clearBets();
    clearWinnerFlash();
    renderChips();
    updateHUD();
    showToast('已清空桌上所有籌碼', 'info');
  });

  btnRebet.addEventListener('click', () => {
    if (isSpinning) return;
    const res = game.rebet();
    if (!res.ok) {
      showToast(res.error, 'lose');
      return;
    }
    sound.playChip();
    clearWinnerFlash();
    renderChips();
    updateHUD();
    showToast('已重複上一局下注', 'info');
  });

  btnDouble.addEventListener('click', () => {
    if (isSpinning) return;
    const res = game.doubleBets();
    if (!res.ok) {
      showToast(res.error, 'lose');
      return;
    }
    sound.playChip();
    renderChips();
    updateHUD();
    showToast('已將目前下注加倍', 'info');
  });

  btnSpin.addEventListener('click', handleSpin);

  btnTopUp.addEventListener('click', () => {
    game.topUp(10000);
    persistSession();
    sound.playWin(false);
    updateHUD();
    showToast('已補充 $10,000 賭場籌碼！', 'win');
  });

  function renderRecordsModal() {
    const s = game.getSessionSummary();
    document.getElementById('rec-initial').textContent = formatMoney(s.initialBalance);
    document.getElementById('rec-balance').textContent = formatMoney(s.currentBalance);

    const netEl = document.getElementById('rec-net');
    netEl.textContent = Exporter.formatSignedMoney(s.netProfit);
    netEl.className = 'kpi-val ' + (s.netProfit > 0 ? 'win' : s.netProfit < 0 ? 'lose' : '');

    document.getElementById('rec-spins').textContent = `${s.totalSpins} 局 (${s.winRate.toFixed(1)}%)`;
    document.getElementById('rec-volume').textContent = `${formatMoney(s.totalWagered)} / ${formatMoney(s.totalReturned)}`;
    document.getElementById('rec-best').textContent = formatMoney(s.biggestWin);

    document.getElementById('rec-color-text').textContent = `紅 ${s.redCount} | 黑 ${s.blackCount} | 綠 ${s.greenCount}`;
    const totalColors = s.redCount + s.blackCount + s.greenCount;
    document.getElementById('dist-red').style.width = totalColors ? `${(s.redCount / totalColors) * 100}%` : '0%';
    document.getElementById('dist-black').style.width = totalColors ? `${(s.blackCount / totalColors) * 100}%` : '0%';
    document.getElementById('dist-green').style.width = totalColors ? `${(s.greenCount / totalColors) * 100}%` : '0%';

    document.getElementById('rec-table-count').textContent = `${game.spinHistory.length} 筆`;

    if (game.spinHistory.length === 0) {
      recordsTbody.innerHTML = '<tr><td colspan="9" class="empty-row">尚無遊戲紀錄，開始遊玩後會自動記錄每一局</td></tr>';
    } else {
      recordsTbody.innerHTML = game.spinHistory
        .map((r, idx) => {
          const modeTxt = r.variant === 'american' ? '美式' : (r.laPartage ? '歐式(分半)' : '歐式');
          const netCls = r.netProfit > 0 ? 'text-win' : r.netProfit < 0 ? 'text-lose' : '';
          const detailsTxt = (r.details || [])
            .map((d) => `${d.label}($${d.amount})`)
            .join('、');
          return `<tr>
            <td>#${r.round || (game.spinHistory.length - idx)}</td>
            <td>${Exporter.formatTimeShort(r.timestamp)}</td>
            <td>${modeTxt}</td>
            <td><span class="rec-pill ${r.winningColor}">${r.winningNumber}</span></td>
            <td>${formatMoney(r.totalWagered)}</td>
            <td>${formatMoney(r.totalReturn)}</td>
            <td class="${netCls}">${Exporter.formatSignedMoney(r.netProfit)}</td>
            <td>${formatMoney(r.balanceAfter !== undefined ? r.balanceAfter : 0)}</td>
            <td class="details-cell">${detailsTxt}</td>
          </tr>`;
        })
        .join('');
    }

    requestAnimationFrame(() => {
      Exporter.renderChartCanvas(bankrollChartCanvas, game.spinHistory, s.initialBalance);
    });
  }

  btnRecords.addEventListener('click', () => {
    recordsModal.classList.remove('hidden');
    renderRecordsModal();
  });

  btnCloseRecords.addEventListener('click', () => recordsModal.classList.add('hidden'));
  recordsModal.addEventListener('click', (e) => {
    if (e.target === recordsModal) recordsModal.classList.add('hidden');
  });

  btnExportPng.addEventListener('click', () => {
    Exporter.exportReportImage(game);
    showToast('已匯出戰績報表圖片 (PNG)！', 'win');
  });

  btnExportCsv.addEventListener('click', () => {
    Exporter.exportCSV(game);
    showToast('已匯出 Excel 相容紀錄檔 (CSV)！', 'win');
  });

  btnExportJson.addEventListener('click', () => {
    Exporter.exportJSON(game);
    showToast('已匯出完整戰績檔 (JSON)！', 'win');
  });

  btnResetRecords.addEventListener('click', () => {
    if (isSpinning) return;
    if (!window.confirm('確定要清除所有戰績紀錄並將籌碼重置為 $10,000 嗎？')) return;
    game.resetSession();
    persistSession();
    clearWinnerFlash();
    resultBadge.classList.add('hidden');
    breakdownBox.classList.add('hidden');
    valLastWin.textContent = '$0';
    valLastWin.className = 'hud-value muted';
    renderChips();
    updateHUD();
    renderHistoryAndStats();
    renderRecordsModal();
    showToast('已重置戰績紀錄，籌碼恢復為 $10,000', 'info');
  });

  function switchVariant(variant) {
    if (isSpinning) return;
    game.setVariant(variant);
    persistSession();
    wheel.setVariant(variant);
    btnEuropean.classList.toggle('active', variant === 'european');
    btnAmerican.classList.toggle('active', variant === 'american');
    laPartageWrap.classList.toggle('disabled', variant === 'american');
    buildBettingTable();
    renderChips();
    updateHUD();
    showToast(variant === 'european' ? '已切換至歐式單零輪盤 (0–36)' : '已切換至美式雙零輪盤 (0, 00, 1–36)', 'info');
  }

  btnEuropean.addEventListener('click', () => switchVariant('european'));
  btnAmerican.addEventListener('click', () => switchVariant('american'));

  chkLaPartage.addEventListener('change', () => {
    game.setLaPartage(chkLaPartage.checked);
    persistSession();
    showToast(
      chkLaPartage.checked ? '已啟用法式分半規則 (La Partage)' : '已關閉法式分半規則',
      'info'
    );
  });

  btnSound.addEventListener('click', () => {
    sound.setEnabled(!sound.enabled);
    btnSound.textContent = sound.enabled ? '🔊 音效' : '🔇 靜音';
  });

  btnRules.addEventListener('click', () => rulesModal.classList.remove('hidden'));
  btnCloseRules.addEventListener('click', () => rulesModal.classList.add('hidden'));
  rulesModal.addEventListener('click', (e) => {
    if (e.target === rulesModal) rulesModal.classList.add('hidden');
  });

  window.addEventListener('resize', () => wheel.resize());

  // Sync initial UI with restored state
  btnEuropean.classList.toggle('active', game.variant === 'european');
  btnAmerican.classList.toggle('active', game.variant === 'american');
  laPartageWrap.classList.toggle('disabled', game.variant === 'american');
  chkLaPartage.checked = game.laPartage;
  wheel.setVariant(game.variant);

  // Initialize
  buildBettingTable();
  updateHUD();
  renderHistoryAndStats();
})();

