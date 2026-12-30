import { theme, tokens } from "@shared/tokens";

// The web's generated tokens, read as numbers and colours. Light is the
// default mode (SKILL.md); dark follows once the app has a mode control.
export const colors = theme.light;
/** The drawn screens: the first run and Today. Nothing operational uses these. */
export const engraving = theme.light.engraving;
export const space = tokens.space;
export const fontSize = tokens.font.size;
/** `soft` and `lip` are the soft button's corner and the width of the tray around it; the outer corner is their sum. */
export const radius = { ...tokens.radius, soft: 14, lip: 6 };
export const size = tokens.size;

/**
 * Sentient, Switzer and Fragment Mono are fetched for the web build and never
 * committed (clients/web/fonts/README.md). The app uses each family's system
 * fallback from the same token until those files are bundled for it.
 */
export const font = {
  display: "Georgia",
  ui: undefined,
  digest: "monospace",
  // The drawn screens carry the faces they were approved in. Sentient and
  // Switzer cannot be committed (clients/web/fonts/README.md), so Newsreader
  // and Inter Tight, both under the SIL Open Font License, stand in for them.
  drawn: "Newsreader-Title",
  drawnItalic: "Newsreader-TitleItalic",
  drawnLarge: "Newsreader-Display",
  drawnUi: "InterTight-Regular",
  drawnUiMedium: "InterTight-Medium",
  drawnDigest: "FragmentMono-Regular",
} as const;

/**
 * A line set tighter than its letters are tall. The phone clips a glyph at the
 * edge of its text box, so the box is given room and the room is taken back
 * outside it: the line keeps its place and nothing is cut.
 */
export const tight = (size: number, line: number) => {
  const room = Math.ceil(size * 0.16);
  const side = Math.ceil(size * 0.08);
  return { fontSize: size, lineHeight: line + 2 * room, marginVertical: -room, paddingHorizontal: side, marginHorizontal: -side } as const;
};

export const drawnFaces = {
  "Newsreader-Title": require("../assets/fonts/Newsreader-Title.ttf") as number,
  "Newsreader-TitleItalic": require("../assets/fonts/Newsreader-TitleItalic.ttf") as number,
  "Newsreader-Display": require("../assets/fonts/Newsreader-Display.ttf") as number,
  "InterTight-Regular": require("../assets/fonts/InterTight-Regular.ttf") as number,
  "InterTight-Medium": require("../assets/fonts/InterTight-Medium.ttf") as number,
  "FragmentMono-Regular": require("../assets/fonts/FragmentMono-Regular.ttf") as number,
};
