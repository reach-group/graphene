import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react'
import reachDark from '../../lib/graphene-react/assets/reach-logo/dark.svg?raw'
import reachLight from '../../lib/graphene-react/assets/reach-logo/light.svg?raw'
import { setMode, useTheme } from './theme'

const paths = {
  settings: 'M4 6h16M4 12h16M4 18h16M8 4v4m8 2v4m-6 2v4',
  groups: 'M10 10 6 7m8 3 4-3m-6 7v4M6 5a2 2 0 1 0-4 0 2 2 0 0 0 4 0Zm16 0a2 2 0 1 0-4 0 2 2 0 0 0 4 0ZM15 12a3 3 0 1 0-6 0 3 3 0 0 0 6 0Zm-1 8a2 2 0 1 0-4 0 2 2 0 0 0 4 0Z',
  fit: 'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5m-3-10v4m-2-2h4',
  cube: 'M12 3 4 7.5v9l8 4.5 8-4.5v-9L12 3Zm0 9 8-4.5M4 7.5l8 4.5v9',
  plane: 'M12 4 21 12l-9 8-9-8 9-8Zm-9 8h18m-9-8v16',
  activity: 'M3 12h4l3-7 4 14 3-7h4',
  help: 'M22 12a10 10 0 1 0-20 0 10 10 0 0 0 20 0ZM9 9a3 3 0 1 1 4.4 2.6c-1 .6-1.4 1.4-1.4 2.4m0 3h.01',
  sun: 'M16 12a4 4 0 1 0-8 0 4 4 0 0 0 8 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19m0-14-1.5 1.5m-11 11L5 19',
  moon: 'M20 15.1A9 9 0 0 1 8.9 4 9 9 0 1 0 20 15.1Z',
  close: 'M6 6l12 12M18 6 6 18',
  reset: 'M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5',
  copy: 'M9 9h10v11H9zM5 15V4h10',
  check: 'm5 12.5 4.5 4.5L19 7',
  external: 'M14 4h6v6m0-6-9 9M18 14v6H4V6h6',
  arrowDown: 'M12 4v16m-6-6 6 6 6-6',
  github: 'M9 19c-4.3 1.4-4.3-2.5-6-3m12 5v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12.3 12.3 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21',
}

export type IconName = keyof typeof paths

export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  return <svg className="ui-icon" viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor"
    strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d={paths[name]} />
  </svg>
}

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string
  icon: IconName
  ref?: Ref<HTMLButtonElement>
  /** Where the tooltip opens relative to the button. */
  tip?: 'top' | 'bottom' | 'none'
}

export function IconButton({ label, icon, tip = 'top', className, ...buttonProps }: IconButtonProps) {
  return (
    <button {...buttonProps} type="button" className={`ui-icon-button${className ? ` ${className}` : ''}`} aria-label={label}
      data-tip={tip}>
      <Icon name={icon} size={17} />
      {tip !== 'none' && <span className="ui-tooltip" aria-hidden="true">{label}</span>}
    </button>
  )
}

/** A lattice cell from the banner with a hub node joined to three alternating vertices. */
export function HexMark({ size = 22 }: { size?: number }) {
  return <svg className="ui-mark" viewBox="0 0 32 32" width={size} height={size} aria-hidden="true" focusable="false">
    <path d="M16 2.5 27.7 9.25v13.5L16 29.5 4.3 22.75V9.25Z" fill="none" stroke="var(--accent)" strokeWidth="2.2" strokeLinejoin="round" />
    <path d="M16 16V2.5M16 16l11.7 6.75M16 16 4.3 22.75" fill="none" stroke="currentColor" strokeWidth="1.6" strokeOpacity=".55" />
    <circle cx="16" cy="16" r="3.4" fill="currentColor" />
  </svg>
}

export function Segmented<T extends string>({ label, value, onChange, choices, className }: {
  label: string
  value: T
  onChange: (value: T) => void
  choices: readonly { value: T; label: ReactNode }[]
  className?: string
}) {
  return (
    <div className={`ui-segmented${className ? ` ${className}` : ''}`} role="group" aria-label={label}>
      {choices.map(choice => (
        <button key={choice.value} type="button" aria-pressed={value === choice.value} onClick={() => onChange(choice.value)}>
          {choice.label}
        </button>
      ))}
    </div>
  )
}

