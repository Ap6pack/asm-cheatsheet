import Link from "next/link";
import { ClipboardList, ListChecks, Presentation } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { TeamsContact } from "@/components/teams/contact";
import { getAllLabs, getAllModules, getGameLevels } from "@/lib/content/loader";

export const metadata = {
  title: "For Teams",
  description:
    "Help shape attack surface management training for security teams and classes: a hands-on session with the game, a plan for each role, and a summary of what your team practised.",
};

const PILOT = [
  {
    icon: Presentation,
    title: "A live session",
    text: "Your team plays Shadow Hunt together, with someone to explain what each find means at work.",
  },
  {
    icon: ListChecks,
    title: "A plan for each role",
    text: "The levels, labs and modules that suit your analysts, engineers or students, in a sensible order.",
  },
  {
    icon: ClipboardList,
    title: "A summary afterwards",
    text: "What the team practised and where people got stuck, from the results they choose to share.",
  },
];

export default async function TeamsPage() {
  const [levels, labs, modules] = await Promise.all([getGameLevels(), getAllLabs(), getAllModules()]);
  return (
    <div className="max-w-4xl space-y-10">
      <div>
        <h1 className="text-3xl font-bold sm:text-4xl">Train your team to find what attackers look for</h1>
        <p className="mt-3 max-w-2xl text-lg text-[var(--muted-foreground)]">
          We&apos;re planning hands-on attack surface training for security teams and classes, and looking for a few to
          try it with first.
        </p>
      </div>

      <section aria-labelledby="pilot-heading">
        <h2 id="pilot-heading" className="mb-4 text-xl font-semibold">What a pilot could include</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          {PILOT.map(({ icon: Icon, title, text }) => (
            <Card key={title}>
              <CardContent className="pt-6">
                <Icon className="h-6 w-6 text-[var(--primary)]" aria-hidden />
                <h3 className="mt-3 font-semibold">{title}</h3>
                <p className="mt-1 text-sm text-[var(--muted-foreground)]">{text}</p>
              </CardContent>
            </Card>
          ))}
        </div>
        <p className="mt-4 max-w-2xl text-sm text-[var(--muted-foreground)]">
          There&apos;s no team dashboard, certificate or custom world yet. If you&apos;d need one, say so: it helps us
          decide what to build.
        </p>
      </section>

      <section aria-labelledby="contact-heading" className="rounded-xl border border-[var(--border-bright)] bg-[var(--background-card)] p-6">
        <h2 id="contact-heading" className="text-xl font-semibold">Tell us about your team</h2>
        <ul className="mb-5 mt-2 list-disc space-y-1 pl-5 text-sm text-[var(--muted-foreground)]">
          <li>How many people, and what do they do?</li>
          <li>How do they learn this today?</li>
          <li>What would you want them to be able to do afterwards?</li>
        </ul>
        <TeamsContact />
      </section>

      <section aria-labelledby="free-heading">
        <h2 id="free-heading" className="text-xl font-semibold">Try it now</h2>
        <p className="mt-2 max-w-2xl text-sm text-[var(--muted-foreground)]">
          Everything on this site is free to use with your team today, with no sign-up:{" "}
          <Link href="/play" className="text-[var(--primary)] underline underline-offset-2">{levels.length} game levels</Link>,{" "}
          <Link href="/labs" className="text-[var(--primary)] underline underline-offset-2">{labs.length} labs</Link> and{" "}
          <Link href="/learn" className="text-[var(--primary)] underline underline-offset-2">{modules.length} learning modules</Link>.
          The game&apos;s companies are fictional and nothing real is scanned.
        </p>
      </section>
    </div>
  );
}
