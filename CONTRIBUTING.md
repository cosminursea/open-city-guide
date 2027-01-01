# Contributing

Thank you for helping. For anything bigger than a fix, open an issue first so we can agree on the shape of it.

```bash
npm install
npm run dev
npm test && npm run build     # both must pass
```

## Good places to start

- **A country's public holidays:** add it to `RULES` in `src/lib/holidays.ts`, marking the days when shops really close. Link a source in the pull request.
- **A country's shopping notes:** `src/data/practical.json`, with an official source.
- **A landmark:** `src/lib/landmarks.ts`. The house style is at the top of the file. Draw it yourself.

## Ground rules

- Keep it general. Names, addresses and choices that belong to one guide go in `src/data/`, not in code.
- An empty or missing field must never break the build. Give it a default.
- Sample shops stay invented. Don't add real businesses, or photos you didn't make.
- Never commit keys or passwords.
- Pages must work with a keyboard and a screen reader, and on a phone.

By contributing you agree that your work is released under the MIT licence.
