/**
 * Casino Roulette Records Exporter (PNG Report Image, CSV, JSON) & Chart Renderer
 */
(function (root) {
  'use strict';

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function formatDateTime(ts) {
    const d = new Date(ts);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
  }

  function formatTimeShort(ts) {
    const d = new Date(ts);
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
  }

  function getFileStamp() {
    const d = new Date();
    return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`;
  }

  function formatMoney(n) {
    const abs = Math.abs(n);
    const str = Number.isInteger(abs)
      ? abs.toLocaleString('en-US')
      : abs.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
    return (n < 0 ? '-$' : '$') + str;
  }

  function formatSignedMoney(n) {
    if (n > 0) return '+' + formatMoney(n);
    return formatMoney(n);
  }

  function colorLabel(color) {
    if (color === 'red') return '紅';
    if (color === 'black') return '黑';
    return '綠';
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function csvEscape(val) {
    const s = String(val === undefined || val === null ? '' : val);
    if (/[",\r\n]/.test(s)) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  /**
   * Draw bankroll trend chart onto a Canvas 2D context inside a bounding box.
   */
  function drawBankrollChartOnCtx(ctx, x, y, width, height, historyNewestFirst, initialBalance) {
    ctx.save();

    // Background box
    ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
    roundRect(ctx, x, y, width, height, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.28)';
    ctx.lineWidth = 1;
    ctx.stroke();

    const chronological = historyNewestFirst.slice().reverse();
    const points = [initialBalance];
    for (const r of chronological) {
      points.push(typeof r.balanceAfter === 'number' ? r.balanceAfter : initialBalance);
    }

    const padL = 68;
    const padR = 20;
    const padT = 20;
    const padB = 26;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;

    if (points.length <= 1) {
      ctx.fillStyle = '#9db8aa';
      ctx.font = '13px "Segoe UI", "Microsoft JhengHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('尚無開獎紀錄，遊玩後將顯示籌碼走勢圖', x + width / 2, y + height / 2);
      ctx.restore();
      return;
    }

    let minVal = Math.min(...points, initialBalance);
    let maxVal = Math.max(...points, initialBalance);
    if (minVal === maxVal) {
      minVal = Math.max(0, minVal - 500);
      maxVal = maxVal + 500;
    } else {
      const margin = (maxVal - minVal) * 0.12;
      minVal = Math.max(0, minVal - margin);
      maxVal = maxVal + margin;
    }

    const toX = (i) => x + padL + (i / (points.length - 1)) * plotW;
    const toY = (v) => y + padT + (1 - (v - minVal) / (maxVal - minVal)) * plotH;

    // Horizontal grid lines (3 levels)
    ctx.font = '11px "Segoe UI", sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let i = 0; i <= 2; i++) {
      const val = minVal + ((maxVal - minVal) * i) / 2;
      const gy = toY(val);
      ctx.beginPath();
      ctx.moveTo(x + padL, gy);
      ctx.lineTo(x + width - padR, gy);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = '#9db8aa';
      ctx.fillText(formatMoney(Math.round(val)), x + padL - 8, gy);
    }

    // Dashed baseline at initialBalance
    const baseY = toY(initialBalance);
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(x + padL, baseY);
    ctx.lineTo(x + width - padR, baseY);
    ctx.strokeStyle = 'rgba(229, 193, 88, 0.5)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();

    // Area gradient under line
    const areaGrad = ctx.createLinearGradient(0, y + padT, 0, y + height - padB);
    areaGrad.addColorStop(0, 'rgba(229, 193, 88, 0.28)');
    areaGrad.addColorStop(1, 'rgba(229, 193, 88, 0.01)');

    ctx.beginPath();
    points.forEach((v, i) => {
      const px = toX(i);
      const py = toY(v);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.lineTo(toX(points.length - 1), y + height - padB);
    ctx.lineTo(toX(0), y + height - padB);
    ctx.closePath();
    ctx.fillStyle = areaGrad;
    ctx.fill();

    // Main gold line
    ctx.beginPath();
    points.forEach((v, i) => {
      const px = toX(i);
      const py = toY(v);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.strokeStyle = '#f5d97e';
    ctx.lineWidth = 2.4;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Last point highlight dot
    const lastVal = points[points.length - 1];
    const lx = toX(points.length - 1);
    const ly = toY(lastVal);
    ctx.beginPath();
    ctx.arc(lx, ly, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = lastVal >= initialBalance ? '#4ade80' : '#f87171';
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // X-axis labels
    ctx.fillStyle = '#9db8aa';
    ctx.font = '11px "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('起始', x + padL, y + height - 10);
    ctx.textAlign = 'right';
    ctx.fillText(`第 ${chronological.length} 局`, x + width - padR, y + height - 10);

    ctx.restore();
  }

  function renderChartCanvas(canvas, historyNewestFirst, initialBalance) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(300, Math.round(rect.width || 620));
    const h = Math.round(rect.height || 170);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    drawBankrollChartOnCtx(ctx, 0, 0, w, h, historyNewestFirst, initialBalance);
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /**
   * Export full game history to Excel-compatible UTF-8 BOM CSV file.
   */
  function exportCSV(game) {
    const header = ['局數', '時間', '輪盤模式', '開獎號碼', '顏色', '總押注', '總返還', '淨損益', '結算餘額', '下注明細'];
    const rows = [header.map(csvEscape).join(',')];

    const chronological = game.spinHistory.slice().reverse();
    for (const r of chronological) {
      const modeText = r.variant === 'american' ? '美式雙零' : (r.laPartage ? '歐式單零(分半)' : '歐式單零');
      const detailText = (r.details || [])
        .map((d) => `${d.label} $${d.amount}(${d.status === 'win' ? '贏+' + d.profit : d.status === 'la-partage' ? '退半' + d.totalReturn : '未中'})`)
        .join(' ; ');

      rows.push([
        r.round || '',
        formatDateTime(r.timestamp),
        modeText,
        r.winningNumber,
        colorLabel(r.winningColor),
        r.totalWagered,
        r.totalReturn,
        r.netProfit,
        r.balanceAfter !== undefined ? r.balanceAfter : '',
        detailText
      ].map(csvEscape).join(','));
    }

    // Add UTF-8 BOM so Microsoft Excel displays Traditional Chinese correctly
    const bom = '\uFEFF';
    const blob = new Blob([bom + rows.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    triggerDownload(blob, `roulette-records-${getFileStamp()}.csv`);
  }

  /**
   * Export full game state & history to JSON file.
   */
  function exportJSON(game) {
    const payload = {
      exportedAt: new Date().toISOString(),
      summary: game.getSessionSummary(),
      records: game.spinHistory.slice().reverse()
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8;' });
    triggerDownload(blob, `roulette-records-${getFileStamp()}.json`);
  }

  /**
   * Render a luxury Casino Report Card onto an offscreen Canvas and download as PNG.
   */
  function exportReportImage(game) {
    const summary = game.getSessionSummary();
    const recent = game.spinHistory.slice(0, 12);

    const W = 1080;
    const rowH = 38;
    const tableH = recent.length > 0 ? 52 + recent.length * rowH + 16 : 90;
    const H = 640 + tableH;

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    // Background gradient
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#103124');
    bg.addColorStop(0.5, '#081b13');
    bg.addColorStop(1, '#040e0a');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Outer gold frame
    ctx.strokeStyle = '#d4af37';
    ctx.lineWidth = 3;
    roundRect(ctx, 18, 18, W - 36, H - 36, 18);
    ctx.stroke();

    // Header
    ctx.fillStyle = '#f5d97e';
    ctx.font = 'bold 30px "Segoe UI", "Microsoft JhengHei", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('♦ ROYAL ROULETTE — 皇家賭場戰績報表', 46, 74);

    ctx.fillStyle = '#9db8aa';
    ctx.font = '15px "Segoe UI", "Microsoft JhengHei", sans-serif';
    const modeStr = summary.variant === 'american' ? '美式雙零輪盤' : (summary.laPartage ? '歐式單零輪盤 (法式分半)' : '歐式單零輪盤');
    ctx.fillText(`匯出時間：${formatDateTime(Date.now())}   |   目前模式：${modeStr}`, 46, 102);

    // 6 KPI Cards (3x2)
    const cards = [
      { label: '初始籌碼', value: formatMoney(summary.initialBalance), color: '#f4f1e8' },
      { label: '目前餘額', value: formatMoney(summary.currentBalance), color: '#ffe699' },
      {
        label: '累計淨損益',
        value: formatSignedMoney(summary.netProfit),
        color: summary.netProfit > 0 ? '#4ade80' : summary.netProfit < 0 ? '#f87171' : '#f4f1e8'
      },
      { label: '總局數 / 勝率', value: `${summary.totalSpins} 局 (${summary.winRate.toFixed(1)}%)`, color: '#f4f1e8' },
      { label: '總押注 / 總返還', value: `${formatMoney(summary.totalWagered)} / ${formatMoney(summary.totalReturned)}`, color: '#f4f1e8' },
      { label: '單局最大淨贏', value: formatMoney(summary.biggestWin), color: '#4ade80' }
    ];

    const cardW = (W - 92 - 28) / 3;
    const cardH = 82;
    cards.forEach((c, idx) => {
      const col = idx % 3;
      const row = Math.floor(idx / 3);
      const cx = 46 + col * (cardW + 14);
      const cy = 126 + row * (cardH + 14);

      ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
      roundRect(ctx, cx, cy, cardW, cardH, 12);
      ctx.fill();
      ctx.strokeStyle = 'rgba(212, 175, 55, 0.32)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.fillStyle = '#9db8aa';
      ctx.font = '14px "Segoe UI", "Microsoft JhengHei", sans-serif';
      ctx.fillText(c.label, cx + 18, cy + 28);

      ctx.fillStyle = c.color;
      ctx.font = 'bold 23px "Segoe UI", "Microsoft JhengHei", sans-serif';
      ctx.fillText(c.value, cx + 18, cy + 62);
    });

    // Color Distribution Bar
    const distY = 324;
    ctx.fillStyle = '#e5c158';
    ctx.font = 'bold 16px "Segoe UI", "Microsoft JhengHei", sans-serif';
    ctx.fillText(
      `開獎顏色分布：紅 ${summary.redCount} 次  |  黑 ${summary.blackCount} 次  |  綠 ${summary.greenCount} 次`,
      46,
      distY
    );

    const barX = 46;
    const barY = distY + 12;
    const barW = W - 92;
    const barH = 16;
    const totalColors = summary.redCount + summary.blackCount + summary.greenCount;
    ctx.save();
    roundRect(ctx, barX, barY, barW, barH, 8);
    ctx.clip();
    if (totalColors > 0) {
      const rW = (summary.redCount / totalColors) * barW;
      const bW = (summary.blackCount / totalColors) * barW;
      ctx.fillStyle = '#c41e25';
      ctx.fillRect(barX, barY, rW, barH);
      ctx.fillStyle = '#272932';
      ctx.fillRect(barX + rW, barY, bW, barH);
      ctx.fillStyle = '#0d8543';
      ctx.fillRect(barX + rW + bW, barY, barW - rW - bW, barH);
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.1)';
      ctx.fillRect(barX, barY, barW, barH);
    }
    ctx.restore();

    // Bankroll Trend Chart
    ctx.fillStyle = '#e5c158';
    ctx.font = 'bold 16px "Segoe UI", "Microsoft JhengHei", sans-serif';
    ctx.fillText('籌碼走勢圖 (Bankroll Trend)', 46, 384);
    drawBankrollChartOnCtx(ctx, 46, 398, W - 92, 185, game.spinHistory, summary.initialBalance);

    // Recent Rounds Table
    const tTop = 616;
    ctx.fillStyle = '#e5c158';
    ctx.font = 'bold 16px "Segoe UI", "Microsoft JhengHei", sans-serif';
    ctx.fillText(`近期開獎明細（顯示最新 ${recent.length} 局）`, 46, tTop);

    const boxY = tTop + 14;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
    roundRect(ctx, 46, boxY, W - 92, tableH - 22, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.25)';
    ctx.stroke();

    if (recent.length === 0) {
      ctx.fillStyle = '#9db8aa';
      ctx.font = '15px "Segoe UI", "Microsoft JhengHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('尚無開獎明細紀錄', W / 2, boxY + 42);
    } else {
      const cols = [
        { label: '局數', x: 70, align: 'left' },
        { label: '時間', x: 155, align: 'left' },
        { label: '開獎號碼', x: 300, align: 'center' },
        { label: '總押注', x: 470, align: 'right' },
        { label: '總返還', x: 630, align: 'right' },
        { label: '淨損益', x: 800, align: 'right' },
        { label: '結算餘額', x: 995, align: 'right' }
      ];

      ctx.fillStyle = '#e5c158';
      ctx.font = 'bold 14px "Segoe UI", "Microsoft JhengHei", sans-serif';
      cols.forEach((c) => {
        ctx.textAlign = c.align;
        ctx.fillText(c.label, c.x, boxY + 26);
      });

      ctx.beginPath();
      ctx.moveTo(60, boxY + 38);
      ctx.lineTo(W - 60, boxY + 38);
      ctx.strokeStyle = 'rgba(212, 175, 55, 0.25)';
      ctx.stroke();

      recent.forEach((r, idx) => {
        const ry = boxY + 64 + idx * rowH;
        if (idx % 2 === 1) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
          ctx.fillRect(54, ry - 20, W - 108, rowH);
        }

        ctx.font = '14px "Segoe UI", sans-serif';
        ctx.fillStyle = '#dcebe3';
        ctx.textAlign = 'left';
        ctx.fillText(`#${r.round || (summary.totalSpins - idx)}`, 70, ry);
        ctx.fillStyle = '#9db8aa';
        ctx.fillText(formatTimeShort(r.timestamp), 155, ry);

        // Colored number pill
        const pillColor = r.winningColor === 'red' ? '#c41e25' : r.winningColor === 'black' ? '#1c1e26' : '#0d8543';
        ctx.beginPath();
        ctx.arc(300, ry - 4, 13, 0, Math.PI * 2);
        ctx.fillStyle = pillColor;
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.4)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 13px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(String(r.winningNumber), 300, ry);

        ctx.font = '14px "Segoe UI", sans-serif';
        ctx.textAlign = 'right';
        ctx.fillStyle = '#f4f1e8';
        ctx.fillText(formatMoney(r.totalWagered), 470, ry);
        ctx.fillText(formatMoney(r.totalReturn), 630, ry);

        ctx.fillStyle = r.netProfit > 0 ? '#4ade80' : r.netProfit < 0 ? '#f87171' : '#f4f1e8';
        ctx.font = 'bold 14px "Segoe UI", sans-serif';
        ctx.fillText(formatSignedMoney(r.netProfit), 800, ry);

        ctx.fillStyle = '#ffe699';
        ctx.font = '14px "Segoe UI", sans-serif';
        ctx.fillText(formatMoney(r.balanceAfter !== undefined ? r.balanceAfter : 0), 995, ry);
      });
    }

    // Footer
    ctx.fillStyle = 'rgba(157, 184, 170, 0.7)';
    ctx.font = '12px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Generated by Royal Casino Roulette', W / 2, H - 28);

    const filename = `roulette-report-${getFileStamp()}.png`;
    if (canvas.toBlob) {
      canvas.toBlob((blob) => {
        if (blob) triggerDownload(blob, filename);
      }, 'image/png');
    } else {
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = filename;
      a.click();
    }
  }

  root.RouletteExporter = {
    formatDateTime,
    formatTimeShort,
    formatMoney,
    formatSignedMoney,
    renderChartCanvas,
    exportCSV,
    exportJSON,
    exportReportImage
  };
})(typeof self !== 'undefined' ? self : this);
