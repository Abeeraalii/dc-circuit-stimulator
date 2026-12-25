/**
 * circuit.js — Circuit Graph Data Model
 * Stores placed components and converts to MNA netlist for the solver.
 * Uses Union-Find to merge nodes connected by wires.
 */

class CircuitGraph {
  constructor() {
    this.components = [];   // All placed components
    this._nextId = 1;
    this._labelCounters = { R: 0, V: 0, W: 0, G: 0, SW: 0 };
  }

  /**
   * Add a component to the circuit.
   * @param {string} type   - 'R' | 'V' | 'W' | 'G' | 'SW'
   * @param {{col,row}} r1  - First terminal (grid coords)
   * @param {{col,row}} r2  - Second terminal (null for Ground)
   * @param {number} value  - Resistance (Ω) or Voltage (V)
   * @param {object} extra  - Optional flags (e.g. { closed: true } for SW)
   */
  addComponent(type, r1, r2 = null, value = null, extra = {}) {
    this._labelCounters[type] = (this._labelCounters[type] || 0) + 1;
    const n = this._labelCounters[type];
    const defaults = { R: 1000, V: 12, W: 0, G: 0, SW: 0 };
    const labels   = { R: `R${n}`, V: `V${n}`, W: '', G: 'GND', SW: `SW${n}` };

    const comp = {
      id:       this._nextId++,
      type,
      r1:       { ...r1 },
      r2:       r2 ? { ...r2 } : null,
      value:    value !== null ? value : defaults[type],
      label:    labels[type],
      rotation: 0
    };
    if (type === 'SW') {
      comp.closed = extra.closed !== undefined ? Boolean(extra.closed) : true;
    }
    this.components.push(comp);
    return comp;
  }

  toggleSwitch(id) {
    const comp = this.components.find(c => c.id === id && c.type === 'SW');
    if (!comp) return null;
    comp.closed = !comp.closed;
    return comp;
  }

  removeById(id) {
    this.components = this.components.filter(c => c.id !== id);
  }

  clear() {
    this.components = [];
    this._nextId = 1;
    this._labelCounters = { R: 0, V: 0, W: 0, G: 0, SW: 0 };
  }

  /** Deep-copy current circuit state for undo/redo history. */
  cloneState() {
    return {
      components: this.components.map(c => ({
        ...c,
        r1: { ...c.r1 },
        r2: c.r2 ? { ...c.r2 } : null
      })),
      nextId: this._nextId,
      labelCounters: { ...this._labelCounters }
    };
  }

  /** Restore a previously cloned circuit state. */
  restoreState(snapshot) {
    this.components = snapshot.components.map(c => ({
      ...c,
      r1: { ...c.r1 },
      r2: c.r2 ? { ...c.r2 } : null
    }));
    this._nextId = snapshot.nextId;
    this._labelCounters = { ...snapshot.labelCounters };
  }

  /**
   * Rotate a component 90° clockwise on the grid.
   * Ground rotates in place via `rotation`; 2-terminal parts rotate around
   * their integer midpoint (if centered) or around `r1`, clamped to grid bounds.
   * Returns { ok: boolean, error?: string }.
   */
  rotateComponent(id, cols, rows) {
    const comp = this.components.find(c => c.id === id);
    if (!comp) return { ok: false, error: 'Component not found.' };

    if (comp.type === 'G' || !comp.r2) {
      comp.rotation = ((comp.rotation || 0) + 90) % 360;
      return { ok: true };
    }

    const dx = comp.r2.col - comp.r1.col;
    const dy = comp.r2.row - comp.r1.row;
    const ndx = -dy;
    const ndy = dx;

    if (Math.abs(ndx) >= cols || Math.abs(ndy) >= rows) {
      return { ok: false, error: 'Component is too long to rotate inside the grid.' };
    }

    let nr1, nr2;
    const hasIntCenter = (comp.r1.col + comp.r2.col) % 2 === 0 && (comp.r1.row + comp.r2.row) % 2 === 0;
    if (hasIntCenter) {
      const cx = (comp.r1.col + comp.r2.col) / 2;
      const cy = (comp.r1.row + comp.r2.row) / 2;
      nr1 = { col: cx - Math.round(ndx / 2), row: cy - Math.round(ndy / 2) };
      nr2 = { col: cx + Math.round(ndx / 2), row: cy + Math.round(ndy / 2) };
    } else {
      nr1 = { ...comp.r1 };
      nr2 = { col: comp.r1.col + ndx, row: comp.r1.row + ndy };
    }

    // Shift minimally to keep both terminals within [0..cols-1, 0..rows-1]
    const minCol = Math.min(nr1.col, nr2.col);
    const maxCol = Math.max(nr1.col, nr2.col);
    const minRow = Math.min(nr1.row, nr2.row);
    const maxRow = Math.max(nr1.row, nr2.row);

    let shiftX = 0, shiftY = 0;
    if (minCol < 0) shiftX = -minCol;
    else if (maxCol >= cols) shiftX = (cols - 1) - maxCol;
    if (minRow < 0) shiftY = -minRow;
    else if (maxRow >= rows) shiftY = (rows - 1) - maxRow;

    comp.r1 = { col: nr1.col + shiftX, row: nr1.row + shiftY };
    comp.r2 = { col: nr2.col + shiftX, row: nr2.row + shiftY };
    return { ok: true };
  }

