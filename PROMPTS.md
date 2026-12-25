# PROMPTS.md — AI Prompt Log

**Project:** DC Circuit Simulator  
**Student:** Abeeraalii  
**Repository:** https://github.com/Abeeraalii/dc-circuit-stimulator

> **Purpose:** This file records every prompt given to an AI assistant during development, as required by the project grading rules. Each entry includes the exact prompt text, what was produced, and whether it worked correctly.

---

## Phase 1 — Setup & Series Solver
**Dates:** 26 November – 2 December  
**Deadline Gate:** 12 V source + two 1 kΩ resistors in series must output exactly **6 mA**

---

### Prompt 1 — Project Understanding & Development Roadmap

**Date:** 28 November 2026  
**Prompt:**

> I am a university student building a DC Circuit Simulator as a semester project. The rules say: plain HTML, CSS, and JavaScript only — no frameworks. AI assistants are allowed. The project is worth 40% of my course grade. It has 5 phases:
>
> - Phase 1 (26 Nov – 2 Dec): Repository, first prompt, series circuit  
> - Phase 2 (3 – 9 Dec): Nodal analysis, mixed circuits, error messages  
> - Phase 3 (10 – 16 Dec): Visual editor — place, wire, rotate, undo, save  
> - Phase 4 (17 – 23 Dec): Animation — moving current, live labels, switch  
> - Phase 5 (24 Dec – 2 Jan): Report, GitHub Pages, recording, viva  
>
> Grading breakdown: 40% working simulator, 20% report with 10 hand-checked circuits, 15% prompt log and repository, 15% viva, 10% demo day.
>
> I have uploaded images of the milestone roadmap and grading rubric. Please read them and explain step by step how I should approach this project, what files to create, and in what order to build things.

**Result:** ✅ Worked  
AI read the milestone images, identified all 5 phases with their gate checks, and produced a full development plan. File structure decided: `index.html`, `style.css`, `solver.js`, `circuit.js`, `renderer.js`, `app.js`, `PROMPTS.md`, `README.md`. Priority established: build the solver first because "a correct solver by 9 Dec — everything else builds on it."

---

### Prompt 2 — Explain Code Structure Before Writing Any Code

**Date:** 28 November 2026  
**Prompt:**

> Before writing any code, explain the complete code structure for a DC circuit simulator that matches this exact assignment requirement:
>
> *"Build a single-page web app in plain HTML, CSS and JavaScript. Show a grid where I can place a DC voltage source, resistors, a ground and wires, connect them, and set their values. Add a Run button that solves the circuit with nodal analysis and prints every node voltage and branch current. Start with the simplest version that works for one source and two resistors in series, and explain the code structure before writing it."*
>
> I need to understand:
> 1. What each file does and how they communicate  
> 2. How the interactive grid works — how components are stored and connected  
> 3. The mathematics of Modified Nodal Analysis (MNA) — matrix construction, stamping, solving  
> 4. How node voltages and branch currents are extracted from the solution  
>
> I need to fully understand the code so I can explain it at my viva without reading from notes.

**Result:** ✅ Worked  
AI explained the complete architecture before writing a single line of code:
- `circuit.js`: stores components as a graph; uses **Union-Find algorithm** to merge wire-connected grid nodes into the same electrical node
- `solver.js`: builds the **MNA matrix** [G B; C D] · [v; j] = [i; e], stamps resistors into conductance sub-matrix G, stamps voltage sources into B/C sub-matrices, solves with Gaussian elimination with partial pivoting
- `renderer.js`: draws components on HTML canvas using `ctx.save()` / `ctx.rotate()` for correct orientation regardless of horizontal or vertical placement
- `app.js`: manages a **tool state machine** — idle → first node clicked → second node clicked → component placed → idle

---

### Prompt 3 — Implement the MNA Solver

**Date:** 28 November 2026  
**Prompt:**

