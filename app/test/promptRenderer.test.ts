import { useEffect, useRef, useState, useSyncExternalStore, type ReactElement } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { Prompt, PromptCard } from '../src/renderer/src/windows/Prompt'
import { applyAppIcon } from '../src/renderer/src/appIcon'
import type { PromptAction, PromptView } from '../src/shared/types'

vi.mock('react', async original => ({ ...await original<typeof import('react')>(), useEffect: vi.fn(), useRef: vi.fn(), useState: vi.fn(), useSyncExternalStore: vi.fn() }))
afterEach(() => { vi.resetAllMocks(); vi.useRealTimers(); vi.unstubAllGlobals(); applyAppIcon('dynamic') })

// The component's actual hooks and handlers, with a deterministic clock and no browser or native window.
function hooks() {
  vi.useFakeTimers(); vi.setSystemTime(0)
  let cursor = 0, effects: Array<() => void> = []
  const slots: any[] = []
  vi.mocked(useState).mockImplementation((initial?: any) => {
    const at = cursor++
    if (!(at in slots)) slots[at] = typeof initial === 'function' ? initial() : initial
    return [slots[at], (next: any) => { slots[at] = typeof next === 'function' ? next(slots[at]) : next }] as any
  })
  vi.mocked(useRef).mockImplementation(initial => slots[cursor++] ??= { current: initial })
  // a store outside React: each render reads what it holds now
  vi.mocked(useSyncExternalStore).mockImplementation((_subscribe, read) => read())
  vi.mocked(useEffect).mockImplementation((fn, deps) => {
    const at = cursor++, old = slots[at]
    if (!old || deps?.some((v, i) => !Object.is(v, old.deps[i]))) effects.push(() => {
      old?.cleanup?.(); slots[at] = { deps, cleanup: fn() }
    })
  })
  return {
    render<T>(fn: () => T) { cursor = 0; effects = []; const tree = fn(); effects.forEach(effect => effect()); return tree },
    unmount() { slots.forEach(slot => slot?.cleanup?.()) },
  }
}
const start: PromptView = { kind: 'start', key: 'call', app: 'Zoom', title: 'Standup' }
const reminder: PromptView = { kind: 'reminder', key: 'event', title: 'Standup', start: 180_000, end: 3_180_000 }
function find(tree: any, testid: string): ReactElement<any> | undefined {
  if (!tree || typeof tree !== 'object') return
  if (tree.props?.['data-testid'] === testid) return tree
  for (const child of [tree.props?.children].flat(Infinity)) { const found = find(child, testid); if (found) return found }
}

it.each(['onPointerEnter', 'onFocusCapture'] as const)('%s permanently cancels dismissal even before the next render, without leave/blur restarting it', handler => {
  const h = hooks(), onAction = vi.fn()
  let tree = h.render(() => PromptCard({ view: start, onAction }))
  vi.advanceTimersByTime(11_999)
  tree.props[handler]()
  vi.advanceTimersByTime(1) // synchronous cancellation, before React renders pinned=true
  tree = h.render(() => PromptCard({ view: { ...start }, onAction }))
  expect(tree.props['data-paused']).toBe(true)
  tree.props.onPointerLeave?.(); tree.props.onBlurCapture?.()
  vi.advanceTimersByTime(90_000)
  expect(onAction).not.toHaveBeenCalled()
  expect(find(tree, 'prompt-countdown')).toBeDefined()
  h.unmount()
})

it('dismisses an untouched offer once after 12 seconds without restarting on a rerender', () => {
  const h = hooks(), onAction = vi.fn()
  h.render(() => PromptCard({ view: start, onAction }))
  vi.advanceTimersByTime(11_000)
  h.render(() => PromptCard({ view: { ...start }, onAction: action => onAction(action) }))
  vi.advanceTimersByTime(1000)
  expect(onAction).toHaveBeenCalledExactlyOnceWith('close')
  h.unmount()
})

it('the reminder remains through 3m, 2m, 1m and Now, including during hover or focus', () => {
  const h = hooks(), onAction = vi.fn()
  for (const [minute, label] of ['in 3m', 'in 2m', 'in 1m', 'Now'].entries()) {
    if (minute) vi.advanceTimersByTime(60_000)
    const tree = h.render(() => PromptCard({ view: reminder, onAction }))
    tree.props.onPointerEnter(); tree.props.onFocusCapture()
    expect(find(tree, 'prompt-time')!.props.children[0].props.children).toBe(label)
    expect(find(tree, 'prompt-countdown')).toBeUndefined()
  }
  expect(onAction).not.toHaveBeenCalled()
  h.unmount()
  expect(vi.getTimerCount()).toBe(0)
})

it('starts one dismissal timer on an untouched in-place handoff and preserves prior interaction', () => {
  const h = hooks(), onAction = vi.fn()
  h.render(() => PromptCard({ view: reminder, onAction }))
  vi.advanceTimersByTime(180_000)
  const tree = h.render(() => PromptCard({ view: start, onAction }))
  expect(find(tree, 'prompt-title')!.props.children).toBe('Standup')
  expect(find(tree, 'prompt-countdown')).toBeDefined()
  vi.advanceTimersByTime(6000)
  tree.props.onPointerEnter()
  h.render(() => PromptCard({ view: start, onAction }))
  vi.advanceTimersByTime(60_000)
  expect(onAction).not.toHaveBeenCalled()
  h.unmount()
})

it.each([['Zoom', 'Zoom call'], [null, 'Meeting']] as const)('keeps the %s fallback without a calendar title', (app, name) => {
  const h = hooks()
  const tree = h.render(() => PromptCard({ view: { ...start, app, title: '' }, onAction: vi.fn() }))
  expect(find(tree, 'prompt-title')!.props.children).toBe(name)
  h.unmount()
})

