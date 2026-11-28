/**
 * solver.js — Nodal Analysis Engine
 * Solves DC circuits using KCL (Kirchhoff's Current Law)
 * Supports: resistors, voltage sources, current sources
 */

class CircuitSolver {
  constructor() {
    this.nodes = [];
    this.elements = [];
    this.results = {};
  }

  /**
   * Solve a simple series circuit
   * Components connected end-to-end with one loop
   * @param {number} voltage - Source voltage in Volts
   * @param {number[]} resistors - Array of resistance values in Ohms
   * @returns {object} - Solved values: current, voltages, power
   */
  solveSeries(voltage, resistors) {
    if (!resistors || resistors.length === 0) {
      throw new Error("No resistors provided.");
    }
    for (let r of resistors) {
      if (r <= 0) throw new Error("Resistance must be positive (> 0 Ω).");
    }
    if (voltage === 0) throw new Error("Voltage source cannot be 0 V.");

    const totalResistance = resistors.reduce((sum, r) => sum + r, 0);
    const current = voltage / totalResistance; // Ohm's Law: I = V / R

    const voltageDrops = resistors.map(r => ({
      resistance: r,
      voltageDrop: current * r,       // V = I * R
      power: current * current * r    // P = I² * R
    }));

    const totalPower = current * voltage; // P = V * I

    return {
      type: "series",
      sourceVoltage: voltage,
      totalResistance,
      current,          // Amperes
      currentMA: current * 1000, // milliAmperes
      voltageDrops,
      totalPower,
      success: true
    };
  }

  /**
   * Solve a simple parallel circuit
   * All components share the same two nodes
   * @param {number} voltage - Source voltage in Volts
   * @param {number[]} resistors - Array of resistance values in Ohms
   * @returns {object} - Solved values
   */
  solveParallel(voltage, resistors) {
    if (!resistors || resistors.length === 0) {
      throw new Error("No resistors provided.");
    }
    for (let r of resistors) {
      if (r <= 0) throw new Error("Resistance must be positive (> 0 Ω).");
    }

    // 1/Req = 1/R1 + 1/R2 + ...
    const totalConductance = resistors.reduce((sum, r) => sum + 1 / r, 0);
    const totalResistance = 1 / totalConductance;
    const totalCurrent = voltage / totalResistance;

    const branches = resistors.map(r => ({
      resistance: r,
      current: voltage / r,
      currentMA: (voltage / r) * 1000,
      power: (voltage * voltage) / r
    }));

    return {
      type: "parallel",
      sourceVoltage: voltage,
      totalResistance,
      totalCurrent,
      totalCurrentMA: totalCurrent * 1000,
      branches,
      totalPower: voltage * totalCurrent,
      success: true
    };
  }

  /**
   * Solve a mixed (series-parallel) circuit using nodal analysis
   * Circuit description format:
   *   nodes: number of nodes (excluding ground = node 0)
   *   elements: array of { type, from, to, value }
   *     type: 'R' | 'V' | 'I'
   *     from, to: node numbers (0 = ground)
   *     value: resistance (Ω), voltage (V), or current (A)
   */
  solveMNA(nodeCount, elements) {
    const n = nodeCount; // number of non-ground nodes
    const vSources = elements.filter(e => e.type === 'V');
    const m = vSources.length;
    const size = n + m;

    // Build MNA matrices: G*x = I (conductance matrix)
    // Extended for voltage sources: [G B; C D] * [v; i] = [I; V]
    const A = Array.from({ length: size }, () => new Array(size).fill(0));
    const b = new Array(size).fill(0);

    // Stamp resistors into G matrix
    elements.filter(e => e.type === 'R').forEach(e => {
      const g = 1 / e.value;
      const p = e.from - 1; // convert to 0-indexed (-1 since node 0 is ground)
      const q = e.to - 1;
      if (p >= 0) A[p][p] += g;
      if (q >= 0) A[q][q] += g;
      if (p >= 0 && q >= 0) {
        A[p][q] -= g;
        A[q][p] -= g;
      }
    });

    // Stamp current sources into b vector
    elements.filter(e => e.type === 'I').forEach(e => {
      const p = e.from - 1;
      const q = e.to - 1;
      if (p >= 0) b[p] -= e.value; // current leaving node p
      if (q >= 0) b[q] += e.value; // current entering node q
    });

    // Stamp voltage sources
    vSources.forEach((e, k) => {
      const p = e.from - 1;
      const q = e.to - 1;
      const row = n + k;
      if (p >= 0) { A[row][p] = 1; A[p][row] = 1; }
      if (q >= 0) { A[row][q] = -1; A[q][row] = -1; }
      b[row] = e.value;
    });

    // Solve using Gaussian elimination
    const x = this._gaussianElim(A, b);
    if (!x) throw new Error("Circuit cannot be solved (singular matrix). Check for floating nodes or short circuits.");

    const nodeVoltages = {};
    for (let i = 0; i < n; i++) {
      nodeVoltages[`V${i + 1}`] = x[i];
    }

    const sourceCurrents = {};
    vSources.forEach((e, k) => {
      sourceCurrents[`I_V${k + 1}`] = x[n + k];
    });

    // Calculate element currents and powers
    const elementResults = elements.map(e => {
      const vp = e.from === 0 ? 0 : x[e.from - 1];
      const vq = e.to === 0 ? 0 : x[e.to - 1];
      const vDrop = vp - vq;

      let current = 0;
      if (e.type === 'R') current = vDrop / e.value;
      else if (e.type === 'I') current = e.value;

      return {
        ...e,
        voltageDrop: vDrop,
        current,
        currentMA: current * 1000,
        power: vDrop * current
      };
    });

    return {
      type: "mna",
      nodeVoltages,
      sourceCurrents,
      elements: elementResults,
      success: true
    };
  }

  /** Gaussian elimination with partial pivoting */
  _gaussianElim(A, b) {
    const n = b.length;
    const M = A.map((row, i) => [...row, b[i]]);

    for (let col = 0; col < n; col++) {
      // Find pivot
      let maxRow = col;
      for (let row = col + 1; row < n; row++) {
        if (Math.abs(M[row][col]) > Math.abs(M[maxRow][col])) maxRow = row;
      }
      [M[col], M[maxRow]] = [M[maxRow], M[col]];

      if (Math.abs(M[col][col]) < 1e-12) return null; // singular

      for (let row = col + 1; row < n; row++) {
        const factor = M[row][col] / M[col][col];
        for (let j = col; j <= n; j++) {
          M[row][j] -= factor * M[col][j];
        }
      }
    }

    // Back substitution
    const x = new Array(n).fill(0);
    for (let i = n - 1; i >= 0; i--) {
      x[i] = M[i][n];
      for (let j = i + 1; j < n; j++) {
        x[i] -= M[i][j] * x[j];
      }
      x[i] /= M[i][i];
    }
    return x;
  }
}

// Export for use in other scripts
window.CircuitSolver = CircuitSolver;
