import { Cover } from "@site/src/components/blog/cover";

type ArticleHeroProps = {
  image: string;
  /** What the picture shows; the title when left out. */
  imageAlt?: string;
  /** Plays the loop of a showcase cover, unless the reader wants less motion. */
  moving?: boolean;
  title: string;
  description?: string;
  eyebrow?: string;
};

/**
 * Editorial article & case-file hero: crisp typographic header above a clean
 * uncropped 16:9 artwork frame so cover illustrations and embedded captions
 * are never clipped or collided with by overlay text.
 */
export function ArticleHero({
  image,
  imageAlt,
  moving = false,
  title,
  description,
  eyebrow,
}: ArticleHeroProps) {
  return (
    <header className="not-prose mb-8">
      <div className="space-y-4">
        {eyebrow ? (
          <span className="inline-flex items-center gap-2 rounded-full border border-foreground/15 bg-muted/60 px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-accent-ink dark:border-white/15 dark:text-accent">
            <span
              aria-hidden="true"
              className="size-1.5 rounded-full bg-current"
            />
            {eyebrow}
          </span>
        ) : null}

        <h1 className="max-w-4xl font-serif text-3xl font-black text-balance uppercase leading-[1.08] tracking-[0.02em] text-foreground sm:text-4xl lg:text-[2.75rem]">
          {title}
        </h1>

        {description ? (
          <p className="max-w-3xl text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">
            {description}
          </p>
        ) : null}
      </div>

      {image ? (
        <figure className="mt-7 w-full overflow-hidden rounded-xl border border-foreground/12 bg-black shadow-sm dark:border-white/12">
          <div className="aspect-video w-full">
            {moving ? (
              <Cover src={image} alt={imageAlt ?? title} play eager />
            ) : (
              <img
                src={image}
                alt={imageAlt ?? title}
                className="block h-full w-full border-0 object-cover"
              />
            )}
          </div>
        </figure>
      ) : null}
    </header>
  );
}
