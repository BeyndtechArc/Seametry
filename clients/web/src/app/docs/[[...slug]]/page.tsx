import { source } from "@/lib/docs/source";
import { DocsArticle, docsMetadata } from "../docs-article";

type Params = { params: Promise<{ slug?: string[] }> };

// Every docs page is built once. An address outside this list gets the built
// 404 instead of a render. The Key has its own file, because it reads devnet.
export const dynamicParams = false;

export function generateStaticParams() {
  return source.generateParams().filter(({ slug }) => slug.join("/") !== "the-key");
}

export async function generateMetadata({ params }: Params) {
  return docsMetadata((await params).slug);
}

export default async function DocsPage({ params }: Params) {
  return <DocsArticle slug={(await params).slug} />;
}
