import Link from "next/link";
import { eq } from "drizzle-orm";
import { requireOrg } from "@/server/http/session";
import { db } from "@/server/db/client";
import { checkoutSessions } from "@/server/db/schema";
import { confirmCheckout } from "@/server/billing/payments";
import { log } from "@/lib/log";
import { str, type SP } from "@/components/ui";

export const dynamic = "force-dynamic";

/** After the provider's hosted checkout. The webhook records the payment; if it has not arrived yet, this page asks the provider directly. */
export default async function Return({ searchParams }: { searchParams: SP }) {
  const { ctx } = await requireOrg();
  const sp = await searchParams;
  const find = async () => (await db().select().from(checkoutSessions).where(eq(checkoutSessions.id, str(sp.session) ?? "")))[0];
  let cs = await find();
  if (!cs || cs.organizationId !== ctx.organizationId) return <p>Payment not found.</p>;
  if (cs.status === "PENDING") {
    try {
      if ((await confirmCheckout(cs.id)) === "PAID") cs = (await find())!;
    } catch (e) {
      log.warn({ session: cs.id, err: (e as Error).message }, "checkout confirm failed");
    }
  }
  const back = cs.returnUrl ? `${cs.returnUrl}${cs.returnUrl.includes("?") ? "&" : "?"}entitlement=refresh` : null;
  return (
    <div className="card max-w-lg">
      {cs.status === "PAID" ? (
        <>
          <h1 className="text-xl font-semibold">Payment received</h1>
          <p className="muted mt-2">Thank you. Your receipt is on its way by email.</p>
          {back ? <a className="btn mt-4" href={back}>Go back to the app</a> : <Link className="btn mt-4" href={`/org/billing/statements/${cs.statementId}`}>View statement</Link>}
        </>
      ) : (
        <>
          <h1 className="text-xl font-semibold">Confirming your payment</h1>
          <p className="muted mt-2">This usually takes a few seconds.</p>
          <meta httpEquiv="refresh" content="3" />
          <Link className="btn-secondary mt-4" href={`/org/billing/statements/${cs.statementId}`}>View statement</Link>
        </>
      )}
    </div>
  );
}
