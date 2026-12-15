export type BlogPostSection = "articles" | "cases";

export type BlogPostSummary = {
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
};
