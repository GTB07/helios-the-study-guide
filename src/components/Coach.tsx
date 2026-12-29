import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import {
  ArrowRight,
  BrainCircuit,
  CalendarClock,
  Compass,
  Flame,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  Target,
} from 'lucide-react'
import {
  apiEnabled,
  askAiCoach,
  getBackendHealth,
  getLoopbackAccessState,
  loopbackAccessRequired,
  observeLoopbackAccess,
  type BackendHealth,
  type CoachSource,
  type LoopbackAccessState,
} from '../lib/api'
import {
  answerCoachPrompt,
  answerCoachQuestion,
  COACH_PROMPTS,
  generateCoachInsights,
  type CoachInsight,
} from '../lib/coach'
import { formatRange } from '../lib/date'
import {
  formatDuration,
  formatHoursNumber,
  type DashboardMetrics,
  type ExamCountdown,
} from '../lib/metrics'
import type { StudySession } from '../lib/types'
import { LearningMap } from './LearningMap'
import { TextbookLibrary } from './TextbookLibrary'

interface CoachProps {
  metrics: DashboardMetrics
  sessions: StudySession[]
  exam: ExamCountdown | null
  onAddSession: (subject?: string) => void
  onViewRecords: () => void
}

type CoachMode =
  | 'local'
  | 'checking'
  | 'connect'
  | 'blocked'
  | 'offline'
  | 'local-no-llm'
  | 'ai'

interface ChatMessage {
  id: number
  role: 'coach' | 'student'
  text: string
  sources?: CoachSource[]
  pending?: boolean
}

function buildCoachContext(metrics: DashboardMetrics) {
  return [
    `Last 7 days: ${metrics.totalDurationLabel} across ${metrics.weekSubjectCount} ${
      metrics.weekSubjectCount === 1 ? 'subject' : 'subjects'
    } (weekly goal ${metrics.goalHours}h).`,
    metrics.achieved
      ? 'Weekly goal met.'
      : `${metrics.remainingHoursLabel}h left to reach the weekly goal.`,
    `Current streak: ${metrics.streak} ${metrics.streak === 1 ? 'day' : 'days'}.`,
    metrics.weakest
      ? `Lowest confidence: ${metrics.weakest.subject} at ${metrics.weakest.confidence}/5.`
      : 'No confidence ratings logged yet.',
  ].join(' ')
}

function InsightGlyph({ tone }: { tone: CoachInsight['tone'] }) {
  if (tone === 'goal') return <Target size={18} />
  if (tone === 'success') return <ShieldCheck size={18} />
  if (tone === 'pattern') return <Flame size={18} />
  return <BrainCircuit size={18} />
}

