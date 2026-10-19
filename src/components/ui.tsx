import {
  forwardRef,
  useEffect,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react'
import { Link } from 'react-router-dom'
import { normalizeAgePref } from '../lib/age'
import { useAuth } from '../contexts/AuthContext'

export function Shell({
  children,
  wide = false,
  fit = false,
  className = '',
}: {
  children: ReactNode
  wide?: boolean
  /** Center content in a single viewport without awkward phone-width stacking */
  fit?: boolean
  className?: string
}) {
  if (fit) {
    return (
      <div className={`flex min-h-[100dvh] w-full min-w-0 items-start justify-center px-4 py-4 lg:items-center lg:px-6 lg:py-8 ${className}`}>
        <div className={`w-full min-w-0 ${wide ? 'max-w-5xl' : 'max-w-xl'}`}>{children}</div>
      </div>
    )
  }

  return (
    <div
      className={`mx-auto min-h-[100dvh] w-full min-w-0 px-4 pb-[max(2.5rem,env(safe-area-inset-bottom))] pt-[max(1.25rem,env(safe-area-inset-top))] sm:px-6 ${
        wide ? 'max-w-5xl' : 'max-w-md'
      } ${className}`}
    >
      {children}
    </div>
  )
}

export function BrandMark({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const sizes = {
    sm: 'text-base leading-tight sm:text-lg',
    md: 'text-xl leading-tight sm:text-2xl',
    lg: 'text-3xl leading-tight sm:text-4xl',
  }
  return (
    <div className={`display max-w-full font-semibold tracking-tight ${sizes[size]}`}>
      <span className="bg-gradient-to-r from-[var(--pink)] to-[var(--orange)] bg-clip-text text-transparent">
        BigVig&apos;s Big Dating App
      </span>
    </div>
  )
}

export function Card({
  children,
  className = '',
  compact = false,
}: {
  children: ReactNode
  className?: string
  compact?: boolean
}) {
  return (
    <div className={`min-w-0 w-full max-w-full rounded-[1.5rem] bg-black/[0.03] p-1 ring-1 ring-black/[0.04] ${className}`}>
      <div
        className={`min-w-0 rounded-[calc(1.5rem-0.25rem)] bg-[var(--surface)] shadow-[var(--shadow)] ${
          compact ? 'p-4 lg:p-5' : 'p-5 lg:p-6'
        }`}
      >
        {children}
      </div>
    </div>
  )
}

export function Button({
  variant = 'primary',
  className = '',
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'pass'
}) {
  const styles = {
    primary:
      'bg-gradient-to-r from-[var(--pink)] to-[var(--orange)] text-white shadow-[0_12px_30px_rgba(255,92,138,0.28)] hover:brightness-[1.03]',
    secondary: 'bg-[var(--blush)] text-[var(--ink)] hover:bg-[#ffd6e3]',
    ghost: 'bg-transparent text-[var(--ink-soft)] hover:bg-black/[0.04]',
    danger: 'bg-[#ffe8e8] text-[#b42318] hover:bg-[#ffd6d6]',
    pass: 'bg-[#f3ecee] text-[var(--ink-soft)] hover:bg-[#ebe1e5]',
  }
  return (
    <button
      className={`inline-flex items-center justify-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold transition-all duration-500 ease-[var(--ease)] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 ${styles[variant]} ${className}`}
      {...props}
    >
      {children}
    </button>
  )
}

export function ButtonLink({
  to,
  children,
  variant = 'primary',
  className = '',
}: {
  to: string
  children: ReactNode
  variant?: 'primary' | 'secondary' | 'ghost'
  className?: string
}) {
  const styles = {
    primary:
      'bg-gradient-to-r from-[var(--pink)] to-[var(--orange)] text-white shadow-[0_12px_30px_rgba(255,92,138,0.28)]',
    secondary: 'bg-[var(--blush)] text-[var(--ink)]',
    ghost: 'bg-transparent text-[var(--ink-soft)]',
  }
  return (
    <Link
      to={to}
      className={`inline-flex items-center justify-center gap-2 rounded-full px-5 py-3.5 text-[15px] font-semibold transition-all duration-500 ease-[var(--ease)] active:scale-[0.98] ${styles[variant]} ${className}`}
    >
      {children}
      {variant === 'primary' && (
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/20 text-sm">→</span>
      )}
    </Link>
  )
}

export function Field({
  label,
  hint,
  children,
  className = '',
}: {
  label: string
  hint?: string
  children: ReactNode
  className?: string
}) {
  return (
    <label className={`block min-w-0 space-y-1 ${className}`}>
      <span className="text-[13px] font-medium text-[var(--ink)]">{label}</span>
      {children}
      {hint ? <span className="block text-xs text-[var(--muted)]">{hint}</span> : null}
    </label>
  )
}

const inputClass =
  'min-w-0 w-full rounded-xl border border-[var(--line)] bg-[#fffbfa] px-3 py-3 text-base outline-none transition duration-300 ease-[var(--ease)] placeholder:text-[var(--muted)] focus:border-[var(--pink)] focus:ring-4 focus:ring-[rgba(255,92,138,0.12)] lg:py-2.5 lg:text-sm'

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className = '', ...props }, ref) {
    return <input ref={ref} className={`${inputClass} ${className}`} {...props} />
  },
)

