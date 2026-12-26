import { Asset } from "expo-asset";
import type { Plate, Plates } from "./press";

// The drawings a shader cannot make itself. The hand is modelled once and
// stored as depth and light; the shader engraves it fresh at every size.
const first = {
  hand: require("../../assets/engraving/hand-a.png") as number,
  handEdges: require("../../assets/engraving/hand-b.png") as number,
  certificate: require("../../assets/engraving/certificate.png") as number,
  weights: require("../../assets/engraving/weights.png") as number,
};
const later = {
  lift: require("../../assets/engraving/lift-a.png") as number,
  liftEdges: require("../../assets/engraving/lift-b.png") as number,
};

async function develop(module: number): Promise<Plate> {
  const asset = await Asset.fromModule(module).downloadAsync();
  if (process.env.EXPO_OS !== "web") return { source: asset, width: asset.width ?? 0, height: asset.height ?? 0 };
  // A browser would colour-manage these, and they are measurements, not colours.
  const blob = await (await fetch(asset.localUri ?? asset.uri)).blob();
  const source = await createImageBitmap(blob, { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  return { source, width: source.width, height: source.height };
}

const developAll = async (modules: Record<string, number>): Promise<Plates> =>
  Object.fromEntries(await Promise.all(Object.entries(modules).map(async ([name, module]) => [name, await develop(module)])));

export const firstPlates = () => developAll(first);
export const laterPlates = () => developAll(later);
