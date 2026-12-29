export interface OrganiserPerson {
  id: string;
  name: string;
  title: string;
  initials: string;
  photoSrc: string;
  hasPhoto?: boolean;
}

/**
 * Individual department heads shown on the Register page (3 per row).
 * Order: Technical, Finance, Sponsorship; then Marketing, Publicity, Designing;
 * then Documentation, Task Force, Volunteering.
 */
export const DEPARTMENT_HEADS: readonly OrganiserPerson[] = [
  {
    id: "technical",
    name: "Name TBA",
    title: "Technical Head",
    initials: "TH",
    photoSrc: "/images/heads/technical.jpg",
  },
  {
    id: "finance",
    name: "Name TBA",
    title: "Finance Head",
    initials: "FH",
    photoSrc: "/images/heads/finance.jpg",
  },
  {
    id: "sponsorship",
    name: "Name TBA",
    title: "Sponsorship Head",
    initials: "SH",
    photoSrc: "/images/heads/sponsorship.jpg",
  },
  {
    id: "marketing",
    name: "Name TBA",
    title: "Marketing Head",
    initials: "MH",
    photoSrc: "/images/heads/marketing.jpg",
  },
  {
    id: "publicity",
    name: "Name TBA",
    title: "Publicity Head",
    initials: "PH",
    photoSrc: "/images/heads/publicity.jpg",
  },
  {
    id: "designing",
    name: "Name TBA",
    title: "Designing Head",
    initials: "DH",
    photoSrc: "/images/heads/designing.jpg",
  },
  {
    id: "documentation",
    name: "Name TBA",
    title: "Documentation Head",
    initials: "DO",
    photoSrc: "/images/heads/documentation.jpg",
  },
  {
    id: "task-force",
    name: "Name TBA",
    title: "Task Force Head",
    initials: "TF",
    photoSrc: "/images/heads/task-force.jpg",
  },
  {
    id: "volunteering",
    name: "Name TBA",
    title: "Volunteering Head",
    initials: "VH",
    photoSrc: "/images/heads/volunteering.jpg",
  },
] as const;

export const HOD_GUIDES: readonly OrganiserPerson[] = [
  {
    id: "hod-cse",
    name: "Dr. K. Shirisha",
    title: "CSE",
    initials: "KS",
    photoSrc: "/images/hods/cse.jpg",
  },
  {
    id: "hod-cs",
    name: "Dr. V. Sowmya Devi",
    title: "Cyber Security",
    initials: "SD",
    photoSrc: "/images/hods/cyber-security.jpg",
  },
  {
    id: "hod-it",
    name: "Dr. Sunil Bhutada",
    title: "IT",
    initials: "SB",
    photoSrc: "/images/hods/it.jpg",
  },
] as const;
