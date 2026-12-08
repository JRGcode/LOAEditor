# Schemas

One XSD per content file type. A content file is checked against the schema named after its root element: a file whose root is `<Events>` is validated against `Events.xsd`.

- A content file with no matching schema fails the XML check, so add the schema before the first file of a new type.
- A new element or attribute needs a schema change first.
- Pieces shared by several schemas live in `shared/` and are pulled in with `xs:include`. `shared/Scripting.xsd` holds the `<Condition>`, `<All>`, `<Any>`, `<Not>` and `<Effect>` elements that events, decisions and contracts reuse.
- Schemas use no target namespace. Ids carry their namespace in the value instead, e.g. `id="loa:varek"`.

Current schemas:

| Schema | Root | For |
| --- | --- | --- |
| `LoaPack.xsd` | `<LoaPack>` | A pack's `pack.xml` manifest: its id, API version and any settings it switches off (`disableSettings="calradia"`) |
| `Scripts.xsd` | `<Scripts>` | Named scripted conditions and effects that other content reuses |
| `Bands.xsd` | `<Bands>` | Band templates: the troop bands the camp recruits and rewards hand out |
| `Camp.xsd` | `<Camp>` | Camp upgrades and their tiers, and the company purposes |
| `Spawns.xsd` | `<Spawns>` | Spawn templates: the parties contracts, events and chains put on the map, their troops, size and behaviour |
| `Contracts.xsd` | `<Contracts>` | Contracts town notables post on the board: their type, spawn, time and pay by tier |
| `Rewards.xsd` | `<Rewards>` | Reward tables: the weighted rewards a pick of three draws from when a contract pays out |
| `Artifacts.xsd` | `<Artifacts>` | Artifact types (a slot and the bonuses a generated artifact rolls), artifacts by rarity or as named uniques, and the culture word lists generated names use |
| `EasyArtifacts.xsd` | `<EasyArtifacts>` | The short way to add unique artifacts: a name, a slot word, plain text and bonuses written as `+8` or `+4%`. Ids and text ids are made for you |
| `Events.xsd` | `<Events>` | Events: pop-ups with a title, text, art, the characters involved and options with skill checks, and the categories that share cooldowns |
| `Decisions.xsd` | `<Decisions>` | Decisions: actions on the camp screen’s Decisions tab, with requirements, cost and effects |
| `Chains.xsd` | `<Chains>` | Chains: multi-stage stories with saved scopes, objectives, branches and endings |
| `Secrets.xsd` | `<Secrets>` | Secrets lords and notables keep (C21): their weight, the traits that move it, who can have one, the favour holding it over them gives, and what exposing it does |
| `Adventurers.xsd` | `<Adventurers>` | NPC adventurers (C25): the goals companies follow (`contracts` or `wander`, by weight) and named adventurers with their bands |
| `Traits.xsd` | `<Traits>` | Trait bonuses (C23): the modifiers each level (-2, -1, 1, 2) of a personality trait gives the player, shown under the game's name for the level |
| `Dialogues.xsd` | `<Dialogues>` | Dialogues (C22): conversation trees played in Bannerlord's own conversation with a lord or notable. Options use the event option format plus `next`, `failNext` and `favour` |
| `Starts.xsd` | `<Starts>` | Starts on LOA's start screen: featured characters, random adventurers and custom starts with points to spend. A custom start can offer `<Power>` levels (`id`, `points`, `name`; the first is the default) and set `<StatRates>` (`focus`, `attribute`, `skillStep`, `skillStepCost`: what Character Creator charges for stats) |

Check all content with:

```powershell
dotnet run --project tools/LOA.XmlCheck -- src/LOA.Content
```

Content packs use the same schemas, so a schema change is a change to the modding API. The [modding guide](../docs/modding-guide.md) shows how to write each kind of content.
