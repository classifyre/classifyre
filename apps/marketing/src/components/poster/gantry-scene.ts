import { BoxGeometry, CylinderGeometry, PlaneGeometry } from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

import {
  fall,
  FLOOR,
  HERO,
  print,
  ramp,
} from "@site/src/components/poster/factory";
import {
  createMachine,
  type MachineOptions,
} from "@site/src/components/poster/machine";
import {
  drawLogo,
  drumMaker,
  flagMaker,
  lightCone,
} from "@site/src/components/poster/props";
import { ACCENT, fit, INK } from "@site/src/components/poster/tin-scene";

/**
 * Five systems under a gantry. The board in the middle names the tool that is
 * at work; the lamp over a system is on where that tool reaches it, and the
 * flag says what one gets there.
 */

export interface GantryTool {
  name: string;
  logos: readonly HTMLImageElement[];
  /** It has Classifyre in it. */
  ours: boolean;
  /** Per system: what one gets. `null`: the lamp stays off. */
  reach: readonly ({ say: string; full: boolean } | null)[];
}

export interface GantryLabels {
  systems: readonly { name: string; logo: HTMLImageElement }[];
  tools: readonly GantryTool[];
}

const STEP = 2.62;
const RAIL = FLOOR + 5.42;

export function createGantry(
  canvas: HTMLCanvasElement,
  labels: GantryLabels,
  options: MachineOptions,
) {
  return createMachine(canvas, options, (hall) => {
    const { steel, plate, rubber, enamel, glow, off, put, face, group } = hall;
    const drum = drumMaker(hall);
    const flag = flagMaker(hall);
    const count = labels.systems.length;
    const edge = ((count - 1) / 2) * STEP;

    put(new BoxGeometry(60, 0.5, 4), rubber, 0, FLOOR - 0.25, 0.2);
    put(new BoxGeometry(60, 0.045, 0.05), glow, 0, FLOOR - 0.1, 2.22);
    put(new BoxGeometry(60, 0.28, 0.5), plate, 0, RAIL, -0.2);
    put(new BoxGeometry(60, 0.045, 0.05), glow, 0, RAIL - 0.17, 0.06);

    /* The board: it turns over to name another tool. */
    const wide = 5.6;
    const high = 0.98;
    const names = labels.tools.map((tool) =>
      face(
        print(1680, 294, (c) => {
          c.fillStyle = tool.ours ? ACCENT : "#fff";
          c.fillRect(0, 0, 1680, 294);
          c.fillStyle = INK;
          const mark = 190;
          const text = tool.name.toUpperCase();
          const left = tool.logos.length * (mark + 40);
          fit(c, text, 236, 1560 - left, HERO);
          const long = left + c.measureText(text).width;
          let x = (1680 - long) / 2;
          for (const logo of tool.logos) {
            drawLogo(c, logo, x + mark / 2, 147, mark);
            x += mark + 40;
          }
          c.textBaseline = "middle";
          c.fillText(text, x, 160);
        }),
      ),
    );
    const board = group(0, RAIL + 0.08, 0.5);
    put(
      new RoundedBoxGeometry(wide + 0.14, high + 0.14, 0.16, 3, 0.04),
      steel,
      0,
      0,
      0,
      board,
    );
    const shown = put(
      new PlaneGeometry(wide, high),
      names[0] ?? off,
      0,
      0,
      0.09,
      board,
    );
    const hidden = put(
      new PlaneGeometry(wide, high),
      names[0] ?? off,
      0,
      0,
      -0.09,
      board,
    );
    hidden.rotation.x = Math.PI;

    const bright = lightCone(hall, 0.62);
    const faint = lightCone(hall, 0.24);
    const cone = new CylinderGeometry(0.36, 1.18, 3.5, 40, 1, true);
    const stands = labels.systems.map((system, n) => {
      const x = (n - (count - 1) / 2) * STEP;
      const one = drum(system, x);
      hall.pool(3.2, 2.9, one);
      put(new CylinderGeometry(0.07, 0.07, 0.5, 12), steel, x, RAIL - 0.4, 0);
      put(
        new CylinderGeometry(0.26, 0.46, 0.42, 32),
        enamel,
        x,
        RAIL - 0.78,
        0,
      );
      const bulb = put(
        new CylinderGeometry(0.4, 0.4, 0.06, 32),
        off,
        x,
        RAIL - 1,
        0,
      );
      const light = put(cone, bright, x, RAIL - 2.75, -0.55);
      const flags = labels.tools.map((tool) => {
        const reach = tool.reach[n];
        return reach ? flag(reach.say, reach.full, one) : null;
      });
      return { one, bulb, light, flags };
    });

    return {
      long: 2.4,
      paint(t, state, before) {
        const turn = before < 0 ? 1 : ramp(t, 0, 0.55);
        shown.material = (names[before < 0 ? state : before] ??
          off) as typeof shown.material;
        hidden.material = (names[state] ?? off) as typeof hidden.material;
        if (before < 0) hidden.material = shown.material;
        board.rotation.x = turn * Math.PI;
        stands.forEach(({ one, bulb, light, flags }, n) => {
          const at = 0.45 + n * 0.17;
          const now = labels.tools[state]?.reach[n] ?? null;
          const was = labels.tools[before]?.reach[n] ?? null;
          const lit = t > at ? now : t < 0.2 ? was : null;
          // A lamp flickers once before it burns.
          const on = lit && !(t > at + 0.05 && t < at + 0.1);
          bulb.material = (on ? glow : off) as typeof bulb.material;
          light.visible = Boolean(on);
          light.material = lit?.full ? bright : faint;
          flags.forEach((each, tool) => {
            if (!each) return;
            const up =
              tool === state
                ? fall(Math.max(0, Math.min(1, (t - at) / 0.55)))
                : tool === before
                  ? 1 - ramp(t, 0, 0.25)
                  : 0;
            each.visible = up > 0.01;
            each.position.y = 0.9 + up * 0.98;
            each.position.z = 0.32;
          });
          const hop = Math.max(0, Math.min(1, (t - at) / 0.4));
          one.position.y = now ? Math.sin(hop * Math.PI) * 0.09 : 0;
        });
        const tall = Math.max(6.35, 9.4 / hall.camera.aspect);
        // On a phone the camera walks along the row.
        const room = Math.max(0, edge + 1.25 - (tall * hall.camera.aspect) / 2);
        hall.aim(-room + ramp(t, 0.5, 2.1) * room * 2, FLOOR - 0.42, tall);
      },
    };
  });
}
