"use client";
import Link from "next/link";
import { useT } from "@/lib/client/i18n";
import { Icon } from "../Icon";
import { StateScreen } from "../ui";

export function ErrorState({ onRetry }: { onRetry: () => void }) {
  const { tr } = useT();
  return (
    <StateScreen icon="cloudoff" tone="err" title={tr("state.error.t")} body={tr("state.error.b")}>
      <button type="button" className="btn primary block xl" onClick={onRetry}>
        <Icon name="refresh" /> {tr("state.retry")}
      </button>
      <Link href="/" className="btn ghost block">
        <span className="t">{tr("state.otherArea")}</span>
      </Link>
    </StateScreen>
  );
}
