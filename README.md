# LOA Editor

A local tool for browsing Life of Adventure (LOA) content and making your own: stories, events, decisions, artifacts and the rest. When it is ready, it packages your work as a Bannerlord mod you can share.

It runs on your own computer, installs nothing, and nothing leaves your machine.

## Download (Windows and Mac)

Get the zip for your computer from the [Releases](../../releases) page:

- `win-x64` for Windows;
- `mac-arm64` for Apple silicon Macs;
- `mac-x64` for Intel Macs.

Unzip it and double-click **LOAEditor** (`LOAEditor.exe` on Windows). A small window opens and the editor opens in your browser. Keep the window open while you work and close it to stop. Your settings, packs and packaged mods are saved in the unzipped folder.

The app is not signed, so the first time you run it:

- **Windows** may warn you. Click *More info*, then *Run anyway*.
- **macOS** may refuse to open it. Open *System Settings → Privacy & Security* and click *Open Anyway*.

## Run from source

With [Node.js](https://nodejs.org) 18 or later, double-click **`start.cmd`** on Windows, or run this from this folder:

```powershell
node server.js --open
```

It opens http://localhost:4317. Close the window (or press Ctrl+C) to stop it.

## Make a release

1. Raise `version` in `package.json`.
2. Commit, then tag and push that version:

   ```powershell
   git tag v1.0.1; git push origin main v1.0.1
   ```

The *Release* workflow builds the Windows and Mac apps (`scripts/build.js`), checks they start (`scripts/smoke.js`), and publishes them as a GitHub release.

To build for your own computer only, run `node scripts/build.js`. The zip goes to `dist/`.

## Point it at your folders

Click **⚙** in the top bar, or edit `config.json`:

| Setting    | What it is | Default |
|------------|------------|---------|
| `loaPath`  | The LOA folder: the repo, or the installed `Modules/LOA`. Its content is shown **read-only**. | `../LOA` |
| `packsDir` | Where your own packs live. Use `<Bannerlord>/Modules` to edit packs straight in the game. | `./packs` |
| `gameDir`  | The Bannerlord folder. It lets the editor show town, clan and culture names. Leave it empty to find it from `loaPath`. | *(found)* |
| `port`     | The local port. | `4317` |

The editor also finds the schemas and the modding guide in the LOA folder, and falls back to the copies in `schemas/` and `docs/`.

## What you can do

- **Browse.** The left bar lists every kind of content: stories, events, decisions, artifacts, camp, world and more. Use *All*, *LOA* or *My pack* to filter it. Search finds anything by name, id or text. Each entry shows its fields in plain words, what it uses and what uses it, and its XML.
- **Make a pack.** A pack is a small Bannerlord module that holds your content: `SubModule.xml`, `ModuleData/LOA/pack.xml` and your files. Pick or create one in the pack menu at the top. New content goes into the chosen pack.
- **Edit.** Forms follow LOA's schemas, so you only get fields and values that are allowed. Ids, text ids (`{=…}`) and file placement are handled for you. **Save** writes the files and keeps a copy of the old version in `.history/`.
- **Copy from LOA.** Any LOA entry can be copied into your pack as a starting point.
- **Check.** **✓ Check** lists the problems in your pack: schema errors, broken references and the modding guide's rules, such as a story with no ending or a stage with no time limit.

## Write a story

**📜 New story** walks you through the start of a story:

1. Name it and say what it is about.
2. Choose how it starts, for example a decision the player takes.
3. Write the first stage.

The **Story builder** then shows the whole story as a map of stages:

- Click a stage to edit its objective, for example *go to a town*, *talk to someone*, *beat a party* or *wait*.
- Write its scene and the options the player picks from.
- Use *leads to* on an option to pick the stage it goes to.
- Add an ending for success, failure or running out of time.

A checklist beside the map says what is still missing before the story can be played. To try a story in game, use the console command `loa.start_chain <story id>`.

## Package it as a mod

**📦 Package** (top bar), or **📦 Package as a mod** on any entry or pack, makes a `.zip` that anyone with LOA can install:

- **Whole pack:** keep the folder name the same as the pack, and everything in it goes into the mod.
- **Just some of it:** give a new folder name, then tick what goes in. It can be one story, a few events and dilemmas, some artifacts, or any mix. Everything they need comes along by itself and is marked *needed by …*. For a story, that includes its scenes, its decision and its art. The editor makes a new pack with only those entries and moves them to the new pack id, so it cannot clash with yours. Edit that new pack and package it again to ship an update.

The editor checks the content first and lists any problems. Click **Package** again to package it anyway. Each mod gets:

- a `README.txt` with install steps;
- the name and version written into `SubModule.xml`;
- LOA set as a dependency, so it loads after LOA.

Zips go to `exports/<Folder>_<version>.zip`. Raise the version each time you share an update.

When it is done:

- **📂 Show the zip** opens the folder so you can send the file.
- **🎮 Install into my game** copies the mod into `<Bannerlord>/Modules` so you can try it. It replaces an older copy of the same mod, but never a different mod with that folder name.

Players install it by unzipping into `Bannerlord/Modules`, then ticking the mod **below LOA** in the launcher.

## Folders

```
LOAEditor/
  start.cmd      double-click to run (from source)
  server.js      the local server (no dependencies)
  scripts/       build and smoke-test the Windows and Mac apps
  config.json    your settings
  public/        the editor itself
  packs/         your packs (unless packsDir points elsewhere)
  exports/       packaged mod zips
  .history/      the previous version of every file you saved
  schemas/, docs/  fallback copies of LOA's schemas and modding guide
```
