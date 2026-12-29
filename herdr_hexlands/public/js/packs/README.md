# Adding to the map

The map is made of packs, each a file with plain data:

| Pack | Decides | Chosen by |
|---|---|---|
| `biomes/` | tiles, colors, light, and what the generator puts on the land | ⚙ → biome |
| `villages/` | buildings, fence, furniture, and which villagers live there | ⚙ → village |
| `villagers/` | the characters and their animations | the village |

To add one:

1. Put its files under `../../models/<pack name>/`, and the author and license in
   `../../models/CREDITS.md`.
2. Copy the closest pack, change it, and add it to `index.mjs`. It appears in the
   settings panel by itself.
3. Run `node --test`. It names missing files, animations, bones
   and builders, and features too tall for their declared height.
4. Look at it on the map.

Models are `.glb` or `.gltf`, without Draco, meshopt or KTX2 compression.

## Pieces

Everywhere a pack names something to draw, it gives one of:

- `{ file, scale?, turn?, atlas? }`: a model. `turn` is in radians around the vertical;
  models look along +Z.
- `{ build, atlas, ... }`: a piece made in code by that function of `../builders.mjs`,
  which gets the whole entry.

Files that share a texture should name the same `atlas`: they are then drawn together,
and `paint[atlas]` recolors them. `paint` only suits textures laid out like KayKit's, 8×4
swatches (see `kaykit.mjs`). Leave `atlas` out and a model keeps its own materials. A
`build` piece takes its colors from its `atlas`, so a file of the pack must load it.

## Biomes

- `tiles`: the hexagons, by the names in `HEX_TILES`. Others must have the same size
  (2 wide, pointy top, ground at y = 0) and the same sides in water as KayKit's.
- `rivers`: at most this many.
- `features`: what stands on the land, in order; each hex takes the first that fits.
  `field` is the pattern it follows (`relief` or `growth`), `above` how high that has to
  be, from 0 (everywhere) to 1.25 (nowhere), and `height` how tall its pieces are, which
  keeps them from hiding a camp. Pieces must fit in one hex.
- `climate`: optional. Villagers with an outfit for it wear it.
- `sky`, `ambient`, `sun`: the light. Keep the ground away from the red, green and blue
  of the states; the tests check it.

## Villages

- `pieces`: `building` is a list, and each workspace gets one; the others are one piece
  each. `{color}` in a file name becomes blue, green, red or yellow. A model too big for
  its place is shrunk to fit.
- `fence`: `{ build, atlas }`, or `{ side, gate, length, offset }` with two models that
  run along Z.
- `villagers`: the name of a villagers pack.

## Villagers

`characters` is a list, and each session gets one. A character is a rigged model:

- `file`, `scale`, `turn`: about 1.4 units tall fits the camp and the icons.
- `drop`: names of nodes to leave out. `attach`: pieces to add, each with its `bone`.
- `paint`, `outfits`: swatches to recolor, always or in a `climate`.

or a sprite sheet, a grid of frames that look to the right:

- `sprite`, `columns`, `rows`, `height` (in units), `pixelated`.
- `animations`: `{ Walk: { row, column?, frames, fps? }, ... }`, rows from the top.

`clips` says which animation goes with what: `walk`, and for each state `loop` and,
optionally, `enter` and `exit`. Only `walk` and `unknown` are needed; a state left out
looks like `unknown`. A character may have `clips` of its own.
