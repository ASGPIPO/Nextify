"use client";

import { useEffect, useState } from "react";
import { useTheme } from "next-themes";

const SUN_MOON_PATH =
  "M8,256C8,393,119,504,256,504S504,393,504,256,393,8,256,8,8,119,8,256ZM256,440V72a184,184,0,0,1,0,368Z";

export function DarkModeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  // eslint-disable-next-line
  useEffect(() => setMounted(true), []);

  // Do not render icon on first paint to avoid hydration mismatch with next-themes
  if (!mounted) {
    return <button className="dark-mode-toggle" aria-label="Toggle theme" />;
  }

  const isDark = resolvedTheme === "dark";
  return (
    <button
      className="dark-mode-toggle"
      aria-label="Toggle theme"
      onClick={() => setTheme(isDark ? "light" : "dark")}
    >
      <svg
        width="2rem"
        height="2rem"
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 496 496"
        style={{
          transform: isDark ? "rotate(180deg)" : "rotate(0deg)",
          transition: "transform 0.5s ease-in-out",
        }}
      >
        <path fill="currentColor" d={SUN_MOON_PATH} transform="translate(-8 -8)" />
      </svg>
    </button>
  );
}