  /**
   * Find a component nearest to pixel (px, py) on the canvas.
   * Returns the closest component within threshold, or null.
   */
  findNearPoint(px, py, cellSize, ox, oy, threshold = 18) {
    let best = null;
    let bestDist = threshold;

    for (let i = this.components.length - 1; i >= 0; i--) {
      const c = this.components[i];
      const x1 = ox + c.r1.col * cellSize;
      const y1 = oy + c.r1.row * cellSize;
      let x2 = c.r2 ? ox + c.r2.col * cellSize : x1;
      let y2 = c.r2 ? oy + c.r2.row * cellSize : y1;

      if (c.type === 'G') {
        const rad = ((c.rotation || 0) * Math.PI) / 180;
        x2 = x1 - Math.sin(rad) * 20;
        y2 = y1 + Math.cos(rad) * 20;
      }

      const d = this._distSeg(px, py, x1, y1, x2, y2);
      if (d < bestDist) {
        bestDist = d;
        best = c;
      }
    }
    return best;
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

    // Merge endpoints of wires and CLOSED switches
    for (const c of this.components) {
      if ((c.type === 'W' || (c.type === 'SW' && c.closed !== false)) && c.r2)
        union(`${c.r1.col},${c.r1.row}`, `${c.r2.col},${c.r2.row}`);
    }

    // --- 3. Find and merge ground references ---
    const gndComps = this.components.filter(c => c.type === 'G');
    if (gndComps.length === 0)
      return { error: 'No ground symbol found. Add a GND to complete the circuit.' };

    const firstGndKey = `${gndComps[0].r1.col},${gndComps[0].r1.row}`;
    for (let i = 1; i < gndComps.length; i++) {
      union(firstGndKey, `${gndComps[i].r1.col},${gndComps[i].r1.row}`);
    }
    const groundRoot = find(firstGndKey);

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
    const closedSwitchComps = [];
    for (const c of this.components) {
      if (c.type === 'W' || c.type === 'G') continue;
      if (!c.r2) continue;

      if (c.type === 'SW' && c.closed !== false) {
        closedSwitchComps.push(c);
        continue;
      }

      const r1Root = find(`${c.r1.col},${c.r1.row}`);
      const r2Root = find(`${c.r2.col},${c.r2.row}`);
      const from = nodeIndex.get(r1Root) ?? 0;
      const to   = nodeIndex.get(r2Root) ?? 0;

      if (c.type === 'V' && from === to) {
        return { error: `Short circuit: ${c.label} (+) and (−) terminals are connected to the same node.` };
      }

      if (c.type === 'SW') {
        // Open switch: model as 1 GΩ open branch so circuit stays solvable with 0.0000 mA
        elements.push({ type: 'SW', closed: false, from, to, value: 1e9, label: c.label, compId: c.id });
      } else {
        elements.push({ type: c.type, from, to, value: c.value, label: c.label, compId: c.id });
      }
    }

    // Must have at least one voltage or current source
    if (!elements.some(e => e.type === 'V' || e.type === 'I'))
      return { error: 'No voltage source found. Add a V source to power the circuit.' };

    // Detect dangling / unconnected component terminals (non-ground nodes with degree < 2)
    // and completely isolated wires (degree === 0)
    const nodeDegree = new Map();
    for (const el of elements) {
      nodeDegree.set(el.from, (nodeDegree.get(el.from) || 0) + 1);
      nodeDegree.set(el.to,   (nodeDegree.get(el.to)   || 0) + 1);
    }
    for (let ni = 1; ni <= nodeCount; ni++) {
      const deg = nodeDegree.get(ni) || 0;
      if (deg === 0) {
        const pos = nodeGridMap.get(ni);
        const loc = pos ? ` near (${pos.col}, ${pos.row})` : '';
        return { error: `Unconnected wire${loc}: connect it to a component or delete it.` };
      }
      if (deg < 2) {
        const pos = nodeGridMap.get(ni);
        const loc = pos ? ` near (${pos.col}, ${pos.row})` : '';
        return { error: `Unconnected terminal${loc}: connect both ends of every component to complete the circuit.` };
      }
    }

    return { nodeCount, elements, nodeGridMap, closedSwitchComps, error: null };
  }

