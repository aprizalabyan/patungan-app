import type { ReactNode } from 'react'

interface PageHeaderProps {
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
  breadcrumb?: ReactNode
}

export function PageHeader({ title, description, actions, breadcrumb }: PageHeaderProps) {
  return (
    <div className="relative mb-6 overflow-hidden rounded-2xl border border-white/70 bg-white/45 px-4 py-4 shadow-[0_10px_36px_-30px_rgba(35,53,39,0.35)] sm:px-5">
      <span aria-hidden="true" className="pointer-events-none absolute -right-8 -top-14 size-36 rounded-full bg-sage-hint/55 blur-2xl" />
      {breadcrumb && <div className="relative mb-2 text-sm">{breadcrumb}</div>}
      <div className="relative flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight break-words text-stone-900">{title}</h1>
          {description && <div className="mt-1 text-sm text-stone-500">{description}</div>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
    </div>
  )
}
