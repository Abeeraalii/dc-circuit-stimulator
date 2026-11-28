/**
 * ui.js — User Interface Logic
 * Handles tab switching, dynamic form building, and results rendering
 */

const solver = new CircuitSolver();
let currentTab = 'series';
let resistorCount = 1;
let parResistorCount = 2;
let elementCount = 0;

// ── Default MNA elements on load ──────────────────────────
window.addEventListener('DOMContentLoaded', () => {
  // Pre-populate MNA with a simple 2-node example
  addElement('V', 1, 0, 9);   // 9V source from node1 to ground
  addElement('R', 1, 2, 1000); // 1kΩ from node1 to node2
  addElement('R', 2, 0, 2000); // 2kΩ from node2 to ground
});

// ── Tab Switching ──────────────────────────────────────────
function switchTab(tab) {
  currentTab = tab;
  ['series','parallel','mixed'].forEach(t => {
    document.getElementById(`panel-${t}`).style.display = t === tab ? 'block' : 'none';
    document.getElementById(`tab-${t}`).classList.toggle('active', t === tab);
  });
  document.getElementById('results-area').innerHTML = `
    <div class="result-empty">
      <div class="icon">🔌</div>
      <p>Click <strong>Solve Circuit</strong> to run simulation</p>
    </div>`;
}

// ── Resistor Management ────────────────────────────────────
function addResistor() {
  resistorCount++;
  const list = document.getElementById('resistor-list');
  const row = document.createElement('div');
  row.className = 'resistor-row';
  row.id = `r-row-${resistorCount}`;
  row.innerHTML = `
    <span class="resistor-label">R${resistorCount}</span>
    <input type="number" class="resistor-input" value="1000" step="1" min="0.001"
           aria-label="R${resistorCount} value in ohms" />
    <span class="resistor-label" style="color:var(--muted);font-size:0.7rem">Ω</span>
    <button class="btn-icon" onclick="removeResistor(${resistorCount})" aria-label="Remove R${resistorCount}">×</button>`;
  list.appendChild(row);
}

function removeResistor(id) {
  const row = document.getElementById(`r-row-${id}`);
  if (row) row.remove();
  relabelResistors('resistor-list', 'resistor-input');
}

function addParResistor() {
  parResistorCount++;
  const list = document.getElementById('par-resistor-list');
  const row = document.createElement('div');
  row.className = 'resistor-row';
  row.id = `par-row-${parResistorCount}`;
  row.innerHTML = `
    <span class="resistor-label">R${parResistorCount}</span>
    <input type="number" class="par-resistor-input" value="1000" step="1" min="0.001"
           aria-label="R${parResistorCount} parallel value" />
    <span class="resistor-label" style="color:var(--muted);font-size:0.7rem">Ω</span>
    <button class="btn-icon" onclick="removeParResistor(${parResistorCount})" aria-label="Remove R${parResistorCount}">×</button>`;
  list.appendChild(row);
}

function removeParResistor(id) {
  const row = document.getElementById(`par-row-${id}`);
  if (row) row.remove();
}

function relabelResistors(listId, cls) {
  const inputs = document.getElementById(listId).querySelectorAll(`.${cls}`);
  document.getElementById(listId).querySelectorAll('.resistor-label').forEach((lbl, i) => {
    if (i % 1 === 0) lbl.textContent = `R${i + 1}`;
  });
}

// ── MNA Element Management ────────────────────────────────
function addElement(type = 'R', from = 1, to = 0, value = 1000) {
  elementCount++;
  const id = elementCount;
  const rows = document.getElementById('element-rows');
  const row = document.createElement('div');
  row.className = 'element-row';
  row.id = `el-row-${id}`;
  row.innerHTML = `
    <select aria-label="Element type ${id}" id="el-type-${id}">
      <option value="R" ${type==='R'?'selected':''}>R (Ω)</option>
      <option value="V" ${type==='V'?'selected':''}>V (V)</option>
      <option value="I" ${type==='I'?'selected':''}>I (A)</option>
    </select>
    <input type="number" id="el-from-${id}" value="${from}" min="0" step="1" aria-label="From node" />
    <input type="number" id="el-to-${id}"   value="${to}"   min="0" step="1" aria-label="To node" />
    <input type="number" id="el-val-${id}"  value="${value}" step="any" aria-label="Value" />
    <button class="btn-icon" onclick="removeElement(${id})" aria-label="Remove element ${id}">×</button>`;
  rows.appendChild(row);
}

function removeElement(id) {
  const row = document.getElementById(`el-row-${id}`);
  if (row) row.remove();
}