/** Digit-only age preference box; clamps to 18–99 when you leave the field. */
export function AgePrefInput({
  value,
  onChange,
  className = '',
}: {
  value: number
  onChange: (value: number) => void
  className?: string
}) {
  const [text, setText] = useState(String(value))

  useEffect(() => {
    setText(String(value))
  }, [value])

  function commit(raw: string) {
    const next = normalizeAgePref(raw === '' ? 18 : Number(raw), 18)
    setText(String(next))
    onChange(next)
  }

  return (
    <Input
      type="text"
      inputMode="numeric"
      autoComplete="off"
      pattern="[0-9]*"
      className={className}
      value={text}
      onChange={(e) => setText(e.target.value.replace(/\D/g, '').slice(0, 2))}
      onBlur={() => commit(text)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          commit(text)
          ;(e.target as HTMLInputElement).blur()
        }
      }}
    />
  )
}

export function AffixedInput({
  prefix,
  className = '',
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { prefix: string }) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-sm font-medium text-[var(--muted)]">
        {prefix}
      </span>
      <input className={`${inputClass} pl-8 ${className}`} {...props} />
    </div>
  )
}

export function PasswordInput({
  className = '',
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const [visible, setVisible] = useState(false)
  return (
    <div className="relative">
      <input
        {...props}
        type={visible ? 'text' : 'password'}
        className={`${inputClass} pr-11 ${className}`}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        className="absolute inset-y-0 right-0 flex items-center px-3 text-[var(--muted)] hover:text-[var(--ink)]"
        aria-label={visible ? 'Hide password' : 'Show password'}
        tabIndex={-1}
      >
        {visible ? (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19M1 1l22 22" />
            <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
          </svg>
        ) : (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        )}
      </button>
    </div>
  )
}

export function TextArea({ className = '', ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={`${inputClass} min-h-20 resize-y ${className}`} {...props} />
}

export function Select({ className = '', ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={`${inputClass} ${className}`} {...props} />
}

export function ErrorBanner({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <div className="rounded-2xl bg-[#ffe8e8] px-4 py-3 text-sm text-[#b42318]" role="alert">
      {message}
    </div>
  )
}

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string
  subtitle?: string
  action?: ReactNode
}) {
  return (
    <div className="mb-6 flex items-start justify-between gap-3">
      <div>
        <h1 className="display text-3xl font-semibold tracking-tight text-[var(--ink)]">{title}</h1>
        {subtitle ? <p className="mt-1 text-[var(--ink-soft)]">{subtitle}</p> : null}
      </div>
      {action}
    </div>
  )
}

export function Chip({
  active,
  children,
  onClick,
  tone = 'blush',
}: {
  active?: boolean
  children: ReactNode
  onClick?: () => void
  tone?: 'blush' | 'peach' | 'cream'
}) {
  const tones = {
    blush: 'bg-[var(--blush)] text-[var(--ink-soft)] hover:bg-[#ffd6e3]',
    peach: 'bg-[var(--peach)] text-[var(--ink)] hover:bg-[#ffc7ad]',
    cream: 'bg-[#fff6f0] text-[var(--ink-soft)] hover:bg-[#ffefe4]',
  }
  return (
    <button
      type="button"
      onClick={onClick}
      className={`min-h-9 rounded-full px-3 py-2 text-[13px] font-medium transition duration-400 ease-[var(--ease)] lg:min-h-0 lg:py-1.5 ${
        active
          ? 'bg-gradient-to-r from-[var(--pink)] to-[var(--orange)] text-white'
          : tones[tone]
      }`}
    >
      {children}
    </button>
  )
}

export function SegmentedPicker<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label?: string
  options: { value: T; label: string; shortLabel?: string }[]
  value: T | ''
  onChange: (value: T) => void
}) {
  return (
    <div className="min-w-0 space-y-1">
      {label ? <p className="text-[13px] font-medium text-[var(--ink)]">{label}</p> : null}
      <div
        className="grid min-w-0 w-full rounded-xl bg-[#fff0f3] p-1 ring-1 ring-black/[0.04]"
        style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
        role="radiogroup"
        aria-label={label}
      >
        {options.map((opt) => {
          const active = value === opt.value
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(opt.value)}
              className={`min-h-11 min-w-0 rounded-lg px-1.5 py-2 text-center text-xs font-semibold leading-tight whitespace-normal transition-all duration-500 ease-[var(--ease)] sm:px-2.5 sm:text-[13px] lg:min-h-0 ${
                active
                  ? 'bg-gradient-to-r from-[var(--pink)] to-[var(--orange)] text-white shadow-[0_8px_20px_rgba(255,92,138,0.25)]'
                  : 'text-[var(--ink-soft)] hover:text-[var(--ink)]'
              }`}
            >
              {opt.shortLabel ? (
                <>
                  <span className="sm:hidden">{opt.shortLabel}</span>
                  <span className="hidden sm:inline">{opt.label}</span>
                </>
              ) : (
                opt.label
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Clickable stepped slider: Doesn't matter → Matters a lot */
export function ImportanceSlider({
  value,
  onChange,
  options,
  fullWidth = false,
}: {
  value: string | undefined
  onChange: (value: string) => void
  options: { value: string; label: string }[]
  fullWidth?: boolean
}) {
  const index = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  )
  const hasValue = options.some((o) => o.value === value)
  const pct = options.length <= 1 ? 0 : (index / (options.length - 1)) * 100

  return (
    <div className={fullWidth ? 'w-full min-w-0' : 'w-full min-w-0 max-w-none sm:min-w-[200px] sm:max-w-[280px]'}>
      <div className="px-2.5">
      <div
        className="relative h-8 cursor-pointer select-none"
        role="slider"
        aria-valuemin={0}
        aria-valuemax={options.length - 1}
        aria-valuenow={hasValue ? index : undefined}
        aria-valuetext={hasValue ? options[index]?.label : undefined}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
            e.preventDefault()
            onChange(options[Math.min(options.length - 1, (hasValue ? index : -1) + 1)]?.value)
          }
          if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
            e.preventDefault()
            onChange(options[Math.max(0, (hasValue ? index : 1) - 1)]?.value)
          }
        }}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect()
          const x = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width))
          const i = Math.round(x * (options.length - 1))
          onChange(options[i].value)
        }}
      >
        <div className="absolute left-0 right-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-[var(--blush)]" />
        <div
          className="absolute left-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-gradient-to-r from-[var(--pink)] to-[var(--orange)] transition-all duration-300 ease-[var(--ease)]"
          style={{ width: hasValue ? `${pct}%` : '0%' }}
        />
        {options.map((opt, i) => {
          const left = options.length <= 1 ? 0 : (i / (options.length - 1)) * 100
          const lit = hasValue && i <= index
          const active = value === opt.value
          return (
            <button
              key={opt.value}
              type="button"
              title={opt.label}
              onClick={(e) => {
                e.stopPropagation()
                onChange(opt.value)
              }}
              className={`absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 transition-all duration-300 ease-[var(--ease)] ${
                active
                  ? 'scale-110 border-white bg-[var(--orange)] shadow-[0_4px_12px_rgba(255,122,69,0.45)]'
                  : lit
                    ? 'border-white bg-[var(--pink)] shadow-[0_2px_8px_rgba(255,92,138,0.35)]'
                    : 'border-white bg-[#ffc2d4] hover:scale-105'
              }`}
              style={{ left: `${left}%` }}
            />
          )
        })}
      </div>
      </div>
    </div>
  )
}

