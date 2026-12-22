import type { ReactNode } from "react";
import { ArrowRight, Check, Plus } from "lucide-react";

import { cn } from "@workspace/ui/lib/utils";

/**
 * The frame of a poster section: a full-width band in one of the site's flat
 * colours. `ink` is the opposite of the page: black by day, white by night.
 */
export function Band({
  id,
  titleId,
  tone = "paper",
  className,
  children,
}: {
  id?: string;
  titleId: string;
  tone?: "paper" | "ink" | "accent";
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={titleId}
      data-tone={tone}
      className={cn("cl-bleed pb", className)}
    >
      <div className="pb-in">{children}</div>
    </section>
  );
}

export function BandHead({
  id,
  title,
  lede,
  children,
}: {
  id: string;
  title: string;
  lede?: string;
  children?: ReactNode;
}) {
  return (
    <div className="pb-head">
      <h2 id={id} className="pb-h2">
        {title}
      </h2>
      {lede ? <p className="po-lede">{lede}</p> : null}
      {children}
    </div>
  );
}

/** A row of choices, one of them on. */
export function Choices<T extends string | number>({
  label,
  items,
  value,
  onChange,
  className,
}: {
  label: string;
  items: readonly { id: T; name: string; icon?: ReactNode }[];
  value: T;
  onChange: (id: NoInfer<T>) => void;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn("pb-choices", className)}
    >
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          aria-pressed={item.id === value}
          onClick={() => onChange(item.id)}
        >
          {item.icon}
          <span>{item.name}</span>
        </button>
      ))}
    </div>
  );
}

/** What the short text leaves out. Always in the page, open on demand. */
export function Fold({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <details className={cn("pb-fold", className)}>
      <summary>
        <Plus aria-hidden="true" strokeWidth={3.5} />
        {label}
      </summary>
      <div className="pb-fold-in">{children}</div>
    </details>
  );
}

/** One topic inside a fold: a title, its paragraphs, facts and guides. */
export function FoldTopic({
  title,
  body,
  facts,
  links = [],
}: {
  title: string;
  body: readonly string[];
  facts?: readonly string[];
  links?: readonly { href: string; label: string }[];
}) {
  return (
    <article>
      <h3>{title}</h3>
      {body.map((paragraph) => (
        <p key={paragraph.slice(0, 40)}>{paragraph}</p>
      ))}
      {facts?.length ? (
        <ul className="pb-ticks">
          {facts.map((fact) => (
            <li key={fact}>
              <Check aria-hidden="true" strokeWidth={4} />
              {fact}
            </li>
          ))}
        </ul>
      ) : null}
      {links.map((link) => (
        <TextLink key={link.href} href={link.href}>
          {link.label}
        </TextLink>
      ))}
    </article>
  );
}

export function TextLink({
  href,
  children,
  className,
}: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  const away = href.startsWith("http");
  return (
    <a
      href={href}
      className={cn("pb-link", className)}
      {...(away ? { target: "_blank", rel: "noreferrer" } : {})}
    >
      {children}
      <ArrowRight aria-hidden="true" strokeWidth={3} />
    </a>
  );
}