// ── Main Solve Function ────────────────────────────────────
function solve() {
  const area = document.getElementById('results-area');

  try {
    let result;

    if (currentTab === 'series') {
      const voltage = parseFloat(document.getElementById('series-voltage').value);
      const resistors = [...document.querySelectorAll('.resistor-input')]
        .map(inp => parseFloat(inp.value));
      result = solver.solveSeries(voltage, resistors);
      area.innerHTML = renderSeriesResults(result);

    } else if (currentTab === 'parallel') {
      const voltage = parseFloat(document.getElementById('par-voltage').value);
      const resistors = [...document.querySelectorAll('.par-resistor-input')]
        .map(inp => parseFloat(inp.value));
      result = solver.solveParallel(voltage, resistors);
      area.innerHTML = renderParallelResults(result);

    } else {
      // MNA
      const nodeCount = parseInt(document.getElementById('mna-nodes').value);
      const elements = [];
      document.querySelectorAll('.element-row').forEach(row => {
        const id = row.id.split('-')[2];
        elements.push({
          type:  document.getElementById(`el-type-${id}`).value,
          from:  parseInt(document.getElementById(`el-from-${id}`).value),
          to:    parseInt(document.getElementById(`el-to-${id}`).value),
          value: parseFloat(document.getElementById(`el-val-${id}`).value)
        });
      });
      result = solver.solveMNA(nodeCount, elements);
      area.innerHTML = renderMNAResults(result, nodeCount);
    }

  } catch (err) {
    area.innerHTML = `
      <div class="error-box">
        ⚠️ <strong>Error:</strong> ${err.message}
      </div>`;
  }
}

// ── Result Renderers ───────────────────────────────────────
function renderSeriesResults(r) {
  const iMA = r.currentMA;
  const isGate = Math.abs(iMA - 6) < 0.5; // 6 mA gate check ±0.5 mA
  const gateBanner = `
    <div class="gate-banner ${isGate ? 'pass' : ''}">
      ${isGate
        ? '✅ Gate Check PASSED — 6 mA series circuit confirmed!'
        : `ℹ️ Current = ${formatVal(iMA, 3)} mA (Gate: 6 mA check)`}
    </div>`;

  const rows = r.voltageDrops.map((d, i) => `
    <tr>
      <td>R${i+1}</td>
      <td>${formatVal(d.resistance)} Ω</td>
      <td>${formatVal(d.voltageDrop, 4)} V</td>
      <td>${formatVal(r.currentMA, 4)} mA</td>
      <td>${formatVal(d.power * 1000, 4)} mW</td>
    </tr>`).join('');

  const svg = drawSeriesCircuit(r);

  return `
    ${gateBanner}
    <div class="stats-grid">
      <div class="stat-card">
        <div class="stat-label">Total Current</div>
        <div class="stat-value green">${formatVal(iMA, 4)}<span class="stat-unit">mA</span></div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Total Resistance</div>
        <div class="stat-value accent">${formatVal(r.totalResistance)}<span class="stat-unit">Ω</span></div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Source Voltage</div>
        <div class="stat-value">${formatVal(r.sourceVoltage)}<span class="stat-unit">V</span></div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Total Power</div>
        <div class="stat-value yellow">${formatVal(r.totalPower * 1000, 4)}<span class="stat-unit">mW</span></div>
      </div>
    </div>
    <table class="results-table" aria-label="Per-resistor breakdown">
      <thead><tr><th>Element</th><th>R (Ω)</th><th>Voltage Drop</th><th>Current</th><th>Power</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <div class="circuit-diagram" aria-label="Circuit diagram">${svg}</div>`;
}

