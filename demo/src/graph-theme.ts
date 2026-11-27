import type { Theme } from '@reach-group/graphene-react'

export type Mode = 'dark' | 'light'

const storageKey = 'graphene-theme'

export const graphThemes = {
  dark: {
    background: '#000000',
    text: '#f1f1f1',
    edge: '#a0a0a0',
    selection: '#ffffff',
    palette: ['#ae97f4', '#62cfa7', '#75adf2', '#e9b466', '#e98eb3', '#74cdd8'],
  },
  light: {
    background: '#FFFFFF',
    text: '#222222',
    edge: '#515151',
    selection: '#171717',
    palette: ['#6444a7', '#23775c', '#2966a9', '#8f571d', '#a4446d', '#267680'],
  },
} satisfies Record<Mode, Theme>

export function readMode(): Mode {
  try {
    return localStorage.getItem(storageKey) === 'light' ? 'light' : 'dark'
  } catch {
    return 'dark'
  }
}

export function saveMode(mode: Mode) {
  try {
    localStorage.setItem(storageKey, mode)
  } catch {
    // The toggle still works for the current session when storage is unavailable.
  }
}

export function createColorResolver(mode: Mode) {
  const colors = new Map<string, string>()
  return (color: string | undefined) => {
    if (mode === 'dark' || !color) return color
    let resolved = colors.get(color)
    if (!resolved) {
      const rgb = Number.parseInt(color.slice(1), 16)
      const channels = [rgb >> 16, (rgb >> 8) & 255, rgb & 255]
      resolved = `#${channels.map(channel => Math.round(channel * .63).toString(16).padStart(2, '0')).join('')}`
      colors.set(color, resolved)
    }
    return resolved
  }
}
