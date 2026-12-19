import { Room } from "@/components/room/Room";
import { Plain } from "@/components/room/Facets";
import { getPublishedCaseStudies } from "@/lib/content";

export default function HomePage() {
  const caseStudies = getPublishedCaseStudies().map((s) => s.slug);
  return (
    <>
      <Room caseStudies={caseStudies} />
      <Plain caseStudies={caseStudies} />
    </>
  );
}
