/**
 * circuit.js — Circuit Graph Data Model
 * Stores placed components and converts to MNA netlist for the solver.
 * Uses Union-Find to merge nodes connected by wires.
 */

class CircuitGraph {
  constructor() {
    this.components = [];   // All placed components
    this._nextId = 1;
    this._labelCounters = { R: 0, V: 0, W: 0, G: 0 };
  }

  /**
   * Add a component to the circuit.
   * @param {string} type  - 'R' | 'V' | 'W' | 'G'
   * @param {{col,row}} r1 - First terminal (grid coords)
   * @param {{col,row}} r2 - Second terminal (null for Ground)
   * @param {number} value - Resistance (Ω) or Voltage (V)
   */
  addComponent(type, r1, r2 = null, value = null) {
    this._labelCounters[type] = (this._labelCounters[type] || 0) + 1;
    const n = this._labelCounters[type];
    const defaults = { R: 1000, V: 12, W: 0, G: 0 };
    const labels   = { R: `R${n}`, V: `V${n}`, W: '', G: 'GND' };

    const comp = {
      id:    this._nextId++,
      type,
      r1:    { ...r1 },
      r2:    r2 ? { ...r2 } : null,
      value: value !== null ? value : defaults[type],
      label: labels[type]
    };
    this.components.push(comp);
    return comp;
  }

  removeById(id) {
    this.components = this.components.filter(c => c.id !== id);
  }

  clear() {
    this.components = [];
    this._nextId = 1;
    this._labelCounters = { R: 0, V: 0, W: 0, G: 0 };
  }

  /**
   * Find a component nearest to pixel (px, py) on the canvas.
   * Returns the component or null if none within threshold.
   */
  findNearPoint(px, py, cellSize, ox, oy, threshold = 16) {
    for (let i = this.components.length - 1; i >= 0; i--) {
      const c = this.components[i];
      const x1 = ox + c.r1.col * cellSize;
      const y1 = oy + c.r1.row * cellSize;
      const x2 = c.r2 ? ox + c.r2.col * cellSize : x1;
      const y2 = c.r2 ? oy + c.r2.row * cellSize : y1;
      if (this._distSeg(px, py, x1, y1, x2, y2) < threshold) return c;
    }
    return null;
  }

  _distSeg(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return Math.hypot(px - x1, py - y1);
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  /**
   * Convert circuit graph to MNA netlist.
   * Uses Union-Find to merge wire-connected grid nodes.
   * Returns { nodeCount, elements, nodeGridMap, error }
   */
  toNetlist() {
    if (this.components.length === 0)
      return { error: 'Circuit is empty. Place components on the grid.' };

    // --- 1. Collect all grid node keys ---
    const allKeys = new Set();
    for (const c of this.components) {
      allKeys.add(`${c.r1.col},${c.r1.row}`);
      if (c.r2) allKeys.add(`${c.r2.col},${c.r2.row}`);
    }

    // --- 2. Union-Find ---
    const parent = {};
    for (const k of allKeys) parent[k] = k;

    const find = k => {
      if (parent[k] !== k) parent[k] = find(parent[k]);
      return parent[k];
    };
    const union = (a, b) => { parent[find(a)] = find(b); };

    // Merge endpoints of wires
    for (const c of this.components) {
      if (c.type === 'W' && c.r2)
        union(`${c.r1.col},${c.r1.row}`, `${c.r2.col},${c.r2.row}`);
    }

    // --- 3. Find ground reference ---
    const gndComp = this.components.find(c => c.type === 'G');
    if (!gndComp)
      return { error: 'No ground symbol found. Add a GND to complete the circuit.' };

    const groundRoot = find(`${gndComp.r1.col},${gndComp.r1.row}`);

    // --- 4. Assign solver node indices ---
    const roots = new Set([...allKeys].map(find));
    const nodeIndex = new Map();   // root key → solver index (0 = ground)
    nodeIndex.set(groundRoot, 0);
    let idx = 1;
    for (const root of roots) {
      if (root !== groundRoot) nodeIndex.set(root, idx++);
    }

    const nodeCount = roots.size - 1; // excluding ground
    if (nodeCount === 0)
      return { error: 'All nodes are connected to ground. Add more components.' };

    // --- 5. Build nodeGridMap: solver index → best representative {col,row} ---
    // Pick the left-most, then top-most key for each solver node.
    const nodeGridMap = new Map();
    for (const k of allKeys) {
      const root = find(k);
      const ni = nodeIndex.get(root);
      const [col, row] = k.split(',').map(Number);
      if (!nodeGridMap.has(ni)) {
        nodeGridMap.set(ni, { col, row });
      } else {
        const ex = nodeGridMap.get(ni);
        if (col < ex.col || (col === ex.col && row < ex.row))
          nodeGridMap.set(ni, { col, row });
      }
    }

    // --- 6. Build element list ---
    const elements = [];
    for (const c of this.components) {
      if (c.type === 'W' || c.type === 'G') continue;
      if (!c.r2) continue;

      const r1Root = find(`${c.r1.col},${c.r1.row}`);
      const r2Root = find(`${c.r2.col},${c.r2.row}`);
      const from = nodeIndex.get(r1Root) ?? 0;
      const to   = nodeIndex.get(r2Root) ?? 0;

      elements.push({ type: c.type, from, to, value: c.value, label: c.label, compId: c.id });
    }

    // Must have at least one voltage source
    if (!elements.some(e => e.type === 'V' || e.type === 'I'))
      return { error: 'No voltage source found. Add a V source to power the circuit.' };

    return { nodeCount, elements, nodeGridMap, error: null };
  }
}