  /**
   * Compute signed current (A) flowing from r1 -> r2 for every component
   * (including wires and closed switches) using KCL tree traversal inside
   * each wire/closed-switch connected component.
   * Returns Map<compId, number>.
   */
  computeBranchCurrents(elementResults) {
    const currentById = new Map();
    const inject = new Map(); // "col,row" → net current injected INTO this grid point

    const addInject = (pt, val) => {
      const k = `${pt.col},${pt.row}`;
      inject.set(k, (inject.get(k) || 0) + val);
    };

    const compById = new Map(this.components.map(c => [c.id, c]));

    for (const el of elementResults) {
      const c = compById.get(el.compId);
      if (!c || !c.r2) continue;
      if (el.type === 'SW' && el.closed === false) {
        currentById.set(c.id, 0);
        continue;
      }
      currentById.set(c.id, el.current);
      if (el.type === 'V') {
        // Positive V current leaves r1 (+) and enters r2 (−)
        addInject(c.r1,  el.current);
        addInject(c.r2, -el.current);
      } else {
        // Positive R / I current leaves r1 and enters r2
        addInject(c.r1, -el.current);
        addInject(c.r2,  el.current);
      }
    }

    // Build adjacency graph of ideal conductors (wires + closed switches)
    const adj = new Map();
    const addEdge = (a, b, compId, dir) => {
      if (!adj.has(a)) adj.set(a, []);
      adj.get(a).push({ to: b, compId, dir });
    };

    for (const c of this.components) {
      if ((c.type === 'W' || (c.type === 'SW' && c.closed !== false)) && c.r2) {
        const k1 = `${c.r1.col},${c.r1.row}`;
        const k2 = `${c.r2.col},${c.r2.row}`;
        currentById.set(c.id, 0);
        addEdge(k1, k2, c.id,  1); // k1 -> k2 matches r1 -> r2
        addEdge(k2, k1, c.id, -1); // k2 -> k1 is opposite
      }
    }

    // Traverse each connected supernode via iterative DFS spanning tree
    const visited = new Set();
    for (const start of adj.keys()) {
      if (visited.has(start)) continue;

      const order = [];
      const parentEdge = new Map(); // node → { parent, compId, dirToParent }
      const stack = [start];
      visited.add(start);

      while (stack.length > 0) {
        const u = stack.pop();
        order.push(u);
        for (const e of (adj.get(u) || [])) {
          if (!visited.has(e.to)) {
            visited.add(e.to);
            // Edge e goes u -> e.to with direction e.dir, so child (e.to) -> parent (u) is -e.dir
            parentEdge.set(e.to, { parent: u, compId: e.compId, dirToParent: -e.dir });
            stack.push(e.to);
          }
        }
      }

      // Accumulate subtree injections bottom-up (reverse DFS order)
      const net = new Map();
      for (const u of order) net.set(u, inject.get(u) || 0);

      for (let i = order.length - 1; i >= 0; i--) {
        const node = order[i];
        const pe = parentEdge.get(node);
        if (!pe) continue;
        const flowToParent = net.get(node) || 0;
        // If dirToParent === 1, r1->r2 equals child->parent
        currentById.set(pe.compId, pe.dirToParent * flowToParent);
        net.set(pe.parent, (net.get(pe.parent) || 0) + flowToParent);
      }
    }

    return currentById;
  }
}
