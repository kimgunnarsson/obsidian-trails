# Trails

An Obsidian plugin for thinking with your notes: walk from note to note along their links,
collect the passages that matter, and turn them into a new note.

It needs [Link Graph](https://github.com/kimgunnarsson/obsidian-link-graph), 0.0.5 or later.
Set **Type property** there, so that notes can be grouped by type.

## Explore

Choose **Explore the open note** from the ribbon or the command palette, or **Explore from this
note** from a note's menu. The linked notes are listed by type. Under each is the property the
link is made in, or the sentence it stands in.

- Select a note's name to go on to it. The arrow at the top goes back, and so does the trail
  beside it.
- Cmd/Ctrl-click a name, or select the page button, to open the note.
- **Explore its topics together** starts from the notes that a note is `about`, and lists what is
  linked with all of them. Choose **either** or **any of these** to see more.
- **Show what it shares with …** does the same with the note you are on and one in the list.
- Select a heading to fold a type away, or the button beside it to show only that type.
- Notes that are linked but not written yet can be explored too.

Some buttons show when the pointer is on their row. The same choices are in the right-click menu
of a note's name.

## Collect

The plus button puts a passage in the tray, with the note it was found in and the trail that led
there. Select it again to take the passage out. The tray stays until you empty it.

## Write

- **Insert in open note**, for all passages or from one passage's menu, adds quotes with links to the note you
  edited last, after the line the cursor is on.
- **Write new note** asks what you think, and creates a note with that as its title, the quotes under
  **Evidence**, and the notes they are from in a property.

The plugin writes in a note only when you select one of these. It never changes or removes text
that is there, and never replaces a note.

A quote that already names its source, as those inserted here do, is not offered again as a
passage of the note quoting it.

## Settings

- **Topic property**: `about` by default.
- **Folder for new notes** and **Template for new notes**: the template can use `{{title}}`,
  `{{date}}` and `{{time}}`, also with a format, as in `{{date:YYYY-MM-DD}}`.
- **Evidence property**: `sources` by default. Leave it empty to add only the quotes.

## Install

With [BRAT](https://github.com/TfTHacker/obsidian42-brat), add `kimgunnarsson/obsidian-trails`. By
hand, copy `main.js`, `manifest.json` and `styles.css` from a release to
`.obsidian/plugins/trails/` in the vault.

## Privacy

No network requests. Notes excluded in Link Graph are not listed and not read, but a passage can
mention one by name. The tray, with its passages, is saved in the plugin's `data.json`.

## Development

```bash
npm install
npm run build
npm run lint
npm test
```

## License

MIT. See [LICENSE](LICENSE).
