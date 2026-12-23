import type { HTMLAttributes, ReactNode } from 'react'
import { cn } from '@/utils/cn'

export function Card({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('rounded-2xl border border-white/80 bg-white/90 shadow-[0_12px_36px_-26px_rgba(35,53,39,0.32)] ring-1 ring-stone-900/[0.025] backdrop-blur-sm', className)}
      {...rest}
    />
  )
}

interface CardHeaderProps {
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
}

export function CardHeader({ title, description, actions }: CardHeaderProps) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-100 px-4 py-3 sm:px-5">
      <div className="min-w-0">
        <h2 className="text-base font-semibold text-stone-900">{title}</h2>
        {description && <p className="mt-0.5 text-sm text-stone-500">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}

interface StatCardProps {
  label: string
  value: ReactNode
  hint?: ReactNode
  tone?: 'default' | 'green' | 'amber'
}

const tones = {
  default: 'text-stone-900',
  green: 'text-evergreen',
  amber: 'text-amber-700',
}

export function StatCard({ label, value, hint, tone = 'default' }: StatCardProps) {
  return (
    <Card className={cn('relative overflow-hidden p-4 sm:p-5', tone === 'green' && 'border-sage/35 bg-gradient-to-br from-white via-sage-hint/15 to-sage/20', tone === 'amber' && 'border-amber-100 bg-gradient-to-br from-white via-white to-amber-50/80')}>
      <span aria-hidden="true" className={cn('absolute -right-5 -top-8 size-24 rounded-full blur-2xl', tone === 'green' ? 'bg-sage/35' : tone === 'amber' ? 'bg-amber-200/40' : 'bg-sage-hint/35')} />
      <p className="relative text-sm font-medium text-stone-500">{label}</p>
      <p className={cn('relative mt-1 text-2xl font-semibold tracking-tight tabular-nums', tones[tone])}>{value}</p>
      {hint && <p className="relative mt-1 text-xs text-stone-500">{hint}</p>}
    </Card>
  )
}
