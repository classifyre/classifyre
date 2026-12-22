import { docs } from "@site/src/lib/site";

import type { GetCopy } from "./get";

const de: GetCopy = {
  code: {
    copy: "Kopieren",
    copied: "Kopiert",
    yours: "Wo es grün ist, setzen Sie Ihren eigenen Wert ein.",
    steps: "Schritte",
  },
  docker: {
    title: "Ein Befehl. Es läuft.",
    lede: "Alles steckt in einem Container: die App, die Datenbank, die Anmeldung und der Scanner. Fügen Sie das in ein Terminal ein, auf einem Mac, Windows- oder Linux-Rechner mit Docker.",
    steps: [
      {
        name: "Einfügen",
        say: "Ein Docker-Befehl. Kein Konto, kein Lizenzschlüssel, nichts zu konfigurieren.",
      },
      {
        name: "Es startet",
        say: "Der erste Start dauert ein bis zwei Minuten. Datenbank, Anmeldung und ein erster Workspace richten sich selbst ein.",
      },
      {
        name: "Anmelden",
        say: "Öffnen Sie localhost:3000 und melden Sie sich mit classifyre / classifyre an. Sie vergeben sofort ein neues Passwort.",
      },
    ],
    needs:
      "Braucht Docker mit 4 GB Arbeitsspeicher, besser 8, und 2 CPU-Kerne. Läuft auf Intel, AMD und Apple Silicon.",
    guide: "Docker-Anleitung",
    sceneLabel:
      "Ein Laptop aus Stahl. Auf dem Bildschirm wird der Befehl eingegeben, ein Container mit fünf Teilen senkt sich auf die Tastatur und startet, und der Bildschirm zeigt Classifyre mit gefundenen und maskierten personenbezogenen Daten.",
    scene: {
      parts: ["Web-App", "API", "Datenbank", "Anmeldung", "Scanner"],
      typed: "docker run classifyre",
      starting: "Wird vorbereitet",
      ready: ["Datenbank", "Anmeldung", "Workspace"],
      app: {
        title: "Bestellungen",
        head: ["kunde", "email", "summe"],
        rows: [
          ["a91f…", "m•••@•••.com", "129 €"],
          ["0c7e…", "l•••@•••.com", "58 €"],
          ["f42b…", "s•••@•••.com", "310 €"],
        ],
        note: "2 Spalten maskiert",
      },
    },
    moreTitle: "Das brauchen Sie danach.",
    moreLede:
      "Ihre Daten liegen in drei Docker-Volumes. Sie bleiben erhalten, wenn Sie aktualisieren oder den Container entfernen.",
    more: [
      {
        name: "Ordner lesen",
        code: "folder",
        file: "Terminal, statt des ersten Befehls",
        say: "Gibt Classifyre einen Ordner von Ihnen, nur zum Lesen. Legen Sie in der App eine Quelle der Art Eingebundener Ordner mit dem Pfad /data/documents an.",
      },
      {
        name: "Mit SQL abfragen",
        code: "psql",
        file: "Terminal",
        say: "Power BI, Excel, DBeaver und psql verbinden sich mit Port 5433. Benutzer und Passwort kommen aus Einstellungen, SQL-Verbindungen.",
      },
      {
        name: "Aktualisieren",
        code: "update",
        file: "Terminal",
        say: "Holt die neueste Version und startet mit denselben Einstellungen und Daten neu.",
      },
      {
        name: "Hineinsehen",
        code: "logs",
        file: "Terminal",
        say: "Zeigt, was gerade passiert. Nützlich beim ersten Start.",
      },
      {
        name: "Stoppen und starten",
        code: "stop",
        file: "Terminal",
        say: "Lässt der Datenbank zwei Minuten, um sauber zu schließen, und startet sie wieder.",
      },
    ],
  },
  kubernetes: {
    title: "Dasselbe, für das ganze Unternehmen.",
    lede: "Auf Kubernetes läuft jeder Teil für sich und bekommt mehr Kopien, wenn es mehr zu tun gibt. Sehen Sie, was an einem Arbeitstag im Cluster passiert.",
    demoLabel: "Was ist gerade los?",
    sceneLabel:
      "Vier Regale mit Containern: Web-App, API, SQL-Abfragen und Scans. Weitere Container kommen dazu, wenn Berichte geöffnet werden oder Scans laufen, und gehen danach wieder. Fällt einer aus, kommt ein neuer an seine Stelle.",
    bays: [
      { name: "Web-App", max: 10 },
      { name: "API", max: 10 },
      { name: "SQL-Abfragen", max: 5 },
      { name: "Scans", max: 10 },
    ],
    of: "von",
    loads: [
      {
        name: "Eine ruhige Stunde",
        say: "Zwei Kopien der Web-App und der API sind immer da. So kann eine ausfallen oder aktualisiert werden, während die andere antwortet. Es läuft kein Scan, also ist auch kein Scanner da.",
        count: [2, 2, 1, 0],
      },
      {
        name: "Alle öffnen den Bericht",
        say: "Montag, neun Uhr. Der Cluster fügt selbst Kopien hinzu: bis zu zehn der Web-App, zehn der API und fünf für Abfragen. Andere Grenzen können Sie einstellen.",
        count: [5, 8, 5, 0],
      },
      {
        name: "Die Scans in der Nacht",
        say: "Jeder Scan ist ein eigener Kubernetes-Job. Er bekommt eigenen Speicher und eigene CPU, erledigt seine Arbeit und ist wieder weg.",
        count: [2, 3, 1, 8],
      },
      {
        name: "Einer fällt aus",
        say: "Die zweite Kopie antwortet weiter. Kubernetes startet eine neue anstelle der defekten, und niemand muss aufstehen.",
        count: [2, 2, 1, 0],
        fails: true,
      },
    ],
    installTitle: "Mit Helm installieren.",
    ways: [
      {
        name: "Erster Versuch",
        say: "Eine kleine Installation auf k3s, k3d oder kind, Datenbank inklusive. Zum Ausprobieren, nicht für den Betrieb.",
        snippets: [
          {
            name: "Namespace",
            code: "namespace",
            file: "Terminal",
            say: "Ein eigener Platz in Ihrem Cluster.",
          },
          {
            name: "Werte",
            code: "smallValues",
            file: "values-k3s.yaml",
            say: "Kein Ingress, ein offener Port und ein kleines PostgreSQL inklusive. Speichern Sie die Datei unter diesem Namen.",
          },
          {
            name: "Installieren",
            code: "smallInstall",
            file: "Terminal",
            say: "Der Chart kommt direkt von Docker Hub. Sie müssen kein Repository hinzufügen.",
          },
          {
            name: "Prüfen",
            code: "check",
            file: "Terminal",
            say: "Wartet, bis alles läuft. Öffnen Sie dann Port 30100 Ihres Nodes.",
          },
        ],
      },
      {
        name: "Produktion",
        say: "Ihr eigenes PostgreSQL ab Version 15, TLS und zwei Kopien von allem, worauf Menschen warten.",
        snippets: [
          {
            name: "Echtheit",
            code: "verify",
            file: "Terminal",
            say: "Images und Chart sind signiert. Cosign prüft, dass sie wirklich von uns sind, bevor etwas läuft.",
          },
          {
            name: "Secrets",
            code: "secrets",
            file: "Terminal",
            say: "Die Passwörter von zwei Datenbanken auf Ihrem PostgreSQL-Server: eine für Classifyre, eine für die Anmeldung.",
          },
          {
            name: "Werte",
            code: "values",
            file: "values-prod.yaml",
            say: "Ihre Adresse, Ihr Zertifikat und Ihre Datenbank. Die automatische Skalierung ist ohne weitere Zeile an.",
          },
          {
            name: "Installieren",
            code: "install",
            file: "Terminal",
            say: "Zum Aktualisieren nehmen Sie später helm upgrade mit derselben Datei. Die Datenbank migriert sich selbst.",
          },
          {
            name: "Prüfen",
            code: "check",
            file: "Terminal",
            say: "Wartet, bis alles läuft. Öffnen Sie dann Ihre Adresse.",
          },
        ],
      },
      {
        name: "Eine Zeile",
        say: "Für einen Cluster, der schon einen Ingress hat, Datenbank inklusive.",
        snippets: [
          {
            name: "Installieren",
            code: "oneLine",
            file: "Terminal",
            say: "Die Adresse, die alle öffnen werden, ist der einzige Wert, ohne den der Chart nicht auskommt.",
          },
        ],
      },
    ],
    needsTitle: "Was es braucht",
    needs: [
      { name: "Kubernetes", value: "ab 1.28" },
      { name: "Helm", value: "ab 3.12" },
      { name: "PostgreSQL", value: "ab 15, oder CloudNativePG" },
      { name: "Läuft auf", value: "EKS, GKE, AKS, k3s, k3d, kind" },
      { name: "Prozessoren", value: "amd64 und arm64" },
      { name: "Benutzer", value: "nie root" },
    ],
    links: [
      { label: "Kubernetes-Anleitung", href: docs.kubernetes },
      { label: "Datenbank", href: docs.database },
      { label: "Object Storage", href: docs.storage },
      { label: "Upgrades", href: docs.upgrades },
    ],
  },
  openshift: {
    title: "OpenShift. Ganz ohne Ausnahmen.",
    lede: "Derselbe Chart und dieselben Images, unter den strengen Regeln, die OpenShift von Anfang an hat. Ihr Plattformteam muss nichts dafür lockern.",
    demoLabel: "Was Ihr Plattformteam fragen wird",
    sceneLabel:
      "Ein Container mit dem OpenShift-Logo in einer Presse. Die Presse stempelt vier Schilder darauf, eines für jede Zusage.",
    stamps: [
      {
        name: "Welche Sicherheitsregel?",
        say: "restricted-v2, der Standard. Jeder Pod läuft mit den Benutzer-IDs, die OpenShift dem Projekt gibt. Sie müssen keine Security Context Constraint anlegen.",
        plate: ["restricted-v2", "eigene IDs"],
      },
      {
        name: "Wer muss Admin sein?",
        say: "Niemand vom Cluster. Wer das Projekt verwaltet, kann installieren: Der Chart legt keine clusterweiten Objekte an.",
        plate: ["Projekt-Admin", "reicht"],
      },
      {
        name: "Wie kommt man hinein?",
        say: "Über die eigenen Routes von OpenShift. Eine für die Web-App, eine für SQL-Werkzeuge auf Port 443, bei der TLS bis zu Classifyre reicht.",
        plate: ["Routes", "mit TLS"],
      },
      {
        name: "Hat das jemand getestet?",
        say: "Wir, bei jeder Änderung: Classifyre wird auf MicroShift installiert, der OpenShift-Ausgabe für einen Server, und ein Browser meldet sich an und benutzt es.",
        plate: ["Getestet", "jede Änderung"],
      },
    ],
    installTitle: "Schritt für Schritt mit oc und Helm.",
    snippets: [
      {
        name: "Projekt",
        code: "project",
        file: "Terminal",
        say: "Sie brauchen etwa 4 CPUs, 10 GiB Arbeitsspeicher und eine Standard-Speicherklasse.",
      },
      {
        name: "Werte",
        code: "values",
        file: "values-openshift.yaml",
        say: "Ihre Adresse und die beiden Netze Ihres Clusters. Dieser Befehl zeigt die Netze: oc get network.config cluster -o jsonpath='{.spec}'",
      },
      {
        name: "Installieren",
        code: "install",
        file: "Terminal",
        say: "Derselbe Chart wie auf Kubernetes. Für den ersten Versuch ist eine kleine Datenbank dabei.",
      },
      {
        name: "Route",
        code: "route",
        file: "Terminal",
        say: "Öffnet die Web-App unter Ihrer Adresse, mit dem Zertifikat des Routers. Das längere Timeout ist für große Exporte.",
      },
      {
        name: "Prüfen",
        code: "check",
        file: "Terminal",
        say: "Wartet, bis alles läuft, und fragt dann Web-App, API und Anmeldung, ob sie antworten.",
      },
      {
        name: "Anmelden",
        code: "signIn",
        file: "Terminal",
        say: "Zeigt das erste Passwort für den Benutzer admin. Sie ändern es bei der ersten Anmeldung.",
      },
      {
        name: "SQL-Werkzeuge",
        code: "sql",
        file: "Terminal, wenn Sie es möchten",
        say: "Eine zweite Route für Power BI, DBeaver und psql. Die beiden Einstellungen dazu stehen in der Anleitung.",
      },
    ],
    needs: "OpenShift ab 4.15, OKD oder MicroShift.",
    guide: "OpenShift-Anleitung",
  },
  which: {
    title: "Was nehme ich?",
    docker: {
      heading: "Docker, wenn",
      items: [
        "Sie es heute mit Ihren eigenen Daten sehen möchten",
        "ein Team damit arbeitet, auf einem Rechner oder einer virtuellen Maschine",
        "ein Neustart ab und zu in Ordnung ist",
      ],
    },
    cluster: {
      heading: "Kubernetes oder OpenShift, wenn",
      items: [
        "sich mehrere Abteilungen darauf verlassen",
        "Scans und Datenprodukte rund um die Uhr laufen",
        "es weiterlaufen muss, während ein Server ausfällt oder ein Update läuft",
      ],
    },
    note: "Es ist dieselbe Software mit allen Funktionen, unter der Lizenz Apache 2.0, und in beiden laufen dieselben Images.",
  },
  first: {
    title: "Es läuft. Und jetzt?",
    steps: [
      {
        title: "Quelle verbinden",
        say: "Eine Datenbank, ein Lakehouse, ein Bucket, ein Wiki oder ein Ordner. Passwörter werden verschlüsselt gespeichert.",
        href: docs.sourceConfiguration,
      },
      {
        title: "Scannen",
        say: "Schalten Sie die Detektoren ein, die Sie brauchen. Jeder Fund sagt, wo er ist und wie sicher Classifyre ist.",
        href: docs.preBuiltDetectors,
      },
      {
        title: "Entscheiden, wer was sieht",
        say: "Geben Sie einer Gruppe die Tabelle, wählen Sie ihre Zeilen und maskieren Sie Spalten. Fragen Sie dann in SQL oder aus Excel.",
        href: docs.whoMayQuery,
      },
    ],
    video: {
      youtubeId: "rdN2UWs3a0o",
      title: "Run Classifyre on Your Laptop: Docker All-in-One Quick Start",
      caption:
        "Sieben Minuten, live aufgenommen, auf Englisch: Installation, ein erster Scan, SQL aus pgAdmin und Metabase und das Update.",
    },
    guide: "Jeder Schritt zum Nachlesen",
    guideHref: "/de/blog/articles/data-governance-on-your-laptop-docker/",
    helpTitle: "Es hakt, oder Sie planen Größeres?",
    help: "Schreiben Sie den Menschen, die es bauen: zu Ihrer Anmeldung, Ihren Sicherheitsregeln oder einer Quelle, die fehlt.",
    helpCta: "Fragen Sie uns",
    showcase: "Erst einmal umsehen",
  },
};

export default de;
