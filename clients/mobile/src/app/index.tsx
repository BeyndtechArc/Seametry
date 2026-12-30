import { useEffect, useState } from "react";
import { View } from "react-native";
import { useFonts } from "expo-font";
import { FirstRun } from "@/components/first-run";
import { Today } from "@/components/today";
import { hasVisited, rememberVisit } from "@/lib/visits";
import { drawnFaces, engraving } from "@/theme";

export default function Entry() {
  const [visited, setVisited] = useState<boolean>();
  const [faces, facesFailed] = useFonts(drawnFaces);
  useEffect(() => { void hasVisited().then(setVisited); }, []);

  // Both come from the phone itself, so this ground shows for a moment, not a wait.
  if (visited === undefined || (!faces && !facesFailed)) return <View style={{ flex: 1, backgroundColor: engraving.paper }} />;
  if (visited) return <Today />;
  return <FirstRun onDone={() => { setVisited(true); void rememberVisit(); }} />;
}
