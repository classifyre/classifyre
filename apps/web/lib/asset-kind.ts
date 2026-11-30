import {
  Archive,
  Database,
  Eye,
  File,
  FileSpreadsheet,
  FileText,
  Globe,
  HardDrive,
  Hash,
  Image,
  LayoutDashboard,
  Link2,
  List,
  Mail,
  MessageSquare,
  Music,
  Notebook,
  Paperclip,
  Radio,
  Search,
  Share2,
  Table,
  Video,
  StickyNote,
  Workflow,
  type LucideIcon,
} from "lucide-react";

// Catalog asset kind (file, image, page, comment, table, ...) → icon.
// Mirrors the asset kinds declared in x-asset-metadata.
const assetKindIconMap: Record<string, LucideIcon> = {
  file: File,
  archive: Archive,
  image: Image,
  page: FileText,
  post: FileText,
  comment: MessageSquare,
  comments: MessageSquare,
  message: MessageSquare,
  email: Mail,
  issue: FileText,
  attachment: Paperclip,
  linked_file: Link2,
  table: Table,
  topic: Radio,
  data_source: Database,
  collection: Database,
  notebook: Notebook,
  pipeline: Workflow,
  label: Hash,
  relationship: Share2,
  index: Search,
  item: File,
  video: Video,
  external_video: Video,
  audio: Music,
  site: Globe,
  drive: HardDrive,
  object: Table,
  list: List,
  note: StickyNote,
  view: Eye,
  report: FileSpreadsheet,
  dashboard: LayoutDashboard,
};

export function getAssetKindIcon(kind?: string | null): LucideIcon {
  if (!kind) return File;
  return assetKindIconMap[kind.toLowerCase()] ?? File;
}

/** "data_source" → "Data Source", "file" → "File". */
export function formatAssetKind(kind?: string | null): string {
  if (!kind) return "—";
  return kind
    .toLowerCase()
    .split("_")
    .map((chunk) => chunk.charAt(0).toUpperCase() + chunk.slice(1))
    .join(" ");
}
