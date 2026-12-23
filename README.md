# MD Reader for MemoMind glasses

An Obsidian-style Markdown reader. Notes live on the phone and are read on
the glasses: head tilt pages through the note one screen at a time, and head
turns pick links. Links between notes (`[[wikilinks]]` and `[text](note.md)`)
can be followed and retraced.

## Tutorial

The phone plugin has a built-in **MD Reader Tutorial** folder
(`phone/md-reader/tutorial.js`): nine glasses pages in three linked notes,
written with page breaks so each page is one screen and every action sits
next to its undo. **Tutorial Doc 1** (3 pages) covers turning pages, the tilt
guide, pausing and recentering, the display and links, and ends on two links
to practice with. **Tutorial Doc 2** (2) has more practice links and going
back; **Tutorial Doc 3** (4) covers continuous scrolling and auto-scroll, with
pages to scroll through, and ends with brightness and hiding the tutorial.
It opens on the glasses on first start. **Hide tutorial** under the vault
list removes it, and **Show the tutorial again** under Imported files brings
it back.

## Controls

| Input | Action |
| --- | --- |
| Look **down** past the threshold | Next page (scrolls down) |
| Look **up** past the threshold | Previous page (scrolls up) |
| Keep looking down/up (continuous mode) | Keeps paging, one page per *pause* |
| Turn head **right** / **left** (a quick flick) | Highlight the next / previous link on the page |
| **Nod once** (with a link highlighted) | Open the highlighted link, hands-free |
| **Double-click** | Open the highlighted link |
| **Long press** | Back to the previous note (with nothing to go back to: 3 s exit countdown, release to cancel) |
| **Single click** | Stop auto-scroll if it is running; otherwise pause or resume head control (resuming recenters "neutral" on your current pose). To recenter: click, wait a second, click again; two quick clicks are a double-click |
| **Shake head "no" 3 times** (within ~4 s) | Turn the glasses display off; head tracking and auto-scroll pause |
| **Nod 3 times** (or press any button) while off | Turn the display back on, then recenter after a 2 s "Look ahead" countdown |
| **Recenter tilt** (phone button) | After a 2 s countdown on the glasses ("Recenter in 2", "1"), the pose you hold becomes straight ahead. Tap, then look where you read. |
| **Start auto-scroll** (phone button) | A page every *pause*, wherever you look; stops at the end of the note, on a tap, or when another note opens |
| Ring: **swipe up** / **down** (or up/down, page or scroll keys, a scroll wheel) | Previous / next page |
| Ring: **swipe left** / **right** | Previous / next link |
| Ring: **press** (KiWear: tap your index finger) | Open the highlighted link. A tap or nod within half a second of the swipe that highlighted it is ignored, so you see the link first |
| Ring: **back** (KiWear: tap your middle finger), or a **long press** | Back to the previous note (with nothing to go back to: 3 s exit countdown; any ring gesture or glasses button cancels) |
| Ring: **home** (KiWear: double-tap your middle finger) | Exit |

**Rings and remotes.** A KiWear ring, or any Bluetooth remote paired to
the glasses, works alongside head control. Pair it in the MemoMind app, which
sets up KiWear's gestures itself; MemoMind One takes one accessory at a time.
If swipes move the phone instead, check that the ring shows as connected under
**Third-party Devices** there.
The KiWear gestures named above come from reviews, so follow the MemoMind app's
own guide where it differs. On firmware with MemoMind's input extension, MD Reader takes the
ring's swipes, taps and keys directly, so a ring press never acts like a tap
on the glasses button. The ring's other gestures (volume, play/pause, quick
menu) are then likely to do nothing on the glasses until you leave MD Reader. On older firmware the glasses turn standard ring keys
into direction and back buttons, which MD Reader also handles, but a ring
"select" may then arrive as a glasses tap (pausing head control). If a swipe
goes the wrong way, turn on **Ring: swap swipe up/down** or **Ring: swap swipe
left/right** on the phone; these flip only the ring, not head turns. Every ring
event shows in the **Glasses log** (`ring input key … phase … usage …`), so a
ring that sends something unexpected can be mapped from a pasted log.

