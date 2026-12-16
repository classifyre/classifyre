import {
  CaseKind,
  CaseStatus,
  DataRequestDeliveryMode,
  DataRequestState,
  Prisma,
  Severity,
} from '@prisma/client';
import {
  DataRequestSpecSchema,
  EMPTY_DATA_REQUEST_SPEC,
  type DataRequestSpec,
} from '@workspace/schemas/data-request';
import {
  allowedActionsFor,
  canEditSpec,
  canEditSql,
  type DataRequestRole,
} from './data-request-rules';
import type {
  DataRequestCommentThreadDto,
  DataRequestDeliveryDto,
  DataRequestDetailDto,
  DataRequestListItemDto,
  DataRequestLiveProductDto,
  LiveDataProductStatus,
} from './dto/data-request.dto';

export function parseSpecSafe(raw: unknown): DataRequestSpec {
  const parsed = DataRequestSpecSchema.safeParse(raw);
  return parsed.success ? parsed.data : EMPTY_DATA_REQUEST_SPEC;
}

export interface DataRequestListRow {
  caseId: string;
  requesterRef: string;
  routeGroupId: string;
  audienceGroupId: string;
  assigneeRef: string | null;
  state: DataRequestState;
  dataProductId: string | null;
  outputPortId: string | null;
  deliveredVersion: string | null;
  deliveredPortRevision: number | null;
  declineReason: string | null;
  submittedAt: Date | null;
  deliveredAt: Date | null;
  closedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  case: {
    kind: CaseKind;
    title: string;
    description: string | null;
    status: CaseStatus;
    severity: Severity;
  };
  dataProduct: { id: string; slug: string; name: string } | null;
  outputPort: { id: string; portName: string } | null;
}

export interface DataRequestDetailRow extends DataRequestListRow {
  spec: Prisma.JsonValue;
  specVersion: number;
  draftSql: string;
  sqlEdited: boolean;
  lastCheck: Prisma.JsonValue | null;
  lastCheckSqlHash: string | null;
  case: DataRequestListRow['case'] & {
    threads: Array<{
      id: string;
      title: string;
      createdBy: string | null;
      resolvedAt: Date | null;
      resolvedBy: string | null;
      createdAt: Date;
      updatedAt: Date;
      _count: { entries: number };
    }>;
  };
  deliveries: Array<{
    id: string;
    round: number;
    dataProductId: string;
    outputPortId: string;
    productVersion: string;
    portRevision: number;
    sqlSnapshot: string;
    specSnapshot: Prisma.JsonValue;
    mode: DataRequestDeliveryMode;
    deliveredBy: string;
    note: string | null;
    createdAt: Date;
  }>;
  dataProduct: {
    id: string;
    slug: string;
    name: string;
    currentVersion: string;
    lifecycleStatus: string;
    healthStatus: string;
  } | null;
  outputPort: {
    id: string;
    portName: string;
    backingAssetId: string;
    revision: number;
    runtimeStatus: string;
    unavailableAt: Date | null;
    unavailableWhy: string | null;
    inputPorts: { isBlocked: boolean }[];
  } | null;
}

