import { ActionTooltip } from '../components/ActionTooltip'
import { useEffect, useRef, useState, type Ref } from 'react'
import { Monitor, X } from '../components/Icons'
import type { PromptAction, PromptView } from '../../../shared/types'
import { t } from '../../../shared/i18n'
import { eventTimeRange } from '../../../shared/dates'
import { AppIcon } from '../components/Logo'
import { colouredAppIcon } from '../../../shared/appIcon'
import { useAppIcon } from '../appIcon'
import { reportRendererError } from '../rendererErrors'

/** The small card stays mounted when a calendar reminder becomes a live-call offer. */
export function Prompt() {
  const [view, setView] = useState<PromptView | null>(null)
  useEffect(() => {
    let changed = false
    const off = window.yogurt.prompt.onState(next => { changed = true; setView(next) })
    void window.yogurt.prompt.state().then(initial => { if (!changed) setView(initial) })
    return () => { changed = true; off() }
  }, [])
  if (!view) return <div className="h-full bg-bg" />
  // Measure on a new reminder or language, independently of the clock ticking inside the card.
  const measure = (card: HTMLDivElement | null) => {
    if (!card || view.kind === 'stop') return
    try {
      window.yogurt.prompt.size(view.key, view.kind === 'reminder' ? reminderWidth(card) : undefined)
    } catch (error) {
      // Leave the reminder usable at full width if it cannot be measured.
      reportRendererError(error)
    }
  }
  const act = (action: PromptAction) => window.yogurt.prompt.act(action, view.kind === 'reminder' ? view.key : undefined)
  return <PromptCard ref={measure} view={view} onAction={act} onScreen={on => window.yogurt.prompt.screen(on)} />
}

/** "in 3m" before the start, "Now" for the first three minutes, then "3m ago" until the reminder closes. */
export function reminderTime(start: number, now: number): string {
  if (now < start) return t('in {count}m', { count: Math.ceil((start - now) / 60_000) })
  const late = Math.floor((now - start) / 60_000)
  return late < 3 ? t('Now') : t('{count}m ago', { count: late })
}

/** Allow for the widest clock label so the card stays still as the meeting starts. */
function reminderWidth(card: HTMLElement): number {
  const sample = card.cloneNode(true) as HTMLElement
  sample.style.cssText = 'position:absolute;visibility:hidden;width:max-content'
  const time = sample.querySelector('.call-prompt-title')!
  // The countdown and elapsed minutes use single, tabular digits.
  for (const label of [t('in {count}m', { count: 3 }), t('Now'), t('{count}m ago', { count: 3 })]) {
    const row = time.cloneNode(true) as HTMLElement
    row.querySelector('[role=timer]')!.textContent = label
    time.after(row)
  }
  card.after(sample)
  try { return sample.getBoundingClientRect().width }
  finally { sample.remove() }
}

