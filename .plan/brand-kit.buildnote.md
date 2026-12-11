Surface:     Public site (clients/web), on the PublicShell beside /thesis.
Template:    new. No brand or press template exists in patterns.md. Composed
             from the public page's own parts (story hero, Section heading,
             Register footer) and two new contracts added to components.md
             first: Asset specimen and Colour chip.
Question:    Can a partner take the Seametry mark, lockup, colours and type
             from one page, in the format their tool needs, and place them
             the way the house places them?
Sections:    Hero: what is this page, and where is everything at once
             (the one Key: Download the brand kit, a zip of every file),
             with the banner beside the words as the page's picture.
             01 The mark: which mark file do I use on my ground?
             02 The lockup: how do the mark, the name and what it is sit
                together, horizontal and stacked, and the wordmark alone?
             03 Icons and banner: what goes in a square avatar or app
                slot, and on a cover slide or a page header?
             04 Space and size: how much room and how small?
             05 Colour: which values reproduce the mark?
             06 Type: which faces set the name and the words, and where
                do I get them?
             07 The name: how is Seametry written and described?
             08 Using the mark: what does using it say, and who do I ask?
             (A misuse section was built and removed at Storm's request, 11
             December 2026.)
Components:  Section heading (public-shell.tsx), Route action as the Key
             (one per view), Text action for each file link, Asset specimen
             (new), Colour chip (new), Register footer (gains Brand kit).
Data:        Every file is drawn at build time by
             clients/web/scripts/brand-kit.mjs from public/logo.svg, the
             Sentient variable font at weight 400, and the brand colours in
             seametry.tokens.json. The page and the generator read one
             catalogue (src/lib/brand-kit.mjs), so the page offers only files
             the build drew. Colour values on the page come from the
             generated tokens module, never a literal.
States:      default: the page as built. loading: none, the page is server
             rendered and the files are static. empty: not reachable, the
             catalogue is a fixed list. stale: not applicable, nothing on the
             page is an observation. unavailable: a missing file is a failed
             build, because prebuild runs the generator with && and the
             Playwright test requests every file the page links. error: the
             generator exits non-zero, naming the file or colour it refused
             (for example a logo.svg colour that is not a brand token).
Ceremony:    none.
Names:       Brand kit, the house mark, the lockup, the wordmark, Colour,
             Black, White, the certificate (light ground), the touchstone
             (dark ground), from BRAND_AND_WORLD.md section 8.
Assumptions: 1. Clear space is one quarter of the mark's height on every
             side, about one disc, and the minimum sizes are 32px tall on
             screen and 10mm in print for the mark, 120px wide for the
             lockup. No document set these; they are offered for Storm to
             confirm or change in the catalogue.
             2. The lockup's name is Sentient at weight 400 with the title
             tracking, the weight the Brand mark sets it in, over the
             descriptor "Open-AP ETF" in Switzer 500, the words the Brand
             mark sets under the name (Storm asked for the descriptor, 11
             December 2026). Both are outlined so a partner needs no font.
             The horizontal lockup is the header's Brand mark drawn larger
             from the same token values and stylesheet multipliers, with each
             line's baseline placed from the fonts' typo metrics as Chromium
             places it, so it cannot differ from the nav (Storm, 11 December
             2026, after a justified descriptor read differently from it).
             Lockups, stacked lockups and wordmarks come in black and white
             only (Storm, 11 December 2026); the mark keeps its colour
             version, and the icons stay in colour for avatars. The ITF Free Font License section 01
             permits wordmarks and vector files made with the font; the font
             files themselves are never offered.
             3. Mono marks cut the drawing's outlines out as transparent
             lines rather than filling them, so the parts stay separate in
             one ink on any ground.
             4. Black is the drawing's own outline black, white is pure
             white: partners place these on grounds the house does not
             control, so the interface's off-black and bone are not used.
             5. No print colour (CMYK, Pantone) is published. A conversion
             without a printer's profile would be a figure nobody measured.
             6. Colour chips show the green as a specimen of the mark, not a
             touchable thing; they are chip sized, the size provenance blue
             is allowed, so no green surface is larger than a chip.
             7. Artwork.png and the X banner are campaign images, not the
             identity, and are left out of the kit. The kit's own banner is
             drawn from Storm's sketch of 11 December 2026: the house lockup
             on the touchstone with the mark in two greens and no outline
             (scale.touch.200 for the body, brand.green for the bands),
             the name in dark text.primary, the descriptor in
             text.tertiary, and a field of brand-green diamonds across the
             lower 37 percent that breaks into gaps as it rises, plus a two
             row strip at the top right. The gaps come from a seeded
             generator, so every build draws the same file. Each diamond is
             8px across at 1920 wide, so no green area is larger than a
             chip.
             8. The generated files are not committed: the build draws them,
             as it fetches the fonts, so the files cannot drift from
             logo.svg or the tokens.
