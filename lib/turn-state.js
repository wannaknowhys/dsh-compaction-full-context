/**
 * Open-Turn detection for the widening decision.
 *
 * The compaction engine reaches the summarizer from three entry points: the
 * `agent/pre-step` pressure check and the overflow recovery run inside an open
 * Turn, while the manual `/compact` command requires an idle agent with no open
 * Turn. Widening is only safe for the idle case, so the newest Turn boundary in
 * the log decides.
 */

/**
 * Whether the session's newest Turn boundary is an opening one.
 * @param {object} session - live Session (seq, eventAt)
 * @returns {boolean} true when a Turn is open or the state cannot be read
 */
export function hasOpenTurn(session) {
  if (typeof session.seq !== 'number' || typeof session.eventAt !== 'function') return true
  for (let seq = session.seq - 1; seq >= 0; seq -= 1) {
    const event = session.eventAt(seq)
    if (event === undefined || event === null) continue
    if (event.type === 'turn/end') return false
    if (event.type === 'turn/start') return true
  }
  return false
}
