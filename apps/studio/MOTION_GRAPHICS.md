# Motion graphics: how it works

This file explains the tools and the tricks behind our films. It is a reference, **not a playbook**: it says how a thing is done and what it costs, never which picture, order or style a film should have. A new film starts with its own idea. Come here afterwards, to find out how to build it.

- Workflow, voice and exports: the `video-studio` skill
- Commands and the shared kit: [README.md](README.md)
- Filming parts of the app and the website: [src/borrow/README.md](src/borrow/README.md)

## First: is steel the right look?

The realistic machines are one tool among several. They are good at one thing: making something invisible feel like a real object with weight (a message, a lock, a queue).

| You want to show                | What tends to work                              |
| ------------------------------- | ----------------------------------------------- |
| A process with cause and effect | 3D objects that push, fall, fill up or break    |
| The product itself              | Real captures or real components, close up      |
| A comparison or a number        | Big flat type, one chart, nothing else moving   |
| A story with people             | Drawings, or images and clips made for the film |
| Code or a message               | A flat sheet, one lit line at a time            |

If the object doesn't explain anything, leave it out. A beautiful machine that means nothing is decoration.

## What it is made with

| Library                                   | What it does here                                                                                                |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| [Remotion](https://www.remotion.dev/docs) | The film is a React component. It is asked for picture 0, 1, 2 … and each one is photographed in headless Chrome |
| [three.js](https://threejs.org/docs/)     | The 3D scenes, in WebGL. Plain three.js, without React Three Fiber                                               |
| `RoundedBoxGeometry` (three.js examples)  | Boxes with round edges, which is where metal catches the light                                                   |
| Canvas 2D                                 | Every print on a surface: signs, labels, cards, wear                                                             |
| CSS and React                             | Everything flat: type, code, captures, Mr. Fyre                                                                  |
| ffmpeg                                    | Level and package the finished file                                                                              |

There is no Blender, no physics engine, no motion library and no stock 3D model in it. Every machine is made of simple shapes in code, so it can be changed by changing a number.

### The one rule of Remotion

**Every picture is a function of the frame number, and of nothing else.** Pictures are made in several browser tabs at once and out of order. So a scene must be able to answer "what do you look like at frame 2,731?" without having seen frame 2,730.

- No `Date.now()`, no `Math.random()`, no `requestAnimationFrame`, no CSS transitions.
- No state that adds up (`x += speed`). Write the position as a formula of the time: a throw is `v * t - g * t * t`.
- A physics engine would have to start again from zero for every tab. Falling, bouncing and flying are formulas here, and nobody notices.

## How the realistic look works

The hall is in [factory.ts](../marketing/src/components/poster/factory.ts), the light in `studio()` in [tin-scene.ts](../marketing/src/components/poster/tin-scene.ts). In order of how much each one matters:

1. **Reflections, not lamps.** Metal has almost no colour of its own: you see the room in it. There is no light source in the scene at all. We build a small dark room with four tall bright panels and a light ceiling, turn it into a reflection map (`PMREMGenerator`) and give it to the scene as its `environment`. The panels become the bright stripes down the side of a tin. To change the mood of the metal, move the panels. **Round things show many places of the room at once, so they look best.** A flat steel face that points at the camera mirrors a single dark spot: turn it a little, or cover it with a sign.
2. **Contrast in the room.** A bright room makes grey plastic. The walls are nearly black and the panels are up to eight times brighter than white. The dark parts are what makes it steel.
3. **Few materials, and different ones.** `metalness: 1` for all steel, and only the `roughness` changes: 0.24 polished, 0.5 dull, 0.62 worn plate. Beside them black enamel, rubber, and glass. The eye believes a material when it stands next to another one.
4. **Wear.** The worn plate has a roughness map: 260 random scratches in a 256 px canvas. Perfectly clean surfaces look like a computer made them.
5. **Edges.** Nothing real has a sharp edge. A bevel of 0.03 to 0.08 catches a thin line of light. This is the cheapest trick of all.
6. **A long lens.** The camera stands far away (26 units) with a narrow angle, about 10 to 20 degrees. That is a product photo. A wide angle looks like a video game.
7. **The camera never quite stands still.** A slow drift to the side makes the reflections travel over the metal. A still picture of steel is grey; a moving one is steel. Too much of it makes people seasick.
8. **Contact.** There are no computed shadows. A soft dark spot under an object says that it stands on something. It costs nothing, and it never flickers.
9. **Glass is a cheat.** Transparent, very smooth, a little metallic, `depthWrite: false`, and drawn late (`renderOrder`). Real refraction (`transmission`) is much slower and hardly visible at this size. What sells a tube are the steel rings around it.
10. **Prints don't take part in the light.** Signs and labels use `MeshBasicMaterial`, so the text has full contrast and the brand green stays exactly the brand green.

### Weight

Things feel heavy because of how they stop, not because of how they look.

- **Falling:** faster and faster, then one clear bounce and one small one (`fall`).
- **Machines:** slow start, slow end (`glide`).
- **Impact:** the whole picture jumps by 1 to 2 % for a third of a second. Use it for the few blows that matter. If everything shakes, nothing is heavy.
- **Order:** the thing arrives, _then_ the lamp changes, _then_ the word appears. A few frames between them make cause and effect readable.

### Building something new

`scene()` from [steel.tsx](src/borrow/steel.tsx) gives you the empty hall. You put things in and return a function that says how they stand at a frame:

```tsx
import { CylinderGeometry } from "three";
import { fall, FLOOR } from "@site/src/components/poster/factory";
import { scene, Steel } from "../../src/borrow/steel";

// Outside the component: it is built once.
const make = scene((hall) => {
  const drum = hall.put(new CylinderGeometry(0.6, 0.6, 1, 64), hall.steel);
  return (frame) => {
    drum.position.y =
      FLOOR + 0.5 + 6 * (1 - fall(Math.min(1, Math.max(0, (frame - 30) / 16))));
    hall.aim(0, FLOOR - 0.6, 6); // the middle, the lower edge and the height of the picture
  };
});

export const Falling = () => <Steel make={make} />;
```

- `machine()` films a finished machine of the website instead.
- `install()` in [steel-machine.ts](src/borrow/steel-machine.ts) puts a finished machine into a hall you already have, so several can stand in one world.
- `hall.aim` thinks in "what do I want to see", not in camera positions. Its height is how you zoom.
- The canvas is transparent. What lies behind it is ordinary CSS, so the sky can change colour without touching the 3D.
- A big world: put everything into one group and move the group. The camera and the light stay where they are, so everything looks equally good everywhere.
- Build one capsule well and make thirteen of them. Repetition is cheap, and it makes a number visible.

This hall is one look. Another room with other panels, other materials or another lens gives a different one: warm brass, matte paper, white porcelain, a night scene with one lamp. A film can bring its own hall. It doesn't have to be this one.

## Explaining with motion

- **One idea per picture.** If the sentence is about the lock, only the lock moves.
- **Show the failure first.** A capsule that bounces off a closed door explains "retry" better than the word.
- **Let the number happen.** 26 things falling into a tray say more than "26".
- **Something should stay the same.** One object, one line or one place that goes through the film lets people keep their bearings while everything else changes.
- **Move the camera for a reason:** to show the next thing, to come closer, or to show how big it is. Otherwise let it drift.
- **Light and colour can carry information**, such as the time of day or whether something is wrong. Red and green then mean one thing for the whole film.
- **Hold still.** After something important, give it about a second. A film that always moves is as tiring as one that never does.
- **The voice explains why, the picture shows what.** Text on screen is short, and it isn't the sentence being spoken.

## Timing

- **The voice is the clock.** Write the text, record it, measure when each word is spoken, then animate. A cue is "the frame where _thirteen_ is said", never "frame 1501". When a line changes, everything moves along.
- **Be a little early.** About 4 frames before the word, the picture feels exactly on time.
- **Keep all cues in one file** that both the 3D world and the flat layer read. Two clocks will drift apart.
- **Machines have their own speed.** Map film frames to machine seconds with a few pairs (frame, second), so that the blow lands on the word.
- **Music:** if a beat is within 5 frames of a cue, the cue can move onto it. More than that and the picture leaves the voice.
- **Music has to fit the length, not be faded out.** Cut it on a beat, at a place where the piece sounds like itself, so that its real ending is the ending of the film.

## Type and captures over 3D

- Text that must be read is HTML over the canvas, not a texture. It stays sharp at any size.
- A solid block behind the words. Steel has bright and dark stripes, so text without a ground is lost somewhere.
- **Wait until the camera has arrived** before a caption comes in. Otherwise it covers something on the way.
- Darken the world behind a full page, so that there is only one thing to look at.
- **Captures:** take them at twice the size (`device_scale_factor=2`), hide sticky bars and developer badges, then show a close crop. A whole page in a film is wallpaper. Two rows with one mark are an argument.
- Look for secrets in captures: addresses with tokens, e-mail addresses, other people's names.
- Leave a place for Mr. Fyre from the start. He takes about the right fifth of the picture.

## What is shown has to be true

Try the feature first, on a running system, and write down where each number comes from. If a message or a page is drawn instead of captured, use its real text. Be careful with times: two clock times in a log are not a duration.

## Looking at it without waiting

Rendering is the slow part, so look at the cheapest thing that can answer the question.

| Question                                | How                                                                                                                  | About                                       |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Does the machine look right?            | Build only the 3D world with `Bun.build` and draw it in a normal browser page, without Remotion                      | 10 seconds                                  |
| Do words, pages and world fit together? | Bundle this film alone (an entry file with one composition), then stills at a third of the size, **named by cue**    | 1 minute for the bundle, 1 second a still   |
| Does it flow?                           | 720p export, then one sheet with a picture every 2.5 seconds, and ten pictures a second of the places that worry you | 7 minutes for 3 minutes of film             |
| Is it finished?                         | 4K, only after the 720p was approved                                                                                 | 40 minutes for 3 minutes of film, 1 to 2 GB |

Put many stills on one sheet. Mistakes that you miss in a single picture are obvious between its neighbours: a cropped sign, a caption that comes too early, five scenes with the same framing.

## Traps

| What you see                        | Why                                                                                                                         |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Empty 3D in the render              | WebGL is off in headless Chrome. `remotion.config.ts` sets the renderer to `angle`; scripts of your own have to do the same |
| Signs in the wrong font             | A canvas doesn't load fonts. Wait for `document.fonts.load(...)` before you print a texture                                 |
| Text on a sign is soft in 4K        | The texture is too small. Give it about as many pixels as it will have on screen in 4K                                      |
| Glass hides what is inside it       | `depthWrite: false`, and a higher `renderOrder` than its contents                                                           |
| Two surfaces flicker                | They lie in the same place. Move one forward by 0.01                                                                        |
| Something jumps on one frame        | Two rules set the same position, or a value depends on the picture before                                                   |
| The bundle crashes or takes minutes | Big or foreign folders under `videos/` (Python environments, Docker volumes). Keep them somewhere else                      |
| The film breaks as soon as it loads | JSX at the top level of a file. Put it inside a component                                                                   |
| The steel shows a grey veil         | Something half transparent lies over it, or the room has become too bright                                                  |

## Not making the same film twice

What repeats is the technique. What must not repeat is the idea. Before you start, compare the new film with this list. At least the world, the camera and the shape of the story should be different.

| Film                   | World                               | Camera                            | Shape                                |
| ---------------------- | ----------------------------------- | --------------------------------- | ------------------------------------ |
| Why data products fail | A tin on a shelf                    | Close to one object               | The label gets printed, line by line |
| Live SQL with masking  | Technical drawing and X-ray scanner | Over flat plates                  | Look inside                          |
| Data product lifecycle | One big drawing                     | Above it, never cuts away         | A loop                               |
| Semantic layer         | A drawer of cards                   | From the front, deeper and deeper | Three cards become one               |
| Workflows and Spark    | A printed strip of paper            | Follows the paper                 | A log that stops and starts again    |
| Data incidents         | One long pipe in a dark hall        | From left to right                | Five breakdowns, each one bigger     |
| Webhooks               | A tower with a glass tube post      | Only upwards, with one capsule    | One day and one night                |
| Does your data masking leak? | A dark bank vault with steel safes, letter wheels and 900 pins | Push into dials, track along the gate rail, orbit the pin field | Crack one safe, compare five, expose the gap |
| All dbt tests passed | A model railway in warm daylight with wagons, signals and coin towers | Follow the train, pan across five signals, split onto a second track | Green signals hide a currency switch; two queries and two tracks fix it |
| Your AI agent can read the salaries | A chrome arcade claw machine, four server consoles and glass partitions | Swing around the claw, sweep across consoles, drop glass into place | Trap first, test four servers, lock down Postgres in four steps |
| Leaving Microsoft Purview's catalog | A bright airport terminal with a split-flap board, aluminium suitcases and departure gates | Wide terminal to open suitcases, follow the X-ray and belt, sweep three gates | Pack three suitcases, test the round trip, pick a gate |

Add a line when a film is finished. These worlds are taken.

Questions that lead to something new:

- What is the _thing_ in this topic, if you could hold it in your hand?
- What is its opposite, and can both be seen in one picture?
- What would the film look like without 3D? Without a machine? Without a moving camera?
- How big are we: on a desk, in a building, inside a wire?
- What is the first picture, and could it belong to any other film?
