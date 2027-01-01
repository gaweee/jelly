// Missing state transitions are different from an unchanged sensor.
export function numeric(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string" || !value.trim()) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function timestamp(value) {
  if (typeof value === "number") return value < 1e11 ? value*1000 : value;
  return typeof value === "string" ? Date.parse(value) : NaN;
}

export function historyPoints(rows, period = 0) {
  const result = [];
  for (const row of rows) {
    const x = timestamp(row.lu ?? row.last_updated ?? row.lc ?? row.last_changed ?? row.start);
    if (!Number.isFinite(x)) continue;
    const y = numeric(period ? row.mean ?? row.state : row.s ?? row.state);
    result.push({x,y});
  }
  result.sort((a,b)=>a.x-b.x);
  if (!period) return result;
  // Aggregated statistics have explicit time spans. Do not span missing periods.
  const spaced = [];
  for (const point of result) {
    const prev = spaced.at(-1);
    if (prev && point.x-prev.x > period*1.5) spaced.push({x:prev.x+period,y:null});
    spaced.push(point);
  }
  return spaced;
}

export function series(points, start, end, buckets) {
  const plot = [];
  let min = Infinity, max = -Infinity, sum = 0, count = 0, last = null;
  let bucket = -1, total = 0, samples = 0, x;
  const flush = () => {
    if (samples) plot.push({x,y:total/samples});
    samples = total = 0;
  };
  for (const point of points) {
    if (point.x > end) break;
    if (point.y !== null) last = point;
    if (point.x < start) continue;
    const index = Math.floor((point.x-start)*buckets/(end-start));
    if (point.y === null) {
      flush();
      if (plot.length && plot.at(-1).y !== null) plot.push(point);
      continue;
    }
    if (index !== bucket) flush();
    bucket = index;
    x = point.x;
    total += point.y;
    samples++;
    sum += point.y;
    count++;
    min = Math.min(min,point.y);
    max = Math.max(max,point.y);
  }
  flush();
  return {plot,last,stats:count ? {min,max,average:sum/count} : null};
}
