import { test } from 'node:test'
import assert from 'node:assert/strict'

import { widenSummarizationInput } from '../lib/widen.js'
import { hasOpenTurn } from '../lib/turn-state.js'

/** A minimal session stand-in: indexed events plus an explicit surface. */
function fakeSession(events, surface) {
  return {
    seq: events.length,
    surface: { nodes: surface },
    eventAt: (seq) => events[seq],
    deriveEventMessage: (event) => (event?.message === undefined ? null : event.message),
  }
}

const msg = (type, message) => ({ type, message })

const liveEvents = [
  { type: 'session' },
  msg('system/message', { role: 'system', content: [{ type: 'text', text: 'prompt' }] }),
  { type: 'turn/start' },
  msg('user/message', { role: 'user', content: [{ type: 'text', text: 'do it' }] }),
  msg('assistant/message', { role: 'assistant', content: [{ type: 'text', text: 'done' }] }),
  { type: 'turn/end' },
]

/** Same session with a Turn opened after the last answer: the automatic path. */
const openTurnEvents = [...liveEvents, { type: 'turn/start' }]

const regionInput = {
  tools: [{ name: 'read' }],
  messages: [
    { role: 'system', content: [{ type: 'text', text: 'prompt' }] },
    { role: 'user', content: [{ type: 'text', text: 'do it' }] },
  ],
}

test('widening replays every surface node in order', () => {
  const session = fakeSession(liveEvents, [1, 3, 4])
  const widened = widenSummarizationInput(session, regionInput)
  assert.deepEqual(widened.messages.map((message) => message.role), ['system', 'user', 'assistant'])
  assert.deepEqual(widened.messages[2], { role: 'assistant', content: [{ type: 'text', text: 'done' }] })
  assert.deepEqual(widened.tools, regionInput.tools, 'tool schemas survive')
  assert.equal(regionInput.messages.length, 2, 'the engine input is not mutated')
})

test('automatic repetition widens by default', () => {
  const session = fakeSession(openTurnEvents, [1, 3, 4])
  assert.equal(hasOpenTurn(session), true)
  assert.notEqual(widenSummarizationInput(session, regionInput), regionInput)
  assert.notEqual(widenSummarizationInput(session, regionInput, { auto: true }), regionInput)
})

test('widenAuto: false keeps the shipped input inside an open turn', () => {
  const session = fakeSession(openTurnEvents, [1, 3, 4])
  assert.equal(widenSummarizationInput(session, regionInput, { auto: false }), regionInput)
})

test('widenAuto: false still widens the idle manual path', () => {
  const session = fakeSession(liveEvents, [1, 3, 4])
  assert.equal(hasOpenTurn(session), false)
  assert.notEqual(widenSummarizationInput(session, regionInput, { auto: false }), regionInput)
})

test('non-message surface nodes are skipped, not fatal', () => {
  const events = [...liveEvents]
  events[2] = { type: 'step/start' }
  const session = fakeSession(events, [1, 2, 3, 4])
  const widened = widenSummarizationInput(session, regionInput)
  assert.deepEqual(widened.messages.map((message) => message.role), ['system', 'user', 'assistant'])
})

test('an unreadable session degrades to the shipped input', () => {
  assert.equal(widenSummarizationInput(null, regionInput), regionInput)
  assert.equal(widenSummarizationInput({}, regionInput), regionInput)
  const broken = {
    seq: 3,
    surface: { nodes: [0, 1, 2] },
    eventAt: () => { throw new Error('boom') },
    deriveEventMessage: () => null,
  }
  assert.equal(widenSummarizationInput(broken, regionInput), regionInput)
})

test('an empty surface degrades to the shipped input', () => {
  const session = fakeSession(liveEvents, [])
  assert.equal(widenSummarizationInput(session, regionInput), regionInput)
})
