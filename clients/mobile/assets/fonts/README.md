# Fonts on the drawn screens

Newsreader, Inter Tight and Fragment Mono, all under the SIL Open Font License
1.1 (`OFL.txt`). Newsreader and Inter Tight stand in for Sentient and Switzer,
which cannot be committed here (`clients/web/fonts/README.md`).

- `Newsreader-Title.ttf`, `Newsreader-TitleItalic.ttf`: Newsreader at weight 330
  and optical size 44, for titles and readings. `Newsreader-Display.ttf`: weight
  300 and optical size 72, for the largest figure and Today's one big word.
  Copyright 2020 The Newsreader Project Authors
  (https://github.com/productiontype/Newsreader)
- `InterTight-Regular.ttf`, `InterTight-Medium.ttf`: Inter Tight at weights 400
  and 550. Copyright 2022 The Inter Project Authors
  (https://github.com/rsms/inter-tight)
- `FragmentMono-Regular.ttf`: Copyright 2022 The Fragment-Mono Project Authors
  (https://github.com/weiweihuanghuang/fragment-mono)

Each was cut from the published variable font to one style, because React
Native does not set variable axes the same way on both platforms.
