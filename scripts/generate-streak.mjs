#!/usr/bin/env node
/**
 * Builds profile/streak.svg from the live GitHub contribution graph.
 *
 * The numbers come from the same public calendar that renders on
 * github.com/users/<login>/contributions, so the card can never drift from the
 * graph the way a third-party image proxy does. Runs inside
 * .github/workflows/update-cards.yml, no dependencies required.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const LOGIN = process.env.GITHUB_LOGIN ?? "arkap1502";
const OUT = process.env.STREAK_OUT ?? "profile/streak.svg";
const SOURCE = `https://github.com/users/${LOGIN}/contributions`;

const COLORS = {
  bg: "#0d1117",
  border: "#00f5ff",
  divider: "#1f2937",
  accent: "#00f5ff",
  hot: "#ff007f",
  label: "#a855f7",
  muted: "#94a3b8",
  text: "#e2e8f0",
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const esc = (value) =>
  String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const dayLabel = (iso) => {
  const [, month, day] = iso.split("-").map(Number);
  return `${MONTHS[month - 1]} ${day}`;
};

async function fetchCalendar() {
  const response = await fetch(SOURCE, {
    headers: { "user-agent": "Mozilla/5.0 (compatible; profile-card-bot)" },
  });
  if (!response.ok) throw new Error(`${SOURCE} responded ${response.status}`);
  return response.text();
}

function parseCalendar(html) {
  const counts = new Map();
  for (const tip of html.matchAll(
    /<tool-tip[^>]*for="contribution-day-component-(\d+)-(\d+)"[^>]*>([\s\S]*?)<\/tool-tip>/g,
  )) {
    const label = tip[3].replace(/<[^>]+>/g, "").trim();
    const match = label.match(/^(\d+) contribution/);
    counts.set(`${tip[1]}-${tip[2]}`, match ? Number(match[1]) : 0);
  }

  const days = [
    ...html.matchAll(/data-date="(\d{4}-\d{2}-\d{2})"\s+id="contribution-day-component-(\d+)-(\d+)"/g),
  ]
    .map((cell) => ({ date: cell[1], count: counts.get(`${cell[2]}-${cell[3]}`) ?? 0 }))
    .sort((a, b) => a.date.localeCompare(b.date));

  if (days.length < 300) {
    throw new Error(`unexpected contribution calendar (${days.length} days parsed)`);
  }
  return days;
}

function summarise(days) {
  const total = days.reduce((sum, day) => sum + day.count, 0);
  const active = days.filter((day) => day.count > 0);

  let run = 0;
  let start = null;
  let longest = 0;
  let longestRange = ["", ""];
  for (const day of days) {
    if (day.count > 0) {
      if (run === 0) start = day.date;
      run += 1;
      if (run > longest) {
        longest = run;
        longestRange = [start, day.date];
      }
    } else {
      run = 0;
      start = null;
    }
  }

  let index = days.length - 1;
  if (days[index]?.count === 0) index -= 1;
  let current = 0;
  let currentStart = days[index]?.date ?? "";
  while (index >= 0 && days[index].count > 0) {
    current += 1;
    currentStart = days[index].date;
    index -= 1;
  }

  return {
    total,
    current,
    currentStart,
    currentEnd: days.findLast?.((day) => day.count > 0)?.date ?? currentStart,
    longest,
    longestStart: longestRange[0],
    longestEnd: longestRange[1],
    first: active[0]?.date ?? days[0].date,
  };
}

function render({ total, current, currentStart, currentEnd, longest, longestStart, longestEnd, first }) {
  const width = 720;
  const height = 195;
  const columns = [120, 360, 600];

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Streak stats for ${esc(LOGIN)}">
  <title>${esc(LOGIN)} streak stats</title>
  <style>
    text { font-family: 'Segoe UI', Ubuntu, 'Helvetica Neue', Arial, sans-serif; }
    .value { font-weight: 700; fill: ${COLORS.accent}; }
    .label { font-size: 15px; fill: ${COLORS.label}; }
    .range { font-size: 12px; fill: ${COLORS.muted}; }
    .streak { font-size: 15px; font-weight: 700; fill: ${COLORS.accent}; }
    .streak-range { font-size: 11.5px; fill: ${COLORS.muted}; }
    .hot { font-weight: 700; fill: ${COLORS.hot}; }
  </style>

  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="4.5" fill="${COLORS.bg}" stroke="${COLORS.border}"/>
  <line x1="240" y1="22" x2="240" y2="${height - 22}" stroke="${COLORS.divider}"/>
  <line x1="480" y1="22" x2="480" y2="${height - 22}" stroke="${COLORS.divider}"/>

  <text class="value" x="${columns[0]}" y="92" font-size="44" text-anchor="middle">${total}</text>
  <text class="label" x="${columns[0]}" y="120" text-anchor="middle">Total Contributions</text>
  <text class="range" x="${columns[0]}" y="143" text-anchor="middle">${esc(dayLabel(first))} - Present</text>

  <text x="${columns[1]}" y="38" font-size="19" text-anchor="middle">🔥</text>
  <circle cx="${columns[1]}" cy="90" r="42" fill="none" stroke="${COLORS.accent}" stroke-width="5"
          pathLength="100" stroke-dasharray="90 10" stroke-linecap="round" transform="rotate(-72 ${columns[1]} 90)"/>
  <text class="hot" x="${columns[1]}" y="99" font-size="26" text-anchor="middle">${current}</text>
  <text class="streak" x="${columns[1]}" y="153" text-anchor="middle">Current Streak</text>
  <text class="streak-range" x="${columns[1]}" y="173" text-anchor="middle">${esc(dayLabel(currentStart))} - ${esc(dayLabel(currentEnd))}</text>

  <text class="value" x="${columns[2]}" y="92" font-size="44" text-anchor="middle">${longest}</text>
  <text class="label" x="${columns[2]}" y="120" text-anchor="middle">Longest Streak</text>
  <text class="range" x="${columns[2]}" y="143" text-anchor="middle">${esc(dayLabel(longestStart))} - ${esc(dayLabel(longestEnd))}</text>
</svg>
`;
}

const days = parseCalendar(await fetchCalendar());
const stats = summarise(days);
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, render(stats), "utf8");
console.log(
  `streak card -> ${OUT}: ${stats.total} contributions, current ${stats.current}, longest ${stats.longest}`,
);
