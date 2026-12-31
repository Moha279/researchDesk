import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from './api.ts';
import { NichesDialog } from './NichesDialog.tsx';
import { setNiches, validNiche } from '../shared/niche-registry.ts';
import type { NicheInfo } from '../shared/niches.ts';

interface NichesState {
  list: NicheInfo[];
  loaded: boolean;
  reload: () => Promise<void>;
  /** Opens the "Niches" window. */
  manage: () => void;
}

const NichesContext = createContext<NichesState>({ list: [], loaded: false, reload: async () => {}, manage: () => {} });

/** Loads the user's niche list once, keeps the shared registry in step, and hosts the Niches window. */
export function NichesProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<NicheInfo[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState(false);

  const reload = useCallback(async () => {
    const next = await api.niches();
    setNiches(next);
    setList(next);
    setLoaded(true);
  }, []);

  useEffect(() => {
    reload().catch(() => setLoaded(true));
  }, [reload]);

  return (
    <NichesContext.Provider value={{ list, loaded, reload, manage: () => setOpen(true) }}>
      {children}
      {open && <NichesDialog list={list} onChanged={reload} onClose={() => setOpen(false)} />}
    </NichesContext.Provider>
  );
}

export const useNiches = () => useContext(NichesContext);

/** Clears a niche choice whose niche was deleted, so the page falls back to "any niche" / no niche. */
export function useValidNiche<T extends number | 'none' | null>(value: T, set: (value: T | null) => void): void {
  const { list, loaded } = useNiches();
  useEffect(() => {
    const valid = validNiche(value, list, loaded);
    if (valid !== value) set(valid);
  }, [value, list, loaded, set]);
}