> Implement the Modified Nodal Analysis (MNA) solver in JavaScript inside `solver.js`. Requirements:
>
> 1. Function: `solveMNA(nodeCount, elements)` where:
>    - `nodeCount` = number of non-ground nodes (node 0 is always ground)
>    - `elements` = array of `{ type, from, to, value, label }` where type is `'R'`, `'V'`, or `'I'`
>
> 2. Build the conductance matrix G by stamping each resistor:
>    - Add `1/R` to diagonal entries A[p][p] and A[q][q]
>    - Subtract `1/R` from off-diagonal A[p][q] and A[q][p]
>
> 3. Extend the matrix for voltage sources using B and C sub-matrices:
>    - One extra unknown per voltage source (the branch current)
>    - One extra equation per source: V_from − V_to = source_value
>
> 4. Solve using Gaussian elimination with partial pivoting
>
> 5. Return node voltages for all non-ground nodes AND branch currents through every element including voltage sources
>
> Add a comment above every stamping step explaining what it does. I must be able to explain this code at my viva without reading from notes.

**Result:** ✅ Worked  
Complete `solver.js` implemented with the `CircuitSolver` class. Resistor stamping adds `1/R` to `A[p][p]` and `A[q][q]`, subtracts `1/R` from `A[p][q]` and `A[q][p]`. Voltage source stamping adds `±1` in the B/C sub-matrices and sets `b[n+k] = voltage`. Voltage-source branch current extracted as `current = −x[n + vIdx]` (sign convention: positive means current flows out of + terminal into the circuit).

**Manual Verification:**
```
Circuit:  V1 = 12 V,  R1 = 1 kΩ,  R2 = 1 kΩ  (series)
Expected: I  = 12 / 2000 = 6 mA
          V_node1 = 12 V,  V_mid = 6 V
Solver output: I = 6.0000 mA  ✓  Gate check PASSED
```

---

### Prompt 4 — Interactive Canvas Grid and Component Drawing

**Date:** 28 November 2026  
**Prompt:**

> Build the interactive circuit editor using an HTML canvas. Requirements:
>
> **Grid:**
> - 11 columns × 7 rows of nodes, 70 px cell spacing, 40 px border padding
> - Draw subtle dot markers at every intersection
> - Mouse clicks snap to the nearest node (within 42% of cell size as threshold)
>
> **Toolbar tools:**
> - Select: click a component to highlight it and edit its value
> - Wire: click two nodes to connect them with a wire
> - Resistor: click two nodes to place a resistor between them
> - Voltage Source: click the (+) node first, then the (−) node
> - Ground: click one node to place a GND symbol
>
> **Schematic symbols drawn on canvas:**
> - Wire: solid blue line with dot terminals at each end
> - Resistor: orange rectangle body with wire stubs, label above, value below
> - Voltage Source: purple circle with + and − signs, using `ctx.rotate()` for any orientation
> - Ground: three horizontal bars decreasing in width, GND label below
>
> **Placement state machine:** idle → tool selected → first node clicked → second node clicked → place component → idle
>
> Pre-load the default test circuit on startup: 12 V source + R1 (1 kΩ) + R2 (1 kΩ) in series.

**Result:** ✅ Worked  
`renderer.js` (CircuitRenderer class) draws all four component types with correct schematic symbols. `app.js` state machine handles tool switching, node click events, and keyboard shortcuts (W = wire, R = resistor, V = source, G = ground, Del = delete selected, Esc = cancel placement). Canvas uses `devicePixelRatio` scaling for crisp rendering on high-DPI displays. Default series circuit loads automatically on startup.

---

### Prompt 5 — Professional Dark UI Design

**Date:** 28 November 2026  
**Prompt:**

> Style the simulator with a professional dark theme using only vanilla CSS (no frameworks or libraries). Requirements:
>
> **Layout:**
> - Full-viewport three-panel layout: left toolbar (188 px), centre canvas (flexible), right results panel (252 px)
> - Fixed header (54 px) with logo on left, Run button centred, phase badge on right
>
> **Colour system (define as CSS custom properties):**
> - Background `#07090f`, surface `#0f1118`
> - Wires/accent: `#4a9eff` (electric blue)
> - Resistors: `#ff9500` (orange)
> - Voltage sources: `#c084fc` (purple)
> - Ground: `#22c55e` (green)
> - Selection/node labels: `#00d4ff` (cyan)
> - Numeric values: JetBrains Mono font
>
> **Run Analysis button:**
> - Glowing green gradient, centred in header
> - Glow intensifies on hover with `box-shadow`, slight lift with `translateY`
>
> **Results panel:**
> - Gate-check banner turns green (✅ Gate Check PASSED) when I = 6 mA
> - Node voltages in cyan, branch currents in orange, power values in yellow
> - Animate the banner with a `fadeUp` keyframe on appear
> - Error messages shake with a `shake` keyframe

