export interface ExperienceEntry {
  /** Admin overrides are saved under this. "0"–"2" predate it; never renumber. */
  id: string;
  company: string;
  title: string;
  location: string;
  period: string;
  description: string;
  achievements: string[];
  technologies: string[];
  href?: string;
}

export const experience: ExperienceEntry[] = [
  {
    id: "perficient",
    company: "Perficient",
    title: "Associate Forward Deployed Engineer",
    location: "New York, NY",
    period: "Sep 2026 – Present",
    description: "Forward deployed engineering in AI Solutions.",
    achievements: [],
    technologies: [],
  },
  {
    id: "0",
    company: "Pantheon Lab",
    title: "Junior Software Developer",
    location: "Hong Kong SAR",
    period: "Jun 2025 – Aug 2025",
    description:
      "Built the voice pipeline behind an API-first conversational assistant, and the portal other developers used to get a key.",
    achievements: [
      "Built STT→LLM→TTS→Lip-Sync pipeline on WebRTC; deployed across multiple regions.",
      "Implemented secure Go backend with rate-limiting and quotas; ensured high availability.",
      "Launched Next.js self-service developer portal for API key registration (hours → minutes).",
    ],
    technologies: ["Go", "Next.js", "WebRTC", "System Architecture"],
  },
  {
    id: "1",
    company: "Develop for Good",
    title: "Engineering Lead",
    location: "Remote",
    period: "May 2025 – Jul 2025",
    description:
      "Led a no-cost WordPress workflow and shipped chapter tooling for 50+ global chapters.",
    achievements: [
      "Devised no-cost development/collaboration workflow; eliminated server fees.",
      "Built member dashboards and chapter management; reduced admin time ~8 hrs/week.",
    ],
    technologies: ["WordPress", "JavaScript", "Workflow Automation"],
  },
  {
    id: "2",
    company: "Stanford PinCS Lab",
    title: "Research Assistant",
    location: "Stanford, CA",
    period: "Mar 2025 – Jun 2025",
    description:
      "Built an accessibility-first iOS transcription app powered by AssemblyAI.",
    achievements: [
      "Prototyped memory recall aid for early-stage Alzheimer's patients.",
      "Implemented high-contrast modes, scalable fonts, and intuitive single-tap navigation.",
    ],
    technologies: ["Swift", "SwiftUI", "Mobile UX"],
  },
];