function renderParallelResults(r) {
  const rows = r.branches.map((b, i) => `
    <tr>
      <td>R${i+1}</td>
      <td>${formatVal(b.resistance)} Ω</td>
      <td>${formatVal(r.sourceVoltage, 4)} V</td>
      <td>${formatVal(b.currentMA, 4)} mA</td>
      <td>${formatVal(b.power * 1000, 4)} mW</td>
    </tr>`).join('');

  return `
    <div class="stats-grid">
      <div class="stat-card">
        <div class="stat-label">Total Current</div>
        <div class="stat-value green">${formatVal(r.totalCurrentMA, 4)}<span class="stat-unit">mA</span></div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Equiv. Resistance</div>
        <div class="stat-value accent">${formatVal(r.totalResistance, 4)}<span class="stat-unit">Ω</span></div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Source Voltage</div>
        <div class="stat-value">${formatVal(r.sourceVoltage)}<span class="stat-unit">V</span></div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Total Power</div>
        <div class="stat-value yellow">${formatVal(r.totalPower * 1000, 4)}<span class="stat-unit">mW</span></div>
      </div>
    </div>
    <table class="results-table" aria-label="Branch currents">
      <thead><tr><th>Branch</th><th>R (Ω)</th><th>Voltage</th><th>Current</th><th>Power</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
}

function renderMNAResults(r, n) {
  const nodeRows = Object.entries(r.nodeVoltages).map(([k, v]) => `
    <tr><td>${k}</td><td>${formatVal(v, 6)} V</td></tr>`).join('');

  const elemRows = r.elements.map((e, i) => `
    <tr>
      <td>${e.type}${i+1}</td>
      <td>${formatVal(e.value)} ${e.type === 'R' ? 'Ω' : e.type === 'V' ? 'V' : 'A'}</td>
      <td>${formatVal(e.voltageDrop, 4)} V</td>
      <td>${formatVal(e.currentMA, 4)} mA</td>
    </tr>`).join('');

  return `
    <div class="stats-grid">
      <div class="stat-card" style="grid-column:1/-1">
        <div class="stat-label">Node Voltages (w.r.t. Ground)</div>
        <table class="results-table" style="margin-top:8px">
          <tbody>${nodeRows}</tbody>
        </table>
      </div>
    </div>
    <table class="results-table" aria-label="Element results">
      <thead><tr><th>Element</th><th>Value</th><th>Voltage Drop</th><th>Current</th></tr></thead>
      <tbody>${elemRows}</tbody>
    </table>`;
}

// ── SVG Circuit Diagram (Series) ───────────────────────────
function drawSeriesCircuit(r) {
  const count = r.voltageDrops.length;
  const W = 500, H = 160;
  const margin = 40;
  const topY = 30, botY = H - 30;
  const totalW = W - margin * 2;
  const segW = totalW / (count + 1); // +1 for voltage source

  let svgParts = [];
  let x = margin;

  // Wire top-left corner going right
  const srcX = margin + segW * 0.5;
  // Voltage source (left side)
  svgParts.push(`
    <!-- voltage source -->
    <line x1="${margin}" y1="${topY}" x2="${margin}" y2="${botY}" stroke="#4f8ef7" stroke-width="2"/>
    <circle cx="${margin}" cy="${topY + (botY - topY)/2}" r="18" fill="none" stroke="#4f8ef7" stroke-width="2"/>
    <text x="${margin}" y="${topY + (botY-topY)/2 + 5}" text-anchor="middle" fill="#4f8ef7" font-size="11" font-family="JetBrains Mono">${r.sourceVoltage}V</text>
    <!-- top wire start -->
    <line x1="${margin}" y1="${topY}" x2="${margin + segW}" y2="${topY}" stroke="#e8eaf2" stroke-width="2"/>
  `);

  x = margin + segW;

  // Resistors along top
  r.voltageDrops.forEach((d, i) => {
    const cx = x + segW * 0.5;
    // Resistor box
    svgParts.push(`
      <!-- R${i+1} -->
      <rect x="${cx - 24}" y="${topY - 10}" width="48" height="20" rx="4"
            fill="#1c2030" stroke="#4f8ef7" stroke-width="1.5"/>
      <text x="${cx}" y="${topY + 5}" text-anchor="middle" fill="#e8eaf2"
            font-size="10" font-family="JetBrains Mono">R${i+1}</text>
      <!-- voltage label -->
      <text x="${cx}" y="${topY - 16}" text-anchor="middle" fill="#22d3a0"
            font-size="9" font-family="JetBrains Mono">${formatVal(d.voltageDrop,2)}V</text>
      <!-- wire after -->
      <line x1="${cx + 24}" y1="${topY}" x2="${x + segW}" y2="${topY}" stroke="#e8eaf2" stroke-width="2"/>
    `);
    x += segW;
  });

  // Current label on top wire
  svgParts.push(`
    <text x="${W / 2}" y="${topY - 28}" text-anchor="middle" fill="#f5c842"
          font-size="10" font-family="JetBrains Mono">I = ${formatVal(r.currentMA,4)} mA →</text>
    <!-- bottom wire -->
    <line x1="${margin}" y1="${botY}" x2="${W - margin}" y2="${botY}" stroke="#e8eaf2" stroke-width="2"/>
    <!-- right wire -->
    <line x1="${W - margin}" y1="${topY}" x2="${W - margin}" y2="${botY}" stroke="#e8eaf2" stroke-width="2"/>
    <!-- GND symbol -->
    <line x1="${margin + 4}" y1="${botY}" x2="${margin + 16}" y2="${botY}" stroke="#6b7280" stroke-width="1.5"/>
    <line x1="${margin + 7}" y1="${botY + 4}" x2="${margin + 13}" y2="${botY + 4}" stroke="#6b7280" stroke-width="1.5"/>
    <line x1="${margin + 9}" y1="${botY + 8}" x2="${margin + 11}" y2="${botY + 8}" stroke="#6b7280" stroke-width="1.5"/>
  `);

  return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
    <rect width="${W}" height="${H}" fill="#0d0f14" rx="6"/>
    ${svgParts.join('')}
  </svg>`;
}

// ── Utilities ──────────────────────────────────────────────
function formatVal(val, digits = 2) {
  if (val === undefined || isNaN(val)) return '—';
  if (Math.abs(val) >= 1000) return val.toLocaleString(undefined, { maximumFractionDigits: 2 });
  return parseFloat(val.toPrecision(digits + 2)).toString();
}

function reset() {
  if (currentTab === 'series') {
    document.getElementById('series-voltage').value = 6;
    document.getElementById('resistor-list').innerHTML = `
      <div class="resistor-row">
        <span class="resistor-label">R1</span>
        <input type="number" class="resistor-input" value="1000" step="1" min="0.001" aria-label="R1 value in ohms"/>
        <span class="resistor-label" style="color:var(--muted);font-size:0.7rem">Ω</span>
      </div>`;
    resistorCount = 1;
  }
  document.getElementById('results-area').innerHTML = `
    <div class="result-empty">
      <div class="icon">🔌</div>
      <p>Configure your circuit on the left<br>and click <strong>Solve Circuit</strong></p>
    </div>`;
}
