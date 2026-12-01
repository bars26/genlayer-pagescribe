/** PageScribe mark: a page with written lines and a pen nib. */
export function BrandMark({ size = 32, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={className} role="img" aria-label="PageScribe">
      <rect width="32" height="32" rx="7" fill="#1B2430" />
      <path d="M7 6h13v20H7z" fill="#EFF2EF" />
      <path d="M10 11h7M10 15h7M10 19h4" stroke="#1F6F64" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M26 9l-8.6 10.2-.9 3.9 3.6-1.8L28 11z" fill="#A93226" stroke="#1B2430" strokeWidth="1" strokeLinejoin="round" />
    </svg>
  );
}