export function SelectField<T extends string | number>({ id, label, value, choices, onChange }: {
  id: string
  label: string
  value: T
  choices: readonly { value: T; label: string }[]
  onChange: (value: T) => void
}) {
  return <div className="ui-field">
    <label htmlFor={id}>{label}</label>
    <select className="ui-select" id={id} value={value} onChange={event => {
      const choice = choices.find(item => String(item.value) === event.target.value)
      if (choice) onChange(choice.value)
    }}>
      {choices.map(choice => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
    </select>
  </div>
}

export function Switch({ checked, label, onChange }: { checked: boolean; label: string; onChange: (value: boolean) => void }) {
  return (
    <label className="ui-switch">
      <span>{label}</span>
      <input type="checkbox" checked={checked} onChange={event => onChange(event.target.checked)} />
    </label>
  )
}

export function ThemeToggle() {
  const mode = useTheme()
  const next = mode === 'dark' ? 'light' : 'dark'
  return <IconButton icon={mode === 'dark' ? 'sun' : 'moon'} label={`Use ${next} theme`} tip="bottom"
    onClick={() => setMode(next)} />
}

/**
 * Prepares the Reach Group logo for inline use: drops the title, ARIA attributes and the
 * embedded content-credentials manifest, and outlines each shape in its own fill colour so
 * CSS can thicken the very fine artwork at small sizes (see `.reach-logo`).
 */
function inlineLogo(svg: string) {
  return svg
    .replace(/<metadata>[\s\S]*?<\/metadata>/, '')
    .replace(/<title>[\s\S]*?<\/title>/, '')
    .replace(/ (?:role|aria-label|xmlns:c2pa)="[^"]*"/g, '')
    .replace(/ width="[^"]*" height="[^"]*"/, '')
    .replace(/fill="(#[0-9a-fA-F]{3,8})"/g, 'fill="$1" stroke="$1"')
}

const reachLogos = { dark: inlineLogo(reachDark), light: inlineLogo(reachLight) }

/** The Reach Group logo for the current theme, decorative unless a label is given. */
export function ReachLogo({ className }: { className?: string }) {
  const mode = useTheme()
  return <span className={`reach-logo${className ? ` ${className}` : ''}`} aria-hidden="true"
    dangerouslySetInnerHTML={{ __html: reachLogos[mode] }} />
}

export type Page = 'docs' | 'demo'

const pages: { id: Page; href: string; label: string; short: string }[] = [
  { id: 'docs', href: '#docs', label: 'Documentation', short: 'Docs' },
  { id: 'demo', href: '#visualisation', label: 'View Demo', short: 'Demo' },
]

/** Switches between the two renderer demos; both live under "View Demo" in the site nav. */
export function DemoSwitch({ current }: { current: 'visualisation' | 'tree' }) {
  return <nav className="ui-segmented demo-switch" aria-label="Demos">
    <a href="#visualisation" aria-current={current === 'visualisation' ? 'page' : undefined}>Visualisation</a>
    <a href="#tree" aria-current={current === 'tree' ? 'page' : undefined}>Tree Graph</a>
  </nav>
}

/** The one header every page shares: brand, site sections, repository link and theme. */
export function SiteHeader({ page }: { page: Page }) {
  return <header className="site-header">
    <a className="site-brand site-brand--header" href="#docs" aria-label="Graphene by Reach Group, home">
      <HexMark size={26} />
      <span className="site-brand__lockup">
        <span>Graphene</span>
        <span className="site-brand__byline">by <ReachLogo /></span>
      </span>
    </a>
    <nav className="site-nav" aria-label="Site">
      {pages.map(item => (
        <a key={item.id} href={item.href} aria-current={item.id === page ? 'page' : undefined}>
          <span className="site-nav__long">{item.label}</span>
          <span className="site-nav__short" aria-hidden="true">{item.short}</span>
        </a>
      ))}
    </nav>
    <div className="site-header__actions">
      <a className="ui-icon-button site-header__github" href="https://github.com/reach-group/graphene" aria-label="Graphene on GitHub" data-tip="bottom">
        <Icon name="github" size={17} />
        <span className="ui-tooltip" aria-hidden="true">GitHub</span>
      </a>
      <ThemeToggle />
    </div>
  </header>
}
