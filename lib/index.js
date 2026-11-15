/**
 * dsh-compaction-full-context - compaction engine that summarizes the whole
 * current conversation instead of only the span it replaces.
 *
 * The shipped engine builds the summarizer input from the shadowed span alone
 * (`dsh-compaction-basic/src/region.ts` `buildSummarizationInput`), so the
 * retained tail - including the final assistant reply kept verbatim after the
 * checkpoint - never reaches the summarizer. The checkpoint then describes work
 * as "in progress" while the model can read that work already finished, and the
 * newest user request survives only as paraphrase.
 *
 * This subclass changes exactly one thing: what the summarizer reads. Range
 * selection, the compaction transaction, the replacement checkpoint, the
 * retained tail, and the append-only log stay the shipped behaviour.
 *
 * Two guards keep the widened input from breaking the recovery path:
 * - an overflow-recovery compaction never widens: the context just exceeded the
 *   window, so re-sending all of it would fail the call meant to recover;
 * - `widenAuto` (default `true`) decides whether the automatic `agent/pre-step`
 *   pressure path widens too; turning it off leaves automatic compaction on the
 *   shipped input while manual `/compact` still widens.
 */

import z from '@deepseek-ai/schemastery'
import { BasicCompactionEngine } from '@deepseek-ai/dsh-compaction-basic'
import { widenSummarizationInput } from './widen.js'

/** Base config fields plus this engine's own switch; `undefined` when the base stops exposing a dict. */
const BASE_DICT = BasicCompactionEngine.Config?.dict

const Config = BASE_DICT === undefined
  ? BasicCompactionEngine.Config
  : z.object({
    ...BASE_DICT,
    /** Widen the summarizer input for automatic pressure compaction, not just manual `/compact`. */
    widenAuto: z.boolean().default(true),
  })

/** Compaction engine whose summarizer reads the whole current surface. */
export class FullContextCompactionEngine extends BasicCompactionEngine {
  static Config = Config

  /** Whether the automatic pressure path widens too. */
  widenAuto = true

  /** Set while an overflow-recovery compaction is running. */
  overflowCompaction = false

  /**
   * @param ctx - plugin context
   * @param config - engine config; `widenAuto` is consumed here, every other field goes to the shipped engine
   */
  constructor(ctx, config = {}) {
    const { widenAuto, ...shipped } = config ?? {}
    super(ctx, shipped)
    this.widenAuto = widenAuto !== false
  }

  /**
   * Track the running compaction trigger so overflow recovery can opt out.
   * @param agent - agent being compacted
   * @param trigger - `pressure` or `context-overflow`
   * @param signal - cancellation
   * @returns the shipped result
   */
  async compactIfNeeded(agent, trigger, signal) {
    const previous = this.overflowCompaction
    this.overflowCompaction = trigger === 'context-overflow'
    try {
      return await super.compactIfNeeded(agent, trigger, signal)
    } finally {
      this.overflowCompaction = previous
    }
  }

  /**
   * Summarize with the whole current surface as input.
   * @param input - the engine's region-scoped summarization input
   * @param agent - agent owning the session being compacted
   * @param signal - cancellation forwarded to the auxiliary call
   * @returns the summary result produced by the shipped summarizer
   */
  async summarize(input, agent, signal) {
    if (this.overflowCompaction) return super.summarize(input, agent, signal)
    const widened = widenSummarizationInput(agent?.session, input, { auto: this.widenAuto })
    return super.summarize(widened, agent, signal)
  }
}

export default FullContextCompactionEngine
