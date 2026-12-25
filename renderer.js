/**
 * renderer.js — Canvas Circuit Renderer
 * Draws the grid, all components, hover highlights, and node-voltage overlays.
 */

class CircuitRenderer {
  constructor(canvas, graph) {
    this.canvas  = canvas;
    this.ctx     = canvas.getContext('2d');
    this.graph   = graph;

    // Grid dimensions
    this.CELL = 70;    // pixels per grid cell
    this.COLS = 11;    // number of columns (0..10)
    this.ROWS = 7;     // number of rows    (0..6)
    this.OX   = 40;    // canvas origin x (left padding)
    this.OY   = 40;    // canvas origin y (top padding)

    // State
    this.hoverNode      = null;   // {col,row} under cursor
    this.firstNode      = null;   // {col,row} of first click during placement
    this.selectedId     = null;   // id of selected component
    this.hoverDeleteId  = null;   // id of component under eraser cursor
    this.results        = null;   // { nodeVoltages, nodeGridMap, branchCurrents, elements } after solve
    this.theme          = 'dark'; // 'dark' | 'light'
    this.showLabels     = true;   // show live V / I labels on canvas
    this.animating      = true;   // animate moving current dots
    this.animTime       = 0;      // accumulated animation time (seconds)

    this._initCanvas();
  }

  setTheme(theme) {
    this.theme = theme === 'light' ? 'light' : 'dark';
    this.draw();
  }

  _palette() {
    if (this.theme === 'light') {
      return {
        canvasBg:        '#ffffff',
        gridLine:        'rgba(15,23,42,0.065)',
        gridDot:         '#cbd5e1',
        wire:            '#2563eb',
        wireNode:        '#3b82f6',
        resistor:        '#ea580c',
        resistorSel:     '#c2410c',
        resistorFill:    '#fff7ed',
        resistorVal:     '#475569',
        vsource:         '#9333ea',
        vsourceSel:      '#7e22ce',
        vsourceFill:     '#faf5ff',
        ground:          '#16a34a',
        groundSel:       '#15803d',
        swClosed:        '#16a34a',
        swOpen:          '#dc2626',
        swFill:          '#f8fafc',
        currentDot:      '#f59e0b',
        currentDotCore:  '#fffbeb',
        currentDotGlow:  'rgba(245,158,11,0.75)',
        pillBg:          'rgba(255,255,255,0.96)',
        pillBorder:      '#ea580c',
        pillText:        '#c2410c',
        selectGlow:      '#0284c7',
        eraseGlow:       '#dc2626',
        bubbleBg:        'rgba(255,255,255,0.96)',
        bubbleGnd:       '#15803d',
        bubbleNode:      '#0369a1',
        hoverFill:       'rgba(2,132,199,0.14)',
        hoverStroke:     'rgba(2,132,199,0.7)',
        firstFill:       'rgba(2,132,199,0.22)',
        firstStroke:     '#0284c7',
        previewStroke:   'rgba(2,132,199,0.55)'
      };
    }
    return {
      canvasBg:        '#080a10',
      gridLine:        'rgba(255,255,255,0.028)',
      gridDot:         '#1e2840',
      wire:            '#2e6fca',
      wireNode:        '#4a9eff',
      resistor:        '#ff9500',
      resistorSel:     '#ffc14d',
      resistorFill:    '#120d00',
      resistorVal:     '#8899bb',
      vsource:         '#c084fc',
      vsourceSel:      '#e879f9',
      vsourceFill:     '#120020',
      ground:          '#22c55e',
      groundSel:       '#4ade80',
      swClosed:        '#22c55e',
      swOpen:          '#ef4444',
      swFill:          '#0f172a',
      currentDot:      '#ffd166',
      currentDotCore:  '#ffffff',
      currentDotGlow:  'rgba(255,209,102,0.85)',
      pillBg:          'rgba(15,17,24,0.94)',
      pillBorder:      '#ff9500',
      pillText:        '#fbbf24',
      selectGlow:      '#00d4ff',
      eraseGlow:       '#ef4444',
      bubbleBg:        'rgba(8,10,16,0.92)',
      bubbleGnd:       '#22c55e',
      bubbleNode:      '#00d4ff',
      hoverFill:       'rgba(0,212,255,0.12)',
      hoverStroke:     'rgba(0,212,255,0.55)',
      firstFill:       'rgba(0,212,255,0.25)',
      firstStroke:     '#00d4ff',
      previewStroke:   'rgba(0,212,255,0.4)'
    };
  }

