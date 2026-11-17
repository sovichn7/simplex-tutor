# Hand-off checklist

Use this to take over Simplex Tutor. Work through it using only this repository and the README.
If you get stuck, write down where and why under **Notes** at the bottom. That tells us what to fix.

You need [Node.js](https://nodejs.org/) 20.19 or newer.

## 1. Run it

- [ ] Get the code (clone the repository or unzip it).
- [ ] In the project folder, run `npm install`, then `npm run dev`.
- [ ] Open the address it prints. A practice problem appears.

## 2. Check it

- [ ] Run `npm test`. Every test passes.
- [ ] Run `npm run build`. It finishes and creates a `dist` folder.

## 3. Change something

- [ ] In `src/engine/tutor.ts`, find the text that starts with "Pick the variable that should enter"
      and reword it.
- [ ] With `npm run dev` running, choose an entering variable in the app. Your new text shows.
- [ ] Run `npm test` again. Everything still passes.

## 4. Put your own copy online

Do one of these:

- [ ] **Netlify:** sign in at netlify.com with GitHub, import this repository, and click Deploy.
- [ ] **Any web server:** run `npm run build` and upload everything in `dist`.

Then:

- [ ] Open your link on a computer and work one problem to the end.
- [ ] Open your link on a phone. The page fits and the tableau scrolls sideways if it's too wide.

## Notes

Write down anything that was confusing or didn't work, and how long the whole thing took.

-
