import localFont from "next/font/local";

const latinModernRoman = localFont({
  src: [
    {
      path: "../public/fonts/lmroman-normal.woff",
      weight: "normal",
      style: "normal",
    },
    {
      path: "../public/fonts/lmroman-italic.woff",
      weight: "normal",
      style: "italic",
    },
    {
      path: "../public/fonts/lmroman-bold.woff",
      weight: "bold",
      style: "normal",
    },
    {
      path: "../public/fonts/lmroman-bolditalic.woff",
      weight: "bold",
      style: "italic",
    },
  ],
  variable: "--font-lmroman",
  display: "swap",
});

const latinModernMono = localFont({
  src: [
    {
      path: "../public/fonts/lmmono-normal.woff",
      weight: "normal",
      style: "normal",
    },
    {
      path: "../public/fonts/lmmono-italic.woff",
      weight: "normal",
      style: "italic",
    },
    {
      path: "../public/fonts/lmmono-bold.woff",
      weight: "bold",
      style: "normal",
    },
    {
      path: "../public/fonts/lmmono-boldoblique.woff",
      weight: "bold",
      style: "italic",
    },
  ],
  variable: "--font-lmmono",
  display: "swap",
});

export const siteFontClassName = `${latinModernRoman.variable} ${latinModernMono.variable}`;
