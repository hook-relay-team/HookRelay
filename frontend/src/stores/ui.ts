import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface UiState {
  sidebarCollapsed: boolean;
  toggleSidebar: () => void;
  mobileNavOpen: boolean;
  setMobileNav: (open: boolean) => void;
  paletteOpen: boolean;
  setPalette: (open: boolean) => void;
  /** Remembered so "/" can send you back to the project you were using. */
  lastProjectId: string | null;
  setLastProject: (id: string | null) => void;
}

/** Light client-only preferences. Server data lives in TanStack Query, never here. */
export const useUi = create<UiState>()(
  persist(
    (set) => ({
      sidebarCollapsed: false,
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      mobileNavOpen: false,
      setMobileNav: (mobileNavOpen) => set({ mobileNavOpen }),
      paletteOpen: false,
      setPalette: (paletteOpen) => set({ paletteOpen }),
      lastProjectId: null,
      setLastProject: (lastProjectId) => set({ lastProjectId }),
    }),
    {
      name: 'hr-ui',
      partialize: (s) => ({ sidebarCollapsed: s.sidebarCollapsed, lastProjectId: s.lastProjectId }),
    },
  ),
);
