// Built-in tutorial notes, shown as a folder in the vault until hidden.
// Each <!-- pagebreak --> starts a new glasses page, so every page is one
// short, self-contained step and practice links share a page. Check page fit
// with a wider font: SIM_CHAR_WIDTH=13 in test/host_sim.c. Keep the
// wording in step with what the reader does; test/render.test.mjs checks that
// every link resolves within this folder.

export const TUTORIAL_FOLDER = 'MD Reader Tutorial';
export const TUTORIAL_START = `${TUTORIAL_FOLDER}/1 Start here.md`;

const BREAK = '\n<!-- pagebreak -->\n';
const pages = (...parts) => `${parts.map((part) => part.trim()).join(`\n${BREAK}\n`)}\n`;

// Rule for this text: every action that changes something sits on the same
// page as how to undo it. A page the reader cannot see (display off, a note
// left behind) is no help.
// Ten pages in all: 4 + 2 + 4.
const startHere = pages(`
# Start here
To turn the page, look down a little and hold it, then look back up. To go back a page, look up the same way. Try it now.
`, `
## The tilt guide
The square on the right is your head. A page turns once it is fully past a tick; an arrow shows which way it went.
One tap pauses head scrolling; tap again to resume. To recentre, tap, wait a second, then tap again.
`, `
## Display and links
Shaking "no" turns the display off. Nod or press a button to turn it on, then look ahead while it recentres.
Turn your head right or left to box a link. Nod once to open it, long-press to come back.
`, `
## Practice
Box one of these and nod to open it. Long-press to come back. (With nothing to come back to, a long press counts down to exit: let go to cancel.)
- [[2 Links and going back|Links and going back]]
- [[3 Continuous scrolling|Continuous scrolling]]
`);

const linksAndBack = pages(`
# Links and going back
Box one, nod to open it, long-press to come back:
- [[1 Start here|Start here]]
- [[1 Start here#The tilt guide|The tilt guide]]
- [[3 Continuous scrolling|Continuous scrolling]]
`, `
## Good to know
After a link opens, pages wait 2 seconds, so the end of your nod does not turn one. On the phone, tap a word in the note text to jump there.
Long-press to go back, or open [[3 Continuous scrolling|Continuous scrolling]].
`);

const continuous = pages(`
# Continuous scrolling
On the phone, under Head control, turn on **Keep scrolling while I look up/down** and set **Pause between pages**. Then hold a look down to keep paging; come back to level to stop. Turn it off for one page per look.
`, `
## Practice
Hold your look down and pages keep coming, one per pause. Hold it up to scroll back. This page and the next are here to scroll through.
`, `
## Auto-scroll
**Start auto-scroll** on the phone turns pages on a timer, wherever you look. Tap the glasses to stop it.
`, `
## Finished
On the phone, **Hold glasses brightness** stops the display dimming; turn it off for automatic. **Hide tutorial** under the vault list hides these notes; **Imported files** brings them back.
Back to [[1 Start here|Start here]].
`);

export const TUTORIAL_NOTES = Object.freeze({
  [TUTORIAL_START]: startHere,
  [`${TUTORIAL_FOLDER}/2 Links and going back.md`]: linksAndBack,
  [`${TUTORIAL_FOLDER}/3 Continuous scrolling.md`]: continuous,
});
