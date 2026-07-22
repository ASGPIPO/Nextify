import Link from "next/link";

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
        <Link href={currentPage === 2 ? basePath : `${basePath}/page/${currentPage - 1}`}>&larr; Previous</Link>
      ) : (
        <span />
      )}
      <span>
        {currentPage} / {totalPages}
      </span>
      {currentPage < totalPages ? (
        <Link href={`${basePath}/page/${currentPage + 1}`}>Next &rarr;</Link>
      ) : (
        <span />
      )}
    </div>
  );
}
