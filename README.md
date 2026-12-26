# roy-shubhajit.github.io

Personal academic site of Shubhajit Roy. Plain HTML, CSS and JavaScript with no
build step: edit a file, push, and GitHub Pages serves it.

## Files

| File | What it holds |
|---|---|
| `index.html` | Intro and recent updates |
| `publications.html` | One `<article class="publication">` per paper, some with an interactive demo |
| `projects.html`, `roles.html`, `cv.html` | Page content, written directly in the HTML |
| `photos.html` | Photo albums, one `<section class="album">` per event |
| `updates.html` | Full list of updates, filled in by `script.js` |
| `script.js` | Navigation, theme, and the list of updates |
| `explorables.js` | The interactive demos on the publications page |
| `style.css` | All styling. Colours are variables at the top of the file |
| `CV.pdf`, `slides/`, `images/`, `fonts/` | Assets |

## Common edits

**Add an update.** In `script.js`, copy an entry in `getUpdates()` and change it.
The home page shows the six newest. `type` is one of `publication`, `event`,
`service`, `teaching`, `experience`, `project` or `award`, and picks the icon.

**Add a paper.** Copy an `<article class="card publication">` in
`publications.html` and give it a new `id`. Add the matching row to the
Publications section of `cv.html`, then an update that links to
`publications.html#<id>`.

**Add a demo to a paper.** Copy a `<details class="demo">` in `publications.html`,
give it a new `id` and `data-demo`, then write the matching function in
`explorables.js` and add it to `demos`.

**Add photos.** This shrinks the photos, removes their metadata (including GPS
location), and prints the lines to paste into an album in `photos.html`. Describe
each photo in its `alt`, which is also its caption. Needs a Mac.

```bash
tools/add-photos.sh wsdm-2026 ~/Desktop/boise/*.HEIC
```

**Add a role, event or award.** Copy an `<li class="entry">` in `roles.html` or
`cv.html`. Newest goes first.

**After changing `style.css`, `script.js` or `explorables.js`**, raise the `?v=`
number on their links in every HTML page, or returning visitors keep the old copy:

```bash
sed -i '' 's/?v=17/?v=18/g' *.html
```

## Preview locally

```bash
python3 -m http.server 8000
```

Then open <http://localhost:8000>.

## Keep `profile-photo.jpeg`

No page here uses it, but another website links to
https://roy-shubhajit.github.io/profile-photo.jpeg, so deleting or renaming it
breaks the picture there.
