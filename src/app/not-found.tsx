import Link from "next/link";
import { t } from "@/i18n";

export default function NotFound() {
  return (
    <div className="screen">
      <main id="main" className="page statecard">
        <div className="stateicon" style={{ background: "var(--sunken)" }} aria-hidden="true">
          ?
        </div>
        <div>
          <h1 className="xlh" style={{ fontSize: 32 }}>
            {t("en", "state.notFound.t")}
          </h1>
          <p className="sub" style={{ marginTop: "var(--s3)" }}>
            {t("en", "state.notFound.b")}
          </p>
        </div>
        <Link href="/" className="btn primary xl">
          {t("en", "state.home")}
        </Link>
      </main>
    </div>
  );
}
