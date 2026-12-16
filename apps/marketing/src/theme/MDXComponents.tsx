import type { ComponentProps, ComponentType } from "react";
import MDXComponents from "@theme-original/MDXComponents";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@workspace/ui/components/accordion";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@workspace/ui/components/alert";
import { Badge } from "@workspace/ui/components/badge";
import { Button } from "@workspace/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card";
import { Separator } from "@workspace/ui/components/separator";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@workspace/ui/components/tabs";

import { ArticleHero } from "@site/src/components/article-hero";
import { ArticleJsonLd } from "@site/src/components/article-json-ld";
import { ArticleSideRail } from "@site/src/components/article-side-rail";
import { FingerprintsVsQueue } from "@site/src/components/fingerprints-vs-queue";
import { LiveCaseLink } from "@site/src/components/live-case-link";
import { MascotPose } from "@site/src/components/mascot-pose";
import { MatchWeightMock } from "@site/src/components/match-weight-mock";
import { RelatedCasePosts } from "@site/src/components/related-case-posts";
import {
  WorkspaceCallout,
  WorkspaceClosingCta,
  WorkspaceDossier,
  WorkspaceFaq,
  WorkspaceScreen,
} from "@site/src/components/workspace-mdx";

/**
 * A link to a file (a screenshot, say) stays a plain link. Docusaurus's <Link>
 * treats it as a page and, with `trailingSlash`, appends a slash: a 404.
 */
function MDXLink(props: ComponentProps<"a">) {
  if (props.href && /^\/(?!\/).*\.[a-z0-9]{2,5}$/i.test(props.href)) {
    return <a {...props} />;
  }
  const Original = MDXComponents.a as ComponentType<ComponentProps<"a">>;
  return <Original {...props} />;
}

export default {
  ...MDXComponents,
  a: MDXLink,
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Separator,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  ArticleHero,
  ArticleJsonLd,
  ArticleSideRail,
  FingerprintsVsQueue,
  LiveCaseLink,
  MascotPose,
  MatchWeightMock,
  RelatedCasePosts,
  WorkspaceCallout,
  WorkspaceClosingCta,
  WorkspaceDossier,
  WorkspaceFaq,
  WorkspaceScreen,
};
