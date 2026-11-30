import Link from "next/link";
import { Brand } from "@/components/Brand";

const features = [
  { title: "One Sentire Account", body: "Sign in once and open every Sentire app your company uses. Two-step sign-in and passkeys are built in." },
  { title: "One bill for every app", body: "Plans, statements and payments in one place. Pay by card, GCash, Maya or bank transfer, and upload BIR Form 2307 if you withhold." },
  { title: "Your team, your roles", body: "Invite people, choose who is Owner, Admin, Billing or Member, and decide which apps each person can open." },
  { title: "Apps that work together", body: "Sentire apps share your company's account and plan, so an upgrade or a new member takes effect everywhere." },
];

const apps = [
  { name: "MailTide", body: "Business email on your own domain", live: true },
  { name: "Sentire Ledger", body: "Books, invoices and BIR forms", live: false },
  { name: "Sentire Payroll", body: "Payroll, SSS, PhilHealth and Pag-IBIG", live: false },
  { name: "Sentire Projects", body: "Tasks, milestones and time", live: false },
  { name: "Sentire Helpdesk", body: "Tickets and customer support", live: false },
];

export default function Home() {
  return (
    <div className="min-h-screen bg-surface-muted">
      <div className="bg-ink-deep text-white">
        <header className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-5">
          <Brand onDark size={36} />
          <nav className="flex flex-wrap items-center gap-2 text-sm">
            <Link className="navlink-dark" href="/status">Service status</Link>
            <Link className="navlink-dark" href="/sign-in">Sign in</Link>
            <Link className="btn-gold" href="/sign-up">Create an account</Link>
          </nav>
        </header>
        <section className="mx-auto grid max-w-6xl gap-10 px-6 pb-20 pt-12 lg:grid-cols-[1.15fr_1fr] lg:items-center">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-mint">The centre of every Sentire app</p>
            <h1 className="mt-4 text-4xl font-bold leading-[1.08] sm:text-5xl">One account, one bill, every Sentire app</h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-[#bfd8d5]">
              Sentire Cloud is where your company signs in, manages its people, and pays for the Sentire apps it uses. Built for Philippine businesses.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link className="btn-gold px-6 py-3 text-base" href="/sign-up">Create your Sentire Account</Link>
              <Link className="inline-flex min-h-10 items-center justify-center rounded-lg border border-white/30 px-6 py-3 text-base font-semibold text-white no-underline hover:bg-white/10" href="/sign-in">Sign in</Link>
            </div>
          </div>
          <div aria-hidden="true" className="rounded-2xl border border-white/10 bg-ink p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <span className="text-sm font-semibold text-white">Your apps</span>
              <span className="badge bg-white/10 text-mint">Your company</span>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl bg-surface p-4 text-ink">
                <p className="font-display text-base font-semibold">Sentire Ledger</p>
                <span className="badge pill-ok mt-2">Team plan, active</span>
                <div className="mt-4 rounded-lg bg-ink px-3 py-2 text-center text-sm font-semibold text-white">Open</div>
              </div>
              <div className="rounded-xl bg-surface p-4 text-ink">
                <p className="font-display text-base font-semibold">Next statement</p>
                <p className="mt-2 text-sm text-ink-muted">One statement for every app, with online payment.</p>
                <div className="mt-4 rounded-lg bg-gold px-3 py-2 text-center text-sm font-semibold text-ink">Pay now</div>
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between rounded-xl bg-white/5 px-4 py-3">
              <span className="text-sm text-[#bfd8d5]">Signed in with two-step sign-in</span>
              <span className="badge bg-mint text-ink">Protected</span>
            </div>
          </div>
        </section>
      </div>

      <main className="mx-auto max-w-6xl px-6">
        <section className="-mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {features.map((f) => (
            <div key={f.title} className="card">
              <h2 className="text-lg font-semibold">{f.title}</h2>
              <p className="muted mt-2 text-sm leading-relaxed">{f.body}</p>
            </div>
          ))}
        </section>

        <section className="py-16">
          <p className="eyebrow">Apps on Sentire Cloud</p>
          <h2 className="mt-2 text-3xl font-bold">Start with one app, add more as you grow</h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {apps.map((a) => (
              <div key={a.name} className="card">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-base font-semibold">{a.name}</h3>
                  <span className={`badge ${a.live ? "pill-ok" : "pill-idle"}`}>{a.live ? "Available" : "Coming"}</span>
                </div>
                <p className="muted mt-2 text-sm">{a.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mb-16 flex flex-wrap items-center justify-between gap-6 rounded-2xl bg-ink px-8 py-10 text-white">
          <div>
            <h2 className="text-2xl font-bold">Ready when you are</h2>
            <p className="mt-2 text-[#bfd8d5]">Create an account, name your company and choose a plan. It takes a few minutes.</p>
          </div>
          <Link className="btn-gold px-6 py-3 text-base" href="/sign-up">Create an account</Link>
        </section>
      </main>

      <footer className="border-t border-line bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-6 text-sm">
          <Brand size={24} />
          <div className="muted flex flex-wrap gap-5">
            <Link href="/status">Service status</Link>
            <Link href="/legal/terms">Terms</Link>
            <Link href="/legal/privacy">Privacy</Link>
            <span>Sentire Software, Marikina City</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