**Result:** ✅ Worked  
Complete `style.css` written with CSS custom properties defining the full design system. Colour-coded tool buttons with active/hover states matching each component type. Radial-gradient glow behind the canvas. `fadeUp` animation on results, `shake` on errors. JetBrains Mono for all numbers. Custom scrollbar. Fully responsive within the fixed three-panel layout.

---

### Prompt 6 — Gate Check Verification and Node Voltage Overlay

**Date:** 28 November 2026  
**Prompt:**

> The assignment says: *"Test it with a 12 V source and two 1 kΩ resistors in series. If it does not say 6 mA, you have found your first bug."*
>
> After clicking Run Analysis, the simulator must display:
>
> 1. Every node voltage in a table:
>    - GND = 0.0000 V
>    - V1 = 12.0000 V (source positive terminal node)
>    - V2 = 6.0000 V (mid-node between the two resistors)
>
> 2. Every branch current and power dissipated:
>    - R1 → 6.0000 mA, 36.0000 mW
>    - R2 → 6.0000 mA, 36.0000 mW
>    - V1 → 6.0000 mA supplied, 72.0000 mW total
>
> 3. A green banner: **✅ Gate Check PASSED — I = 6.0000 mA** when the current equals 6 mA (tolerance ±0.01 mA)
>
> 4. Node voltage labels drawn directly on the canvas as cyan rounded bubbles above each node, so values are visible in a screenshot for my report.

**Result:** ✅ Worked  
Default circuit pre-wired on startup. After clicking Run Analysis: V1 = 12.0000 V, V2 = 6.0000 V, I = 6.0000 mA — gate check passes. Green ✅ Gate Check PASSED banner appears with `fadeUp` animation. Cyan voltage bubbles rendered on canvas above each node. All values match hand calculation. Screenshot taken for the report.

---

## Phase 2 & Phase 3 — Visual Editor Enhancements & Multi-Ground MNA Polish
**Dates:** 3 December – 16 December  
**Milestones:** Mixed/parallel MNA support + Visual Editor controls (**Rotate, Delete, Undo/Redo, Bright/Dark Screen**)

---

### Prompt 7 — Add Rotate, Delete Tool, Undo/Redo, and Bright/Dark Screen Toggle

**Date:** 15 December 2026  
**Prompt:**

> Add the following visual editor and usability features to my DC Circuit Simulator in plain HTML, CSS, and JavaScript (no frameworks), and push the updated project to GitHub so my live GitHub Pages link stays up to date:
>
> 1. **Rotate (`↻ Rotate`):** Rotate any selected component 90° clockwise (`Space` / `Shift+R`, header button, and Properties panel button). Two-terminal parts (`R`, `V`, `W`) rotate cleanly around their grid midpoint (or `r1` for odd spans) while staying inside grid bounds; Ground (`G`) rotates in 90° steps with upright labels. Keep resistor labels upright even at 180°.
> 2. **Delete (`🗑 Delete` & Delete Tool):** Support deleting the selected component from the header button, Properties panel, or `Del`/`Backspace`, plus a dedicated **Delete Tool** (`X`) in the left toolbar that highlights hovered components in red and deletes on click.
> 3. **Undo / Redo (`↶ Undo` / `↷ Redo`):** Implement a 50-step snapshot history (`Ctrl+Z` / `Ctrl+Y` / `Ctrl+Shift+Z`) in `circuit.js` and `app.js` covering component placement, deletion, rotation, value edits, Clear All, and Load Example, preserving component IDs and labels.
> 4. **Bright / Dark Screen (`☀️ Bright` / `🌙 Dark`):** Add a header theme toggle (`T`) with `localStorage` persistence that switches both CSS custom-property surfaces and HTML5 canvas palette colors (`CircuitRenderer.setTheme()`).
> 5. **Circuit Netlist Polish:** Merge multiple `GND` symbols into solver node `0` and show a clear error message if a voltage source's terminals are shorted together.

