# LOA modding guide

How to add your own artifacts, dilemmas, camp buildings and narrative chains to Life of Adventure. Everything here is XML: no C# and no build step. LOA's own content is written the same way, so every file under `src/LOA.Content/ModuleData/LOA` is a working example.

Contents:

1. [Make a content pack](#1-make-a-content-pack)
2. [Rules every file follows](#2-rules-every-file-follows)
3. [Artifacts](#3-artifacts)
4. [Dilemmas (events)](#4-dilemmas-events)
5. [Camp buildings](#5-camp-buildings)
6. [Narrative chains: Varek the Exile, step by step](#6-narrative-chains-varek-the-exile-step-by-step)
7. [Testing your content](#7-testing-your-content)
8. [Reference: stats, conditions and effects](#8-reference-stats-conditions-and-effects)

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
- **Setting.** Content that depends on Calradia's map, towns or cultures carries `setting="calradia"`, so total conversions with their own map can switch it off.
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
| `trigger` | When it can fire: `daily`, `settlement_entered`, `battle_won`, `battle_lost`, `contract_finished`, `provisions_low`, or `followup` (only when something starts it: a chain, a start's intro or the `start_event` effect). |
| `weight` and `cooldownDays` | Needed for every random event (any trigger but `followup`). A higher weight fires more often; the cooldown stops it repeating. |
| `category` | Events in a category share its cooldown, so the player doesn't get three roadside events in a row. |
| `title`, `text`, `art` | What the window shows. `art` is a path without `.png`. |
| `actor` | A scope (see below) whose character stands in the picture beside the player. |

LOA never fires an event during a battle, a siege or while the player is a prisoner. `<ShowIf>` adds your own conditions: all of them must pass.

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

A chain is a story told over weeks of play: stages, each with an objective, a time limit and where to go next. It shows on the camp screen's Stories tab while it runs. LOA's Varek the Exile start is the model to follow. It is four files:

| File | What it holds |
| --- | --- |
| `starts/starts.xml` | The start `loa:varek`: the hero, his company, his axe, his intro event and his chain |
| `chains/varek.xml` | The chain `loa:varek_reclaims_tyal`: its stages |
| `events/varek.xml` | The scenes the chain shows, all `trigger="followup"` |
| `spawns/spawns.xml` | `loa:varek_rival_company`, the Grey Wolves the player has to beat |

The artifact `loa:varek_axe` (Tyal's Due) is in `artifacts/artifacts.xml`.

### 6.1 How a chain starts

A chain starts from a start, an event option, a decision or an effect:

- **A start** lists it: `<Chain id="loa:varek_reclaims_tyal"/>` inside `<Start id="loa:varek">`. Its intro event, `<Intro event="loa:varek_intro" delayDays="1"/>`, sets the scene the day after the game begins.
- **An event option or a decision** names it with `<Entry>` inside the chain. LOA's other chain, The Oathbreaker's Debt (`chains/chains.xml`), starts when the player picks "listen" in the event `loa:stranger_at_camp`, or takes the decision `loa:seek_old_debts`:

  ```xml
  <Entry type="event_option" event="loa:stranger_at_camp" option="listen" />
  <Entry type="decision" decision="loa:seek_old_debts" />
  ```

- **Any effect**: `<Effect type="start_chain" chain="mypack:my_chain"/>`.

A chain runs once, unless it has `repeatable="true"`.

### 6.2 The chain and its stages

```xml
<Chains>
  <Chain id="loa:varek_reclaims_tyal" setting="calradia"
         journalTitle="{=loa_varek_journal_title}Varek Reclaims Tyal"
         journalText="{=loa_varek_journal_text}Varek's clan lost Tyal when he was a boy. He means to take it back.">
```

`journalTitle` and `journalText` are what the Stories tab shows. The first stage is where the chain starts:

```xml
    <Stage id="gather_allies" days="40"
           text="{=loa_varek_gather_allies_text}Jarl Haldvar of Varcheg owes your father a life. Ride to Varcheg and call in the debt.">
      <Objective type="travel_to" settlement="town:town_S1" event="loa:varek_allies"
                 text="{=loa_varek_gather_allies_objective}Go to Varcheg" />
      <OnSuccess next="rival_company" />
      <OnExpire next="claim_forgotten" />
    </Stage>
```

- `days="40"`: the stage times out after 40 days. Give every stage that waits on the player a time limit, so a forgotten chain ends.
- The objective: travel to Varcheg (`town:town_S1`). On arrival, the event `loa:varek_allies` plays.
- `<OnSuccess next="...">`: the stage to go to when the objective is done. `<OnExpire>` is where to go when time runs out.

### 6.3 Objectives

| Type | Done when | Attributes |
| --- | --- | --- |
| `travel_to` | The player reaches a settlement | `settlement="town:town_S5"`, optional `event` to play on arrival |
| `talk_to` | The player talks to a character | `scope="witness"`, optional `event` to play. The Stories tab says where the character was last seen, once a day |
| `defeat_party` | The player beats a spawned party | `spawn="loa:varek_rival_company"`, `tier="3"` (its strength). If the party gets away, `<OnFail>` runs |
| `event` | An event plays after some days, and the player chooses | `event`, `days` |
| `condition` | Its conditions all pass | Conditions inside the objective |
| `wait` | Days pass | `days` |

`text` on an objective is the line the Stories tab shows.

### 6.4 Branches: the player's choice decides the next stage

```xml
    <Stage id="final_choice" days="20"
           text="{=loa_varek_final_choice_text}The Grey Wolves are broken. Among their captain's things is a letter that changes what Tyal is worth.">
      <Objective type="event" event="loa:varek_choice" days="0"
                 text="{=loa_varek_final_choice_objective}Read the Grey Wolves' letter" />
      <Branch option="retake" next="march_on_tyal" />
      <Branch option="sell" next="claim_sold" />
      <OnExpire next="claim_forgotten" />
    </Stage>
```

The event `loa:varek_choice` has options with the ids `retake` and `sell`. Each `<Branch>` sends the chain to a different stage depending on which one the player picks. A branch can have effects inside it, and `result="success"` or `result="failure"` to branch on the option's skill check.

### 6.5 Doing things when a stage starts

```xml
    <Stage id="rival_company" days="30" text="...">
      <OnStart>
        <Effect type="start_event" event="loa:varek_rival_word" days="1" />
      </OnStart>
      <Objective type="defeat_party" spawn="loa:varek_rival_company" tier="3"
                 text="{=loa_varek_rival_company_objective}Defeat the Grey Wolves" />
      <OnSuccess next="final_choice" />
      <OnExpire next="rival_claims" />
      <OnFail next="rival_claims" />
    </Stage>
```

`<OnStart>` effects run as the stage begins. Here a shepherd warns Varek about the Grey Wolves a day later, and the Grey Wolves spawn to hunt him. The spawn is defined in a `<Spawns>` file:

```xml
  <Spawn id="loa:varek_rival_company" behaviour="hunt" clan="clan:mountain_bandits" template="party_template:mountain_bandits_template"
         strength="0.9" min="15" max="60" distance="6" lifetime="20" tracked="true" setting="calradia"
         name="{=loa_spawn_varek_rival_company_name}The Grey Wolves" />
```

`behaviour="hunt"` makes them chase the player. `lifetime` removes them after 20 days, so a spawned party never outlives its stage.

### 6.6 Endings

A stage with no objective is an ending. Its `text` is the outcome the player reads, and its `<OnStart>` effects are the rewards:

```xml
    <Stage id="tyal_retaken"
           text="{=loa_varek_tyal_retaken_text}Tyal has a lord, and will keep him, but its people know whose town it was...">
      <OnStart>
        <Effect type="add_prestige" value="60" />
        <Effect type="add_trait_xp" trait="valor" value="100" />
        <Effect type="set_flag" flag="loa:varek_tyal_retaken" />
      </OnStart>
    </Stage>
```

Varek's chain has four endings: Tyal retaken, the claim sold, the rival winning, and the claim forgotten when a stage times out. Every path reaches one of them. `set_flag` records how it ended, so later content can check it with `<Condition type="has_flag" flag="loa:varek_tyal_retaken"/>`.

### 6.7 Characters in a chain

Varek's chain uses places only. The Oathbreaker's Debt shows how to keep characters for the whole chain with `<SaveScope>`:

```xml
    <SaveScope name="oathbreaker" pick="random_lord">
      <Condition type="culture_is" value="vlandia" />
    </SaveScope>
    <SaveScope name="witness" pick="random_notable" />
```

Both are picked when the chain starts and kept until it ends. Text in the chain and its events can say `{OATHBREAKER}` and `{WITNESS}`, `talk_to` objectives can name them, and effects can target them with `scope="oathbreaker"`.

### 6.8 Chain checklist

- Every stage that waits on the player has `days` and an `<OnExpire>`.
- Every path ends in an ending stage with written text.
- Every spawned party has a `lifetime`.
- Events the chain plays use `trigger="followup"`, so they never fire on their own.
- Every option in those events is open to every character, or the chain can stall.
- `loa.start_chain <id>` reaches the chain for testing.

## 7. Testing your content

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

## 8. Reference: stats, conditions and effects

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
| Artifacts | `artifact_wear`, `artifact_repair_cost` |
| The camp | `camp_slots` |
| Intrigue | `secret_reveal` |

### Conditions

Use inside `<ShowIf>`, `<ValidIf>`, scopes and `condition` objectives, combined with `<All>`, `<Any>` and `<Not>`:

`artifacts_at_least`, `band_unlocked`, `bandits_near`, `can_abandon_realm`, `can_found_realm`, `chain_active`, `chain_ended`, `clan_tier_at_least`, `crime_at_least`, `culture_is`, `fiefs_at_least`, `gold_at_least`, `has_artifact`, `has_favour`, `has_flag`, `has_hired_adventurer`, `in_settlement`, `is_adventurer`, `is_npc_adventurer`, `knows_secret`, `landing_enabled`, `men_at_least`, `npc_adventurers_enabled`, `prestige_at_least`, `provisions_at_least`, `rare_window`, `relation_at_least`, `scripted`, `settlement_at_war`, `settlement_stat`, `skill_at_least`, `terrain_is`, `trait_at_least`, `trait_at_most`, `villages_raided`.

### Effects

Use inside `<Effects>`, `<OnFailure>`, `<OnStart>`, `<OnSuccess>`, `<OnExpire>`, `<OnFail>` and `<Branch>`:

`abandon_realm`, `add_crime`, `add_favour`, `add_gold`, `add_modifier`, `add_prestige`, `add_provisions`, `add_renown`, `add_trait_xp`, `change_power`, `change_relation`, `change_settlement`, `clear_flag`, `expose_secret`, `found_realm`, `give_artifact`, `hire_npc_adventurer`, `reveal_secret`, `scripted`, `secret_to_favour`, `set_flag`, `spawn_npc_adventurer`, `spawn_party`, `spawn_patrol`, `start_chain`, `start_event`, `unlock_band`, `use_favour`, `wound_troops`.

The attributes each one takes are in `schemas/shared/Scripting.xsd`, and LOA's own content uses every one of them. Search `src/LOA.Content` for `type="add_modifier"` (or any other name) to see it in use.
