import { ActionTypeConfig } from '../types';

export function getActionTypeBadgeClasses(color: ActionTypeConfig['badgeColor']): string {
  switch (color) {
    case 'orange':
      return 'bg-orange-50 text-orange-800 border-orange-200';
    case 'blue':
      return 'bg-blue-50 text-blue-800 border-blue-200';
    case 'rose':
      return 'bg-rose-50 text-rose-800 border-rose-200';
    case 'emerald':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'purple':
      return 'bg-purple-50 text-purple-800 border-purple-200';
    default:
      return 'bg-slate-100 text-slate-800 border-slate-200';
  }
}

export function getActionTypeCardBorderActive(color: ActionTypeConfig['badgeColor']): string {
  switch (color) {
    case 'orange':
      return 'border-orange-500 bg-orange-50/70 ring-1 ring-orange-200';
    case 'blue':
      return 'border-blue-500 bg-blue-50/70 ring-1 ring-blue-200';
    case 'rose':
      return 'border-rose-500 bg-rose-50/70 ring-1 ring-rose-200';
    case 'emerald':
      return 'border-emerald-500 bg-emerald-50/70 ring-1 ring-emerald-200';
    case 'purple':
      return 'border-purple-500 bg-purple-50/70 ring-1 ring-purple-200';
    default:
      return 'border-slate-700 bg-slate-50 ring-1 ring-slate-200';
  }
}
