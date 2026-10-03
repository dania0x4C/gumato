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
    <nav className="mt-6 flex flex-wrap items-center justify-center gap-1 text-sm">
      {totalLabel && <span className="caption mr-2">{totalLabel}</span>}
      {Array.from({ length: totalPages }, (_, index) => index + 1).map((pageNumber) => (
        <button
          key={pageNumber}
          type="button"
          onClick={() => onChange(pageNumber)}
          className={`tabular flex h-9 min-w-9 items-center justify-center rounded-full px-3 font-semibold ${
            pageNumber === page ? 'bg-brand-600 text-white' : 'text-gray-600 hover:bg-gray-100'
          }`}
        >
          {pageNumber}
        </button>
      ))}
    </nav>
  );
}