**Result:** ✅ Worked  
Updated `circuit.js`, `renderer.js`, `index.html`, `style.css`, and `app.js`.  
- `CircuitGraph` now stores `rotation`, supports `cloneState()` / `restoreState()` snapshots, `rotateComponent(id, cols, rows)` with boundary clamping, improved closest-segment `findNearPoint()`, multi-ground union merging, and explicit voltage-source short-circuit checks.  
- `CircuitRenderer` supports full `dark` and `light` (bright screen) canvas palettes, upright rotated resistor labels, 4-direction rotated Ground rendering, and red hover highlights for the Delete tool.  
- `App` manages 50-step Undo/Redo history (including value edits on commit), `rotateSelected()`, `deleteSelected()`, `eraser` tool mode, `toggleTheme()` persisted in `localStorage`, and keyboard shortcuts (`Ctrl+Z`, `Ctrl+Y`, `Space`, `Shift+R`, `Del`, `X`, `T`).

**Manual Verification:**
```
1. Gate check (12 V + 2 × 1 kΩ series) → I = 6.0000 mA  ✓
2. Rotate R1 (3,1)-(5,1) → (4,0)-(4,2) → (5,1)-(3,1) upright label → Undo restores original  ✓
3. Delete via Delete tool (X) & Delete Selected → Undo restores exact label & value  ✓
4. Bright / Dark toggle switches both UI panels and canvas grid/components cleanly  ✓
```

---

### Prompt 8 — Checklist Part 1 (Items 1 & 2): Series-Parallel & Two-Sources Circuits + Solver Guards

**Date:** 19 December 2026  
**Prompt:**

> Complete the first two items from the Solver Verification Checklist (Part 1, due Tue 22 Dec) and make sure all solver/UI files, `PROMPTS.md`, `README.md`, and the live GitHub Pages deployment are updated:
>
> 1. **Series-Parallel (`12 V → 1 kΩ → (1 kΩ ∥ 1 kΩ)`):** Add a one-click example preset and verify the MNA solver outputs **8.0000 mA** total current, **4.0000 mA** per parallel branch, and **4.0000 V** across the parallel pair.
> 2. **Two Sources (`10 V – 1 kΩ – A – 1 kΩ – 15 V`, with `1 kΩ` from A to ground):** Add a one-click example preset and verify the MNA solver outputs **V_A = 8.3333 V** (8.33 V), **1.6667 mA** (1.67 mA) from the 10 V branch, **6.6667 mA** (6.67 mA) from the 15 V branch, and **8.3333 mA** through the ground resistor.
> 3. **Solver Safety Guards:** Add explicit netlist validation in `circuit.js` for unconnected/dangling component terminals (in addition to missing ground and shorted voltage sources) and `Number.isFinite` checks in `solver.js` so invalid circuits show clear error messages with zero `NaN` or crashes.

**Result:** ✅ Worked  
Updated `circuit.js`, `solver.js`, `index.html`, `app.js`, `PROMPTS.md`, and `README.md`.
- Added **Series-Parallel (8 mA)** and **Two Sources (8.33 V)** example buttons alongside **Series (6 mA)** in the left panel.
- Added verification banners in `app.js` confirming expected values when solved (`✅ Series-Parallel PASSED` and `✅ Two Sources PASSED`).
- Added dangling-terminal detection (`deg < 2` for non-ground nodes) in `circuit.js` and `Number.isFinite` guards in `solver.js`.

**Manual Verification:**
```
1. Series-Parallel: 12 V → 1 kΩ → (1 kΩ ∥ 1 kΩ)
   Solver output: V1 = 12.0000 V, V2 = 4.0000 V, I_V1 = 8.0000 mA, I_R1 = 8.0000 mA, I_R2 = 4.0000 mA, I_R3 = 4.0000 mA  ✓
2. Two Sources: 10 V – 1 kΩ – A – 1 kΩ – 15 V, 1 kΩ from A to GND
   Solver output: V_A = 8.3333 V (8.33 V), I_R1 = 1.6667 mA (1.67 mA), I_R3 = 6.6667 mA (6.67 mA), I_R2 = 8.3333 mA  ✓
```

---

### Prompt 9 — Checklist Part 1 (Items 3, 4 & 5): Wheatstone Bridge, Clear Error Handling & 4 mA Edit Check

**Date:** 21 December 2026  
**Prompt:**

