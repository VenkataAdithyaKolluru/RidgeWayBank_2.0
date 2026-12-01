import React from 'react';
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';

export const CardWrapper: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = '' }) => (
  <div
    className={`rounded-2xl border border-[#E4DFFC] dark:border-[#2B244D] bg-white dark:bg-[#16132B] p-4 shadow-[0_8px_28px_rgba(124,58,237,0.05)] ${className}`}
  >
    {children}
  </div>
);

export const KpiCard: React.FC<{
  label: string;
  value: React.ReactNode;
  subtitle?: React.ReactNode;
  tone?: 'default' | 'purple' | 'success' | 'warning' | 'danger';
}> = ({ label, value, subtitle, tone = 'default' }) => {
  const toneClasses: Record<NonNullable<typeof tone>, string> = {
    default: 'border-[#E4DFFC] dark:border-[#2B244D] bg-white dark:bg-[#16132B]',
    purple: 'border-[#DDD6FE] dark:border-[#4C3B8F] bg-[#F5F3FF] dark:bg-[#221B42]',
    success: 'border-emerald-200 dark:border-[#1F5948] bg-[#ECFDF5] dark:bg-[#0E241E]',
    warning: 'border-amber-200 dark:border-[#634619] bg-[#FFFBEB] dark:bg-[#261C0E]',
    danger: 'border-red-200 dark:border-[#6E2832] bg-[#FEF2F2] dark:bg-[#291519]',
  };
  return (
    <div className={`rounded-2xl border p-4 shadow-xs ${toneClasses[tone]}`}>
      <div className="text-xs font-medium text-[#7A7596] dark:text-[#A199C2]">{label}</div>
      <div className="text-2xl font-bold text-[#1E1B3A] dark:text-[#F5F3FF] mt-1 tabular-nums">
        {value}
      </div>
      {subtitle && (
        <div className="text-[11px] text-[#4B4766] dark:text-[#D6D1EB] mt-0.5">{subtitle}</div>
      )}
    </div>
  );
};

export function PillTabs<T extends string>({
  tabs,
  active,
  onChange,
}: {
  tabs: { id: T; label: string; icon?: React.ReactNode }[];
  active: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5" role="tablist">
      {tabs.map((t) => {
        const isActive = t.id === active;
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(t.id)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
              isActive
                ? 'bg-[#7C3AED] text-white border-[#7C3AED] shadow-xs'
                : 'bg-white dark:bg-[#16132B] text-[#4B4766] dark:text-[#D6D1EB] border-[#E4DFFC] dark:border-[#2B244D] hover:bg-[#F5F3FF] dark:hover:bg-[#201B3D]'
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

export const ActionButton: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: 'primary' | 'success' | 'danger' | 'secondary';
  }
> = ({ variant = 'primary', className = '', children, ...rest }) => {
  const styles: Record<NonNullable<typeof variant>, string> = {
    primary: 'bg-[#7C3AED] hover:bg-[#6D28D9] text-white border-transparent',
    success: 'bg-[#059669] hover:bg-[#047857] text-white border-transparent',
    danger: 'bg-[#DC2626] hover:bg-[#B91C1C] text-white border-transparent',
    secondary:
      'bg-white dark:bg-[#16132B] hover:bg-[#F5F3FF] dark:hover:bg-[#201B3D] text-[#1E1B3A] dark:text-[#F5F3FF] border-[#E4DFFC] dark:border-[#2B244D]',
  };
  return (
    <button
      {...rest}
      className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full border text-xs font-semibold transition-colors disabled:opacity-40 ${styles[variant]} ${className}`}
    >
      {children}
    </button>
  );
};

export const AlertBanner: React.FC<{
  tone?: 'info' | 'success' | 'warning' | 'danger';
  children: React.ReactNode;
}> = ({ tone = 'info', children }) => {
  const map = {
    info: {
      cls: 'bg-[#F5F3FF] dark:bg-[#221B42] border-[#DDD6FE] dark:border-[#4C3B8F] text-[#4C1D95] dark:text-[#C4B5FD]',
      icon: <Info className="w-4 h-4 text-[#7C3AED] shrink-0" />,
    },
    success: {
      cls: 'bg-[#ECFDF5] dark:bg-[#0E241E] border-emerald-200 dark:border-[#1F5948] text-[#059669] dark:text-[#6EE7B7]',
      icon: <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0" />,
    },
    warning: {
      cls: 'bg-[#FFFBEB] dark:bg-[#261C0E] border-amber-200 dark:border-[#634619] text-[#B45309] dark:text-[#FCD34D]',
      icon: <AlertTriangle className="w-4 h-4 text-[#B45309] shrink-0" />,
    },
    danger: {
      cls: 'bg-[#FEF2F2] dark:bg-[#291519] border-red-200 dark:border-[#6E2832] text-[#DC2626] dark:text-[#FCA5A5]',
      icon: <XCircle className="w-4 h-4 text-[#DC2626] shrink-0" />,
    },
  }[tone];

  return (
    <div className={`rounded-2xl border px-3.5 py-2.5 text-xs flex items-start gap-2 ${map.cls}`}>
      {map.icon}
      <div>{children}</div>
    </div>
  );
};

export const FormField: React.FC<{
  label: string;
  children: React.ReactNode;
}> = ({ label, children }) => (
  <label className="block text-xs font-semibold text-[#1E1B3A] dark:text-[#F5F3FF] space-y-1.5">
    <span>{label}</span>
    {children}
  </label>
);
