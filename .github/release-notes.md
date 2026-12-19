LOA Editor is a tool for Life of Adventure (LOA) content that runs on your own computer. Use it to browse what LOA has, write your own stories, events, decisions and artifacts, and package them as a Bannerlord mod to share. You don't need to install anything else.

## New in 1.0.7

For Life of Adventure 1.3.0.

- Artifacts made to order: the `artifact_craft` effect, shown as a readable line with its base and per-bonus prices.
- Band variety: `<OpensBands>` on camp purposes, regional bandit gangs, and the `lord_contracts_at_least`, `clan_relation_at_least` and `unlock_culture_bands` scripts, each with a readable summary.
- LOA's new decision `section` attribute, which gives a decision a heading of its own on the Decisions tab.
- Schemas and modding guide brought up to date with LOA 1.3.0.

## Download

| Your computer | File |
|---|---|
| Windows | `LOAEditor-…-win-x64.zip` |
| Mac with Apple silicon (M1 or later) | `LOAEditor-…-mac-arm64.zip` |
| Mac with an Intel chip | `LOAEditor-…-mac-x64.zip` |

## Start it

1. Unzip it anywhere you like, for example in Documents. Keep the folder together: your settings, packs and packaged mods are saved in it.
2. **Windows:** double-click `LOAEditor.exe`.
   **Mac:** double-click `LOAEditor`.
   A small window opens and the editor opens in your browser at http://localhost:4317.
3. Keep that window open while you work. Close it to stop the editor.

The first time you run it, the system may warn you, because the app is not signed:

- **Windows:** click **More info**, then **Run anyway**.
- **Mac:** open **System Settings → Privacy & Security** and click **Open Anyway** next to LOAEditor. Or run this in Terminal:
  `xattr -dr com.apple.quarantine <the unzipped folder>`

If LOA is installed in the usual Steam folder, the editor finds it on its own. If not, click **⚙** in the editor and pick your LOA folder. The README in the zip explains the rest.