function CoachChat({
  metrics,
  sessions,
  mode,
  onConnect,
  onRetryAccess,
}: {
  metrics: DashboardMetrics
  sessions: StudySession[]
  mode: CoachMode
  onConnect: () => void
  onRetryAccess: () => void
}) {
  const [asked, setAsked] = useState<ChatMessage[]>([])
  const [draft, setDraft] = useState('')
  const [pending, setPending] = useState(false)
  const [aiNotice, setAiNotice] = useState<string | null>(null)
  const counter = useRef(1)
  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const opening: ChatMessage[] =
    metrics.weekSessionCount > 0
      ? [
          {
            id: 0,
            role: 'coach',
            text: `You've logged ${metrics.totalDurationLabel} across ${
              metrics.weekSubjectCount
            } ${
              metrics.weekSubjectCount === 1 ? 'subject' : 'subjects'
            } in the last 7 days.`,
          },
          {
            id: -1,
            role: 'coach',
            text: metrics.weakest
              ? `Your lowest confidence is ${metrics.weakest.subject} at ${metrics.weakest.confidence}/5. ${
                  metrics.remainingMinutes > 0
                    ? `You're ${metrics.remainingHoursLabel}h from your weekly goal. Start with a short revision block for it, then log how you feel.`
                    : 'Your goal is already covered. Protect it with a short revision session.'
                }`
              : 'Log a few different subjects and I can point to the one that needs the next revision block.',
          },
        ]
      : [
          {
            id: 0,
            role: 'coach',
            text: 'Nothing on the map yet. Log one session — even 15 minutes — and I will start reading patterns from your own data.',
          },
        ]

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [asked])

  function addExchange(
    question: string,
    response: string,
    sources?: CoachSource[],
  ) {
    const baseId = counter.current
    counter.current += 2
    setAsked((current) => [
      ...current,
      { id: baseId, role: 'student', text: question },
      { id: baseId + 1, role: 'coach', text: response, sources },
    ])
  }

  async function askAi(question: string, localAnswer: () => string) {
    if (pending) return
    const history = asked
      .filter((message) => !message.pending)
      .slice(-6)
      .map((message) => ({
        role:
          message.role === 'student'
            ? ('user' as const)
            : ('assistant' as const),
        text: message.text,
      }))
    const baseId = counter.current
    counter.current += 2
    setAsked((current) => [
      ...current,
      { id: baseId, role: 'student', text: question },
      {
        id: baseId + 1,
        role: 'coach',
        text: 'Thinking through your question…',
        pending: true,
      },
    ])
    setPending(true)
    setAiNotice(null)
    try {
      const result = await askAiCoach({
        message: question,
        context: buildCoachContext(metrics),
        history,
      })
      setAsked((current) =>
        current.map((message) =>
          message.id === baseId + 1
            ? {
                ...message,
                text: result.reply,
                sources: result.sources,
                pending: false,
              }
            : message,
        ),
      )
    } catch (error) {
      const reason =
        error instanceof Error ? error.message : 'AI coach is unavailable.'
      setAiNotice(`${reason} Answered with the local coach instead.`)
      setAsked((current) =>
        current.map((message) =>
          message.id === baseId + 1
            ? { ...message, text: localAnswer(), pending: false }
            : message,
        ),
      )
    } finally {
      setPending(false)
    }
  }

  function ask(promptId: (typeof COACH_PROMPTS)[number]['id'], label: string) {
    if (pending) return
    if (mode !== 'ai') {
      addExchange(label, answerCoachPrompt(promptId, metrics, sessions))
      return
    }
    void askAi(label, () => answerCoachPrompt(promptId, metrics, sessions))
  }

  function askTypedQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const question = draft.trim()
    if (!question || pending) return
    setDraft('')
    inputRef.current?.focus()
    if (mode !== 'ai') {
      addExchange(question, answerCoachQuestion(question, metrics, sessions))
      return
    }
    void askAi(question, () => answerCoachQuestion(question, metrics, sessions))
  }

  const pillLabel =
    mode === 'ai'
      ? 'AI ready'
      : mode === 'checking'
        ? 'Checking…'
        : mode === 'connect'
          ? 'Connect AI'
          : mode === 'offline' || mode === 'blocked'
            ? 'Local fallback'
            : mode === 'local-no-llm'
              ? 'Local'
              : 'Ready'

  return (
    <section className="panel coach-chat">
      <div className="coach-chat__head">
        <div className="coach-avatar" aria-hidden="true">
          <Sparkles size={18} />
        </div>
        <div>
          <h2>Your study coach</h2>
          <p>
            {mode === 'ai'
              ? 'Your study log, plus your uploaded textbooks.'
              : 'Local, private and built from your own log.'}
          </p>
        </div>
        <span
          className={`live-pill${
            mode === 'offline' || mode === 'blocked'
              ? ' live-pill--offline'
              : mode === 'connect'
                ? ' live-pill--connect'
                : ''
          }`}
        >
          <span className="status-dot" /> {pillLabel}
        </span>
      </div>

      {mode === 'connect' ? (
        <div className="coach-connect" role="status">
          <p>
            <strong>Use the AI coach on this device.</strong> Connect this page
            to the HELIOS backend running here. Your browser may ask to allow
            local network access; without it, the built-in local coach keeps
            working.
          </p>
          <button type="button" onClick={onConnect}>
            Connect AI
          </button>
        </div>
      ) : null}

      {mode === 'blocked' ? (
        <div className="coach-connect coach-connect--blocked" role="status">
          <p>
            <strong>Local network access is blocked for this site.</strong> Open
            the site controls next to the address bar, allow{' '}
            <em>Loopback network</em>, then check again. The built-in local
            coach keeps working either way.
          </p>
          <button type="button" onClick={onRetryAccess}>
            Check again
          </button>
        </div>
      ) : null}

      <div
        className="chat-stream"
        ref={scrollRef}
        aria-live="polite"
        aria-busy={pending}
      >
        {[...opening, ...asked].map((message) => (
          <div
            className={`chat-message chat-message--${message.role}${
              message.pending ? ' is-pending' : ''
            }`}
            key={message.id}
          >
            <span className="chat-message__tag">
              {message.role === 'coach' ? 'Coach' : 'You'}
            </span>
            <p>{message.text}</p>
            {message.sources?.length ? (
              <div className="chat-message__sources">
                <span>Sources</span>
                {message.sources.map((source, index) => (
                  <span key={`${source.documentId}-${source.chunkIndex}`}>
                    [{index + 1}] {source.documentName}
                    {source.page ? `, p. ${source.page}` : ''}
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        ))}
      </div>

      <div className="prompt-cloud" aria-label="Suggested questions">
        {COACH_PROMPTS.map((prompt) => (
          <button
            type="button"
            key={prompt.id}
            disabled={pending}
            onClick={() => ask(prompt.id, prompt.label)}
          >
            <Sparkles size={12} aria-hidden="true" />
            {prompt.label}
          </button>
        ))}
      </div>

      <form className="coach-ask" onSubmit={askTypedQuestion}>
        <label className="sr-only" htmlFor="coach-question">
          Ask your study coach
        </label>
        <input
          id="coach-question"
          ref={inputRef}
          type="text"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Ask about a subject, goal or streak…"
          autoComplete="off"
          enterKeyHint="send"
          maxLength={180}
        />
        <button
          type="submit"
          className="coach-ask__send"
          disabled={!draft.trim() || pending}
          aria-label="Send question to coach"
        >
          <Send size={15} aria-hidden="true" />
        </button>
      </form>

      {aiNotice ? (
        <p className="coach-notice" role="status">
          {aiNotice}
        </p>
      ) : null}

      <p className="console-note">
        <ShieldCheck size={13} aria-hidden="true" />
        {mode === 'ai'
          ? 'AI answers come from your local backend and can cite uploaded textbooks. Only your question, recent chat and a short week summary are sent.'
          : mode === 'local-no-llm'
            ? 'Backend online, but no LLM is configured yet. Using the transparent local rule-based coach.'
            : mode === 'connect'
              ? 'Connect this page to the HELIOS backend on this device to turn on the AI coach. Until then, the transparent local coach is used.'
              : mode === 'blocked'
                ? 'Local network access is blocked for this site. Using the transparent rule-based coach — nothing leaves your browser.'
                : mode === 'offline'
                  ? 'Local AI backend is offline. Using the transparent rule-based coach — nothing leaves your browser.'
                  : 'This is a transparent rule-based coach. Nothing leaves your browser.'}
      </p>
    </section>
  )
}

export function Coach({
  metrics,
  sessions,
  exam,
  onAddSession,
  onViewRecords,
}: CoachProps) {
  const insights = generateCoachInsights(metrics, sessions)
  const maxMinutes = Math.max(...metrics.dailyPoints.map((point) => point.minutes), 1)
  const gated = apiEnabled && loopbackAccessRequired
  const [access, setAccess] = useState<LoopbackAccessState | 'checking'>(
    gated ? 'checking' : 'granted',
  )
  const [backendState, setBackendState] = useState<
    'checking' | 'ready' | 'offline'
  >(apiEnabled && !gated ? 'checking' : 'offline')
  const [health, setHealth] = useState<BackendHealth | null>(null)
  const [connectAttempted, setConnectAttempted] = useState(false)
  const connectingRef = useRef(false)

  const refreshHealth = useCallback(async (showChecking = false) => {
    if (!apiEnabled) return
    if (showChecking) setBackendState('checking')
    try {
      setHealth(await getBackendHealth())
      setBackendState('ready')
    } catch {
      setHealth(null)
      setBackendState('offline')
    }
  }, [])

  useEffect(() => {
    if (!gated) return
    let cancelled = false
    let stop: (() => void) | undefined
    void observeLoopbackAccess((state) => {
      if (!cancelled) setAccess(state)
    }).then((cleanup) => {
      if (cancelled) cleanup()
      else stop = cleanup
    })
    return () => {
      cancelled = true
      stop?.()
    }
  }, [gated])

  const canReachBackend = apiEnabled && (!gated || access === 'granted')

  useEffect(() => {
    if (!canReachBackend || connectingRef.current) return
    // Reading backend status is external synchronization.
    // oxlint-disable-next-line react/set-state-in-effect
    void refreshHealth(true)
  }, [canReachBackend, refreshHealth])

  const connectBackend = useCallback(() => {
    // Runs directly from the click so the browser sees a user gesture when it
    // asks for loopback network permission.
    connectingRef.current = true
    setConnectAttempted(true)
    void refreshHealth(true).finally(() => {
      connectingRef.current = false
    })
  }, [refreshHealth])

  const retryAccess = useCallback(async () => {
    if (!gated) return
    setAccess(await getLoopbackAccessState())
  }, [gated])

  const coachMode: CoachMode = !apiEnabled
    ? 'local'
    : gated && access === 'checking'
      ? 'checking'
      : gated &&
          (access === 'prompt' ||
            (access === 'unsupported' &&
              !(connectAttempted && backendState === 'offline')))
        ? backendState === 'checking'
          ? 'checking'
          : 'connect'
        : gated && access === 'denied'
          ? 'blocked'
          : backendState === 'checking'
            ? 'checking'
            : backendState === 'offline'
              ? 'offline'
              : health?.llm.configured
                ? 'ai'
                : 'local-no-llm'

  return (
    <div className="page page--coach">
      <header className="page-heading">
        <div>
          <span className="range-pill">
            <BrainCircuit size={14} aria-hidden="true" />
            {formatRange(metrics.windowStart, metrics.windowEnd)}
          </span>
          <h1>A coach that reads your log.</h1>
          <p className="page-heading__sub">
            Quiet patterns, honest observations and one sensible next move — all
            from the sessions you have already saved.
          </p>
        </div>
        <div className="page-heading__aside">
          <button type="button" className="btn btn--ghost" onClick={onViewRecords}>
            View raw log <ArrowRight size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => onAddSession()}
          >
            <Plus size={15} aria-hidden="true" /> Log session
          </button>
        </div>
      </header>

      <div className="coach-layout">
        <CoachChat
          metrics={metrics}
          sessions={sessions}
          mode={coachMode}
          onConnect={connectBackend}
          onRetryAccess={() => {
            void retryAccess()
          }}
        />

        <aside className="coach-aside">
          <section className="panel coach-week-panel">
            <div className="panel-head">
              <div>
                <p className="card-kicker">This week</p>
                <h2>Your rhythm</h2>
              </div>
              <span className="sync-pill">
                <span className="status-dot" /> Synced
              </span>
            </div>

            <div className="mini-week" aria-label="Daily study minutes for the last 7 days">
              {metrics.dailyPoints.map((point) => (
                <div
                  className={`mini-week__day ${point.isToday ? 'is-today' : ''}`}
                  key={point.date}
                  title={`${point.date}: ${formatDuration(point.minutes)}`}
                >
                  <span className="mini-week__track">
                    <span
                      className="mini-week__bar"
                      style={{
                        height:
                          point.minutes > 0
                            ? `${Math.max(
                                4,
                                (point.minutes / maxMinutes) * 100,
                              )}%`
                            : '0%',
                      }}
                    />
                  </span>
                  <small>{new Date(`${point.date}T12:00:00`).getDate()}</small>
                </div>
              ))}
            </div>

            <div className="coach-stat-grid">
              <section className="coach-stat">
                <span>
                  <Target size={15} aria-hidden="true" /> Goal gap
                </span>
                <strong>
                  {metrics.achieved ? 'Cleared' : `${metrics.remainingHoursLabel}h`}
                </strong>
                <small>
                  {metrics.achieved
                    ? `${formatDuration(metrics.overMinutes)} over`
                    : 'left this week'}
                </small>
              </section>
              <section className="coach-stat">
                <span>
                  <Flame size={15} aria-hidden="true" /> Streak
                </span>
                <strong>
                  {metrics.streak}
                  <small>d</small>
                </strong>
                <small>
                  {metrics.streak > 0 ? 'consecutive study' : 'start today'}
                </small>
              </section>
            </div>

            <p className="coach-week-note">
              {formatHoursNumber(metrics.totalHours)}h of {metrics.goalHours}h
              logged this week.
            </p>
          </section>

          {exam ? (
            <section className="panel exam-panel">
              <CalendarClock size={18} aria-hidden="true" />
              <div>
                <span>Next milestone</span>
                <strong>{exam.label}</strong>
              </div>
              <p>
                <strong>{exam.days}</strong>
                <small>{exam.days === 1 ? 'day' : 'days'}</small>
              </p>
            </section>
          ) : null}

          {canReachBackend && backendState === 'ready' ? (
            <TextbookLibrary
              onLibraryChange={() => {
                void refreshHealth()
              }}
            />
          ) : null}
        </aside>
      </div>

      <div className="section-heading learning-map-heading">
        <div>
          <p className="card-kicker">A diagram of your learning</p>
          <h2>Your revision landscape</h2>
        </div>
        <p className="learning-map-heading__hint">
          <Compass size={14} aria-hidden="true" />
          <span>Tap a stop to read the signal behind it.</span>
          <span className="learning-map-heading__hint-swipe">
            Swipe to explore the route.
          </span>
        </p>
      </div>

      <LearningMap
        sessions={sessions}
        metrics={metrics}
        onAddSession={onAddSession}
      />

      <div className="section-heading">
        <div>
          <p className="card-kicker">From your saved sessions</p>
          <h2>What your coach sees</h2>
        </div>
        <Sparkles size={19} aria-hidden="true" />
      </div>

      <div className="insight-grid">
        {insights.map((insight) => (
          <article
            className={`panel insight-card insight-card--${insight.tone}`}
            key={insight.id}
          >
            <span className="insight-card__icon" aria-hidden="true">
              <InsightGlyph tone={insight.tone} />
            </span>
            <p className="card-kicker">{insight.tag}</p>
            <h3>{insight.title}</h3>
            <p>{insight.body}</p>
          </article>
        ))}
      </div>
    </div>
  )
}
