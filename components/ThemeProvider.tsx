"use client";

import { ThemeProvider } from "next-themes";

/**
 * next-themes wrapper.
 * Adds .darkmode to <html> in dark mode to utilize gruvbox variables in globals.css.
 */
export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider
      attribute="class"
      value={{ dark: "darkmode" }}
      defaultTheme="system"
    >
      {children}
    </ThemeProvider>
  );
}
