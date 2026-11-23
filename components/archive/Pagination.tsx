import Link from "next/link";
import { archivePagePath } from "@/lib/routes";

interface PaginationProps {
  currentPage: number;
  totalPages: number;
  basePath: string;
}

export function Pagination({ currentPage, totalPages, basePath }: PaginationProps) {
  if (totalPages <= 1) return null;

  return (
    <div className="paginator">
      {currentPage > 1 ? (
        <Link href={archivePagePath(basePath, currentPage - 1)}>&larr; Previous</Link>
      ) : (
        <span />
      )}
      <span>
        {currentPage} / {totalPages}
      </span>
      {currentPage < totalPages ? (
        <Link href={archivePagePath(basePath, currentPage + 1)}>Next &rarr;</Link>
      ) : (
        <span />
      )}
    </div>
  );
}
