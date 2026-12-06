# LOA modding guide

How to add your own artifacts, dilemmas, camp buildings and narrative chains to Life of Adventure. Everything here is XML: no C# and no build step. LOA's own content is written the same way, so every file under `src/LOA.Content/ModuleData/LOA` is a working example.

Contents:

1. [Make a content pack](#1-make-a-content-pack)
2. [Rules every file follows](#2-rules-every-file-follows)
3. [Artifacts](#3-artifacts)
4. [Dilemmas (events)](#4-dilemmas-events)
5. [Camp buildings](#5-camp-buildings)
6. [Narrative chains: Varek the Exile, step by step](#6-narrative-chains-varek-the-exile-step-by-step)
7. [Using LOA in a total conversion](#7-using-loa-in-a-total-conversion)
8. [Testing your content](#8-testing-your-content)
9. [Reference: stats, conditions and effects](#9-reference-stats-conditions-and-effects)

## 1. Make a content pack

A content pack is an ordinary Bannerlord module with no DLL. LOA reads every module that has a `ModuleData/LOA/pack.xml`.

```text
Modules/
  MyPack/
    SubModule.xml
    ModuleData/
      LOA/
        pack.xml
        artifacts/my_artifacts.xml
        events/my_events.xml
        camp/my_camp.xml
        chains/my_chain.xml
    GUI/Art/                    your pictures, if any
```

`SubModule.xml` says the pack needs LOA and loads after it:

```xml
<?xml version="1.0" encoding="utf-8"?>
<Module>
  <Id value="MyPack" />
  <Name value="My LOA Pack" />
  <Version value="v1.0.0" />
  <DefaultModule value="false" />
  <ModuleCategory value="Singleplayer" />
  <ModuleType value="Community" />
  <DependedModules>
    <DependedModule Id="LOA" />
  </DependedModules>
  <DependedModuleMetadatas>
    <DependedModuleMetadata id="LOA" order="LoadBeforeThis" />
  </DependedModuleMetadatas>
  <SubModules />
</Module>
```

`pack.xml` names your pack. The id is the namespace every id you add starts with:

```xml
<?xml version="1.0" encoding="utf-8"?>
<LoaPack id="mypack" apiVersion="1" />
```

Folders and file names inside `ModuleData/LOA` are up to you. LOA reads every `.xml` file there and decides what each one is from its root element (`<EasyArtifacts>`, `<Events>`, `<Camp>`, `<Chains>` and so on). Packs load in launcher order, so a pack that loads later can replace content from an earlier one.

`tests/LOA.TestPack` in this repo is a small working pack you can copy.

## 2. Rules every file follows

- **Ids.** Every id is `namespace:name` in lower case with underscores: `mypack:silver_horn`. Your pack can only add ids in its own namespace. Once your pack is released, never change an id: saves store them.
- **Text.** Player-facing text has a text id so it can be translated: `title="{=mypack_horn_title}The Silver Horn"`. The part between `{=` and `}` must be unique across all mods. Start it with your pack id. The easy artifact format adds text ids for you.
- **Game references.** Refer to game objects by their string id: `town:town_S5` (Tyal), `culture:sturgia`, `clan:mountain_bandits`, a skill such as `Charm`. Never by display name.
- **Setting.** Content that depends on Calradia's map, towns, cultures or troops carries `setting="calradia"`, so total conversions with their own world can switch it off (see [section 7](#7-using-loa-in-a-total-conversion)).
- **Troops from a DLC or another mod.** A `<Band>` whose troop is missing from the game is skipped with an error in LOA's log. Add `optional="true"` when the troop only exists with a DLC or another mod, and the band is skipped quietly in a game without it. LOA's own Nord bands (`bands/nord.xml`) and the other War Sails troops' bands (`bands/war_sails.xml`) do this, because those troops come with the War Sails DLC.
- **Every game troop has a band.** Besides each culture's recruitable bands, LOA ships a locked band (`recruitable="false"`) for every other soldier in the game: recruits, noble lines, militia, caravan crews, mercenaries (`bands/mercenaries.xml`), bandits (`bands/bandits.xml`), minor factions (`bands/minor_factions.xml`) and War Sails troops. They're ids you can unlock with `unlock_band` or give as rewards, so your pack doesn't need to define them again.
- **Replacing someone else's content.** Give the same id in a pack that loads later. Most types are replaced whole. Add `mode="remove"` and only the id to take something out. Reward tables and artifact name lists also take `mode="merge"`, which adds entries instead.
- **Mistakes don't crash the game.** A bad entry is skipped and written to LOA's log (`C:\ProgramData\Mount and Blade II Bannerlord\logs\LOA.log`) with the file and line. The rest of the file still loads.
- **Schemas.** `schemas/` has an XSD for every root element. Point your editor at it (Visual Studio Code with the XML extension, for example) for autocomplete and checks as you type.

## 3. Artifacts

Artifacts are items the adventurer or the camp equips for bonuses. There are nine slots:

| Slot | Kept by | LOA's type for it |
| --- | --- | --- |
| `helmet` | the adventurer | `loa:helm` |
| `armour` | the adventurer | `loa:armour` |
| `weapon` | the adventurer | `loa:blade` |
| `regalia` | the adventurer | `loa:circlet` |
| `trinket` | the adventurer | `loa:charm` |
| `banner` | the camp | `loa:standard` |
| `war_table` | the camp | `loa:war_table` |
| `reliquary` | the camp | `loa:reliquary` |
| `trophy_rack` | the camp | `loa:trophy_rack` |

Rarities are `common`, `masterwork`, `famed` and `illustrious`. Famed and illustrious artifacts also give the player a little Prestige every day while owned.

There are two ways to write an artifact. Use the easy format for named, one-of-a-kind artifacts. Use the full format when you need a new artifact type, generated artifacts with random bonuses, or new words for generated names.

### 3.1 The easy format

One element per artifact. You write a name, a slot and the bonuses. LOA makes the id and the text ids.

```xml
<?xml version="1.0" encoding="utf-8"?>
<EasyArtifacts>
  <Artifact name="The Silver Horn" slot="trinket" rarity="famed" culture="vlandia" setting="calradia"
            description="A hunting horn chased with silver. Every hound in Pravend knows its call."
            story="It was blown at the wedding of the first King of Vlandia, and at his funeral.">
    <Bonus stat="party_morale" value="+8" />
    <Bonus stat="party_speed" value="+4%" />
    <Bonus stat="battle_deaths" value="-5%" />
  </Artifact>
</EasyArtifacts>
```

| Attribute | Needed | What it does |
| --- | --- | --- |
| `name` | yes | Its name. |
| `slot` | yes, unless `type` is given | One of the nine slots above. `helm` and `armor` work too. |
| `type` | no | An artifact type's id, in place of `slot`, for a type your pack defines in the full format. |
| `id` | no | Its id. Left out, it is your pack id and the name, lower case, without a leading "The": `mypack:silver_horn`. Set it yourself if you think you may reword the name after release, because the id must never change. |
| `rarity` | no | `common`, `masterwork`, `famed` (the default) or `illustrious`. |
| `culture` | no | The game's culture id (`vlandia`). Used for flavour and by content that asks for a culture. |
| `description` | no | A line or two under its name. Without one, LOA writes a generic line. |
| `story` | no | A few lines of its past, shown under "Its story" after the day it was found. |
| `art` | no | Its own picture: a path under the Modules folder without `.png`, such as `MyPack/GUI/Art/silver_horn`. Without one, it uses its slot's picture. |
| `item` | no | A game item id put in the party's inventory when it is gained, such as `vlandia_horn_a`. |
| `setting` | no | `calradia` if it depends on Calradia. |

**Bonuses.** `<Bonus stat="..." value="..."/>`, up to 12. A plain number is added to the stat: `+8` morale. A number with `%` raises the stat by that percentage: `+4%` speed, `-5%` battle deaths. Section 8 lists the stats.

**Text ids.** Plain text gets a text id made from the artifact's id: the horn's name becomes `{=mypack_artifact_silver_horn_name}The Silver Horn`, its description `..._description` and its story `..._story`. Translators use those ids. If you write your own `{=...}` id, LOA keeps it.

`src/LOA.Content/ModuleData/LOA/artifacts/easy_artifacts.xml` is LOA's own example, with three artifacts.

### 3.2 The full format

The full `<Artifacts>` format has three elements.

**An artifact type** gives a slot its name and the bonuses a generated artifact can roll. A common artifact rolls one bonus, masterwork two, famed three and illustrious four, each bigger than the last.

```xml
<Artifacts>
  <ArtifactType id="mypack:war_horn" slot="trinket" art="MyPack/GUI/Art/war_horn"
                name="{=mypack_type_war_horn}War horn" noun="{=mypack_noun_war_horn}Horn">
    <Roll stat="party_morale" min="2" max="4" kind="flat" />
    <Roll stat="party_speed" min="0.02" max="0.04" />
  </ArtifactType>
```

In the full format, values are fractions (`0.04` is 4%) unless `kind="flat"`.

**An artifact** is a type and a rarity. Without a name, each one given out is new, with a generated name ("The Vlandian Stag-Horn") and rolled bonuses. With a name, it is unique: only one can exist, and it keeps the bonuses you list.

```xml
  <Artifact id="mypack:war_horn_masterwork" type="mypack:war_horn" rarity="masterwork" />

  <Artifact id="mypack:silver_horn" type="mypack:war_horn" rarity="famed" culture="vlandia" setting="calradia"
            name="{=mypack_silver_horn_name}The Silver Horn"
            description="{=mypack_silver_horn_desc}A hunting horn chased with silver."
            story="{=mypack_silver_horn_story}It was blown at the first king's wedding, and at his funeral.">
    <Modifier stat="party_morale" value="8" kind="flat" />
    <Modifier stat="party_speed" value="0.04" />
  </Artifact>
```

**A name list** adds words to generated names for a culture, or for any culture with `culture="any"`. `mode="merge"` adds words to an existing list.

```xml
  <ArtifactNames id="loa:names_vlandia" mode="merge" culture="vlandia">
    <Word text="{=mypack_word_stag}Stag" />
  </ArtifactNames>
</Artifacts>
```

### 3.3 How players get your artifacts

An artifact only reaches the player when something hands it out:

- **An effect** in an event option, a decision or a chain stage: `<Effect type="give_artifact" artifact="mypack:silver_horn"/>`.
- **A random new artifact**: `<Effect type="give_random_artifact" famedChance="0.1"/>` makes an artifact of a random type with rolled bonuses. It is common unless `famedChance` or `masterworkChance` hits.
- **A reward table**, merged into one of LOA's: `<RewardTable id="loa:contract_large" mode="merge"><Reward kind="artifact" artifact="mypack:silver_horn" weight="1"/></RewardTable>` in a `<Rewards>` file.
- **Spawned parties' loot**: `artifact="mypack:war_horn_masterwork" artifact_chance="0.25"` on a `<Spawn>`.
- **A start**: `<Artifact id="mypack:silver_horn"/>` inside a `<Start>`.
- **The console**, for testing: `loa.give_artifact mypack:silver_horn`.

### 3.4 Expedition commissions

Add an `<ArtifactCommission>` in an `<Artifacts>` file. It names a rollable artifact `type`, a target rarity in `target`, a localized `destination`, a Bannerlord `skill` for the traveler, a base `cost`, a `premiumPerSkill`, and a trip duration in `days`. The quote adds the premium per point of the traveler's skill, up to 300. Give it two to ten `<Dilemma event="mypack:my_dilemma" day="7"/>` entries in increasing day order before the return. The game generates an artifact of the promised type at the rolled rarity.

Each dilemma is a `followup` event. Use a scope named `traveler`. The expedition supplies the actual hero before the event is prepared. On a `<Check>`, `subject="traveler"` uses the traveler's skill. Omit `subject` for a player check. A passed check adds two quality points and a failed check deducts two. An unchecked choice with `id="fund"` adds one, and other unchecked choices deduct one. Use `gold_at_least` and `add_gold` together for paid choices, and include an unconditional fallback.

See `artifacts/commissions.xml` and `events/artifact_commissions.xml` under `ModuleData/LOA` for shipped examples.

To award training for a passed check, put `<Effect type="add_skill_xp" scope="traveler" skill="Scouting" value="1500"/>` in its `<Effects>`. This gives the scoped hero skill XP without the focus multiplier and shows the award in the event window. Leave it out of `<OnFailure>` to award it only on success. The effect also works in other scripts, and omitting `scope` uses the normal script scope.

### 3.5 Illustrious artifact descriptions

Set `illustriousDescription` on `<ArtifactType>` for generated Illustrious artifacts. Use `{ARTIFACT}` for the full generated name. To give a particular name its own description, add `<IllustriousLore adjective="mypack_adjective_id" word="mypack_word_id" text="{=mypack_lore_id}…"/>` after the rolls. `adjective` and `word` are the localization IDs from `<ArtifactNames>`, without `{=}`. A match takes precedence over the type's Illustrious description. An explicit `description` on an artifact takes precedence over both.

## 4. Dilemmas (events)

A dilemma is an event: a pop-up with art, a title, some text and options to choose from, like the events in Crusader Kings. It goes in an `<Events>` file.

```xml
<?xml version="1.0" encoding="utf-8"?>
<Events>
  <Category id="mypack:roadside" name="{=mypack_cat_roadside}Roadside" cooldownDays="5" />

  <Event id="mypack:wounded_knight" trigger="daily" category="mypack:roadside" weight="8" cooldownDays="60"
         art="MyPack/GUI/Art/wounded_knight" setting="calradia"
         title="{=mypack_wk_title}A Knight in the Ditch"
         text="{=mypack_wk_text}A knight lies in the ditch beside the road, his horse dead and his squire gone. He asks for water, and then for a great deal more.">
    <ShowIf>
      <Not><Condition type="in_settlement" /></Not>
      <Condition type="men_at_least" value="10" />
    </ShowIf>

    <Option id="tend" text="{=mypack_wk_tend}Have the surgeon see to him." trait="mercy" traitXp="20"
            tooltip="{=mypack_wk_tend_tip}A Medicine check. Success: he rides with you for a while and lifts the men's spirits."
            resultText="{=mypack_wk_tend_ok}He will live. He insists on riding at your side until he can repay you."
            failText="{=mypack_wk_tend_fail}He dies before nightfall. The men bury him by the road.">
      <Check skill="Medicine" difficulty="40" />
      <Effects>
        <Effect type="add_modifier" stat="party_morale" value="5" days="10" source="{=mypack_wk_src}A grateful knight" />
      </Effects>
      <OnFailure>
        <Effect type="add_modifier" stat="party_morale" value="-2" days="3" source="{=mypack_wk_fail_src}A grave by the road" />
      </OnFailure>
    </Option>

    <Option id="rob" text="{=mypack_wk_rob}Take his purse. He won't need it." trait="-mercy -honor" traitXp="20"
            tooltip="{=mypack_wk_rob_tip}You gain 400 gold.">
      <Effects><Effect type="add_gold" value="400" /></Effects>
    </Option>

    <Option id="leave" text="{=mypack_wk_leave}Give him water and ride on."
            resultText="{=mypack_wk_leave_ok}He thanks you. He does not expect to see you again." />
  </Event>
</Events>
```

**The event**

| Attribute | What it does |
| --- | --- |
| `trigger` | When it can fire: `daily`, `settlement_entered`, `town_wait`, `battle_won`, `battle_lost`, `contract_finished`, `provisions_low`, or `followup` (only when something starts it: a chain, a start's intro or the `start_event` effect). |
| `waitForSettlement` | For a queued `followup`, names a saved settlement scope such as `town`. The event waits there for the player and for its `ShowIf` to pass. |
| `weight` and `cooldownDays` | Needed for every random event (any trigger but `followup`). A higher weight fires more often; the cooldown stops it repeating. |
| `category` | Events in a category share its cooldown, so the player doesn't get three roadside events in a row. |
| `title`, `text`, `art` | What the window shows. `art` is a path without `.png`. |
| `actor` | A scope (see below) whose character stands in the picture beside the player. |
| `figures` | `auto` (the default), `player` or `none`. With `auto`, the player and actor stand in front of the picture only when it is the default art or the event has an actor. `player` always shows the player's character, and the actor beside them if there is one; draw the art with the left third quiet for them. `none` shows no one. |

LOA never fires an event during a battle, a siege or while the player is a prisoner. `<ShowIf>` adds your own conditions: all of them must pass.

`town_wait` rolls on the daily tick while the player is using **Wait here for some time** in a town. Both `town_wait` and `settlement_entered` supply the place as the `town` settlement scope. Use `<Condition type="town_culture_is" value="culture:aserai" />` in `<ShowIf>` to target towns of that culture. The condition reads the town's native culture and also accepts an explicit `settlement` scope.

**Characters.** `<Scope name="deserter" pick="companion"/>` picks a character the event is about: `companion`, `notable_here`, `lord_here`, `random_lord` or `random_notable`, with conditions inside it to narrow the choice. Its name in capitals is a text variable: `{DESERTER}`. Effects take `scope="deserter"` to act on that character. If no one fits, the event doesn't fire, unless the scope has `optional="true"`.

**Options**

| Part | What it does |
| --- | --- |
| `text`, `tooltip` | The button and its tooltip. Every option with an effect needs a tooltip that says what it does. |
| `resultText`, `failText` | The page shown after choosing. `failText` is used when its check fails. |
| `trait`, `traitXp` | Personality traits the choice moves, such as `mercy` or `-honor` (a minus lowers it). |
| `<ShowIf>` | Hides the option unless its conditions pass, for options only some characters get. |
| `<ValidIf>` | Shows the option greyed out, with the reason, unless its conditions pass. Use it for costs: `gold_at_least`. |
| `<Check skill="Medicine" difficulty="40"/>` | A skill check. `target="scope"` checks that character's skill instead of the player's. |
| `<Effects>` | What happens. With a check, only on success. |
| `<OnFailure>` | What happens when the check fails. |
| `<Pose>` | How the player or the actor stands and looks: `<Pose who="actor" pose="aggressive" face="convo_very_stern"/>`. On an option, `when="success"` or `when="failure"` limits it to that result. Names come from the game's conversation animations; LOA's events use the poses `normal`, `confident`, `aggressive`, `nervous` and `closed`, and faces such as `convo_relaxed_happy`, `convo_grateful`, `convo_worried`, `convo_insulted` and `convo_very_stern`. `action="act_..."` plays any action from the game's warrior action set once, in place of the reaction: `act_cheer_1`, `act_greeting_front_1`, `act_conversation_threat_point`, `act_taunt_01`, `act_main_story_conspirator_kneel_down_1` (which stays kneeling). Give a `reaction` too and it plays if the game lacks the action, as an overhaul may. Actions that need a weapon in hand, a chair or a horse look wrong in the window. |

**Checklist for every event**

- It can't fire in the wrong place: check where the player is (`in_settlement`, `terrain_is`) and what they have (`men_at_least`, `gold_at_least`).
- Every option with an effect has a tooltip.
- At least one option has no conditions, so no character gets stuck.
- An unconditional option can still have a cost. In a hard choice, give each available path a consequence and show its cost in the tooltip.
- Rewards stay modest: a few hundred gold, a few days of a bonus, a little Prestige.

**Decisions** use the same conditions and effects, on the camp screen's Decisions tab instead of a pop-up. See `decisions/decisions.xml`:

```xml
<Decisions>
  <Decision id="mypack:hire_a_bard" cooldownDays="60" category="{=mypack_cat_company}Company"
            title="{=mypack_bard_title}Hire a bard" text="{=mypack_bard_text}Songs of your deeds, sung in every tavern you pass.">
    <ShowIf><Condition type="is_adventurer" /></ShowIf>
    <ValidIf><Condition type="gold_at_least" value="500" /></ValidIf>
    <Effects>
      <Effect type="add_gold" value="-500" />
      <Effect type="add_modifier" stat="prestige_gain" value="10%" days="30" source="{=mypack_bard_src}A bard's songs" />
    </Effects>
  </Decision>
</Decisions>
```

Set `major="true"` for decisions that belong in the Major list. All other decisions appear under Minor. The list shows names and availability. The details panel previews effects, requirements and cooldown, and separates negative gold, provisions and Prestige effects into the cost section. To launch a follow-up, pair `<Condition type="event_available" event="mypack:my_dilemma" />` in `<ValidIf>` with a `start_event` effect. The decision stays locked when the dilemma is missing or events are switched off.

**Family and age.** Use a required hero scope with `pick="mother"`, `father`, `brother`, `sister`, `daughter`, `son`, `grandson`, or `granddaughter` to select a living, free relative. The condition `hero_age_between` takes inclusive `minAge` and `maxAge` in completed years and defaults to the player unless you pass a hero `scope`.

**Death memories.** Use `trigger="hero_death"` for an ordinary death or `trigger="hero_execution"` for an execution. The game supplies the victim as the `deceased` hero scope. Use `player_family` and `relation_at_least` under `ShowIf` to select which memories qualify. Conditions are sampled at death and one eligible template is chosen by weight. Use `cooldownDays="0"` for these triggers. They schedule by death, independently of random-event cooldowns and frequency. The queued memory opens the following campaign day or once the map is safe. `shift_trait_level` accepts a `trait` and `value="1"` or `"-1"` to move one Bannerlord personality trait level within its limits.

### 4.1 Skill challenges for contracts

Put a follow-up event in an `<OnAccept>` block after the contract's tiers and before `<OnSuccess>`. It queues once when the player starts the contract. The event has access to the `giver` hero and `town` settlement. A missive adds its recipient as a hero named `target`. Other contracts with a settlement target supply a settlement named `target`. An unshown event is discarded when the contract ends. Set `chance` on `start_event` to a fraction from 0 to 1 to roll once on acceptance. Omitting it always attempts to queue the event. To pick one of several events at random, list their ids separated by spaces: `event="mypack:ford mypack:ridge mypack:toll"`. The chance is rolled first, then one event is picked.

```xml
<OnAccept>
  <Effect type="start_event" event="mypack:check_the_route" />
</OnAccept>
```

In the event, use `trigger="followup"`, a `<Check>` for the relevant skill, and a choice that carries on with the contract. Use an existing event category or define your own. The seven shipped examples are in [contract-challenges.xml](../src/LOA.Content/ModuleData/LOA/events/contract-challenges.xml). The road dilemmas that travelling contracts queue are in [contract-road.xml](../src/LOA.Content/ModuleData/LOA/events/contract-road.xml).

**Task contracts.** A contract with `type="task"` is a job in the giver's own town that a skill check settles. It takes no `spawn`, `item`, `target` or `parties`. Its `<OnAccept>` queues the dilemma, and the dilemma wins or loses the contract with `end_contract`. Give the event `waitForSettlement="town"` so it opens only while the player is in that town. If time runs out first, the contract fails. Use `outcome="cancel"` to let the player walk away with no penalty.

```xml
<Contract id="mypack:audit" type="task" givers="notable" days="4" weight="8" title="{=mypack_audit_title}..." description="{=mypack_audit_text}...">
  <Tier level="1" gold="400" prestige="15" relation="3" failRelation="-2" />
  <OnAccept><Effect type="start_event" event="mypack:audit_ledgers" /></OnAccept>
</Contract>

<!-- in the event's option -->
<Check skill="Steward" difficulty="65" />
<Effects><Effect type="end_contract" outcome="success" /></Effects>
<OnFailure><Effect type="end_contract" outcome="failure" /></OnFailure>
```

`end_contract` only works in an event that a contract queued. Anywhere else it does nothing. Add a visible option with `outcome="cancel"` when the player can decline after hearing the terms. Add `event_available` under `<Post>` so the board can check that the dilemma is loaded. A displayed town task remains queued through saving and loading until resolved. Its normal success pays the quoted fee. Optional reduced failure fees can be written as `add_gold` effects in `<OnFailure>`.

For complete examples, see the shipped [town offers](../src/LOA.Content/ModuleData/LOA/contracts/town-work.xml) and [town dilemmas](../src/LOA.Content/ModuleData/LOA/events/town-work.xml).

### 4.2 Ambushes and longer routes

Put a `spawn_party` effect in an option's `<OnFailure>` and set `matchPlayer="true"` to match the player's fit-to-fight headcount and pick troops near their typical tier. Use the spawn's `min` and `max` to constrain the size. For a faction spawn, LOA looks for a nearby town whose faction is already at war with the player. Add `fallbackSpawn` to use a bandit party if the faction patrol cannot be created. The spawn's `behaviour` controls how it moves.

```xml
<OnFailure>
  <Effect type="spawn_party" spawn="mypack:frontier_patrol" fallbackSpawn="mypack:frontier_bandits" matchPlayer="true" days="3" />
</OnFailure>
```

Add `attack="true"` to make the spawned party start the battle at once, so the player can't dodge it on the map. If the player can't be attacked right then (in a settlement or already in an encounter), the attack waits up to two days for open ground. After that the party just hunts the player.

Set `longRoutes="true"` on an `escort`, `transport` or `escort_person` contract to allow farther towns over safe land routes, including across peaceful borders. The trip's deadline lengthens with the route.

An `escort` with a faction spawn and no explicit troop pool uses its origin town's land caravan troops. Its `<Ambush>` spawns near that caravan and pursues it. Other contract types keep their ambush behaviour.

Set `purposes` to a space-separated list of camp purpose ids. A match triples the contract's daily posting chance up to 100% and triples its selection weight among eligible contracts. The town's needs and giver requirements still apply.

### Smith commissions

Use `at_artifact_smith` to check town smith access and `offer_smith_artifacts` to open a follow-up dilemma. The effect prepares three randomized artifacts, using `famedChance` and `masterworkChance` as fractions of all rolls. The remaining chance is common. An event option can use `can_buy_smith_artifact` and `buy_smith_artifact` with `value` from 1 to 3 to check and buy the corresponding offer. See [the shipped smith dilemma](../src/LOA.Content/ModuleData/LOA/events/artifact_commissions.xml).

### 4.3 Leveled traits in dilemmas

Use `add_leveled_trait_xp` in an option's `<Effects>` to award XP on success, or in `<OnFailure>` if the character should learn from a setback. Use `leveled_trait_at_least` under `<ShowIf>` to add a trait-specific choice, or under `<ValidIf>` to show the choice disabled until the rank is earned. Leave at least one choice open to every character. A hero owns a trait once they pick it in the LOA Character Creator or gain XP in it, and only owned traits count contracts or show by name in the camp's Traits tab (the rest show as "?" rows). So `add_leveled_trait_xp` also teaches a trait the hero lacked. A rank of 0 checks that the hero owns the trait.

```xml
<Option id="read_drainage" text="{=mypack_read_drainage}Follow the stone drainage cuts."
        resultText="{=mypack_read_drainage_result}The old road takes shape beneath the brush.">
  <ShowIf><Condition type="leveled_trait_at_least" trait="loa:roadwise" value="1" /></ShowIf>
  <Effects><Effect type="add_leveled_trait_xp" trait="loa:roadwise" value="8" /></Effects>
</Option>
```

The shipped IDs are `loa:arms_veteran`, `loa:roadwise` and `loa:silver_tongue`. See [the six trait decision dilemmas](../src/LOA.Content/ModuleData/LOA/events/trait_decisions.xml) for two ways to write a trait branch. A minor can give a safer alternative to a skill check. A major can give an experienced character a different set of rewards.

To add a track, use `<LeveledTrait>` inside `<Traits>`, as in [leveled_traits.xml](../src/LOA.Content/ModuleData/LOA/traits/leveled_traits.xml). Each `<Level xp="...">` sets an increasing total XP threshold and lists that rank's entire bonus. Optional `contractTypes` names a space-separated list of `BeatParties Deliver Escort Missive Hideout War Transport Vip`. `contractsPerAward` and `contractXp` default to four successes and 30 XP. Omit contract types for a track that advances exclusively through dilemmas or other authored effects. Progress belongs to the current captain and persists across saves.

Use `mystery="true"` to hide the track until Rank 1. `criminalContracts="true"` lets only successful criminal work advance the track, including its discovery. A mixed-giver offer uses the same criminal classification as the red board label. Use `proofs="deed_name:count other_deed:count"` for milestones. A count of zero accepts that deed for XP after discovery. `record_trait_deed` takes the deed name in `value`, and can use `distinctFrom` to exclude towns already recorded for another deed. `masteryDeed` and `masteryCount` gate the final rank. `commander="true"` marks a commander trait: its bonuses apply alongside every other trait the hero has, and one battle can advance each commander trait it proves (but only one ordinary trait). `blockedBy` takes another trait ID whose first rank suspends those bonuses. See [the shipped discoveries and model hooks](tasks/campaign-traits-and-morale.md).

### 4.4 Contests, companions, and multi-step craft rewards

`<Scope name="challenger" pick="wanderer_here" />` picks an independent wanderer in the visited town. `party_companion` picks a healthy companion riding in the main party. Use `can_recruit_wanderer` and `recruit_wanderer` with that scope. `value="paid"` uses the native price and `value="free"` waives it. `wound_companion` puts a living party companion into the wounded roster.

```xml
<Check skill="OneHanded TwoHanded Polearm" opponent="challenger" difficulty="55" />
```

In an opposed check the strongest listed skill of the opponent determines the check. The difficulty value is a floor and the check normally uses the captain's matching skill. Use `subject` to test a different hero. Use `at_sea` with `skill_at_least` at zero to gate optional naval skills.

For a reward that depends on choices across a chain, set distinct flags on the qualifying choices. `give_artifact_by_flags` takes a list of `flags` and `artifacts` in ascending reward order. There must be exactly one more artifact than flags, so a run with zero qualifying choices has a reward too. Clear the flags on all terminal branches. The perfume chain includes a complete example. [Perfume chain XML](../src/LOA.Content/ModuleData/LOA/chains/perfume.xml)

The Invite Companions decision draws from `<CompanionArchetypes>`. Author two or more distinct `<Skill id="Medicine" min="90" max="140" />` ranges and a localized name. The selector draws three different archetypes and templates with LOA's seeded random service. All candidates become native wanderers. [Shipped companion profiles](../src/LOA.Content/ModuleData/LOA/companions/archetypes.xml)

Artifact forging reads optional `forgeItems` from an `<ArtifactType>` or a template-specific `<Artifact>`. Supply four space-separated native item IDs ordered from Common to Illustrious. A template's list overrides its type, so a named bow or axe can share the Blade artifact slot while forging the correct weapon class. A type and template without a recipe do not appear in the smith's picker.

## 5. Camp buildings

Camp buildings are upgrades in a `<Camp>` file. Each building has up to five tiers, built in order with gold and days. Each tier lists the building's whole bonus at that tier, not what it adds to the last one. A building can also hold attachments: small one-level add-ons, one per tier of the building.

```xml
<?xml version="1.0" encoding="utf-8"?>
<Camp>
  <Upgrade id="mypack:hunting_lodge" order="60" art="MyPack/GUI/Art/hunting_lodge" setting="calradia"
           name="{=mypack_lodge_name}Hunting lodge"
           description="{=mypack_lodge_text}Hunters who ride ahead of the company and bring back meat and news of the road.">
    <Tier gold="1200" days="3">
      <Modifier stat="provisions_use" value="-0.05" />
      <Modifier stat="map_sight" value="0.05" />
    </Tier>
    <Tier gold="3000" days="5">
      <Modifier stat="provisions_use" value="-0.10" />
      <Modifier stat="map_sight" value="0.10" />
    </Tier>
    <Tier gold="6000" days="7">
      <Modifier stat="provisions_use" value="-0.15" />
      <Modifier stat="map_sight" value="0.15" />
    </Tier>

    <Attachment id="mypack:falconer" gold="900" days="2" art="MyPack/GUI/Art/falconer"
                name="{=mypack_falconer_name}Falconer"
                description="{=mypack_falconer_text}A falconer whose birds spot riders long before the scouts do.">
      <Modifier stat="map_sight" value="0.08" />
    </Attachment>
    <Attachment id="mypack:smoking_racks" gold="700" days="2" art="MyPack/GUI/Art/smoking_racks"
                name="{=mypack_racks_name}Smoking racks"
                description="{=mypack_racks_text}Racks for smoking the catch, so less of it spoils.">
      <Modifier stat="provisions_capacity" value="0.10" />
    </Attachment>
  </Upgrade>
</Camp>
```

| Part | What it does |
| --- | --- |
| `order` | Where it sits on the camp screen, lowest first. |
| `art` | Its picture without `.png`. LOA adds `_building` to the path while it is being built, so supply `hunting_lodge_building.png` too. |
| `<Tier gold="" days="">` | The price and building time of each tier, and its whole bonus. |
| `<Modifier stat="" value="" kind=""/>` | A bonus. Values are fractions (`0.05` is 5%) unless `kind="flat"`. |
| `<Attachment>` | One level, its own price and time. `purpose="loa:mercenary"` limits it to companies with that purpose. `officer="mypack:huntmaster"` opens an officer post (see `camp/camp.xml`). |

An `<Officer messenger="true">` grants access to the notable picker when the post is open and held by an available party member. A messenger post can omit `<Modifier>` entries. Use `upgrade` and `tier` to decide when the post opens.

The camp has a limited number of building slots, set by the command tent's level, so players choose between buildings. Every bonus shows in tooltips with your building's name as its source. To change one of LOA's buildings, give a building with the same id (such as `loa:surgeons_tent`) in your pack; it replaces the whole building, attachments included.

## 6. Narrative chains: Varek the Exile, step by step

A chain is a story told over weeks of play: stages, each with an objective, a time limit and where to go next. It shows on the camp screen's Stories tab while it runs. LOA's Varek the Exile start is the model to follow. It uses every chain feature at least once, so you can find a working example of each one in it (see 6.9). It is these files:

| File | What it holds |
| --- | --- |
| `starts/starts.xml` | The start `loa:varek`: the hero, his companion Ingrith, his company, his axe and his intro event |
| `chains/varek.xml` | The chain `loa:varek_reclaims_tyal` and its side chain `loa:varek_wolf_fence` |
| `events/varek.xml` | The scenes the chains show, all `trigger="followup"` |
| `spawns/spawns.xml` | `loa:varek_rival_company` (the Grey Wolves) and `loa:varek_tyal_wardens` (the merchants' sell-swords) |
| `decisions/varek.xml` | `loa:varek_rally_exiles`, a camp decision shown only while the chain runs |
| `dialogues/varek.xml` | `loa:varek_lord_word`, a conversation with Sturgian lords while the chain runs |
| `bands/varek.xml` | `loa:tyal_huscarls`, a band the chain unlocks |
| `adventurers/varek.xml` | `loa:ragna_grey_pelt`, the NPC adventurer company that rises from the beaten Grey Wolves |

The artifact `loa:varek_axe` (Tyal's Due) is in `artifacts/artifacts.xml`.

### 6.1 How a chain starts

A chain starts from a start, an event option, a decision or an effect. Each way is an `<Entry>` inside the chain:

```xml
<Entry type="start" start="loa:varek" />
<Entry type="event_option" event="loa:stranger_at_camp" option="listen" />
<Entry type="decision" decision="loa:seek_old_debts" />
```

- **A start**: Varek's chain begins when a new game starts as `loa:varek`. The start's intro event, `<Intro event="loa:varek_intro" delayDays="1"/>`, sets the scene the day after the game begins. (A start can also list a chain with `<Chain id="..."/>` inside `<Start>`; `<Entry type="start">` does the same from the chain's side.)
- **An event option or a decision**: LOA's other chain, The Oathbreaker's Debt (`chains/chains.xml`), starts when the player picks "listen" in the event `loa:stranger_at_camp`, or takes the decision `loa:seek_old_debts`.
- **Any effect**: `<Effect type="start_chain" chain="mypack:my_chain"/>`. The new chain gets the starting chain's or event's characters and places, so a side chain can carry on with them. Varek's chain starts its side chain this way.

A chain runs once, unless it has `repeatable="true"`.

### 6.2 Starting with a companion

A start can give the player companions from day one: wanderers made for the start, already in the clan and the party.

```xml
<Companion scope="sworn" name="{=loa_start_varek_companion}Ingrith" female="true" age="29" equipment="sturgian_veteran_bowman">
  <Skill id="Bow" value="110" focus="3" />
  <Skill id="Scouting" value="90" focus="2" />
  <Trait id="honor" value="1" />
</Companion>
```

| Attribute | Meaning |
| --- | --- |
| `scope` | The name the start's intro event and chains know the companion by. Required, and different for each companion |
| `name` | The companion's first name, with a text id. Required |
| `female`, `age` | Sex, and age from 18 to 80 |
| `culture` | Left out, the start's culture |
| `template` | A wanderer character id to make the companion from, which sets their look and backstory. Left out, a wanderer of the culture and sex |
| `face` | A body properties key from the game's face generator. Left out, the template's face |
| `equipment` | A troop id whose battle and civilian equipment the companion starts in |

`<Skill>` and `<Trait>` work as they do inside `<Hero>`. A start can have at most 4 companions.

The companion fills the chain's `<SaveScope>` of the same name:

```xml
<SaveScope name="sworn" pick="party_companion" />
```

Begun as Varek, `sworn` is Ingrith. Started any other way (for example `loa.start_chain`), the chain picks a companion from the party instead. Text says `{SWORN}`, and checks, effects and events can name her with `scope="sworn"` or `subject="sworn"`.

### 6.3 The chain and its stages

```xml
<Chains>
  <Chain id="loa:varek_reclaims_tyal" setting="calradia"
         journalTitle="{=loa_varek_journal_title}Varek Reclaims Tyal"
         journalText="{=loa_varek_journal_text}Varek's clan lost Tyal when he was a boy. He means to take it back, with {SWORN} at his side.">
    <SaveScope name="varcheg" settlement="town:town_S1" />
```

`journalTitle` and `journalText` are what the Stories tab shows. The first stage is where the chain starts. A later stage:

```xml
    <Stage id="gather_allies" days="40"
           text="{=loa_varek_gather_allies_text}Jarl Haldvar of Varcheg owes your father a life. Ride to Varcheg and call in the debt.">
      <Objective type="travel_to" scope="varcheg" event="loa:varek_allies"
                 text="{=loa_varek_gather_allies_objective}Go to Varcheg" />
      <OnSuccess next="jarl_audience" />
      <OnExpire next="claim_forgotten" />
    </Stage>
```

- `days="40"`: the stage times out after 40 days. Give every stage that waits on the player a time limit, so a forgotten chain ends.
- The objective: travel to Varcheg, the chain's saved place `varcheg`. On arrival, the event `loa:varek_allies` plays. A place can also be named directly with `settlement="town:town_S1"`. Don't write `settlement="varcheg"`: that names a settlement called "varcheg", which doesn't exist, so LOA reports it as an error.
- `<OnSuccess next="...">`: the stage to go to when the objective is done. `<OnExpire>` is where to go when time runs out.

### 6.4 Objectives

| Type | Done when | Attributes |
| --- | --- | --- |
| `travel_to` | The player reaches a settlement | `scope="varcheg"` (a saved place) or `settlement="town:town_S5"`, optional `event` to play on arrival |
| `talk_to` | The player talks to a character | `scope="jarl"`, `event` to play. The Stories tab says where the character was last seen, once a day |
| `defeat_party` | The player beats a spawned party | `spawn="loa:varek_rival_company"`, `tier="3"` (its strength), optional `scope` (a saved place to spawn near) and `days` (its lifetime). If the party gets away, `<OnFail>` runs |
| `event` | An event plays after some days, and the player chooses | `event`, `days` |
| `condition` | Its conditions all pass | Conditions inside the objective |
| `wait` | Days pass | `days` |

`text` on an objective is the line the Stories tab shows. A stage can have more than one objective; it is done when all of them are. Varek's `wolf_trail` stage waits for Ingrith's scouting scene and for the player to have 20 fit men.

### 6.5 Branches: the player's choice decides the next stage

```xml
    <Stage id="road_north" days="10" text="...">
      <Objective type="event" event="loa:varek_sworn_scouts" days="2" text="..." />
      <Branch option="scout" result="success" next="gather_allies">
        <Effect type="set_flag" flag="loa:varek_road_scouted" days="60" />
      </Branch>
      <Branch option="scout" result="failure" next="tend_sworn" />
      <OnSuccess next="gather_allies" />
      <OnExpire next="gather_allies" />
    </Stage>
```

Each `<Branch>` sends the chain to a stage when the player picks that option. `result="success"` or `result="failure"` branches on the option's skill check: here Ingrith's Scouting check decides whether the road is scouted or she comes back hurt. A branch can run effects. Options with no branch go to `<OnSuccess>`. The final choice uses plain branches: `retake` goes on to Tyal, `sell` ends the chain.

### 6.6 Doing things when a stage starts

```xml
    <Stage id="rival_company" days="30" text="...">
      <OnStart>
        <Effect type="start_event" event="loa:varek_rival_word" days="1" />
      </OnStart>
      <Objective type="defeat_party" spawn="loa:varek_rival_company" tier="3" text="..." />
      <OnSuccess next="final_choice">
        <Effect type="add_renown" value="15" />
        <Effect type="spawn_npc_adventurer" adventurer="loa:ragna_grey_pelt" settlement="varcheg" />
      </OnSuccess>
      <OnExpire next="rival_claims" />
      <OnFail next="rival_claims" />
    </Stage>
```

`<OnStart>` effects run as the stage begins. Here a shepherd warns Varek about the Grey Wolves a day later, and the Grey Wolves spawn to hunt him. Exits can run effects too: beating the Grey Wolves gives renown, and their survivors become Ragna Grey-Pelt's NPC adventurer company. The spawn is defined in a `<Spawns>` file:

```xml
  <Spawn id="loa:varek_rival_company" behaviour="hunt" clan="clan:mountain_bandits" template="party_template:mountain_bandits_template"
         strength="0.9" min="15" max="60" distance="6" lifetime="20" tracked="true" setting="calradia"
         name="{=loa_spawn_varek_rival_company_name}The Grey Wolves" />
```

`behaviour="hunt"` makes them chase the player. `lifetime` removes them after 20 days, so a spawned party never outlives its stage.

### 6.7 Endings

A stage with no objective is an ending. Its `text` is the outcome the player reads, and its `<OnStart>` effects are the rewards:

```xml
    <Stage id="tyal_retaken"
           text="{=loa_varek_tyal_retaken_text}Tyal's lord gave up the town rather than hold it against its own people...">
      <OnStart>
        <Effect type="change_settlement_owner" settlement="tyal" />
        <Effect type="add_prestige" value="60" />
        <Effect type="add_trait_xp" trait="valor" value="100" />
        <Effect type="set_flag" flag="loa:varek_tyal_retaken" />
      </OnStart>
    </Stage>
```

Varek's chain has four endings: Tyal retaken, the claim sold, the rival winning, and the claim forgotten when a stage times out. Every path reaches one of them. `set_flag` records how it ended, so later content can check it with `<Condition type="has_flag" flag="loa:varek_tyal_retaken"/>`, and `<Condition type="chain_ended" chain="..." result="tyal_retaken"/>` checks the ending itself.

An ending can change the map. `change_settlement_owner` with no owner named gives Tyal to the player in `tyal_retaken`. When the rival wins, `rival_claims` spawns Ragna Grey-Pelt's company at Tyal, gives it the town and puts it at war with the player:

```xml
      <OnStart>
        <Effect type="spawn_npc_adventurer" adventurer="loa:ragna_grey_pelt" settlement="tyal" />
        <Effect type="change_settlement_owner" settlement="tyal" adventurer="loa:ragna_grey_pelt" />
        <Effect type="set_npc_adventurer_hostile" adventurer="loa:ragna_grey_pelt" />
        ...
      </OnStart>
```

NPC adventurer companies are kept at peace with everyone, so the Grey Wolves are only at war with the player because `set_npc_adventurer_hostile` says so. If Tyal is under siege, the hand-over is skipped and Tyal keeps its owner. With NPC adventurers switched off, all three effects are skipped.

### 6.8 Characters in a chain

`<SaveScope>` keeps a character or a place for the whole chain:

```xml
    <SaveScope name="sworn" pick="party_companion" />
    <SaveScope name="jarl" pick="random_lord">
      <Condition type="culture_is" value="sturgia" />
    </SaveScope>
    <SaveScope name="tyal" settlement="town:town_S5" />
```

They are picked when the chain starts and kept until it ends. Text in the chain and its events can say `{SWORN}` and `{JARL}`, `talk_to` objectives can name them, and effects can target them with `scope="jarl"`. A start's companion fills the scope of the same name (see 6.2). Add `optional="true"` when the chain can go on without the character: Varek's side chain picks a fence that way, and with no fence there is no one to talk to, so it runs out.

Picks: `companion` (one of the clan's companions), `party_companion` (a companion in the player's party), `wanderer_here`, `notable_here`, `lord_here`, `random_lord` and `random_notable`.

### 6.9 Varek's feature checklist

Each row says where in Varek's story a feature is used, so you can copy a working example.

| Feature | Where |
| --- | --- |
| Start companion filling a chain scope | `Companion scope="sworn"` in the start; `SaveScope name="sworn"` in the chain |
| Chain started by a start, by an effect | `<Entry type="start">`; `start_chain loa:varek_wolf_fence` in `wolf_trail` |
| Filtered character pick, optional character | `jarl` (a Sturgian lord); `fence` in the side chain |
| Event objective with a delay | `road_north`, `wolf_trail`, `sworn_oath` |
| `travel_to` with an event | `gather_allies`, `march_on_tyal` |
| `talk_to` | `jarl_audience`; `find_fence` in the side chain |
| `defeat_party` near the player, near a saved place | `rival_company`; `tyal_road` |
| `condition` and `wait` objectives, two objectives in a stage | `wolf_trail`; `tend_sworn` |
| Branch on an option, on a check's success or failure | `final_choice`; `road_north`, `jarl_audience` |
| `OnSuccess`, `OnExpire`, `OnFail` with effects | `rival_company`, `jarl_audience`, `tyal_road` |
| A companion's skill check and skill XP | `loa:varek_sworn_scouts` (`subject="sworn"`) |
| Check against a lord's traits, against his best skill | `loa:varek_jarl_audience` (`target`, `opponent`) |
| Relation, favours, secrets, crime | `loa:varek_jarl_audience`, `loa:varek_fence_talk` |
| Settlement stats, a notable's power | `loa:varek_allies` (`elders`), `loa:varek_tyal_gates` (`feast`) |
| A town changing hands | the endings `tyal_retaken` (to the player) and `rival_claims` (to the Grey Wolves) |
| An NPC adventurer company at war with the player | the ending `rival_claims` |
| Options shown only if (artifact, ending of another chain, leveled trait, skill) | `axe` in the gates, `ambush` in the rival's word, `read` in the wolf sign, `hunt` in the scouting scene |
| Modifiers with an end date | `tend_sworn`, `jarl_audience` on expiry, the ending `tyal_retaken` |
| Unlocked band, artifact, NPC adventurer company | `loa:varek_sworn_oath`; the `rival_company` win |
| Camp decision and dialogue shown only while the chain runs | `loa:varek_rally_exiles`, `loa:varek_lord_word` |

### 6.10 Chain checklist

- Every stage that waits on the player has `days` and an `<OnExpire>`.
- Every path ends in an ending stage with written text.
- Every spawned party has a `lifetime`.
- Events the chain plays use `trigger="followup"`, so they never fire on their own.
- Every event has an option open to every character, or the chain can stall.
- `loa.start_chain <id>` reaches the chain for testing.

### 6.11 NPC adventurer company names

Put nicknames inside `<Adventurers>`. Include `culture` to use the name for that culture. Leave it out to offer a fallback for cultures without their own pool. A named `<Adventurer company="...">` can specify its own company name.

```xml
<Nickname id="mypack:grey_lances" culture="vlandia" setting="calradia"
          name="{=mypack_company_grey_lances}The Grey Lances" />
```

## 7. Using LOA in a total conversion

An overhaul with its own world, such as a Middle-earth conversion, can keep LOA's systems and switch off everything written for Calradia. The systems are bands, the camp, contracts, events, decisions, artifacts, starts and NPC adventurers.

### 7.1 Switch Calradia off

Add `disableSettings` to your pack's manifest:

```xml
<LoaPack id="lotr" apiVersion="1" disableSettings="calradia" />
```

Players can do the same without a pack: **Mod Options → Life of Adventure → Content packs → Calradia content**.

Once every pack has loaded:

- Every definition tagged `setting="calradia"` is dropped, whichever pack it came from.
- Anything that needs a dropped definition is dropped too. Examples: an event whose option starts a dropped chain, a chain that a dropped decision opens, a contract whose party was dropped, a scripted effect that fires a dropped event.
- A list of choices loses only the dropped choices: a start's band and artifact offers, a random start's culture bands, and reward table entries.
- Content with no setting stays.
- LOA's log has one line that names the settings switched off, who switched them off, and every id dropped. Nothing dropped this way is logged as an error.

The filter looks at the version of each id that won. If your pack replaces a tagged id with your own untagged version, or one tagged with your own setting, your version stays.

### 7.2 What LOA drops, and what stays

| Dropped with Calradia off | Why |
| --- | --- |
| Every band, recruitable and locked | They are Calradian troops |
| The `<CultureNames>` lists and NPC company nicknames | Calradian cultures |
| 16 spawns: bandits, raiders, Varek's foes | Calradian bandit clans and troops |
| 11 culture-themed artifacts, such as `loa:oak_standard` and `loa:senate_seal` | Calradian lore |
| 65 events: culture town events, Varek's story, the oathbreaker chain, the roadside ambush | Calradian places and peoples |
| 25 decisions: culture drills, culture restorations, the Sword Sisters | Calradian cultures and lore |
| 3 chains and the Varek start | Varek's story is set in Sturgia |
| 11 of the 18 contracts | Their parties are Calradian bandits (see 7.3) |

What stays:

- The custom start, with its purposes and common artifacts.
- Camp buildings, purposes and officers.
- 7 contracts: supply run, clear hideout, the four war contracts, and smuggling.
- The setting-free events and decisions, including founding a realm.
- Traits, secrets, dialogues and every condition and effect.

### 7.3 Put your own world back

- **Bands.** Add `<Band>`s for your troops, with `cultures=` naming your culture ids. Nothing recruits in the camp until you do.
- **Contracts.** Each contract below keeps working if your pack replaces its spawn with your own version. Use the same id, and your troops and bandit clan:

  | Contract | Spawn ids to replace |
  | --- | --- |
  | `loa:clear_the_road` | `loa:road_raiders` |
  | `loa:restore_order`, `loa:gang_war` | `loa:town_thugs` |
  | `loa:defend_villages` | `loa:village_raiders` |
  | `loa:hunt_bandits` | `loa:bandit_gang` |
  | `loa:escort_caravan`, `loa:transport_goods` | `loa:caravan_raiders` |
  | `loa:bounty_hunt` | `loa:outlaw_band` |
  | `loa:deliver_missive`, `loa:escort_person` | `loa:missive_interceptors` |
  | `loa:spirit_away` | `loa:bounty_riders` |

  ```xml
  <Spawns>
    <Spawn id="loa:road_raiders" behaviour="patrol" clan="clan:lotr_orc_raiders" strength="0.5" min="8" max="60"
           radius="4" lifetime="14" tracked="true" setting="middle_earth"
           name="{=lotr_spawn_road_raiders}Orc raiders">
      <Troop id="troop:lotr_orc_warrior" />
    </Spawn>
  </Spawns>
  ```

- **Rewards.** Contract reward tables lose their Calradian bands and artifacts. Add yours with `mode="merge"` on `loa:contract_small`, `loa:contract_medium` and `loa:contract_large`.
- **The custom start.** It keeps its purposes and artifacts but loses its band offers. Replace `loa:custom_adventurer` with a copy that offers your bands.
- **Names.** Add `<CultureNames>` and `<Nickname>`s for your cultures, so companies get names from your world.
- **Tag your own content.** Give your world-specific content a setting of its own, such as `setting="middle_earth"`. Then a pack combining yours with another overhaul can switch it off the same way.

### 7.4 Calradian defaults in the code

The code holds a few Calradian names. Each one does nothing harmful in another world:

- A `<Spawn>` with no `clan` uses `clan:looters`. If your world has no looters clan, that spawn fails with a message in the log, so set `clan=` on your spawns.
- The start screen names Calradia's cultures in text. Other cultures show their id, tidied up.
- `loa.restoration` with no culture lists only the Calradian cultures your world has. Name your own culture to see it.

## 8. Testing your content

1. **Check the XML** before you start the game. From a clone of the LOA repo:

   ```powershell
   dotnet run --project tools/LOA.XmlCheck -- "C:\path\to\Modules\MyPack\ModuleData\LOA"
   ```

   Pass `--schemas <folder>` if your pack isn't inside the repo.
2. **Enable your pack after LOA** in the launcher, and start or load a campaign.
3. **Read the log**, `C:\ProgramData\Mount and Blade II Bannerlord\logs\LOA.log`. Every skipped entry is there with its file and line.
4. **Open the console** with Alt + ~ and reach your content directly:

| Command | What it does |
| --- | --- |
| `loa.reload` | Reloads every pack's XML without restarting, and prints the number of problems |
| `loa.packs` | Lists the loaded packs and how much each one added |
| `loa.give_artifact <id>` | Gives you an artifact |
| `loa.artifacts` | Lists your artifacts and every artifact LOA knows |
| `loa.fire_event <id>` | Fires an event now, skipping its conditions |
| `loa.take_decision <id>` | Takes a decision |
| `loa.set_upgrade <id> <tier>` | Sets a camp building's tier |
| `loa.start_chain <id>` | Starts a chain at its first stage |
| `loa.chain_goto <chain> <stage>` | Jumps a running chain to a stage |
| `loa.chains` | Lists running chains and their stages |
| `loa.bonuses` | Lists every active bonus and its source |

## 9. Reference: stats, conditions and effects

### Stats

Bonuses in artifacts, buildings, attachments and `add_modifier` effects use these stat keys.

| Area | Stats |
| --- | --- |
| Travel | `party_speed`, `map_sight` |
| Provisions | `provisions_use`, `provisions_capacity`, `provisions_terrain_cost`, `provisions_price` |
| The company | `party_morale`, `party_healing`, `roster_capacity` |
| Bands | `band_unit_cap`, `band_recruit_cost`, `band_refill_cost`, `band_grow_cost` |
| Battle | `battle_deaths`, `battle_gold`, `battle_loot`, `ransom_value` |
| Troop damage | `troop_damage`, `troop_damage_taken`, each also per kind with `_infantry`, `_archers`, `_cavalry`, `_horse_archers` or `_veterans` (for example `troop_damage_archers`). Also `battle_deaths_infantry` and the rest |
| Contracts | `contract_gold`, `contract_prestige`, each also per contract type with `_beat_parties`, `_deliver`, `_escort` or `_missive` |
| Prestige | `prestige_gain`, `prestige_daily` |
| The adventurer | `hero_hit_points`, `hero_skill_xp` |
| Party heroes in battle | `party_hero_hit_points` (flat, you and the heroes riding with you), and percentages of a skill with `party_hero_skill_one_handed`, `_two_handed`, `_polearm`, `_bow`, `_crossbow`, `_throwing`, `_riding` or `_athletics` |
| Troops and weapons in battle | `troop_hit_points` (flat), also per kind like the troop damage stats (for example `troop_hit_points_infantry`). Percentages: `swing_damage_one_handed`, `swing_damage_two_handed`, `swing_damage_polearm`, `thrust_damage_polearm` and `cavalry_mount_speed` |
| Companions | `companion_limit` and `companion_hit_points` use flat values. Use percentages for `companion_skill_xp` and `companion_damage`. |
| Artifacts | `artifact_wear`, `artifact_repair_cost` |
| The camp | `camp_slots` |
| Intrigue | `secret_reveal` |

### Conditions

Use inside `<ShowIf>`, `<ValidIf>`, scopes and `condition` objectives, combined with `<All>`, `<Any>` and `<Not>`:

`artifacts_at_least`, `band_unlocked`, `bandits_near`, `bands_enabled`, `campaign_founder_is_female`, `can_abandon_realm`, `can_found_realm`, `can_restore_kingdom`, `chain_active`, `chain_ended`, `clan_tier_at_least`, `crime_at_least`, `culture_fiefs_at_least`, `culture_is`, `culture_kingdoms_at_most`, `fiefs_at_least`, `gold_at_least`, `has_artifact`, `has_favour`, `has_flag`, `has_heir_candidates`, `has_hired_adventurer`, `heirs_enabled`, `in_settlement`, `is_adventurer`, `is_npc_adventurer`, `knows_secret`, `landing_enabled`, `men_at_least`, `npc_adventurers_enabled`, `prestige_at_least`, `provisions_at_least`, `rare_window`, `relation_at_least`, `restoration_enabled`, `scripted`, `serves_no_liege`, `settlement_at_war`, `settlement_owner_is`, `settlement_stat`, `skill_at_least`, `terrain_is`, `trait_at_least`, `trait_at_most`, `villages_raided`.

### Effects

Use inside `<Effects>`, `<OnFailure>`, `<OnStart>`, `<OnAccept>`, `<OnSuccess>`, `<OnExpire>`, `<OnFail>` and `<Branch>`:

`abandon_realm`, `add_crime`, `add_favour`, `add_gold`, `add_modifier`, `add_prestige`, `add_provisions`, `add_renown`, `add_trait_xp`, `change_power`, `change_relation`, `change_settlement`, `change_settlement_owner`, `clear_flag`, `declare_war_on_culture_holders`, `end_contract`, `expose_secret`, `found_realm`, `give_artifact`, `give_random_artifact`, `hire_npc_adventurer`, `name_heir`, `restore_kingdom`, `reveal_secret`, `scripted`, `secret_to_favour`, `set_flag`, `set_npc_adventurer_hostile`, `spawn_npc_adventurer`, `spawn_party`, `spawn_patrol`, `start_chain`, `start_event`, `unlock_band`, `use_favour`, `wound_troops`.

The attributes each one takes are in `schemas/shared/Scripting.xsd`, and LOA's own content uses every one of them. Search `src/LOA.Content` for `type="add_modifier"` (or any other name) to see it in use.

`flag_count_at_least` checks how many of the space-separated `flags` are active against `value`. `add_gold_by_flags` pays the player `value` gold plus `perFlag` for each active flag. `give_artifact_by_flags` uses that count to index a list of artifact IDs starting at zero. Set `upgradeFlags`, `upgradeAtLeast` and a matching `upgradeArtifacts` list to use an alternate reward table when enough upgrade flags are active.

`spawn_npc_adventurer` with `townCulture="true"` generates a company of the scoped town's native culture. Set `maleLeader="true"` to require a male leader template. An optional `flag` is set only when the company spawns, so a story can use it to settle payment after a successful spawn.

`settlement_owner_is` is the exception: no LOA content uses it yet. `change_settlement_owner` hands Tyal to the player in the `tyal_retaken` ending of `chains/varek.xml`, and to the Grey Wolves in `rival_claims`. Both take a `settlement` scope (a town or castle; villages go with their town) and name the owner with at most one of `scope` (a hero, whose clan takes it; the player when none is given), `clan` (e.g. `clan:clan_s_1`, given to its leader) or `adventurer` (a named NPC adventurer's company, e.g. `loa:ragna_grey_pelt`, while it is out). The effect is skipped, and logged, when the owner can't be found, already holds it, or the settlement is under siege:

```xml
<Effect type="change_settlement_owner" settlement="tyal" adventurer="loa:ragna_grey_pelt" />
<Condition type="settlement_owner_is" settlement="tyal" />  <!-- Tyal is the player's -->
```

`set_npc_adventurer_hostile` puts an NPC adventurer company at war with the player's faction (their kingdom, if they have one), though companies are otherwise kept at peace. Name the company with exactly one of `adventurer` (a named adventurer's id) or `scope` (the hero leading it). `hostile="false"` ends the war. A hostile company can't be hired, and one the player has hired is let go first. The war lasts until an effect ends it or the company is gone, and switching NPC adventurers off ends it too. The `rival_claims` ending of `chains/varek.xml` uses it:

```xml
<Effect type="set_npc_adventurer_hostile" adventurer="loa:ragna_grey_pelt" />
```
