import type { Theme } from '@reach-group/graphene-react'
import type { TreeTheme } from '@reach-group/graphene-react/tree'
import type { Mode } from './theme'

export type { Mode } from './theme'

/**
 * Graph colours derived from the Graphene banner. The categorical hues are the banner's
 * node colours (blue, orange, yellow) widened to six; crimson stays reserved for the
 * accent, selection and anomalies so it keeps its meaning inside a graph.
 */
export const categorical = ['#5cc4ff', '#ff9a4d', '#c39bff', '#5fd4a8', '#ff8fb8', '#ffd166'] as const
export const neutral = '#a99a9d'
export const crimson = '#d03339'

export const graphThemes = {
  dark: {
    background: '#000000',
    text: '#f6e9eb',
    edge: '#9c8186',
    selection: '#ffffff',
    palette: categorical,
  },
  light: {
    background: '#ffffff',
    text: '#2a0d12',
    edge: '#7a5a60',
    selection: '#2a0d12',
    palette: ['#0f79b8', '#b85a12', '#7651c4', '#1f8566', '#b3416d', '#8f6a00'],
  },
} satisfies Record<Mode, Theme>

export const treeThemes = {
  dark: {
    background: '#000000', grid: '#24161a', gridSize: 24, node: '#000000', text: '#f6e9eb', border: '#3f2a2f',
    selection: '#d03339', edge: '#5e454a', highlightedEdge: '#f6e9eb', relationship: '#ff9a4d',
  },
  light: {
    background: '#ffffff', grid: '#f1e3e5', gridSize: 24, node: '#ffffff', text: '#2a0d12', border: '#dcc5c9',
    selection: '#d03339', edge: '#c2a7ac', highlightedEdge: '#2a0d12', relationship: '#b85a12',
  },
} satisfies Record<Mode, TreeTheme>

/** Darkens the dark-mode hues so the same data stays legible on white. */
export function createColourResolver(mode: Mode) {
  const colours = new Map<string, string>()
  return (color: string | undefined) => {
    if (mode === 'dark' || !color) return color
    let resolved = colours.get(color)
    if (!resolved) {
      const rgb = Number.parseInt(color.slice(1), 16)
      const channels = [rgb >> 16, (rgb >> 8) & 255, rgb & 255]
      resolved = `#${channels.map(channel => Math.round(channel * .63).toString(16).padStart(2, '0')).join('')}`
      colours.set(color, resolved)
    }
    return resolved
  }
}
