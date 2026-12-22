# Book gallery

A gallery of book covers I'm interested in. Click a cover to see the book's details and the link where I found it.

It's a static site (plain HTML, CSS and JavaScript, no build step) hosted on GitHub Pages.

## Privacy

The book list is private. The repository only holds `books.enc.json`, the list encrypted with a password
(PBKDF2-SHA256 with 600,000 rounds, then AES-256 with an HMAC check). The page asks for the password and decrypts
the list in the browser; "Remember on this device" keeps the derived key in that browser until you click **Lock**.
The readable `books.json` stays on my computer and is never committed (see `.gitignore`).

The password lives in the macOS Keychain. To set or change it:

```sh
security add-generic-password -U -a "$USER" -s book-gallery -w
```

After changing it, run `tools/publish.sh` so the list is re-encrypted with the new password.

## Adding books

**Permanently:** add the link to `books.json` (on this computer), then run `tools/publish.sh` to encrypt it and push:

```json
[
  { "url": "https://www.goodreads.com/book/show/186074.The_Name_of_the_Wind", "status": "Want to read" }
]
```

The title, author, cover, summary, year and genres are looked up automatically from
[Google Books](https://books.google.com) and [Open Library](https://openlibrary.org), using the ISBN or the words in the link.
If a link doesn't show which book it is, or the wrong book comes up, add a hint or override any field:

| Field    | Meaning                                              |
|----------|------------------------------------------------------|
| `url`    | Where the book comes from (required)                 |
| `title`  | Title; also used to search when the link is unclear  |
| `author` | Author                                               |
| `isbn`   | ISBN, the most reliable way to find the right book   |
| `subtitle`, `year`, `publisher`, `pages`, `format`, `price` | Shown in the details |
| `genres` | A list, e.g. `["Art", "Philosophy"]`                 |
| `description` | Summary, when none is found online              |
| `cover`  | Link to a cover image, to replace the automatic one  |
| `notes`  | My own notes, shown in the details                   |
| `status` | `Want to read`, `Reading` or `Read`                  |
| `lookup` | `false` to turn off the automatic lookup for this book |

**From the website:** paste a link into the box at the top. If the book can't be found automatically (common for
small publishers and shops that block lookups), a form opens to fill in the details by hand: on the shop page,
right-click the cover and choose *Copy image address*, paste it in, and paste the description. Any book's details
can be changed later with **Edit details**. Books added this way, details filled in, and status changes are saved
in that browser only. To keep them, click **Copy list for books.json** at the bottom of the page, paste it over
`books.json` and run `tools/publish.sh`.

## Running it locally

```sh
python3 -m http.server 8000
```

Then open http://localhost:8000. Opening `index.html` directly from the file system won't load `books.json`.
