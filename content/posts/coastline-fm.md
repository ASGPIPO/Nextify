---
title: 海岸线电台
date: "2026-12-21"
tags: [音乐, 交互]
categories: [示例]
description: 切换三个海岸频道，点亮五条音轨，在天空录下自己的旋律。
---

~~~ui 海岸线电台 · 可以演奏的像素风景
<style>
  body {
    --paper: #f8f5eb;
    --ink: #232737;
    --muted: #636254;
    --accent: #e7512e;
    --line: #d5d0bf;
    --mono: "SFMono-Regular", Consolas, "Liberation Mono", monospace;
    background: var(--paper);
    color: var(--ink);
    color-scheme: light;
    font: 14px/1.45 system-ui, sans-serif;
    padding: clamp(10px, 2vw, 24px);
    user-select: none;
  }
  button, button[aria-pressed] {
    border: 0;
    background: none;
    padding: 0;
    min-height: 0;
    color: inherit;
    border-radius: 5px;
    touch-action: manipulation;
  }
  button:hover { color: var(--accent) }
  button:focus-visible, input:focus-visible { outline: 2px solid #1574b2; outline-offset: 2px }
  svg { display: block; width: 1.32em; height: 1.32em; fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round }
  header, nav, .tools, .transport, .actions, .tempo, .volume, button, .station, footer {
    display: flex;
    align-items: center;
    gap: 9px;
  }
  header { margin-bottom: clamp(14px, 2.1vw, 24px); gap: 13px }
  .logo { height: 40px; width: 40px; fill: var(--accent); stroke: none }
  .brand { font-size: clamp(19px, 2.6vw, 26px); font-weight: 900; letter-spacing: .04em }
  .latin { font: italic 900 clamp(13px, 1.8vw, 18px)/1 Arial, sans-serif; letter-spacing: -.05em }
  .rule { flex: 1; height: 11px; background: repeating-linear-gradient(var(--ink) 0 1px, transparent 1px 5px); margin-inline: 1vw }
  .station { font: bold 12px var(--mono); gap: 6px }
  .station b { font-size: 22px; letter-spacing: -.06em }
  #meter { display: flex; gap: 2px; align-items: center; height: 24px; margin-right: 6px }
  #meter i { width: 3px; background: var(--accent); border-radius: 1px }
  .sleeve { position: relative }
  #scene {
    display: block;
    position: relative;
    isolation: isolate;
    width: 100%;
    height: clamp(266px, 36vw, 402px);
    background: #403c6c;
    overflow: hidden;
    border-radius: 14px;
    color: #fff8df;
    text-align: left;
    cursor: crosshair;
  }
  #scene canvas { width: 100%; height: 100%; display: block; image-rendering: pixelated }
  #scene::after {
    content: ""; position: absolute; inset: 0;
    background: linear-gradient(115deg, #22194785, transparent 48%), repeating-linear-gradient(transparent 0 2px, #17143c0a 2px 3px);
    pointer-events: none;
  }
  .cover, .clock, .hint { position: absolute; z-index: 1; pointer-events: none; text-shadow: 0 1px 5px #241b4840 }
  .cover { top: 12%; left: 5% }
  .number, .clock { font: bold clamp(11px, 1.4vw, 14px) var(--mono); letter-spacing: .1em }
  .number { display: flex; gap: 10px; align-items: center }
  .number::before { content: ""; width: 24px; height: 2px; background: currentColor }
  #name { display: block; font-size: clamp(29px, 6.15vw, 68px); line-height: 1.2; font-weight: 900; margin-block: .15em; letter-spacing: .03em }
  #sub { font: italic 500 clamp(17px, 2.7vw, 30px)/1 Georgia, "Times New Roman", serif }
  .clock { top: 8%; right: 3.5% }
  .hint { right: 2.6%; bottom: 4%; display: flex; gap: 7px; align-items: center; font-size: 12px; letter-spacing: .08em }
  #record { position: absolute; left: 2.6%; bottom: calc(4% - 6px); min-height: 30px; padding-inline: 5px; gap: 7px; color: #fff8df; font-size: 12px }
  #record::before { content: ""; width: 9px; height: 9px; border-radius: 50%; background: #ff715a }
  #record[aria-pressed=true]::before { border-radius: 1px; box-shadow: 0 0 8px #ff715a }
  #record:hover { color: #ffb692 }
  nav { gap: 3.4vw; padding: clamp(15px, 2.4vw, 27px) 0; border-bottom: 1px solid var(--line) }
  #play {
    width: clamp(46px, 5.7vw, 62px);
    aspect-ratio: 1;
    background: var(--accent);
    color: white;
    border-radius: 50%;
    justify-content: center;
    box-shadow: inset 0 -3px #af2f202e, 0 3px 8px #78351f1c;
  }
  #play:hover { filter: brightness(1.1) }
  #play:active, .actions button:active { transform: translateY(1px) }
  #play svg { width: 49%; height: 49%; fill: currentColor; stroke: none }
  #skip svg { width: 22px; height: 22px; fill: currentColor; stroke: none }
  .transport { gap: 1.45vw }
  .tuner { flex: 1; display: grid; grid-template-columns: repeat(3, 1fr); gap: 0; border: 1px solid #cbc6b5; border-radius: 9px; overflow: hidden }
  .tuner button { justify-content: center; gap: 1px; flex-direction: column; font-weight: 650; line-height: 1.35; font-size: clamp(12px, 1.55vw, 16px); padding-block: 8px; border-radius: 0 }
  .tuner button + button { box-shadow: -1px 0 #cbc6b5 }
  .tuner small { font: 12px var(--mono); color: inherit; opacity: .8 }
  .tuner button[aria-pressed=true] { background: var(--ink); color: var(--paper) }
  .tempo, .volume { width: 15%; flex-wrap: wrap; justify-content: space-between; gap: 0; font: 600 12px var(--mono); color: var(--muted) }
  .tempo output, .volume output { font: bold 16px var(--mono); color: var(--ink) }
  .volume button { gap: 4px; min-height: 19px }
  input[type=range] { --track: #cbc6b5; min-height: 24px; accent-color: var(--accent); margin: 0 }
  .tools { margin: clamp(14px, 2vw, 22px) 0 10px; gap: 13px; flex-wrap: wrap }
  .tools strong { font-size: 17px; letter-spacing: .04em }
  #chord { font: bold 13px var(--mono); color: #aa4020 }
  .actions { margin-left: auto; gap: 1.6vw }
  .actions button { gap: 5px; font-size: 13px; min-height: 30px }
  .actions button:disabled { opacity: .38 }
  #rack { --gap: clamp(3px, .56vw, 7px); display: grid; gap: var(--gap) }
  .track { display: grid; grid-template-columns: clamp(76px, 10%, 108px) repeat(4, minmax(0, 1fr)); column-gap: calc(var(--gap) * 2.3) }
  .track > button { gap: .9vw; font-size: 14px; font-weight: 600 }
  .track > button svg { color: var(--paint); width: 21px; height: 21px; stroke-width: 2.2 }
  .track.mute button { opacity: .45 }
  .track.mute > button { text-decoration: line-through }
  .beat { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--gap); touch-action: none }
  .beat button {
    background: #e9e6dc;
    border-radius: clamp(3px, .55vw, 6px);
    height: clamp(28px, 3.15vw, 36px);
    box-shadow: inset 0 -2px #302b4210;
    justify-content: center;
  }
  .beat:nth-child(even) button { background: #dfddd4 }
  .beat button[aria-pressed=true] { background: var(--paint); box-shadow: inset 0 -3px #23183824, inset 0 1px #ffffff70 }
  .beat button[aria-pressed=true]::after { content: ""; background: #fff9eea6; width: 24%; height: 3px; border-radius: 2px }
  .beat button.recorded[aria-pressed=true]::after { width: 7px; height: 7px; background: white; border-radius: 50% }
  .beat button:hover { outline: 1px solid var(--paint) }
  .beat button.now { box-shadow: inset 0 0 0 2px var(--ink); filter: brightness(1.13) }
  footer { justify-content: space-between; gap: 5px; flex-wrap: wrap; font-size: 12px; color: var(--muted); margin-top: 15px }
  footer b { font: 600 11px var(--mono); letter-spacing: .13em }
  @media (max-width: 650px) {
    .latin, #skip, footer b { display: none }
    .station { font-size: 10px; gap: 3px }
    .station b { font-size: 17px }
    header { gap: 7px }
    .logo { width: 31px; height: 31px }
    nav { display: grid; grid-template-columns: auto 1fr 1fr; gap: 10px 14px }
    .tuner { grid-column: 2/-1 }
    .tempo, .volume { width: auto; flex-wrap: nowrap; gap: 6px; white-space: nowrap }
    .tempo { grid-column: 1/3; padding-right: 6px }
    .tempo output, .volume output { font-size: 13px; flex-shrink: 0 }
    input[type=range] { flex: 1; min-width: 0 }
    .volume span { display: none }
    .track { grid-template-columns: 48px repeat(4, minmax(0, 1fr)); column-gap: 5px }
    .track > button { gap: 4px; font-size: 12px }
    .track > button svg { width: 16px }
    .tools { gap: 7px }
    .tools strong { font-size: 15px }
    .actions { gap: 12px }
    .actions button { font-size: 12px }
    .beat button { height: 33px }
    #scene { border-radius: 9px }
    .hint { font-size: 11px }
  }
  @media (max-width: 430px) {
    #meter, .rule, #chord { display: none }
    .station { margin-left: auto }
    .track { grid-template-columns: 30px repeat(4, minmax(0, 1fr)) }
    .track > button svg { display: none }
    .track > button { color: color-mix(in srgb, var(--paint) 65%, #111) }
    #rack { --gap: 2px; row-gap: 5px }
  }
  @media (max-width: 330px) {
    .hint { font-size: 10px; letter-spacing: 0 }
    #record { font-size: 10px; padding: 0 }
    .hint svg { display: none }
    .tools strong, .actions button svg, .station span { display: none }
    .actions { width: 100%; justify-content: space-around }
    nav { gap: 8px }
    .brand { font-size: 16px }
    .clock { font-size: 10px }
    .track { column-gap: 3px }
    .tuner button { font-size: 11px }
    #play { width: 37px }
  }
</style>
<header>
  <svg viewBox="0 0 40 40" class="logo" aria-hidden="true">
    <circle cx="20" cy="20" r="20"/>
    <path stroke="var(--paper)" stroke-width="2.8" d="M0 19h8l3-6 4 14 5-21 4 25 5-17 3 5h8M2 24h6m24 0h6" fill="none"/>
  </svg>
  <strong class="brand">海岸线电台</strong><span class="latin">COASTLINE FM</span>
  <span class="rule"></span>
  <div class="station"><span id="meter" aria-hidden="true"></span><span>FM</span> <b id="freq"></b> MHz</div>
</header>
<div class="sleeve">
<button id="scene" aria-label="点按风景演奏，越靠右音调越高">
  <canvas></canvas>
  <span class="cover">
    <span class="number" id="channel"></span>
    <strong id="name"></strong>
    <span id="sub"></span>
  </span>
  <span id="time" class="clock"></span>
  <span class="hint"><svg viewBox="0 0 24 24"><path d="M9 4Q9 13 1 13Q9 13 9 22Q9 13 17 13Q9 13 9 4ZM18 1v7m-3.5-3.5h7"/></svg><span id="tip">点一下天空，弹一颗星</span></span>
</button>
<button id="record" aria-pressed="false">录入旋律</button>
</div>
<nav aria-label="电台控制">
  <div class="transport">
    <button id="play" aria-label="播放"><svg viewBox="0 0 24 24"><path id="symbol" d="M6 3 21 12 6 21Z"/></svg></button>
    <button id="skip" aria-label="下一个频道"><svg viewBox="0 0 24 24"><path d="M4 4 16 12 4 20ZM17 4h3v16h-3z"/></svg></button>
  </div>
  <div class="tabs tuner" data-bind="station" aria-label="频道"></div>
  <label class="tempo">BPM <output data-bind="tempo"></output><input type="range" min="60" max="144" data-bind="tempo" aria-label="每分钟拍数"></label>
  <div class="volume">
    <button id="mute" aria-label="静音"><svg viewBox="0 0 24 24"><path d="M2 9h5l5-5v16l-5-5H2z"/><path id="wave"/></svg><span>VOL</span></button>
    <output data-bind="volume"></output><input type="range" min="0" max="100" data-bind="volume" aria-label="音量">
  </div>
</nav>
<div class="tools">
  <strong>节拍编辑器</strong><span id="chord"></span>
  <div class="actions">
    <button id="remix"><svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="4"/><path stroke-width="3" d="M8 8h.1M16 16h.1M12 12h.1"/></svg>变奏</button>
    <button id="undo"><svg viewBox="0 0 24 24"><path d="M9 4 3 10l6 6M3 10h11q7 0 7 9"/></svg>撤销</button>
    <button id="reset"><svg viewBox="0 0 24 24"><path d="M3 4v6h6M3 10a9 9 0 1 1 1 7"/></svg>复原</button>
  </div>
</div>
<div id="rack"></div>
<footer><span id="help" role="status">点亮或划过格子编曲，点乐器名静音。</span><b>5 TRACKS / 16 STEPS</b></footer>
<script>
const $ = id => document.getElementById(id)
const stations = [
  {
    name: "落日特快", sub: "Sunset Express", freq: "89.4", time: "18:42", tempo: 94,
    sky: ["#46407f", "#be668f", "#ff8566", "#ffcc79"], sun: "#fff6ae",
    cloud: ["#98517e", "#ef7979", "#ffba7b"], hills: ["#e07a70", "#ac5a75", "#60416b", "#352e56"],
    sea: ["#ff9a6a", "#a45d7b", "#504675"], light: "#ffdf85", car: "#ffdc9e", stripe: "#d84a3e",
    score: ["1001001010100100", "1000001001000010", "1001000010110010", "0010001000100010", "1000001010000100"],
    chords: [[41,57,60,64,67], [40,55,59,62,67], [38,53,57,60,64], [43,53,57,59,64]],
    names: ["Fmaj9", "Em7", "Dm9", "G13"], notes: [72,76,79,81,84,88]
  },
  {
    name: "雨夜港湾", sub: "Midnight Harbor", freq: "94.7", time: "23:17", tempo: 76,
    sky: ["#0d133a", "#282662", "#5c4f98", "#eb80ab"], sun: "#d2ebff",
    cloud: ["#181945", "#3e357e", "#9973b0"], hills: ["#68508e", "#443c80", "#232451", "#101335"],
    sea: ["#906298", "#283870", "#151839"], light: "#65e5fc", car: "#839ec6", stripe: "#3555ae",
    score: ["1000010000100100", "1000000010010000", "1000001010000100", "0001001000110010", "1000000110000010"],
    chords: [[37,52,56,59,63], [33,52,56,59,61], [40,51,56,59,66], [35,54,57,61,63]],
    names: ["C♯m9", "Amaj9", "Emaj9", "B9"], notes: [68,71,73,75,78,80]
  },
  {
    name: "晨雾海岸", sub: "First Light", freq: "102.6", time: "06:08", tempo: 116,
    sky: ["#3983ae", "#7ec8ce", "#ffcfb2", "#ffedb7"], sun: "#ffffdc",
    cloud: ["#98c5d5", "#ffdad0", "#fff7ce"], hills: ["#d8ac9e", "#989aab", "#517997", "#254760"],
    sea: ["#95e0cc", "#4aabb8", "#28668e"], light: "#fffbc0", car: "#fff4cb", stripe: "#168b96",
    score: ["1010010010100011", "1001000010010010", "1010001010100100", "1010101010101110", "1000100010001010"],
    chords: [[38,54,57,61,64], [42,52,57,61,64], [43,54,57,59,62], [45,55,59,61,64]],
    names: ["Dmaj9", "F♯m7", "Gmaj9", "A9"], notes: [69,71,74,76,78,81]
  }
]
const tracks = [
  ["星琴", "#ee6945", "M4 17V7m5 14V3m6 14V7m5 7v-4"],
  ["和弦", "#e8a432", "M2 5h20v14H2zM7 5v8m5-8v8m5-8v8"],
  ["贝斯", "#4ca792", "M2 12h3l3-9 6 18 3-9h5"],
  ["踩镲", "#598dce", "M3 8h18M5 12h14M12 4v16m-4 0h8"],
  ["底鼓", "#9a78bc", "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0"]
]
const initial = preset => ({
  pads: preset.score.map(line => [...line].map(Number)),
  muted: tracks.map(() => false)
})
const mixes = stations.map(p => ({ ...initial(p), history: [], tempo: p.tempo }))
let index, preset, mix, volume, lastVolume = 65

const canvas = document.querySelector("canvas")
const view = canvas.getContext("2d")
const layer = () => document.createElement("canvas").getContext("2d")
const coast = layer(), bridge = layer(), train = layer()
const motion = matchMedia("(prefers-reduced-motion: reduce)")
let width, ctx, seed, lights, ripples, stars = [], travel = 0
const random = () => (seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296
const int = n => Math.floor(random() * n)
const rect = (x, y, w, h, color) => {
  ctx.fillStyle = color
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
}
function line(x, y, endX, endY, color) {
  const length = Math.max(1, Math.abs(endX - x), Math.abs(endY - y))
  for (let i = 0; i <= length; i++) rect(x + i * (endX - x) / length, y + i * (endY - y) / length, 1, 1, color)
}
function gradient(y, height, colors) {
  const fill = ctx.createLinearGradient(0, y, 0, y + height)
  colors.forEach((c, i) => fill.addColorStop(i / (colors.length - 1), c))
  rect(0, y, width, height, fill)
}
function sky() {
  const { sun, cloud, hills } = preset
  const night = index === 1
  const x = Math.round(width * (width > 420 ? .68 : .73))
  const y = [104, 65, 120][index], radius = night ? 17 : Math.min(45, Math.floor(width * .11))
  gradient(0, 158, preset.sky)
  const glow = ctx.createRadialGradient(x, y, 0, x, y, radius * 3)
  glow.addColorStop(0, sun + "ce")
  glow.addColorStop(.4, sun + "46")
  glow.addColorStop(1, sun + "00")
  rect(0, 0, width, 158, glow)
  for (let i = 0; i < width * (night ? .65 : .08); i++) {
    const sx = int(width), sy = int(76)
    rect(sx, sy, 1, 1, sun + "a0")
    if (i % 16 === 0) {
      rect(sx - 1, sy, 3, 1, "#ffffff99")
      rect(sx, sy - 1, 1, 3, "#ffffff99")
    }
  }
  for (let j = -radius; j <= radius; j++) {
    const r = Math.round(Math.sqrt(radius ** 2 - j ** 2))
    rect(x - r, y + j, 2 * r + 1, 1, sun)
  }
  for (let i = 0; i < width / 21; i++) {
    const a = int(width), b = 14 + int(118)
    const size = 12 + int(65)
    const tall = Math.abs(a - x) < radius * 1.5 ? 2 : 4 + int(16)
    ctx.globalAlpha = .36 + random() * .58
    for (let j = 0; j < 24; j++) {
      const dx = int(size)
      const h = 1 + int(tall * Math.sin(Math.PI * dx / size))
      rect(a + dx, b - h, 4 + int(18), h, cloud[b > 96 ? 1 : 0])
      rect(a + dx - 4, b, 2 + int(23), 1 + int(2), cloud[1])
    }
    rect(a - 10, b + 2, size + 20, 1, cloud[2])
    rect(a - 23, b + 5, int(size), 1, cloud[2])
    ctx.globalAlpha = 1
  }
  if (!night) {
    line(width * .46, 58, width * .63, 18, "#fff3dd94")
    rect(width * .63, 18, 3, 1, "#fffef5")
    for (let i = 0; i < 7; i++) {
      const bx = width * .4 + int(width * .14), by = 73 + int(27)
      line(bx - 3, by - 1, bx, by + 1, hills[3])
      line(bx, by + 1, bx + 3, by - 2, hills[3])
    }
  }
  for (let k = 0; k < 3; k++) {
    let drift = 0
    for (let i = 0; i < width; i++) {
      drift = drift * .96 + (random() - .5) * 2.2
      const d = Math.abs(i - x) / width
      const h = 23 - 10 * k + 59 * d + drift + 7 * Math.sin(i / 30 + 8 * k) + 3 * Math.sin(i / 8) + 5 * Math.cos(i / 57 + k)
      rect(i, 158 - h, 1, h, hills[k])
    }
  }
  gradient(158, 90, preset.sea)
  for (let i = 0; i < width * 2.7; i++) {
    const a = int(width), b = 158 + int(76)
    rect(a, b, 2 + int(15), 1, random() < .48 ? hills[3] + "53" : sun + "48")
  }
  for (let i = 0; i < 235; i++) {
    const y = int(58), a = x + (random() - random()) * (21 + y * .8)
    rect(a - 6, 158 + y, 2 + int(16), 1, sun + (i % 3 ? "a0" : "55"))
  }
}
function city() {
  const { hills, light, sun } = preset
  const night = index === 1
  const ink = hills[3]
  const tower = Math.floor(width * .85)
  for (let k = 0; k < 2; k++) {
    for (let a = -2; a < width;) {
      const w = 3 + int(8 + 8 * k)
      const distance = Math.abs(a / width - .65)
      const h = Math.round(3 + random() * (distance < .115 ? 4 : 14 + 36 * Math.abs(Math.cos(a / width * 7 - .1))) * (index === 2 ? .52 : 1))
      const top = 158 - h + k * 3
      const wall = hills[k + 2]
      if (k && distance < .14) { a += w; continue }
      rect(a, top, w, h, wall)
      if (h > 12) {
        rect(a + 2, top - 2, w / 2, 2, wall)
        rect(a + 3, top - int(8), 1, 8, wall)
        rect(a > width * .68 ? a : a + w - 2, top, 2, h, preset.cloud[1] + "8f")
      }
      const color = night && int(3) === 0 ? "#ff90bd" : light
      for (let b = top + 2; b < 157; b += 3) {
        for (let j = 2; j < w - 1; j += 3) {
          if (int(4) === 0) {
            rect(a + j, b, 1 + int(2), 1, color)
            if (!int(6)) lights.push([a + j, b, int(5)])
          } else rect(a + j, b, 2, 1, "#10123939")
        }
      }
      if (night && w > 9 && h > 11) rect(a + 2, top, w - 4, 1, color)
      for (let j = 0; j < 13; j++) rect(a + int(w) - 2, 161 + int(h + 8), int(w), 1, int(3) ? wall + "75" : color + "82")
      a += w + int(3)
    }
  }
  for (const side of [-1, 1]) {
    const edge = y => tower + side * Math.round(1 + (y - 65) ** 2 / 510)
    for (let y = 65; y < 144; y += 6) {
      const color = y < 114 && y % 12 === 5 ? preset.car : ink
      line(edge(y), y, edge(y + 6), y + 6, ink)
      line(edge(y), y, edge(y + 6) - side * 3, y + 6, color)
      line(edge(y) - side * 2, y, edge(y + 6), y + 6, ink)
      rect(edge(y) - side, y, 2, 1, ink)
    }
  }
  rect(tower, 40, 1, 27, ink)
  for (let j = 0; j < 4; j++) rect(tower - 1, 47 + j * 5, 3, 3, j % 2 ? ink : sun)
  for (const y of [69, 91, 110]) {
    rect(tower - 6, y, 13, 4, ink)
    rect(tower - 5, y + 1, 11, 1, light)
  }
  rect(tower - 1, 39, 3, 2, "#ff5347")
  lights.push([tower, 39, 4])
  for (let i = 0; i < width * .32; i++) ripples.push([int(width), 162 + int(47), int(9) + 1])
  for (const x of [width * .34, width * .773]) {
    const y = 166 + int(10)
    rect(x - 7, y, 17, 2, ink)
    rect(x - 4, y - 2, 9, 2, ink)
    rect(x, y - 7, 1, 6, ink)
    rect(x + 2, y - 2, 2, 1, light)
    rect(x - 6, y + 3, 14, 1, sun + "99")
  }
}
const rail = "#201e38"
function rails() {
  rect(0, 220, width, 36, rail)
  rect(0, 219, width, 1, preset.light)
  rect(0, 224, width, 2, preset.hills[3])
  for (let x = 0; x < width; x += 10) rect(x, 221, 5, 2, "#514262")
  const span = Math.round(width * .44)
  for (let x = Math.round(width * .095) - span; x < width; x += span) {
    for (let j = 0; j <= span; j++) {
      const sag = Math.round(Math.sin(j / span * Math.PI) * 17)
      rect(x + j, 134 + sag, 1, 1, rail)
      rect(x + j, 166, 1, 1, rail)
      if (j % 34 === 0) rect(x + j, 134 + sag, 1, 32 - sag, rail + "9c")
    }
    rect(x, 125, 4, 102, rail)
    rect(x + 1, 126, 1, 89, "#4b3d58")
    for (const y of [132, 141, 165]) {
      rect(x - 6, y, 21, 2, rail)
      line(x + 3, y + 9, x + 13, y, rail)
      rect(x + 11, y - 3, 3, 3, rail)
    }
    rect(x - 2, 155, 8, 11, rail)
    rect(x - 1, 156, 3, 9, "#45405c")
  }
  const pole = Math.round(.93 * width)
  rect(pole, 158, 3, 68, rail)
  rect(pole - 3, 147, 9, 17, rail)
  rect(pole - 2, 145, 7, 19, rail)
  rect(pole, 149, 3, 3, "#ff674f")
  for (let i = 0; i < width * .7; i++) {
    const x = int(width), y = 231 - int(10 + 14 * Math.cos(x / 45) ** 8)
    const color = i % 3 ? "#14172b" : "#282442"
    line(x, y + 2, x + int(10), 234, color)
    for (let j = 0; j < 8; j++) rect(x + int(10), y + int(9), 1 + int(4), 2 + int(3), color)
  }
  rect(0, 233, width, 23, "#14172b")
}
function car(x, front, night) {
  const { car, stripe, light } = preset
  rect(x + 2, 186, 125, 31, rail)
  rect(x - 2, 192, 7, 20, rail)
  rect(x + 6, 183, 111, 4, "#564760")
  for (let j = 0; j < 3; j++) {
    rect(x + 12 + 36 * j, 181, 22, 4, rail)
    rect(x + 13 + 36 * j, 181, 20, 1, "#ada2a0")
  }
  line(x + 75, 183, x + 63, 174, rail)
  line(x + 63, 174, x + 76, 166, rail)
  rect(x + 68, 166, 17, 2, rail)
  rect(x + 3, 186, 121, 2, car)
  rect(x + 2, 188, 124, 24, car)
  rect(x + 2, 189, 124, 3, stripe)
  rect(x + 2, 204, 124, 6, stripe)
  rect(x + 2, 211, 124, 2, "#806077")
  for (const offset of [9, 48, 87]) {
    const a = x + offset
    rect(a, 191, 12, 21, "#675269")
    rect(a + 1, 192, 10, 19, car)
    rect(a + 5, 192, 1, 19, "#8d6e75")
    rect(a, 204, 12, 5, stripe)
    rect(a + 2, 194, 3, 8, rail)
    rect(a + 7, 194, 3, 8, rail)
    if (front && offset === 87) break
    for (const b of [a + 14, a + 25]) {
      rect(b, 193, 10, 10, rail)
      rect(b + 1, 194, 8, 7, int(4) ? light : "#676384")
      rect(b + 1, 194, 8, 2, "#fffbed9c")
      if (int(4)) {
        const p = b + 2 + int(4)
        rect(p, 197 + int(2), 3, 3, "#633f55")
        rect(p - 1, 200, 5, 2, "#493955")
      }
    }
  }
  for (const b of [12, 98]) {
    rect(x + b, 216, 17, 3, rail)
    rect(x + b, 214, 14, 1, "#56506a")
  }
  if (front) {
    rect(x + 103, 188, 23, 16, rail)
    rect(x + 105, 193, 10, 9, "#79627e")
    rect(x + 117, 193, 9, 9, night ? "#7186c6" : "#ed9267")
    rect(x + 109, 190, 10, 2, light)
    rect(x + 118, 205, 7, 3, "#fffee1")
    rect(x + 119, 213, 8, 4, rail)
  }
}
function paint() {
  if (!canvas.clientHeight) return
  width = Math.max(200, Math.round(256 * canvas.clientWidth / canvas.clientHeight))
  canvas.width = width
  canvas.height = 256
  seed = 17 + index * 182
  lights = []
  ripples = []
  stars = []
  for (const c of [coast, bridge, train]) {
    c.canvas.width = c === train ? 130 * 5 : width
    c.canvas.height = 256
  }
  ctx = coast
  sky()
  city()
  ctx = bridge
  rails()
  ctx = train
  for (let i = 0; i < 5; i++) car(i * 130, i === 4, index === 1)
  travel = width * .61
}

let previous = 0, playing = false, recording = false, column = -1, struck = [], pulse = 0
function frame(now) {
  requestAnimationFrame(frame)
  if (playing) {
    while (queue.length && queue[0].at <= audio.currentTime) {
      const { step, active, chord } = queue.shift()
      highlight(step, chord)
      if (active[0]?.note) stars.push({ ...active[0], time: now })
      struck = active
      pulse = now
    }
  }
  if (now - previous < 32 || (motion.matches && !stars.length && !playing && previous)) return
  const delta = Math.min(80, now - previous)
  previous = now
  ctx = view
  ctx.drawImage(coast.canvas, 0, 0)
  const t = motion.matches ? 0 : now / 1000
  for (const [x, y, w] of ripples) {
    if (Math.sin(x * y + t * 4) > .6) rect(x + Math.sin(y + t) * 4, y, w, 1, preset.sun + "aa")
  }
  if (playing && !motion.matches) {
    ctx.globalAlpha = Math.max(0, 1 - (now - pulse) / 380)
    for (const [x, y, track] of lights) {
      if (!struck[track]) continue
      rect(x - 1, y - 1, 4, 3, preset.light + "64")
      rect(x, y, 2, 1, "#ffffff")
      rect(x, 165 + y % 25, 6, 1, preset.light)
    }
    ctx.globalAlpha = 1
  }
  if (!motion.matches && playing) travel = (travel + delta * mix.tempo * .00056) % (width + 650)
  ctx.drawImage(train.canvas, Math.round(travel) - 650, 0)
  ctx.drawImage(bridge.canvas, 0, 0)
  if (index === 1) {
    for (let i = 1; i < width * .42; i++) {
      const y = (i * 187.3 + t * (100 + i % 90)) % 245
      const x = ((i * 97.1 - y * .16) % width + width) % width
      line(x, y, x - 1, y + 5 + i % 6, "#cbebff59")
    }
  }
  let last
  for (const point of mix.pads[0]) {
    if (!point?.note || mix.muted[0]) continue
    const x = width * point.ratio
    if (last) line(last.x, last.y, x, point.y, "#fffde46b")
    rect(x - 2, point.y, 5, 1, "#fffde4")
    rect(x, point.y - 2, 1, 5, "#fffde4")
    last = { x, y: point.y }
  }
  stars = stars.filter(s => now - s.time < 870)
  for (const { ratio, y, time } of stars) {
    const x = ratio * width
    const age = Math.max(0, (now - time) / 870)
    ctx.globalAlpha = 1 - age
    const r = Math.ceil((1 - age) * 9)
    rect(x - r, y, r * 2 + 1, 1, "#fffde4")
    rect(x, y - r, 1, r * 2 + 1, "#fffde4")
    if (!motion.matches) {
      for (let j = 0; j < 13; j++) {
        const length = (18 + 8 * (j % 3)) * Math.sqrt(age)
        rect(x + Math.cos(j * 2.4) * length, y + Math.sin(j * 2.4) * length + 10 * age, 2, 2, preset.sun)
      }
    }
    ctx.globalAlpha = 1
  }
  if (motion.matches) return
  if (playing) analyser.getByteFrequencyData(spectrum)
  meter.forEach((bar, i) => {
    const level = playing ? spectrum[i * 3 + 1] / 255 : 0
    bar.style.height = (playing ? 3 + 22 * level : rest[i]) + "px"
  })
}

let audio, output, bus, echo, analyser, spectrum, noise, timer, next, tick = 0, queue = []
function openAudio() {
  if (!window.AudioContext) {
    $("help").textContent = "当前浏览器不支持 Web Audio，仍可编辑节拍。"
    return false
  }
  if (!audio) {
    audio = new AudioContext()
    output = audio.createGain()
    output.gain.value = volume / 100
    analyser = audio.createAnalyser()
    analyser.fftSize = 1024
    spectrum = new Uint8Array(analyser.frequencyBinCount)
    output.connect(analyser).connect(audio.destination)
    noise = audio.createBuffer(1, audio.sampleRate / 4, audio.sampleRate)
    const samples = noise.getChannelData(0)
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
    newBus()
  }
  if (audio.state !== "running") audio.resume()
  return true
}
function newBus() {
  if (bus) {
    const old = bus, oldEcho = echo
    old.gain.setTargetAtTime(0, audio.currentTime, .009)
    setTimeout(() => {
      oldEcho.disconnect()
      old.disconnect()
    }, 85)
  }
  bus = audio.createGain()
  bus.connect(output)
  echo = audio.createDelay()
  echo.delayTime.value = 30 / mix.tempo
  const feedback = audio.createGain()
  feedback.gain.value = .23
  echo.connect(feedback).connect(echo)
  feedback.connect(bus)
}
function playVoice(source, at, level, duration, delay = false, attack = .006) {
  const env = audio.createGain()
  env.gain.setValueAtTime(0, at)
  env.gain.linearRampToValueAtTime(level, at + attack)
  env.gain.exponentialRampToValueAtTime(.0001, at + duration)
  source.connect(env).connect(bus)
  if (delay) env.connect(echo)
  source.start(at)
  source.stop(at + duration + .01)
}
function note(midi, at, level, duration, type = "sine", delay = false, attack) {
  const source = audio.createOscillator()
  source.type = type
  source.frequency.value = 440 * 2 ** ((midi - 69) / 12)
  playVoice(source, at, level, duration, delay, attack)
}
function chime(key, at) {
  note(key, at, .135, 1.8, "sine", true)
  note(key + 12, at, .04, .68)
  note(key + 19, at, .019, .26)
}
function sound(track, step, chord, at) {
  const voicing = preset.chords[chord]
  if (track === 0) {
    const sequence = [1, 2, 4, 3, 1, 0, 2, 3, 4, 5, 2, 1, 0, 2, 1, 3]
    chime(mix.pads[0][step]?.note ?? preset.notes[(sequence[step] + chord) % 6], at)
  } else if (track === 1) {
    voicing.slice(1).forEach((key, i) => {
      note(key, at + i * .024, .065, 3.3, "sine", true, .038)
      note(key + 12, at + i * .024, .014, .78, "triangle")
    })
  } else if (track === 2) {
    const key = voicing[0] + (step % 4 === 2 ? 7 : 0)
    note(key, at, .21, 1.3)
    note(key + 12, at, .056, .58, "triangle")
  } else if (track === 3) {
    const source = audio.createBufferSource()
    source.buffer = noise
    const filter = audio.createBiquadFilter()
    filter.type = "highpass"
    filter.frequency.value = 6500
    const env = audio.createGain()
    env.gain.setValueAtTime(step % 2 ? .045 : .09, at)
    env.gain.exponentialRampToValueAtTime(.0001, at + .16)
    source.connect(filter).connect(env).connect(bus)
    source.start(at)
  } else {
    const kick = audio.createOscillator()
    kick.frequency.setValueAtTime(138, at)
    kick.frequency.exponentialRampToValueAtTime(43, at + .11)
    playVoice(kick, at, .39, .57, false, .003)
  }
}
function schedule() {
  if (next < audio.currentTime) next = audio.currentTime + .01
  while (next < audio.currentTime + .07) {
    const step = tick % 16
    const chord = Math.floor(tick / 8) % 4
    const active = mix.pads.map((row, i) => !mix.muted[i] && row[step])
    active.forEach((on, i) => { if (on) sound(i, step, chord, next) })
    queue.push({ step, active, chord, at: next })
    next += 30 / mix.tempo
    tick++
  }
}
function toggle() {
  if (!openAudio()) return
  playing = !playing
  if (playing) {
    next = audio.currentTime + .02
    schedule()
    timer = setInterval(schedule, 25)
  } else {
    record(false)
    clearInterval(timer)
    tick -= queue.length
    queue = []
    newBus()
    highlight(-1)
  }
  $("play").setAttribute("aria-label", playing ? "暂停" : "播放")
  $("symbol").setAttribute("d", playing ? "M5 4h5v16H5zM14 4h5v16h-5z" : "M6 3 21 12 6 21Z")
}
$("play").onclick = toggle
function record(on) {
  recording = on
  $("record").textContent = on ? "结束录入" : "录入旋律"
  $("record").setAttribute("aria-pressed", on)
  $("tip").textContent = on ? "点天空写入，越右音越高" : "点一下天空，弹一颗星"
}
$("record").onclick = () => {
  if (!playing) toggle()
  if (playing) record(!recording)
}
document.addEventListener("visibilitychange", () => { if (document.hidden && playing) toggle() })
$("scene").onclick = event => {
  const bounds = canvas.getBoundingClientRect()
  const ratio = event.detail ? (event.clientX - bounds.left) / bounds.width : .65
  const y = event.detail ? (event.clientY - bounds.top) / bounds.height : .27
  const low = preset.notes.map(key => key - 12).filter(key => key < preset.notes[0])
  const scale = low.concat(preset.notes)
  const n = Math.min(scale.length - 1, Math.max(0, Math.floor(ratio * scale.length)))
  const point = { ratio, y: y * 256, note: scale[n] }
  stars.push({ ...point, time: performance.now() })
  if (openAudio()) chime(point.note, audio.currentTime)
  if (recording) {
    save()
    mix.muted[0] = false
    mix.pads[0][Math.max(0, column)] = point
    update()
  }
}

function save() {
  mix.history.push({ pads: mix.pads.map(row => row.slice()), muted: mix.muted.slice() })
  if (mix.history.length > 48) mix.history.shift()
  $("undo").disabled = false
}
function update() {
  previous = 0
  rows.forEach(({ row, label, pads }, i) => {
    row.classList.toggle("mute", mix.muted[i])
    label.setAttribute("aria-pressed", !mix.muted[i])
    pads.forEach((pad, step) => mark(pad, mix.pads[i][step]))
  })
  $("undo").disabled = !mix.history.length
}
function mark(pad, value) {
  pad.setAttribute("aria-pressed", !!value)
  pad.classList.toggle("recorded", !!value?.note)
}
function highlight(step, chord = 0) {
  for (const { pads } of rows) {
    pads[column]?.classList.remove("now")
    pads[step]?.classList.add("now")
  }
  column = step
  $("chord").textContent = preset.names[chord]
}
function edit(i, step, value) {
  if (mix.pads[i][step] === value) return
  mix.pads[i][step] = value
  previous = 0
  mark(rows[i].pads[step], value)
  if (value && !mix.muted[i] && !playing && openAudio()) sound(i, step, Math.floor(step / 8), audio.currentTime)
}
const rows = tracks.map(([name, color, path], i) => {
  const row = document.createElement("div")
  row.className = "track"
  row.style.setProperty("--paint", color)
  row.innerHTML = '<button><svg viewBox="0 0 24 24"><path d="' + path + '"/></svg>' + name + '</button>' + '<div class="beat"></div>'.repeat(4)
  $("rack").append(row)
  const label = row.firstChild
  label.title = "开关" + name
  label.onclick = () => {
    save()
    mix.muted[i] = !mix.muted[i]
    update()
  }
  const pads = Array.from({ length: 16 }, (_, step) => {
    const pad = document.createElement("button")
    pad.setAttribute("aria-label", name + " 第 " + (step + 1) + " 步")
    pad.tabIndex = step ? -1 : 0
    pad.dataset.step = step
    pad.dataset.track = i
    pad.onclick = event => {
      if (event.detail) return
      save()
      edit(i, step, mix.pads[i][step] ? 0 : 1)
    }
    pad.onkeydown = event => {
      const move = { ArrowLeft: [i, step - 1], ArrowRight: [i, step + 1], ArrowUp: [i - 1, step], ArrowDown: [i + 1, step] }[event.key]
      if (!move) return
      event.preventDefault()
      const nextRow = rows[(move[0] + rows.length) % rows.length]
      const target = nextRow.pads[(move[1] + 16) % 16]
      nextRow.pads.forEach(p => p.tabIndex = p === target ? 0 : -1)
      target.focus()
    }
    row.children[1 + Math.floor(step / 4)].append(pad)
    return pad
  })
  return { row, label, pads }
})
const rack = $("rack")
let stroke
rack.onpointerdown = event => {
  const { track, step } = event.target.dataset
  if (step === undefined || event.button || !event.isPrimary) return
  rack.setPointerCapture(event.pointerId)
  save()
  stroke = { track, step: +step, value: mix.pads[track][step] ? 0 : 1 }
  edit(+track, +step, stroke.value)
}
rack.onpointermove = event => {
  if (!stroke || !rack.hasPointerCapture(event.pointerId)) return
  const pad = document.elementFromPoint(event.clientX, event.clientY)
  if (pad?.dataset.track !== stroke.track) return
  const end = +pad.dataset.step
  while (stroke.step !== end) {
    stroke.step += Math.sign(end - stroke.step)
    edit(+stroke.track, stroke.step, stroke.value)
  }
}
rack.onlostpointercapture = () => stroke = null
$("undo").onclick = () => {
  Object.assign(mix, mix.history.pop())
  update()
}
$("reset").onclick = () => {
  save()
  Object.assign(mix, initial(preset))
  update()
}
$("remix").onclick = () => {
  save()
  mix.pads.forEach((line, i) => {
    const rotated = line.slice()
    for (let j = 0; j < 16; j += 4) {
      const offset = Math.random() < .5 ? 0 : 1 + Math.floor(Math.random() * 3)
      for (let k = 0; k < 4; k++) rotated[j + k] = line[j + (k + offset) % 4]
    }
    if (!i || i === 4) rotated[0] ||= 1
    mix.pads[i] = rotated
  })
  update()
}

const rest = [6, 12, 22, 14, 7, 18, 24, 12, 7]
const meter = rest.map(h => {
  const bar = document.createElement("i")
  bar.style.height = h + "px"
  $("meter").append(bar)
  return bar
})
document.querySelector(".tuner").innerHTML = stations.map((p, i) =>
  '<button value="' + i + '">' + p.name + '<small>' + p.freq + '</small></button>'
).join("")
const set = ui.bind({ station: 0, tempo: stations[0].tempo, volume: lastVolume }, (state, change) => {
  if (volume !== state.volume) {
    volume = state.volume
    if (volume) lastVolume = volume
    $("wave").setAttribute("d", volume ? "M16 8q4 4 0 8m3-11q7 7 0 14" : "M16 9l6 6m0-6-6 6")
    $("mute").setAttribute("aria-label", volume ? "静音" : "取消静音")
    if (audio) output.gain.setTargetAtTime(volume / 100, audio.currentTime, .012)
  }
  if (index !== state.station) {
    record(false)
    index = state.station
    preset = stations[index]
    mix = mixes[index]
    for (const key of ["freq", "name", "sub", "time"]) $(key).textContent = preset[key]
    $("channel").textContent = "CH. 0" + (index + 1)
    tick = 0
    queue = []
    if (audio) {
      newBus()
      next = audio.currentTime + .02
    }
    highlight(-1)
    update()
    paint()
    previous = 0
    change({ tempo: mix.tempo })
  } else if (mix.tempo !== state.tempo) {
    mix.tempo = state.tempo
    if (echo) echo.delayTime.setTargetAtTime(30 / mix.tempo, audio.currentTime, .04)
  }
})
$("skip").onclick = () => set({ station: (index + 1) % stations.length })
$("mute").onclick = () => set({ volume: volume ? 0 : lastVolume })
new ResizeObserver(() => { paint(); previous = 0 }).observe(canvas)
requestAnimationFrame(frame)
</script>
~~~