  _initCanvas() {
    const dpr = window.devicePixelRatio || 1;
    // Logical size
    this.LW = this.OX * 2 + (this.COLS - 1) * this.CELL;  // 780
    this.LH = this.OY * 2 + (this.ROWS - 1) * this.CELL;  // 500

    this.canvas.width  = this.LW * dpr;
    this.canvas.height = this.LH * dpr;
    this.canvas.style.width  = `${this.LW}px`;
    this.canvas.style.height = `${this.LH}px`;
    this.ctx.scale(dpr, dpr);
  }

  /** Convert grid (col, row) → canvas pixel (x, y) */
  nodeToPixel(col, row) {
    return { x: this.OX + col * this.CELL, y: this.OY + row * this.CELL };
  }

  /** Convert canvas pixel (px, py) → nearest grid node or null */
  pixelToNode(px, py) {
    const col = Math.round((px - this.OX) / this.CELL);
    const row = Math.round((py - this.OY) / this.CELL);
    if (col < 0 || col >= this.COLS || row < 0 || row >= this.ROWS) return null;
    // Only snap if cursor is within 40% of a cell from the node
    const { x, y } = this.nodeToPixel(col, row);
    if (Math.hypot(px - x, py - y) > this.CELL * 0.42) return null;
    return { col, row };
  }

