/**
 * app.js — Main Application Controller
 * Manages tool state, user interactions, solve pipeline, and results display.
 */

class App {
  constructor() {
    this.canvas   = document.getElementById('circuit-canvas');
    this.graph    = new CircuitGraph();
    this.solver   = new CircuitSolver();
    this.renderer = new CircuitRenderer(this.canvas, this.graph);

    this.tool         = 'select';
    this.firstNode    = null;
    this.selectedComp = null;

    // Undo / Redo history
    this.undoStack  = [];
    this.redoStack  = [];
    this.maxHistory = 50;
    this._valueEditSnapshot = null;
    this._valueBeforeEdit   = null;

    this.theme = 'dark';
    this.currentPreset = 'series';

    this._initTheme();
    this._bindEvents();
    this.loadPreset('series', true);
    this._updateActionButtons();
  }

  // ── Theme (Bright / Dark Screen) ─────────────────────────
  _initTheme() {
    let saved = 'dark';
    try {
      saved = localStorage.getItem('dc-sim-theme') || 'dark';
    } catch (_) {}
    this.applyTheme(saved, false);
  }

  applyTheme(theme, persist = true) {
    this.theme = theme === 'light' ? 'light' : 'dark';
    if (this.theme === 'light') {
      document.documentElement.setAttribute('data-theme', 'light');
    } else {
      document.documentElement.removeAttribute('data-theme');
    }

    const iconEl  = document.getElementById('theme-icon');
    const labelEl = document.getElementById('theme-label');
    const btnEl   = document.getElementById('btn-theme');
    if (iconEl && labelEl) {
      if (this.theme === 'light') {
        iconEl.textContent  = '🌙';
        labelEl.textContent = 'Dark';
        if (btnEl) btnEl.title = 'Switch to Dark Screen (T)';
      } else {
        iconEl.textContent  = '☀️';
        labelEl.textContent = 'Bright';
        if (btnEl) btnEl.title = 'Switch to Bright Screen (T)';
      }
    }

    if (persist) {
      try { localStorage.setItem('dc-sim-theme', this.theme); } catch (_) {}
    }
    this.renderer.setTheme(this.theme);
  }

  toggleTheme() {
    this.applyTheme(this.theme === 'dark' ? 'light' : 'dark');
  }

