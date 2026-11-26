import type { ButtonHTMLAttributes, Ref } from 'react'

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
}

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string
  icon: keyof typeof paths
  ref?: Ref<HTMLButtonElement>
}

export function IconButton({ label, icon, ...buttonProps }: IconButtonProps) {
  return (
    <button {...buttonProps} type="button" className="graph-demo__icon" aria-label={label} title={label}>
      <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.5"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={paths[icon]} />
      </svg>
      <span className="graph-demo__tooltip" aria-hidden="true">{label}</span>
    </button>
  )
}
