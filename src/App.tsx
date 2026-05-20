// Top-level layout. The game is centered with a max-width so it doesn't
// stretch awkwardly on ultrawide monitors but still fills smaller screens.

import { TopPanel } from './components/TopPanel';
import { CrapsTable } from './components/CrapsTable';
import { BottomPanel } from './components/BottomPanel';
import { WinAnimationOverlay } from './components/WinAnimationOverlay';
import { useEffect } from 'react';
import { useGameStore, totalAtRisk } from './state/store';
import { isOurDrag } from './components/dnd';
import { CHIP_VALUES } from './engine/chips';
import { playButtonSound, playChipSelectSound, playDiceSound } from './sounds';

function App() {
  const roll = useGameStore((s) => s.roll);

  // Keyboard shortcuts:
  //   Space — roll the dice
  //   R     — repeat the previous round's bets
  //   C     — clear all bets
  //   U     — undo the most recent chip placement
  //   1–8   — select a chip denomination from the rack (1=$1, 2=$2, 3=$3,
  //           4=$5, 5=$10, 6=$25, 7=$50, 8=$100). Disabled chips (bankroll
  //           too low) are silently ignored.
  // Each shortcut mirrors the disabled state of its corresponding button in
  // the bottom panel: it's a no-op (no sound, no action) when the button
  // would be disabled. Typing into an input / textarea / contenteditable
  // suppresses every shortcut so the Add Money modal still accepts text.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable) return;
      }
      // Modifier keys are reserved for browser shortcuts (Ctrl+R reload, etc.).
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const state = useGameStore.getState();

      if (e.code === 'Space') {
        e.preventDefault();
        if (state.isRolling) return;
        if (totalAtRisk(state) === 0) return;
        // Blur the currently-focused element so the browser doesn't fire a
        // synthesized "activate" (click) on Space-keyup against a focused
        // BetSpot — which would otherwise flash the spot's gold border /
        // active style as the dice are rolling.
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        playDiceSound();
        void roll();
        return;
      }

      const key = e.key.toLowerCase();
      if (key === 'r') {
        e.preventDefault();
        if (state.isRolling) return;
        if (!state.lastRoundBets) return;
        playButtonSound();
        state.repeatLastBets();
        return;
      }
      if (key === 'c') {
        e.preventDefault();
        if (state.isRolling) return;
        const hasBets =
          Object.values(state.bets).some((v) => (v ?? 0) > 0) ||
          Object.values(state.comePoints).some((v) => (v ?? 0) > 0) ||
          Object.values(state.dontComePoints).some((v) => (v ?? 0) > 0);
        if (!hasBets) return;
        playButtonSound();
        state.clearAllBets();
        return;
      }
      if (key === 'u') {
        e.preventDefault();
        if (state.isRolling) return;
        if (state.undoStack.length === 0) return;
        playButtonSound();
        state.undoLastBet();
        return;
      }
      // 1–8 → pick the matching chip from the rack (by index).
      if (/^[1-8]$/.test(key)) {
        const idx = Number(key) - 1;
        if (idx >= CHIP_VALUES.length) return;
        const candidate = CHIP_VALUES[idx];
        if (state.bankroll < candidate) return;
        if (state.selectedChip === candidate) return;
        e.preventDefault();
        playChipSelectSound();
        state.selectChip(candidate);
        return;
      }
    };
    // Suppress the default keyup behaviour for Space too — buttons / role=
    // "button" elements activate on keyup, so without this the focused
    // BetSpot would briefly show its click/active style after Space rolls.
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable) return;
      }
      e.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [roll]);

  // Allow drops anywhere outside bet spots so the bet's onDragEnd can detect
  // dropEffect='none'. Without this, browsers reject drops on the document and
  // dropEffect ends up reporting differently. We accept the drop, do nothing,
  // and the source's onDragEnd handles the refund logic.
  //
  // CRITICAL: skip when a child (e.g. a BetSpot) already handled the dragover.
  // The event bubbles up here, and if we unconditionally set dropEffect='none'
  // we'd overwrite the BetSpot's 'move' — which suppresses the drop event and
  // prevents bets from being placed.
  const swallowDrag = (e: React.DragEvent) => {
    if (e.defaultPrevented) return;
    if (!isOurDrag(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'none';
  };

  return (
    <div
      className="h-full w-full flex items-center justify-center relative bg-[#03100b] overflow-auto"
      onDragOver={swallowDrag}
    >
      <div
        data-game-root
        className="flex flex-col relative bg-[#03100b] shadow-2xl"
        style={{ width: 1300, height: 800 }}
      >
        <TopPanel />
        <main className="flex-1 min-h-0 px-3 py-3 flex flex-col relative">
          <CrapsTable />
        </main>
        <BottomPanel />
        {/* Global overlay: chips animating from dealer → bet spot → player
            on every winning roll. Sits above all panels but is pointer-
            events-none so it doesn't block clicks. */}
        <WinAnimationOverlay />
      </div>
    </div>
  );
}

export default App;
