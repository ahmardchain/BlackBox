import type { Metadata } from "next";
import CorbelDemo from "@/components/CorbelDemo";

export const metadata: Metadata = { title: "Corbel dashboard preview (sample data)", robots: { index: false } };

export default function Page() {
  return <CorbelDemo />;
}
