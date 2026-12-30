import { connection } from "next/server";
import { DocsArticle, docsMetadata } from "../docs-article";

const slug = ["the-key"];

export const metadata = docsMetadata(slug);

/** The one docs page rendered per request: it states what devnet reports about the Hall's authority as it is read. */
export default async function TheKeyPage() {
  await connection();
  return <DocsArticle slug={slug} />;
}