  // ── Main draw entry point ──────────────────────────────
  draw() {
    const ctx = this.ctx;
    const pal = this._palette();
    ctx.clearRect(0, 0, this.LW, this.LH);

    // Background
    ctx.fillStyle = pal.canvasBg;
    ctx.fillRect(0, 0, this.LW, this.LH);

    this._drawGridLines(pal);
    this._drawGridDots(pal);

    // All components
    for (const c of this.graph.components) {
      this._drawComponent(c, c.id === this.selectedId, c.id === this.hoverDeleteId, pal);
    }

    // Animated moving current dots (after solve)
    if (this.results && this.results.branchCurrents) {
      this._drawCurrentDots(pal);
    }

    // Live V / I overlays (after solve)
    if (this.results && this.showLabels) {
      this._drawNodeLabels(pal);
      this._drawCurrentLabels(pal);
    }

    // Hover ring
    if (this.hoverNode) {
      const { x, y } = this.nodeToPixel(this.hoverNode.col, this.hoverNode.row);
      ctx.beginPath();
      ctx.arc(x, y, 10, 0, Math.PI * 2);
      ctx.fillStyle   = pal.hoverFill;
      ctx.strokeStyle = pal.hoverStroke;
      ctx.lineWidth   = 1.5;
      ctx.fill(); ctx.stroke();
    }

    // First-click node (placement in progress)
    if (this.firstNode) {
      const { x, y } = this.nodeToPixel(this.firstNode.col, this.firstNode.row);
      ctx.beginPath();
      ctx.arc(x, y, 11, 0, Math.PI * 2);
      ctx.fillStyle   = pal.firstFill;
      ctx.strokeStyle = pal.firstStroke;
      ctx.lineWidth   = 2;
      ctx.fill(); ctx.stroke();

      // Dashed preview line to hover
      if (this.hoverNode) {
        const { x: hx, y: hy } = this.nodeToPixel(this.hoverNode.col, this.hoverNode.row);
        ctx.beginPath();
        ctx.moveTo(x, y); ctx.lineTo(hx, hy);
        ctx.strokeStyle = pal.previewStroke;
        ctx.lineWidth   = 1.5;
        ctx.setLineDash([5, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  }

  _drawGridLines(pal) {
    const ctx = this.ctx;
    ctx.strokeStyle = pal.gridLine;
    ctx.lineWidth   = 1;
    for (let c = 0; c < this.COLS; c++) {
      const x = this.OX + c * this.CELL;
      ctx.beginPath();
      ctx.moveTo(x, this.OY);
      ctx.lineTo(x, this.OY + (this.ROWS - 1) * this.CELL);
      ctx.stroke();
    }
    for (let r = 0; r < this.ROWS; r++) {
      const y = this.OY + r * this.CELL;
      ctx.beginPath();
      ctx.moveTo(this.OX, y);
      ctx.lineTo(this.OX + (this.COLS - 1) * this.CELL, y);
      ctx.stroke();
    }
  }

  _drawGridDots(pal) {
    const ctx = this.ctx;
    for (let c = 0; c < this.COLS; c++) {
      for (let r = 0; r < this.ROWS; r++) {
        const { x, y } = this.nodeToPixel(c, r);
        ctx.beginPath();
        ctx.arc(x, y, 2.5, 0, Math.PI * 2);
        ctx.fillStyle = pal.gridDot;
        ctx.fill();
      }
    }
  }

  // ── Node voltage labels ────────────────────────────────
  _drawNodeLabels(pal) {
    if (!this.results) return;
    const { nodeVoltages, nodeGridMap } = this.results;
    const ctx = this.ctx;

    for (const [ni, pos] of nodeGridMap) {
      let voltage = ni === 0 ? 0 : nodeVoltages[`V${ni}`];
      if (voltage === undefined) continue;
      if (Math.abs(voltage) < 5e-4) voltage = 0;

      const { x, y } = this.nodeToPixel(pos.col, pos.row);
      const text = ni === 0 || voltage === 0 ? '0 V' : `${Number(voltage.toFixed(3))} V`;
      const color = ni === 0 ? pal.bubbleGnd : pal.bubbleNode;

      ctx.font = 'bold 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      const tw = ctx.measureText(text).width;

      // Bubble
      const bw = tw + 12, bh = 17, bx = x - bw / 2, by = y - 30;
      ctx.fillStyle   = pal.bubbleBg;
      ctx.strokeStyle = color;
      ctx.lineWidth   = 1.2;
      this._roundRect(bx, by, bw, bh, 4);
      ctx.fill(); ctx.stroke();

      ctx.fillStyle    = color;
      ctx.textBaseline = 'middle';
      ctx.fillText(text, x, by + bh / 2);
    }
  }

  _roundRect(x, y, w, h, r) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  // ── Component dispatch ─────────────────────────────────
  _drawComponent(comp, selected, eraseHover, pal) {
    const ctx = this.ctx;
    const p1  = this.nodeToPixel(comp.r1.col, comp.r1.row);
    const p2  = comp.r2 ? this.nodeToPixel(comp.r2.col, comp.r2.row) : p1;

    if (eraseHover) {
      ctx.shadowBlur = 16; ctx.shadowColor = pal.eraseGlow;
    } else if (selected) {
      ctx.shadowBlur = this.theme === 'light' ? 12 : 18;
      ctx.shadowColor = pal.selectGlow;
    }

    switch (comp.type) {
      case 'W':  this._drawWire(p1, p2, pal, eraseHover); break;
      case 'SW': this._drawSwitch(p1, p2, comp, selected, eraseHover, pal); break;
      case 'R':  this._drawResistor(p1, p2, comp.label, comp.value, selected, eraseHover, pal); break;
      case 'V':  this._drawVSource(p1, p2, comp.label, comp.value, selected, eraseHover, pal); break;
      case 'G':  this._drawGround(p1, comp.rotation || 0, selected, eraseHover, pal); break;
    }

    ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
  }

  // ── Animated Moving Current Dots ───────────────────────
  _drawCurrentDots(pal) {
    const ctx = this.ctx;
    const map = this.results.branchCurrents;
    const spacing = 34;

    for (const c of this.graph.components) {
      if (c.type === 'G' || !c.r2) continue;
      if (c.type === 'SW' && c.closed === false) continue;

      const rawI = map.get(c.id) || 0;
      const iMA = Math.abs(rawI) * 1000;
      if (iMA < 0.001) continue; // 0 mA → no moving dots

      const p1 = this.nodeToPixel(c.r1.col, c.r1.row);
      const p2 = this.nodeToPixel(c.r2.col, c.r2.row);
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const len = Math.hypot(dx, dy);
      if (len < 12) continue;

      // Positive V current leaves r1 (+), so inside the source dots flow r2 -> r1
      const signedDir = c.type === 'V' ? (rawI > 0 ? -1 : 1) : (rawI > 0 ? 1 : -1);
      // Speed scales clearly with current magnitude (higher mA = faster dots)
      const speedPx = Math.min(260, 14 + Math.pow(iMA, 0.85) * 14);
      const phase = ((this.animTime * speedPx * signedDir) % spacing + spacing) % spacing;

      const ux = dx / len;
      const uy = dy / len;
      const skipCenter = c.type === 'V' ? 24 : (c.type === 'R' ? Math.min(len * 0.28, 25) : 0);
      const mid = len / 2;

      for (let d = phase; d < len; d += spacing) {
        if (d < 6 || d > len - 6) continue;
        if (skipCenter > 0 && Math.abs(d - mid) < skipCenter) continue;

        const x = p1.x + ux * d;
        const y = p1.y + uy * d;

        ctx.save();
        ctx.shadowBlur  = 9;
        ctx.shadowColor = pal.currentDotGlow;
        ctx.fillStyle   = pal.currentDot;
        ctx.beginPath();
        ctx.arc(x, y, 4.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.shadowBlur = 0;
        ctx.fillStyle  = pal.currentDotCore;
        ctx.beginPath();
        ctx.arc(x, y, 1.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  // ── Live Branch Current (I) Pills ──────────────────────
  _drawCurrentLabels(pal) {
    const ctx = this.ctx;
    const map = this.results.branchCurrents;
    if (!map) return;

    for (const c of this.graph.components) {
      if (c.type !== 'R' && c.type !== 'SW' && c.type !== 'V') continue;
      if (!c.r2) continue;

      const rawI = (c.type === 'SW' && c.closed === false) ? 0 : (map.get(c.id) || 0);
      const iMA = Math.abs(rawI) * 1000;
      const txt = iMA < 0.001 ? '0 mA' : `${iMA.toFixed(2)} mA`;

      const p1 = this.nodeToPixel(c.r1.col, c.r1.row);
      const p2 = this.nodeToPixel(c.r2.col, c.r2.row);
      const cx = (p1.x + p2.x) / 2;
      const cy = (p1.y + p2.y) / 2;
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const isVertical = Math.abs(dy) > Math.abs(dx);

      let lx = cx, ly = cy;
      if (c.type === 'R') {
        if (isVertical) {
          lx = cx + 40;
          ly = cy;
        } else {
          lx = cx;
          ly = cy + 31;
        }
      } else if (c.type === 'SW') {
        if (isVertical) {
          lx = cx + 40;
          ly = cy;
        } else {
          lx = cx;
          ly = cy + 25;
        }
      } else if (c.type === 'V') {
        if (isVertical) {
          lx = cx + 44;
          ly = cy;
        } else {
          lx = cx;
          ly = cy - 38;
        }
      }

      lx = Math.max(32, Math.min(this.LW - 32, lx));
      ly = Math.max(12, Math.min(this.LH - 12, ly));

      const isZero = iMA < 0.001;
      const stroke = c.type === 'SW' ? (c.closed === false ? pal.swOpen : pal.swClosed) : (isZero ? pal.gridDot : pal.pillBorder);
      const textCol = c.type === 'SW' ? (c.closed === false ? pal.swOpen : pal.swClosed) : (isZero ? pal.resistorVal : pal.pillText);

      ctx.font = 'bold 9.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      const tw = ctx.measureText(txt).width;
      const bw = tw + 10;
      const bh = 15;

      ctx.fillStyle   = pal.pillBg;
      ctx.strokeStyle = stroke;
      ctx.lineWidth   = 1.1;
      this._roundRect(lx - bw / 2, ly - bh / 2, bw, bh, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle    = textCol;
      ctx.textBaseline = 'middle';
      ctx.fillText(txt, lx, ly);
    }
  }

  // ── Switch ─────────────────────────────────────────────
  _drawSwitch(p1, p2, comp, selected, eraseHover, pal) {
    const ctx = this.ctx;
    const dx = p2.x - p1.x, dy = p2.y - p1.y;
    const len = Math.hypot(dx, dy);
    if (len < 2) return;

    const closed = comp.closed !== false;
    const color = eraseHover ? pal.eraseGlow : (closed ? pal.swClosed : pal.swOpen);
    const ux = dx / len, uy = dy / len;
    const gap = Math.min(len * 0.44, 42);
    const stub = (len - gap) / 2;
    const cx = (p1.x + p2.x) / 2, cy = (p1.y + p2.y) / 2;
    const angle = Math.atan2(dy, dx);
    const flipText = angle > Math.PI / 2 || angle < -Math.PI / 2;

    // Stubs to switch terminals
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p1.x + ux * stub, p1.y + uy * stub);
    ctx.moveTo(p2.x - ux * stub, p2.y - uy * stub);
    ctx.lineTo(p2.x, p2.y);
    ctx.strokeStyle = eraseHover ? pal.eraseGlow : pal.wire;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Lever arm & contact rings
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);

    const half = gap / 2;
    ctx.shadowBlur  = this.theme === 'light' ? (selected ? 8 : 0) : (selected ? 14 : 7);
    ctx.shadowColor = color + '90';
    ctx.strokeStyle = color;
    ctx.lineWidth   = 3;
    ctx.lineCap     = 'round';
    ctx.beginPath();
    ctx.moveTo(-half, 0);
    if (closed) {
      ctx.lineTo(half, 0);
    } else {
      ctx.lineTo(half - 4, -18);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Contact circles
    for (const ex of [-half, half]) {
      ctx.beginPath();
      ctx.arc(ex, 0, 4.2, 0, Math.PI * 2);
      ctx.fillStyle   = pal.swFill;
      ctx.strokeStyle = color;
      ctx.lineWidth   = 2;
      ctx.fill();
      ctx.stroke();
    }

    if (flipText) ctx.rotate(Math.PI);

    // Label above switch
    const stateTag = closed ? 'ON' : 'OFF';
    ctx.font         = 'bold 10.5px Inter, sans-serif';
    ctx.textAlign    = 'center';
    ctx.fillStyle    = color;
    ctx.textBaseline = 'bottom';
    ctx.fillText(`${comp.label} · ${stateTag}`, 0, closed ? -10 : -22);
    ctx.restore();

    for (const p of [p1, p2]) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = eraseHover ? pal.eraseGlow : pal.wireNode;
      ctx.fill();
    }
  }

  // ── Wire ───────────────────────────────────────────────
  _drawWire(p1, p2, pal, eraseHover) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y);
    ctx.strokeStyle = eraseHover ? pal.eraseGlow : pal.wire;
    ctx.lineWidth   = 3;
    ctx.lineCap     = 'round';
    ctx.stroke();
    for (const p of [p1, p2]) {
      ctx.beginPath(); ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = eraseHover ? pal.eraseGlow : pal.wireNode;
      ctx.fill();
    }
  }

  // ── Resistor ───────────────────────────────────────────
  _drawResistor(p1, p2, label, value, selected, eraseHover, pal) {
    const ctx  = this.ctx;
    const dx   = p2.x - p1.x, dy = p2.y - p1.y;
    const len  = Math.hypot(dx, dy);
    if (len < 2) return;

    const color  = eraseHover ? pal.eraseGlow : (selected ? pal.resistorSel : pal.resistor);
    const ux = dx / len, uy = dy / len;
    const bodyLen = Math.min(len * 0.52, 46), bodyH = 14;
    const stub    = (len - bodyLen) / 2;

    // Stubs
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p1.x + ux * stub, p1.y + uy * stub);
    ctx.moveTo(p2.x - ux * stub, p2.y - uy * stub);
    ctx.lineTo(p2.x, p2.y);
    ctx.strokeStyle = eraseHover ? pal.eraseGlow : pal.wire;
    ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.stroke();

    // Body
    const cx = (p1.x + p2.x) / 2, cy = (p1.y + p2.y) / 2;
    const angle = Math.atan2(dy, dx);
    // Keep text upright when rotated left/upside-down
    const flipText = angle > Math.PI / 2 || angle < -Math.PI / 2;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);

    ctx.shadowBlur  = this.theme === 'light' ? (selected ? 8 : 0) : (selected ? 14 : 7);
    ctx.shadowColor = color + '90';
    ctx.fillStyle   = pal.resistorFill;
    ctx.strokeStyle = color;
    ctx.lineWidth   = 2;
    ctx.beginPath(); ctx.rect(-bodyLen / 2, -bodyH / 2, bodyLen, bodyH);
    ctx.fill(); ctx.stroke();
    ctx.shadowBlur  = 0;

    if (flipText) ctx.rotate(Math.PI);

    ctx.font          = 'bold 11px Inter, sans-serif';
    ctx.textAlign     = 'center';
    ctx.fillStyle     = color;
    ctx.textBaseline  = 'bottom';
    ctx.fillText(label, 0, -bodyH / 2 - 3);

    const valStr = value >= 1000 ? `${value / 1000}kΩ` : `${value}Ω`;
    ctx.font      = '10px "JetBrains Mono", monospace';
    ctx.fillStyle = pal.resistorVal;
    ctx.textBaseline = 'top';
    ctx.fillText(valStr, 0, bodyH / 2 + 3);
    ctx.restore();

    for (const p of [p1, p2]) {
      ctx.beginPath(); ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = eraseHover ? pal.eraseGlow : pal.wireNode;
      ctx.fill();
    }
  }

  // ── Voltage Source ─────────────────────────────────────
  _drawVSource(p1, p2, label, value, selected, eraseHover, pal) {
    const ctx = this.ctx;
    const dx  = p2.x - p1.x, dy = p2.y - p1.y;
    const len = Math.hypot(dx, dy);
    if (len < 2) return;

    const color = eraseHover ? pal.eraseGlow : (selected ? pal.vsourceSel : pal.vsource);
    const ux = dx / len, uy = dy / len;
    const r  = 22;
    const cx = (p1.x + p2.x) / 2, cy = (p1.y + p2.y) / 2;

    // Stubs
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(cx - ux * (r + 2), cy - uy * (r + 2));
    ctx.moveTo(cx + ux * (r + 2), cy + uy * (r + 2));
    ctx.lineTo(p2.x, p2.y);
    ctx.strokeStyle = eraseHover ? pal.eraseGlow : pal.wire;
    ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.stroke();

    // Circle body
    ctx.shadowBlur  = this.theme === 'light' ? (selected ? 10 : 0) : (selected ? 18 : 10);
    ctx.shadowColor = color + '80';
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle   = pal.vsourceFill;
    ctx.strokeStyle = color;
    ctx.lineWidth   = 2.2;
    ctx.fill(); ctx.stroke();
    ctx.shadowBlur  = 0;

    // + and − signs in rotated frame (+ toward p1 = from terminal)
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(Math.atan2(dy, dx));
    ctx.fillStyle    = color;
    ctx.font         = 'bold 14px Inter';
    ctx.textAlign    = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('+', -r * 0.5, 0);
    ctx.fillText('−',  r * 0.5, 1);
    ctx.restore();

    // Label (perpendicular offset from centre, clamped inside canvas)
    const angle = Math.atan2(dy, dx);
    const lx = Math.max(44, Math.min(this.LW - 44, cx - Math.sin(angle) * (r + 18)));
    const ly = Math.max(14, Math.min(this.LH - 14, cy + Math.cos(angle) * (r + 18)));
    ctx.fillStyle    = color;
    ctx.font         = 'bold 11px Inter';
    ctx.textAlign    = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${label}  ${value}V`, lx, ly);

    for (const p of [p1, p2]) {
      ctx.beginPath(); ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = eraseHover ? pal.eraseGlow : pal.wireNode;
      ctx.fill();
    }
  }

  // ── Ground ─────────────────────────────────────────────
  _drawGround(p1, rotation, selected, eraseHover, pal) {
    const ctx   = this.ctx;
    const color = eraseHover ? pal.eraseGlow : (selected ? pal.groundSel : pal.ground);
    const { x, y } = p1;
    const rad = (rotation * Math.PI) / 180;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rad);

    ctx.shadowBlur  = this.theme === 'light' ? (selected ? 8 : 0) : (selected ? 14 : 5);
    ctx.shadowColor = color + '80';
    ctx.strokeStyle = color;
    ctx.lineCap     = 'round';
    ctx.lineWidth   = 2.2;

    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 10); ctx.stroke();

    [[20, 10], [13, 15], [6, 20]].forEach(([w, dy]) => {
      ctx.beginPath();
      ctx.moveTo(-w / 2, dy);
      ctx.lineTo(w / 2, dy);
      ctx.stroke();
    });
    ctx.shadowBlur = 0;
    ctx.restore();

    // Keep GND label upright beside/below bars
    const lx = x - Math.sin(rad) * 32;
    const ly = y + Math.cos(rad) * 32;
    ctx.fillStyle    = color;
    ctx.font         = 'bold 10px Inter';
    ctx.textAlign    = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('GND', lx, ly);

    ctx.beginPath(); ctx.arc(x, y, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = eraseHover ? pal.eraseGlow : pal.wireNode;
    ctx.fill();
  }
}

window.CircuitRenderer = CircuitRenderer;
