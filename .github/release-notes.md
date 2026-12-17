LOA Editor is a tool for Life of Adventure (LOA) content that runs on your own computer. Use it to browse what LOA has, write your own stories, events, decisions and artifacts, and package them as a Bannerlord mod to share. You don't need to install anything else.

## New in 1.0.6

For Life of Adventure 1.2.0.

- The new contract types: trade profit runs, scouting an army, meeting a contact in disguise and jobs inside a town house, each with a summary of how it's won.
- Quiet hideout contracts, castle deliveries, price-survey tours and the `men_at_most` condition for small-company jobs.
- Summaries of how ten older contract types are won, from scholar tours to tournaments.
- New checks that match what LOA rejects: a house job needs its scene, a tour contract needs its stops, trade and scouting tiers need an amount, and `quiet` and castle targets go only where LOA allows them.
- Fixed false warnings on task contracts and their dilemmas when the two share an id, on castle and village tasks, and on `end_contract` in a contract dilemma's follow-up events.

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
