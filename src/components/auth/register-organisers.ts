export interface OrganiserPerson {
  id: string;
  name: string;
  title: string;
  initials: string;
  photoSrc: string;
  hasPhoto?: boolean;
}

/**
 * Individual department heads in left-to-right book-stack order (01–09).
 */
export const DEPARTMENT_HEADS: readonly OrganiserPerson[] = [
  {
    id: "finance",
    name: "Satish Reddy",
    title: "Finance & Treasury",
    initials: "SR",
    photoSrc: "/images/heads/finance.jpg?v=2",
    hasPhoto: true,
  },
  {
    id: "technical",
    name: "Name TBA",
    title: "Tech & Infrastructure",
    initials: "TI",
    photoSrc: "/images/heads/technical.jpg",
  },
  {
    id: "documentation",
    name: "Varshith",
    title: "Media & Documentation",
    initials: "VA",
    photoSrc: "/images/heads/documentation.jpg",
    hasPhoto: true,
  },
  {
    id: "sponsorship",
    name: "Sudhir",
    title: "Partnerships & Sponsors",
    initials: "SU",
    photoSrc: "/images/heads/sponsorship.jpg",
    hasPhoto: true,
  },
  {
    id: "publicity",
    name: "Name TBA",
    title: "Digital & PR",
    initials: "DP",
    photoSrc: "/images/heads/publicity.jpg",
  },
  {
    id: "marketing",
    name: "Name TBA",
    title: "Outreach & Growth",
    initials: "OG",
    photoSrc: "/images/heads/marketing.jpg",
  },
  {
    id: "volunteering",
    name: "Tarun",
    title: "Hospitality & Crew",
    initials: "TR",
    photoSrc: "/images/heads/volunteering.jpg",
    hasPhoto: true,
  },
  {
    id: "task-force",
    name: "Prathik",
    title: "Event Ops & Execution",
    initials: "PR",
    photoSrc: "/images/heads/task-force.jpg",
    hasPhoto: true,
  },
  {
    id: "designing",
    name: "Name TBA",
    title: "Creative & Design",
    initials: "CD",
    photoSrc: "/images/heads/designing.jpg",
  },
] as const;

export const HOD_GUIDES: readonly OrganiserPerson[] = [
  {
    id: "hod-cse",
    name: "Dr. K. Shirisha",
    title: "Professor and Head (CSE)",
    initials: "KS",
    photoSrc: "/images/hods/cse.jpg",
    hasPhoto: true,
  },
  {
    id: "hod-it",
    name: "Dr. Sunil Bhutada",
    title: "Professor and Head (IT)",
    initials: "SB",
    photoSrc: "/images/hods/it.jpg?v=2",
    hasPhoto: true,
  },
  {
    id: "hod-cs",
    name: "Dr. V. Sowmya Devi",
    title: "Professor and Head (Cyber Security)",
    initials: "SD",
    photoSrc: "/images/hods/cyber-security.jpg",
    hasPhoto: true,
  },
] as const;
