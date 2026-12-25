/**
 * solver.js — MNA (Modified Nodal Analysis) Engine
 * Solves DC circuits: resistors, voltage sources, current sources.
 *
 * Code structure:
 *   CircuitSolver.solveMNA(nodeCount, elements)
 *     1. Build G matrix (conductances from resistors)
 *     2. Stamp voltage sources into extended [G B; C D] matrix
 *     3. Gaussian elimination → node voltages + branch currents
 *     4. Back-calculate element voltages, currents, power
 */

class CircuitSolver {

  /**
   * Solve a circuit using Modified Nodal Analysis.
   *
   * @param {number} nodeCount  - Number of non-ground nodes (ground = node 0)
   * @param {Array}  elements   - [{type:'R'|'V'|'I', from, to, value, label}, ...]
   *   from / to are solver node indices: 0 = ground, 1..n = circuit nodes
   * @returns {object} - { nodeVoltages, elements (with current/power), success }
   */
  solveMNA(nodeCount, elements) {
    const n = nodeCount;
    const vSources = elements.filter(e => e.type === 'V');
    const m = vSources.length;      // number of voltage source unknowns
    const size = n + m;             // total unknowns: node voltages + source currents

    if (size === 0) throw new Error('Circuit has no unknowns to solve.');

    // --- Build MNA matrix A and RHS vector b ---
    const A = Array.from({ length: size }, () => new Array(size).fill(0));
    const b = new Array(size).fill(0);

    // Stamp resistors and open switches into the G sub-matrix
    elements.filter(e => e.type === 'R' || e.type === 'SW').forEach(e => {
      if (!Number.isFinite(e.value) || e.value <= 0) {
        throw new Error(`${e.label || 'Component'}: resistance must be > 0 Ω.`);
      }
      const g = 1 / e.value;
      const p = e.from - 1;   // 0-indexed non-ground index (-1 = ground, skip)
      const q = e.to - 1;
      if (p >= 0) A[p][p] += g;
      if (q >= 0) A[q][q] += g;
      if (p >= 0 && q >= 0) { A[p][q] -= g; A[q][p] -= g; }
    });

    // Stamp current sources into b
    elements.filter(e => e.type === 'I').forEach(e => {
      if (!Number.isFinite(e.value)) {
        throw new Error(`${e.label || 'Current source'}: invalid current value.`);
      }
      const p = e.from - 1, q = e.to - 1;
      if (p >= 0) b[p] -= e.value;
      if (q >= 0) b[q] += e.value;
    });

    // Stamp voltage sources into B, C sub-matrices
    const vPairs = new Set();
    vSources.forEach((e, k) => {
      if (!Number.isFinite(e.value)) {
        throw new Error(`${e.label || 'Voltage source'}: invalid voltage value.`);
      }
      if (e.from === e.to) {
        throw new Error(`Short circuit: ${e.label || 'Voltage source'} (+) and (−) terminals are shorted.`);
      }
      const pairKey = e.from < e.to ? `${e.from}-${e.to}` : `${e.to}-${e.from}`;
      if (vPairs.has(pairKey)) {
        throw new Error(`Short circuit / conflict: multiple voltage sources connected across the same nodes.`);
      }
      vPairs.add(pairKey);

      const p   = e.from - 1;
      const q   = e.to - 1;
      const row = n + k;      // extra row/column for this source
      if (p >= 0) { A[row][p] = 1;  A[p][row] = 1;  }
      if (q >= 0) { A[row][q] = -1; A[q][row] = -1; }
      b[row] = e.value;
    });

    // --- Gaussian elimination with partial pivoting ---
    const x = this._gaussElim(A, b);
    if (!x) throw new Error('Circuit cannot be solved — check for floating nodes or short circuits.');

    // --- Extract node voltages ---
    const nodeVoltages = {};
    for (let i = 0; i < n; i++) nodeVoltages[`V${i + 1}`] = x[i];

    // --- Compute per-element results ---
    // Track voltage-source index for current look-up
    let vIdx = 0;
    const elementResults = elements.map(e => {
      const vp = e.from === 0 ? 0 : x[e.from - 1];
      const vq = e.to   === 0 ? 0 : x[e.to   - 1];
      const vDrop = vp - vq;

      let current = 0;
      if      (e.type === 'R') { current = vDrop / e.value; }
      else if (e.type === 'SW') { current = 0; }
      else if (e.type === 'I') { current = e.value; }
      else if (e.type === 'V') {
        // MNA x[n+k] = branch current (into + terminal of source, conventional sign)
        // Flip sign: positive = current flowing out of + terminal into circuit
        current = -x[n + vIdx];
        vIdx++;
      }

      if (!Number.isFinite(vDrop) || !Number.isFinite(current)) {
        throw new Error('Circuit produced invalid numerical values — check connections and component values.');
      }

      // Snap tiny open-switch leakage (< 5e-8 A) to exact 0 so display is crisp "0.0000 mA"
      if (Math.abs(current) < 5e-8) current = 0;

      const power = e.type === 'SW' ? 0 : Math.abs(vDrop * current);

      return {
        ...e,
        voltageDrop: vDrop,
        current,
        currentMA:   current * 1000,
        power:       power < 1e-9 ? 0 : power
      };
    });

    return { nodeVoltages, elements: elementResults, success: true };
  }

  /** Gaussian elimination with partial pivoting. Returns solution vector or null. */
  _gaussElim(A, b) {
    const n = b.length;
    // Augmented matrix [A | b]
    const M = A.map((row, i) => [...row, b[i]]);

    for (let col = 0; col < n; col++) {
      // Find pivot row
      let maxRow = col;
      for (let r = col + 1; r < n; r++) {
        if (Math.abs(M[r][col]) > Math.abs(M[maxRow][col])) maxRow = r;
      }
      [M[col], M[maxRow]] = [M[maxRow], M[col]];

      if (Math.abs(M[col][col]) < 1e-12) return null; // singular

      // Eliminate below
      for (let r = col + 1; r < n; r++) {
        const f = M[r][col] / M[col][col];
        for (let j = col; j <= n; j++) M[r][j] -= f * M[col][j];
      }
    }

    // Back substitution
    const x = new Array(n).fill(0);
    for (let i = n - 1; i >= 0; i--) {
      x[i] = M[i][n];
      for (let j = i + 1; j < n; j++) x[i] -= M[i][j] * x[j];
      x[i] /= M[i][i];
      if (!Number.isFinite(x[i])) return null;
    }
    return x;
  }
}

window.CircuitSolver = CircuitSolver;
