export function Pagination({
  page,
  totalPages,
  onChange,
  totalLabel,
}: {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
  totalLabel?: string;
}): JSX.Element | null {
  if (totalPages <= 1) {
    return null;
  }

  return (
    <nav className="mt-4 flex flex-wrap items-center gap-2 text-sm">
      {totalLabel && <span className="mr-2 text-xs text-gray-400">{totalLabel}</span>}
      {Array.from({ length: totalPages }, (_, index) => index + 1).map((pageNumber) => (
        <button
          key={pageNumber}
          type="button"
          onClick={() => onChange(pageNumber)}
          className={`rounded px-3 py-1 ${
            pageNumber === page ? 'bg-brand-600 text-white' : 'border border-gray-300'
          }`}
        >
          {pageNumber}
        </button>
      ))}
    </nav>
  );
}
