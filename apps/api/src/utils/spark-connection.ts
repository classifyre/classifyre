import { isIP } from 'node:net';
import { classifyAddress } from './network-guard';

/** A `SPARK_CONNECT` source as it is kept (all_input_sources.json). */
export interface SparkConfig {
  required?: { address?: string; spark_version?: string };
  masked?: { token?: string };
  optional?: {
    connection?: {
      use_tls?: boolean;
      ca_certificate?: string;
      databricks_cluster_id?: string;
    };
  };
}

/**
 * Why a Spark source cannot be used as it is, or null: what the schema cannot
 * say. The job checks both again (apps/cli/src/workflow/spark.py), and the
 * address also after looking its name up. A private address is fine, since a
 * customer's Spark is usually on their own network.
 */
export function sparkConnectionRefusal(config: SparkConfig): string | null {
  if (config.masked?.token && config.optional?.connection?.use_tls === false) {
    return 'A token needs TLS, or it would travel in clear. Switch TLS on, or remove the token.';
  }
  const host = (config.required?.address ?? '').replace(/:\d+$/, '');
  if (isIP(host) && classifyAddress(host) === 'blocked') {
    return `${host} cannot be the address of a Spark server.`;
  }
  return null;
}
