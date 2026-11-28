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

    this._bindEvents();
    this.loadDefault();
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
    this.canvas.addEventListener('mouseleave', ()  => { this.renderer.hoverNode = null; this.renderer.draw(); });

    // Keyboard shortcuts
    document.addEventListener('keydown', e => {
      if (document.activeElement.tagName === 'INPUT') return;
      if (e.key === 'Delete' || e.key === 'Backspace') this.deleteSelected();
      if (e.key === 'Escape') this._cancelPlacement();
      if (e.key === 's') this.setTool('select');
      if (e.key === 'w') this.setTool('wire');
      if (e.key === 'r') this.setTool('resistor');
      if (e.key === 'v') this.setTool('vsource');
      if (e.key === 'g') this.setTool('ground');
    });
  }

  // ── Tool Management ──────────────────────────────────────
  setTool(tool) {
    this._cancelPlacement();
    this.tool = tool;

    document.querySelectorAll('[data-tool]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tool === tool);
    });

    const cursors = { select:'default', wire:'crosshair', resistor:'crosshair', vsource:'crosshair', ground:'cell' };
    this.canvas.style.cursor = cursors[tool] || 'crosshair';

    const hints = {
      select:   'Click a component to select it and edit its value. Press Del to remove.',
      wire:     'Click node → click another node to draw a wire. (W)',
      resistor: 'Click node → click another node to place a resistor. (R)',
      vsource:  'Click (+) node → click (−) node to place voltage source. (V)',
      ground:   'Click any node to place a GND reference. (G)'
    };
    document.getElementById('hint-text').textContent = hints[tool] || '';

    if (tool !== 'select') {
      this.selectedComp = null;
      this.renderer.selectedId = null;
      document.getElementById('prop-panel').style.display = 'none';
    }
    this.renderer.draw();
  }

  _cancelPlacement() {
    this.firstNode = null;
    this.renderer.firstNode = null;
    this.renderer.draw();
  }

  // ── Canvas Interaction ───────────────────────────────────
  _canvasPos(e) {
    const rect = this.canvas.getBoundingClientRect();
    return { px: e.clientX - rect.left, py: e.clientY - rect.top };
  }

  _onMove(e) {
    const { px, py } = this._canvasPos(e);
    this.renderer.hoverNode = this.renderer.pixelToNode(px, py);
    this.renderer.draw();
  }

  _onClick(e) {
    const { px, py } = this._canvasPos(e);
    const node = this.renderer.pixelToNode(px, py);

    // --- Select tool ---
    if (this.tool === 'select') {
      const comp = this.graph.findNearPoint(px, py, this.renderer.CELL, this.renderer.OX, this.renderer.OY);
      this._selectComp(comp);
      return;
    }

    if (!node) return;

    // --- Ground: single-node placement ---
    if (this.tool === 'ground') {
      this.graph.addComponent('G', node);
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

      this.graph.addComponent(type, this.firstNode, node, vals[type]);
      this._cancelPlacement();
    }
  }

  // ── Component Selection & Properties ────────────────────
  _selectComp(comp) {
    this.selectedComp = comp;
    this.renderer.selectedId = comp?.id ?? null;
    this.renderer.draw();

    const panel = document.getElementById('prop-panel');
    if (!comp) { panel.style.display = 'none'; return; }

    panel.style.display = 'block';
    document.getElementById('prop-name').textContent  = comp.label || comp.type;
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
    const c = this.graph.components.find(c => c.id === this.selectedComp.id);
    if (c) { c.value = num; this.selectedComp.value = num; }
    this.renderer.draw();
  }

  deleteSelected() {
    if (!this.selectedComp) return;
    this.graph.removeById(this.selectedComp.id);
    this.selectedComp = null;
    this.renderer.selectedId  = null;
    this.renderer.results     = null;
    document.getElementById('prop-panel').style.display = 'none';
    this.renderer.draw();
  }

  clearAll() {
    if (!confirm('Clear all components from the canvas?')) return;
    this.graph.clear();
    this.selectedComp     = null;
    this.renderer.selectedId = null;
    this.renderer.results    = null;
    document.getElementById('prop-panel').style.display = 'none';
    this._setResultsHTML(`<div class="r-empty"><div class="r-empty-icon">🧹</div><p>Canvas cleared.</p></div>`);
    this.renderer.draw();
  }

  // ── Default Circuit ──────────────────────────────────────
  /**
   * Pre-loads a 12V + 2×1kΩ series circuit.
   * Expected: I = 12V / 2000Ω = 6mA  ← gate check!
   *
   * Grid layout:
   *  (1,1)──wire──(3,1)──R1──(5,1)──wire──(7,1)──R2──(9,1)
   *    |                                                   |
   *   V1(12V)                                           wire
   *    |                                                   |
   *  (1,5)────────────── wire ─────────────────────────(9,5)
   *   GND
   */
  loadDefault() {
    this.graph.clear();
    this.renderer.results    = null;
    this.selectedComp        = null;
    this.renderer.selectedId = null;
    document.getElementById('prop-panel').style.display = 'none';

    // r1 = + terminal, r2 = − terminal for voltage source
    this.graph.addComponent('V', { col:1, row:1 }, { col:1, row:5 }, 12);   // V1: +top −bottom
    this.graph.addComponent('W', { col:1, row:1 }, { col:3, row:1 });        // top-left wire
    this.graph.addComponent('R', { col:3, row:1 }, { col:5, row:1 }, 1000); // R1 = 1kΩ
    this.graph.addComponent('W', { col:5, row:1 }, { col:7, row:1 });        // mid wire
    this.graph.addComponent('R', { col:7, row:1 }, { col:9, row:1 }, 1000); // R2 = 1kΩ
    this.graph.addComponent('W', { col:9, row:1 }, { col:9, row:5 });        // right wire down
    this.graph.addComponent('W', { col:1, row:5 }, { col:9, row:5 });        // bottom ground rail
    this.graph.addComponent('G', { col:1, row:5 });                          // GND symbol

    this._setResultsHTML(`
      <div class="r-empty">
        <div class="r-empty-icon">⚡</div>
        <p>Default series circuit loaded.<br>
           <strong>12 V + 2 × 1 kΩ → 6 mA</strong><br><br>
           Click <strong>▶ Run Analysis</strong> to verify!</p>
      </div>`);

    this.renderer.draw();
  }

  // ── Solve ────────────────────────────────────────────────
  solve() {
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
    const vElem = elems.find(e => e.type === 'V');
    const iA    = vElem ? Math.abs(vElem.current) : null;
    const iMA   = iA !== null ? iA * 1000 : null;

    // Gate check: 12V / 2000Ω = 6mA
    let gateBanner = '';
    if (iMA !== null) {
      const pass = Math.abs(iMA - 6) < 0.01;
      gateBanner = `
        <div class="gate-banner ${pass ? 'pass' : 'info'}">
          ${pass ? '✅ Gate Check PASSED' : 'ℹ️ Solve complete'}
          <span style="font-weight:400; margin-left:6px;">I = ${iMA.toFixed(4)} mA</span>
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
    this._setResultsHTML(`<div class="r-error">⚠️ ${msg}</div>`);
  }

  _setResultsHTML(html) {
    document.getElementById('results-content').innerHTML = html;
  }
}

// Boot
window.addEventListener('DOMContentLoaded', () => { window.app = new App(); });
