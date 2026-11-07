import { Injectable, Signal, computed, signal } from '@angular/core';

/** Mobile bottom-sheet snap position. Desktop ignores this (fixed sidebar). */
export type SheetSnap = 'peek' | 'half' | 'full';

/** Where the panel is a bottom sheet over the canvas; mirrors the component CSS media queries. */
export const SHEET_MEDIA = '(max-width: 768px) and (min-height: 501px)';

/** Height of the sheet while the math keyboard is open, as a fraction of the layout above it
 *  (`.kb-open > .panel` in the component CSS: max(55%, min(260px, 100%))). */
export function keyboardSheetFraction(layoutHeight: number): number {
  return layoutHeight > 0 ? Math.max(0.55, Math.min(260 / layoutHeight, 1)) : 1;
}

/** Peek height (px): handle, toolbar, a sliver of the list and the tool tabs. Mirrors `--peek-h`
 *  in the component CSS. */
export const PEEK_SHEET_PX = 176;

/** Sheet height at a snap for a layout of the given height (`.panel.snap-*` in the component CSS). */
export function sheetHeightPx(snap: SheetSnap, layoutHeight: number): number {
  if (snap === 'peek') return Math.min(PEEK_SHEET_PX, layoutHeight);
  return layoutHeight * (snap === 'half' ? 0.5 : 0.92);
}

/** Which tool panel is open in the tab bar. 'none' means the "Graph" tab (no panel). */
export type ToolTab = 'none' | 'integral' | 'area' | 'solids' | 'conics' | 'calculus';

/**
 * UI-only layout state for the mobile bottom sheet and the tool tab bar.
 * Not persisted across sessions and unrelated to graph/math state.
 */
@Injectable()
export class UiLayoutState {
  sheetSnap = signal<SheetSnap>('peek');

  /** Live sheet height (px) while the handle is being dragged; 0 when not dragging. */
  dragOffsetPx = signal(0);
  dragging = signal(false);

  /** Small "keyboard shortcuts" popover, separate from the full help modal. */
  showShortcuts = signal(false);

  /** Derived from the calculator's own tool signals — set once via `connect()`, used only
   *  to highlight the active tab (tab clicks still call the calculator's existing
   *  activate/toggle methods, which remain the single source of truth). */
  activeTool: Signal<ToolTab> = computed(() => 'none');

  connect(
    activeIntegral: Signal<unknown>,
    showSolidTool: Signal<boolean>,
    activeMultiArea: Signal<unknown>,
    showConicAssistant: Signal<boolean>,
    showCalculus: Signal<boolean>,
  ): void {
    this.activeTool = computed<ToolTab>(() => {
      if (activeIntegral()) return 'integral';
      if (showSolidTool()) return 'solids';
      if (activeMultiArea()) return 'area';
      if (showConicAssistant()) return 'conics';
      if (showCalculus()) return 'calculus';
      return 'none';
    });
  }

  /** Covered fraction of the canvas the plot is re-centred for. `full` is capped at half: the user
   *  is then editing expressions and the plot only needs to stay roughly centred in what remains. */
  sheetCoverFraction(layoutHeight: number): number {
    const snap = this.sheetSnap();
    if (snap !== 'peek') return 0.5;
    return layoutHeight > 0 ? Math.min(1, PEEK_SHEET_PX / layoutHeight) : 0;
  }

  cycleSheet(): void {
    this.sheetSnap.update((s) => (s === 'peek' ? 'half' : s === 'half' ? 'full' : 'peek'));
  }

  setSheet(snap: SheetSnap): void {
    this.sheetSnap.set(snap);
  }
}
