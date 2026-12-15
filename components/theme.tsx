"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { ACCENTS, MODES, themeCookie, type Theme } from "@/lib/theme";

const ThemeContext = createContext<{ theme: Theme; set: (patch: Partial<Theme>) => void } | null>(null);
const useTheme = () => useContext(ThemeContext)!;

export function ThemeProvider({ userId, initial, children }: { userId: string; initial: Theme; children: ReactNode }) {
  const [theme, setTheme] = useState(initial);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.mode = theme.mode;
    root.dataset.accent = theme.accent;
    // The sign-in page always uses the default theme.
    return () => { delete root.dataset.mode; delete root.dataset.accent; };
  }, [theme]);

  const set = (patch: Partial<Theme>) => {
    const next = { ...theme, ...patch };
    setTheme(next);
    document.cookie = `${themeCookie(userId)}=${next.mode}.${next.accent}; path=/; max-age=31536000; samesite=lax`;
  };
  return <ThemeContext.Provider value={{ theme, set }}>{children}</ThemeContext.Provider>;
}

export function ThemeOptions() {
  const { theme, set } = useTheme();
  const option = (on: boolean) => `flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm capitalize ${on ? "border-blue-600 bg-blue-50 font-semibold text-blue-700" : "border-slate-300 hover:bg-slate-50"}`;
  return (
    <div className="space-y-3">
      <div role="group" aria-label="Appearance">
        <p className="mb-1 text-xs font-semibold text-slate-600">Appearance</p>
        <div className="flex flex-wrap gap-2">
          {MODES.map((m) => <button key={m} aria-pressed={theme.mode === m} className={option(theme.mode === m)} onClick={() => set({ mode: m })}>{m}</button>)}
        </div>
      </div>
      <div role="group" aria-label="Accent colour">
        <p className="mb-1 text-xs font-semibold text-slate-600">Accent colour</p>
        <div className="flex flex-wrap gap-2">
          {ACCENTS.map(([name, colour]) => (
            <button key={name} aria-pressed={theme.accent === name} className={option(theme.accent === name)} onClick={() => set({ accent: name })}>
              <span className="h-3 w-3 rounded-full" style={{ background: colour }} />{name}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
