# BrushBar

![BrushBar on a BUSY Bar: Mia brushes and turns the wheel through the themes](docs/media/demo.gif)

A two-minute toothbrush timer for the whole family. The front of the BUSY Bar shows an "unrolled" mouth, upper and lower teeth in two rows like a dentist's chart. The quarter you are brushing lights up and its plaque disappears while you brush. Everyone gets a profile with their own streak, and children also get a **tooth tracker**: mark baby teeth as wobbly or lost, and watch the gaps, the new adult teeth and the six-year molars appear on the bar.

## Themes

Turn the wheel while brushing to switch; each profile keeps its own.

| | |
| --- | --- |
| ![Pearly white](screenshots/front-1@8x.png) | **Pearly white**, the default: very white teeth in a mouth, the throat and the tongue behind them |
| ![Toy blocks](screenshots/front-9@8x.png) | **Toy blocks**: wooden blocks, a toy train chugging by, a xylophone |
| ![Princess](screenshots/front-5@8x.png) | **Princess**: pink teeth with heart gems, hearts floating behind, a music box |
| ![Pirate](screenshots/front-3@8x.png) | **Pirate**: ugly, ugly teeth and a ship sailing by on the night sea |
| ![Golden grills](screenshots/front-2@8x.png) | **Golden grills**: gold teeth with diamonds, coins at the end |
| ![Piano](screenshots/front-4@8x.png) | **Piano**: teeth as keys, each quarter the next chord |
| ![Flower garden](docs/media/flowers@8x.png) | **Flower garden**: petal teeth, a meadow with a butterfly, birdsong |
| ![Christmas](screenshots/front-10@8x.png) | **Christmas**: candy-cane canines, a garland of lights, falling snow |

## Profiles, the finish and the tooth tracker

| Front | Back |
| --- | --- |
| ![Profile picker](screenshots/front-7@8x.png) | ![The profiles and the last seven days](screenshots/back-3@8x.png) |
| ![Brushing](screenshots/front-1@8x.png) | ![Time left and the quarter to brush](screenshots/back-1@8x.png) |
| ![The finish](screenshots/front-6@8x.png) | ![Well done, and the streak](screenshots/back-2@8x.png) |
| ![The tooth tracker](screenshots/front-8@8x.png) | ![A tooth's number, name and state](screenshots/back-4@8x.png) |

<!-- Everything below is CATALOG.md, the app's description in the BUSY Bar app catalog (whose Markdown takes no
images). Edit it there and copy it here; test/docs.test.ts checks that the two match. -->

## How it works

- Pick your profile and press **Start**. After a 3-2-1 count-in, brush four quarters of the mouth: top left, top right, bottom right, bottom left, clockwise on the screen. Each quarter gets an equal share of the time (30 seconds in a two-minute session).
- The quarter to brush shines and sparkles, the others wait with yellow-brown plaque. The bottom gum line fills up as the progress bar.
- A chime marks each new quarter, and a jingle and a celebration mark the end.
- A finished session counts for the morning (before 14:00) or the evening (from 14:00). Days with enough brushings build your streak.
- The back screen shows the time left in big digits and which quarter to brush. On the profile screen it shows the last seven days as morning and evening dots.

## Controls

**Profiles**
- **Wheel**: next or previous profile
- **Start**: start brushing
- **Wheel press**: on a child profile, open the tooth tracker; on an adult profile, start brushing
- **Back**: quit

**Brushing**
- **Start** or **wheel press**: pause or go on
- **Wheel**: switch the theme, right away; each profile keeps its own
- **Back**: stop without counting the session

**Tooth tracker** (child profiles)
- **Wheel**: move around the arch, tooth by tooth
- **Wheel press**: present, then wobbly, then lost (dated today), then adult tooth in, then present again. The six-year molars at the back: not yet, coming in, then in (dated)
- **Hold the wheel press**: undo the last change
- **Back**: back to the profiles

The back screen shows the selected tooth's number (FDI, as dentists use it), its name and its state, for example "71, lower central incisor, lost 3 Dec 2026", and how many teeth are lost so far. A lost tooth brings a little tooth fairy.

Holding **Back** quits the app from anywhere.

## Settings

Open the BUSY Bar's web page, go to **Apps** and choose **BrushBar**:

- **Profiles 1 to 4**: a name (leave it empty to hide the profile), the type (child or adult) and a color. Child profiles get the tooth tracker and a chart of baby teeth and six-year molars.
- **Brushing time**: 2 or 3 minutes.
- **A streak day needs**: 2 brushings (morning and evening) or 1 brushing.
- **Sound**: chimes, jingle and the tooth fairy on or off.
- **Theme**: the look and sound for profiles that have not picked their own with the wheel:
  - *Pearly white* (default): very white teeth in a mouth, throat and tongue behind them
  - *Toy blocks*: wooden blocks, a toy train and a xylophone
  - *Princess*: pink teeth with heart gems and a music box
  - *Pirate*: ugly, ugly teeth and a ship sailing by
  - *Golden grills*: gold teeth with diamonds
  - *Piano*: teeth as keys, a chord per quarter
  - *Flower garden*: petal teeth, a meadow and birdsong
  - *Christmas*: candy-cane canines, falling snow and sleigh bells

Without any named profile, BrushBar runs as "Guest" and the back screen explains where to add names.

## Your data stays on the bar

BrushBar needs no network, no account and no computer. Streaks and teeth are saved on the BUSY Bar itself, per profile slot, so renaming a profile keeps its data. No data leaves the bar.

## Known limitations

- The 12-year molars and the wisdom teeth are not drawn.
- Names show in plain Latin letters. Common accents are simplified, for example "Zoë" becomes "Zoe".

## For developers

BrushBar is open source under the MIT license; see docs/DEVELOPMENT.md in its repository.
