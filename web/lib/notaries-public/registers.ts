import type { NotaryOfficialRegister } from "@/lib/notaries-public/types";

/**
 * Official UK notary registers and legalisation guidance.
 * Shown whenever local listings are empty or alongside local search results.
 */
export const NOTARY_OFFICIAL_REGISTERS: NotaryOfficialRegister[] = [
  {
    id: "faculty-office",
    label: "The Faculty Office: Find a Notary",
    jurisdiction: "England and Wales",
    href: "https://www.facultyoffice.org.uk/notaries/find-a-notary/",
    note: "Official register of notaries entitled to practise in England and Wales.",
  },
  {
    id: "law-society-scotland",
    label: "Law Society of Scotland: Find a Solicitor",
    jurisdiction: "Scotland",
    href: "https://www.lawscot.org.uk/find-a-solicitor/",
    note: "Use advanced search on the individual solicitor tab to find notaries public in Scotland.",
  },
  {
    id: "law-society-ni",
    label: "Law Society of Northern Ireland: Notaries Public",
    jurisdiction: "Northern Ireland",
    href: "https://lawsoc-ni.org/about-the-law-society/our-services/notaries-public",
    note: "Official Notaries Public list for Northern Ireland, maintained by the Law Society.",
  },
  {
    id: "fcdo-legalisation",
    label: "GOV.UK: Get a document legalised (apostille)",
    jurisdiction: "United Kingdom",
    href: "https://www.gov.uk/get-document-legalised",
    note: "FCDO Legalisation Office apostille and e-Apostille guidance for overseas use.",
  },
];
