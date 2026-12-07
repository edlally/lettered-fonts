# Ring studio — Next.js site

A shop where customers design a procedural ring, watch it change live, and buy it. **Lettered** (rings built from the letters themselves) is the first ring type; the code is organised so more can be added.

- **The page is the studio.** The path-traced ring fills the window; a frosted panel floats on the right (a bottom sheet on phones), with the softlabs logo and the bag top right. The chevron beside the tabs tucks the panel away: the ring re-centres and a small *Customise* pill with the price brings it back (under the logo on a computer, bottom centre on a phone); closing a part's card brings it back too. The *Studio* surface is a bright white set with soft light and a glossy floor; three circles in the top-left corner pick the studio colour (Studio, Onyx, Blush), with a quiet "Rendering" counter just under them while the ring renders.
- **Edit the ring itself.** Hover the lettering or the back band to see it outlined; click the letters and type straight onto the ring; click a part for its options (the card glides to wherever it doesn't cover the ring); drag the up/down arrows to change the band width or a connector's height.
- **Bars and connectors.** Thin joints always get a bar inside the ring automatically (the back band counts as a letter for this; there is no switch for it). Hover any bar, click it and choose *Remove* (or press Delete); Strength › Supports then offers *Restore removed bars*. *Add connector* (on the Lettering card, or Strength › Supports) only works in an open gap, where the two letters don't already hold together by their shape or through an automatic bar: it shows two dashed lines where the bar would land, a click places it, its arrows move it up or down, and Delete removes it. A gap can take several, e.g. one near the top and one near the bottom, kept at least 0.5 mm apart. It also works inside a letter, between two strokes where the space is open to the ring's edge (the arms of a V or U, under an R's bowl), again more than one (top and lower down); never in a space closed by the letter itself (inside an O or an A's triangle). Connectors are managed on the ring (there is no list in the panel). Bars are 1 mm tall by 1 mm deep (half the letter depth on deep letters). On a phone, tapping a bar or connector opens its card at the top of the sheet.
- **Every option straight away.** The panel opens with every option in three tabs (the guided introduction was removed): Design (word, then metal right under it, then repeat, *Mark the seams*, letter height, ring size), Strength (letter depth, stress colours under a chosen force, supports, letter connectors), Proportions (letter height, band width, band depth, *Fit band to letters*). The studio colour is picked with the three circles top left. Clicking the letters opens the Lettering card: the word in a field as well, the metal right under it, sizes, *Mark the seams*, *Add connector*.
- **Metals.** Picked in two steps: the colour (silver first, then yellow, white and rose gold and platinum; the page still opens on 18ct yellow gold, with the word SOFT at 5 mm letter height), then the grade: 9, 14, 18 or 22 ct yellow gold; 9 or 18 ct white and rose gold; sterling or tarnish-resistant silver. Black steel was dropped (old links with it open the default design instead).
- **Camera.** Focus is always on the ring, with no lag. Zooming and the card's slide are short, so the render starts sharpening again quickly; the fisheye switch still morphs smoothly.
- **Purchase path.** A live price, *Add to bag*, a bag that persists in the browser, and Checkout. **In this prebuild, Checkout downloads each ring in the bag as a watertight STL file at its chosen size** (no payment; the Share & 3D file section was removed from the panel). The Stripe checkout is still in the code: set `CHECKOUT_MODE` to `'stripe'` in `lib/site.ts` when payments are ready. The ring size can be picked in the Design tab (each option shows UK, EU and US sizes and the inside diameter in mm, for anyone who doesn't know their size) or under each ring in the bag (UK with the diameter; EU and US shown for the chosen one); checkout waits until every ring has one. The server re-validates and re-prices every design before payment.

## See it live on your computer (one-time setup)

You need [Git](https://git-scm.com/downloads) and [Node.js](https://nodejs.org) 20.9 or newer. Then, once:

```bash
git clone https://github.com/edlally/lettered.git
cd lettered
npm install
npm run live
```

Open http://localhost:3000 and leave the terminal running. `npm run live` checks GitHub every 20 seconds: when a new version is pushed, it pulls it (installing new packages if needed) and the open page updates by itself. Stop it with Ctrl+C; next time just `cd lettered` and `npm run live` again.

## Going back to an earlier version

Every version is a commit. Use the commit code to go back (the tags exist in the original working copy only; GitHub did not accept them):

| Commit | Tag | What it is |
|---|---|---|
| `d131fcd` | `v0-original` | your original single-file upload |
| `4236ec4` | `v1-nextjs` | the configurator wrapped in Next.js |
| `eebdaa5` | `v2-no-street` | street scene and cutscene removed |
| `7833d1b` | `v3-shop` | the shop site: floating panel, guided steps, bag, checkout |
| `d0ce913` | `v4-fisheye` | fisheye lens |
| `5191067` | `v5-3d-editing` | editing the ring in 3D, textured floor |
| `3ff7316` | `v6-guide-editing` | 3D editing from the first guided step |
| `b5163f5` | | UI overhaul: guide ending in a review, tabbed panel, view bar |
| `82b24db` | | Strength tab, faster stress preview, band-width gumball, Block lettering only |
| `b8dd3ac` | | connectors, UK sizes in the bag, autofocus, part card keeps clear of the ring (HDRI lighting was added and then removed at the owner's request) |
| `25c6312` | | instant focus, quicker zoom, connectors only in open gaps, removable automatic bars, the band treated like a letter for bars |
| `330d94c` | | connectors inside letters (open spaces only) |
| `85e9f52` | | Rotate and Reset view removed |
| `291a4a9` | | guided introduction removed: the full panel shows at once |
| `d1739b0` | | automatic bars from a stress check, arrows on every bar, band slot-in option, matte studio floor |
| `43769e3` | | polish: minimisable panel, gold carats and tarnish-resistant silver, size picker with diameters, several connectors per gap, 1 mm bars, tidier phone layout |
| `cdbe007` | | bright white studio (after your reference photo), panel comes back when a part card closes, rendering indicator top left, EU/US sizes in the size list |
| `265642f` | | prebuild checkout downloads the STL; Share & 3D file section and several hint texts removed |
| `cb4499d` | | the Lettering / Band card moves further from the ring as you zoom out, for balance |
| `4b2d9a9` | | the Lettering / Band card prefers the left of the screen |
| `4ff1e04` | | one at a time: the Lettering / Band card tucks the panel away, closing it brings the panel back |
| `8461def` | | silver first in the metal colours (the page still opens on 18ct yellow gold) |
| `4866df4` | | size note shortened in the Design tab |
| `b70586c` | | no size note before a size is chosen |
| `c015f17` | | no "thin joints are reinforced" note and no Supports heading in the Strength tab; "Letter connectors" label in black; band toggle renamed "Fit band to letters" |
| `77be397` | | shorter connector tool hint |
| `6cf34d3` | | Fit band to letters on by default |
| `2f564a7` | | connector fixes: closing a card ends the connector tool (no stuck blocked cursor); a bar can go after an L (or anywhere) even where an automatic bar sits, and pointing into a gap's open space picks that gap |
| `bcdc39e`, `274fcd6` | | Proportions tab; letter height in Design too, letter depth in Strength; the Studio tab replaced by three studio-colour circles top left, under the rendering counter while it shows |
| `2000968` | | the Softlabs logo top right (your grey on the dark scene, lighter on the light ones) |
| `61d7747` | | the page opens on SOFT at 5 mm letter height |
| `452e8bd` | | new lower-case softlabs logo: bright on the black studio, the opposite (near black) on the white one |
| `403f07a` | | focus follows the zoom (the front of the ring sharp close up, the rest still soft); Band depth back in the Proportions tab |
| `f5a11ec` | | quick, smooth switch between the Standard and Fisheye lenses |
| `6d8d4cc` | | metal choice right under the word field (Design tab, phone sheet, Lettering card) |
| `c1de96d` | | logo a lighter grey on the white and rose studios; the rendering counter under the studio colour circles |
| `377441b` | | logo back to near black on the white and rose studios (the counter stays under the circles) |
| `a28dc42` | | browser tab title just "softlabs" |
| `af56e34` | | no meta description (link previews show only the title) |
| `ccfe1cb` | | Italic lettering style (lower case); lighter rendering (adaptive sampling, paced GPU) |
| `e13fb97` | | bars in any gap that isn't closed, and a bar where the word closes the ring (reverted by `adec3b2`) |
| `adec3b2` | | the change above undone |
| latest `main` | | bars you place can go in any gap that isn't closed, solid joints too, and side by side inside one letter (both spaces of an m, three in a W), upper and lower case; a word that goes all the way round gets an automatic bar where its last letter meets its first |

To look at an old version: stop the site (Ctrl+C), run `git switch --detach d0ce913` (any commit code above), then `npm install` and `npm run dev`. To come back: `git switch main`, then `npm run live`. To undo a change for good, ask Claude to revert it (or run `git revert <commit>`); history is never lost. The full list: `git log --oneline`, or the Commits page on GitHub.

## Run it

```bash
npm install
npm run dev            # http://localhost:3000, live reload (ring-engine changes are rebuilt and hot-swapped)
npm run live           # the same, and it pulls new versions from GitHub every 20 s
npm run build          # production build (what Vercel runs)
npm start              # serve the production build
npm run build:static   # static preview export in out/ (no server: checkout switched off)
npm run build:artifact # out/ repackaged into artifact/ for the Claude artifact preview
npm run engine:watch   # rebuild engines/<id>/ into public/engines/ on change (then reload the browser)
```

Node ≥ 20.9. Everything 3D runs on the visitor's device (WebGL2), so the server only serves pages and handles checkout.

## Go live: what to set

| What | Where | Now |
|---|---|---|
| Prices | `lib/rings/lettered.ts` → `PRICING.ratePerGramGBP` (one rate per metal id: `yellow9`, `yellow14`, `yellow18`, `yellow22`, `white9`, `white18`, `rose9`, `rose18`, `platinum`, `silver`, `silver-tr`) | **guesses** (base £145 + metal weight × rate; 18 ct yellow £76/g, 9 ct £39/g, platinum £44/g, silver £1.90/g …). The weight is measured on the ring as drawn (size N until a size is picked) and scaled with the band's circumference when the size changes in the bag (an estimate). Densities per metal: `METALS` in the same file |
| Stripe | env `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`; webhook → `/api/stripe/webhook` (`checkout.session.completed`) | not set: checkout answers "Payments are not connected yet." |
| Site origin for Stripe return URLs | env `SITE_URL` (optional) | taken from the request |
| Shipping countries | `lib/site.ts` → `shipsTo` | `['GB']` |
| Brand name | `lib/site.ts` → `name` (page titles) | `softlabs`: the browser tab reads just "softlabs" on the ring pages, "Thank you · softlabs" after checkout |
| Logo | `public/brand/softlabs-wordmark.png` (the letters, as an alpha mask), `components/site/Logo.tsx`, colours in `.logo-mark` (`app/globals.css`) | **softlabs** (lower case), top right: bright grey on the dark Onyx scene, near black on Studio and Blush |

Orders: each Stripe line item and the session metadata carry the ring id, version and full design, so any order can be reopened exactly (`?d=` links, `lib/share.ts`) and its STL regenerated. `lib/orders.ts` is called for every paid checkout and currently only logs. That is the place for the database, STL storage and emails.

## How it is organised

```
app/                          pages: / (featured ring), /rings/[slug], /checkout/success; api/ (server builds only: *.api.ts)
components/configurator/      shared studio shell: canvas, engine bridge, panel, price, add to bag
components/rings/lettered/    Lettered's panel
components/ui, site, bag      controls, header (logo + bag), bag drawer
lib/rings/                    registry + one definition per ring type: options, zod schema, describe, price, volume bounds
lib/studio.ts                 studio surfaces, lenses and poses shared by every ring
engines/lettered/             the Lettered engine (headless; see engines/lettered/HANDOFF.md)
```

**Add a ring type:** write its engine in `engines/<id>/` (same `mount`/`set`/events contract, HANDOFF §10), a definition in `lib/rings/<id>.ts`, a panel in `components/rings/<id>/`, then register it in `lib/rings/registry.ts` and `components/configurator/panels.ts`. It is served at `/rings/<id>`; set `FEATURED_RING` to change the home page.

The engines are served unbundled from `public/engines/` (the STL worker is built from `Function.toString()`, which a minifier would break); `scripts/build-engine.mjs` assembles them before every `dev`/`build`.

## Hosting

- **Preview (current):** the static build is published as a private Claude artifact (slug `0287cf2e-29d3-4678-88ce-c4956fbc21ed`). Checkout is switched off there. To update: `npm run build:artifact`, then republish every file in `artifact/`.
- **Live:** any Node host. On Vercel, import the repo, keep the defaults and add the environment variables above.
