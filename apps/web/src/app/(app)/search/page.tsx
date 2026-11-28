import { PageHeader } from "@/components/ui";
import { SearchClient } from "./search-client";

export const metadata = { title: "Job search" };

export default function SearchPage() {
  return (
    <>
      <PageHeader title="Job search" description="Search your matches, or save a search and we'll keep looking for you." />
      <SearchClient />
    </>
  );
}
