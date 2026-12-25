// Compact subset of @bb/button, @bb/empty-state and coarse-pointer-sizing
// from get-bb/bb desktop-v0.50.1. See BB-UI-LICENSE.txt.
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { experimental_Icon as Icon } from '@get-bb/plugin-sdk/app';

const button = 'inline-flex cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-md font-medium transition-colors duration-150 hover:duration-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50';
const variants = {
  primary: 'h-8 px-3 text-xs bg-foreground text-background hover:bg-foreground/90 max-md:pointer-coarse:h-10 max-md:pointer-coarse:text-sm',
  ghost: 'h-7 px-2 text-xs text-muted-foreground hover:bg-state-hover hover:text-foreground max-md:pointer-coarse:h-9 max-md:pointer-coarse:text-sm',
  outline: 'h-7 px-2 text-xs border border-border bg-transparent text-foreground hover:bg-state-hover max-md:pointer-coarse:h-9 max-md:pointer-coarse:text-sm',
};

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className' | 'style'> & {
  variant?: keyof typeof variants;
  icon?: string;
};
export function Button({ variant = 'ghost', icon, children, ...props }: Props) {
  return (
    <button type="button" className={button + ' ' + variants[variant]} {...props}>
      {icon && <Icon name={icon} aria-hidden="true" className="size-3.5 shrink-0 max-md:pointer-coarse:size-4" />}
      {children}
    </button>
  );
}

export function EmptyState({ title, message, children }: {
  title: string; message: string; children?: ReactNode;
}) {
  return (
    <div className="mx-auto flex max-w-sm flex-col items-center gap-3 px-6 py-6 text-center text-sm text-foreground">
      <div className="flex flex-col items-center gap-1">
        <strong className="font-medium">{title}</strong>
        <p role="status" className="text-xs leading-5 text-muted-foreground">{message}</p>
      </div>
      {children}
    </div>
  );
}
