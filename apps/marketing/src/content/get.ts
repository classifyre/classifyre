import { localized } from "@site/src/content/localized";
import { docs } from "@site/src/lib/site";

import de from "@site/src/content/texts/de/get.json";
import es from "@site/src/content/texts/es/get.json";
import it from "@site/src/content/texts/it/get.json";
import fr from "@site/src/content/texts/fr/get.json";
import sv from "@site/src/content/texts/sv/get.json";
import pl from "@site/src/content/texts/pl/get.json";

/**
 * /get, one typed object per locale. The commands themselves are the same in
 * every language and live in `@/lib/deploy-commands`; `code` names one of
 * them. German is type-checked against `GetCopy`.
 */

export interface Snippet<Code extends string = string> {
  /** On the button. */
  name: string;
  code: Code;
  /** What the slab is: a file name, or where to paste it. */
  file: string;
  say: string;
}

export interface GetCopy {
  code: {
    copy: string;
    copied: string;
    yours: string;
    steps: string;
  };
  docker: {
    title: string;
    lede: string;
    /** What one does after pasting, and what the picture shows meanwhile. */
    steps: readonly { name: string; say: string }[];
    needs: string;
    guide: string;
    sceneLabel: string;
    scene: {
      parts: readonly string[];
      typed: string;
      starting: string;
      ready: readonly string[];
      app: {
        title: string;
        head: readonly string[];
        rows: readonly (readonly string[])[];
        note: string;
      };
    };
    moreTitle: string;
    moreLede: string;
    more: readonly Snippet<"folder" | "psql" | "logs" | "update" | "stop">[];
  };
  kubernetes: {
    title: string;
    lede: string;
    demoLabel: string;
    sceneLabel: string;
    bays: readonly { name: string; max: number }[];
    of: string;
    /** Containers in each bay, in the order of `bays`. */
    loads: readonly {
      name: string;
      say: string;
      count: readonly number[];
      fails?: boolean;
    }[];
    installTitle: string;
    ways: readonly {
      name: string;
      say: string;
      snippets: readonly Snippet<
        | "oneLine"
        | "namespace"
        | "smallValues"
        | "smallInstall"
        | "check"
        | "secrets"
        | "values"
        | "install"
        | "verify"
      >[];
    }[];
    needsTitle: string;
    needs: readonly { name: string; value: string }[];
    links: readonly { label: string; href: string }[];
  };
  openshift: {
    title: string;
    lede: string;
    demoLabel: string;
    sceneLabel: string;
    stamps: readonly { name: string; say: string; plate: readonly string[] }[];
    installTitle: string;
    snippets: readonly Snippet<
      "project" | "values" | "install" | "route" | "check" | "signIn" | "sql"
    >[];
    needs: string;
    guide: string;
  };
  which: {
    title: string;
    docker: { heading: string; items: readonly string[] };
    cluster: { heading: string; items: readonly string[] };
    note: string;
  };
  first: {
    title: string;
    steps: readonly { title: string; say: string; href: string }[];
    video: { youtubeId: string; title: string; caption: string };
    guide: string;
    guideHref: string;
    helpTitle: string;
    help: string;
    helpCta: string;
    showcase: string;
  };
}

