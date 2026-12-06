import type { ButtonHTMLAttributes } from 'react';

type Variant = 'primary' | 'highlight' | 'secondary';

/** Always at least the minimum tap target. */
export function Button({
  variant = 'primary',
  className,
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  const classes = ['button', `button-${variant}`, className].filter(Boolean).join(' ');
  return <button type={type} className={classes} {...props} />;
}
