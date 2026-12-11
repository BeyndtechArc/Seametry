import type { Metadata } from "next";
import { connection } from "next/server";
import { RouteAction, TextAction } from "@seametry/ui";
import { allAssets, banners, colours, descriptor, icons, kitArchive, lockups, marks, spacing, stackedLockups, svgFile, wordmarks } from "@/lib/brand-kit.mjs";
import { PublicShell, SectionHeading } from "../public-shell";
import { AssetSpecimen, ColourChip, kitFile } from "./specimens";
import styles from "./brand.module.css";

export const metadata: Metadata = {
  title: "Brand kit | Seametry",
  description: "The Seametry mark, lockup, wordmark, icons, colours and type, as SVG and PNG, with the rules for placing them.",
};

const fileCount = allAssets.reduce((count, asset) => count + 1 + asset.pngSizes.length, 0);

export default async function BrandPage() {
  await connection();

  return (
    <PublicShell>
      <header className={styles.hero}>
        <div className={styles.heroWords}>
          <h1>The Seametry brand kit.</h1>
          <p>
            The house mark, the name, its colours and its type, drawn from the same files this site
            uses. Every mark comes as SVG for print and scaling, and as PNG with a transparent ground.
          </p>
          <div className={styles.heroAction}>
            <RouteAction href={kitFile(kitArchive)} download icon="download">Download the brand kit</RouteAction>
            <span>{fileCount} files and a note on colour and space, in one zip</span>
          </div>
        </div>
        <div className={styles.heroPlates}>
          <div className={styles.plate} data-sm-theme="light">
            {/* eslint-disable-next-line @next/next/no-img-element -- next/image writes an inline style attribute, which this site's CSP refuses; an SVG needs none of its optimisation. */}
            <img src={kitFile(svgFile("lockup-black"))} alt="The Seametry lockup in black on the light ground" />
          </div>
          <div className={styles.plate} data-sm-theme="dark">
            {/* eslint-disable-next-line @next/next/no-img-element -- as above. */}
            <img src={kitFile(svgFile("lockup-white"))} alt="The Seametry lockup in white on the dark ground" />
          </div>
        </div>
      </header>

      <section className={styles.section} aria-labelledby="brand-banner">
        <SectionHeading index="01" title={["A banner, as a demonstration of the identity in use,", "with the measurements to make your own."]} />
        <p className={styles.sizeNote} id="brand-banner">
          The lockup in the two-green mark over a field of diamonds, 16 by 9 and opaque. The measured drawing states every
          proportion the banner is drawn from. PNG sizes are widths in pixels.
        </p>
        <div className={styles.banners}>
          {banners.map((asset) => <AssetSpecimen key={asset.id} asset={asset} shape="banner" sizeUnit="wide" />)}
        </div>
      </section>

      <section className={styles.section} aria-labelledby="brand-mark">
        <SectionHeading index="02" title={["One mark, three keys over three discs,", "in colour first, in one ink where colour cannot go."]} />
        <p className={styles.sizeNote} id="brand-mark">PNG sizes are the mark&apos;s height in pixels.</p>
        <div className={styles.specimens}>
          {marks.map((asset) => <AssetSpecimen key={asset.id} asset={asset} shape="mark" sizeUnit="tall" />)}
        </div>
      </section>

      <section className={styles.section} aria-labelledby="brand-lockup">
        <SectionHeading index="03" title={["The lockup sets the name over what it is, beside the mark,", "drawn as the site's own header draws it."]} />
        <p className={styles.sizeNote} id="brand-lockup">
          The lockup is the header&apos;s Brand mark drawn larger from the same values: the name in Sentient over {descriptor} in Switzer, low beside the mark.
          Lockups and wordmarks come in black and white only. Every word is outlined, so no font is needed to place a file. PNG sizes are widths in pixels.
        </p>
        <h3 className={styles.groupTitle}>Horizontal</h3>
        <div className={styles.specimens} data-shape="wide">
          {lockups.map((asset) => <AssetSpecimen key={asset.id} asset={asset} shape="wide" sizeUnit="wide" />)}
        </div>
        <h3 className={styles.groupTitle}>Stacked</h3>
        <div className={styles.specimens}>
          {stackedLockups.map((asset) => <AssetSpecimen key={asset.id} asset={asset} shape="tall" sizeUnit="wide" />)}
        </div>
        <h3 className={styles.groupTitle}>Wordmark</h3>
        <div className={styles.specimens} data-shape="wide">
          {wordmarks.map((asset) => <AssetSpecimen key={asset.id} asset={asset} shape="wide" sizeUnit="wide" />)}
        </div>
      </section>

      <section className={styles.section} aria-labelledby="brand-icons">
        <SectionHeading index="04" title={["A square slot takes the mark on a ground,", "the certificate or the touchstone, never cropped."]} />
        <p className={styles.sizeNote} id="brand-icons">PNG sizes are the square&apos;s edge in pixels. 400 fits an X or LinkedIn avatar.</p>
        <div className={styles.specimens}>
          {icons.map((asset) => <AssetSpecimen key={asset.id} asset={asset} shape="square" sizeUnit="square" />)}
        </div>
      </section>

      <section className={styles.section} aria-labelledby="brand-space">
        <SectionHeading index="05" title={["Give the mark a quarter of its height on every side,", "and never set it smaller than it reads."]} />
        <div className={styles.spaceGrid} id="brand-space">
          <figure className={styles.clearSpace} data-sm-theme="light">
            <div className={styles.clearSpaceBox}>
              {/* eslint-disable-next-line @next/next/no-img-element -- as above. */}
              <img src={kitFile(svgFile("lockup-black"))} alt="The lockup inside its clear space" />
            </div>
            <figcaption>The dashed line is the clear space: nothing else enters it, not text, not another mark, not the edge of the page.</figcaption>
          </figure>
          <dl className={styles.rules}>
            <div>
              <dt>Clear space</dt>
              <dd>One {spacing.clearSpaceOfMarkHeight === 4 ? "quarter" : `1/${spacing.clearSpaceOfMarkHeight}`} of the mark&apos;s height on every side, about the width of one disc.</dd>
            </div>
            <div>
              <dt>The mark, smallest</dt>
              <dd>{spacing.markMinimumPx}px tall on screen, {spacing.markMinimumMm}mm in print. Below that the keys close up; use the wordmark instead.</dd>
            </div>
            <div>
              <dt>The lockup, smallest</dt>
              <dd>{spacing.lockupMinimumPx}px wide on screen.</dd>
            </div>
          </dl>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="brand-colour">
        <SectionHeading index="06" title={["The mark's greens, its violet and its outline,", "set on the house's two grounds."]} />
        <ul className={styles.colours} id="brand-colour">
          {colours.map((colour) => <ColourChip key={colour.token} colour={colour} />)}
        </ul>
        <p className={styles.sizeNote}>No print reference is published. Match these values with your printer&apos;s own profile; a conversion made without one would be a figure nobody measured.</p>
      </section>

      <section className={styles.section} aria-labelledby="brand-type">
        <SectionHeading index="07" title={["Sentient sets the name and the figures,", "Switzer the words, Fragment Mono the addresses."]} />
        <div className={styles.typeGrid} id="brand-type">
          <article className={styles.typeSpecimen} data-face="display">
            <span>Sentient, from Fontshare</span>
            <p>Know what it&apos;s made of.</p>
            <small>The name, titles and figures. The wordmark is Sentient at regular weight, tracked a little tight.</small>
            <TextAction href="https://www.fontshare.com/fonts/sentient">Get Sentient</TextAction>
          </article>
          <article className={styles.typeSpecimen} data-face="ui">
            <span>Switzer, from Fontshare</span>
            <p>Strike, Melt, Claim, Hallmark.</p>
            <small>Everything a reader operates or scans: labels, body text, buttons.</small>
            <TextAction href="https://www.fontshare.com/fonts/switzer">Get Switzer</TextAction>
          </article>
          <article className={styles.typeSpecimen} data-face="digest">
            <span>Fragment Mono, from Google Fonts</span>
            <p>4vJ9JU1bJJE96FWSJKvHsmmFZjwQXW8UTQpLzMAnX1d</p>
            <small>Addresses, signatures and hashes, and nothing else. The address above is an example.</small>
            <TextAction href="https://fonts.google.com/specimen/Fragment+Mono">Get Fragment Mono</TextAction>
          </article>
        </div>
        <p className={styles.sizeNote}>The fonts are not in the kit. Their licences let each foundry give them out and let Seametry use them, so take them from the foundry, free, under its own terms.</p>
      </section>

      <section className={styles.section} aria-labelledby="brand-name">
        <SectionHeading index="08" title={["Seametry is one word with one capital,", "described in the house's own lines."]} />
        <div className={styles.nameGrid} id="brand-name">
          <dl className={styles.rules}>
            <div>
              <dt>Write</dt>
              <dd>Seametry</dd>
            </div>
            <div>
              <dt>Never</dt>
              <dd>SeaMetry, SEAMETRY, Sea Metry, seametry</dd>
            </div>
            <div>
              <dt>On X</dt>
              <dd>Seametry on X, at x.com/seametry_</dd>
            </div>
          </dl>
          <div className={styles.lines}>
            <figure>
              <figcaption>Five words</figcaption>
              <blockquote>Know what it&apos;s made of.</blockquote>
            </figure>
            <figure>
              <figcaption>One line</figcaption>
              <blockquote>Seametry strikes baskets of tokenized stocks, grades every claim inside them, and hallmarks every trade.</blockquote>
            </figure>
          </div>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="brand-use">
        <SectionHeading index="09" title={["Using the mark names Seametry,", "and does not by itself say Seametry endorses you."]} />
        <div className={styles.use} id="brand-use">
          <p>
            Use the mark and the name to refer to Seametry, to link to it, and to show an integration
            that exists. Using them does not by itself say Seametry endorses, sponsors or partners with
            anyone; say that only where Seametry has agreed it in writing.
          </p>
          <p>
            For a use this page does not cover, a co-branded piece, or a file in another format, write to
            the team before it is published.
          </p>
          <TextAction href="/feedback">Write to the team</TextAction>
        </div>
      </section>
    </PublicShell>
  );
}
