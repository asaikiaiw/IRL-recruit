// The user's photo, or their initial when they have not uploaded one.
export function Avatar({ name, src, size = 32 }: { name: string; src: string | null; size?: number }) {
  const box = { width: size, height: size };
  return src
    ? <img src={src} alt="" style={box} className="shrink-0 rounded-full object-cover" />
    : <span aria-hidden="true" style={{ ...box, fontSize: size * 0.42 }} className="flex shrink-0 items-center justify-center rounded-full bg-blue-600 font-semibold text-white">{name[0]}</span>;
}