export function LoadingScreen({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center px-6">
      <div className="text-center">
        <div className="mx-auto mb-4 h-12 w-12 rounded-full bg-gradient-to-br from-[var(--pink)] to-[var(--orange)] opacity-80 animate-pulse-soft" />
        <p className="text-[var(--ink-soft)]">{label}</p>
      </div>
    </div>
  )
}

export function TopBar() {
  const { profile } = useAuth()
  return (
    <div className="mb-5 flex items-center justify-between gap-3 lg:mb-8">
      <Link to="/app" className="min-w-0 no-underline">
        <BrandMark size="sm" />
      </Link>
      <div className="flex shrink-0 items-center gap-2">
        {profile?.is_admin ? (
          <Link
            to="/admin"
            className="inline-flex min-h-11 items-center rounded-full bg-gradient-to-r from-[var(--pink)]/15 to-[var(--orange)]/15 px-4 py-2 text-sm font-semibold text-[var(--ink)] ring-1 ring-[var(--pink)]/25 backdrop-blur-md transition hover:from-[var(--pink)]/25 hover:to-[var(--orange)]/25"
          >
            Admin
          </Link>
        ) : null}
        <Link
          to="/settings"
          className="inline-flex min-h-11 items-center rounded-full bg-white/70 px-4 py-2 text-sm font-medium text-[var(--ink-soft)] ring-1 ring-black/[0.05] backdrop-blur-md transition hover:text-[var(--ink)]"
        >
          Settings
        </Link>
      </div>
    </div>
  )
}
