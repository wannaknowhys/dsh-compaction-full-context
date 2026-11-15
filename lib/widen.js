/**
 * Rebuild the summarizer input over the whole current surface.
 *
 * The shipped engine summarizes only the span it is about to replace, so the
 * summary never sees the retained tail - including the final assistant reply
 * that stays verbatim after the checkpoint. That makes the checkpoint's
 * "Current Work" / "Next Step" sections describe work that the model can
 * already see finished, and the newest user request exists only in paraphrase.
 *
 * This module mirrors the engine's own replay (`buildSummarizationInput`), but
 * over every surface node instead of the shadowed span: one message per surface
 * node, derived by the Session itself, so tool calls, tool results, in-history
 * system prompts, and checkpoint messages keep their exact request shape. The
 * summarization call then reuses the same prefix the last request used, so the
 * extra context is provider-cache warm and the only novel input stays the
 * trailing instruction.
 *
 * Scope:
 * - the manual `/compact` path runs with no open Turn and always widens;
 * - an open Turn means the automatic `agent/pre-step` pressure path, which
 *   widens only when `auto` is set (the engine's default) because the live
 *   context is close to the window there;
 * - a session that cannot be replayed keeps the shipped input, so a schema
 *   change degrades instead of breaking compaction.
 */

import { hasOpenTurn } from './turn-state.js'

/**
 * Widen one summarization input to the whole current surface.
 * @param {object} session - live Session (surface, eventAt, deriveEventMessage)
 * @param {object} input - the engine's region-scoped summarization input
 * @param {{auto?: boolean}} [options] - `auto: true` also widens inside an open Turn
 * @returns {object} `input` unchanged when widening does not apply, otherwise the same object shape with every surface message
 */
export function widenSummarizationInput(session, input, options = {}) {
  try {
    if (session === null || typeof session !== 'object') return input
    if (typeof session.deriveEventMessage !== 'function' || typeof session.eventAt !== 'function') return input
    const nodes = session.surface?.nodes
    if (!Array.isArray(nodes) || nodes.length === 0) return input
    const widenAutomatic = options.auto !== false
    if (!widenAutomatic && hasOpenTurn(session)) return input

    const messages = []
    for (const seq of nodes) {
      const event = session.eventAt(seq)
      if (event === undefined || event === null) continue
      const message = session.deriveEventMessage(event)
      if (message !== null && message !== undefined) messages.push(message)
    }
    if (messages.length === 0) return input

    return { ...input, messages }
  } catch {
    return input
  }
}
