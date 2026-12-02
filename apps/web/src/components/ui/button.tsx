import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { LoaderCircle } from 'lucide-react';
import type { ButtonHTMLAttributes, MouseEvent, ReactNode } from 'react';
import { cn } from '../../lib/cn';
import { useTapFeedback } from './tap-feedback';

export const buttonVariants = cva(
  [
    'inline-flex items-center justify-center gap-2 rounded-button font-semibold select-none',
    'transition-[transform,background-color,border-color,opacity] duration-(--st-motion-tap) ease-out',
    'active:scale-(--st-tap-scale) motion-reduce:transition-none motion-reduce:active:scale-100',
    'disabled:cursor-not-allowed disabled:opacity-50 aria-busy:cursor-progress',
  ],
  {
    variants: {
      variant: {
        primary: 'bg-primary text-on-primary hover:brightness-110',
        secondary: 'border border-input bg-surface text-primary-fg hover:bg-background',
        ghost: 'text-primary-fg hover:bg-background',
        danger: 'bg-danger text-on-danger hover:brightness-110',
      },
      size: {
        md: 'h-(--st-size-button) px-5 text-body',
        sm: 'h-(--st-size-touch-min) px-4 text-secondary',
        icon: 'size-(--st-size-touch-min) p-0',
      },
      block: { true: 'w-full', false: '' },
    },
    defaultVariants: { variant: 'primary', size: 'md', block: false },
  },
);

type BaseProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> &
  VariantProps<typeof buttonVariants> & {
    /** Rend l'enfant (ex. un lien) avec le style du bouton. */
    asChild?: boolean;
    /** Action en cours : bouton désactivé, indicateur visible et annoncé. */
    loading?: boolean;
    icon?: ReactNode;
  };

/** Un bouton « icône seule » exige un libellé accessible. */
export type ButtonProps =
  | (BaseProps & { size: 'icon'; 'aria-label': string; children?: ReactNode })
  | (BaseProps & { size?: 'md' | 'sm' | null; children: ReactNode });

export function Button({
  className,
  variant,
  size,
  block,
  asChild = false,
  loading = false,
  icon,
  disabled,
  children,
  type,
  onClick,
  ...props
}: ButtonProps) {
  const classes = cn(buttonVariants({ variant, size, block }), className);
  const tap = useTapFeedback();
  const click = (event: MouseEvent<HTMLButtonElement>) => {
    tap();
    onClick?.(event);
  };
  if (asChild) {
    return (
      <Slot className={classes} onClick={click} {...props}>
        {children}
      </Slot>
    );
  }
  return (
    <button
      type={type ?? 'button'}
      className={classes}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      onClick={click}
      {...props}
    >
      {loading ? <LoaderCircle aria-hidden className="size-5 animate-spin motion-reduce:animate-none" /> : icon}
      {children}
    </button>
  );
}
