import * as React from "react";
import MDXComponents from "@theme-original/MDXComponents";
import useBaseUrl from "@docusaurus/useBaseUrl";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@workspace/ui/components/accordion";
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
import { Sh } from "@site/src/components/mdx-code";
import { Callout, Steps } from "@site/src/components/doc-components";

function BaseUrlImg(props: React.ComponentPropsWithoutRef<"img">) {
  const { src, ...rest } = props;
  const resolved = useBaseUrl(
    typeof src === "string" && src.startsWith("/") ? src : "",
  );
  const finalSrc =
    typeof src === "string" && src.startsWith("/") ? resolved : src;
  return <img src={finalSrc} {...rest} />;
}

export default {
  ...MDXComponents,
  Badge,
  Button,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  Separator,
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
  Callout,
  Steps,
  Sh,
  img: BaseUrlImg,
};
