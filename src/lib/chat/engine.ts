import type { ChatbotSettings } from "../chatbot-settings"
import { FLOWS, buildLeadSync, callUrl, entryFlow, text, waUrl } from "./flows"
import { parseAnswer } from "./inputs"
import type { BotMessage, ChatContext, ChatDeps, ChatInput, ChatProgress, ChatState, ChatTurn, Step, StepCtx } from "./types"

/**
 * The chat engine: (state, answer) → (new state, bot reply).
 * No database access of its own: catalog lookups and lead saving come in
 * through `deps`, so the same engine runs for the website and WhatsApp and
 * can be unit-tested with fakes.
 */

type Command = "__back" | "__restart" | "__menu" | "__human"

const COMMAND_WORDS: Record<string, Command> = {
  __back: "__back",
  back: "__back",
  "go back": "__back",
  __restart: "__restart",
  restart: "__restart",
  "start over": "__restart",
  reset: "__restart",
  __menu: "__menu",
  menu: "__menu",
  "main menu": "__menu",
  hi: "__menu",
  hello: "__menu",
  hey: "__menu",
  start: "__menu",
  __human: "__human",
  "talk to a person": "__human",
  human: "__human",
  agent: "__human",
  "customer care": "__human",
  "talk to someone": "__human",
}

export function commandOf(raw: string | string[]): Command | null {
  if (Array.isArray(raw)) return null
  return COMMAND_WORDS[String(raw).trim().toLowerCase().replace(/[!.?👋 ]+$/u, "")] ?? null
}

const MAX_HISTORY = 40
const MAX_TRANSCRIPT = 200

export type EngineEnv = { settings: ChatbotSettings; deps: ChatDeps; now: Date }

const firstName = (state: ChatState) => {
  const n = (state.answers.name?.value ?? "").trim().split(/\s+/)[0] ?? ""
  return n ? n[0].toUpperCase() + n.slice(1) : ""
}

const ctxOf = (state: ChatState, env: EngineEnv): StepCtx => ({ state, settings: env.settings, deps: env.deps, now: env.now, first: firstName(state) })

function findStep(state: ChatState): Step {
  const flow = FLOWS[state.flow] ?? FLOWS.menu
  return flow.steps.find((s) => s.id === state.step) ?? flow.steps[0]
}

function goTo(state: ChatState, target: string) {
  if (target.startsWith("flow:")) {
    const flow = FLOWS[target.slice(5)] ?? FLOWS.menu
    state.flow = flow.id
    state.step = flow.steps[0].id
  } else {
    state.step = target
  }
}

const nextOf = (step: Step, c: StepCtx) => (typeof step.next === "function" ? step.next(c) : step.next)

/** Moves past skipped steps. Returns the step to ask, or null at the end. */
function settle(state: ChatState, env: EngineEnv): Step | null {
  for (let guard = 0; guard < 60; guard++) {
    const step = findStep(state)
    state.step = step.id
    const c = ctxOf(state, env)
    if (!step.skip?.(c)) return step
    const next = nextOf(step, c)
    if (next === "end") return null
    goTo(state, next)
  }
  return null
}

async function inputOf(step: Step, c: StepCtx): Promise<ChatInput> {
  return typeof step.input === "function" ? step.input(c) : step.input
}

function progressOf(state: ChatState, env: EngineEnv): ChatProgress {
  const flow = FLOWS[state.flow]
  if (!flow?.progress) return null
  const c = ctxOf(state, env)
  const visible = flow.progress.filter((id) => {
    const s = flow.steps.find((x) => x.id === id)
    return s && (id === state.step || id in state.answers || !s.skip?.(c))
  })
  const i = visible.indexOf(state.step)
  return i < 0 ? null : { step: i + 1, total: visible.length }
}

/** Plain-text version of a bot message, for the transcript. */
export function messageText(m: BotMessage): string {
  switch (m.type) {
    case "text":
      return m.text
    case "estimate_card":
      return `[Estimate] ${m.estimate.system_kw} kW, ${m.estimate.panel_count} panels, saves about ₹${m.estimate.monthly_savings.toLocaleString("en-IN")}/month`
    case "product_cards":
      return `[Products] ${m.products.map((p) => p.title).join(", ")}`
    case "summary":
      return `[Summary] ${m.rows.map((r) => `${r.label}: ${r.value}`).join("; ")}`
    case "handoff":
      return m.text
    case "success":
      return `[Sent] Reference ${m.reference}`
  }
}

function log(state: ChatState, from: "bot" | "user", textValue: string, now: Date) {
  state.transcript.push({ from, text: textValue.slice(0, 1000), at: now.toISOString() })
  if (state.transcript.length > MAX_TRANSCRIPT) state.transcript.splice(0, state.transcript.length - MAX_TRANSCRIPT)
}

const snapshot = (state: ChatState) => ({ flow: state.flow, step: state.step, answers: { ...state.answers } })

function pushHistory(state: ChatState) {
  state.history.push(snapshot(state))
  if (state.history.length > MAX_HISTORY) state.history.shift()
}