export const en: GetCopy = {
  code: {
    copy: "Copy",
    copied: "Copied",
    yours: "Put in your own value where it is green.",
    steps: "Steps",
  },
  docker: {
    title: "One command. It runs.",
    lede: "Everything is in one container: the app, the database, sign-in and the scanner. Paste this into a terminal on a Mac, Windows or Linux computer with Docker.",
    steps: [
      {
        name: "Paste it",
        say: "One Docker command. No account, no licence key, nothing to configure.",
      },
      {
        name: "It starts",
        say: "The first start takes a minute or two. Database, sign-in and a first workspace set themselves up.",
      },
      {
        name: "Sign in",
        say: "Open localhost:3000 and sign in with classifyre / classifyre. You choose a new password right away.",
      },
    ],
    needs:
      "Needs Docker with 4 GB of memory, better 8, and 2 CPU cores. Runs on Intel, AMD and Apple Silicon.",
    guide: "Docker guide",
    sceneLabel:
      "A steel laptop. The command is typed on its screen, a container with five parts inside comes down onto the keyboard and starts, and the screen shows Classifyre with personal data found and masked.",
    scene: {
      parts: ["Web app", "API", "Database", "Sign-in", "Scanner"],
      typed: "docker run classifyre",
      starting: "Getting ready",
      ready: ["Database", "Sign-in", "Workspace"],
      app: {
        title: "Orders",
        head: ["customer", "email", "total"],
        rows: [
          ["a91f…", "m•••@•••.com", "€ 129"],
          ["0c7e…", "l•••@•••.com", "€ 58"],
          ["f42b…", "s•••@•••.com", "€ 310"],
        ],
        note: "2 columns masked",
      },
    },
    moreTitle: "Then you will want these.",
    moreLede:
      "Your data is in three Docker volumes. It stays when you update or remove the container.",
    more: [
      {
        name: "Read a folder",
        code: "folder",
        file: "Terminal, instead of the first command",
        say: "Gives Classifyre a folder of yours, read-only. In the app, add a source of the kind Mounted Folder with the path /data/documents.",
      },
      {
        name: "Query with SQL",
        code: "psql",
        file: "Terminal",
        say: "Power BI, Excel, DBeaver and psql connect to port 5433. The user and password come from Settings, SQL connections.",
      },
      {
        name: "Update",
        code: "update",
        file: "Terminal",
        say: "Fetches the newest version and restarts with the same settings and data.",
      },
      {
        name: "Look inside",
        code: "logs",
        file: "Terminal",
        say: "Shows what it is doing. Useful during the first start.",
      },
      {
        name: "Stop and start",
        code: "stop",
        file: "Terminal",
        say: "Gives the database two minutes to close properly, then starts it again.",
      },
    ],
  },
  kubernetes: {
    title: "The same thing, for the whole company.",
    lede: "On Kubernetes, each part runs on its own and gets more copies when there is more to do. See what happens in the cluster on a working day.",
    demoLabel: "What is going on?",
    sceneLabel:
      "Four racks with containers: web app, API, SQL queries and scans. More containers drop in when people open reports or scans run, and they leave again afterwards. When one fails, a new one takes its place.",
    bays: [
      { name: "Web app", max: 10 },
      { name: "API", max: 10 },
      { name: "SQL queries", max: 5 },
      { name: "Scans", max: 10 },
    ],
    of: "of",
    loads: [
      {
        name: "A quiet hour",
        say: "Two copies of the web app and the API are always there, so one can fail or be updated while the other answers. No scan runs, so no scanner is there.",
        count: [2, 2, 1, 0],
      },
      {
        name: "Everybody opens the report",
        say: "Monday, nine o’clock. The cluster adds copies by itself: up to ten of the web app, ten of the API and five for queries. You can set other limits.",
        count: [5, 8, 5, 0],
      },
      {
        name: "The nightly scans",
        say: "Each scan is a Kubernetes Job of its own. It gets its own memory and CPU, does its work and is gone.",
        count: [2, 3, 1, 8],
      },
      {
        name: "One fails",
        say: "The second copy goes on answering. Kubernetes starts a new one in place of the broken one, and nobody has to get up.",
        count: [2, 2, 1, 0],
        fails: true,
      },
    ],
    installTitle: "Install it with Helm.",
    ways: [
      {
        name: "First try",
        say: "A small install on k3s, k3d or kind, with a database included. For trying it out, not for production.",
        snippets: [
          {
            name: "Namespace",
            code: "namespace",
            file: "Terminal",
            say: "A place of its own in your cluster.",
          },
          {
            name: "Values",
            code: "smallValues",
            file: "values-k3s.yaml",
            say: "No ingress, one open port, and a small PostgreSQL included. Save it under this name.",
          },
          {
            name: "Install",
            code: "smallInstall",
            file: "Terminal",
            say: "The chart comes straight from Docker Hub. There is no repository to add.",
          },
          {
            name: "Check",
            code: "check",
            file: "Terminal",
            say: "Waits until everything is up. Then open port 30100 of your node.",
          },
        ],
      },
      {
        name: "Production",
        say: "Your own PostgreSQL 15 or later, TLS, and two copies of everything that people wait for.",
        snippets: [
          {
            name: "Verify",
            code: "verify",
            file: "Terminal",
            say: "Images and chart are signed. Cosign checks that they are really ours, before anything runs.",
          },
          {
            name: "Secrets",
            code: "secrets",
            file: "Terminal",
            say: "The passwords of two databases on your PostgreSQL server: one for Classifyre, one for sign-in.",
          },
          {
            name: "Values",
            code: "values",
            file: "values-prod.yaml",
            say: "Your address, your certificate and your database. Autoscaling is on without another line.",
          },
          {
            name: "Install",
            code: "install",
            file: "Terminal",
            say: "To upgrade later, use helm upgrade with the same file. The database migrates itself.",
          },
          {
            name: "Check",
            code: "check",
            file: "Terminal",
            say: "Waits until everything is up. Then open your address.",
          },
        ],
      },
      {
        name: "One line",
        say: "For a cluster that has ingress already, with the database included.",
        snippets: [
          {
            name: "Install",
            code: "oneLine",
            file: "Terminal",
            say: "The address people will open is the only value the chart cannot do without.",
          },
        ],
      },
    ],
    needsTitle: "What it needs",
    needs: [
      { name: "Kubernetes", value: "1.28 or later" },
      { name: "Helm", value: "3.12 or later" },
      { name: "PostgreSQL", value: "15 or later, or CloudNativePG" },
      { name: "Runs on", value: "EKS, GKE, AKS, k3s, k3d, kind" },
      { name: "Processors", value: "amd64 and arm64" },
      { name: "User", value: "never root" },
    ],
    links: [
      { label: "Kubernetes guide", href: docs.kubernetes },
      { label: "Database", href: docs.database },
      { label: "Object storage", href: docs.storage },
      { label: "Upgrades", href: docs.upgrades },
    ],
  },
  openshift: {
    title: "OpenShift. No exceptions needed.",
    lede: "The same chart and the same images, under the strict rules OpenShift has from the start. There is nothing to ask your platform team to loosen.",
    demoLabel: "What your platform team will ask",
    sceneLabel:
      "A container with the OpenShift logo in a press. The press stamps four plates onto it, one for each guarantee.",
    stamps: [
      {
        name: "Which security policy?",
        say: "restricted-v2, the default. Every pod runs with the user IDs OpenShift gives the project. There is no security context constraint to add.",
        plate: ["restricted-v2", "own user IDs"],
      },
      {
        name: "Who has to be admin?",
        say: "Nobody of the cluster. Whoever administers the project can install it: the chart makes no cluster-wide objects.",
        plate: ["Project admin", "is enough"],
      },
      {
        name: "How do people get in?",
        say: "Through OpenShift’s own Routes. One for the web app, one for SQL tools on port 443, where TLS goes all the way to Classifyre.",
        plate: ["Routes", "with TLS"],
      },
      {
        name: "Has anybody tried?",
        say: "We do, on every change: it is installed on MicroShift, the OpenShift for a single server, and a browser signs in and uses it.",
        plate: ["Tested", "every change"],
      },
    ],
    installTitle: "Step by step with oc and Helm.",
    snippets: [
      {
        name: "Project",
        code: "project",
        file: "Terminal",
        say: "You need about 4 CPUs, 10 GiB of memory and a default storage class.",
      },
      {
        name: "Values",
        code: "values",
        file: "values-openshift.yaml",
        say: "Your address and your cluster’s two networks. This command shows the networks: oc get network.config cluster -o jsonpath='{.spec}'",
      },
      {
        name: "Install",
        code: "install",
        file: "Terminal",
        say: "The same chart as on Kubernetes. A small database is included for a first try.",
      },
      {
        name: "Route",
        code: "route",
        file: "Terminal",
        say: "Opens the web app under your address, with the router’s certificate. The longer timeout is for large exports.",
      },
      {
        name: "Check",
        code: "check",
        file: "Terminal",
        say: "Waits until it is up, then asks the web app, the API and sign-in whether they answer.",
      },
      {
        name: "Sign in",
        code: "signIn",
        file: "Terminal",
        say: "Shows the first password for the user admin. You change it at the first sign-in.",
      },
      {
        name: "SQL tools",
        code: "sql",
        file: "Terminal, if you want it",
        say: "A second Route for Power BI, DBeaver and psql. The guide has the two settings that go with it.",
      },
    ],
    needs: "OpenShift 4.15 or later, OKD or MicroShift.",
    guide: "OpenShift guide",
  },
  which: {
    title: "Which one do I take?",
    docker: {
      heading: "Docker, when",
      items: [
        "you want to see it with your own data today",
        "one team uses it, on one computer or one virtual machine",
        "a restart now and then is fine",
      ],
    },
    cluster: {
      heading: "Kubernetes or OpenShift, when",
      items: [
        "several departments rely on it",
        "scans and data products run around the clock",
        "it has to stay up while a server fails or an update runs",
      ],
    },
    note: "It is the same software with every feature, under the Apache 2.0 licence, and the same images run in both.",
  },
  first: {
    title: "It runs. What now?",
    steps: [
      {
        title: "Connect a source",
        say: "A database, a lakehouse, a bucket, a wiki or a folder. Passwords are stored encrypted.",
        href: docs.sourceConfiguration,
      },
      {
        title: "Scan it",
        say: "Switch on the detectors you need. Each finding says where it is and how sure Classifyre is.",
        href: docs.preBuiltDetectors,
      },
      {
        title: "Decide who sees what",
        say: "Give a group the table, choose its rows and mask its columns. Then ask in SQL, or from Excel.",
        href: docs.whoMayQuery,
      },
    ],
    video: {
      youtubeId: "rdN2UWs3a0o",
      title: "Run Classifyre on Your Laptop: Docker All-in-One Quick Start",
      caption:
        "Seven minutes, recorded live: the install, a first scan, SQL from pgAdmin and Metabase, and the update.",
    },
    guide: "Every step written out",
    guideHref: "/blog/articles/data-governance-on-your-laptop-docker/",
    helpTitle: "Stuck, or planning something bigger?",
    help: "Write to the people who build it: about your sign-in, your security rules or a source that is missing.",
    helpCta: "Ask us",
    showcase: "Look around first",
  },
};

export const getGetCopy = localized<GetCopy>(en, { de, es, it, fr, sv, pl });
