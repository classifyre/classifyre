import { dockerRunCommand } from "@workspace/ui/components/docker-run-data";

import {
  helmChartRef,
  helmInstallCommand,
  softwareVersion,
} from "@site/src/lib/site";

/**
 * Every command and values file on /get. They are the ones of the deployment
 * guides on docs.classifyre.com; change them together. What a reader has to
 * put in their own value for is listed in `YOURS`.
 */

const image = "classifyre/all-in-one:latest";

/** No chart was ever pushed for a snapshot: leave the version to Helm. */
const released = !/-(SNAPSHOT|rc|alpha|beta)/i.test(softwareVersion);

function helmInstall(...files: string[]): string {
  return [
    "helm install classifyre \\",
    `  ${helmChartRef} \\`,
    "  --namespace classifyre \\",
    ...(released ? [`  --version ${softwareVersion} \\`] : []),
    `  ${files.map((file) => `-f ${file}`).join(" ")}`,
  ].join("\n");
}

export const commands = {
  docker: {
    run: dockerRunCommand(),
    folder: dockerRunCommand().replace(
      /\n {2}(classifyre\/)/,
      '\n  -v "$HOME/Documents:/data/documents:ro" \\\n  $1',
    ),
    psql: 'psql "host=localhost port=5433 dbname=default user=<your-user> sslmode=disable"',
    logs: "docker logs -f classifyre",
    update: `docker run --rm --pull always \\\n  -v /var/run/docker.sock:/var/run/docker.sock \\\n  ${image} upgrade`,
    stop: "docker stop -t 120 classifyre\ndocker start classifyre",
  },
  kubernetes: {
    oneLine: helmInstallCommand
      .filter((line) => released || !line.includes("--version"))
      .join("\n"),
    namespace: "kubectl create namespace classifyre",
    smallValues: `ingress:
  enabled: false

frontend:
  service:
    type: NodePort
    nodePort: 30100

postgres:
  mode: embedded
  embedded:
    password: changeme

iam:
  appUrl: http://localhost:30100`,
    smallInstall: helmInstall("values-k3s.yaml"),
    check: `kubectl -n classifyre rollout status deployment/classifyre-api
kubectl -n classifyre rollout status deployment/classifyre-web`,
    secrets: `kubectl create namespace classifyre

kubectl create secret generic classifyre-pg \\
  --namespace classifyre \\
  --from-literal=password=<your-pg-password>

kubectl create secret generic classifyre-iam-pg \\
  --namespace classifyre \\
  --from-literal=password=<the-iam-role-password>`,
    values: `ingress:
  enabled: true
  host: classifyre.example.com
  tls:
    - secretName: classifyre-tls
      hosts:
        - classifyre.example.com

postgres:
  mode: external
  connection:
    sslMode: require
  external:
    host: pg.example.com
    port: 5432
    database: classifyre
    username: classifyre
    existingSecret: classifyre-pg
    existingSecretPasswordKey: password

iam:
  database:
    mode: external
    external:
      host: pg.example.com
      database: iam
      username: iam
      existingSecret: classifyre-iam-pg`,
    install: helmInstall("values-prod.yaml"),
    verify: `cosign verify docker.io/classifyre/classifyre-core:<version> \\
  --certificate-oidc-issuer https://token.actions.githubusercontent.com \\
  --certificate-identity https://github.com/classifyre/classifyre/.github/workflows/sign.yml@refs/heads/develop`,
  },
  openshift: {
    project: "oc new-project classifyre",
    values: `openshift:
  enabled: true

priorityClasses:
  create: false

iam:
  appUrl: https://classifyre.apps.example.com

queryWorker:
  networkPolicy:
    clusterCidrs:
      - 10.128.0.0/14
      - 172.30.0.0/16`,
    install: helmInstall("values-openshift.yaml"),
    route: `oc create route edge classifyre --service=classifyre-web \\
  --hostname=classifyre.apps.example.com --insecure-policy=Redirect
oc annotate route classifyre haproxy.router.openshift.io/timeout=300s`,
    check: `oc -n classifyre rollout status deployment/classifyre-web --timeout=10m
helm test classifyre --namespace classifyre`,
    signIn: `oc -n classifyre get secret classifyre-iam \\
  -o jsonpath='{.data.bootstrap-admin-password}' | base64 -d`,
    sql: `oc create route passthrough classifyre-sql \\
  --service=classifyre-sql-gateway --port=postgres \\
  --hostname=classifyre-sql.apps.example.com`,
  },
} as const;

/** The parts of a command that are different at every reader's place. */
export const YOURS =
  /(<[a-z-]+>|[a-z-]+(?:\.apps)?\.example\.com|changeme|10\.128\.0\.0\/14|172\.30\.0\.0\/16|\$HOME\/Documents)/g;
