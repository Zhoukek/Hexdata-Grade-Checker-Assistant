"use strict";

const byId = (id) => document.getElementById(id);
const sources = [
  {
    id: "hexdata", key: "hexdata.com.cn", title: "预估海斗分",
    label: "Hexdata 海斗查分", url: "https://hexdata.com.cn/matchmaking-position",
    superCup: 2500, largeCup: 2000,
  },
  {
    id: "hexsss", key: "hex.hexsss.com", title: "海斗综合实力分",
    label: "海克斯大乱斗战绩助手", url: "https://hex.hexsss.com/#/search",
    superCup: 2800, largeCup: 2500,
  },
];
const requestedSource = new URLSearchParams(window.location.search).get("source");
const source = sources.find(({ id }) => id === requestedSource) ?? sources[0];
const scoreFormat = new Intl.NumberFormat("zh-CN");
const changeFormat = new Intl.NumberFormat("zh-CN", { signDisplay: "exceptZero" });
const timeOptions = {
  timeZone: "Asia/Shanghai",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
};
const timeFormat = new Intl.DateTimeFormat("zh-CN", { ...timeOptions, year: "numeric" });
const briefTimeFormat = new Intl.DateTimeFormat("zh-CN", timeOptions);
const day = (date) => Date.parse(date) / 86400000;
const charts = new Map();
const resizeObserver = new ResizeObserver((entries) => {
  for (const { target } of entries) drawTrend(target, charts.get(target));
});

function renderSource() {
  document.documentElement.dataset.source = source.id;
  document.title = `${source.title} · 队员战绩`;
  byId("page-title").textContent = source.title;
  const sourceLink = byId("source-link");
  sourceLink.textContent = source.label;
  sourceLink.href = source.url;
  for (const { id } of sources) {
    const tab = byId(`page-${id}`);
    if (id === source.id) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  }
}

function showChange(element, change) {
  element.textContent = change === undefined ? "—" : changeFormat.format(change);
  element.classList.toggle("gain", change > 0);
  element.classList.toggle("loss", change < 0);
}

function dailyChange(record, previous) {
  if (!record || !previous || day(record.date) - day(previous.date) !== 1) return undefined;
  return record.score - previous.score;
}

function cupTier(score) {
  if (score >= source.superCup) return ["超大杯", "cup-super"];
  if (score >= source.largeCup) return ["大杯", "cup-large"];
  return ["中杯", "cup-medium"];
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

function renderRanking(entries) {
  let rank, lastScore;
  const rows = entries.map((entry, index) => {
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
    const cupCell = row.insertCell();
    if (latest) {
      const [label, style] = cupTier(latest.score);
      const badge = document.createElement("span");
      badge.className = `cup-tier ${style}`;
      badge.textContent = label;
      cupCell.append(badge);
    } else {
      cupCell.textContent = "—";
    }
    showChange(row.insertCell(), change);
    return row;
  });
  byId("ranking").replaceChildren(...rows);
  const available = entries.filter((entry) => entry.latest).length;
  byId("coverage").textContent = `${available} / ${entries.length} 位已有分数`;
}

function renderProfile({ player, target, records, latest, change }) {
  const card = byId("profile-card").content.firstElementChild.cloneNode(true);
  const field = (selector) => card.querySelector(selector);
  card.id = target;
  field(".player-name").textContent = player;
  field("table").setAttribute("aria-label", `${source.title}历史查询记录`);
  field(".record-count").textContent = `${records.length} 天记录`;
  field(".profile-score").textContent = latest ? scoreFormat.format(latest.score) : "—";
  showChange(field(".profile-change"), change);
  const detail = field(".profile-detail");
  const note = field(".profile-note");
  if (!latest) {
    note.textContent = "暂无查分记录";
  } else {
    note.textContent = `查询时间 ${briefTimeFormat.format(new Date(latest.query_time ?? latest.checked_at))}`;
    if (source.id === "hexdata" && latest.evidence_through) {
      detail.textContent = `已计入对局截至 ${briefTimeFormat.format(new Date(latest.evidence_through))}`;
      detail.hidden = false;
    } else if (source.id === "hexsss" && Number.isInteger(latest.valid_games)) {
      detail.textContent = `统计最近 ${latest.valid_games} 场有效对局`;
      detail.hidden = false;
    }
  }

  const canvas = field("canvas");
  const history = field(".history");
  canvas.hidden = history.hidden = !latest;
  if (!latest) return card;

  const rows = records.map((record, index) => {
    const row = document.createElement("tr");
    const time = document.createElement("time");
    time.dateTime = record.query_time ?? record.checked_at;
    time.textContent = timeFormat.format(new Date(time.dateTime));
    row.insertCell().append(time);
    row.insertCell().textContent = scoreFormat.format(record.score);
    showChange(row.insertCell(), dailyChange(record, records[index - 1]));
    return row;
  });
  field("tbody").replaceChildren(...rows.reverse());
  charts.set(canvas, records);
  return card;
}

function playerHistory(scores, player) {
  const matching = scores
    .filter((record) => record.player.toLowerCase() === player.toLowerCase())
    .sort((left, right) => left.checked_at.localeCompare(right.checked_at));
  const latest = matching[matching.length - 1];
  const records = matching.filter((record) => record.server === latest?.server);
  const previous = records[records.length - 2];
  return { records, latest, change: dailyChange(latest, previous) };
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
  const scores = scoresResponse.ok
    ? (await scoresResponse.json()).filter((record) => record.source === source.key)
    : [];
  const players = roster.map((player, index) => ({
    player,
    target: `player-${index + 1}`,
    ...playerHistory(scores, player),
  }));
  players.sort(
    (left, right) => (right.latest?.score ?? -Infinity) - (left.latest?.score ?? -Infinity),
  );
  renderRanking(players);
  byId("profiles").replaceChildren(...players.map(renderProfile));
  byId("status").hidden = true;
  byId("dashboard").hidden = false;
  for (const [canvas, records] of charts) {
    drawTrend(canvas, records);
    resizeObserver.observe(canvas);
  }
}

renderSource();
load().catch(() => {
  byId("dashboard").hidden = true;
  byId("status").hidden = false;
  byId("status").textContent = "查询记录读取失败。请刷新重试。";
});
