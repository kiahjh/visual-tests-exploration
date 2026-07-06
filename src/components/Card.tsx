import type { HTMLAttributes, ReactNode } from 'react';
import { Badge, type BadgeTone } from './Badge';
import { Button } from './Button';
import './Card.css';

export interface CardProps extends HTMLAttributes<HTMLElement> {
  badge?: string;
  badgeTone?: BadgeTone;
  children: ReactNode;
  ctaLabel?: string;
  title: string;
}

export function Card({
  badge,
  badgeTone = 'info',
  children,
  className,
  ctaLabel,
  title,
  ...props
}: CardProps) {
  return (
    <article className={['vte-card', className].filter(Boolean).join(' ')} {...props}>
      {badge ? <Badge tone={badgeTone}>{badge}</Badge> : null}
      <div className="vte-card__content">
        <h3 className="vte-card__title">{title}</h3>
        <p className="vte-card__body">{children}</p>
      </div>
      {ctaLabel ? <Button size="small">{ctaLabel}</Button> : null}
    </article>
  );
}
