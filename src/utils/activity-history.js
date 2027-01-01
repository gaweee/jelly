// Keep requests small even when a domain includes many recorder entities.
const CHUNK = 16;

async function fetchSeries(hass, ids, start, end, session) {
  if (session.useWS) {
    try {
      const result = await hass.callWS({
        type: "history/history_during_period",
        entity_ids: ids,
        start_time: start,
        end_time: end,
        minimal_response: false,
        no_attributes: false,
        significant_changes_only: false,
      });
      if (!result || typeof result !== "object" || Array.isArray(result)) {
        throw new Error("Invalid history response");
      }
      return ids.map(id => [id, result[id] || []]);
    } catch (error) {
      if (!session.isCurrent()) return [];
      if (!hass.callApi) throw error;
      session.useWS = false;
    }
  }

  // Leave skip_initial_state, minimal_response and no_attributes absent.
  const query = new URLSearchParams({
    filter_entity_id: ids.join(","),
    end_time: end,
    significant_changes_only: "0",
  });
  const result = await hass.callApi("GET", `history/period/${start}?${query}`);
  return result.map(rows => [rows[0]?.entity_id, rows]).filter(([id]) => ids.includes(id));
}

function changes(series, startMs, endMs) {
  const events = [];
  for (const [entityId, rows] of series) {
    // HA returns each entity chronologically. The first sample may represent
    // state at the window boundary, even when its timestamp equals startMs.
    let oldState;
    for (const row of rows) {
      if (!row || (row.entity_id && row.entity_id !== entityId)) continue;
      const state = row.s ?? row.state;
      // Attribute-only updates keep the previous last_changed timestamp.
      const time = row.lu ?? row.last_updated ?? row.lc ?? row.last_changed;
      const ts = typeof time === "number" ? Math.round(time * 1000) : Date.parse(time);
      if (typeof state !== "string" || !Number.isFinite(ts) || ts > endMs) continue;
      const newState = { entity_id: entityId, state, attributes: row.a ?? row.attributes ?? {} };
      if (oldState && ts >= startMs) events.push({ entityId, oldState, newState, ts });
      oldState = newState;
    }
  }
  return events.sort((a, b) => a.ts - b.ts);
}

export async function activityHistory(hass, ids, startMs, endMs, onBatch, isCurrent = () => true) {
  const session = { useWS: typeof hass.callWS === "function", isCurrent };
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs >= endMs) return;
  const start = new Date(startMs).toISOString();
  const end = new Date(endMs).toISOString();
  // Never send an unfiltered history request.
  const unique = [...new Set(ids)].filter(id => typeof id === "string" && /^\w+\.\w+$/.test(id));
  for (let i = 0; i < unique.length; i += CHUNK * 2) {
    if (!isCurrent()) return;
    const pair = unique.slice(i, i + CHUNK * 2);
    const batches = await Promise.all([pair.slice(0, CHUNK), pair.slice(CHUNK)]
      .filter(chunk => chunk.length)
      .map(chunk => fetchSeries(hass, chunk, start, end, session)));
    for (const series of batches) {
      if (!isCurrent()) return;
      await onBatch(changes(series, startMs, endMs), series.filter(([, rows]) => rows.length).length);
    }
  }
}