/** Shows the current step: its messages, input and progress. */
async function present(state: ChatState, env: EngineEnv, prefix: BotMessage[] = [], record = true): Promise<ChatTurn> {
  const step = settle(state, env)
  if (!step) {
    goTo(state, "flow:menu")
    return present(state, env, prefix, record)
  }
  const c = ctxOf(state, env)
  const messages = [...prefix, ...(await step.say(c))]
  const input = await inputOf(step, c)
  if (record) for (const m of messages) log(state, "bot", messageText(m), env.now)
  return { messages, input, progress: progressOf(state, env), done: input.type === "none" }
}

export function newState(context: ChatContext): ChatState {
  const flow = FLOWS[entryFlow(context.entry, Boolean(context.product))]
  return { flow: flow.id, step: flow.steps[0].id, answers: {}, history: [], context, transcript: [], lead_id: null, lead_flow: null, reference: null }
}

/** A new conversation. Non-menu entries get a short hello first. */
export async function startChat(context: ChatContext, env: EngineEnv): Promise<{ state: ChatState; turn: ChatTurn }> {
  const state = newState(context)
  const hello = state.flow === "menu" ? [] : [text(`Hi! I'm ${env.settings.bot_name} 👋`)]
  return { state, turn: await present(state, env, hello) }
}

/** The current question again (resume after a refresh). Nothing is added to the transcript. */
export async function currentTurn(state: ChatState, env: EngineEnv): Promise<{ state: ChatState; turn: ChatTurn }> {
  const copy = structuredClone(state)
  return { state: copy, turn: await present(copy, env, [], false) }
}

function failedSaveTurn(state: ChatState, env: EngineEnv, input: ChatInput): ChatTurn {
  return {
    messages: [
      {
        type: "handoff",
        open: true,
        text: "Sorry, we couldn't save your request just now. Please WhatsApp or call us and we'll help right away.",
        whatsapp_url: waUrl(env.settings, `Hi Ecozynth! I tried to send a request on your website. ${Object.values(state.answers).filter((x) => x.q).map((x) => `${x.q}: ${x.label}`).slice(0, 6).join("; ")}`),
        call_url: callUrl(env.settings),
      },
    ],
    input,
    progress: progressOf(state, env),
    done: false,
    error: "We couldn't save your request. Please try again, or WhatsApp / call us.",
  }
}

/** One answer (option id, typed text or a command) → next reply. */
export async function handleAnswer(prev: ChatState, raw: string | string[], env: EngineEnv): Promise<{ state: ChatState; turn: ChatTurn }> {
  const state = structuredClone(prev)
  const command = commandOf(raw)

  if (command) {
    log(state, "user", { __back: "Back", __restart: "Start over", __menu: "Main menu", __human: "Talk to a person" }[command], env.now)
    if (command === "__back") {
      const last = state.history.pop()
      if (last) {
        state.flow = last.flow
        state.step = last.step
        state.answers = last.answers
      }
      return { state, turn: await present(state, env) }
    }
    if (command === "__restart") {
      const fresh = newState(state.context)
      fresh.transcript = state.transcript
      return { state: fresh, turn: await present(fresh, env) }
    }
    pushHistory(state)
    goTo(state, command === "__menu" ? "flow:menu" : "flow:human")
    state.completed = false
    return { state, turn: await present(state, env) }
  }

  const step = settle(state, env)
  if (!step) {
    goTo(state, "flow:menu")
    return { state, turn: await present(state, env) }
  }
  const c = ctxOf(state, env)
  const input = await inputOf(step, c)
  if (input.type === "none") {
    // The conversation had finished: anything typed opens the menu again.
    log(state, "user", Array.isArray(raw) ? raw.join(", ") : String(raw), env.now)
    pushHistory(state)
    goTo(state, "flow:menu")
    state.completed = false
    return { state, turn: await present(state, env) }
  }

  const parsed = parseAnswer(input, raw, env.now)
  if (parsed.ok === false) {
    return { state: prev, turn: { messages: [], input, progress: progressOf(prev, env), done: false, error: parsed.error } }
  }
  const error = step.validate?.(parsed.answer, c) ?? null
  if (error) {
    return { state: prev, turn: { messages: [], input, progress: progressOf(prev, env), done: false, error } }
  }

  log(state, "user", parsed.answer.label, env.now)
  pushHistory(state)
  state.answers[step.id] = step.label ? { ...parsed.answer, q: step.label } : parsed.answer
  const after = ctxOf(state, env)
  await step.after?.(after)

  // Save the lead as soon as we have a name and a phone number.
  const flow = FLOWS[state.flow]
  const completes = Boolean(step.completes && parsed.answer.value === "confirm")
  const plan = flow.lead?.(after) ?? null
  const phone = state.answers.phone?.value || state.context.channel_phone
  if (plan && state.answers.name?.value && phone) {
    if (state.lead_flow !== state.flow) {
      state.lead_id = null
      state.reference = null
    }
    try {
      const saved = await env.deps.syncLead(buildLeadSync(after, plan, completes), state.lead_id ?? null, state.transcript)
      state.lead_id = saved.id
      state.reference = saved.reference
      state.lead_flow = state.flow
      if (completes) state.completed = true
    } catch {
      if (completes) return { state: prev, turn: failedSaveTurn(prev, env, input) }
    }
  } else if (completes) {
    return { state: prev, turn: failedSaveTurn(prev, env, input) }
  }

  const next = nextOf(step, after)
  if (next === "end") {
    goTo(state, "flow:menu")
  } else {
    goTo(state, next)
  }
  return { state, turn: await present(state, env) }
}
