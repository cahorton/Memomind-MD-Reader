// Built-in tutorial notes, shown as a folder in the vault until hidden.
// Each <!-- pagebreak --> starts a new glasses page, so every page is one
// short, self-contained step and practice links share a page. Check page fit
// with a wider font: SIM_CHAR_WIDTH=13 in test/host_sim.c. Keep the
// wording in step with what the reader does; test/render.test.mjs checks that
// every link resolves within this folder.

export const TUTORIAL_FOLDER = 'MD Reader Tutorial';
// The notes are "Tutorial Doc 1", "Tutorial Doc 2", ... (also their titles).
const docPath = (number) => `${TUTORIAL_FOLDER}/Tutorial Doc ${number}.md`;
export const TUTORIAL_START = docPath(1);

const BREAK = '\n<!-- pagebreak -->\n';
const pages = (...parts) => `${parts.map((part) => part.trim()).join(`\n${BREAK}\n`)}\n`;

// Rule for this text: every action that changes something sits on the same
// page as how to undo it. A page the reader cannot see (display off, a note
// left behind) is no help.
// Ten pages in all: 3 + 3 + 4.
const startHere = pages(`
# Start here
The face on the right is your head. To scroll down, look "below" the lower line. To scroll up, look "above" the upper line. By default, you have to reset (look level) between each page scroll. The fat bar all the way to the right shows your position in the document.
`, `
## Controls
Tap to pause head controls; tap again to resume. To recenter, tap, wait, then tap again. Shaking "no" turns the display off. Nod or press a button to turn it on, then look ahead while it recenters.

`, `
## Links
Gentle head turns right or left move between links. Nod to open the selected link, long-press to come back. Try selecting link below and nod to open it. (With no links, a long press counts down to exit: let go to cancel.)
- [[Tutorial Doc 2|Tutorial Doc 2: Links and going back]]
- [[Tutorial Doc 3|Tutorial Doc 3: Continuous scrolling]]
`);

const linksAndBack = pages(`
# Links and going back
Select one, nod to open it, long-press to come back:
- [[Tutorial Doc 1|Tutorial Doc 1: Start here]]
- [[Tutorial Doc 1#Controls|Controls]]
- [[Tutorial Doc 3|Tutorial Doc 3: Continuous scrolling]]
`, `
## With a ring
With a KiWear ring paired to the glasses: swipe down or up to turn pages, right or left to pick a link. Tap your index finger to open it, your middle finger to come back. Try it on the links on the page before. If a swipe goes the wrong way, swap it on the phone.
`, `
## Good to know
There is a 2-second cool-down after a link opens. On the phone, you can tap a word in the note text to jump there.
Long-press to go back, or open [[Tutorial Doc 3|Tutorial Doc 3: Continuous scrolling]].
`);

const continuous = pages(`
# Continuous scrolling
To read longer documents, turn on **Keep scrolling while I look up/down** on the phone. Then you will keep scrolling with a pause between pages while you look up or down.
`, `
## Practice
With "keep scrolling on" in the app, keep looking down, and pages keep scrolling. Look up to scroll back. With it off, look down, reset, then down again.  This page and the next are here to scroll through.
`, `
## Auto-scroll
**Start auto-scroll** on the phone turns pages on a timer, wherever you look. Tap the glasses to stop it.
`, `
## Finished
On the phone, **Hold glasses brightness** stops the display dimming; turn it off for automatic. **Hide tutorial** under the vault list hides these notes; **Imported files** brings them back.
Back to [[Tutorial Doc 1|Tutorial Doc 1: Start here]].
`);

export const TUTORIAL_NOTES = Object.freeze({
  [docPath(1)]: startHere,
  [docPath(2)]: linksAndBack,
  [docPath(3)]: continuous,
});
