"use strict";

const byId = (id) => document.getElementById(id);
const source = "hex.hexsss.com";
const scoreFormat = new Intl.NumberFormat("zh-CN");
const changeFormat = new Intl.NumberFormat("zh-CN", { signDisplay: "exceptZero" });
const timeFormat = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const day = (date) => Date.parse(date) / 86400000;
const charts = new Map();
const resizeObserver = new ResizeObserver((entries) => {
  for (const { target } of entries) drawTrend(target, charts.get(target));
});

function showChange(element, change) {
  element.textContent = change === undefined ? "—" : changeFormat.format(change);
  element.classList.toggle("gain", change > 0);
  element.classList.toggle("loss", change < 0);
}

function drawTrend(canvas, records) {
  const { width, height } = canvas.getBoundingClientRect();
  if (!width || !height) return;
  const pixelRatio = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * pixelRatio);
  canvas.height = Math.round(height * pixelRatio);
  const context = canvas.getContext("2d");
  context.scale(pixelRatio, pixelRatio);
  const style = getComputedStyle(canvas);
  const color = (name) => style.getPropertyValue(name).trim();
  const left = 49;
  const right = width - 22;
  const top = 18;
  const bottom = height - 25;
  const firstDay = day(records[0].date);
  const lastDay = day(records[records.length - 1].date);
  const scores = records.map((record) => record.score);
  const min = Math.min(...scores);
  const max = Math.max(...scores);
  const step = Math.max(10, Math.ceil((max - min) / 30) * 10);
  const center = Math.round((min + max) / 2 / step) * step;
  const y = (score) => bottom - (score - center + 2 * step) / (4 * step) * (bottom - top);
  const x = (date) => firstDay === lastDay
    ? (left + right) / 2
    : left + 8 + (day(date) - firstDay) / (lastDay - firstDay) * (right - left - 16);

  context.font = "12px system-ui, sans-serif";
  context.textBaseline = "middle";
  context.textAlign = "right";
  for (let offset = -2; offset <= 2; offset += 2) {
    const score = center + offset * step;
    const lineY = y(score);
    context.beginPath();
    context.strokeStyle = color("--border");
    context.moveTo(left, lineY);
    context.lineTo(right, lineY);
    context.stroke();
    context.fillStyle = color("--muted");
    context.fillText(scoreFormat.format(score), left - 8, lineY);
  }

  context.beginPath();
  records.forEach((record, index) => {
    if (index === 0) context.moveTo(x(record.date), y(record.score));
    else context.lineTo(x(record.date), y(record.score));
  });
  context.strokeStyle = color("--accent");
  context.lineWidth = 2;
  context.stroke();
  context.fillStyle = color("--accent");
  for (const record of records) {
    context.beginPath();
    context.arc(x(record.date), y(record.score), 4, 0, 2 * Math.PI);
    context.fill();
  }

  const labels = records.length > 1 ? [records[0], records[records.length - 1]] : records;
  context.fillStyle = color("--muted");
  context.textAlign = "center";
  for (const record of labels) context.fillText(record.date.slice(5), x(record.date), bottom + 17);
}

function renderRanking(players) {
  const ranked = [...players].sort(
    (left, right) => (right.latest?.score ?? -Infinity) - (left.latest?.score ?? -Infinity),
  );
  let rank, lastScore;
  const rows = ranked.map((entry, index) => {
    const { player, target, latest, change } = entry;
    const row = document.createElement("tr");
    const rankCell = row.insertCell();
    if (latest) {
      if (latest.score !== lastScore) rank = index + 1;
      lastScore = latest.score;
      rankCell.textContent = String(rank);
    } else {
      rankCell.textContent = "—";
    }
    const name = document.createElement("a");
    name.href = `#${target}`;
    name.textContent = player;
    row.insertCell().append(name);
    row.insertCell().textContent = latest ? scoreFormat.format(latest.score) : "—";
    showChange(row.insertCell(), change);
    return row;
  });
  byId("ranking").replaceChildren(...rows);
  const available = players.filter((entry) => entry.latest).length;
  byId("coverage").textContent = `${available} / ${players.length} 位已有分数`;
}

function renderProfile({ player, target, records, latest, change }) {
  const card = byId("profile-card").content.firstElementChild.cloneNode(true);
  const field = (selector) => card.querySelector(selector);
  card.id = target;
  field(".player-name").textContent = player;
  field(".record-count").textContent = `${records.length} 天记录`;
  field(".profile-score").textContent = latest ? scoreFormat.format(latest.score) : "—";
  showChange(field(".profile-change"), change);
  field(".profile-note").textContent = latest
    ? `最近查询 ${timeFormat.format(new Date(latest.checked_at))}`
    : "暂无查分记录";

  const canvas = field("canvas");
  const history = field(".history");
  canvas.hidden = history.hidden = !latest;
  if (!latest) return card;

  const rows = records.map((record, index) => {
    const row = document.createElement("tr");
    const time = document.createElement("time");
    time.dateTime = record.checked_at;
    time.textContent = timeFormat.format(new Date(record.checked_at));
    row.insertCell().append(time);
    row.insertCell().textContent = scoreFormat.format(record.score);
    showChange(row.insertCell(), index ? record.score - records[index - 1].score : undefined);
    return row;
  });
  field("tbody").replaceChildren(...rows.reverse());
  charts.set(canvas, records);
  return card;
}

async function load() {
  const [rosterResponse, scoresResponse] = await Promise.all([
    fetch("players.json", { cache: "no-store" }),
    fetch("data/scores.json", { cache: "no-store" }),
  ]);
  if (!rosterResponse.ok || (!scoresResponse.ok && scoresResponse.status !== 404)) {
    throw new Error("Unable to read dashboard data");
  }
  const roster = await rosterResponse.json();
  const scores = scoresResponse.ok ? await scoresResponse.json() : [];
  const players = roster.map((player, index) => {
    const matching = scores
      .filter((record) => record.source === source && record.player.toLowerCase() === player.toLowerCase())
      .sort((left, right) => left.checked_at.localeCompare(right.checked_at));
    const latest = matching[matching.length - 1];
    const records = matching.filter((record) => record.server === latest?.server);
    const previous = records[records.length - 2];
    return {
      player,
      target: `player-${index + 1}`,
      records,
      latest,
      change: previous ? latest.score - previous.score : undefined,
    };
  });
  renderRanking(players);
  byId("profiles").replaceChildren(...players.map(renderProfile));
  byId("status").hidden = true;
  byId("dashboard").hidden = false;
  for (const [canvas, records] of charts) {
    drawTrend(canvas, records);
    resizeObserver.observe(canvas);
  }
}

load().catch(() => {
  byId("dashboard").hidden = true;
  byId("status").hidden = false;
  byId("status").textContent = "查询记录读取失败。请刷新重试。";
});
