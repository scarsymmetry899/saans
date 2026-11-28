import { Suspense } from "react";
import { SendScreen } from "@/components/screens/Send";

export const metadata = { title: "Send on Telegram · Saans" };
export default function Page() {
  return (
    <Suspense>
      <SendScreen />
    </Suspense>
  );
}
