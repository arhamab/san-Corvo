# San Corvo: Last Light

An original open-world action game that runs in the browser. You play Arham Ali Abbasi, home after three years, in a coastal city of our own invention.

## Play it locally

The game uses JavaScript modules, so open it through a small web server rather than by double-clicking the file:

```
npx serve .
```

## Put it live

There is no build step. Import this repository at vercel.com/new, leave the framework as "Other", and deploy. Every push to `main` then updates the live site.

## Where things are

| Path | What it holds |
|---|---|
| `index.html` | Page, menus and on-screen display |
| `js/world.js`, `js/sky.js`, `js/render.js` | City, light and drawing |
| `js/models.js`, `js/vehicles.js` | Cars and driving |
| `js/people.js`, `js/actors.js`, `js/guns.js` | Player, crowd, police and weapons |
| `js/missions.js`, `js/fun.js` | Story, races and street events |
| `cast/` | Character models, compressed |
| `voice/` | Spoken lines |

## Credits

- three.js (MIT), loaded from jsDelivr
- Characters built from MakeHuman assets (CC0) with Ara 3D Gen
- Motion capture from mocap.cs.cmu.edu, created with funding from NSF EIA-0196217
- Voices generated with Kokoro (Apache 2.0)
