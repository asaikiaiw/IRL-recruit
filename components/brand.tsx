// "Instawork" uses the lettering from the company logo (without the W mark); "Recruit" sits
// underneath, letter-spaced across the full width in the same style.
const mask = "url(/brand/wordmark.png) center / contain no-repeat";

export function Wordmark({ width }: { width: number }) {
  return (
    <span role="img" aria-label="Instawork Recruit" className="inline-block" style={{ width }}>
      {/* Painted in the current text colour, so it works on the navy sidebar and on white. */}
      <span className="block bg-current" style={{ aspectRatio: "1354 / 230", mask, WebkitMask: mask }} />
      <span aria-hidden="true" className="flex justify-between uppercase leading-none" style={{ fontSize: width * 0.095, marginTop: width * 0.055 }}>
        {[..."Recruit"].map((letter, i) => <span key={i}>{letter}</span>)}
      </span>
    </span>
  );
}
