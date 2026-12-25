# Circuit Simulator

A browser-based circuit simulator built with plain HTML, CSS, and JavaScript.

## Features
- Nodal analysis solver (KCL-based MNA engine)
- Verified circuit presets:
  - Series (`12 V + 2 × 1 kΩ` → `6 mA`; edit one to `2 kΩ` → `4 mA`)
  - Switch (`12 V + SW1 + 2 × 1 kΩ` → Closed `6 mA`, Open `0 mA`, flips while running)
  - Series-parallel (`12 V → 1 kΩ → (1 kΩ ∥ 1 kΩ)` → `8 mA`, `4 mA`/branch, `4 V` across pair)
  - Two sources (`10 V – 1 kΩ – A – 1 kΩ – 15 V`, `1 kΩ` to GND → `A = 8.33 V`, `1.67 mA`, `6.67 mA`)
  - Wheatstone bridge (`12 V`, `1k/2k` & `2k/1k`, `1k` across → `6.86 V`, `5.14 V`, `1.71 mA` across, `8.57 mA` total)
- Multi-ground merging and clear errors (no `NaN` or crash) for missing ground, unconnected terminals/wires, and shorted/conflicting voltage sources
- Visual circuit editor: place, wire, **rotate**, **delete tool**, **undo/redo**, **save/load (across reload)**, and **bright/dark screen**
- Animated **moving current dots** (direction & speed proportional to current), **interactive switch**, and **live V/I labels**

## Milestones
| Phase | Dates | Status |
|---|---|---|
| Setup | 26 Nov – 2 Dec | ✅ Done |
| Solver | 3 – 9 Dec | ✅ Done |
| Editor | 10 – 16 Dec | ✅ Done |
| Animation | 17 – 23 Dec | ✅ Done |
| Finish | 24 Dec – 2 Jan | ⬜ Upcoming |

## Live Demo
https://abeeraalii.github.io/dc-circuit-stimulator/

## Tech Stack
- HTML5, CSS3, JavaScript (ES6+)
- No frameworks or libraries

## Keyboard Shortcuts
- `S` Select · `W` Wire · `X` Delete Tool · `R` Resistor · `V` Voltage Source · `G` Ground · `K` Switch
- `Space` / `Shift+R` Rotate selected · `Del` Delete selected
- `Ctrl+Z` Undo · `Ctrl+Y` / `Ctrl+Shift+Z` Redo · `T` Bright / Dark screen

## How to Run
Open `index.html` in any browser. No server needed.
