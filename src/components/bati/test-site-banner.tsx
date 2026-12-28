import { useEffect, useState } from "react";
import { FlaskConical } from "lucide-react";
import { isTestSite, LIVE_SITE_URL } from "@/lib/environment";

/** Shown on the test system only, so nobody mistakes it for the live BATI. */
export function TestSiteBanner() {
  // Decided after hydration: the server render doesn't know which address was used.
  const [show, setShow] = useState(false);
  useEffect(() => setShow(isTestSite(window.location.hostname)), []);
  if (!show) return null;
  return (
    <div
      role="note"
      className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 bg-amber-100 px-4 py-2 text-center text-sm text-amber-950 dark:bg-amber-900 dark:text-amber-50"
    >
      <FlaskConical className="h-4 w-4" aria-hidden />
      <strong>Test system.</strong>
      <span>Data here is for trying changes and is not the live BATI.</span>
      <a className="font-semibold underline" href={LIVE_SITE_URL}>
        Go to the live system at bati-index.com
      </a>
    </div>
  );
}
