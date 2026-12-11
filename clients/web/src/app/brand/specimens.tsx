import { theme, tokens } from "@seametry/ui/tokens";
import { kitPath, pngFile, svgFile, type KitAsset, type KitColour } from "@/lib/brand-kit.mjs";
import styles from "./brand.module.css";

export const kitFile = (name: string) => `${kitPath}/${name}`;

const sizeWords = { tall: "tall", wide: "wide", square: "square" } as const;

/**
 * components.md, Asset specimen: one file family previewed on the ground it
 * is made for, named, with what it is for and a link to every file.
 */
export function AssetSpecimen({ asset, shape, sizeUnit }: { asset: KitAsset; shape: "mark" | "tall" | "wide" | "square" | "banner"; sizeUnit: keyof typeof sizeWords }) {
  const files = [
    { label: "SVG", href: kitFile(svgFile(asset.id)), name: `${asset.name}, SVG` },
    ...asset.pngSizes.map((size) => ({ label: `PNG ${size}`, href: kitFile(pngFile(asset.id, size)), name: `${asset.name}, PNG ${size} pixels ${sizeWords[sizeUnit]}` })),
  ];
  return (
    <article className={styles.specimen} data-testid="asset-specimen">
      <div className={styles.preview} data-sm-theme={asset.ground} data-shape={shape}>
        {/* eslint-disable-next-line @next/next/no-img-element -- next/image writes an inline style attribute, which this site's CSP refuses; an SVG needs none of its optimisation. */}
        <img src={kitFile(svgFile(asset.id))} alt="" />
      </div>
      <h3>{asset.name}</h3>
      <p>{asset.use}</p>
      <ul className={styles.files} aria-label={`${asset.name} files`}>
        {files.map((file) => (
          <li key={file.href}>
            <a href={file.href} download aria-label={`Download ${file.name}`}>{file.label}</a>
          </li>
        ))}
      </ul>
    </article>
  );
}

function tokenValue(path: string) {
  let node: unknown = { theme, ...tokens };
  for (const key of path.split(".")) node = typeof node === "object" && node !== null ? (node as Record<string, unknown>)[key] : undefined;
  if (typeof node !== "string") throw new Error(`Brand kit colour ${path} is not a colour token in @seametry/ui/tokens; check src/lib/brand-kit.mjs against seametry.tokens.json.`);
  return node.toUpperCase();
}

function rgbOf(hex: string) {
  return [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16)).join(" ");
}

/**
 * components.md, Colour chip: a chip of the colour, never larger than a
 * chip, with its name, its job, and its value as HEX and RGB, each value
 * read from the token that holds it.
 */
export function ColourChip({ colour }: { colour: KitColour }) {
  const hex = tokenValue(colour.token);
  return (
    <li className={styles.colour}>
      <svg className={styles.chip} viewBox="0 0 1 1" aria-hidden="true">
        <rect width="1" height="1" fill={hex} />
      </svg>
      <b>{colour.name}</b>
      <span>{colour.job}</span>
      <dl>
        <div>
          <dt>HEX</dt>
          <dd>{hex}</dd>
        </div>
        <div>
          <dt>RGB</dt>
          <dd>{rgbOf(hex)}</dd>
        </div>
      </dl>
    </li>
  );
}
