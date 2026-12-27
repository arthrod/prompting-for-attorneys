# Prompting for attorneys

Ten short lessons on prompting techniques for lawyers. The hosted copy is
<https://prompting.arthur.law/>.

The overview is `GET /`. Each lesson is also a path (`/persona`, and the other nine slugs) and a hash (`#/persona`). The try-it box posts to `POST /api/complete`. Lesson text stays in `public/js/lessons.js`. This README does not repeat it.

## Try-it

The box posts to `POST /api/complete`, which calls the model through the `ModelGateway` of [playbook-generator-bun](https://github.com/arthrod/playbook-generator-bun), over a service binding. That Worker holds the OpenRouter key and the monthly budget, so this one has no secrets. `src/models.ts` lists the models; `public/js/app.js` lists the same ids and names, and `test/course.test.ts` checks that they match. A request without `model` uses the first one, and an unknown id returns 400. Neither prompts nor answers have a length limit, and an answer the model did not finish is reported as an error.

Limits, in `src/ratelimit.ts`: 10 tries per IP address per 10 minutes and 12 per minute overall, counted in each isolate's memory. The `TRY_IT` rate-limit binding adds a cap of 12 per minute per Cloudflare location. Prompts are not stored, and the log records the model and the token counts only. A success returns `{ text }`; a model failure returns 502 with `{ error }`. When the month's budget is spent, the box says so and returns 429.

The try-it box has a `Run alongside` selector (Weak / Strong / None). Loading the weak prompt pairs it with the strong one, loading the strong prompt pairs it with the weak one, and a custom prompt keeps whatever was picked. A paired run posts the two prompts one after the other and shows the two responses side by side (stacked under 900px). A `Model` selector offers DeepSeek V4.1 Flash (the default) and GPT-OSS-20B, and each run goes to the model picked. Each prompt is one run, shown in its own column; the note under the box counts them against the per-address limit.

Contact on the page goes to https://arthur.law/contact/. The header reads `arthur.law / Learn Prompting`: the first goes to https://arthur.law/, the second to the course overview. A− and A+ step the body text through 15, 16, 18, 20 and 22px (two clicks each way from 18px) and deepen in tone with each click; the choice persists in `localStorage`.

## Layout

```
index.html            shell
src/index.ts          Worker: /api/complete
src/models.ts         models the try-it box can call
src/ratelimit.ts      in-memory caps for try-it
src/page.ts           home and lesson HTML
scripts/build.ts      writes every page to dist/
public/               css, js and fonts, copied to dist/
```

`lessons.js` loads before `app.js`. Stylesheet order in `index.html` is the cascade order. `responsive.css` stays last. Fonts are served from `public/fonts/`.

## Lesson navigation

On desktop the lesson list has two modes, kept in `localStorage` (`asr-prompting-rail`). `mini`, the default, is a strip of numbered squares fixed in the left gutter outside the page column, so the article takes the full page width; hovering or focusing the strip opens it as a flyout, and `Pin` switches to `full`, the 240px list beside a 760px article. Under 900px the list is a sheet that opens from the `Lesson 01 / 10 ↑` button in the bottom bar; Escape, the backdrop or `↓` closes it. Done lessons carry a yellow square in every list; the header dots carry the same state, so no counter is repeated in the list.

## Check and deploy

```sh
bun install
bun run test
bun run typecheck
bun run dev      # http://localhost:8787, with real model calls
bun run deploy
```

Every page is written at build time, because Workers do not allow the course's lesson data to be evaluated at request time.