> Complete the remaining three items from Part 1 of the Solver Verification Checklist (due Tue 22 Dec) and update all repository files and GitHub Pages:
>
> 1. **Wheatstone Bridge (`12 V; 1 kΩ / 2 kΩ on one side, 2 kΩ / 1 kΩ on the other, 1 kΩ across`):** Add a one-click **Bridge (8.57 mA)** preset and verify node voltages **6.8571 V** (`6.86 V`) and **5.1429 V** (`5.14 V`), bridge current **1.7143 mA** (`1.71 mA`), and total current **8.5714 mA** (`8.57 mA`).
> 2. **Clear Errors (no `NaN` or crash):** Verify clear error banners and clean canvas clearing for:
>    - **No ground:** `"No ground symbol found. Add a GND to complete the circuit."`
>    - **Unconnected resistor end / isolated wire:** `"Unconnected terminal ..."` / `"Unconnected wire ..."`
>    - **Shorted source / parallel conflicting sources:** `"Short circuit: V1 (+) and (−) terminals are connected to the same node."`
>    - **Numerical safety:** Guard all `R`, `V`, `I` inputs and matrix outputs with `Number.isFinite()`.
> 3. **Edit & Delete (`6 mA → 4 mA`):** In the default 6 mA series circuit (`12 V + 1 kΩ + 1 kΩ`), edit one resistor to `2000 Ω` and verify `I = 4.0000 mA` (`✅ Edit Check PASSED`), and verify component deletion + undo work cleanly.

**Result:** ✅ Worked  
Updated `index.html`, `circuit.js`, `solver.js`, `app.js`, `PROMPTS.md`, and `README.md`.
- Added **⚖️ Bridge (8.57 mA)** preset button and Wheatstone Bridge topology in `app.js` with `✅ Bridge PASSED` banner.
- Hardened `circuit.js` and `solver.js` to catch isolated wires (`deg === 0`), dangling terminals (`deg < 2`), shorted or parallel conflicting voltage sources, and non-finite inputs/outputs; `_showError()` also clears stale canvas voltage bubbles.
- Verified editing `R1` from `1000 Ω` to `2000 Ω` in the default series circuit yields `I = 4.0000 mA` (`✅ Edit Check PASSED`).

**Manual Verification:**
```
3. Bridge: 12 V; 1k/2k left, 2k/1k right, 1k across
   Solver output: V_left = 6.8571 V (6.86 V), V_right = 5.1429 V (5.14 V), I_bridge = 1.7143 mA (1.71 mA), I_total = 8.5714 mA (8.57 mA)  ✓
4. Error Cases (no NaN, no crash):
   - No GND → "No ground symbol found. Add a GND to complete the circuit."  ✓
   - Unconnected resistor end → "Unconnected terminal near (...)"  ✓
   - Shorted V1 → "Short circuit: V1 (+) and (−) terminals are connected to the same node."  ✓
5. Edit & Delete: Change R1 from 1 kΩ to 2 kΩ in 6 mA circuit → I = 4.0000 mA  ✓
```

---

## Phase 4 — Editor Persistence, Switch & Current-Flow Animation
**Dates:** 17 December – 28 December  
**Milestones:** Checklist Part 2 (Items 1–3): Save/Load across reload, interactive Switch (`0 mA` open / `6 mA` closed, flips while running), moving current dots (direction & current-proportional speed), and live V/I labels on canvas.

---

### Prompt 10 — Checklist Part 2 (Items 1–3): Save/Load, Live Switch, Moving Current Dots & Live V/I Labels

**Date:** 25 December 2026  
**Prompt:**

> Complete the first three items of Part 2 of the checklist (due Mon 28 Dec) in plain HTML, CSS, and JavaScript (no frameworks), and update all repository files and GitHub Pages:
>
> 1. **Rotate · Delete · Undo · Save, Reload, Load:** Keep Rotate, Delete, and Undo/Redo working, and add persistent **💾 Save** and **📂 Load** buttons using `localStorage` so saving a circuit, reloading the browser page, and clicking **Load** restores the exact same circuit (including component IDs, values, rotations, and switch states) and automatically solves to the exact same answer.
> 2. **Switch (`open 0 mA, closed 6 mA, flips while running`):** Add a **Switch** component (`K` tool + **🔌 Switch (0 / 6 mA)** example preset). Model a closed switch as an ideal conductor (merged in Union-Find) and an open switch as a `1 GΩ` open branch so the solver stays non-singular with exact `0.0000 mA` output and no false unconnected-terminal error. Clicking a switch while running (or clicking the Toggle button in Properties) flips it live and immediately re-solves.
> 3. **Moving Current Dots & Live V/I Labels:** Compute signed branch currents across all wires and closed switches using KCL spanning-tree traversal (`computeBranchCurrents`). Animate glowing current dots along conductive paths using `requestAnimationFrame`, where dot direction matches conventional current flow and speed scales with current magnitude (`|I|`). Add live `I` pills alongside node `V` bubbles on canvas, plus **Dots: ON/OFF** and **V/I Labels: ON/OFF** toggles.

