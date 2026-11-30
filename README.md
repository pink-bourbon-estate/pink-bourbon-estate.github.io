# Pink Bourbon Estate

**Website: https://pink-bourbon-estate.github.io/**

Tools, ideas and the code behind them: free, open, readable, with no paywall and no tracking.
This repository is the home page, the articles, the about page and the privacy and licence page.

- Plain hand-written HTML and one CSS file. No framework and no build step (one tiny script switches light and dark mode), nothing loaded from other sites.
- Every push to `main` publishes the files as they are (see `.github/workflows/pages.yml`).
- Code is MIT licensed; the writing is CC BY-NC-SA 4.0. Credit is appreciated, please do not resell.

## What is here

- Home, projects, articles, about, privacy and licence: hand-written HTML (written with a small helper script).
- `sourdough-and-baking-timesheet/`: the bake planner, plain JavaScript with comments.
- `brewing-and-fermentation-timesheet/`: the brewing and fermented-food planner, plain JavaScript with comments, with its recipe data in `build_data.py`.
- `coffee-notebook/`: the coffee tool (dial-in, recipes, flavour wheel, grind log, bags, stats, problems, beans), plain JavaScript with comments.
- `charts.js`: small shared chart and history code used by the tools, no outside libraries.
- `sewing-and-knitting-pattern-maker/`: the sewing and knitting pattern tool. Its engine is built from the Toolkits repository on every deploy.

All tools are works in progress: expect bugs, and not every one is actively maintained.
- `tracker.js`: the shared framework behind the newer tools (logs, routines, dates, tick lists, notes, and Markdown/CSV/backup export).
- `3d-and-blender-tools/`: a small tool built on `tracker.js`; the logic is in its `app.js`.
- `bullet-journal/`: a small tool built on `tracker.js`; the logic is in its `app.js`.
- `meditation/`: a small tool built on `tracker.js`; the logic is in its `app.js`.
- `health-metrics/`: a small tool built on `tracker.js`; the logic is in its `app.js`.
- `medicine-and-appointments/`: a small tool built on `tracker.js`; the logic is in its `app.js`.
- `home-routines/`: a small tool built on `tracker.js`; the logic is in its `app.js`.
- `car-and-travel/`: a small tool built on `tracker.js`; the logic is in its `app.js`.
- `gym-and-strength/`: a small tool built on `tracker.js`; the logic is in its `app.js`.
- `video-editing-toolkit/`: a landing page and a browser demo (`demo/`) of the Video Editing Toolkit app; the demo is plain JavaScript in `vet.js` and uses no libraries. The app itself is in the Toolkits repository.
- `sightline/`: three small piano pages (PDF-to-MIDI demo, player, score lab) with a shared engine in `pc.js`; public-domain MIDI in `scores/`, Salamander Grand Piano recordings (CC BY 3.0, Alexander Holm) in `samples/`.
- `mobility-and-physio/`, `skincare-and-care/`, `nutrition-and-macros/`: more small tools built on `tracker.js`.
- `bjj-position-map/`: draws my Obsidian jiu-jitsu flow canvases as they are, with pan, zoom, search and a top/bottom filter. `canvases.js` (static view) and `graph.js` (dynamic position map) are generated from the canvas files by `build_canvases.py` and `build_graph.py`.
- `pregnancy-and-baby/`: a pregnancy and newborn tracker built on `tracker.js`, following NHS guidance, with a unit switcher (metric, imperial, US). `data.js` holds the schedules and advice, `labour.js` the contraction maths (practice or labour, and an estimated birth window; plain functions), `units.js` the conversions, and the `tabs-*.js` files draw the pages that need their own code.
- `language-lab/`, `chess-lab/`: demos of bigger ideas (see the plan on each page).
- `shell.js` and `info.js`: the four standard tabs every project has (Sources, My Data, Example Data, FAQ). `shell.js` builds them; `info.js` holds each project's sources and FAQ words. To add a project, add an entry to `info.js` and load both files on its page.
- `travel-map/`: trips and steps, countries visited, and a roads-travelled layer. `roads.js` holds the road maths (readable, no drawing), `app.js` the page. Road data is not in the repo: `.github/scripts/build_roads.py` rebuilds it into small tiles each month during the site build (OS Open Roads for roads, an OpenStreetMap extract for paths), and `roadtiles.js` reads them. You can also load your own roads file, or, after a confirm box, ask OpenStreetMap directly. The map looks like a normal map: sea, land, lakes, rivers, roads and place names are drawn in the browser as SVG from Natural Earth files in `travel-map/basemap/` (made by `.github/scripts/build_basemap.py`; public domain, committed, rerun only if you want newer data).
- `sounds.js` and `databar.js`: shared sounds (bells, bowls, timers) and the sample/download data bar.
- `.github/scripts/reading.py`: builds the home page's "Now reading" list from independent magazines' public feeds once a day.
- `endurance-training/`: running, cycling and swimming plans and calculators, built on `tracker.js`.
- `books-and-film/`: a small tool built on `tracker.js`; the logic is in its `app.js`.
