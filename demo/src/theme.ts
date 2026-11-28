import { useSyncExternalStore } from 'react'

export type Mode = 'dark' | 'light'

const storageKey = 'graphene-theme'
const lightQuery = '(prefers-color-scheme: light)'
const listeners = new Set<() => void>()

function stored(): Mode | undefined {
  try {
    const value = localStorage.getItem(storageKey)
    return value === 'light' || value === 'dark' ? value : undefined
  } catch {
    return undefined
  }
}

function system(): Mode {
  return typeof matchMedia === 'function' && matchMedia(lightQuery).matches ? 'light' : 'dark'
}

function current(): Mode {
  const value = document.documentElement.dataset.theme
  return value === 'light' || value === 'dark' ? value : stored() ?? system()
}

function apply(mode: Mode) {
  const root = document.documentElement
  if (root.dataset.theme === mode) return
  root.dataset.theme = mode
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  if (listeners.size === 1) {
    window.addEventListener('storage', onStorage)
    matchMedia(lightQuery).addEventListener('change', onSystemChange)
  }
  return () => {
    listeners.delete(listener)
    if (!listeners.size) {
      window.removeEventListener('storage', onStorage)
      matchMedia(lightQuery).removeEventListener('change', onSystemChange)
    }
  }
}

/** Another tab changed the preference. */
function onStorage(event: StorageEvent) {
  if (event.key === storageKey || event.key === null) apply(stored() ?? system())
}

/** Follow the operating system until the visitor picks a mode. */
function onSystemChange() {
  if (!stored()) apply(system())
}

/** Switches the whole site, and every renderer reading `useTheme`, to one mode. */
export function setMode(mode: Mode) {
  try {
    localStorage.setItem(storageKey, mode)
  } catch {
    // The switch still applies for this session when storage is unavailable.
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const transition = !reduced && 'startViewTransition' in document
    ? (document.startViewTransition as (callback: () => void) => unknown).bind(document)
    : undefined
  if (transition) transition(() => apply(mode))
  else apply(mode)
}

export function useTheme() {
  return useSyncExternalStore(subscribe, current, () => 'dark' as Mode)
}
