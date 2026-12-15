export const MODES = ["light", "dark", "system"] as const;
export const ACCENTS = [["blue", "#2563eb"], ["violet", "#7c3aed"], ["emerald", "#047857"], ["rose", "#be123c"]] as const;

export type Theme = { mode: (typeof MODES)[number]; accent: (typeof ACCENTS)[number][0] };
export const DEFAULT_THEME: Theme = { mode: "light", accent: "blue" };

// One cookie per user, so people sharing a browser keep their own choice.
export const themeCookie = (userId: string) => `rlms_theme_${userId}`;

export function parseTheme(value: string | undefined): Theme {
  const [mode, accent] = (value ?? "").split(".");
  return {
    mode: MODES.find((m) => m === mode) ?? DEFAULT_THEME.mode,
    accent: ACCENTS.find(([a]) => a === accent)?.[0] ?? DEFAULT_THEME.accent,
  };
}