export function mapDataRequestListItem(
  row: DataRequestListRow,
  names: Map<string, string>,
): DataRequestListItemDto {
  return {
    id: row.caseId,
    kind: row.case.kind,
    title: row.case.title,
    description: row.case.description,
    status: row.case.status,
    priority: row.case.severity,
    state: row.state,
    requester: {
      ref: row.requesterRef,
      name: names.get(row.requesterRef) ?? row.requesterRef,
    },
    routeGroup: {
      id: row.routeGroupId,
      name: names.get(`group:${row.routeGroupId}`) ?? row.routeGroupId,
    },
    audienceGroup: {
      id: row.audienceGroupId,
      name: names.get(`group:${row.audienceGroupId}`) ?? row.audienceGroupId,
    },
    assignee: row.assigneeRef
      ? {
          ref: row.assigneeRef,
          name: names.get(row.assigneeRef) ?? row.assigneeRef,
        }
      : null,
    dataProductId: row.dataProductId,
    outputPortId: row.outputPortId,
    productSqlName:
      row.dataProduct && row.outputPort
        ? `products.${row.dataProduct.slug}.${row.outputPort.portName}`
        : null,
    deliveredVersion: row.deliveredVersion,
    declineReason: row.declineReason,
    submittedAt: row.submittedAt,
    deliveredAt: row.deliveredAt,
    closedAt: row.closedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function computeLiveProduct(
  row: Pick<
    DataRequestDetailRow,
    | 'dataProductId'
    | 'outputPortId'
    | 'deliveredVersion'
    | 'deliveredPortRevision'
    | 'dataProduct'
    | 'outputPort'
  >,
): DataRequestLiveProductDto | null {
  if (!row.dataProductId && !row.outputPortId && !row.deliveredVersion) {
    return null;
  }
  if (!row.dataProduct || !row.outputPort) {
    return {
      dataProductId: row.dataProduct?.id ?? null,
      outputPortId: row.outputPort?.id ?? null,
      backingAssetId: null,
      sqlName: null,
      productName: row.dataProduct?.name ?? null,
      productSlug: row.dataProduct?.slug ?? null,
      portName: row.outputPort?.portName ?? null,
      currentVersion: row.dataProduct?.currentVersion ?? null,
      deliveredVersion: row.deliveredVersion,
      currentPortRevision: null,
      deliveredPortRevision: row.deliveredPortRevision,
      status: 'removed',
      reason: 'The delivered Data Product or Output Port was removed.',
    };
  }
  let status: LiveDataProductStatus = 'ok';
  let reason: string | null = null;
  if (row.dataProduct.lifecycleStatus === 'retired') {
    status = 'retired';
    reason = 'This Data Product has been retired.';
  } else if (
    row.outputPort.runtimeStatus === 'blocked' ||
    row.outputPort.inputPorts.some((ip) => ip.isBlocked)
  ) {
    status = 'blocked';
    reason = 'An owner of an upstream Input Port blocked this Output Port.';
  } else if (
    row.outputPort.runtimeStatus === 'unavailable' ||
    row.outputPort.unavailableAt
  ) {
    status = 'unavailable';
    reason =
      row.outputPort.unavailableWhy ??
      'The owning group lost access to one of the upstream Input Ports.';
  } else if (
    row.outputPort.runtimeStatus === 'degraded' ||
    row.dataProduct.healthStatus === 'degraded'
  ) {
    status = 'degraded';
    reason = 'One or more quality checks or dependencies are degraded.';
  }

  return {
    dataProductId: row.dataProduct.id,
    outputPortId: row.outputPort.id,
    backingAssetId: row.outputPort.backingAssetId,
    sqlName: `products.${row.dataProduct.slug}.${row.outputPort.portName}`,
    productName: row.dataProduct.name,
    productSlug: row.dataProduct.slug,
    portName: row.outputPort.portName,
    currentVersion: row.dataProduct.currentVersion,
    deliveredVersion: row.deliveredVersion,
    currentPortRevision: row.outputPort.revision,
    deliveredPortRevision: row.deliveredPortRevision,
    status,
    reason,
  };
}

export function mapDataRequestDetail(
  row: DataRequestDetailRow,
  context: {
    names: Map<string, string>;
    portSqlNameById: Map<string, string>;
    roles: readonly DataRequestRole[];
    isRequester: boolean;
    isTeam: boolean;
    isManager: boolean;
    canSelfServe: boolean;
  },
): DataRequestDetailDto {
  const base = mapDataRequestListItem(row, context.names);
  const deliveries: DataRequestDeliveryDto[] = row.deliveries.map((d) => ({
    id: d.id,
    round: d.round,
    dataProductId: d.dataProductId,
    outputPortId: d.outputPortId,
    productSqlName: context.portSqlNameById.get(d.outputPortId) ?? null,
    productVersion: d.productVersion,
    portRevision: d.portRevision,
    sqlSnapshot: d.sqlSnapshot,
    specSnapshot: (d.specSnapshot ?? EMPTY_DATA_REQUEST_SPEC) as Record<
      string,
      unknown
    >,
    mode: d.mode,
    deliveredBy: {
      ref: d.deliveredBy,
      name: context.names.get(d.deliveredBy) ?? d.deliveredBy,
    },
    note: d.note,
    createdAt: d.createdAt,
  }));

  const threads: DataRequestCommentThreadDto[] = row.case.threads.map((t) => ({
    id: t.id,
    title: t.title,
    createdBy: t.createdBy,
    resolvedAt: t.resolvedAt,
    resolvedBy: t.resolvedBy,
    entryCount: t._count.entries,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  }));

  return {
    ...base,
    spec: parseSpecSafe(row.spec),
    specVersion: row.specVersion,
    draftSql: row.draftSql,
    sqlEdited: row.sqlEdited,
    lastCheck: (row.lastCheck as Record<string, unknown> | null) ?? null,
    lastCheckSqlHash: row.lastCheckSqlHash,
    product: computeLiveProduct(row),
    deliveries,
    threads,
    permissions: {
      isRequester: context.isRequester,
      isTeam: context.isTeam,
      isManager: context.isManager,
      canEditSpec: canEditSpec(row.state, context.roles),
      canEditSql: canEditSql(row.state, context.roles),
      canPreview: context.isTeam || context.isManager,
      canSelfServe: context.canSelfServe,
      allowedActions: allowedActionsFor(row.state, context.roles),
    },
  };
}
