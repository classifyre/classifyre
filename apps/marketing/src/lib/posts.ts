export type BlogPostSection = "articles" | "cases";

export type BlogPostSummary = {
  slug?: string;
  title: string;
  description: string;
  date: string;
  /** When the post last changed in substance (ISO), if after `date`. */
  dateModified?: string;
  tags: string[];
  categories: string[];
  image?: string;
  author?: string;
  route: string;
  section: BlogPostSection;
  /** Live showcase workspace metadata (present on the 11 showcase workspace pages). */
  showcaseSlug?: string;
  showcaseCategories?: string[];
  showcaseQuestion?: string;
  showcaseAudience?: string;
  showcaseSystems?: string[];
  showcaseAngle?: string;
  showcaseOrder?: number;
  showcaseLive?: boolean;
};