it.each([['ribbon', true], ['sprout', true], ['dynamic', undefined], ['tiers', undefined]] as const)('with the %s icon picked, the card is marked plain: %s', (icon, plain) => {
  const h = hooks()
  applyAppIcon(icon)
  expect(h.render(() => PromptCard({ view: reminder, onAction: vi.fn() })).props['data-plain']).toBe(plain)
  h.unmount()
})

it('does not start a dismissal timer when a previously focused reminder becomes Take notes?', () => {
  const h = hooks(), onAction = vi.fn()
  h.render(() => PromptCard({ view: reminder, onAction })).props.onFocusCapture()
  const tree = h.render(() => PromptCard({ view: start, onAction }))
  vi.advanceTimersByTime(60_000)
  expect(tree.props['data-paused']).toBe(true)
  expect(onAction).not.toHaveBeenCalled()
  h.unmount()
})

it('does not keep the next call offer open because an earlier reminder was hovered', () => {
  const h = hooks(), onAction = vi.fn()
  h.render(() => PromptCard({ view: reminder, onAction })).props.onPointerEnter()
  h.render(() => PromptCard({ view: { ...reminder, key: 'another' }, onAction }))
  h.render(() => PromptCard({ view: start, onAction }))
  vi.advanceTimersByTime(12_000)
  expect(onAction).toHaveBeenCalledExactlyOnceWith('close')
  h.unmount()
})

it('uses the right actions and clears timers on unmount', () => {
  const h = hooks(), onAction = vi.fn<(action: PromptAction) => void>()
  const tree = h.render(() => PromptCard({ view: reminder, onAction }))
  find(tree, 'prompt-join-record')!.props.onClick()
  find(tree, 'prompt-not-now')!.props.onClick()
  expect(onAction.mock.calls).toEqual([['join-record'], ['close']])
  h.render(() => PromptCard({ view: start, onAction }))
  h.unmount(); vi.advanceTimersByTime(60_000)
  expect(onAction).toHaveBeenCalledTimes(2)
})

// the screen button on the Take notes card (a Mac): reading the call's window is chosen for each card
const withScreen: PromptView = { ...start, screen: true }
it('the screen button is only on a card that can offer it, asks main when turned on, and Start recording then reads the screen', () => {
  const h = hooks(), onAction = vi.fn<(action: PromptAction) => void>(), onScreen = vi.fn(async (_on: boolean) => true)
  expect(find(h.render(() => PromptCard({ view: start, onAction, onScreen })), 'prompt-screen')).toBeUndefined()
  let tree = h.render(() => PromptCard({ view: withScreen, onAction, onScreen }))
  expect(find(tree, 'prompt-screen')!.props['aria-pressed']).toBe(false)
  expect(find(tree, 'prompt-take-notes')!.props.children).toBe('Start recording')
  find(tree, 'prompt-take-notes')!.props.onClick()
  find(tree, 'prompt-screen')!.props.onClick()
  expect(onScreen).toHaveBeenCalledExactlyOnceWith(true)
  tree = h.render(() => PromptCard({ view: withScreen, onAction, onScreen }))
  expect(find(tree, 'prompt-screen')!.props['aria-pressed']).toBe(true)
  expect(find(tree, 'prompt-take-notes')!.props.children).toBe('Record with screen')
  find(tree, 'prompt-take-notes')!.props.onClick()
  expect(onAction.mock.calls).toEqual([['take-notes'], ['take-notes-screen']])
  find(tree, 'prompt-screen')!.props.onClick()
  expect(onScreen).toHaveBeenLastCalledWith(false)
  h.unmount()
})

it('with Screen Recording off the card says how to allow it, until the button is turned off; another card starts with it off', async () => {
  const h = hooks(), onScreen = vi.fn(async (_on: boolean) => false)
  vi.stubGlobal('window', { yogurt: { permissions: { open: vi.fn() } } })
  let tree = h.render(() => PromptCard({ view: withScreen, onAction: vi.fn(), onScreen }))
  expect(find(tree, 'prompt-screen-access')).toBeUndefined()
  find(tree, 'prompt-screen')!.props.onClick()
  await Promise.resolve(); await Promise.resolve()
  tree = h.render(() => PromptCard({ view: withScreen, onAction: vi.fn(), onScreen }))
  expect(find(tree, 'prompt-screen-access')).toBeDefined()
  find(tree, 'prompt-screen-settings')!.props.onClick()
  expect(window.yogurt.permissions.open).toHaveBeenCalledWith('systemAudio')
  expect(find(h.render(() => PromptCard({ view: { ...withScreen, key: 'other' }, onAction: vi.fn(), onScreen })), 'prompt-screen-access')).toBeUndefined()
  tree = h.render(() => PromptCard({ view: withScreen, onAction: vi.fn(), onScreen }))
  find(tree, 'prompt-screen')!.props.onClick()
  tree = h.render(() => PromptCard({ view: withScreen, onAction: vi.fn(), onScreen }))
  expect(find(tree, 'prompt-screen-access')).toBeUndefined()
  h.unmount()
})

it('a late initial IPC snapshot cannot overwrite the live in-place handoff', async () => {
  const h = hooks()
  let resolve!: (view: PromptView) => void, publish!: (view: PromptView) => void
  const off = vi.fn()
  vi.stubGlobal('window', { yogurt: { prompt: { state: () => new Promise<PromptView>(done => { resolve = done }), onState: (cb: typeof publish) => { publish = cb; return off } } } })
  h.render(Prompt)
  publish(start); resolve(reminder); await Promise.resolve()
  expect(h.render(Prompt).props.view).toEqual(start)
  h.unmount(); expect(off).toHaveBeenCalledOnce()
})
