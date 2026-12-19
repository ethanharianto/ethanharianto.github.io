import type { Metadata } from "next";
import { LineBullet } from "@/components/ui/LineBullet";

export const metadata: Metadata = {
  title: "Now",
  description: "What I'm working on right now, updated occasionally.",
};

const LAST_UPDATED = "Dec 2026";

const nowItems = [
  {
    heading: "Forward deployed engineering at Perficient",
    body: "Associate Forward Deployed Engineer on the AI Solutions team since September 2026.",
  },
  {
    heading: "Living in Astoria",
    body: "Moved to New York for the job. Learning the city one stop at a time.",
  },
  {
    heading: "Rebuilt this site",
    body: "The homepage is now a night train from Stanford to Astoria, drawn in SVG and driven by plain scroll.",
  },
];

export default function NowPage() {
  return (
    <div className="shell pt-40 pb-20">
      <div className="max-w-3xl mb-16">
        <p className="sign-type mb-5">
          <LineBullet /> Status · /now
        </p>
        <h1 className="display text-[clamp(48px,9vw,128px)] text-[var(--color-ink)]">
          What I'm on, right now.
        </h1>
        <p className="mt-8 text-[17px] md:text-[19px] leading-relaxed text-[var(--color-muted)] max-w-2xl">
          Inspired by Derek Sivers' <a className="link-underline" href="https://nownownow.com/about" target="_blank" rel="noreferrer">/now page convention</a>.
          A snapshot of priorities rather than a feed. Last updated {LAST_UPDATED}.
        </p>
      </div>

      <div className="divide-y divide-[var(--color-hairline)] border-y border-[var(--color-hairline)]">
        {nowItems.map((item) => (
          <div
            key={item.heading}
            className="grid md:grid-cols-12 gap-4 md:gap-8 py-8 md:py-10"
          >
            <div className="md:col-span-4">
              <h3 className="text-xl md:text-2xl tracking-[-0.02em]">
                {item.heading}
              </h3>
            </div>
            <p className="md:col-span-8 text-[16px] leading-relaxed text-[var(--color-muted)] max-w-prose">
              {item.body}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