Head tracking details (all adjustable in the phone plugin's **Head control** panel):

- **Tilt to page** (default 12°): pitch, measured from your neutral pose.
  There is 3° of hysteresis, so a tilt hovering near the line does not flicker.
- **Hold before paging** (default 0.3 s): a quick glance does not turn the page.
- **Keep scrolling while I look up/down** (continuous mode, default off): off,
  each look turns exactly one page; look back, then again for the next. On,
  holding the look keeps paging, one page per **Pause between pages**
  (1–10 s, default 4 s), so you can read each page while you hold.
- **Scroll arrow:** after every page turn a skinny chevron shows which way it
  went: pointing down below the text, or pointing up above it. It is bright
  for 2 s, then stays dim until the next turn, so you can still tell after
  looking away.
- **Neutral stays put.** It is taken when head control starts, and moves only
  when you single-click the glasses or tap **Recenter tilt** on the phone. It
  does not follow your head while you read. (Up to v0.10 it did, which made it
  creep lower page after page.)
  - Coming back from a page turn, tilts are ignored for 0.6 s, so the return
    swing never pages the other way.
  - After a note opens (a link, going back, or a jump from the phone), page
    turns wait 2 s, so the end of the nod that opened it does not page the
    new note.
  - One safety net remains for a start taken while looking down at the phone:
    until neutral is confirmed (a click, a Recenter, or coming back from any
    page turn), a tilt held 2.5 s past its page turn becomes the new
    straight-ahead. You get at most one stray page, not endless paging. If you
    go back to the old pose within a few seconds, it is restored without
    paging. After that, a held look in continuous mode scrolls for as long as
    you hold it.
- When a phone setting change reaches the glasses, they show
  **Settings updated**.
- **Hold glasses brightness** (default on): stops the glasses' automatic
  brightness from dimming the display while MD Reader runs. **Brightness**
  `keep current` holds whatever level the glasses had; 1–10 sets a fixed level.
  The glasses release the hold when MD Reader stops.
- **Turn needed for links** (default 120, raw gyro units): a turn counts when
  two samples in a row pass this, or one sample passes twice it. Looking right
  moves to the next link (down), looking left to the previous one (up). One
  head movement moves at most one link, and steps are at least 0.5 s apart.
  After a step the glasses add up the gyro rate to follow the head's angle,
  so even a slow drift back to center (too slow to pass the threshold) counts
  as being back; a fast swing the other way before that is the return and
  never steps. After 2.5 s turned, the head counts as centered anyway. To go
  back a link, come back to center, then flick left. The Glasses log shows
  each step (with the raw gyro axes), each return and each ignored turn.
- Link turns are ignored while a tilt is active, so looking up and to the side
  never does both.
- An optional **tilt guide** in the right margin shows where your head is
  relative to the two thresholds (the ticks). The track spans ±40°; the
  marker is a 12 px circle with two eyes (your head) and the ticks are 16 px
  lines, 2 px wider than it on each side, placed so that a page turns exactly
  when the whole circle has crossed one, so a smaller **Tilt to
  page** angle draws them closer together. The marker brightens when the head
  is past a threshold.
- Nods only count when the movement is mostly up/down and at least 0.4 s
  after a left/right turn, so a turn never opens a link by itself.
- **Shake head 3× to turn the display off, nod 3× to turn it on** (default
  on). MD Reader reads the gyro itself: five alternating left/right swings,
  each within 0.4 s of the last (a real shake is fast; link flicks pause in
  between, so they never add up to a shake), turn the display off (the status line counts
  `Shake 3/5`, `4/5`); five up/down swings, each within 0.7 s, turn it on. A swing must be at
  least as fast as **Turn needed for links**. Three of the glasses' own
  firmware shake or nod events within 4 s also count. While the display is
  off, the first button press also wakes it and does nothing else, and
  MD Reader always turns the display back on when it closes.
- **Glasses log** (bottom of the phone plugin): what the glasses report, such
  as the capabilities they offer, IMU and display call results, settings
  received, gestures and shake swings. **Select log** selects it all for the phone's Copy (plugin pages have no clipboard access).

**Document position:** a thin vertical line just right of the tilt guide
shows where you are in the note. Its full length (the text area's height)
stands for the whole note and slides so your reading position is the screen's
middle: on opening, its top is at the middle; on the last page, its bottom is.
A small fixed square sits on the line at mid-screen, marking where you are.
Only the part over the text area is drawn. It moves by page number out of
the page count. Until the end of the note has been laid out, the count is
estimated from how much text the pages so far held (blank lines included),
so each page turn moves the line about the same amount, with no jump when the
real count becomes known.

On the glasses, links are underlined. The highlighted link gets a box drawn
around each line it covers, or with **Highlighted link: Inverted**, a light
box with the link text in dark. (LVGL's own label text selection showed only
the dark text with no background on the glasses, so MD Reader draws the
highlight itself.)

**Nod to open the highlighted link** (default on): one nod, down and back up
within 1 s, each swing at least as fast as **Nod needed to open a link**
(default 70, gentler than the 120 for link turns), opens it. Up/down moves
that fall short are logged in the Glasses log with their peak speed, which
tells you where to set the slider. While a link is highlighted, a page turn waits at least 1 s and never
happens mid-nod, so a nod is not taken as a look down; a look down that you
hold still turns the page as usual.
The status line shows the link count or a notice, plus `page / total`. After a
note is shown, the glasses lay out the rest of it in the background (measuring
only, while idle), so for notes up to 256 KB the total is exact within about a
second. Until then, and for longer documents, the total is estimated from the
text per page laid out so far (the same estimate the position line uses).

## How it works

```
phone (Web plugin, JS)                          glasses (.gmp, C)
 vault: .md files / vault .zip                   pagination with the firmware font
 Markdown → display text + link byte spans       underline + selection rendering
 link resolution, back history          ⇄ BT ⇄   head tracking (pitch paging, yaw links)
 serves 8 KB text windows on request             buttons / ring
```

- **Phone** (`phone/md-reader`): imports notes through the Host file picker,
  either several `.md` files or a zipped vault (folder paths kept). It renders
  Markdown to plain text the glasses font can show:
  - headings lose their `#` marks; their spans go to the glasses (as window
    spans with ids from `0xFF00`, plus the level), which draw them bold by
    drawing each heading line again 1 px to the right, and the phone shows
    them bold and larger
  - lists use `·`, tasks `[ ]`/`[x]`, quotes `|`, callouts `NOTE: …`
  - emphasis, HTML, front matter and `%% comments %%` are stripped
  - images become `[image: alt]`
  - no blank line is kept right after a heading (the glasses have few lines)
  - a line holding only `<!-- pagebreak -->` (invisible in Obsidian),
    `\pagebreak` or `\newpage` forces a new glasses page; the phone shows it
    as a dashed rule

  The note's text on the phone (**Note text**) folds away to reach the
  settings faster; MD Reader remembers whether it was open. Scroll it freely:
  it follows the glasses' page only when you have not touched it for 8 s.
  **Tap any word** to show the page holding it on the glasses (tapping a link
  still opens the link). A jump is not added to the back history.

  Import copies each file into MD Reader's own storage. **Remove** in the
  phone plugin deletes only that copy; the original file stays where it was.
  Importing a file with the same name as one already imported replaces the
  older copy, so re-adding an edited note or a fresh vault zip updates it.
- **Folders:** the MemoMind app's file picker can only pick files, not a
  folder. To bring in a whole vault with its folders, compress the folder and
  add the zip. On an iPhone, in Files, long-press the vault folder and choose
  **Compress**. On a Mac, right-click the folder and choose **Compress**. The
  phone plugin then lists the vault as folders you can browse: sub-folders
  first, then notes, both alphabetical (numbers in natural order, so `s2`
  comes before `s10`). The breadcrumb jumps back up, and the search box looks
  through every folder. A zip whose notes all sit in one top folder (a zipped
  `ObsidianVault/`) opens straight inside it.

  Links resolve like Obsidian: by note name (preferring the same folder), by
  relative or vault path, with `#heading` targets and `|aliases`. The phone
  owns the back history and restores your place (page and highlighted link)
  on back and after a restart.
- **Glasses** (`glass/md_reader`): requests the text in 8 KB windows and lays
  pages out locally with the Host's font measurement, so pages match the
  display exactly. Head tracking reads the raw IMU locally every 40 ms, so
  paging never waits on Bluetooth.
- The wire protocol (channels `0x4D44` phone→glasses and `0x4D45`
  glasses→phone) is documented at the top of `phone/md-reader/md-protocol.js`
  and `glass/md_reader/md_reader.c`.

## Build, test, run

```bash
npm test
```

This runs the Markdown/link/protocol unit tests, plus an end-to-end test. The
end-to-end test compiles the real glasses C code natively against a fake Host
(`test/host_sim.c`, with AddressSanitizer and UBSan) and drives it with the
real phone controller. It covers paging by tilt (threshold, dwell, repeat),
link picking by head flicks, follow/back, heading links, font changes and
exit.

```bash
npm run studio
```

This copies both plugins into `../plugin-open-platform`, builds the `.gmp`
and `.mmpkg`, and zips `samples/vault` into `samples/vault.zip`. MemoMind's Web
SDK (`phone/md-reader/vendor/gm-plugin-web-sdk.esm.js`) is not part of this
repo; the script copies it from the SDK checkout, so you need the
[MemoMind Plugin Open Platform](https://open-platform.memo-mind.com) SDK next
to this folder (or pass `--sdk`). Then:

1. In Desktop Studio, click **Refresh repository** on both sides.
2. Pick **MD Reader** as the phone plugin and **MD Reader** as the glasses plugin.
3. Add the sample notes and use Studio's head-gesture and button controls.

`npm run studio -- --remove` undoes it.

## Versioning

Phone and glasses share one release number, kept in
`phone/md-reader/version.js` (`RELEASE`). The glasses plugin's version is
`RELEASE` and the phone plugin's is `0.RELEASE.0`, since its package needs
`x.y.z`. Bump both manifests, `package.json` and `GLASSES_VERSION` in
`md_reader.c` together; `npm test` fails if they differ. The phone header
shows `vRELEASE`, or a warning when the glasses report a different number
(one half updated without the other).

## Hardware notes

These were checked on real MemoMind glasses.

- Shake-to-sleep works. The glasses' own firmware shake events were not
  reliable, so MD Reader counts gyro swings itself: five alternating swings,
  each within 0.4 s of the last (`SHAKE_SWINGS`, `SHAKE_GAP_MS`). Waking uses
  five up/down swings (`NOD_SWINGS`, `SWING_GAP_MS`) or any button.
  `screen_turn_on` works.
- IMU axis signs: pitch rises when you look up, and `gyro_x - gyro_y` is
  positive when you turn right. If either direction is reversed on your
  glasses, use **Swap up/down** / **Swap left/right** in the phone settings.
- Ring paging works with a real KiWear ring (release 30). The pause before a
  just-highlighted link can open (release 31) has not been tried on one. The
  ring code follows
  MemoMind's HOGP Input extension docs (`GlassSDK/docs/INPUT.md`,
  `HOGP_QUICKSTART.md`); the extension's definitions are copied in
  `glass/md_reader/md_reader_input.h` for SDK checkouts that predate it.

## License

MIT, see [LICENSE](LICENSE). This covers the code in this repository only.
MemoMind's SDK, which the build copies in from your SDK checkout, stays under
the [MemoMind Open Platform Terms](https://open-platform.memo-mind.com/terms).