**Result:** ✅ Worked  
Updated `circuit.js`, `solver.js`, `renderer.js`, `index.html`, `style.css`, `app.js`, `PROMPTS.md`, and `README.md`.
- `CircuitGraph` adds `SW` switch state (`closed`), `toggleSwitch(id)`, Union-Find merging for closed switches, `1 GΩ` open-branch modeling for open switches, and `computeBranchCurrents()` tree-KCL flow calculation across wires and closed switches.
- `CircuitSolver` stamps open switches cleanly and snaps tiny leakage currents (`< 5e-8 A`) to exact `0` so open switch circuits display `0.0000 mA` cleanly.
- `CircuitRenderer` draws schematic switches (`ON`/`OFF` lever symbols), animated current dots with direction & magnitude-proportional speed, and live `I` pills next to `V` node bubbles in both dark and bright themes.
- `App` implements `saveCircuit()` / `loadSavedCircuit()` with `localStorage`, live switch flipping during simulation, **Switch (0 / 6 mA)** preset, `requestAnimationFrame` animation loop, and **Dots** / **V/I Labels** toggles.

**Manual Verification:**
```
1. Save → Reload page → Load: restores exact saved circuit & exact same solved answer  ✓
2. Switch (0 / 6 mA): Closed → 6.0000 mA (dots moving); click SW1 while running → Open → 0.0000 mA (dots stopped); click again → Closed → 6.0000 mA  ✓
3. Moving current dots & live V/I labels: Direction follows conventional loop, higher current moves faster (e.g., 8 mA > 4 mA), V bubbles + I pills visible in both Dark & Bright modes  ✓
```

---

## Viva Preparation — Key Questions & Answers
*(Must be able to explain the solver, editor, and animation in my own words)*

**Q: What is nodal analysis?**  
Apply KCL (Kirchhoff's Current Law) at every non-ground node. Express branch currents in terms of node voltages using Ohm's Law (I = V/R), then solve the resulting system of linear equations.

**Q: What is MNA and why do we need it for voltage sources?**  
An ideal voltage source has zero internal resistance, so we cannot stamp it as a conductance (division by zero). MNA adds one extra unknown (the branch current through the source) and one extra equation (V_from − V_to = source voltage), keeping the system solvable.

**Q: What does Gaussian elimination do?**  
Solves the matrix equation A·x = b. x contains all unknown node voltages and voltage-source branch currents. Partial pivoting swaps rows to keep the pivot element as large as possible, preventing numerical errors from dividing by very small numbers.

**Q: Why is the mid-node exactly 6 V with two equal resistors?**  
Voltage divider rule: V_mid = V_source × R2 / (R1 + R2) = 12 × 1000/2000 = 6 V. Because it is a series circuit with one loop, the same 6 mA flows through both resistors.

**Q: How does Undo/Redo preserve component IDs and labels?**  
`CircuitGraph.cloneState()` deep-copies the `components` array along with `_nextId` and `_labelCounters`. Before any edit, a snapshot is pushed to `undoStack`; undoing pushes the current snapshot to `redoStack` and restores the previous snapshot via `restoreState()`.

**Q: How does an open switch give 0 mA without crashing the solver?**  
A closed switch merges its two endpoints in Union-Find like a wire (0 Ω). An open switch is stamped as a `1 GΩ` resistor (`g = 1e-9 S`), keeping the MNA matrix non-singular while making the current `~10⁻⁸ A` — clamped cleanly to `0.0000 mA`.

**Q: How do you know the current and direction inside every wire for the moving dots?**  
`computeBranchCurrents()` starts from the known MNA currents of resistors and sources, builds a spanning tree over wires and closed switches inside each supernode, and sums subtree current injections bottom-up (KCL).

---

*Phase 1–4 features complete — solver, visual editor (rotate, delete, undo/redo, save/load), interactive switch, bright/dark screen, moving current dots, and live V/I labels verified.*
