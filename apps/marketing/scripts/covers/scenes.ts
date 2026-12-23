import {
  BoxGeometry,
  CylinderGeometry,
  LatheGeometry,
  MeshBasicMaterial,
  PlaneGeometry,
  TorusGeometry,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

import {
  fall,
  FLOOR,
  glide,
  HERO,
  print,
  ramp,
  sign,
} from "@site/src/components/poster/factory";
import type { Hall } from "@site/src/components/poster/machine";
import {
  drawLogo,
  drumMaker,
  lightCone,
  plateMaker,
} from "@site/src/components/poster/props";
import {
  ACCENT,
  fit,
  INK,
  printLabel,
  printSeal,
  profile,
} from "@site/src/components/poster/tin-scene";

/**
 * One small scene per showcase workspace, for its cover. `p` goes from 0 to 1
 * and round again, so every scene ends where it began. The thing itself
 * stands right of the middle; the title is on the left.
 */

export type Locale = "en" | "de";
export type Tone = "accent" | "paper" | "ink";

export interface Cover {
  slug: string;
  tone: Tone;
  title: Record<Locale, readonly string[]>;
  /** Of the title, in hundredths of the width. */
  size?: number | Record<Locale, number>;
  seconds: number;
  /** The moment for the still picture. */
  still: number;
  logos?: readonly string[];
  build(
    hall: Hall,
    tools: {
      locale: Locale;
      logo(id: string): HTMLImageElement;
      tone: Tone;
    },
  ): (p: number) => void;
}

const RED = "#e5202a";
const clamp = (t: number) => Math.max(0, Math.min(1, t));
/** Up between `a` and `b`, and down again between `c` and `d`. */
const there = (p: number, a: number, b: number, c = 0.9, d = 0.98) =>
  ramp(p, a, b) * (1 - ramp(p, c, d));
const redGlow = (hall: Hall) =>
  hall.keep(new MeshBasicMaterial({ color: RED }));

/** A sheet of paper with one large word. */
const word =
  (text: string, ground: string, ink: string, share = 0.8) =>
  (c: CanvasRenderingContext2D) => {
    const { width, height } = c.canvas;
    c.fillStyle = ground;
    c.fillRect(0, 0, width, height);
    c.fillStyle = ink;
    c.textAlign = "center";
    c.textBaseline = "middle";
    fit(c, text.toUpperCase(), height * share, width * 0.86, HERO);
    c.fillText(text.toUpperCase(), width / 2, height * 0.54);
  };

const crm: Cover = {
  slug: "crm-revenue-governance",
  tone: "accent",
  size: { en: 14.4, de: 13.2 },
  title: { en: ["Renewals", "at risk"], de: ["Verträge", "auf der Kippe"] },
  seconds: 5,
  still: 0.42,
  logos: ["SALESFORCE", "POSTGRESQL", "ICEBERG_REST"],
  build(hall, { locale, logo }) {
    const { steel, enamel, off, put, face, group } = hall;
    const drum = drumMaker(hall);
    const names = ["Salesforce", "PostgreSQL", "Iceberg"];
    ["SALESFORCE", "POSTGRESQL", "ICEBERG_REST"].forEach((id, n) => {
      const one = drum({ name: names[n]!, logo: logo(id) }, -6.2 + n * 1.75);
      one.scale.setScalar(0.78);
      one.position.y = FLOOR * (1 - 0.78);
    });
    const dial = group(1.55, FLOOR + 2.95, 0);
    const ring = put(
      new TorusGeometry(2.3, 0.2, 24, 96),
      steel,
      0,
      0,
      0.05,
      dial,
    );
    ring.scale.z = 1.4;
    const plate = put(
      new CylinderGeometry(2.3, 2.3, 0.2, 96),
      enamel,
      0,
      0,
      -0.05,
      dial,
    );
    plate.rotation.x = Math.PI / 2;
    const paper = print(1000, 1000, (c) => {
      c.fillStyle = "#fff";
      c.beginPath();
      c.arc(500, 500, 498, 0, 7);
      c.fill();
      const arc = (a: number, b: number, colour: string) => {
        c.strokeStyle = colour;
        c.lineWidth = 120;
        c.beginPath();
        c.arc(500, 500, 400, Math.PI * a, Math.PI * b);
        c.stroke();
      };
      arc(0.85, 1.7, "#0a0a0a");
      arc(1.71, 2.15, RED);
      c.strokeStyle = "#fff";
      c.lineWidth = 10;
      for (let n = 0; n <= 13; n += 1) {
        const a = Math.PI * (0.85 + n * 0.1);
        c.beginPath();
        c.moveTo(500 + Math.cos(a) * 345, 500 + Math.sin(a) * 345);
        c.lineTo(500 + Math.cos(a) * 455, 500 + Math.sin(a) * 455);
        c.stroke();
      }
      c.fillStyle = INK;
      c.textAlign = "center";
      c.font = `230px ${HERO}`;
      c.fillText(locale === "de" ? "90 TAGE" : "90 DAYS", 500, 850);
    });
    put(new PlaneGeometry(4.5, 4.5), face(paper, true), 0, 0, 0.12, dial);
    const needle = group(0, 0, 0.2, dial);
    put(new BoxGeometry(0.14, 1.9, 0.06), enamel, 0, 0.7, 0, needle);
    const hub = put(
      new CylinderGeometry(0.28, 0.28, 0.2, 40),
      steel,
      0,
      0,
      0.05,
      dial,
    );
    hub.rotation.x = Math.PI / 2;
    hub.position.z = 0.25;
    put(
      new RoundedBoxGeometry(2.6, 0.5, 1.6, 4, 0.1),
      enamel,
      1.55,
      FLOOR + 0.25,
      0,
    );
    const lamp = put(
      new CylinderGeometry(0.2, 0.2, 0.2, 32),
      off,
      1.55,
      FLOOR + 5.5,
      0,
    );
    const alarm = redGlow(hall);
    hall.pool(5, 2.4).position.x = 1.55;
    return (p) => {
      const up = there(p, 0.05, 0.38, 0.62, 0.95);
      const shiver = up > 0.95 ? Math.sin(p * 160) * 0.02 : 0;
      needle.rotation.z = Math.PI * (0.5 - up * 0.88) + shiver;
      lamp.material = (
        up > 0.82 && Math.floor(p * 24) % 2 === 0 ? alarm : off
      ) as typeof lamp.material;
    };
  },
};

const approve: Cover = {
  slug: "approve-by-exception",
  tone: "paper",
  size: { en: 13.2, de: 12.8 },
  title: { en: ["Yes. Yes.", "Ask first."], de: ["Ja. Ja.", "Erst fragen."] },
  seconds: 6,
  still: 0.985,
  build(hall, { locale }) {
    const { steel, plate, enamel, glow, off, put, face, group } = hall;
    const belt = hall.belt(-24, 24);
    const step = 2.9;
    const de = locale === "de";
    const kinds = [
      { ask: de ? "Bestellungen" : "Orders", ok: true },
      { ask: de ? "Lieferungen" : "Deliveries", ok: true },
      { ask: de ? "Bankkonten" : "Bank accounts", ok: false },
    ];
    const paper = (n: number, done: boolean) => {
      const { ask, ok } = kinds[n]!;
      return face(
        print(600, 780, (c) => {
          c.fillStyle = !done ? "#fff" : ok ? ACCENT : RED;
          c.fillRect(0, 0, 600, 780);
          c.fillStyle = done && !ok ? "#fff" : INK;
          c.textAlign = "center";
          fit(c, ask.toUpperCase(), 170, 520, HERO);
          c.fillText(ask.toUpperCase(), 300, 200);
          if (!done) return;
          if (ok) {
            c.strokeStyle = INK;
            c.lineWidth = 70;
            c.beginPath();
            c.moveTo(140, 420);
            c.lineTo(255, 535);
            c.lineTo(465, 285);
            c.stroke();
          } else {
            c.font = `380px ${HERO}`;
            c.fillText("?", 300, 580);
          }
          const note = (
            ok
              ? de
                ? "bis 31. März"
                : "until 31 March"
              : de
                ? "ein Mensch entscheidet"
                : "a person decides"
          ).toUpperCase();
          fit(c, note, 110, 520, HERO);
          c.fillText(note, 300, 710);
        }),
      );
    };
    const papers = kinds.map((_, n) => [paper(n, false), paper(n, true)]);
    const cards = Array.from({ length: 6 }, (_, n) => {
      const one = group();
      put(
        new RoundedBoxGeometry(2.42, 3.12, 0.14, 3, 0.04),
        steel,
        0,
        0,
        0,
        one,
      );
      const front = put(
        new PlaneGeometry(2.3, 3),
        papers[n % 3]![0]!,
        0,
        0,
        0.075,
        one,
      );
      return { one, front, n };
    });
    const head = group();
    put(new RoundedBoxGeometry(2.7, 3.3, 0.7, 4, 0.1), plate, 0, 0, 0, head);
    put(new BoxGeometry(2.76, 0.1, 0.76), glow, 0, -1.2, 0, head);
    for (const side of [-1, 1])
      put(
        new CylinderGeometry(0.15, 0.15, 9, 24),
        steel,
        side * 0.8,
        6,
        0,
        head,
      );
    const lamp = put(
      new CylinderGeometry(0.42, 0.42, 0.3, 40),
      off,
      0,
      FLOOR + 3.75,
      -0.7,
    );
    put(
      new CylinderGeometry(0.62, 0.42, 0.3, 40),
      enamel,
      0,
      FLOOR + 4.05,
      -0.7,
    );
    put(new CylinderGeometry(0.07, 0.07, 6, 16), steel, 0, FLOOR + 7, -0.7);

    const alarm = redGlow(hall);
    return (p) => {
      const at = p * 3;
      const nth = Math.floor(at) % 3;
      const t = at - Math.floor(at);
      const go = glide(ramp(t, 0, 0.42));
      const moved = Math.floor(at) + go;
      belt.move(moved * step);
      cards.forEach(({ one, front, n }) => {
        // Card n stands at the press after n moves.
        let x = (moved - n) * step;
        const long = 6 * step;
        x = ((((x + long / 2) % long) + long) % long) - long / 2;
        one.position.set(x, FLOOR + 1.56, 0);
        const passed = x > 0.02 || (Math.abs(x) <= 0.02 && t > 0.62);
        front.material = papers[n % 3]![passed ? 1 : 0]!;
      });
      // The card now at the press, and what it is.
      const kind = kinds[(nth + 1) % 3]!;
      const down = ramp(t, 0.4, 0.58) * (1 - ramp(t, 0.68, 0.86));
      head.position.set(0, FLOOR + 1.6 + (1 - down) * 7, 1.1 - down * 0.5);
      head.visible = kind.ok;
      lamp.material = (
        !kind.ok && t > 0.5 ? alarm : off
      ) as typeof lamp.material;
    };
  },
};

const group3: Cover = {
  slug: "multi-entity-reporting",
  tone: "ink",
  size: { en: 11.2, de: 12.2 },
  title: {
    en: ["Three", "countries,", "one total"],
    de: ["Drei", "Länder,", "1 Summe"],
  },
  seconds: 5,
  still: 0.7,
  build(hall, { locale }) {
    const { steel, plate, glow, put, face } = hall;
    const drum = drumMaker(hall);
    const flag = (text: string) => {
      const c = document.createElement("canvas");
      c.width = c.height = 300;
      const pen = c.getContext("2d")!;
      pen.font = `300px ${HERO}`;
      pen.textAlign = "center";
      pen.fillStyle = INK;
      pen.fillText(text, 150, 268);
      return Object.assign(c as unknown as HTMLImageElement, {});
    };
    const names =
      locale === "de"
        ? ["Österreich", "Deutschland", "UK"]
        : ["Austria", "Germany", "UK"];
    put(
      new RoundedBoxGeometry(6.5, 1.75, 2.6, 4, 0.1),
      plate,
      0,
      FLOOR + 0.88,
      0,
    );
    put(new BoxGeometry(6.52, 0.05, 0.05), glow, 0, FLOOR + 0.16, 1.32);
    const pan = put(
      new RoundedBoxGeometry(7, 0.2, 2.8, 3, 0.06),
      steel,
      0,
      FLOOR + 2.02,
      0,
    );
    put(
      new PlaneGeometry(4.6, 1.2),
      face(
        print(1380, 360, (c) => {
          c.fillStyle = "#fff";
          c.fillRect(0, 0, 1380, 360);
          c.fillStyle = INK;
          for (let n = 0; n <= 36; n += 1)
            c.fillRect(60 + n * 35, 0, n % 4 ? 8 : 14, n % 4 ? 90 : 150);
        }),
      ),
      0,
      FLOOR + 0.95,
      1.32,
    );
    const needle = put(
      new BoxGeometry(0.1, 1.2, 0.05),
      redGlow(hall),
      0,
      FLOOR + 0.95,
      1.38,
    );
    const drums = ["AT", "DE", "UK"].map((code, n) => {
      const one = drum(
        { name: names[n]!, logo: flag(code), band: ACCENT },
        0,
        0,
        0,
      );
      return { one, x: (n - 1) * 2.25 };
    });
    return (p) => {
      let load = 0;
      drums.forEach(({ one, x }, n) => {
        const a = 0.04 + n * 0.17;
        const land = fall(clamp((p - a) / 0.15));
        const leave = glide(ramp(p, 0.86 + n * 0.02, 0.96));
        load += clamp((p - a - 0.08) / 0.08) * (1 - leave);
        one.position.set(x, 0, 0);
        one.userData.y = (1 - land) * 6.5 + leave * 6.5;
      });
      const press = load * 0.045;
      pan.position.y = FLOOR + 2.02 - press;
      drums.forEach(({ one }) => {
        one.position.y =
          FLOOR + 2.12 - press - FLOOR + (one.userData.y as number);
      });
      const wobble = Math.sin(p * 90) * 0.03 * (load % 1 > 0.02 ? 1 : 0);
      needle.position.x = -2.05 + load * 1.36 + wobble;
    };
  },
};

const share: Cover = {
  slug: "zero-copy-data-sharing",
  tone: "ink",
  size: 13.4,
  title: { en: ["Live", "rows,", "not files"], de: ["Live", "statt", "Datei"] },
  seconds: 5,
  still: 0.55,
  build(hall, { locale }) {
    const { steel, plate, dull, enamel, glow, off, put, face } = hall;
    const de = locale === "de";
    const w = 5.6;
    const h = 3.7;
    const y = FLOOR + 1.05 + h / 2;
    put(
      new RoundedBoxGeometry(w + 0.9, h + 1.9, 1.2, 4, 0.08),
      plate,
      0,
      FLOOR + (h + 1.9) / 2,
      -0.5,
    );
    put(new BoxGeometry(w + 0.1, h + 0.1, 0.1), enamel, 0, y, 0.12);
    put(
      new PlaneGeometry(w, h),
      face(
        print(1400, 925, (c) => {
          c.fillStyle = "#fff";
          c.fillRect(0, 0, 1400, 925);
          c.fillStyle = INK;
          c.fillRect(0, 0, 1400, 150);
          c.fillStyle = "#fff";
          c.font = `112px ${HERO}`;
          const head = de
            ? ["Sendung", "Kunde", "Stadt"]
            : ["Shipment", "Customer", "City"];
          const cols = [60, 500, 960];
          head.forEach((t, n) => c.fillText(t.toUpperCase(), cols[n]!, 118));
          const rows = [
            ["8812", "Oslo"],
            ["8815", "Bergen"],
            ["8821", "Malmö"],
            ["8830", "Turku"],
          ];
          rows.forEach(([id, city], r) => {
            const top = 172 + r * 188;
            c.fillStyle = ACCENT;
            c.fillRect(cols[1]! - 20, top + 14, 400, 140);
            c.fillStyle = INK;
            c.font = `130px ${HERO}`;
            c.fillText(id!, cols[0]!, top + 132);
            c.fillText("••••••", cols[1]!, top + 132);
            c.fillText(city!.toUpperCase(), cols[2]!, top + 132);
            c.fillRect(0, top + 172, 1400, 7);
          });
        }),
      ),
      0,
      y,
      0.18,
    );
    const slats = 12;
    const slat = new RoundedBoxGeometry(w, h / slats - 0.03, 0.12, 2, 0.04);
    const shutter = Array.from({ length: slats }, () =>
      put(slat, steel, 0, 0, 0.3),
    );
    put(
      new RoundedBoxGeometry(w + 0.4, 0.62, 0.8, 4, 0.1),
      dull,
      0,
      y + h / 2 + 0.26,
      0.25,
    );
    const label = (text: string, ground: string) =>
      face(sign(text, ground, INK, 1500, 190));
    const open = label(
      de ? "Nur Ihre Zeilen, bis 31. März" : "Only your rows, until 31 March",
      ACCENT,
    );
    const shut = label(de ? "Zugriff beendet" : "Access ended", "#fff");
    const plaque = put(new PlaneGeometry(w, 0.7), open, 0, FLOOR + 0.52, 0.12);
    const lamp = put(
      new CylinderGeometry(0.14, 0.14, 0.12, 24),
      off,
      w / 2 + 0.2,
      y + h / 2 + 0.62,
      0.3,
    );
    return (p) => {
      const up = there(p, 0.08, 0.34, 0.76, 0.96);
      shutter.forEach((one, n) => {
        // Slats leave at the top, one after the other.
        const base = y - h / 2 + ((n + 0.5) * h) / slats;
        const now = base + up * h;
        one.position.y = now;
        one.visible = now < y + h / 2 + 0.05;
      });
      plaque.material = up > 0.35 ? open : shut;
      lamp.material = (up > 0.35 ? glow : off) as typeof lamp.material;
    };
  },
};

const ai: Cover = {
  slug: "ai-agent-data-access",
  tone: "accent",
  title: { en: ["What AI", "may read"], de: ["Was KI", "lesen darf"] },
  seconds: 5,
  still: 0.7,
  logos: ["claude", "openai", "copilot"],
  build(hall, { locale, logo }) {
    const { steel, enamel, put, face, group } = hall;
    const de = locale === "de";
    const plates = plateMaker(hall);
    ["claude", "openai", "copilot"].forEach((id, n) => {
      const one = plates(
        1.5,
        1.5,
        (c) => {
          c.fillStyle = INK;
          c.fillRect(0, 0, 330, 330);
          drawLogo(c, logo(id), 165, 165, 210);
        },
        { x: -6.4 + n * 1.85, y: FLOOR + 0.86, z: 0.4 },
      );
      one.rotation.y = 0.12;
    });
    const sheet = group(1.5, FLOOR + 2.86, 0);
    sheet.rotation.z = -0.035;
    const w = 4.9;
    const h = 5.3;
    put(
      new RoundedBoxGeometry(w + 0.12, h + 0.12, 0.14, 3, 0.04),
      steel,
      0,
      0,
      0,
      sheet,
    );
    const rows = de
      ? [
          ["Ticket", "4711"],
          ["Kundin", "Lena Vogt"],
          ["E-Mail", "lena@vogt.eu"],
          ["IBAN", "AT61 1904 3002"],
          ["Problem", "Paket fehlt"],
        ]
      : [
          ["Ticket", "4711"],
          ["Customer", "Lena Vogt"],
          ["Email", "lena@vogt.eu"],
          ["IBAN", "AT61 1904 3002"],
          ["Problem", "Parcel lost"],
        ];
    put(
      new PlaneGeometry(w, h),
      face(
        print(1100, 1190, (c) => {
          c.fillStyle = "#fff";
          c.fillRect(0, 0, 1100, 1190);
          c.fillStyle = INK;
          rows.forEach(([key, value], n) => {
            const y = 70 + n * 222;
            c.fillStyle = "#6a6a6a";
            c.font = `600 48px "IBM Plex Sans", sans-serif`;
            c.fillText(key!, 70, y + 34);
            c.fillStyle = INK;
            fit(c, value!.toUpperCase(), 150, 960, HERO);
            c.fillText(value!.toUpperCase(), 66, y + 172);
          });
        }),
      ),
      0,
      0,
      0.08,
      sheet,
    );
    const bars = [1, 2, 3].map((n) =>
      put(
        new RoundedBoxGeometry(w - 0.4, 0.64, 0.3, 3, 0.05),
        enamel,
        0,
        h / 2 - (70 + n * 222 + 120) * (h / 1190),
        0.2,
        sheet,
      ),
    );
    hall.pool(6, 2).position.x = 1.5;
    return (p) => {
      bars.forEach((bar, n) => {
        const a = 0.12 + n * 0.11;
        const on = fall(clamp((p - a) / 0.12));
        const leave = glide(ramp(p, 0.84 + n * 0.03, 0.95 + n * 0.02));
        bar.position.z = 0.2 + (1 - on) * 9;
        bar.position.x = leave * 11;
        bar.visible = p > a && leave < 1;
      });
    };
  },
};

const mcp: Cover = {
  slug: "mcp-for-every-team",
  tone: "paper",
  size: 12.6,
  title: {
    en: ["One", "socket", "for all"],
    de: ["Ein", "Anschluss", "für alle"],
  },
  seconds: 5,
  still: 0.62,
  logos: ["claude", "openai", "copilot"],
  build(hall, { logo }) {
    const { steel, plate, enamel, rubber, glow, off, put, face, group } = hall;
    put(
      new RoundedBoxGeometry(6.6, 1.9, 2.4, 5, 0.12),
      plate,
      0,
      FLOOR + 0.95,
      0,
    );
    put(
      new PlaneGeometry(2.7, 0.95),
      face(print(800, 280, word("MCP", INK, "#fff", 0.92))),
      0,
      FLOOR + 0.85,
      1.22,
    );
    hall.pool(8, 3.4);
    const plugs = ["claude", "openai", "copilot"].map((id, n) => {
      const x = (n - 1) * 2.1;
      put(
        new CylinderGeometry(0.62, 0.7, 0.22, 40),
        enamel,
        x,
        FLOOR + 1.98,
        0,
      );
      const lamp = put(
        new CylinderGeometry(0.14, 0.14, 0.08, 24),
        off,
        x + (n - 1) * 0.45,
        FLOOR + 1.5,
        1.22,
      );
      lamp.rotation.x = Math.PI / 2;
      const one = group(x, 0, 0);
      put(
        new RoundedBoxGeometry(1.62, 1.75, 1.2, 5, 0.16),
        enamel,
        0,
        0.88,
        0,
        one,
      );
      put(
        new PlaneGeometry(1.36, 1.36),
        face(
          print(360, 360, (c) => {
            c.fillStyle = INK;
            c.fillRect(0, 0, 360, 360);
            drawLogo(c, logo(id), 180, 180, 270);
          }),
        ),
        0,
        0.88,
        0.61,
        one,
      );
      for (const side of [-1, 1])
        put(
          new CylinderGeometry(0.09, 0.09, 0.62, 16),
          steel,
          side * 0.26,
          -0.28,
          0,
          one,
        );
      put(new CylinderGeometry(0.16, 0.24, 0.4, 20), rubber, 0, 1.92, 0, one);
      put(new CylinderGeometry(0.09, 0.09, 9, 16), rubber, 0, 6.4, 0, one);
      return { one, lamp, n };
    });
    return (p) => {
      plugs.forEach(({ one, lamp, n }) => {
        const a = 0.06 + n * 0.14;
        const inside =
          glide(ramp(p, a, a + 0.14)) *
          (1 - glide(ramp(p, 0.84 + n * 0.02, 0.97)));
        one.position.y = FLOOR + 2.09 + (1 - inside) * 1.3;
        lamp.material = (inside > 0.97 ? glow : off) as typeof lamp.material;
      });
    };
  },
};

const leak: Cover = {
  slug: "sensitive-data-leak-triage",
  tone: "paper",
  size: 13.6,
  title: {
    en: ["Where", "did it", "spread?"],
    de: ["Wo", "ist es", "überall?"],
  },
  seconds: 5,
  still: 0.66,
  build(hall, { locale }) {
    const { steel, enamel, glow, off, put, face, group } = hall;
    const names =
      locale === "de"
        ? [
            "Kunden",
            "Angebot",
            "Kopie 2",
            "Notizen",
            "Plan",
            "Export",
            "Bilder",
            "Kunden alt",
            "Budget",
            "Menü",
            "Logo",
            "Protokoll",
          ]
        : [
            "Customers",
            "Offer",
            "Copy 2",
            "Notes",
            "Plan",
            "Export",
            "Photos",
            "Old list",
            "Budget",
            "Menu",
            "Logo",
            "Minutes",
          ];
    const hot = new Set([0, 2, 5, 7]);
    const paper = (name: string, found: boolean) =>
      face(
        print(400, 440, (c) => {
          c.fillStyle = found ? RED : "#fff";
          c.fillRect(0, 0, 400, 440);
          c.fillStyle = found ? "#fff" : INK;
          c.fillRect(34, 40, 90, 16);
          fit(c, name.toUpperCase(), 130, 340, HERO);
          c.fillText(name.toUpperCase(), 32, 200);
          for (let n = 0; n < 4; n += 1)
            c.fillRect(34, 250 + n * 42, n % 2 ? 220 : 330, 14);
        }),
      );
    const cw = 1.55;
    const ch = 1.7;
    const cards = names.map((name, n) => {
      const col = n % 4;
      const row = Math.floor(n / 4);
      const one = group((col - 1.5) * 1.68, FLOOR + 0.95 + (2 - row) * 1.84, 0);
      put(new RoundedBoxGeometry(cw, ch, 0.12, 3, 0.04), steel, 0, 0, 0, one);
      const plain = paper(name, false);
      const front = put(
        new PlaneGeometry(cw - 0.1, ch - 0.1),
        plain,
        0,
        0,
        0.065,
        one,
      );
      return {
        one,
        front,
        plain,
        found: hot.has(n) ? paper(name, true) : null,
        col,
      };
    });
    const bar = group(0, 0, 0.9);
    put(
      new RoundedBoxGeometry(0.34, 6, 0.4, 3, 0.08),
      enamel,
      0,
      FLOOR + 3.02,
      0,
      bar,
    );
    const tube = put(
      new BoxGeometry(0.1, 5.7, 0.05),
      glow,
      0,
      FLOOR + 3.02,
      0.21,
      bar,
    );
    const shine = put(
      new PlaneGeometry(1.6, 5.7),
      lightCone(hall, 0),
      0,
      FLOOR + 3.02,
      -0.4,
      bar,
    );
    const wash = hall.face(
      print(64, 8, (c) => {
        const fade = c.createLinearGradient(0, 0, 64, 0);
        fade.addColorStop(0, "rgb(183 255 0 / 0)");
        fade.addColorStop(0.5, "rgb(183 255 0 / 0.65)");
        fade.addColorStop(1, "rgb(183 255 0 / 0)");
        c.fillStyle = fade;
        c.fillRect(0, 0, 64, 8);
      }),
      true,
    );
    wash.depthWrite = false;
    shine.material = wash;
    return (p) => {
      const go = ramp(p, 0.06, 0.6);
      const back = ramp(p, 0.78, 0.97);
      const x = -4 + (go - back) * 8;
      bar.position.x = x;
      tube.material = (go > 0 ? glow : off) as typeof tube.material;
      cards.forEach(({ one, front, plain, found }) => {
        const seen =
          Boolean(found) &&
          (back > 0 ? x > one.position.x : go > 0 && x > one.position.x);
        front.material = seen && found ? found : plain;
        const near =
          seen && back === 0
            ? clamp((x - one.position.x) / 1.2)
            : seen
              ? clamp((x - one.position.x) / 1.2)
              : 0;
        one.position.z = near * 0.5;
        one.scale.setScalar(1 + near * 0.06);
      });
    };
  },
};

const hr: Cover = {
  slug: "dach-betriebsrat-dsgvo-bi",
  tone: "ink",
  size: { en: 14.4, de: 13 },
  title: { en: ["HR reports.", "No names."], de: ["HR-Bericht", "ohne Namen"] },
  seconds: 5,
  still: 0.6,
  build(hall, { locale }) {
    const { steel, plate, glow, put, face, group } = hall;
    const de = locale === "de";
    const heights = [1.7, 3.1, 2.3, 4.6];
    const names = de
      ? ["Lager", "IT", "Büro", "Verkauf"]
      : ["Stores", "IT", "Office", "Sales"];
    const bars = heights.map((h, n) => {
      const x = -2.7 + n * 1.5;
      const one = group(x, FLOOR, -0.6);
      const post = put(
        new RoundedBoxGeometry(1.25, 1, 1.25, 3, 0.05),
        steel,
        0,
        0.5,
        0,
        one,
      );
      const top = put(new BoxGeometry(1.27, 0.08, 1.27), glow, 0, 1, 0, one);
      const tag = put(
        new PlaneGeometry(1.12, 0.5),
        face(print(400, 180, word(names[n]!, "#fff", INK, 0.86))),
        0,
        0.36,
        0.64,
        one,
      );
      return { h, post, top, tag };
    });
    const lock = group(2.55, FLOOR, 0.95);
    put(
      new RoundedBoxGeometry(2.9, 2.3, 0.95, 6, 0.18),
      plate,
      0,
      1.15,
      0,
      lock,
    );
    put(
      new PlaneGeometry(2.5, 1.05),
      face(print(900, 378, word(de ? "Gehalt" : "Salary", ACCENT, INK, 0.92))),
      0,
      1.2,
      0.49,
      lock,
    );
    const bow = group(0, 2.2, 0, lock);
    put(new TorusGeometry(0.88, 0.2, 24, 48, Math.PI), steel, 0, 0.75, 0, bow);
    for (const side of [-1, 1])
      put(
        new CylinderGeometry(0.2, 0.2, 0.95, 24),
        steel,
        side * 0.88,
        0.32,
        0,
        bow,
      );
    hall.pool(9, 3.6);
    return (p) => {
      bars.forEach(({ h, post, top }, n) => {
        const grow =
          0.3 + 0.7 * there(p, 0.04 + n * 0.05, 0.28 + n * 0.05, 0.84, 0.99);
        const now = Math.max(0.9, h * grow);
        post.scale.y = now;
        post.position.y = now / 2;
        top.position.y = now;
      });
      const shut =
        fall(clamp((p - 0.4) / 0.12)) * (1 - glide(ramp(p, 0.86, 0.97)));
      bow.position.y = 2.2 + (1 - shut) * 0.62;
      const hit = p - 0.465;
      lock.rotation.z =
        hit > 0 && hit < 0.1 ? Math.sin(hit * 260) * 0.03 * (1 - hit * 10) : 0;
    };
  },
};

const supplier: Cover = {
  slug: "dach-supplier-insolvency-nis2",
  tone: "accent",
  size: { en: 14.4, de: 13 },
  title: { en: ["Who falls", "next?"], de: ["Wer kippt", "als Erstes?"] },
  seconds: 5,
  still: 0.56,
  build(hall, { locale }) {
    const { steel, enamel, put, face, group } = hall;
    const de = locale === "de";
    const gap = 1.42;
    const high = 3.5;
    const thick = 0.42;
    const count = 5;
    // The last one is checked, and stands.
    const slabs = Array.from({ length: count }, (_, n) => {
      const one = group(-3.75 + n * gap, FLOOR, 0);
      const last = n === count - 1;
      const w = last ? 2.4 : thick;
      put(
        new RoundedBoxGeometry(w, last ? high + 0.5 : high, 2.5, 4, 0.07),
        last ? enamel : steel,
        last ? w / 2 - thick / 2 : -thick / 2 + thick / 2,
        (last ? high + 0.5 : high) / 2,
        0,
        one,
      );
      if (last)
        put(
          new PlaneGeometry(2.1, 3.5),
          face(
            print(630, 1050, (c) => {
              c.fillStyle = "#fff";
              c.fillRect(0, 0, 630, 1050);
              c.strokeStyle = INK;
              c.lineWidth = 80;
              c.beginPath();
              c.moveTo(130, 420);
              c.lineTo(260, 560);
              c.lineTo(500, 250);
              c.stroke();
              c.fillStyle = INK;
              c.textAlign = "center";
              const text = (de ? "Geprüft" : "Checked").toUpperCase();
              fit(c, text, 260, 540, HERO);
              c.fillText(text, 315, 900);
            }),
          ),
          w / 2 - thick / 2,
          (high + 0.5) / 2,
          1.26,
          one,
        );
      const edge =
        n === 0
          ? put(
              new BoxGeometry(thick + 0.02, high - 0.1, 0.05),
              redGlow(hall),
              0,
              high / 2,
              1.26,
              one,
            )
          : null;
      return { one, edge };
    });
    hall.pool(11, 4);
    // How far a slab leans when it rests on the next one.
    const lean = Math.asin(Math.min(1, (gap - thick) / high)) + 0.09;
    return (p) => {
      slabs.forEach(({ one }, n) => {
        if (n === count - 1) {
          const hit = p - 0.46;
          one.rotation.z =
            hit > 0 && hit < 0.12
              ? -Math.sin(hit * 200) * 0.012 * (1 - hit * 8)
              : 0;
          return;
        }
        const a = 0.08 + n * 0.085;
        const tip = clamp((p - a) / 0.13);
        const up = glide(ramp(p, 0.8 - n * 0.02, 0.98 - n * 0.02));
        one.rotation.z = -lean * (tip * tip) * (1 - up);
      });
    };
  },
};

const lakehouse: Cover = {
  slug: "open-lakehouse-multi-source",
  tone: "accent",
  size: 12,
  title: {
    en: ["Every", "format,", "one rule"],
    de: ["Jedes", "Format,", "1 Regel"],
  },
  seconds: 8,
  still: 0,
  logos: [
    "POSTGRESQL",
    "ICEBERG_REST",
    "delta",
    "duckdb",
    "databricks",
    "S3_COMPATIBLE_STORAGE",
    "AZURE_BLOB_STORAGE",
    "CUSTOM",
  ],
  build(hall, { logo }) {
    const { steel, plate, enamel, glow, put, group } = hall;
    const drum = drumMaker(hall);
    const list: [string, string][] = [
      ["ICEBERG_REST", "Iceberg"],
      ["POSTGRESQL", "PostgreSQL"],
      ["databricks", "Databricks"],
      ["S3_COMPATIBLE_STORAGE", "S3"],
      ["duckdb", "DuckLake"],
      ["AZURE_BLOB_STORAGE", "Azure"],
      ["delta", "Delta"],
    ];
    const table = group(0, FLOOR, -1);
    put(new CylinderGeometry(3.9, 4, 0.5, 96), plate, 0, 0.25, 0, table);
    const rim = put(
      new TorusGeometry(3.96, 0.05, 12, 120),
      glow,
      0,
      0.25,
      0,
      table,
    );
    rim.rotation.x = Math.PI / 2;
    put(new CylinderGeometry(0.6, 0.6, 4.6, 40), steel, 0, 2.6, 0, table);
    put(new CylinderGeometry(1.3, 1.3, 0.3, 48), enamel, 0, 4.9, 0, table);
    const drums = list.map(([id, name], n) => {
      const one = drum({ name, logo: logo(id) }, 0, 0, 0);
      one.scale.setScalar(1.12);
      return { one, a: (n / list.length) * Math.PI * 2 };
    });
    return (p) => {
      drums.forEach(({ one, a }) => {
        const now = a + p * Math.PI * 2;
        one.position.set(
          Math.sin(now) * 2.75,
          FLOOR + 0.5 - FLOOR * 1.12,
          -1 + Math.cos(now) * 2.75,
        );
        // Labels keep looking out from the middle.
        one.rotation.y = now * 0.55 * 0 + Math.sin(now) * 0.5;
      });
    };
  },
};

const formats: Cover = {
  slug: "file-formats",
  tone: "paper",
  size: { en: 14.4, de: 13.6 },
  title: {
    en: ["40 file types.", "One scan."],
    de: ["40 Dateitypen.", "Ein Scan."],
  },
  seconds: 6,
  still: 0.03,
  build(hall) {
    const { steel, enamel, glow, put, face, group } = hall;
    const belt = hall.belt(-26, 26);
    const names = ["PDF", "DOCX", "MP3", "PNG", "ZIP", "XLSX", "MSG", "DWG"];
    const step = 2.2;
    const paper = (name: string, seen: boolean) =>
      face(
        print(480, 640, (c) => {
          c.fillStyle = "#fff";
          c.fillRect(0, 0, 480, 640);
          c.fillStyle = "#cfcfcf";
          for (let n = 0; n < 5; n += 1)
            c.fillRect(44, 60 + n * 52, n % 2 ? 260 : 390, 18);
          c.fillStyle = seen ? ACCENT : INK;
          if (seen) {
            c.fillRect(44, 112, 260, 18);
            c.fillRect(44, 216, 260, 18);
          }
          c.fillRect(0, 380, 480, 260);
          c.fillStyle = seen ? INK : "#fff";
          c.textAlign = "center";
          fit(c, name, 230, 420, HERO);
          c.fillText(name, 240, 592);
        }),
      );
    const cards = names.map((name, n) => {
      const one = group();
      put(
        new RoundedBoxGeometry(1.86, 2.46, 0.13, 3, 0.04),
        steel,
        0,
        0,
        0,
        one,
      );
      const plain = paper(name, false);
      const front = put(new PlaneGeometry(1.76, 2.36), plain, 0, 0, 0.07, one);
      return { one, front, plain, seen: paper(name, true), n };
    });
    const gate = group(0.6, 0, 0);
    for (const z of [-1.2, 1.2])
      put(
        new RoundedBoxGeometry(0.5, 4.2, 0.4, 3, 0.06),
        enamel,
        0,
        FLOOR + 2.1,
        z,
        gate,
      ).visible = z < 0;
    put(
      new RoundedBoxGeometry(1.5, 0.7, 2.6, 4, 0.1),
      enamel,
      0,
      FLOOR + 4.3,
      0,
      gate,
    );
    put(new BoxGeometry(1.1, 0.1, 1.9), glow, 0, FLOOR + 3.92, 0.1, gate);
    put(
      new CylinderGeometry(0.5, 1.15, 3.8, 40, 1, true),
      lightCone(hall, 0.7),
      0,
      FLOOR + 1.95,
      0.1,
      gate,
    );
    return (p) => {
      const long = names.length * step;
      belt.move(p * long);
      cards.forEach(({ one, front, plain, seen, n }) => {
        const x = ((((p * long - n * step) % long) + long) % long) - long / 2;
        one.position.set(x, FLOOR + 1.24, 0);
        front.material = x > 0.6 ? seen : plain;
      });
    };
  },
};

const product: Cover = {
  slug: "data-products",
  tone: "ink",
  title: { en: ["Data with", "a label"], de: ["Daten mit", "Etikett"] },
  seconds: 7,
  still: 0,
  build(hall, { locale }) {
    const { steel, plate, glow, put, face, group } = hall;
    const de = locale === "de";
    const tin = group(0, FLOOR + 0.6 + 1.35 * 1.72, 0);
    tin.scale.setScalar(1.72);
    put(new LatheGeometry(profile(), 120), steel, 0, 0, 0, tin);
    const label = printLabel({
      name: de ? "Bestellungen" : "Orders",
      seal: "",
      room: true,
      sides: de
        ? [
            {
              title: "Vertrag",
              rows: [
                { key: "Eigentümer", value: "Vertrieb" },
                { key: "Version", value: "2.1" },
                { key: "Aktuell", value: "täglich" },
                { key: "Zustand", value: "gut", mark: "ok" },
              ],
            },
            {
              title: "Inhalt",
              rows: [
                { key: "kunde", value: "Hash" },
                { key: "email", value: "maskiert" },
                { key: "summe", value: "offen" },
              ],
            },
            {
              title: "Zugriff",
              rows: [
                { key: "Finanzen", value: "bis Juni" },
                { key: "Support", value: "nur DE" },
                { key: "KI", value: "maskiert" },
              ],
            },
            {
              title: "Wege",
              rows: [
                { key: "Excel", value: "ja" },
                { key: "Power BI", value: "ja" },
                { key: "SQL", value: "ja" },
                { key: "MCP", value: "ja" },
              ],
            },
          ]
        : [
            {
              title: "Contract",
              rows: [
                { key: "Owner", value: "Sales" },
                { key: "Version", value: "2.1" },
                { key: "Fresh", value: "daily" },
                { key: "Health", value: "good", mark: "ok" },
              ],
            },
            {
              title: "Inside",
              rows: [
                { key: "customer", value: "hashed" },
                { key: "email", value: "masked" },
                { key: "total", value: "clear" },
              ],
            },
            {
              title: "Access",
              rows: [
                { key: "Finance", value: "to June" },
                { key: "Support", value: "UK only" },
                { key: "AI", value: "masked" },
              ],
            },
            {
              title: "Ways in",
              rows: [
                { key: "Excel", value: "yes" },
                { key: "Power BI", value: "yes" },
                { key: "SQL", value: "yes" },
                { key: "MCP", value: "yes" },
              ],
            },
          ],
    });
    const wrapPrint = print(label.width, label.height, (c) =>
      c.drawImage(label, 0, 0),
    );
    const wrap = put(
      new CylinderGeometry(1.006, 1.006, 1.88, 120, 1, true),
      face(wrapPrint),
      0,
      -0.02,
      0,
      tin,
    );
    put(new CylinderGeometry(2.5, 2.7, 0.55, 96), plate, 0, FLOOR + 0.28, 0);
    const rim = put(
      new TorusGeometry(2.6, 0.04, 12, 120),
      glow,
      0,
      FLOOR + 0.3,
      0,
    );
    rim.rotation.x = Math.PI / 2;
    const seal = group(2.5, FLOOR + 1.15, 1.5);
    const disc = put(
      new CylinderGeometry(1.02, 1.02, 0.14, 64),
      steel,
      0,
      0,
      0,
      seal,
    );
    disc.rotation.x = Math.PI / 2;
    const sealFace = face(
      print(512, 512, (c) =>
        c.drawImage(printSeal(de ? "Geprüft" : "Checked"), 0, 0),
      ),
      true,
    );
    put(new PlaneGeometry(2, 2), sealFace, 0, 0, 0.08, seal);
    return (p) => {
      wrap.rotation.y = -Math.PI / 4 + 0.1 - glideRound(p) * Math.PI * 2;
      seal.rotation.z = Math.sin(p * Math.PI * 2) * 0.12 - 0.08;
    };
  },
};

/** Four stops on the way round, one for each side of the label. */
function glideRound(p: number) {
  const at = p * 4;
  const n = Math.floor(at);
  return (n + glide(ramp(at - n, 0.45, 1))) / 4;
}

export const COVERS: readonly Cover[] = [
  crm,
  approve,
  group3,
  share,
  ai,
  mcp,
  leak,
  hr,
  supplier,
  lakehouse,
  formats,
  product,
];
