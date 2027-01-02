# Paisa guide

A phone-first guide to a private, offline personal finance app. All names and figures in it are invented.

- `content/`: one HTML fragment per chapter, named `NN-name.html` (it becomes `name.html`)
- `img/`: pictures
- `static/`: search, menu and the offline service worker
- `style.css`: the look
- `build.py`: checks the chapters and builds the site into `docs/`, which GitHub Pages serves

## Build

    pip install Pillow==12.1.1
    python build.py

`docs/` is deleted and written again, so never edit it by hand. Commit it with your change.

The build fails on dead links or anchors, missing pictures, duplicate ids or routes, unbalanced tags,
and pages missing from the navigation (`GROUPS` in `build.py`) or from the search index.

## Add a page

Put a file in `content/` that starts with `<!-- title: … | summary: … -->`, give every `h2` an `id`,
and list its name in `GROUPS`.

## Test

    npm ci
    npx playwright install chromium webkit
    npm test

GitHub Actions builds, checks that `docs/` is up to date and runs the tests on every push.
Pushing to `main` publishes the site.
