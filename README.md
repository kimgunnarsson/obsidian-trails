# Trails

An Obsidian plugin for thinking with your notes: walk from note to note along their links,
collect the passages that matter, and turn them into a new note.

It needs [Link Graph](https://github.com/kimgunnarsson/obsidian-link-graph), 0.0.5 or later.
Set **Type property** there, so that notes can be grouped by type.

## The desk

**Open the desk**, from the ribbon or the command palette, for a full page to think at:

- **On the left**, choose. It first lists your questions, those with most to read first, and then the
  notes to read about the one you chose: those it is linked with, those linked with all its topics,
  and suggestions.
- **In the middle**, read. What you think already comes first, by its title, and then what each note
  says about the subject. Choose a note to read it in full.
- **On the right**, write, in a note of your own in Obsidian's normal editor. **Add** puts a passage
  there with a link to its source: at the cursor, or last if you have not placed it.

The first time you select **Add**, you are asked what you think, and your answer becomes the title of
a new note. Use the button at the top right to write in another note instead.

The rest of this page is about the panel in the sidebar, for a quick look around a note.

## Start

Choose **Explore the open note** from the ribbon or the command palette, or **Explore from this
note** from a note's menu. The panel has three tabs.

## Linked

What the note is linked with, by type. Each note has one line that says why it is there: a sentence
with the link, or the property the link is made in. Select a note to see every reason and its
buttons:

- **Collect** saves a sentence or property for later.
- **Go here** makes that note the one you are looking at. The arrow at the top goes back.
- **Compare** shows what the two notes have in common.
- **Open note** opens it. So does Cmd/Ctrl-click on the name.

Notes that are linked but not written yet are listed too. If a note says what it is `about`, a button
at the top compares its topics.

## Suggested

Notes that are not linked with this one, but share at least two linked notes with it. Those that
share more, through properties and through notes with few links, come first.

- **Write about it** asks what connects the two. The gap goes in the note as its reason, not as
  evidence.
- **Dismiss** hides the pair, and so does writing about it. **Bring back** undoes that.

## Compare

What two or more notes have in common. If two notes share nothing useful, up to three ways between
them are shown, link by link. **Follow** goes along a way, so that you can go back step by step.

Notes with very many links, and those of some types, do not count as connections here or under
**Suggested**. The limits are in the settings. **Show anyway** lets them in once.

The menu at the top right has the rest: notes linked with either instead of both, one type at a
time, and earlier steps.

## Collected

What you saved, each with the note it is from. It stays until you remove it.

- **Write new note** asks what you think, and creates a note with that as its title, the quotes under
  **Evidence**, and the notes they are from in a property.
- **Insert in open note** adds the quotes, with links, to the note you edited last, after the line
  the cursor is on.

The plugin writes in a note only when you select one of these. It never changes or removes text
that is there, and never replaces a note. In a note made at the desk, **Add** also adds the source to
the evidence property.

A quote that already names its source, as those inserted here do, is not offered again as a
passage of the note quoting it.

## Settings

- **Notes to start from**: the type of note the desk lists, `question` by default.
- **Notes with a claim as title**: types of notes where you say what you think, `thought` by default.
- **Topic property**: `about` by default.
- **Folder for new notes** and **Template for new notes**: the template can use `{{title}}`,
  `{{date}}` and `{{time}}`, also with a format, as in `{{date:YYYY-MM-DD}}`.
- **Evidence property**: `sources` by default. Leave it empty to add only the quotes.

## Install

With [BRAT](https://github.com/TfTHacker/obsidian42-brat), add `kimgunnarsson/obsidian-trails`. By
hand, copy `main.js`, `manifest.json` and `styles.css` from a release to
`.obsidian/plugins/trails/` in the vault.

- **Types that do not connect notes**: `report` by default. Such notes make everything they list
  look related.
- **Most links of a connecting note**: 40 by default.

## Privacy

No network requests. Notes excluded in Link Graph are not listed and not read, but a passage can
mention one by name. What you collected and the pairs you dismissed are saved in the plugin's `data.json`.

## Development

```bash
npm install
npm run build
npm run lint
npm test
```

## License

MIT. See [LICENSE](LICENSE).