  // ── Event Binding ────────────────────────────────────────
  _bindEvents() {
    // Tool buttons
    document.querySelectorAll('[data-tool]').forEach(btn => {
      btn.addEventListener('click', () => this.setTool(btn.dataset.tool));
    });

    // Canvas
    this.canvas.addEventListener('mousemove',  e => this._onMove(e));
    this.canvas.addEventListener('click',      e => this._onClick(e));
    this.canvas.addEventListener('mouseleave', () => {
      this.renderer.hoverNode     = null;
      this.renderer.hoverDeleteId = null;
      this.renderer.draw();
    });

    // Property value undo snapshot tracking
    const propInput = document.getElementById('prop-value');
    if (propInput) {
      propInput.addEventListener('focus', () => {
        if (this.selectedComp && !this._valueEditSnapshot) {
          this._valueEditSnapshot = this.graph.cloneState();
          this._valueBeforeEdit   = this.selectedComp.value;
        }
      });
      propInput.addEventListener('blur', () => {
        this._commitPendingValueEdit();
        if (this.selectedComp) propInput.value = this.selectedComp.value;
      });
      propInput.addEventListener('change', () => this._commitPendingValueEdit());
    }

    // Keyboard shortcuts
    document.addEventListener('keydown', e => {
      const inInput = document.activeElement && document.activeElement.tagName === 'INPUT';
      if (inInput) {
        if (e.key === 'Enter' || e.key === 'Escape') document.activeElement.blur();
        return;
      }

      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (mod && key === 'z' && !e.shiftKey) {
        e.preventDefault();
        this.undo();
        return;
      }
      if (mod && (key === 'y' || (key === 'z' && e.shiftKey))) {
        e.preventDefault();
        this.redo();
        return;
      }
      if (mod || e.altKey) return;

      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        this.deleteSelected();
        return;
      }
      if (e.code === 'Space' || (e.shiftKey && key === 'r')) {
        if (this.selectedComp) {
          e.preventDefault();
          this.rotateSelected();
        }
        return;
      }
      if (e.key === 'Escape') {
        if (this.firstNode) this._cancelPlacement();
        else if (this.selectedComp) this._selectComp(null);
        return;
      }
      if (key === 's') this.setTool('select');
      if (key === 'w') this.setTool('wire');
      if (key === 'x') this.setTool('eraser');
      if (key === 'r') this.setTool('resistor');
      if (key === 'v') this.setTool('vsource');
      if (key === 'g') this.setTool('ground');
      if (key === 't') this.toggleTheme();
    });
  }

  // ── Tool Management ──────────────────────────────────────
  setTool(tool) {
    this._commitPendingValueEdit();
    this._cancelPlacement();
    this.tool = tool;
    this.renderer.hoverDeleteId = null;

    document.querySelectorAll('[data-tool]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tool === tool);
    });

    const cursors = {
      select:   'default',
      wire:     'crosshair',
      eraser:   'pointer',
      resistor: 'crosshair',
      vsource:  'crosshair',
      ground:   'cell'
    };
    this.canvas.style.cursor = cursors[tool] || 'crosshair';

    const hints = {
      select:   'Click a component to select, edit, rotate (Space) or delete (Del).',
      wire:     'Click node → click another node to draw a wire. (W)',
      eraser:   'Click any component or wire to delete it. (X · Ctrl+Z to undo)',
      resistor: 'Click node → click another node to place a resistor. (R)',
      vsource:  'Click (+) node → click (−) node to place voltage source. (V)',
      ground:   'Click any node to place a GND reference. (G)'
    };
    document.getElementById('hint-text').textContent = hints[tool] || '';

    if (tool !== 'select') {
      this._selectComp(null);
    } else {
      this.renderer.draw();
    }
  }

  _cancelPlacement() {
    this.firstNode = null;
    this.renderer.firstNode = null;
    this.renderer.draw();
  }

  // ── Undo / Redo History ──────────────────────────────────
  _pushSnapshot(snapshot) {
    this.undoStack.push(snapshot);
    if (this.undoStack.length > this.maxHistory) this.undoStack.shift();
    this.redoStack = [];
    this._updateActionButtons();
  }

  _pushUndo() {
    this._pushSnapshot(this.graph.cloneState());
  }

  _commitPendingValueEdit() {
    if (!this._valueEditSnapshot) return;
    if (this.selectedComp) {
      const current = this.graph.components.find(c => c.id === this.selectedComp.id);
      if (current && current.value !== this._valueBeforeEdit) {
        this._pushSnapshot(this._valueEditSnapshot);
      }
    }
    this._valueEditSnapshot = null;
    this._valueBeforeEdit   = null;
  }

  undo() {
    this._commitPendingValueEdit();
    if (this.undoStack.length === 0) return;

    this.redoStack.push(this.graph.cloneState());
    const prev = this.undoStack.pop();
    this.graph.restoreState(prev);

    this.firstNode = null;
    this.renderer.firstNode = null;
    this.renderer.results   = null;
    this._syncSelectionAfterRestore();
    this._updateActionButtons();
    this.renderer.draw();
  }

  redo() {
    this._commitPendingValueEdit();
    if (this.redoStack.length === 0) return;

    this.undoStack.push(this.graph.cloneState());
    const next = this.redoStack.pop();
    this.graph.restoreState(next);

    this.firstNode = null;
    this.renderer.firstNode = null;
    this.renderer.results   = null;
    this._syncSelectionAfterRestore();
    this._updateActionButtons();
    this.renderer.draw();
  }

  _syncSelectionAfterRestore() {
    const keepId = this.selectedComp?.id;
    const match  = keepId ? this.graph.components.find(c => c.id === keepId) : null;
    this._selectComp(match || null);
  }

  _updateActionButtons() {
    const undoBtn   = document.getElementById('btn-undo');
    const redoBtn   = document.getElementById('btn-redo');
    const rotateBtn = document.getElementById('btn-rotate');
    const deleteBtn = document.getElementById('btn-delete');
    if (undoBtn)   undoBtn.disabled   = this.undoStack.length === 0;
    if (redoBtn)   redoBtn.disabled   = this.redoStack.length === 0;
    if (rotateBtn) rotateBtn.disabled = !this.selectedComp;
    if (deleteBtn) deleteBtn.disabled = !this.selectedComp;
  }

  // ── Canvas Interaction ───────────────────────────────────
  _canvasPos(e) {
    const rect = this.canvas.getBoundingClientRect();
    const scaleX = this.renderer.LW / rect.width;
    const scaleY = this.renderer.LH / rect.height;
    return {
      px: (e.clientX - rect.left) * scaleX,
      py: (e.clientY - rect.top)  * scaleY
    };
  }

  _onMove(e) {
    const { px, py } = this._canvasPos(e);
    if (this.tool === 'eraser') {
      const target = this.graph.findNearPoint(px, py, this.renderer.CELL, this.renderer.OX, this.renderer.OY);
      this.renderer.hoverDeleteId = target ? target.id : null;
      this.renderer.hoverNode     = null;
    } else {
      this.renderer.hoverDeleteId = null;
      this.renderer.hoverNode     = this.tool === 'select' ? null : this.renderer.pixelToNode(px, py);
    }
    this.renderer.draw();
  }

  _onClick(e) {
    const { px, py } = this._canvasPos(e);
    const node = this.renderer.pixelToNode(px, py);

    // --- Select tool ---
    if (this.tool === 'select') {
      this._commitPendingValueEdit();
      const comp = this.graph.findNearPoint(px, py, this.renderer.CELL, this.renderer.OX, this.renderer.OY);
      this._selectComp(comp);
      return;
    }

    // --- Eraser / Delete tool ---
    if (this.tool === 'eraser') {
      this._commitPendingValueEdit();
      const comp = this.graph.findNearPoint(px, py, this.renderer.CELL, this.renderer.OX, this.renderer.OY);
      if (!comp) return;
      this._pushUndo();
      this.graph.removeById(comp.id);
      if (this.selectedComp?.id === comp.id) this._selectComp(null);
      this.renderer.hoverDeleteId = null;
      this.renderer.results       = null;
      this.renderer.draw();
      return;
    }

    if (!node) return;

    // --- Ground: single-node placement ---
    if (this.tool === 'ground') {
      this._pushUndo();
      this.graph.addComponent('G', node);
      this.renderer.results = null;
      this.renderer.draw();
      return;
    }

    // --- Two-node placement (wire / resistor / vsource) ---
    if (!this.firstNode) {
      this.firstNode = node;
      this.renderer.firstNode = node;
      this.renderer.draw();
    } else {
      if (node.col === this.firstNode.col && node.row === this.firstNode.row) return;

      const typeMap = { wire: 'W', resistor: 'R', vsource: 'V' };
      const vals    = { W: 0, R: 1000, V: 12 };
      const type    = typeMap[this.tool];

      this._pushUndo();
      this.graph.addComponent(type, this.firstNode, node, vals[type]);
      this.renderer.results = null;
      this._cancelPlacement();
    }
  }

  // ── Component Selection, Rotate & Delete ─────────────────
  _selectComp(comp) {
    this._valueEditSnapshot = null;
    this._valueBeforeEdit   = null;
    this.selectedComp = comp;
    this.renderer.selectedId = comp?.id ?? null;
    this._updateActionButtons();
    this.renderer.draw();

    const panel = document.getElementById('prop-panel');
    if (!comp) { panel.style.display = 'none'; return; }

    panel.style.display = 'block';
    document.getElementById('prop-name').textContent  = comp.label || (comp.type === 'W' ? 'Wire' : comp.type);
    document.getElementById('prop-value').value       = comp.value;
    document.getElementById('prop-value').disabled    = comp.type === 'W' || comp.type === 'G';

    const units  = { R:'Ω',  V:'V', W:'—', G:'—' };
    const labels = { R:'Resistance', V:'Source Voltage', W:'Wire (ideal)', G:'Ground' };
    document.getElementById('prop-label').textContent = labels[comp.type] || 'Value';
    document.getElementById('prop-unit').textContent  = units[comp.type]  || '';
  }

  updateSelectedValue(val) {
    if (!this.selectedComp) return;
    const num = parseFloat(val);
    if (isNaN(num) || num <= 0) return;
    if (!this._valueEditSnapshot) {
      this._valueEditSnapshot = this.graph.cloneState();
      this._valueBeforeEdit   = this.selectedComp.value;
    }
    const c = this.graph.components.find(c => c.id === this.selectedComp.id);
    if (c) { c.value = num; this.selectedComp.value = num; }
    this.renderer.results = null;
    this.renderer.draw();
  }

  rotateSelected() {
    if (!this.selectedComp) {
      document.getElementById('hint-text').textContent = 'Select a component first to rotate it.';
      return;
    }
    this._commitPendingValueEdit();
    const snap = this.graph.cloneState();
    const res  = this.graph.rotateComponent(this.selectedComp.id, this.renderer.COLS, this.renderer.ROWS);
    if (!res.ok) {
      document.getElementById('hint-text').textContent = res.error;
      return;
    }

    this._pushSnapshot(snap);
    this.selectedComp     = this.graph.components.find(c => c.id === this.selectedComp.id) || null;
    this.renderer.results = null;
    document.getElementById('hint-text').textContent = 'Rotated 90° clockwise. Press Space to rotate again or Ctrl+Z to undo.';
    this.renderer.draw();
  }

  deleteSelected() {
    if (!this.selectedComp) return;
    this._commitPendingValueEdit();
    this._pushUndo();
    this.graph.removeById(this.selectedComp.id);
    this._selectComp(null);
    this.renderer.results = null;
    this.renderer.draw();
  }

  clearAll() {
    if (this.graph.components.length === 0) return;
    if (!confirm('Clear all components from the canvas?')) return;
    this._commitPendingValueEdit();
    this._pushUndo();
    this.graph.clear();
    this._selectComp(null);
    this.renderer.results = null;
    this._setResultsHTML(`<div class="r-empty"><div class="r-empty-icon">🧹</div><p>Canvas cleared. Press <strong>Ctrl+Z</strong> to undo.</p></div>`);
    this.renderer.draw();
  }

  // ── Example Presets ──────────────────────────────────────
  loadDefault(isInitial = false) {
    this.loadPreset('series', isInitial);
  }

  /**
   * Load one of the verified circuit presets:
   *  - 'series'          : 12 V + 2×1 kΩ → 6 mA
   *  - 'series-parallel' : 12 V → 1 kΩ → (1 kΩ ∥ 1 kΩ) → 8 mA, 4 mA/branch, 4 V
   *  - 'two-sources'     : 10 V – 1 kΩ – A – 1 kΩ – 15 V, 1 kΩ to GND → A = 8.33 V
   */
  loadPreset(name = 'series', isInitial = false) {
    this._commitPendingValueEdit();
    if (!isInitial && this.graph.components.length > 0) {
      this._pushUndo();
    }
    this.graph.clear();
    this.renderer.results = null;
    this._selectComp(null);
    this.currentPreset = name;

    let emptyHtml = '';

    if (name === 'series-parallel') {
      this.graph.addComponent('V', { col:1, row:1 }, { col:1, row:5 }, 12);   // V1: 12 V
      this.graph.addComponent('W', { col:1, row:1 }, { col:2, row:1 });
      this.graph.addComponent('R', { col:2, row:1 }, { col:4, row:1 }, 1000); // R1: 1 kΩ series
      this.graph.addComponent('W', { col:4, row:1 }, { col:5, row:1 });
      this.graph.addComponent('W', { col:5, row:1 }, { col:8, row:1 });
      this.graph.addComponent('R', { col:5, row:1 }, { col:5, row:5 }, 1000); // R2: 1 kΩ parallel
      this.graph.addComponent('R', { col:8, row:1 }, { col:8, row:5 }, 1000); // R3: 1 kΩ parallel
      this.graph.addComponent('W', { col:1, row:5 }, { col:5, row:5 });
      this.graph.addComponent('W', { col:5, row:5 }, { col:8, row:5 });
      this.graph.addComponent('G', { col:1, row:5 });

      emptyHtml = `
        <div class="r-empty">
          <div class="r-empty-icon">🔀</div>
          <p>Series-parallel circuit loaded.<br>
             <strong>12 V → 1 kΩ → (1 kΩ ∥ 1 kΩ)</strong><br>
             Expect <strong>8 mA</strong>, <strong>4 mA/branch</strong>, <strong>4 V</strong><br><br>
             Click <strong>▶ Run Analysis</strong> to solve!</p>
        </div>`;
    } else if (name === 'two-sources') {
      this.graph.addComponent('V', { col:1, row:1 }, { col:1, row:5 }, 10);   // V1: 10 V
      this.graph.addComponent('R', { col:1, row:1 }, { col:4, row:1 }, 1000); // R1: 1 kΩ (10V → A)
      this.graph.addComponent('W', { col:4, row:1 }, { col:5, row:1 });
      this.graph.addComponent('R', { col:5, row:1 }, { col:5, row:5 }, 1000); // R2: 1 kΩ (A → GND)
      this.graph.addComponent('W', { col:5, row:1 }, { col:6, row:1 });
      this.graph.addComponent('R', { col:9, row:1 }, { col:6, row:1 }, 1000); // R3: 1 kΩ (15V → A)
      this.graph.addComponent('V', { col:9, row:1 }, { col:9, row:5 }, 15);   // V2: 15 V
      this.graph.addComponent('W', { col:1, row:5 }, { col:5, row:5 });
      this.graph.addComponent('W', { col:5, row:5 }, { col:9, row:5 });
      this.graph.addComponent('G', { col:5, row:5 });

      emptyHtml = `
        <div class="r-empty">
          <div class="r-empty-icon">🔋</div>
          <p>Two-source circuit loaded.<br>
             <strong>10 V – 1 kΩ – A – 1 kΩ – 15 V</strong><br>
             Expect <strong>A = 8.33 V</strong>, <strong>1.67 mA</strong> &amp; <strong>6.67 mA</strong><br><br>
             Click <strong>▶ Run Analysis</strong> to solve!</p>
        </div>`;
    } else if (name === 'bridge') {
      // Wheatstone Bridge: 12 V; 1k/2k on left, 2k/1k on right, 1k across
      this.graph.addComponent('V', { col:1, row:1 }, { col:1, row:5 }, 12);   // V1: 12 V
      this.graph.addComponent('W', { col:1, row:1 }, { col:4, row:1 });
      this.graph.addComponent('W', { col:4, row:1 }, { col:8, row:1 });
      this.graph.addComponent('R', { col:4, row:1 }, { col:4, row:3 }, 1000); // R1: 1 kΩ (top-left)
      this.graph.addComponent('R', { col:4, row:3 }, { col:4, row:5 }, 2000); // R2: 2 kΩ (bottom-left)
      this.graph.addComponent('R', { col:8, row:1 }, { col:8, row:3 }, 2000); // R3: 2 kΩ (top-right)
      this.graph.addComponent('R', { col:8, row:3 }, { col:8, row:5 }, 1000); // R4: 1 kΩ (bottom-right)
      this.graph.addComponent('R', { col:4, row:3 }, { col:8, row:3 }, 1000); // R5: 1 kΩ (bridge across)
      this.graph.addComponent('W', { col:1, row:5 }, { col:4, row:5 });
      this.graph.addComponent('W', { col:4, row:5 }, { col:8, row:5 });
      this.graph.addComponent('G', { col:1, row:5 });

      emptyHtml = `
        <div class="r-empty">
          <div class="r-empty-icon">⚖️</div>
          <p>Wheatstone Bridge loaded.<br>
             <strong>12 V · 1k/2k · 2k/1k · 1k across</strong><br>
             Expect <strong>6.86 V</strong>, <strong>5.14 V</strong>, <strong>1.71 mA</strong>, <strong>8.57 mA</strong><br><br>
             Click <strong>▶ Run Analysis</strong> to solve!</p>
        </div>`;
    } else {
      // Default series circuit: 12V + 2×1kΩ → 6mA
      this.graph.addComponent('V', { col:1, row:1 }, { col:1, row:5 }, 12);   // V1: +top −bottom
      this.graph.addComponent('W', { col:1, row:1 }, { col:3, row:1 });        // top-left wire
      this.graph.addComponent('R', { col:3, row:1 }, { col:5, row:1 }, 1000); // R1 = 1kΩ
      this.graph.addComponent('W', { col:5, row:1 }, { col:7, row:1 });        // mid wire
      this.graph.addComponent('R', { col:7, row:1 }, { col:9, row:1 }, 1000); // R2 = 1kΩ
      this.graph.addComponent('W', { col:9, row:1 }, { col:9, row:5 });        // right wire down
      this.graph.addComponent('W', { col:1, row:5 }, { col:9, row:5 });        // bottom ground rail
      this.graph.addComponent('G', { col:1, row:5 });                          // GND symbol

      emptyHtml = `
        <div class="r-empty">
          <div class="r-empty-icon">⚡</div>
          <p>Default series circuit loaded.<br>
             <strong>12 V + 2 × 1 kΩ → 6 mA</strong><br><br>
             Click <strong>▶ Run Analysis</strong> to verify!</p>
        </div>`;
    }

    this._setResultsHTML(emptyHtml);
    this._updateActionButtons();
    this.renderer.draw();
  }

  // ── Solve ────────────────────────────────────────────────
  solve() {
    this._commitPendingValueEdit();
    this.renderer.results = null;

    const btn = document.getElementById('btn-solve');
    btn.textContent = '⏳ Solving…';
    btn.disabled    = true;

    setTimeout(() => {
      try   { this._runSolve(); }
      catch (err) { this._showError(err.message); }
      btn.textContent = '▶ Run Analysis';
      btn.disabled    = false;
    }, 120);
  }

  _runSolve() {
    const netlist = this.graph.toNetlist();
    if (netlist.error) { this._showError(netlist.error); return; }

    const { nodeCount, elements, nodeGridMap } = netlist;
    const result = this.solver.solveMNA(nodeCount, elements);

    // Store for canvas overlay
    this.renderer.results = {
      nodeVoltages: result.nodeVoltages,
      nodeGridMap
    };
    this.renderer.draw();

    this._renderResults(result, nodeGridMap);
  }

  // ── Results Rendering ────────────────────────────────────
  _renderResults(result, nodeGridMap) {
    const { nodeVoltages, elements: elems } = result;

    // Identify main current from first voltage source
    const vElems = elems.filter(e => e.type === 'V');
    const rElems = elems.filter(e => e.type === 'R');
    const vElem  = vElems[0];
    const iA     = vElem ? Math.abs(vElem.current) : null;
    const iMA    = iA !== null ? iA * 1000 : null;

    let gateBanner = '';
    if (iMA !== null) {
      const isGateSeries = vElems.length === 1 && rElems.length === 2 && Math.abs(iMA - 6) < 0.01;
      const isEdit4mA    = vElems.length === 1 && rElems.length === 2 && Math.abs(iMA - 4) < 0.01;
      const isSPPass     = vElems.length === 1 && rElems.length === 3 && Math.abs(iMA - 8) < 0.01 &&
                           Object.values(nodeVoltages).some(v => Math.abs(v - 4) < 0.01);
      const is2SrcPass   = vElems.length === 2 && rElems.length === 3 &&
                           Object.values(nodeVoltages).some(v => Math.abs(v - 25 / 3) < 0.02);
      const isBridgePass = vElems.length === 1 && rElems.length === 5 && Math.abs(iMA - 60 / 7) < 0.02 &&
                           Object.values(nodeVoltages).some(v => Math.abs(v - 48 / 7) < 0.02) &&
                           Object.values(nodeVoltages).some(v => Math.abs(v - 36 / 7) < 0.02);

      let bannerClass = 'info';
      let bannerTitle = 'ℹ️ Solve complete';
      let bannerSub   = `I = ${iMA.toFixed(4)} mA`;

      if (isGateSeries) {
        bannerClass = 'pass';
        bannerTitle = '✅ Gate Check PASSED';
      } else if (isEdit4mA) {
        bannerClass = 'pass';
        bannerTitle = '✅ Edit Check PASSED';
      } else if (isSPPass) {
        bannerClass = 'pass';
        bannerTitle = '✅ Series-Parallel PASSED';
        bannerSub   = `I = ${iMA.toFixed(4)} mA · Pair = 4.0000 V`;
      } else if (is2SrcPass) {
        bannerClass = 'pass';
        bannerTitle = '✅ Two Sources PASSED';
        bannerSub   = `V_A = 8.3333 V`;
      } else if (isBridgePass) {
        bannerClass = 'pass';
        bannerTitle = '✅ Bridge PASSED';
        bannerSub   = `I = ${iMA.toFixed(4)} mA · 6.86 V / 5.14 V`;
      }

      gateBanner = `
        <div class="gate-banner ${bannerClass}">
          ${bannerTitle}
          <span style="font-weight:400; margin-left:6px;">${bannerSub}</span>
        </div>`;
    }

    // Node voltage rows
    const nodeRows = [
      `<tr><td class="r-node">GND</td><td class="r-val green">0.0000 V</td></tr>`,
      ...Object.entries(nodeVoltages).map(([k, v]) =>
        `<tr><td class="r-node">${k}</td><td class="r-val cyan">${v.toFixed(4)} V</td></tr>`)
    ].join('');

    // Branch current rows
    const branchRows = elems.map(e => {
      const i  = e.current * 1000;        // mA
      const p  = e.power   * 1000;        // mW
      const iStr = `${i >= 0 ? '' : '−'}${Math.abs(i).toFixed(4)} mA`;
      const pStr = `${p.toFixed(4)} mW`;
      return `<tr>
        <td class="r-node">${e.label || e.type}</td>
        <td class="r-val orange">${iStr}</td>
        <td class="r-val yellow">${pStr}</td>
      </tr>`;
    }).join('');

    this._setResultsHTML(`
      ${gateBanner}
      <div class="r-section">Node Voltages</div>
      <table class="r-table">
        <thead><tr><th>Node</th><th>Voltage</th></tr></thead>
        <tbody>${nodeRows}</tbody>
      </table>
      <div class="r-section" style="margin-top:14px">Branch Currents</div>
      <table class="r-table">
        <thead><tr><th>Element</th><th>Current</th><th>Power</th></tr></thead>
        <tbody>${branchRows}</tbody>
      </table>
    `);
  }

  _showError(msg) {
    this.renderer.results = null;
    this.renderer.draw();
    this._setResultsHTML(`<div class="r-error">⚠️ ${msg}</div>`);
  }

  _setResultsHTML(html) {
    document.getElementById('results-content').innerHTML = html;
  }
}

// Boot
window.addEventListener('DOMContentLoaded', () => { window.app = new App(); });