/** onScreen: the screen button turned on or off; resolves false when Screen Recording is off (the Mac was asked) */
export function PromptCard({ view, onAction, onScreen, ref }: { view: PromptView; onAction(action: PromptAction): void; onScreen?(on: boolean): Promise<boolean>; ref?: Ref<HTMLDivElement> }) {
  const [pinned, setPinned] = useState(false)
  const [now, setNow] = useState(Date.now)
  // reading the call's window is chosen per call: off each time a card shows, so the choice is tied to the card's key.
  // blocked: Screen Recording is off, so the card says how to allow it (the call still records its sound)
  const [choice, setChoice] = useState<{ key: string; blocked: boolean } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const action = useRef(onAction)
  action.current = onAction
  const start = view.kind === 'start', reminder = view.kind === 'reminder'
  const [fromReminder] = useState(reminder)
  const reminderKey = reminder ? view.key : undefined
  const screen = view.kind === 'start' && !!view.screen && choice?.key === view.key
  const blocked = screen && !!choice?.blocked
  const toggleScreen = () => {
    if (view.kind !== 'start') return
    const key = view.key, on = !screen
    setChoice(on ? { key, blocked: false } : null)
    void onScreen?.(on).then(allowed => setChoice(c => on && !allowed && c?.key === key ? { key, blocked: true } : c), () => {})
  }
  const pin = () => {
    clearTimeout(timer.current)
    setPinned(true)
  }
  useEffect(() => {
    if (!start || pinned) return
    timer.current = setTimeout(() => action.current('close'), 12_000)
    return () => clearTimeout(timer.current)
  }, [start, pinned])
  useEffect(() => {
    if (reminderKey === undefined) return
    setPinned(false)
    setNow(Date.now())
    const tick = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(tick)
  }, [reminderKey])

  const name = view.title || (start && view.app ? t('{app} call', { app: view.app }) : t('Meeting'))
  // Beside a green or red icon the purple countdown and time read as a second, stray colour: they go neutral.
  const plain = colouredAppIcon(useAppIcon())
  return (
    <div ref={ref} data-testid="prompt" data-kind={view.kind} data-from-reminder={fromReminder} data-paused={pinned} data-plain={plain || undefined} className="call-prompt"
      onPointerEnter={pin} onFocusCapture={pin}>
      {start && <span data-testid="prompt-countdown" className="call-prompt-countdown" aria-hidden="true" />}
      <div className="call-prompt-heading">
        <AppIcon className="call-prompt-icon" />
        <div className="min-w-0 flex-1">
          <p data-testid="prompt-heading" className="call-prompt-label" title={reminder ? name : undefined}>{reminder ? name : start ? t('Take notes?') : t('Stop recording?')}</p>
          {reminder ? <p data-testid="prompt-time" className="call-prompt-title" title={eventTimeRange(view.start, view.end)}>
            <span className="call-prompt-relative" role="timer" aria-live="off">{reminderTime(view.start, now)}</span>
            {' · '}{eventTimeRange(view.start, view.end)}
          </p> : <p data-testid="prompt-title" className="call-prompt-title" title={view.title || name}>{name}</p>}
        </div>
      </div>
      <div className="call-prompt-actions">
        {reminder ? <>
          <button data-testid="prompt-join-record" className="workspace-button" onClick={() => onAction('join-record')}>
            {t('Join and record')}
          </button>
          <button data-testid="prompt-not-now" className="workspace-button" onClick={() => onAction('close')}>
            {t('Not now')}
          </button>
        </> : start ? (
          <>
            {view.screen && (
              <button data-testid="prompt-screen" aria-pressed={screen} aria-label={t("Also read the call's screen")} title={t("Also read the call's screen")}
                className="ghost-btn workspace-icon call-prompt-screen" onClick={toggleScreen}>
                <Monitor size={16} aria-hidden="true" />
              </button>
            )}
            <button data-testid="prompt-take-notes" className="workspace-button" onClick={() => onAction(screen ? 'take-notes-screen' : 'take-notes')}>
              {screen ? t('Record with screen') : t('Start recording')}
            </button>
          </>
        ) : (
          <>
            <button data-testid="prompt-keep-going" className="workspace-button" onClick={() => onAction('keep-going')}>
              {t('Keep going')}
            </button>
            <button data-testid="prompt-stop" className="workspace-button primary" onClick={() => onAction('stop')}>
              {t('Stop')}
            </button>
          </>
        )}
      </div>
      {!reminder && <ActionTooltip><button data-testid={start ? 'prompt-close' : 'prompt-dismiss-stop'} aria-label={t(start ? 'Not now' : 'Close')} className="ghost-btn workspace-icon" onClick={() => onAction('close')}>
        <X size={16} aria-hidden="true" />
      </button></ActionTooltip>}
      {start && blocked && (
        <div data-testid="prompt-screen-access" className="call-prompt-screen-access" role="status">
          <p>{t('Allow screen recording for Yogurt, then reopen it when asked.')}</p>
          {/* screen recording shares call audio's pane (Screen & System Audio Recording) */}
          <button data-testid="prompt-screen-settings" className="workspace-button" onClick={() => void window.yogurt.permissions.open('systemAudio')}>{t('Open Settings')}</button>
        </div>
      )}
    </div>
  )
}
