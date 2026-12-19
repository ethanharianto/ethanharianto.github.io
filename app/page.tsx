import { Ride } from "@/components/ride/Ride";
import { getPublishedCaseStudies, getWriting } from "@/lib/content";

export default function HomePage() {
  const posts = getWriting()
    .slice(0, 3)
    .map((p) => ({ slug: p.slug, title: p.frontmatter.title, date: p.frontmatter.date }));
  return <Ride posts={posts} caseStudies={getPublishedCaseStudies().map((s) => s.slug)} />;
}
