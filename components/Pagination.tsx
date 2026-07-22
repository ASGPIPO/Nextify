import Link from "next/link";

interface PaginationProps {
  currentPage: number;
  totalPages: number;
}

export function Pagination({ currentPage, totalPages }: PaginationProps) {
  if (totalPages <= 1) return null;

  return (
    <div className="paginator">
      {currentPage > 1 ? (
        <Link href={`?page=${currentPage - 1}`}>&larr; Previous</Link>
      ) : (
        <span />
      )}
      <span>
        {currentPage} / {totalPages}
      </span>
      {currentPage < totalPages ? (
        <Link href={`?page=${currentPage + 1}`}>Next &rarr;</Link>
      ) : (
        <span />
      )}
    </div>
  );
}
